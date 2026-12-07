import {
  BodyStressMap,
  BoxObstacle,
  ImpactPopup,
  Particle,
  ReplayFrame,
  ScenarioId,
  SimulationParams,
  TelemetryData,
} from '../types/simulation';
import {
  createRagdoll,
  drawCrashDummy,
  PIXELS_PER_METER,
  Ragdoll,
  setRagdollVelocity,
  solveRagdollConstraints,
} from './ragdoll';
import { crashAudio } from './sound';

export const WORLD_GROUND_Y = 580;
export const CANVAS_W = 1280;
export const CANVAS_H = 720;

interface VehicleState {
  type: 'car' | 'plane' | 'bike' | 'ped_vehicle';
  variant: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  vAngle: number;
  wheelAngle: number;
  crumple: number; // 0..1
  crashed: boolean;
  detachedWing: boolean;
  airbag: boolean;
  gearDown: boolean;
  braking: boolean;
  targetSpeedPx: number;
  // Oncoming vehicle for car double crash
  oncomingX?: number;
  oncomingVx?: number;
  oncomingCrumple?: number;
}

export class CrashSimulation {
  public scenarioId: ScenarioId;
  public params: SimulationParams;
  public ragdoll: Ragdoll;
  public obstacles: BoxObstacle[] = [];
  public vehicle: VehicleState | null = null;
  public particles: Particle[] = [];
  public popups: ImpactPopup[] = [];
  public skidMarks: { x1: number; x2: number; y: number }[] = [];

  public attachedToVehicle = false;
  public slowMo = false;
  public autoSlowMoTimer = 0;
  public running = false;
  public finished = false;
  public settleTimer = 0;

  public cameraX = 0;
  public cameraY = 0;
  public shake = 0;

  public telemetry: TelemetryData = {
    speedKmh: 0,
    peakG: 0,
    currentG: 0,
    energyKj: 0,
    score: 0,
    elapsedSec: 0,
    impactsCount: 0,
    airbagDeployed: false,
    ejected: false,
    bodyStress: { head: 0, torso: 0, arms: 0, legs: 0 },
  };

  public replayFrames: ReplayFrame[] = [];
  private replayAccumulator = 0;
  private jumpTriggered = false;
  private endoTriggered = false;

  constructor(scenarioId: ScenarioId, params: SimulationParams) {
    this.scenarioId = scenarioId;
    this.params = { ...params };
    this.ragdoll = createRagdoll(200, WORLD_GROUND_Y, 'standing');
    this.reset(scenarioId, params);
  }

  public reset(scenarioId: ScenarioId, params: SimulationParams) {
    this.scenarioId = scenarioId;
    this.params = { ...params };
    this.obstacles = [];
    this.particles = [];
    this.popups = [];
    this.skidMarks = [];
    this.replayFrames = [];
    this.replayAccumulator = 0;
    this.vehicle = null;
    this.attachedToVehicle = false;
    this.running = false;
    this.finished = false;
    this.settleTimer = 0;
    this.autoSlowMoTimer = 0;
    this.shake = 0;
    this.cameraX = 0;
    this.cameraY = 0;
    this.jumpTriggered = false;
    this.endoTriggered = false;

    this.telemetry = {
      speedKmh: 0,
      peakG: 0,
      currentG: 0,
      energyKj: 0,
      score: 0,
      elapsedSec: 0,
      impactsCount: 0,
      airbagDeployed: false,
      ejected: false,
      bodyStress: { head: 0, torso: 0, arms: 0, legs: 0 },
    };

    this.setupScenario();
  }

  private setupScenario() {
    const p = this.params;
    const speedPx = (p.speed / 3.6) * PIXELS_PER_METER;

    if (this.scenarioId === 'car') {
      const startX = 160;
      const carY = WORLD_GROUND_Y - 34;
      this.vehicle = {
        type: 'car',
        variant: p.variant,
        x: startX,
        y: carY,
        vx: speedPx,
        vy: 0,
        w: 158,
        h: 48,
        angle: 0,
        vAngle: 0,
        wheelAngle: 0,
        crumple: 0,
        crashed: false,
        detachedWing: false,
        airbag: false,
        gearDown: true,
        braking: false,
        targetSpeedPx: speedPx,
        oncomingX: p.variant === 'oncoming' ? 1240 : undefined,
        oncomingVx: p.variant === 'oncoming' ? -speedPx * 0.78 : undefined,
        oncomingCrumple: 0,
      };

      this.ragdoll = createRagdoll(startX - 8, carY - 2, 'seated_car');
      this.attachedToVehicle = true;

      if (p.angle > 0) {
        const rad = (-p.angle * Math.PI) / 180;
        const rampW = 140;
        this.obstacles.push({
          id: 'car_ramp',
          x: 560,
          y: WORLD_GROUND_Y - Math.sin(-rad) * (rampW * 0.45),
          w: rampW,
          h: 18,
          angle: rad,
          kind: 'ramp',
          friction: 0.2,
          restitution: 0.2,
        });
      }

      if (p.variant === 'barrier') {
        this.obstacles.push({
          id: 'wall_main',
          x: 920,
          y: WORLD_GROUND_Y - 90,
          w: 74,
          h: 180,
          angle: 0,
          kind: 'concrete',
          friction: 0.8,
          restitution: 0.2,
        });
      } else if (p.variant === 'crates') {
        this.spawnCratePyramid(850, WORLD_GROUND_Y, 3, 38);
        this.obstacles.push({
          id: 'wall_back',
          x: 1180,
          y: WORLD_GROUND_Y - 85,
          w: 64,
          h: 170,
          angle: 0,
          kind: 'concrete',
          friction: 0.8,
          restitution: 0.2,
        });
      } else {
        // Oncoming truck wall far behind
        this.obstacles.push({
          id: 'wall_far',
          x: 1750,
          y: WORLD_GROUND_Y - 90,
          w: 80,
          h: 180,
          angle: 0,
          kind: 'concrete',
        });
      }
    } else if (this.scenarioId === 'plane') {
      const startX = 160;
      const startY = 230;
      const rad = (-p.angle * Math.PI) / 180; // negative angle means nose down in screen coords (positive angle in UI)
      const vx = Math.cos(rad) * speedPx * 0.72;
      const vy = Math.sin(rad) * speedPx * 0.72;

      this.vehicle = {
        type: 'plane',
        variant: p.variant,
        x: startX,
        y: startY,
        vx,
        vy,
        w: 220,
        h: 48,
        angle: rad,
        vAngle: 0,
        wheelAngle: 0,
        crumple: 0,
        crashed: false,
        detachedWing: false,
        airbag: false,
        gearDown: p.safetyPrimary,
        braking: false,
        targetSpeedPx: speedPx,
      };

      this.ragdoll = createRagdoll(startX + 44, startY - 4, 'seated_plane');
      this.attachedToVehicle = true;

      if (p.variant === 'runway_wall') {
        this.obstacles.push({
          id: 'runway_wall',
          x: 1380,
          y: WORLD_GROUND_Y - 85,
          w: 82,
          h: 170,
          angle: 0,
          kind: 'concrete',
          restitution: 0.25,
        });
      } else if (p.variant === 'crates') {
        this.spawnCratePyramid(1160, WORLD_GROUND_Y, 3, 44);
        this.obstacles.push({
          id: 'runway_end',
          x: 1920,
          y: WORLD_GROUND_Y - 85,
          w: 82,
          h: 170,
          angle: 0,
          kind: 'concrete',
        });
      } else {
        this.obstacles.push({
          id: 'runway_end_far',
          x: 2450,
          y: WORLD_GROUND_Y - 90,
          w: 90,
          h: 180,
          angle: 0,
          kind: 'concrete',
        });
      }
    } else if (this.scenarioId === 'bike') {
      const startX = 160;
      const bikeY = WORLD_GROUND_Y - 26;
      this.vehicle = {
        type: 'bike',
        variant: p.variant,
        x: startX,
        y: bikeY,
        vx: speedPx,
        vy: 0,
        w: 72,
        h: 38,
        angle: 0,
        vAngle: 0,
        wheelAngle: 0,
        crumple: 0,
        crashed: false,
        detachedWing: false,
        airbag: false,
        gearDown: true,
        braking: false,
        targetSpeedPx: speedPx,
      };
      this.ragdoll = createRagdoll(startX - 2, bikeY - 14, 'seated_bike');
      this.attachedToVehicle = true;

      if (p.angle > 2) {
        const rad = (-p.angle * Math.PI) / 180;
        const rampW = 125;
        this.obstacles.push({
          id: 'bike_ramp',
          x: 540,
          y: WORLD_GROUND_Y - Math.sin(-rad) * (rampW * 0.45),
          w: rampW,
          h: 16,
          angle: rad,
          kind: 'ramp',
          friction: 0.15,
          restitution: 0.15,
        });
      }

      if (p.variant === 'curb') {
        this.obstacles.push({
          id: 'curb_step',
          x: 820,
          y: WORLD_GROUND_Y - 18,
          w: 44,
          h: 36,
          angle: 0,
          kind: 'curb',
        });
        this.obstacles.push({
          id: 'bike_wall',
          x: 1020,
          y: WORLD_GROUND_Y - 75,
          w: 64,
          h: 150,
          angle: 0,
          kind: 'concrete',
        });
      } else if (p.variant === 'parked_car') {
        // Static parked car chassis obstacle
        this.obstacles.push({
          id: 'parked_body',
          x: 870,
          y: WORLD_GROUND_Y - 26,
          w: 155,
          h: 42,
          angle: 0,
          kind: 'concrete',
        });
        this.obstacles.push({
          id: 'parked_roof',
          x: 874,
          y: WORLD_GROUND_Y - 56,
          w: 84,
          h: 26,
          angle: 0,
          kind: 'concrete',
        });
      } else {
        this.spawnCratePyramid(860, WORLD_GROUND_Y, 3, 36);
        this.obstacles.push({
          id: 'bike_wall_far',
          x: 1180,
          y: WORLD_GROUND_Y - 75,
          w: 64,
          h: 150,
          angle: 0,
          kind: 'concrete',
        });
      }
    } else if (this.scenarioId === 'stairs') {
      // Top platform
      this.obstacles.push({
        id: 'stair_landing_top',
        x: 160,
        y: 190,
        w: 220,
        h: 28,
        angle: 0,
        kind: 'stair',
        friction: p.safetyPrimary ? 0.7 : 0.08,
        restitution: 0.2,
      });

      // 13 descending steps
      const stepCount = 13;
      const startStepX = 278;
      const startStepY = 198;
      const stepW = 36;
      const stepH = 28;
      for (let i = 0; i < stepCount; i++) {
        this.obstacles.push({
          id: `stair_${i}`,
          x: startStepX + i * 32,
          y: startStepY + i * 28,
          w: stepW,
          h: stepH,
          angle: 0,
          kind: 'stair',
          friction: p.safetyPrimary ? 0.65 : 0.12,
          restitution: 0.25,
        });
      }

      if (p.variant === 'crates') {
        this.spawnCratePyramid(820, WORLD_GROUND_Y, 3, 36);
        this.obstacles.push({
          id: 'stair_wall',
          x: 1020,
          y: WORLD_GROUND_Y - 70,
          w: 50,
          h: 140,
          angle: 0,
          kind: 'concrete',
        });
      } else if (p.variant === 'mattress') {
        this.obstacles.push({
          id: 'safety_mattress',
          x: 820,
          y: WORLD_GROUND_Y - 22,
          w: 240,
          h: 44,
          angle: 0,
          kind: 'mattress',
          friction: 0.9,
          restitution: 0.05,
        });
      } else {
        this.obstacles.push({
          id: 'stair_wall_close',
          x: 840,
          y: WORLD_GROUND_Y - 80,
          w: 56,
          h: 160,
          angle: 0,
          kind: 'concrete',
        });
      }

      // Dummy standing at edge of top platform
      this.ragdoll = createRagdoll(236, 174, 'standing');
    } else if (this.scenarioId === 'pedestrian') {
      const startX = 110;
      const vehH = p.variant === 'truck' ? 86 : p.variant === 'van' ? 68 : 44;
      const vehW = p.variant === 'truck' ? 210 : p.variant === 'van' ? 165 : 155;
      this.vehicle = {
        type: 'ped_vehicle',
        variant: p.variant,
        x: startX,
        y: WORLD_GROUND_Y - vehH / 2 - 14,
        vx: speedPx,
        vy: 0,
        w: vehW,
        h: vehH,
        angle: 0,
        vAngle: 0,
        wheelAngle: 0,
        crumple: 0,
        crashed: false,
        detachedWing: false,
        airbag: false,
        gearDown: true,
        braking: false,
        targetSpeedPx: speedPx,
      };

      // Dummy standing on zebra crosswalk
      this.ragdoll = createRagdoll(780, WORLD_GROUND_Y - 4, 'standing');

      // Far end barrier
      this.obstacles.push({
        id: 'street_barrier',
        x: 1450,
        y: WORLD_GROUND_Y - 75,
        w: 60,
        h: 150,
        angle: 0,
        kind: 'concrete',
      });
    } else if (this.scenarioId === 'scaffold') {
      const topY = p.variant === 'high_tower' ? 115 : 175;
      // Top platform
      this.obstacles.push({
        id: 'scaf_top',
        x: 240,
        y: topY,
        w: 220,
        h: 18,
        angle: 0,
        kind: 'beam',
        friction: 0.4,
        restitution: 0.25,
      });

      // Mid platform offset right
      this.obstacles.push({
        id: 'scaf_mid',
        x: 420,
        y: topY + 145,
        w: 180,
        h: 18,
        angle: 0.08,
        kind: 'beam',
        friction: 0.4,
        restitution: 0.35,
      });

      // Lower steel beam
      if (p.variant === 'beams' || p.variant === 'high_tower') {
        this.obstacles.push({
          id: 'scaf_low',
          x: 560,
          y: topY + 275,
          w: 170,
          h: 18,
          angle: -0.07,
          kind: 'beam',
          friction: 0.4,
          restitution: 0.35,
        });
      }

      if (p.safetyPrimary) {
        this.obstacles.push({
          id: 'scaf_mattress',
          x: 540,
          y: WORLD_GROUND_Y - 24,
          w: 320,
          h: 48,
          angle: 0,
          kind: 'mattress',
          friction: 0.9,
          restitution: 0.05,
        });
      } else {
        this.spawnCratePyramid(520, WORLD_GROUND_Y, 3, 38);
      }

      this.ragdoll = createRagdoll(315, topY - 11, 'standing');
    }
  }

  private spawnCratePyramid(centerX: number, groundY: number, rows: number, size: number) {
    for (let r = 0; r < rows; r++) {
      const count = rows - r;
      const startX = centerX - ((count - 1) * (size + 4)) / 2;
      for (let c = 0; c < count; c++) {
        this.obstacles.push({
          id: `crate_${r}_${c}_${Math.random()}`,
          x: startX + c * (size + 4),
          y: groundY - size / 2 - r * (size + 1),
          w: size,
          h: size,
          angle: 0,
          kind: 'crate',
          dynamic: true,
          breakable: true,
          broken: false,
          vx: 0,
          vy: 0,
          va: 0,
          friction: 0.65,
          restitution: 0.25,
        });
      }
    }
  }

  public launch() {
    if (this.running) return;
    this.running = true;
    this.finished = false;
    this.settleTimer = 0;
    crashAudio.playLaunch();

    const p = this.params;
    const dt = 1 / 120;

    if (this.scenarioId === 'stairs' || this.scenarioId === 'scaffold') {
      const power = (p.speed / 100) * 14 * PIXELS_PER_METER; // up to ~14 m/s
      const rad = (p.angle * Math.PI) / 180;
      const vx = Math.cos(rad) * power;
      const vy = -Math.sin(rad) * power;

      // Apply asymmetrical push (stronger on upper torso & head to induce realistic tumble!)
      for (let i = 0; i < this.ragdoll.nodes.length; i++) {
        const n = this.ragdoll.nodes[i];
        const factor = i <= 2 ? 1.25 : i <= 7 ? 1.05 : 0.6;
        n.oldX = n.x - vx * factor * dt;
        n.oldY = n.y - vy * factor * dt;
      }
    } else if (this.vehicle) {
      setRagdollVelocity(this.ragdoll, this.vehicle.vx, this.vehicle.vy, dt);
    }
  }

  public triggerSecondaryAction() {
    if (!this.running) return;
    const dt = 1 / 120;

    if (this.scenarioId === 'car' || this.scenarioId === 'plane' || this.scenarioId === 'bike') {
      if (this.attachedToVehicle && this.vehicle) {
        this.attachedToVehicle = false;
        this.telemetry.ejected = true;
        // Eject upward & forward
        const vx = this.vehicle.vx + 4.5 * PIXELS_PER_METER;
        const vy = this.vehicle.vy - 9.5 * PIXELS_PER_METER;
        setRagdollVelocity(this.ragdoll, vx, vy, dt);
        this.spawnPopup(this.ragdoll.nodes[0].x, this.ragdoll.nodes[0].y - 25, '¡EYECCIÓN!', '#f59e0b');
        crashAudio.playLaunch();
      }
    } else if (this.scenarioId === 'pedestrian') {
      if (!this.jumpTriggered) {
        this.jumpTriggered = true;
        for (const n of this.ragdoll.nodes) {
          n.oldY = n.y + 8.5 * PIXELS_PER_METER * dt;
          n.oldX = n.x - 1.5 * PIXELS_PER_METER * dt;
        }
        this.spawnPopup(this.ragdoll.nodes[0].x, this.ragdoll.nodes[0].y - 25, 'SALTO EVASIVO', '#38bdf8');
        crashAudio.playLaunch();
      }
    } else {
      // Extra mid-air nudge impulse for stairs / scaffold
      for (const n of this.ragdoll.nodes) {
        n.oldX -= 4.5 * PIXELS_PER_METER * dt;
        n.oldY += 5.5 * PIXELS_PER_METER * dt;
      }
      this.spawnPopup(this.ragdoll.nodes[2].x, this.ragdoll.nodes[2].y - 20, 'IMPULSO EXTRA', '#f59e0b');
      crashAudio.playLaunch();
    }
  }

  public setAimFromCanvas(worldX: number, worldY: number) {
    if (this.running) return;
    if (this.scenarioId !== 'stairs' && this.scenarioId !== 'scaffold') return;

    const chest = this.ragdoll.nodes[2];
    const dx = worldX - chest.x;
    const dy = chest.y - worldY; // up is positive angle
    const dist = Math.hypot(dx, dy);
    const clampedPct = Math.round(Math.min(100, Math.max(15, (dist / 160) * 100)) / 5) * 5;
    let deg = Math.round((Math.atan2(dy, Math.max(10, dx)) * 180) / Math.PI / 5) * 5;
    deg = Math.max(-35, Math.min(55, deg));

    this.params.speed = clampedPct;
    this.params.angle = deg;
  }

  public step(frameDtSec: number) {
    if (!this.running || this.finished) {
      this.updateParticles(frameDtSec);
      this.updatePopups(frameDtSec);
      return;
    }

    if (this.autoSlowMoTimer > 0) {
      this.autoSlowMoTimer = Math.max(0, this.autoSlowMoTimer - frameDtSec);
    }

    const timeScale = this.slowMo ? 0.25 : this.autoSlowMoTimer > 0 ? 0.35 : 1.0;
    const scaledDt = Math.min(0.033, frameDtSec) * timeScale;

    const subSteps = 4;
    const dt = scaledDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.stepPhysics(dt);
    }

    this.telemetry.elapsedSec += scaledDt;
    this.updateParticles(scaledDt);
    this.updatePopups(scaledDt);
    this.shake = Math.max(0, this.shake - frameDtSec * 28);

    // Update smooth camera tracking
    this.updateCamera(frameDtSec);

    // Record replay frame (~60fps)
    this.replayAccumulator += scaledDt;
    if (this.replayAccumulator >= 1 / 60 && this.replayFrames.length < 650) {
      this.replayAccumulator = 0;
      this.recordReplayFrame();
    }

    // Check if simulation has settled
    const avgVel = this.getDummySpeedPx() / PIXELS_PER_METER;
    const vehSpeed = this.vehicle ? Math.hypot(this.vehicle.vx, this.vehicle.vy) / PIXELS_PER_METER : 0;

    if (this.telemetry.elapsedSec > 1.2 && avgVel < 0.45 && vehSpeed < 0.45) {
      this.settleTimer += frameDtSec;
      if (this.settleTimer > 1.1) {
        this.finished = true;
        this.running = false;
      }
    } else {
      this.settleTimer = 0;
    }

    if (this.telemetry.elapsedSec > 12) {
      this.finished = true;
      this.running = false;
    }
  }

  private stepPhysics(dt: number) {
    const gravityPx = this.params.gravity * PIXELS_PER_METER;

    // 1. Update Vehicle
    if (this.vehicle) {
      this.stepVehicle(dt, gravityPx);
    }

    // 2. Update Dynamic Crates
    for (const box of this.obstacles) {
      if (!box.dynamic || box.broken) continue;
      box.vy = (box.vy || 0) + gravityPx * dt;
      box.x += (box.vx || 0) * dt;
      box.y += (box.vy || 0) * dt;
      box.angle += (box.va || 0) * dt;
      box.vx = (box.vx || 0) * 0.992;
      box.va = (box.va || 0) * 0.97;

      const halfH = box.h / 2;
      if (box.y + halfH > WORLD_GROUND_Y) {
        box.y = WORLD_GROUND_Y - halfH;
        box.vy = -(box.vy || 0) * 0.25;
        box.vx = (box.vx || 0) * 0.85;
        box.va = (box.va || 0) * 0.7;
      }
    }

    // 3. Update Ragdoll Verlet Nodes
    const damping = 0.996;
    let maxInstantG = 0;

    for (let i = 0; i < this.ragdoll.nodes.length; i++) {
      const n = this.ragdoll.nodes[i];
      if (n.pinned) continue;

      const vx = (n.x - n.oldX) * damping;
      const vy = (n.y - n.oldY) * damping;

      n.oldX = n.x;
      n.oldY = n.y;

      n.x += vx;
      n.y += vy + gravityPx * dt * dt;
    }

    // 4. Keep dummy seated inside vehicle if attached
    if (this.attachedToVehicle && this.vehicle) {
      this.constrainDummyToVehicle(dt);
    }

    // 5. Solve Ragdoll Bone Constraints
    solveRagdollConstraints(this.ragdoll, 7);

    // 6. Ragdoll Collisions (Ground + Obstacles + Dynamic Vehicle)
    for (let i = 0; i < this.ragdoll.nodes.length; i++) {
      const n = this.ragdoll.nodes[i];
      const prevVx = (n.x - n.oldX) / Math.max(dt, 0.0001);
      const prevVy = (n.y - n.oldY) / Math.max(dt, 0.0001);

      // Ground collision
      if (n.y + n.radius > WORLD_GROUND_Y) {
        const hitMattress =
          this.scenarioId === 'scaffold' && this.params.safetyPrimary && n.x > 370 && n.x < 710;

        n.y = WORLD_GROUND_Y - n.radius;
        const vy = (n.y - n.oldY);
        const vx = (n.x - n.oldX);
        const friction = hitMattress ? 0.45 : 0.78;
        const bounce = hitMattress ? 0.08 : 0.22;

        n.oldX = n.x - vx * friction;
        n.oldY = n.y + vy * bounce;

        const deltaV = Math.abs(prevVy) / PIXELS_PER_METER;
        if (deltaV > 3.2 && !hitMattress) {
          const g = this.registerNodeImpact(n, deltaV * 2.4, 'body');
          maxInstantG = Math.max(maxInstantG, g);
        }
      }

      // Obstacle collisions
      for (const box of this.obstacles) {
        if (box.broken) continue;
        const hit = this.collideCircleOBB(n, box, dt);
        if (hit > 0) {
          maxInstantG = Math.max(maxInstantG, hit);
        }
      }

      // Pedestrian vehicle collision against ragdoll
      if (
        this.vehicle &&
        (this.vehicle.type === 'ped_vehicle' || (!this.attachedToVehicle && this.vehicle.type === 'car'))
      ) {
        const hitG = this.collideDummyWithVehicle(n, this.vehicle, dt);
        if (hitG > 0) maxInstantG = Math.max(maxInstantG, hitG);
      }

      // Clamp left boundary
      if (n.x < 20) {
        n.x = 20;
        n.oldX = n.x + Math.abs(prevVx) * dt * 0.3;
      }
    }

    // Update live telemetry
    const dummySpeedMs = this.getDummySpeedPx() / PIXELS_PER_METER;
    const vehSpeedMs = this.vehicle ? Math.hypot(this.vehicle.vx, this.vehicle.vy) / PIXELS_PER_METER : 0;
    const activeSpeedMs = this.attachedToVehicle ? vehSpeedMs : Math.max(dummySpeedMs, vehSpeedMs * 0.6);

    this.telemetry.speedKmh = Math.round(activeSpeedMs * 3.6);
    this.telemetry.energyKj = Number((0.5 * 78 * activeSpeedMs * activeSpeedMs / 1000).toFixed(1));
    this.telemetry.currentG = Number((maxInstantG > 0 ? maxInstantG : this.telemetry.currentG * 0.9).toFixed(1));
  }

  private stepVehicle(dt: number, gravityPx: number) {
    const v = this.vehicle!;
    const p = this.params;

    if (v.type === 'car') {
      // Gravity
      v.vy += gravityPx * dt;
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      v.angle += v.vAngle * dt;

      // Ground contact
      const bottomY = v.y + 34;
      if (bottomY >= WORLD_GROUND_Y) {
        v.y = WORLD_GROUND_Y - 34;
        if (v.vy > 120) {
          this.shake = Math.max(this.shake, 5);
          crashAudio.playImpact(0.4, 'metal', this.slowMo);
        }
        v.vy = Math.min(0, -v.vy * 0.15);
        v.angle *= 0.85;
        v.vAngle *= 0.8;
        if (!v.crashed) {
          // Maintain cruise velocity until crash
          v.vx = v.vx * 0.96 + v.targetSpeedPx * 0.04;
        } else {
          v.vx *= 0.985;
        }
      }

      // Ramp interaction
      const ramp = this.obstacles.find((o) => o.id === 'car_ramp');
      if (ramp && !v.crashed) {
        const halfW = ramp.w / 2;
        if (v.x + 50 > ramp.x - halfW && v.x - 40 < ramp.x + halfW) {
          const t = (v.x - (ramp.x - halfW)) / ramp.w;
          const rampHeight = Math.sin(-ramp.angle) * ramp.w * Math.min(1, Math.max(0, t));
          const targetY = WORLD_GROUND_Y - 34 - rampHeight;
          if (v.y > targetY) {
            v.y = targetY;
            v.angle = ramp.angle;
            v.vy = Math.sin(ramp.angle) * v.vx;
          }
        }
      }

      v.wheelAngle += (v.vx * dt) / 16;

      // Oncoming vehicle update
      if (v.oncomingX !== undefined && v.oncomingVx !== undefined) {
        v.oncomingX += v.oncomingVx * dt;
        if (v.crashed) {
          v.oncomingVx *= 0.97;
        }
        // Check head-on collision
        if (!v.crashed && v.x + v.w / 2 >= v.oncomingX - 95) {
          this.handleCarCrash(v, 1.35);
          v.oncomingVx = v.vx * 0.4;
          v.oncomingCrumple = 0.85;
        }
      }

      // Obstacle collisions for Car
      if (!v.crashed) {
        for (const obs of this.obstacles) {
          if (obs.kind === 'ramp' || obs.broken) continue;
          if (
            v.x + v.w / 2 >= obs.x - obs.w / 2 &&
            v.x - v.w / 2 <= obs.x + obs.w / 2 &&
            v.y + v.h / 2 >= obs.y - obs.h / 2
          ) {
            if (obs.kind === 'crate') {
              obs.vx = v.vx * 0.85;
              obs.vy = -180 - Math.random() * 140;
              obs.va = (Math.random() - 0.5) * 8;
              if (Math.hypot(v.vx, v.vy) > 320) {
                obs.broken = true;
                this.spawnBurst(obs.x, obs.y, 12, 'debris', '#d97706');
                crashAudio.playImpact(0.5, 'wood', this.slowMo);
              }
            } else {
              this.handleCarCrash(v, 1.0);
              v.x = obs.x - obs.w / 2 - v.w / 2 + v.crumple * 28;
            }
          }
        }
      }
    } else if (v.type === 'plane') {
      // Aerodynamic descent + gravity
      v.vy += gravityPx * 0.48 * dt;
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      v.angle = v.angle * 0.98 + Math.atan2(v.vy, Math.max(60, v.vx)) * 0.02;

      const bellyOffset = v.gearDown ? 38 : 22;
      if (v.y + bellyOffset >= WORLD_GROUND_Y) {
        v.y = WORLD_GROUND_Y - bellyOffset;
        const impactVy = Math.abs(v.vy);
        if (impactVy > 65) {
          const intensity = Math.min(1, impactVy / 380);
          this.shake = Math.max(this.shake, 14 * intensity);
          crashAudio.playImpact(intensity, 'metal', this.slowMo);
          this.spawnBurst(v.x + 20, WORLD_GROUND_Y - 4, 18, 'spark', '#fb923c');
          this.spawnBurst(v.x - 30, WORLD_GROUND_Y - 8, 8, 'smoke', '#94a3b8');

          const impactG = (impactVy / PIXELS_PER_METER) * 1.9;
          this.applyVehicleGToSeatedDummy(impactG * (v.gearDown ? 0.55 : 1.0));

          if (!v.gearDown || impactVy > 220) {
            v.gearDown = false;
            v.crumple = Math.min(1, v.crumple + intensity * 0.5);
            if (!v.detachedWing && impactVy > 190) {
              v.detachedWing = true;
              this.spawnPopup(v.x, v.y - 45, '¡ALA DESPRENDIDA!', '#ef4444');
            }
          }
        }

        v.vy = Math.min(0, -v.vy * (v.gearDown ? 0.25 : 0.12));
        v.angle *= 0.85;
        v.vx *= v.gearDown ? 0.992 : 0.982;

        // Runway scrape sparks when skidding
        if (Math.abs(v.vx) > 90 && !v.gearDown && Math.random() < 0.45) {
          this.particles.push({
            x: v.x + (Math.random() - 0.5) * 90,
            y: WORLD_GROUND_Y - 2,
            vx: -v.vx * 0.35 + (Math.random() - 0.5) * 80,
            vy: -40 - Math.random() * 140,
            size: 2.5,
            life: 0.35,
            maxLife: 0.35,
            color: '#fbbf24',
            kind: 'spark',
          });
        }
      }

      // Runway obstacle collision
      if (!v.crashed) {
        for (const obs of this.obstacles) {
          if (obs.broken) continue;
          if (
            v.x + v.w / 2 >= obs.x - obs.w / 2 &&
            v.x - v.w / 2 <= obs.x + obs.w / 2 &&
            v.y + v.h / 2 >= obs.y - obs.h / 2
          ) {
            if (obs.kind === 'crate') {
              obs.broken = true;
              v.vx *= 0.86;
              this.spawnBurst(obs.x, obs.y, 18, 'debris', '#f59e0b');
              this.spawnBurst(obs.x, obs.y, 12, 'spark', '#fb923c');
              crashAudio.playImpact(0.75, 'metal', this.slowMo);
            } else {
              v.crashed = true;
              v.crumple = 1;
              v.detachedWing = true;
              this.shake = 22;
              this.autoSlowMoTimer = 0.8;
              crashAudio.playImpact(1, 'metal', this.slowMo);
              this.spawnBurst(v.x + v.w / 2, v.y, 35, 'spark', '#fb923c');
              this.spawnBurst(v.x + v.w / 2, v.y, 18, 'smoke', '#64748b');

              const crashG = (Math.abs(v.vx) / PIXELS_PER_METER) * 1.85;
              this.applyVehicleGToSeatedDummy(crashG);

              if (!p.safetySecondary && this.attachedToVehicle) {
                this.attachedToVehicle = false;
                this.telemetry.ejected = true;
                setRagdollVelocity(this.ragdoll, v.vx * 0.85, -240, dt);
              }
              v.vx = -v.vx * 0.14;
              v.x = obs.x - obs.w / 2 - v.w / 2 + 24;
            }
          }
        }
      } else {
        v.vx *= 0.96;
      }
    } else if (v.type === 'bike') {
      v.vy += gravityPx * dt;
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      v.angle += v.vAngle * dt;

      if (v.y + 22 >= WORLD_GROUND_Y) {
        v.y = WORLD_GROUND_Y - 22;
        v.vy = Math.min(0, -v.vy * 0.2);
        v.angle *= 0.88;
        if (!v.crashed) {
          v.vx = v.vx * 0.96 + v.targetSpeedPx * 0.04;
        } else {
          v.vx *= 0.96;
        }
      }

      // Ramp
      const ramp = this.obstacles.find((o) => o.id === 'bike_ramp');
      if (ramp && !v.crashed) {
        const halfW = ramp.w / 2;
        if (v.x + 25 > ramp.x - halfW && v.x - 20 < ramp.x + halfW) {
          const t = (v.x - (ramp.x - halfW)) / ramp.w;
          const rampHeight = Math.sin(-ramp.angle) * ramp.w * Math.min(1, Math.max(0, t));
          const targetY = WORLD_GROUND_Y - 22 - rampHeight;
          if (v.y > targetY) {
            v.y = targetY;
            v.angle = ramp.angle;
            v.vy = Math.sin(ramp.angle) * v.vx;
          }
        }
      }

      v.wheelAngle += (v.vx * dt) / 14;

      // Front brake lockup ("endo") right before obstacle
      if (p.safetySecondary && !this.endoTriggered && v.x > 690 && !v.crashed) {
        this.endoTriggered = true;
        v.vAngle = 6.2;
        v.vx *= 0.55;
        this.attachedToVehicle = false;
        this.telemetry.ejected = true;
        setRagdollVelocity(this.ragdoll, v.vx * 1.45, -210, dt);
        this.spawnPopup(v.x, v.y - 45, '¡BLOQUEO FRONTAL!', '#f59e0b');
      }

      // Collide bike with curb/car/wall
      if (!v.crashed) {
        for (const obs of this.obstacles) {
          if (obs.kind === 'ramp' || obs.broken) continue;
          if (
            v.x + v.w / 2 >= obs.x - obs.w / 2 &&
            v.x - v.w / 2 <= obs.x + obs.w / 2 &&
            v.y + 20 >= obs.y - obs.h / 2 &&
            v.y - 20 <= obs.y + obs.h / 2
          ) {
            if (obs.kind === 'crate') {
              obs.broken = true;
              v.vx *= 0.72;
              this.spawnBurst(obs.x, obs.y, 12, 'debris', '#d97706');
              crashAudio.playImpact(0.5, 'wood', this.slowMo);
            } else {
              v.crashed = true;
              v.crumple = 1;
              v.vAngle = 7.5;
              this.shake = 10;
              crashAudio.playImpact(0.8, 'metal', this.slowMo);
              this.spawnBurst(v.x + 28, v.y, 16, 'spark', '#fbbf24');

              if (this.attachedToVehicle) {
                this.attachedToVehicle = false;
                this.telemetry.ejected = true;
                setRagdollVelocity(this.ragdoll, v.vx * 1.05, -230, dt);
              }
              v.vx = -v.vx * 0.2;
            }
          }
        }
      }
    } else if (v.type === 'ped_vehicle') {
      const crosswalkX = 780;
      const brakeDistPx = p.angle * PIXELS_PER_METER;

      if (p.safetyPrimary && v.x + v.w / 2 >= crosswalkX - brakeDistPx && v.vx > 0) {
        v.braking = true;
        const decel = 11.5 * PIXELS_PER_METER; // strong ABS braking
        v.vx = Math.max(0, v.vx - decel * dt);

        // Skid marks + smoke
        if (v.vx > 40) {
          this.skidMarks.push({ x1: v.x - v.w * 0.35, x2: v.x - v.w * 0.35 + 8, y: WORLD_GROUND_Y - 2 });
          if (Math.random() < 0.35) {
            this.particles.push({
              x: v.x - v.w * 0.3,
              y: WORLD_GROUND_Y - 6,
              vx: -30 - Math.random() * 40,
              vy: -15 - Math.random() * 35,
              size: 7 + Math.random() * 6,
              life: 0.45,
              maxLife: 0.45,
              color: '#cbd5e1',
              kind: 'smoke',
            });
          }
        }
      }

      // Auto-jump reaction
      if (p.safetySecondary && !this.jumpTriggered && v.x + v.w / 2 >= crosswalkX - 135 && v.vx > 45) {
        this.triggerSecondaryAction();
      }

      v.x += v.vx * dt;
      v.wheelAngle += (v.vx * dt) / 18;

      if (v.x + v.w / 2 >= 1420) {
        v.vx = 0;
      }
    }
  }

  private handleCarCrash(v: VehicleState, multiplier: number) {
    const p = this.params;
    v.crashed = true;
    const speedMs = Math.abs(v.vx) / PIXELS_PER_METER;
    v.crumple = Math.min(1, speedMs / 35);
    this.shake = Math.min(26, speedMs * 0.55);
    this.autoSlowMoTimer = speedMs > 18 ? 0.75 : 0.3;

    crashAudio.playImpact(Math.min(1, speedMs / 35), 'metal', this.slowMo);
    this.spawnBurst(v.x + v.w / 2, v.y, 26, 'spark', '#fb923c');
    this.spawnBurst(v.x + 28, v.y - 16, 16, 'glass', '#bae6fd');
    this.spawnBurst(v.x + v.w / 2, v.y - 10, 14, 'smoke', '#94a3b8');

    if (p.safetySecondary) {
      v.airbag = true;
      this.telemetry.airbagDeployed = true;
    }

    const baseG = speedMs * 1.95 * multiplier;

    if (p.safetyPrimary) {
      // Seatbelt keeps dummy in cabin; airbag cuts head/torso G in half!
      const mitigation = p.safetySecondary ? 0.38 : 0.68;
      this.applyVehicleGToSeatedDummy(baseG * mitigation);
      this.spawnPopup(
        v.x,
        v.y - 60,
        p.safetySecondary ? 'AIRBAG + CINTURÓN' : 'CINTURÓN ACTIVO',
        p.safetySecondary ? '#10b981' : '#f59e0b'
      );
    } else {
      // Eject violently through windshield!
      this.attachedToVehicle = false;
      this.telemetry.ejected = true;
      crashAudio.playImpact(0.85, 'glass', this.slowMo);
      setRagdollVelocity(this.ragdoll, v.vx * 0.98, -195 - speedMs * 4, 1 / 120);
      this.spawnPopup(v.x + 15, v.y - 65, '¡EYECTADO POR PARABRISAS!', '#ef4444');
    }

    v.vx = -v.vx * 0.16;
  }

  private applyVehicleGToSeatedDummy(gForce: number) {
    const clampedG = Math.min(140, Math.max(4, gForce));
    this.telemetry.peakG = Math.max(this.telemetry.peakG, Number(clampedG.toFixed(1)));
    this.telemetry.impactsCount += 1;

    const headScale = this.params.safetySecondary ? 0.45 : 1.0;
    this.addStress('torso', clampedG * 0.75);
    this.addStress('head', clampedG * 0.9 * headScale);
    this.addStress('arms', clampedG * 0.45);
    this.addStress('legs', clampedG * 0.55);

    this.telemetry.score += Math.round(clampedG * 14);
    this.spawnPopup(
      this.ragdoll.nodes[0].x,
      this.ragdoll.nodes[0].y - 32,
      `${Math.round(clampedG)}G`,
      clampedG > 45 ? '#ef4444' : '#f59e0b'
    );
  }

  private constrainDummyToVehicle(dt: number) {
    const v = this.vehicle!;
    let seatOffsetX = -8;
    let seatOffsetY = -2;
    if (v.type === 'plane') {
      seatOffsetX = 44;
      seatOffsetY = -4;
    } else if (v.type === 'bike') {
      seatOffsetX = -2;
      seatOffsetY = -14;
    }

    const cos = Math.cos(v.angle);
    const sin = Math.sin(v.angle);
    const anchorX = v.x + seatOffsetX * cos - seatOffsetY * sin;
    const anchorY = v.y + seatOffsetX * sin + seatOffsetY * cos;

    const pelvis = this.ragdoll.nodes[3];
    const chest = this.ragdoll.nodes[2];

    // Pin pelvis to seat
    pelvis.x = anchorX;
    pelvis.y = anchorY;
    pelvis.oldX = anchorX - v.vx * dt;
    pelvis.oldY = anchorY - v.vy * dt;

    // Gentle upright posture spring for chest when vehicle hasn't crashed
    const targetChestX = anchorX + (v.type === 'bike' ? 6 : -2) * cos + 14 * sin;
    const targetChestY = anchorY + (v.type === 'bike' ? 6 : -2) * sin - 14 * cos;
    const pull = v.crashed ? 0.18 : 0.45;
    chest.x += (targetChestX - chest.x) * pull;
    chest.y += (targetChestY - chest.y) * pull;
  }

  private collideDummyWithVehicle(n: { x: number; y: number; oldX: number; oldY: number; radius: number; zone: 'head' | 'torso' | 'arms' | 'legs'; stress: number }, v: VehicleState, dt: number): number {
    const halfW = v.w / 2;
    const halfH = v.h / 2;
    const dx = n.x - v.x;
    const dy = n.y - v.y;

    if (Math.abs(dx) < halfW + n.radius && Math.abs(dy) < halfH + n.radius) {
      const overlapX = halfW + n.radius - Math.abs(dx);
      const overlapY = halfH + n.radius - Math.abs(dy);

      const relVx = ((n.x - n.oldX) / dt) - v.vx;
      const relVy = ((n.y - n.oldY) / dt) - v.vy;
      const relSpeedMs = Math.hypot(relVx, relVy) / PIXELS_PER_METER;

      if (overlapX < overlapY) {
        const sign = dx > 0 ? 1 : -1;
        n.x += overlapX * sign;
        // Sedan launches pedestrian upward over the hood!
        const scoopUp = v.variant === 'sedan' ? -Math.abs(v.vx) * 0.55 : v.variant === 'van' ? -Math.abs(v.vx) * 0.25 : -40;
        n.oldX = n.x - (v.vx * 1.15) * dt;
        n.oldY = n.y - scoopUp * dt;
      } else {
        const sign = dy > 0 ? 1 : -1;
        n.y += overlapY * sign;
        n.oldX = n.x - v.vx * 0.8 * dt;
        n.oldY = n.y + (n.y - n.oldY) * 0.2;
      }

      if (relSpeedMs > 3.5) {
        this.autoSlowMoTimer = Math.max(this.autoSlowMoTimer, 0.55);
        this.shake = Math.max(this.shake, Math.min(20, relSpeedMs * 0.7));
        return this.registerNodeImpact(n, relSpeedMs * 2.5, 'body');
      }
    }
    return 0;
  }

  private collideCircleOBB(
    n: { x: number; y: number; oldX: number; oldY: number; radius: number; zone: 'head' | 'torso' | 'arms' | 'legs'; stress: number },
    box: BoxObstacle,
    dt: number
  ): number {
    const cos = Math.cos(-box.angle);
    const sin = Math.sin(-box.angle);
    const dx = n.x - box.x;
    const dy = n.y - box.y;

    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    const halfW = box.w / 2;
    const halfH = box.h / 2;

    const closestX = Math.max(-halfW, Math.min(halfW, localX));
    const closestY = Math.max(-halfH, Math.min(halfH, localY));

    let distX = localX - closestX;
    let distY = localY - closestY;
    const distSq = distX * distX + distY * distY;

    if (distSq >= n.radius * n.radius) return 0;

    let nxLocal = 0;
    let nyLocal = 0;
    let penetration = 0;

    if (distSq > 0.0001) {
      const d = Math.sqrt(distSq);
      nxLocal = distX / d;
      nyLocal = distY / d;
      penetration = n.radius - d;
    } else {
      const penX = halfW - Math.abs(localX);
      const penY = halfH - Math.abs(localY);
      if (penX < penY) {
        nxLocal = localX >= 0 ? 1 : -1;
        penetration = penX + n.radius;
      } else {
        nyLocal = localY >= 0 ? 1 : -1;
        penetration = penY + n.radius;
      }
    }

    // Rotate normal back to world space
    const wCos = Math.cos(box.angle);
    const wSin = Math.sin(box.angle);
    const nx = nxLocal * wCos - nyLocal * wSin;
    const ny = nxLocal * wSin + nyLocal * wCos;

    const vx = n.x - n.oldX;
    const vy = n.y - n.oldY;

    n.x += nx * penetration;
    n.y += ny * penetration;

    const vn = vx * nx + vy * ny;
    if (vn < 0) {
      const restitution = box.restitution ?? 0.25;
      const friction = box.friction ?? 0.6;
      const tx = -ny;
      const ty = nx;
      const vt = vx * tx + vy * ty;

      const newVx = tx * vt * (1 - friction * 0.25) - nx * vn * restitution;
      const newVy = ty * vt * (1 - friction * 0.25) - ny * vn * restitution;

      n.oldX = n.x - newVx;
      n.oldY = n.y - newVy;

      const impactSpeedMs = Math.abs(vn) / (dt * PIXELS_PER_METER);

      // Push dynamic crate
      if (box.dynamic) {
        box.vx = (box.vx || 0) + nx * (-impactSpeedMs * 16);
        box.vy = (box.vy || 0) + ny * (-impactSpeedMs * 12);
        box.va = (box.va || 0) + (Math.random() - 0.5) * 4;
        if (box.breakable && impactSpeedMs > 6.5) {
          box.broken = true;
          this.spawnBurst(box.x, box.y, 12, 'debris', '#d97706');
          crashAudio.playImpact(0.55, 'wood', this.slowMo);
        }
      }

      if (impactSpeedMs > 3.2 && box.kind !== 'mattress') {
        return this.registerNodeImpact(n, impactSpeedMs * 2.3, box.kind === 'crate' ? 'wood' : 'body');
      }
    }

    return 0;
  }

  private registerNodeImpact(
    n: { x: number; y: number; zone: 'head' | 'torso' | 'arms' | 'legs'; stress: number },
    rawG: number,
    soundKind: 'body' | 'metal' | 'glass' | 'wood'
  ): number {
    // Helmet mitigation for head zone
    const hasHelmet =
      (this.scenarioId === 'bike' && this.params.safetyPrimary) ||
      ((this.scenarioId === 'stairs' || this.scenarioId === 'scaffold') && this.params.safetySecondary);

    const g = n.zone === 'head' && hasHelmet ? rawG * 0.36 : rawG;
    if (g < 5.5) return 0;

    this.addStress(n.zone, g * 0.85);
    n.stress = Math.min(100, n.stress + g * 1.1);

    this.telemetry.peakG = Math.max(this.telemetry.peakG, Number(g.toFixed(1)));
    this.telemetry.impactsCount += 1;
    this.telemetry.score += Math.round(g * 12);

    this.shake = Math.max(this.shake, Math.min(14, g * 0.25));
    crashAudio.playImpact(Math.min(1, g / 45), soundKind, this.slowMo);

    if (g > 18) {
      this.spawnBurst(n.x, n.y, 8, 'spark', g > 40 ? '#ef4444' : '#f59e0b');
      const zoneLabel =
        n.zone === 'head' ? 'Cabeza' : n.zone === 'torso' ? 'Torso' : n.zone === 'arms' ? 'Brazos' : 'Piernas';
      this.spawnPopup(
        n.x,
        n.y - 18,
        `${Math.round(g)}G`,
        g > 42 ? `Impacto · ${zoneLabel}` : undefined,
        g > 42 ? '#ef4444' : '#f59e0b'
      );
    }

    return g;
  }

  private addStress(zone: keyof BodyStressMap, amount: number) {
    this.telemetry.bodyStress[zone] = Math.min(100, Math.round(this.telemetry.bodyStress[zone] + amount));
  }

  private getDummySpeedPx(): number {
    const chest = this.ragdoll.nodes[2];
    const vx = (chest.x - chest.oldX) * 120;
    const vy = (chest.y - chest.oldY) * 120;
    return Math.hypot(vx, vy);
  }

  private spawnBurst(x: number, y: number, count: number, kind: Particle['kind'], color: string) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 260;
      const life = 0.35 + Math.random() * 0.55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 60,
        size: kind === 'smoke' ? 10 + Math.random() * 10 : 2.5 + Math.random() * 4,
        life,
        maxLife: life,
        color,
        kind,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  private spawnPopup(x: number, y: number, text: string, color = '#f59e0b', subtext?: string) {
    if (this.popups.length > 10) this.popups.shift();
    this.popups.push({
      x,
      y,
      vy: -36,
      text,
      subtext,
      color,
      life: 1.15,
      maxLife: 1.15,
    });
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.kind !== 'smoke') {
        pt.vy += 480 * dt;
      } else {
        pt.vx *= 0.97;
        pt.vy -= 22 * dt;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.rot !== undefined && pt.vRot !== undefined) {
        pt.rot += pt.vRot * dt;
      }
    }
  }

  private updatePopups(dt: number) {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.96;
    }
  }

  private updateCamera(dt: number) {
    const chest = this.ragdoll.nodes[2];
    const targetCenterX = this.attachedToVehicle && this.vehicle ? this.vehicle.x : chest.x;
    const targetCamX = Math.max(0, targetCenterX - CANVAS_W * 0.42);
    const targetCamY = Math.min(0, chest.y - CANVAS_H * 0.42);

    const lerp = 1 - Math.exp(-7 * dt);
    this.cameraX += (targetCamX - this.cameraX) * lerp;
    this.cameraY += (targetCamY - this.cameraY) * lerp;
  }

  private recordReplayFrame() {
    this.replayFrames.push({
      nodes: this.ragdoll.nodes.map((n) => ({ x: n.x, y: n.y, stress: n.stress })),
      vehicle: this.vehicle
        ? {
            x: this.vehicle.x,
            y: this.vehicle.y,
            vx: this.vehicle.vx,
            vy: this.vehicle.vy,
            angle: this.vehicle.angle,
            crumple: this.vehicle.crumple,
            wheelAngle: this.vehicle.wheelAngle,
            detachedWing: this.vehicle.detachedWing,
            airbag: this.vehicle.airbag,
            gearDown: this.vehicle.gearDown,
            variant: this.vehicle.variant,
          }
        : undefined,
      dynamicBoxes: this.obstacles
        .filter((o) => o.dynamic)
        .map((o) => ({ x: o.x, y: o.y, angle: o.angle, broken: o.broken })),
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      shake: this.shake,
      telemetry: {
        ...this.telemetry,
        bodyStress: { ...this.telemetry.bodyStress },
      },
    });
  }

  public applyReplayFrame(index: number): TelemetryData | null {
    const frame = this.replayFrames[index];
    if (!frame) return null;

    for (let i = 0; i < this.ragdoll.nodes.length; i++) {
      const fn = frame.nodes[i];
      if (fn) {
        this.ragdoll.nodes[i].x = fn.x;
        this.ragdoll.nodes[i].y = fn.y;
        this.ragdoll.nodes[i].stress = fn.stress;
      }
    }

    if (this.vehicle && frame.vehicle) {
      this.vehicle.x = frame.vehicle.x;
      this.vehicle.y = frame.vehicle.y;
      this.vehicle.angle = frame.vehicle.angle;
      this.vehicle.crumple = frame.vehicle.crumple;
      this.vehicle.wheelAngle = frame.vehicle.wheelAngle;
      this.vehicle.detachedWing = Boolean(frame.vehicle.detachedWing);
      this.vehicle.airbag = Boolean(frame.vehicle.airbag);
      this.vehicle.gearDown = Boolean(frame.vehicle.gearDown);
    }

    const dynBoxes = this.obstacles.filter((o) => o.dynamic);
    for (let i = 0; i < dynBoxes.length; i++) {
      const fb = frame.dynamicBoxes[i];
      if (fb) {
        dynBoxes[i].x = fb.x;
        dynBoxes[i].y = fb.y;
        dynBoxes[i].angle = fb.angle;
        dynBoxes[i].broken = fb.broken;
      }
    }

    this.cameraX = frame.cameraX;
    this.cameraY = frame.cameraY;
    this.shake = frame.shake;
    return frame.telemetry;
  }

  public render(ctx: CanvasRenderingContext2D) {
    ctx.save();

    // Background laboratory gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    bgGrad.addColorStop(0, '#131722');
    bgGrad.addColorStop(0.75, '#1a202e');
    bgGrad.addColorStop(1, '#11141c');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const shakeX = (Math.random() - 0.5) * this.shake * 1.4;
    const shakeY = (Math.random() - 0.5) * this.shake * 1.4;

    ctx.translate(-this.cameraX + shakeX, -this.cameraY + shakeY);

    // Calibrated Crash-Lab Wall Grid & Distance Markers
    this.drawLabGrid(ctx);

    // Scenario-specific background props (crosswalk stripes, runway lights, scaffold pillars)
    this.drawScenarioProps(ctx);

    // Skid marks
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.lineWidth = 5;
    for (const s of this.skidMarks) {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y);
      ctx.lineTo(s.x2, s.y);
      ctx.stroke();
    }

    // Ground asphalt slab
    ctx.fillStyle = '#0f131b';
    ctx.fillRect(this.cameraX - 200, WORLD_GROUND_Y, CANVAS_W + 400, 300);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(this.cameraX - 200, WORLD_GROUND_Y);
    ctx.lineTo(this.cameraX + CANVAS_W + 200, WORLD_GROUND_Y);
    ctx.stroke();

    // Obstacles
    for (const obs of this.obstacles) {
      if (!obs.broken) this.drawObstacle(ctx, obs);
    }

    // Vehicle
    if (this.vehicle) {
      this.drawVehicle(ctx, this.vehicle);
    }

    // Crash Test Dummy
    const hasHelmet =
      (this.scenarioId === 'bike' && this.params.safetyPrimary) ||
      ((this.scenarioId === 'stairs' || this.scenarioId === 'scaffold') && this.params.safetySecondary);

    const anchorX = this.vehicle ? this.vehicle.x - 8 : undefined;
    const anchorY = this.vehicle ? this.vehicle.y - 2 : undefined;

    drawCrashDummy(ctx, this.ragdoll, {
      helmet: hasHelmet,
      seatbelt:
        this.attachedToVehicle &&
        ((this.scenarioId === 'car' && this.params.safetyPrimary) ||
          (this.scenarioId === 'plane' && this.params.safetySecondary)),
      anchorX,
      anchorY,
    });

    // Interactive Aim Vector in Setup mode for stairs & scaffold
    if (!this.running && !this.finished && (this.scenarioId === 'stairs' || this.scenarioId === 'scaffold')) {
      this.drawAimVector(ctx);
    }

    // Particles
    for (const pt of this.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pt.x, pt.y);
      if (pt.rot) ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;

      if (pt.kind === 'smoke') {
        ctx.beginPath();
        ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'glass') {
        ctx.beginPath();
        ctx.moveTo(-pt.size, -pt.size * 0.5);
        ctx.lineTo(pt.size, 0);
        ctx.lineTo(-pt.size * 0.3, pt.size);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
      }
      ctx.restore();
    }

    // Impact G-Force Popups
    for (const pop of this.popups) {
      const alpha = Math.min(1, pop.life / 0.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 15px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      if (pop.subtext) {
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(pop.subtext, pop.x, pop.y + 15);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawLabGrid(ctx: CanvasRenderingContext2D) {
    const startX = Math.floor((this.cameraX - 200) / (PIXELS_PER_METER * 2)) * (PIXELS_PER_METER * 2);
    const endX = this.cameraX + CANVAS_W + 200;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;

    for (let x = startX; x < endX; x += PIXELS_PER_METER * 2) {
      ctx.beginPath();
      ctx.moveTo(x, -400);
      ctx.lineTo(x, WORLD_GROUND_Y);
      ctx.stroke();

      const meters = Math.round(x / PIXELS_PER_METER);
      if (meters >= 0 && meters % 4 === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.font = '500 11px "IBM Plex Mono", monospace';
        ctx.fillText(`${meters} m`, x + 4, WORLD_GROUND_Y - 8);
      }
    }

    for (let y = WORLD_GROUND_Y - PIXELS_PER_METER * 2; y > -400; y -= PIXELS_PER_METER * 2) {
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
      ctx.stroke();
    }
  }

  private drawScenarioProps(ctx: CanvasRenderingContext2D) {
    if (this.scenarioId === 'pedestrian') {
      // Zebra crosswalk stripes
      ctx.fillStyle = '#e2e8f0';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(725 + i * 22, WORLD_GROUND_Y + 3, 12, 16);
      }
      // Crosswalk pole + pedestrian sign
      ctx.fillStyle = '#475569';
      ctx.fillRect(850, WORLD_GROUND_Y - 135, 6, 135);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(838, WORLD_GROUND_Y - 155, 30, 30);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(840, WORLD_GROUND_Y - 153, 26, 26);
    } else if (this.scenarioId === 'plane') {
      // Runway centerline dashed markings
      ctx.fillStyle = '#cbd5e1';
      for (let x = 80; x < 2400; x += 90) {
        ctx.fillRect(x, WORLD_GROUND_Y + 8, 46, 5);
      }
      // Control tower silhouette in background
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(920, WORLD_GROUND_Y - 220, 28, 220);
      ctx.fillRect(896, WORLD_GROUND_Y - 260, 76, 42);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(904, WORLD_GROUND_Y - 252, 60, 16);
    } else if (this.scenarioId === 'scaffold') {
      // Vertical steel scaffold poles
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 6;
      const topY = this.params.variant === 'high_tower' ? 115 : 175;
      for (const px of [140, 340, 500]) {
        ctx.beginPath();
        ctx.moveTo(px, topY - 40);
        ctx.lineTo(px, WORLD_GROUND_Y);
        ctx.stroke();
      }
      // Diagonal cross-braces
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(140, topY);
      ctx.lineTo(340, WORLD_GROUND_Y);
      ctx.moveTo(340, topY);
      ctx.lineTo(140, WORLD_GROUND_Y);
      ctx.stroke();
    } else if (this.scenarioId === 'stairs') {
      // Handrail along stairs
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(270, 138);
      ctx.lineTo(675, 512);
      ctx.stroke();

      // Wet floor shine if wet
      if (!this.params.safetyPrimary) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.fillRect(190, 173, 75, 5);
        ctx.fillRect(262, 182, 32, 4);
      }
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: BoxObstacle) {
    ctx.save();
    ctx.translate(obs.x, obs.y);
    ctx.rotate(obs.angle);

    if (obs.kind === 'concrete' || obs.kind === 'curb') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);

      // Yellow/black hazard stripe on left face
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, 10, obs.h);
      ctx.fillStyle = '#0f172a';
      for (let sy = -obs.h / 2 + 6; sy < obs.h / 2 - 8; sy += 22) {
        ctx.fillRect(-obs.w / 2, sy, 10, 10);
      }
    } else if (obs.kind === 'ramp') {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
    } else if (obs.kind === 'stair') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, 4);
    } else if (obs.kind === 'crate') {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.beginPath();
      ctx.moveTo(-obs.w / 2, -obs.h / 2);
      ctx.lineTo(obs.w / 2, obs.h / 2);
      ctx.moveTo(obs.w / 2, -obs.h / 2);
      ctx.lineTo(-obs.w / 2, obs.h / 2);
      ctx.stroke();
    } else if (obs.kind === 'mattress') {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
    } else if (obs.kind === 'beam') {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, 4);
    }

    ctx.restore();
  }

  private drawVehicle(ctx: CanvasRenderingContext2D, v: VehicleState) {
    if (v.type === 'car') {
      this.drawCar(ctx, v.x, v.y, v.angle, v.crumple, v.wheelAngle, v.airbag, '#cbd5e1');
      if (v.oncomingX !== undefined) {
        ctx.save();
        ctx.translate(v.oncomingX, WORLD_GROUND_Y - 34);
        ctx.scale(-1, 1);
        this.drawCar(ctx, 0, 0, 0, v.oncomingCrumple || 0, -v.wheelAngle, false, '#ef4444');
        ctx.restore();
      }
    } else if (v.type === 'plane') {
      this.drawPlane(ctx, v);
    } else if (v.type === 'bike') {
      this.drawBike(ctx, v);
    } else if (v.type === 'ped_vehicle') {
      this.drawPedVehicle(ctx, v);
    }
  }

  private drawCar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    crumple: number,
    wheelAngle: number,
    airbag: boolean,
    bodyColor: string
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    const frontLen = 78 - crumple * 30;

    // Chassis lower body
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.roundRect(-78, -16, 78 + frontLen, 32, 6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Cabin / roof outline (open cutaway so dummy is clearly visible!)
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-54, -15);
    ctx.lineTo(-34, -46);
    ctx.lineTo(18, -46);
    ctx.lineTo(36, -15);
    ctx.stroke();

    // Steering wheel
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(26, -15);
    ctx.lineTo(14, -26);
    ctx.stroke();

    // Airbag if deployed
    if (airbag) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(10, -24, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Crash test emblem on door
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-10, -4, 24, 10);

    // Wheels
    this.drawWheel(ctx, -46, 18, 16, wheelAngle);
    this.drawWheel(ctx, frontLen - 28, 18, 16, wheelAngle);

    ctx.restore();
  }

  private drawPlane(ctx: CanvasRenderingContext2D, v: VehicleState) {
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    // Tail fin
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-105, -6);
    ctx.lineTo(-115, -52);
    ctx.lineTo(-82, -52);
    ctx.lineTo(-65, -6);
    ctx.closePath();
    ctx.fill();

    // Fuselage
    const nosePull = v.crumple * 24;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-105, -22, 212 - nosePull, 44, [14, 28, 22, 14]);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Blue airline stripe
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-98, 2, 185 - nosePull, 9);

    // Cockpit window cutout
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(22, -16, 46, 20, 4);
    ctx.fill();

    // Wing (detaches on hard crash)
    if (!v.detachedWing) {
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(-18, 6);
      ctx.lineTo(28, 6);
      ctx.lineTo(8, 22);
      ctx.lineTo(-28, 22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }

    // Landing gear
    if (v.gearDown) {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-20, 22);
      ctx.lineTo(-20, 34);
      ctx.moveTo(64, 22);
      ctx.lineTo(64, 34);
      ctx.stroke();
      this.drawWheel(ctx, -20, 34, 8, v.wheelAngle);
      this.drawWheel(ctx, 64, 34, 7, v.wheelAngle);
    }

    // Spinning propeller blur
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(110 - nosePull, -28);
    ctx.lineTo(110 - nosePull, 28);
    ctx.stroke();

    ctx.restore();
  }

  private drawBike(ctx: CanvasRenderingContext2D, v: VehicleState) {
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    this.drawWheel(ctx, -24, 10, 14, v.wheelAngle);
    this.drawWheel(ctx, 24, 10, 14, v.wheelAngle);

    // Frame triangle
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-24, 10);
    ctx.lineTo(-4, -10);
    ctx.lineTo(18, -10);
    ctx.lineTo(24, 10);
    ctx.moveTo(-4, -10);
    ctx.lineTo(0, 10);
    ctx.lineTo(18, -10);
    ctx.stroke();

    // Handlebars
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(18, -10);
    ctx.lineTo(15, -20);
    ctx.lineTo(22, -20);
    ctx.stroke();

    ctx.restore();
  }

  private drawPedVehicle(ctx: CanvasRenderingContext2D, v: VehicleState) {
    ctx.save();
    ctx.translate(v.x, v.y);

    if (v.variant === 'sedan') {
      this.drawCar(ctx, 0, 0, 0, 0, v.wheelAngle, false, '#38bdf8');
    } else if (v.variant === 'van') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(-80, -34, 160, 62, [8, 18, 4, 4]);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(36, -26, 36, 22);
      this.drawWheel(ctx, -46, 30, 16, v.wheelAngle);
      this.drawWheel(ctx, 48, 30, 16, v.wheelAngle);
    } else {
      // Heavy box truck
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-105, -45, 145, 76);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(-105, -45, 145, 76);

      // Cab
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(42, -26, 62, 57, [4, 12, 4, 4]);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(72, -18, 28, 22);

      this.drawWheel(ctx, -68, 34, 18, v.wheelAngle);
      this.drawWheel(ctx, -20, 34, 18, v.wheelAngle);
      this.drawWheel(ctx, 76, 34, 18, v.wheelAngle);
    }

    ctx.restore();
  }

  private drawWheel(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#020617';
    ctx.stroke();

    // Spokes
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -r * 0.65, Math.sin(a) * -r * 0.65);
      ctx.lineTo(Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAimVector(ctx: CanvasRenderingContext2D) {
    const chest = this.ragdoll.nodes[2];
    const len = 40 + (this.params.speed / 100) * 115;
    const rad = (this.params.angle * Math.PI) / 180;
    const ex = chest.x + Math.cos(rad) * len;
    const ey = chest.y - Math.sin(rad) * len;

    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(chest.x, chest.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);

    // Drag handle circle
    ctx.beginPath();
    ctx.arc(ex, ey, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.fillStyle = '#fef3c7';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillText(`Arrastra para apuntar (${this.params.speed}% · ${this.params.angle}°)`, ex + 14, ey + 4);
    ctx.restore();
  }
}
