import * as CANNON from 'cannon-es';
import { getVehicleSpec } from '../data/vehicleCatalog';
import * as THREE from 'three';
import {
  BodyPartId,
  BodyPartTrauma,
  CrashCustomConfig,
  DismountPose,
  MedicalReport,
} from '../types/simulation3d';
import { getCrashDummyTargetTexture } from './textures';

interface RagdollSegment {
  id: string;
  part: BodyPartId;
  body: CANNON.Body;
  mesh: THREE.Group;
  material: THREE.MeshStandardMaterial;
  peakG: number;
  damagePct: number;
  fractured: boolean;
  lastVel: CANNON.Vec3;
  lastHitMs: number;
}

export type SeatedPosture = 'car' | 'moto' | 'standing' | 'hang_on';

const _upVec = new CANNON.Vec3(0, 1, 0);
const _localUp = new CANNON.Vec3(0, 1, 0);
const _worldUp = new CANNON.Vec3();
const _corrAxis = new CANNON.Vec3();
const _seatPos = new THREE.Vector3();
const _seatEuler = new THREE.Euler();
const _seatQ = new THREE.Quaternion();
const _finalQ = new THREE.Quaternion();

export class Ragdoll3D {
  public segments: RagdollSegment[] = [];
  public constraints: CANNON.Constraint[] = [];
  public group = new THREE.Group();
  public active = false;
  public consciousness = 1.0; // 1.0 = GTA Euphoria muscular brace, 0.0 = limp
  public totalImpacts = 0;
  public fracturesCount = 0;
  public turboScore = 0;
  public peakAltitudeY = 0;
  public maxVerticalDropM = 0;
  public maxImpactSpeedMs = 0;
  public maxVitalImpactSpeedMs = 0;
  public maxHeavyImpactSpeedMs = 0;
  public crushedByMassKg = 0;
  public maxCrushSeverity = 0;
  public landedInWater = false;
  public readonly scaleFactor: number;

  private world: CANNON.World;
  private ragdollMat: CANNON.Material;
  private disposables: { dispose: () => void }[] = [];
  private helmetMesh: THREE.Mesh | null = null;
  private ignoreBody: CANNON.Body | null = null;
  private ignoreBodyUntilMs = 0;
  private segmentBodies = new Set<CANNON.Body>();
  private lastJumpMs = 0;
  private onImpactCallback?: (
    pos: CANNON.Vec3,
    gForce: number,
    part: BodyPartId,
    fracturedNow: boolean
  ) => void;

  constructor(
    world: CANNON.World,
    ragdollMat: CANNON.Material,
    spawnPos: THREE.Vector3,
    hasHelmet: boolean,
    onImpact?: (pos: CANNON.Vec3, gForce: number, part: BodyPartId, fracturedNow: boolean) => void,
    scaleFactor = 1.0
  ) {
    this.world = world;
    this.ragdollMat = ragdollMat;
    this.onImpactCallback = onImpact;
    this.scaleFactor = scaleFactor;
    this.peakAltitudeY = spawnPos.y + 1.2 * scaleFactor;
    this.build(spawnPos, hasHelmet);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposables.push(m);
    return m;
  }

  private build(origin: THREE.Vector3, hasHelmet: boolean) {
    const s = this.scaleFactor;
    const jointRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.22 })
    );
    const targetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: getCrashDummyTargetTexture(),
        roughness: 0.42,
        metalness: 0.1,
      })
    );

    const addTargetDisc = (
      parent: THREE.Group,
      radius: number,
      px: number,
      py: number,
      pz: number,
      rotY = 0
    ) => {
      const discGeo = this.trackGeo(new THREE.CylinderGeometry(radius, radius, 0.008 * s, 18));
      discGeo.rotateX(Math.PI / 2);
      const disc = new THREE.Mesh(discGeo, targetMat);
      disc.position.set(px, py, pz);
      disc.rotation.y = rotY;
      parent.add(disc);
    };

    const makeSeg = (
      id: string,
      part: BodyPartId,
      ox: number,
      oy: number,
      oz: number,
      rx: number,
      ry: number,
      rz: number,
      mass: number,
      isHead = false
    ): RagdollSegment => {
      const sOx = ox * s;
      const sOy = oy * s;
      const sOz = oz * s;
      const sRx = rx * s;
      const sRy = ry * s;
      const sRz = rz * s;
      const sMass = mass * Math.pow(s, 2.4);

      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: part === 'pelvis' ? 0x111827 : 0xfacc15,
          roughness: 0.42,
          metalness: 0.12,
        })
      );

      const segGroup = new THREE.Group();
      if (isHead) {
        const headGeo = this.trackGeo(new THREE.SphereGeometry(sRx, 18, 16));
        const headMesh = new THREE.Mesh(headGeo, mat);
        headMesh.castShadow = true;
        segGroup.add(headMesh);

        // Crash test calibration bands (equator + nose bridge)
        const band = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(sRx * 1.02, sRx * 1.02, 0.032 * s, 16)),
          jointRingMat
        );
        segGroup.add(band);

        const noseStrip = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.022 * s, sRx * 1.45, 0.02 * s)),
          jointRingMat
        );
        noseStrip.position.set(0, 0.01 * s, sRx * 0.92);
        segGroup.add(noseStrip);

        // Fiducial target discs on forehead & both temples
        addTargetDisc(segGroup, 0.038 * s, 0, 0.036 * s, sRx * 0.96, 0);
        addTargetDisc(segGroup, 0.044 * s, -sRx * 0.99, 0.01 * s, 0, -Math.PI / 2);
        addTargetDisc(segGroup, 0.044 * s, sRx * 0.99, 0.01 * s, 0, Math.PI / 2);

        if (hasHelmet) {
          const helmMat = this.trackMat(
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.3 })
          );
          const visorMat = this.trackMat(
            new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.15, metalness: 0.6 })
          );
          const dome = new THREE.Mesh(
            this.trackGeo(new THREE.SphereGeometry(sRx * 1.24, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
            helmMat
          );
          dome.position.y = 0.01 * s;
          const visor = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(sRx * 1.35, 0.07 * s, 0.08 * s)),
            visorMat
          );
          visor.position.set(0, 0.02 * s, sRx * 0.95);
          segGroup.add(dome, visor);
          this.helmetMesh = dome;
        }
      } else {
        const geo = this.trackGeo(
          new THREE.CapsuleGeometry(sRx, Math.max(0.04 * s, sRy * 2 - sRx * 2), 6, 12)
        );
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        segGroup.add(mesh);

        if (part === 'chest') {
          // Black clavicle/neck collar & belt trim + front/back crash-test target badges
          const collar = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(sRx * 0.56, sRx * 0.68, 0.055 * s, 14)),
            jointRingMat
          );
          collar.position.y = sRy * 0.9;
          const chestBand = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(sRx * 1.98, 0.045 * s, sRz * 1.92)),
            jointRingMat
          );
          chestBand.position.y = -sRy * 0.55;
          segGroup.add(collar, chestBand);
          addTargetDisc(segGroup, 0.072 * s, 0, 0.03 * s, sRx * 0.98, 0);
          addTargetDisc(segGroup, 0.068 * s, 0, 0.03 * s, -sRx * 0.98, Math.PI);
        } else if (part === 'pelvis') {
          // Yellow calibration stripes on black pelvis block
          const stripe = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(sRx * 1.96, 0.03 * s, sRz * 2.04)),
            this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 }))
          );
          segGroup.add(stripe);
        } else {
          // Calibration joint sphere at top & black cuff/knee band
          const cap = new THREE.Mesh(
            this.trackGeo(new THREE.SphereGeometry(sRx * 0.96, 10, 10)),
            jointRingMat
          );
          cap.position.y = sRy * 0.72;
          const cuff = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(sRx * 1.03, sRx * 1.03, 0.045 * s, 12)),
            jointRingMat
          );
          cuff.position.y = -sRy * 0.58;
          segGroup.add(cap, cuff);

          if (id === 'lThigh' || id === 'rThigh') {
            addTargetDisc(
              segGroup,
              0.036 * s,
              id === 'lThigh' ? -sRx * 0.98 : sRx * 0.98,
              -sRy * 0.25,
              0,
              id === 'lThigh' ? -Math.PI / 2 : Math.PI / 2
            );
          }
        }
      }

      this.group.add(segGroup);

      const body = new CANNON.Body({
        mass: sMass,
        material: this.ragdollMat,
        linearDamping: 0.16,
        angularDamping: 0.74, // Prevents crazy spinning like a rubber toy!
        position: new CANNON.Vec3(origin.x + sOx, origin.y + sOy, origin.z + sOz),
        shape: isHead
          ? new CANNON.Sphere(sRx)
          : new CANNON.Box(new CANNON.Vec3(sRx, sRy, sRz)),
      });

      const seg: RagdollSegment = {
        id,
        part,
        body,
        mesh: segGroup,
        material: mat,
        peakG: 0,
        damagePct: 0,
        fractured: false,
        lastVel: new CANNON.Vec3(),
        lastHitMs: 0,
      };

      const applySegmentTrauma = (targetSeg: RagdollSegment, gVal: number): boolean => {
        targetSeg.peakG = Math.max(targetSeg.peakG, gVal);
        const excess = Math.max(0, gVal - 8.0);
        const added =
          excess <= 24 ? excess * 1.05 : 24 * 1.05 + (excess - 24) * 1.65;
        targetSeg.damagePct = Math.min(100, targetSeg.damagePct + added);
        if (targetSeg.part !== 'pelvis') {
          const dRatio = targetSeg.damagePct / 100;
          targetSeg.material.color.setRGB(1.0, Math.max(0.16, 0.8 - dRatio * 0.68), 0.08);
        }
        if (!targetSeg.fractured && targetSeg.damagePct >= 40) {
          targetSeg.fractured = true;
          this.fracturesCount += 1;
          return true;
        }
        return false;
      };

      body.addEventListener('collide', (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
        if (!this.active) return;
        const nowMs = performance.now();
        if (this.ignoreBody && e.body === this.ignoreBody && nowMs < this.ignoreBodyUntilMs) {
          return;
        }
        if (nowMs - seg.lastHitMs < 140) return;

        const relVel = Math.abs(e.contact.getImpactVelocityAlongNormal());
        const otherMass = e.body.mass;
        const otherSpeed = e.body.velocity.length();
        const isHeavyDynamic = otherMass >= 500;
        const isMovingHeavy = isHeavyDynamic && otherSpeed >= 1.1;

        if (relVel < 3.0 && !isMovingHeavy) return;
        seg.lastHitMs = nowMs;

        const effectiveImpactVel = Math.max(
          relVel,
          isHeavyDynamic ? otherSpeed * 0.86 : 0
        );

        // Track maximum impact velocity & drop distance on solid surfaces
        const isWaterBed = this.landedInWater && body.position.y < -2.0;
        if (!isWaterBed) {
          this.maxImpactSpeedMs = Math.max(this.maxImpactSpeedMs, effectiveImpactVel);
          if (part === 'head' || part === 'chest' || part === 'pelvis' || part === 'neck') {
            this.maxVitalImpactSpeedMs = Math.max(this.maxVitalImpactSpeedMs, effectiveImpactVel);
          }
          const chestY = this.segments[1]?.body.position.y ?? body.position.y;
          const dropM = Math.max(0, this.peakAltitudeY - chestY);
          this.maxVerticalDropM = Math.max(this.maxVerticalDropM, dropM);
        }

        // Massive vehicles/rubble transfer far higher crushing & blunt energy than light props/ground
        const massMult =
          otherMass >= 3500
            ? Math.min(2.65, 1.82 + Math.log10(otherMass / 3500) * 0.65)
            : otherMass >= 500
            ? 1.52
            : otherMass >= 80
            ? 1.32
            : 1.0;

        if (!isWaterBed && otherMass >= 650) {
          this.crushedByMassKg = Math.max(this.crushedByMassKg, otherMass);
          this.maxHeavyImpactSpeedMs = Math.max(this.maxHeavyImpactSpeedMs, effectiveImpactVel);
          if (part === 'head' || part === 'chest' || part === 'pelvis') {
            const heavyScale =
              otherMass >= 8000 ? 0.56 : otherMass >= 2500 ? 0.38 : 0.24;
            const speedScale = Math.min(1.65, Math.max(0.4, effectiveImpactVel / 7.5));
            this.maxCrushSeverity = Math.min(1, this.maxCrushSeverity + heavyScale * speedScale);
          }
        }

        // Convert normal/kinetic impact delta-V into realistic biomechanical G estimate
        const rawG = effectiveImpactVel * (isWaterBed ? 0.95 : 2.7) * massMult;
        // Helmet absorbs blunt skull impacts in low/moderate falls (less effective against multi-ton crush)
        const helmetFactor =
          hasHelmet && part === 'head'
            ? otherMass >= 3500
              ? 0.78
              : relVel < 16
              ? 0.36
              : 0.65
            : 1.0;
        // Extremity glancing bounces produce less core G than direct vital hits
        const partScale = part === 'arms' || part === 'legs' ? 0.68 : 1.0;
        const gForce = Math.min(185, rawG * helmetFactor * partScale);
        if (gForce < 8.5) return;

        let fracturedNow = applySegmentTrauma(seg, gForce);
        this.totalImpacts += 1;
        this.turboScore += Math.round(gForce * 32 + (fracturedNow ? 650 : 0));

        // Axial spinal shockwave on severe vertical falls or heavy vehicle strikes
        if (!isWaterBed && ((part === 'legs' || part === 'pelvis') && effectiveImpactVel > 11.5 || otherMass >= 3500)) {
          const pelvisSeg = this.segments[0];
          const chestSeg = this.segments[1];
          const headSeg = this.segments[2];
          if (pelvisSeg && part !== 'pelvis') applySegmentTrauma(pelvisSeg, rawG * 0.48);
          if (chestSeg && part !== 'chest') {
            if (applySegmentTrauma(chestSeg, rawG * 0.44)) fracturedNow = true;
          }
          if (headSeg && part !== 'head') {
            applySegmentTrauma(headSeg, rawG * 0.3 * (hasHelmet ? 0.75 : 1.0));
          }
        }

        if (part === 'head' || part === 'chest') {
          this.consciousness = Math.max(
            0,
            this.consciousness - Math.max(0, gForce - 12) * (otherMass >= 2500 ? 0.025 : 0.014)
          );
        }

        if (this.onImpactCallback) {
          this.onImpactCallback(body.position, gForce, part, fracturedNow);
        }
      });

      this.world.addBody(body);
      this.segmentBodies.add(body);
      this.segments.push(seg);
      return seg;
    };

    // Standing human proportions (~1.76m * scaleFactor)
    const pelvis = makeSeg('pelvis', 'pelvis', 0, 0.94, 0, 0.14, 0.11, 0.1, 14);     // 0
    const chest = makeSeg('chest', 'chest', 0, 1.26, 0, 0.16, 0.2, 0.11, 22);         // 1
    const head = makeSeg('head', 'head', 0, 1.63, 0, 0.115, 0.115, 0.115, 5.5, true); // 2

    const lUpperArm = makeSeg('lUpperArm', 'arms', -0.24, 1.32, 0, 0.06, 0.15, 0.06, 3.0); // 3
    const lForearm = makeSeg('lForearm', 'arms', -0.24, 1.02, 0, 0.05, 0.14, 0.05, 2.0);   // 4
    const rUpperArm = makeSeg('rUpperArm', 'arms', 0.24, 1.32, 0, 0.06, 0.15, 0.06, 3.0);  // 5
    const rForearm = makeSeg('rForearm', 'arms', 0.24, 1.02, 0, 0.05, 0.14, 0.05, 2.0);    // 6

    const lThigh = makeSeg('lThigh', 'legs', -0.1, 0.66, 0, 0.08, 0.2, 0.08, 8.0);  // 7
    const lShin = makeSeg('lShin', 'legs', -0.1, 0.26, 0, 0.065, 0.2, 0.065, 5.0);  // 8
    const rThigh = makeSeg('rThigh', 'legs', 0.1, 0.66, 0, 0.08, 0.2, 0.08, 8.0);   // 9
    const rShin = makeSeg('rShin', 'legs', 0.1, 0.26, 0, 0.065, 0.2, 0.065, 5.0);   // 10

    const link = (
      a: RagdollSegment,
      b: RagdollSegment,
      pivA: [number, number, number],
      pivB: [number, number, number],
      angle: number,
      twist: number
    ) => {
      const c = new CANNON.ConeTwistConstraint(a.body, b.body, {
        pivotA: new CANNON.Vec3(pivA[0] * s, pivA[1] * s, pivA[2] * s),
        pivotB: new CANNON.Vec3(pivB[0] * s, pivB[1] * s, pivB[2] * s),
        axisA: new CANNON.Vec3(0, 1, 0),
        axisB: new CANNON.Vec3(0, 1, 0),
        angle,
        twistAngle: twist,
        collideConnected: false,
      });
      this.world.addConstraint(c);
      this.constraints.push(c);
    };

    // Anatomical joint angle limits (prevents hyper-exaggerated bending!)
    link(pelvis, chest, [0, 0.12, 0], [0, -0.2, 0], 0.38, 0.28);
    link(chest, head, [0, 0.22, 0], [0, -0.14, 0], 0.36, 0.35);

    link(chest, lUpperArm, [-0.21, 0.15, 0], [0, 0.14, 0], 1.15, 0.65);
    link(lUpperArm, lForearm, [0, -0.15, 0], [0, 0.14, 0], 0.85, 0.3);

    link(chest, rUpperArm, [0.21, 0.15, 0], [0, 0.14, 0], 1.15, 0.65);
    link(rUpperArm, rForearm, [0, -0.15, 0], [0, 0.14, 0], 0.85, 0.3);

    link(pelvis, lThigh, [-0.1, -0.1, 0], [0, 0.2, 0], 0.95, 0.35);
    link(lThigh, lShin, [0, -0.2, 0], [0, 0.2, 0], 0.72, 0.18);

    link(pelvis, rThigh, [0.1, -0.1, 0], [0, 0.2, 0], 0.95, 0.35);
    link(rThigh, rShin, [0, -0.2, 0], [0, 0.2, 0], 0.72, 0.18);

    this.setKinematic(true);
  }

  public setKinematic(kinematic: boolean) {
    this.active = !kinematic;
    for (const s of this.segments) {
      s.body.type = kinematic ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC;
      s.body.collisionResponse = !kinematic;
      s.body.updateMassProperties();
      if (!kinematic) {
        s.body.wakeUp();
      }
    }
  }

  public setVisible(visible: boolean) {
    this.group.visible = visible;
  }

  public setHeadVisible(visible: boolean) {
    const head = this.segments[2];
    if (head) {
      head.mesh.visible = visible;
    }
  }

  public setIgnoreBodyTemporarily(body: CANNON.Body, durationSec = 0.4) {
    this.ignoreBody = body;
    this.ignoreBodyUntilMs = performance.now() + durationSec * 1000;
  }

  public isIgnoringBody(body: CANNON.Body): boolean {
    return this.ignoreBody === body && performance.now() < this.ignoreBodyUntilMs;
  }

  public getSegmentPart(body: CANNON.Body): BodyPartId | null {
    for (const s of this.segments) {
      if (s.body === body) return s.part;
    }
    return null;
  }

  public getPelvisPos(): THREE.Vector3 {
    const p = this.segments[0].body.position;
    return new THREE.Vector3(p.x, p.y, p.z);
  }

  public getSpeedKmh(): number {
    const v = this.segments[1].body.velocity;
    return Math.round(v.length() * 3.6);
  }

  public applyInstantTrauma(part: BodyPartId, gForce: number, crushingMassKg = 0) {
    let fracturedNow = false;
    const excess = Math.max(0, gForce - 6.5);
    const added =
      excess <= 24 ? excess * 1.15 : 24 * 1.15 + (excess - 24) * 1.65;

    for (const s of this.segments) {
      if (s.part === part) {
        s.peakG = Math.max(s.peakG, gForce);
        s.damagePct = Math.min(100, s.damagePct + added);
        const dRatio = s.damagePct / 100;
        s.material.color.setRGB(1.0, Math.max(0.16, 0.8 - dRatio * 0.68), 0.08);
        if (!s.fractured && s.damagePct >= 38) {
          s.fractured = true;
          this.fracturesCount += 1;
          fracturedNow = true;
        }
      }
    }
    if (crushingMassKg >= 650) {
      this.crushedByMassKg = Math.max(this.crushedByMassKg, crushingMassKg);
      this.maxCrushSeverity = Math.min(
        1,
        this.maxCrushSeverity + Math.min(0.65, gForce / 110)
      );
    }
    if ((part === 'head' || part === 'chest') && gForce >= 26) {
      this.consciousness = Math.max(0, this.consciousness - (gForce - 20) * 0.02);
    }
    this.totalImpacts += 1;
    this.turboScore += Math.round(gForce * 26 + (fracturedNow ? 650 : 0));
  }

  public applyHeavyCrushTick(
    massKg: number,
    relSpeedMs: number,
    dt: number,
    crushParts: BodyPartId[] = ['chest', 'pelvis', 'head']
  ): boolean {
    if (!this.active || dt <= 0) return false;
    const massNorm = Math.min(3.2, Math.max(0.45, Math.sqrt(massKg / 2200)));
    const speedFactor = 0.65 + Math.min(1.6, relSpeedMs * 0.14);

    this.crushedByMassKg = Math.max(this.crushedByMassKg, massKg);
    this.maxHeavyImpactSpeedMs = Math.max(this.maxHeavyImpactSpeedMs, relSpeedMs);
    this.maxImpactSpeedMs = Math.max(this.maxImpactSpeedMs, relSpeedMs);
    this.maxVitalImpactSpeedMs = Math.max(this.maxVitalImpactSpeedMs, relSpeedMs);
    this.maxCrushSeverity = Math.min(
      1,
      this.maxCrushSeverity + dt * 0.95 * massNorm * speedFactor
    );

    const crushG = Math.min(165, 28 * massNorm * speedFactor);
    const dmgDelta = dt * 46 * massNorm * speedFactor;
    let fracturedNow = false;
    const partSet = new Set<BodyPartId>(crushParts);

    for (const s of this.segments) {
      if (!partSet.has(s.part)) continue;
      s.peakG = Math.max(s.peakG, crushG);
      s.damagePct = Math.min(100, s.damagePct + dmgDelta);
      if (s.part !== 'pelvis') {
        const dRatio = s.damagePct / 100;
        s.material.color.setRGB(1.0, Math.max(0.16, 0.8 - dRatio * 0.68), 0.08);
      }
      if (!s.fractured && s.damagePct >= 38) {
        s.fractured = true;
        this.fracturesCount += 1;
        fracturedNow = true;
      }
    }

    this.consciousness = Math.max(0, this.consciousness - dt * 2.4 * massNorm);
    if (this.totalImpacts === 0 || fracturedNow) {
      this.totalImpacts += 1;
    }
    this.turboScore += Math.round(dt * 320 * massNorm + (fracturedNow ? 650 : 0));
    return fracturedNow;
  }

  public launchVelocity(vx: number, vy: number, vz: number, spinFactor = 1.0) {
    this.setKinematic(false);
    this.setVisible(true);
    this.peakAltitudeY = Math.max(this.peakAltitudeY, this.segments[1].body.position.y);
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      // Slight upper-body offset creates realistic stumble/tumble without wild spinning
      const mult = i <= 2 ? 1.08 : 0.95;
      s.body.velocity.set(vx * mult, vy, vz * mult);
      s.body.angularVelocity.set(
        (Math.random() - 0.5) * 2.2 * spinFactor,
        (Math.random() - 0.5) * 1.5 * spinFactor,
        (Math.random() - 0.5) * 2.2 * spinFactor
      );
    }
  }

  public launchWithPose(pose: DismountPose, vx: number, vy: number, vz: number) {
    if (pose === 'superman') {
      this.launchVelocity(vx * 1.28, vy + 3.2, vz * 1.28, 0.35);
      // Pitch torso forward into a horizontal dive
      for (const s of this.segments) {
        s.body.angularVelocity.set(2.8, 0, 0);
      }
      return;
    }
    if (pose === 'backflip') {
      this.launchVelocity(vx * 0.9, vy + 5.8, vz * 0.9, 0.6);
      for (const s of this.segments) {
        s.body.angularVelocity.set(-6.5, (Math.random() - 0.5) * 0.8, 0);
      }
      return;
    }
    if (pose === 'cannonball') {
      this.launchVelocity(vx * 1.15, Math.max(-4, vy - 1.5), vz * 1.15, 0.8);
      for (let i = 7; i <= 10; i++) {
        this.segments[i].body.velocity.y += 2.5;
      }
      return;
    }
    this.launchVelocity(vx, vy, vz, 0.85);
  }

  public positionSeatedAt(
    seatWorldPos: THREE.Vector3,
    quat: THREE.Quaternion,
    vel: CANNON.Vec3,
    posture: SeatedPosture = 'car'
  ) {
    // Segment order: 0 pelvis, 1 chest, 2 head, 3 lUpperArm, 4 lForearm, 5 rUpperArm, 6 rForearm, 7 lThigh, 8 lShin, 9 rThigh, 10 rShin
    type PoseTuple = [ox: number, oy: number, oz: number, rx: number, ry: number, rz: number];
    let poseTable: PoseTuple[];

    if (posture === 'moto') {
      poseTable = [
        [0, 0.06, 0, -0.15, 0, 0],           // pelvis
        [0, 0.34, 0.08, 0.32, 0, 0],         // chest leaning forward
        [0, 0.66, 0.16, 0.08, 0, 0],         // head
        [-0.22, 0.42, 0.16, 1.05, 0, -0.15], // lUpperArm
        [-0.25, 0.42, 0.4, 1.35, 0, -0.1],   // lForearm gripping bars
        [0.22, 0.42, 0.16, 1.05, 0, 0.15],   // rUpperArm
        [0.25, 0.42, 0.4, 1.35, 0, 0.1],     // rForearm
        [-0.17, -0.05, 0.14, 0.85, 0, 0.2],  // lThigh straddling
        [-0.2, -0.32, 0.06, -0.35, 0, 0],    // lShin to footpeg
        [0.17, -0.05, 0.14, 0.85, 0, -0.2],  // rThigh
        [0.2, -0.32, 0.06, -0.35, 0, 0],     // rShin
      ];
    } else if (posture === 'standing') {
      poseTable = [
        [0, 0.88, 0, 0, 0, 0],
        [0, 1.2, 0, 0.08, 0, 0],
        [0, 1.56, 0.03, 0, 0, 0],
        [-0.22, 1.26, 0.08, 0.55, 0, -0.1],
        [-0.2, 1.05, 0.24, 0.95, 0, 0],
        [0.22, 1.26, 0.08, 0.55, 0, 0.1],
        [0.2, 1.05, 0.24, 0.95, 0, 0],
        [-0.11, 0.62, 0.04, 0.12, 0, 0],
        [-0.11, 0.24, 0, -0.12, 0, 0],
        [0.11, 0.62, 0.04, 0.12, 0, 0],
        [0.11, 0.24, 0, -0.12, 0, 0],
      ];
    } else if (posture === 'hang_on') {
      poseTable = [
        [0, 0.12, -0.35, 1.4, 0, 0],
        [0, 0.16, -0.02, 1.48, 0, 0],
        [0, 0.28, 0.34, 0.4, 0, 0],
        [-0.24, 0.14, 0.22, 1.45, 0, -0.15],
        [-0.24, 0.12, 0.5, 1.52, 0, 0],
        [0.24, 0.14, 0.22, 1.45, 0, 0.15],
        [0.24, 0.12, 0.5, 1.52, 0, 0],
        [-0.14, 0.1, -0.66, 1.48, 0, 0.1],
        [-0.16, 0.1, -0.96, 1.48, 0, 0],
        [0.14, 0.1, -0.66, 1.48, 0, -0.1],
        [0.16, 0.1, -0.96, 1.48, 0, 0],
      ];
    } else {
      // 'car' seated driver posture: visible head & chest through windows, arms on steering wheel!
      poseTable = [
        [0, 0.05, 0, -0.12, 0, 0],             // pelvis
        [0, 0.36, -0.04, -0.16, 0, 0],         // chest slightly reclined
        [0, 0.68, -0.05, 0, 0, 0],             // head clearly above shoulder line
        [-0.2, 0.44, 0.1, 1.05, 0, -0.1],      // lUpperArm forward
        [-0.17, 0.42, 0.34, 1.38, 0, 0.08],    // lForearm on steering wheel
        [0.2, 0.44, 0.1, 1.05, 0, 0.1],        // rUpperArm forward
        [0.17, 0.42, 0.34, 1.38, 0, -0.08],    // rForearm on steering wheel
        [-0.11, 0.02, 0.2, 1.42, 0, 0],        // lThigh forward on cushion
        [-0.11, -0.2, 0.38, 0.28, 0, 0],       // lShin down to pedals
        [0.11, 0.02, 0.2, 1.42, 0, 0],         // rThigh forward
        [0.11, -0.2, 0.38, 0.28, 0, 0],        // rShin
      ];
    }

    for (let i = 0; i < this.segments.length && i < poseTable.length; i++) {
      const s = this.segments[i];
      const [ox, oy, oz, rx, ry, rz] = poseTable[i];
      _seatPos
        .set(ox * this.scaleFactor, oy * this.scaleFactor, oz * this.scaleFactor)
        .applyQuaternion(quat)
        .add(seatWorldPos);
      _seatEuler.set(rx, ry, rz);
      _seatQ.setFromEuler(_seatEuler);
      _finalQ.copy(quat).multiply(_seatQ);

      s.body.position.set(_seatPos.x, _seatPos.y, _seatPos.z);
      s.body.quaternion.set(_finalQ.x, _finalQ.y, _finalQ.z, _finalQ.w);
      s.body.velocity.copy(vel);
      s.body.angularVelocity.set(0, 0, 0);
    }
    this.syncMeshes();
  }

  /**
   * GTA 5 Euphoria-style muscle brace:
   * While conscious, applies mild upright stabilization torque on chest/head
   * and prevents excessive flailing so falls look grounded and human-weighted.
   */
  public stepEuphoriaBehavior() {
    if (!this.active || this.consciousness <= 0.15) return;

    const chest = this.segments[1].body;
    const head = this.segments[2].body;
    const strength = 22 * this.consciousness;

    // Gentle upright torque on chest
    chest.quaternion.vmult(_localUp, _worldUp);
    _worldUp.cross(_upVec, _corrAxis);
    chest.torque.x += _corrAxis.x * strength;
    chest.torque.z += _corrAxis.z * strength;

    // Head tries to stay level
    head.quaternion.vmult(_localUp, _worldUp);
    _worldUp.cross(_upVec, _corrAxis);
    head.torque.x += _corrAxis.x * (strength * 0.35);
    head.torque.z += _corrAxis.z * (strength * 0.35);
  }

  /**
   * Player-controlled movement in ragdoll/pedestrian mode:
   * Lets the player recover upright from falls/crashes and walk, run, or steer mid-air anywhere.
   */
  public stepActiveMovement(dirX: number, dirZ: number, speed: number, dt: number) {
    if (!this.active) {
      this.setKinematic(false);
    }
    this.setVisible(true);

    // Ensure conscious muscular balance when player takes control
    this.consciousness = Math.max(this.consciousness, 0.85);
    for (const s of this.segments) {
      s.body.wakeUp();
    }

    const pelvis = this.segments[0].body;
    const chest = this.segments[1].body;
    const head = this.segments[2].body;

    // Strong upright posture recovery so character stands up cleanly after falls/impacts
    for (const [segBody, gain] of [
      [pelvis, 55],
      [chest, 95],
      [head, 28],
    ] as [CANNON.Body, number][]) {
      segBody.quaternion.vmult(_localUp, _worldUp);
      _worldUp.cross(_upVec, _corrAxis);
      segBody.torque.x += _corrAxis.x * gain;
      segBody.torque.z += _corrAxis.z * gain;
    }

    // Gentle standing height assist relative to feet ONLY when settled on feet (never mid-jump)
    const lowestFootY = Math.min(
      this.segments[8].body.position.y,
      this.segments[10].body.position.y
    );
    const desiredChestY = lowestFootY + 1.05;
    if (
      performance.now() - this.lastJumpMs > 420 &&
      chest.position.y < desiredChestY &&
      Math.abs(chest.velocity.y) < 2.2
    ) {
      const lift = Math.min(8.5, (desiredChestY - chest.position.y) * 16);
      chest.velocity.y = Math.max(chest.velocity.y, lift * 0.55);
      pelvis.velocity.y = Math.max(pelvis.velocity.y, lift * 0.42);
    }

    // Smooth horizontal drive on torso + legs so whole body moves cohesively
    const blend = Math.min(1, 10 * dt);
    const targetVx = dirX * speed;
    const targetVz = dirZ * speed;
    chest.velocity.x += (targetVx - chest.velocity.x) * blend;
    chest.velocity.z += (targetVz - chest.velocity.z) * blend;
    pelvis.velocity.x += (targetVx - pelvis.velocity.x) * blend;
    pelvis.velocity.z += (targetVz - pelvis.velocity.z) * blend;

    for (const idx of [7, 8, 9, 10]) {
      const leg = this.segments[idx].body;
      leg.velocity.x += (targetVx * 0.9 - leg.velocity.x) * (blend * 0.7);
      leg.velocity.z += (targetVz * 0.9 - leg.velocity.z) * (blend * 0.7);
    }
  }

  public canJump(
    getTerrainY: (x: number, z: number) => number,
    contacts: CANNON.ContactEquation[]
  ): boolean {
    if (!this.active) return false;
    const nowMs = performance.now();
    if (nowMs - this.lastJumpMs < 550) return false;

    const pelvis = this.segments[0]?.body;
    const chest = this.segments[1]?.body;
    if (!pelvis || !chest) return false;
    if (chest.velocity.y > 1.4 || pelvis.velocity.y > 1.4 || chest.velocity.y < -3.2) {
      return false;
    }

    const lFoot = this.segments[8]?.body;
    const rFoot = this.segments[10]?.body;
    const nearTerrain =
      (Boolean(lFoot) &&
        lFoot.position.y <= Math.max(0, getTerrainY(lFoot.position.x, lFoot.position.z)) + 0.48) ||
      (Boolean(rFoot) &&
        rFoot.position.y <= Math.max(0, getTerrainY(rFoot.position.x, rFoot.position.z)) + 0.48);
    if (nearTerrain) return true;

    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const aSelf = this.segmentBodies.has(c.bi);
      const bSelf = this.segmentBodies.has(c.bj);
      if (aSelf === bSelf) continue;
      const selfBody = aSelf ? c.bi : c.bj;
      if (
        selfBody === pelvis ||
        selfBody === this.segments[7]?.body ||
        selfBody === lFoot ||
        selfBody === this.segments[9]?.body ||
        selfBody === rFoot
      ) {
        return true;
      }
    }
    return false;
  }

  public performJump(backflip: boolean) {
    const chest = this.segments[1]?.body;
    const pelvis = this.segments[0]?.body;
    if (!chest || !pelvis) return;
    this.lastJumpMs = performance.now();
    chest.wakeUp();
    pelvis.wakeUp();
    chest.velocity.y = 5.1;
    pelvis.velocity.y = 4.6;
    if (backflip) {
      for (const s of this.segments) s.body.angularVelocity.x = -5.5;
    }
  }

  public syncMeshes() {
    if (this.active && this.segments[1]) {
      this.peakAltitudeY = Math.max(this.peakAltitudeY, this.segments[1].body.position.y);
    }
    for (const s of this.segments) {
      s.mesh.position.set(s.body.position.x, s.body.position.y, s.body.position.z);
      s.mesh.quaternion.set(
        s.body.quaternion.x,
        s.body.quaternion.y,
        s.body.quaternion.z,
        s.body.quaternion.w
      );
    }
  }

  public getPartSeverities(): Record<BodyPartId, BodyPartTrauma['severity']> {
    const map: Record<BodyPartId, number> = {
      head: 0,
      neck: 0,
      chest: 0,
      pelvis: 0,
      arms: 0,
      legs: 0,
    };
    for (const s of this.segments) {
      map[s.part] = Math.max(map[s.part], s.damagePct);
    }
    map.neck = Math.min(100, map.head * 0.55 + map.chest * 0.35);
    const toSev = (d: number): BodyPartTrauma['severity'] =>
      d >= 68 ? 'critical' : d >= 35 ? 'moderate' : d >= 12 ? 'minor' : 'nominal';
    return {
      head: toSev(map.head),
      neck: toSev(map.neck),
      chest: toSev(map.chest),
      pelvis: toSev(map.pelvis),
      arms: toSev(map.arms),
      legs: toSev(map.legs),
    };
  }

  public buildMedicalReport(
    config: CrashCustomConfig,
    impactSpeedKmh: number,
    ejected: boolean,
    airbagDeployed: boolean
  ): MedicalReport {
    const partMap: Record<BodyPartId, { label: string; peakG: number; damagePct: number }> = {
      head: { label: 'Cráneo y Cerebro', peakG: 0, damagePct: 0 },
      neck: { label: 'Columna Cervical', peakG: 0, damagePct: 0 },
      chest: { label: 'Tórax y Costillas', peakG: 0, damagePct: 0 },
      pelvis: { label: 'Pelvis y Cadera', peakG: 0, damagePct: 0 },
      arms: { label: 'Brazos y Hombros', peakG: 0, damagePct: 0 },
      legs: { label: 'Piernas y Rodillas', peakG: 0, damagePct: 0 },
    };

    for (const s of this.segments) {
      partMap[s.part].peakG = Math.max(partMap[s.part].peakG, s.peakG);
      partMap[s.part].damagePct = Math.max(partMap[s.part].damagePct, s.damagePct);
    }

    // Neck trauma derived from combined head + chest shear G
    partMap.neck.peakG = Math.round((partMap.head.peakG * 0.65 + partMap.chest.peakG * 0.35) * 10) / 10;
    partMap.neck.damagePct = Math.min(
      100,
      Math.round(partMap.head.damagePct * 0.55 + partMap.chest.damagePct * 0.35)
    );

    const diagnose = (id: BodyPartId, dmg: number, g: number): string => {
      if (dmg < 12) return 'Sin lesiones relevantes';
      if (dmg < 35) {
        if (id === 'head') return config.helmet ? 'Conmoción leve (protegido por casco)' : 'Contusión craneal leve';
        if (id === 'neck') return 'Esguince cervical leve (latigazo)';
        if (id === 'chest') return airbagDeployed ? 'Contusión torácica amortiguada por airbag' : 'Contusión costal';
        if (id === 'arms') return 'Erosiones y luxación leve de hombro';
        if (id === 'legs') return 'Contusión en rodilla y tibia';
        return 'Contusión pélvica leve';
      }
      if (dmg < 68) {
        if (id === 'head') return `Traumatismo craneoencefálico moderado (${Math.round(g)}G)`;
        if (id === 'neck') return 'Lesión cervical moderada con compresión';
        if (id === 'chest') return 'Fractura costal múltiple / neumotórax';
        if (id === 'pelvis') return 'Fractura pélvica estable';
        if (id === 'arms') return 'Fractura de clavícula / húmero';
        return 'Fractura de fémur o tibia';
      }
      if (id === 'head') return `Traumatismo craneal crítico (${Math.round(g)}G)`;
      if (id === 'neck') return 'Lesión medular cervical severa';
      if (id === 'chest') return 'Traumatismo torácico grave / rotura visceral';
      if (id === 'pelvis') return 'Fractura pélvica inestable con hemorragia';
      if (id === 'arms') return 'Fractura conminuta de extremidad superior';
      return 'Fractura bilateral severa de fémur';
    };

    const parts: BodyPartTrauma[] = (Object.keys(partMap) as BodyPartId[]).map((id) => {
      const info = partMap[id];
      const dmg = Math.round(info.damagePct);
      const g = Math.round(info.peakG * 10) / 10;
      const severity: BodyPartTrauma['severity'] =
        dmg >= 68 ? 'critical' : dmg >= 35 ? 'moderate' : dmg >= 12 ? 'minor' : 'nominal';
      return {
        id,
        label: info.label,
        peakG: g,
        damagePct: dmg,
        diagnosis: diagnose(id, dmg, g),
        severity,
      };
    });

    const maxG = Math.round(Math.max(...parts.map((p) => p.peakG), 0) * 10) / 10;
    const fallHeightM = Math.round(this.maxVerticalDropM * 10) / 10;
    const vitalImpactMs = Math.max(
      this.maxVitalImpactSpeedMs,
      this.maxImpactSpeedMs * 0.68,
      this.maxHeavyImpactSpeedMs
    );
    const effectiveImpactKmh = Math.round(
      Math.max(impactSpeedKmh, vitalImpactMs * 3.6)
    );

    // Calibrated real-world biomechanical survival curve across falls, car crashes, heavy-vehicle crushes, & air impacts:
    // - Mild falls / low-speed ejections (~20-40 km/h) -> 78-96% survival
    // - Moderate crashes (45-70 km/h) -> 45-80% depending on helmet/seatbelt/airbag
    // - Severe >15m falls / >95 km/h impacts / bus or truck run-over crush -> 1-22%
    const headRisk = partMap.head.damagePct * 0.56;
    const chestRisk = partMap.chest.damagePct * 0.48;
    const neckRisk = partMap.neck.damagePct * 0.34;
    const pelvisRisk = partMap.pelvis.damagePct * 0.18;
    const limbRisk = partMap.arms.damagePct * 0.03 + partMap.legs.damagePct * 0.04;
    const ejectionPenalty = ejected
      ? vitalImpactMs < 11
        ? 4
        : Math.min(14, 4 + (vitalImpactMs - 11) * 0.8)
      : 0;

    let survival = 99 - (headRisk + chestRisk + neckRisk + pelvisRisk + limbRisk + ejectionPenalty);

    // Single critical vital organ failure ceiling (e.g. 90% head or chest destruction is fatal even if limbs are intact)
    const vitalMaxDmg = Math.max(
      partMap.head.damagePct,
      partMap.chest.damagePct,
      partMap.neck.damagePct
    );
    if (vitalMaxDmg > 45) {
      const organCap = 98 - (vitalMaxDmg - 45) * 1.68;
      survival = Math.min(survival, organCap);
    }

    // Heavy vehicle / debris crush trauma ceiling (being run over or pinned by a bus/truck/car)
    if (this.maxCrushSeverity > 0.12 && this.crushedByMassKg >= 650) {
      const massLog = Math.min(
        2.0,
        0.75 + Math.log10(Math.max(650, this.crushedByMassKg) / 650) * 0.72
      );
      const crushCap = 78 - this.maxCrushSeverity * 46 * massLog;
      survival = Math.min(survival, crushCap);
    }

    if (!this.landedInWater && this.totalImpacts > 0) {
      // Real-world fall mortality onto asphalt/concrete (LD50 ~ 12-14m):
      if (this.maxVerticalDropM > 4.0) {
        const drop = this.maxVerticalDropM;
        const dropCap =
          drop <= 9
            ? 95 - (drop - 4.0) * 5.4
            : drop <= 15
            ? 68 - (drop - 9.0) * 6.3
            : 30 - (drop - 15.0) * 2.35;
        survival = Math.min(survival, dropCap);
      }

      // Direct unshielded vital-organ impact ceiling (lower threshold when struck by multi-ton vehicles)
      if (this.crushedByMassKg >= 2500 && this.maxHeavyImpactSpeedMs > 6.5) {
        const heavyVelCap = 54 - (this.maxHeavyImpactSpeedMs - 6.5) * 4.6;
        survival = Math.min(survival, heavyVelCap);
      } else if (vitalImpactMs > 14.5) {
        const vEx = vitalImpactMs - 14.5;
        const velCap =
          vEx <= 7.5
            ? 86 - vEx * 6.8
            : 35 - (vEx - 7.5) * 3.1;
        survival = Math.min(survival, velCap);
      }
    } else if (this.landedInWater && vitalImpactMs > 24) {
      // High-altitude water entry surface-tension risk above ~86 km/h
      const waterCap = 85 - (vitalImpactMs - 24) * 3.8;
      survival = Math.min(survival, waterCap);
    }

    survival = Math.round(Math.max(1, Math.min(99, survival)));

    let outcomeLabel = 'Ileso o Lesiones Leves';
    let outcomeTier: MedicalReport['outcomeTier'] = 'safe';
    if (survival < 22) {
      outcomeLabel = 'Probabilidad Muy Baja (Lesión Letal)';
      outcomeTier = 'fatal';
    } else if (survival < 55) {
      outcomeLabel = 'Estado Crítico (UCI / Cirugía Urgente)';
      outcomeTier = 'critical';
    } else if (survival < 84) {
      outcomeLabel = 'Traumatismo Moderado (Hospitalización)';
      outcomeTier = 'moderate';
    }

    const partsDamagedCount = parts.filter((p) => p.severity !== 'nominal').length;

    const fallNote =
      fallHeightM >= 4
        ? ` Caída libre medida de ${fallHeightM} m (${effectiveImpactKmh} km/h al impacto).`
        : '';

    const medicalSummary =
      survival >= 84
        ? `La desaceleración se mantuvo dentro de umbrales tolerables por la anatomía humana.${fallNote}`
        : survival >= 55
        ? `El impacto generó fracturas y contusiones tratables con atención médica de emergencia.${fallNote}`
        : survival >= 22
        ? `Las fuerzas G sobre cráneo, columna y tórax superaron los límites seguros; alto riesgo vital sin rescate inmediato.${fallNote}`
        : `La energía cinética de impacto (${effectiveImpactKmh} km/h${fallHeightM >= 4 ? ` desde ${fallHeightM} m` : ''}) supera el umbral real de supervivencia por trauma multiorgánico severo.`;

    const safetyNotes: string[] = [];
    if (this.landedInWater) {
      safetyNotes.push('El impacto en el agua de la bahía amortiguó parcialmente la desaceleración.');
    }
    if (this.maxCrushSeverity >= 0.35 && this.crushedByMassKg >= 650) {
      safetyNotes.push(
        `El cuerpo sufrió aplastamiento por un vehículo o masa de ${Math.round(this.crushedByMassKg).toLocaleString('es-MX')} kg, provocando trauma compresivo crítico.`
      );
    }
    const vehArchetype = config.vehicle === 'pedestrian' ? 'pedestrian' : getVehicleSpec(config.vehicle).archetype;
    if (vehArchetype === 'car' || vehArchetype === 'heavy' || vehArchetype === 'machinery' || vehArchetype === 'rail') {
      if (config.seatbelt && airbagDeployed) {
        safetyNotes.push('El cinturón y airbag redujeron el trauma frontal y evitaron la eyección.');
      } else if (!config.seatbelt) {
        safetyNotes.push('La falta de cinturón incrementó el riesgo vital por impacto secundario o eyección.');
      }
    } else if (vehArchetype === 'moto' || vehArchetype === 'micromobility' || vehArchetype === 'pedestrian') {
      safetyNotes.push(
        config.helmet
          ? 'El casco protegió el cráneo en golpes moderados, aunque no evita lesiones por aplastamiento o desaceleración extrema.'
          : 'Sin casco, el cráneo recibió toda la aceleración del golpe.'
      );
    } else if (vehArchetype === 'aircraft') {
      safetyNotes.push(
        config.seatbelt
          ? 'El arnés de cabina mantuvo al piloto sujeto durante el impacto o derrape.'
          : 'Sin arnés, la desaceleración proyectó al piloto fuera de cabina.'
      );
    } else if (vehArchetype === 'boat') {
      safetyNotes.push('Impacto náutico: las colisiones contra muelles o tierra firme transmiten fuerte desaceleración al casco.');
    }

    return {
      survivalProbability: survival,
      outcomeLabel,
      outcomeTier,
      maxG,
      impactSpeedKmh: effectiveImpactKmh,
      fallHeightM,
      turboScore: this.turboScore,
      fracturesCount: this.fracturesCount,
      totalImpacts: this.totalImpacts,
      partsDamagedCount,
      parts,
      medicalSummary,
      safetyFactorNote: safetyNotes.join(' '),
    };
  }

  public dispose() {
    for (const c of this.constraints) {
      this.world.removeConstraint(c);
    }
    for (const s of this.segments) {
      this.world.removeBody(s.body);
    }
    this.disposables.forEach((d) => d.dispose());
    if (this.helmetMesh) this.helmetMesh = null;
  }
}
