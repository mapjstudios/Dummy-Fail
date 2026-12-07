import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { BodyPartId, CustomNpcBehavior, PathPoint3D } from '../types/simulation3d';
import { Ragdoll3D } from './ragdoll3d';
import { getCrashDummyTargetTexture } from './textures';

export interface NpcPatrolRoute {
  id?: string;
  x1: number;
  y1?: number;
  z1: number;
  x2: number;
  z2: number;
  speed?: number;
  behavior?: CustomNpcBehavior;
  angleDeg?: number;
  hasHelmet?: boolean;
  vestColor?: number;
  waypoints?: PathPoint3D[];
}

export class NpcDummy3D {
  public id?: string;
  public walkGroup = new THREE.Group();
  public walkBody: CANNON.Body | null = null;
  public ragdoll: Ragdoll3D | null = null;
  public hit = false;
  public disposed = false;

  private world: CANNON.World;
  private scene: THREE.Scene;
  private ragdollMat: CANNON.Material;
  private disposables: { dispose: () => void }[] = [];

  private route: NpcPatrolRoute;
  private forward = true;
  private waypointIdx = 1;
  private stridePhase: number;
  private walkSpeed: number;
  private behavior: CustomNpcBehavior;
  private jumpTimer = 0;

  private lArmMesh!: THREE.Group;
  private rArmMesh!: THREE.Group;
  private lLegMesh!: THREE.Group;
  private rLegMesh!: THREE.Group;

  private onConverted?: (npc: NpcDummy3D, relVel: number, pos: CANNON.Vec3) => void;
  private onRagdollImpact?: (pos: CANNON.Vec3, gForce: number, part: BodyPartId) => void;

  constructor(
    world: CANNON.World,
    scene: THREE.Scene,
    ragdollMat: CANNON.Material,
    route: NpcPatrolRoute,
    callbacks: {
      onConverted?: (npc: NpcDummy3D, relVel: number, pos: CANNON.Vec3) => void;
      onRagdollImpact?: (pos: CANNON.Vec3, gForce: number, part: BodyPartId) => void;
    }
  ) {
    this.world = world;
    this.scene = scene;
    this.ragdollMat = ragdollMat;
    this.route = route;
    this.id = route.id;
    this.behavior = route.behavior ?? 'patrol';
    this.walkSpeed = route.speed ?? 1.45;
    this.stridePhase = Math.random() * Math.PI * 2;
    this.jumpTimer = Math.random() * 0.8;
    this.onConverted = callbacks.onConverted;
    this.onRagdollImpact = callbacks.onRagdollImpact;

    this.buildVisualDummy(route.hasHelmet ?? false);

    if (this.id) {
      this.walkGroup.traverse((obj) => {
        obj.userData.editorTarget = { kind: 'npc', id: this.id };
      });
    }

    const startX = route.x1;
    const startY = route.y1 ?? 0;
    const startZ = route.z1;
    this.walkGroup.position.set(startX, startY, startZ);
    if (route.angleDeg !== undefined) {
      this.walkGroup.rotation.y = (route.angleDeg * Math.PI) / 180;
    }
    this.scene.add(this.walkGroup);

    // Lightweight single-body capsule/box collider while strolling or waiting
    this.walkBody = new CANNON.Body({
      mass: 75,
      material: ragdollMat,
      fixedRotation: true,
      linearDamping: 0.22,
      position: new CANNON.Vec3(startX, startY + 0.9, startZ),
      shape: new CANNON.Box(new CANNON.Vec3(0.26, 0.88, 0.22)),
    });

    this.walkBody.addEventListener('collide', (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
      if (this.hit || this.disposed) return;
      // Ignore gentle static ground contact
      if (e.body.mass === 0 && Math.abs(e.contact.ni.y) > 0.75) return;
      const relVel = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const minVel = e.body.mass >= 25 ? 1.75 : 2.3;
      if (relVel < minVel) return;

      const hitPos = this.walkBody ? this.walkBody.position.clone() : new CANNON.Vec3(startX, startY + 0.9, startZ);
      const vx = e.body.velocity.x * 0.85 + (Math.random() - 0.5) * 1.4;
      const vy = Math.min(8.5, Math.max(2.0, relVel * 0.28));
      const vz = e.body.velocity.z * 0.85 + (Math.random() - 0.5) * 1.4;

      this.convertToRagdoll(vx, vy, vz, relVel, hitPos);
      if (this.ragdoll) {
        const massBoost = e.body.mass >= 40 ? 3.9 : e.body.mass === 0 ? 3.2 : 2.5;
        const gHit = Math.min(135, relVel * massBoost);
        this.ragdoll.applyInstantTrauma('chest', gHit * 0.9);
        this.ragdoll.applyInstantTrauma('head', gHit * 0.82);
        this.ragdoll.applyInstantTrauma('pelvis', gHit * 0.65);
        if (gHit >= 45) {
          this.ragdoll.consciousness = 0;
        }
      }
    });

    this.world.addBody(this.walkBody);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposables.push(m);
    return m;
  }

  private buildVisualDummy(hasHelmet: boolean) {
    const dummyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.12 })
    );
    const blackMarkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.2 })
    );
    const targetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: getCrashDummyTargetTexture(),
        roughness: 0.42,
        metalness: 0.1,
      })
    );

    const makeDisc = (radius: number, x: number, y: number, z: number, rotY = 0) => {
      const geo = this.trackGeo(new THREE.CylinderGeometry(radius, radius, 0.008, 18));
      geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, targetMat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      return m;
    };

    const pelvis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.21, 0.2)), blackMarkMat);
    pelvis.position.set(0, 0.92, 0);
    pelvis.castShadow = true;

    const pelvisStripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.29, 0.03, 0.21)), dummyMat);
    pelvisStripe.position.set(0, 0.92, 0);

    const torso = new THREE.Mesh(this.trackGeo(new THREE.CapsuleGeometry(0.155, 0.24, 6, 12)), dummyMat);
    torso.position.set(0, 1.24, 0);
    torso.castShadow = true;

    const neckCollar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.085, 0.1, 0.06, 14)), blackMarkMat);
    neckCollar.position.set(0, 1.46, 0);

    const beltLine = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.31, 0.04, 0.24)), blackMarkMat);
    beltLine.position.set(0, 1.11, 0);

    const chestFrontTarget = makeDisc(0.072, 0, 1.27, 0.154, 0);
    const chestBackTarget = makeDisc(0.068, 0, 1.27, -0.154, Math.PI);

    const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.12, 16, 14)), dummyMat);
    head.position.set(0, 1.62, 0);
    head.castShadow = true;

    const headBand = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.123, 0.123, 0.034, 16)),
      blackMarkMat
    );
    headBand.position.set(0, 1.62, 0);

    const noseStripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.022, 0.17, 0.02)), blackMarkMat);
    noseStripe.position.set(0, 1.63, 0.11);

    const headFrontTarget = makeDisc(0.038, 0, 1.66, 0.114, 0);
    const headLeftTarget = makeDisc(0.044, -0.118, 1.63, 0, -Math.PI / 2);
    const headRightTarget = makeDisc(0.044, 0.118, 1.63, 0, Math.PI / 2);

    this.walkGroup.add(
      pelvis,
      pelvisStripe,
      torso,
      neckCollar,
      beltLine,
      chestFrontTarget,
      chestBackTarget,
      head,
      headBand,
      noseStripe,
      headFrontTarget,
      headLeftTarget,
      headRightTarget
    );

    if (hasHelmet) {
      const helmMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.25 })
      );
      const helmet = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)),
        helmMat
      );
      helmet.position.set(0, 1.63, 0);
      this.walkGroup.add(helmet);
    }

    const buildLimb = (radius: number, len: number, withKneeTarget: boolean, sideSign: number) => {
      const g = new THREE.Group();
      const geo = this.trackGeo(new THREE.CapsuleGeometry(radius, len, 5, 10));
      const offsetY = -(len * 0.5 + radius);
      geo.translate(0, offsetY, 0);
      const mesh = new THREE.Mesh(geo, dummyMat);
      mesh.castShadow = true;

      const topJoint = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(radius * 0.98, 10, 10)), blackMarkMat);
      const midBand = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(radius * 1.04, radius * 1.04, 0.045, 12)),
        blackMarkMat
      );
      midBand.position.y = offsetY;
      const endCuff = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.042, 12)),
        blackMarkMat
      );
      endCuff.position.y = offsetY * 1.82;

      g.add(mesh, topJoint, midBand, endCuff);
      if (withKneeTarget) {
        g.add(makeDisc(0.036, sideSign * radius * 0.98, offsetY * 0.88, 0, sideSign < 0 ? -Math.PI / 2 : Math.PI / 2));
      }
      return g;
    };

    this.lArmMesh = buildLimb(0.055, 0.34, false, -1);
    this.lArmMesh.position.set(-0.22, 1.38, 0);
    this.rArmMesh = buildLimb(0.055, 0.34, false, 1);
    this.rArmMesh.position.set(0.22, 1.38, 0);

    this.lLegMesh = buildLimb(0.072, 0.48, true, -1);
    this.lLegMesh.position.set(-0.095, 0.84, 0);
    this.rLegMesh = buildLimb(0.072, 0.48, true, 1);
    this.rLegMesh.position.set(0.095, 0.84, 0);

    this.walkGroup.add(this.lArmMesh, this.rArmMesh, this.lLegMesh, this.rLegMesh);
  }

  public convertToRagdoll(
    vx: number,
    vy: number,
    vz: number,
    relVel: number,
    hitPos?: CANNON.Vec3
  ) {
    if (this.hit || this.disposed) return;
    this.hit = true;

    const p = hitPos || (this.walkBody ? this.walkBody.position : new CANNON.Vec3(this.route.x1, 0.9, this.route.z1));
    if (this.walkBody) {
      this.world.removeBody(this.walkBody);
      this.walkBody = null;
    }
    this.walkGroup.visible = false;

    const origin = new THREE.Vector3(p.x, Math.max(0.05, p.y - 0.9), p.z);
    this.ragdoll = new Ragdoll3D(
      this.world,
      this.ragdollMat,
      origin,
      this.route.hasHelmet ?? false,
      (pos, gForce, part) => {
        this.onRagdollImpact?.(pos, gForce, part);
      }
    );
    this.scene.add(this.ragdoll.group);
    this.ragdoll.launchVelocity(vx, vy, vz, 0.95);
    this.onConverted?.(this, relVel, p);
  }

  public inflictDebrisOrBuildingImpact(
    impactVel: number,
    sourcePos: { x: number; y: number; z: number },
    isFatalCrush = false
  ): 'injured' | 'killed' | 'none' {
    if (this.disposed) return 'none';
    const curPos = this.walkBody
      ? this.walkBody.position
      : this.ragdoll?.segments[1]?.body.position;
    if (!curPos) return 'none';

    const dx = curPos.x - sourcePos.x;
    const dz = curPos.z - sourcePos.z;
    const dist = Math.max(0.2, Math.hypot(dx, dz));
    const pushSpd = isFatalCrush ? 4.5 : Math.min(14, Math.max(3.0, impactVel * 0.75));
    const vx = (dx / dist) * pushSpd + (Math.random() - 0.5) * 1.6;
    const vy = isFatalCrush ? -1.5 : Math.min(6.5, Math.max(1.5, impactVel * 0.35));
    const vz = (dz / dist) * pushSpd + (Math.random() - 0.5) * 1.6;

    if (!this.hit) {
      this.convertToRagdoll(vx, vy, vz, impactVel, curPos);
    }
    if (!this.ragdoll) return 'none';

    const gForce = isFatalCrush ? 115 : Math.min(130, Math.max(18, impactVel * 4.4));
    this.ragdoll.applyInstantTrauma('head', gForce * (isFatalCrush ? 1.15 : 0.95));
    this.ragdoll.applyInstantTrauma('chest', gForce);
    this.ragdoll.applyInstantTrauma('pelvis', gForce * 0.8);
    this.ragdoll.applyInstantTrauma('legs', gForce * 0.7);
    this.ragdoll.applyInstantTrauma('arms', gForce * 0.65);

    if (isFatalCrush || gForce >= 42) {
      this.ragdoll.consciousness = 0;
      return 'killed';
    }
    return 'injured';
  }

  public setEditorTransform(x: number, y: number, z: number, angleDeg: number) {
    if (this.disposed || this.hit) return;
    this.walkGroup.position.set(x, y, z);
    this.walkGroup.rotation.y = (angleDeg * Math.PI) / 180;
    this.route.x1 = x;
    this.route.y1 = y;
    this.route.z1 = z;
    this.route.angleDeg = angleDeg;
    if (this.walkBody) {
      this.walkBody.position.set(x, y + 0.9, z);
      this.walkBody.velocity.set(0, 0, 0);
    }
  }

  public update(
    dt: number,
    getGroundHeight: (x: number, z: number) => number,
    playerPos?: THREE.Vector3 | null
  ) {
    if (this.disposed) return;

    if (!this.hit && this.walkBody) {
      const groundY = Math.max(0, getGroundHeight(this.walkBody.position.x, this.walkBody.position.z));
      let moving = false;

      if (this.behavior === 'still') {
        this.walkBody.velocity.x *= 0.7;
        this.walkBody.velocity.z *= 0.7;
        if (this.route.angleDeg !== undefined) {
          this.walkGroup.rotation.y = (this.route.angleDeg * Math.PI) / 180;
        }
      } else if (this.behavior === 'follow_path' && this.route.waypoints && this.route.waypoints.length >= 2) {
        const pts = this.route.waypoints;
        const idx = Math.max(0, Math.min(pts.length - 1, this.waypointIdx));
        const target = pts[idx];
        const dx = target.x - this.walkBody.position.x;
        const dz = target.z - this.walkBody.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.75) {
          if (this.forward) {
            if (idx >= pts.length - 1) {
              this.forward = false;
              this.waypointIdx = Math.max(0, pts.length - 2);
            } else {
              this.waypointIdx = idx + 1;
            }
          } else {
            if (idx <= 0) {
              this.forward = true;
              this.waypointIdx = Math.min(pts.length - 1, 1);
            } else {
              this.waypointIdx = idx - 1;
            }
          }
        } else {
          const nx = dx / dist;
          const nz = dz / dist;
          this.walkBody.wakeUp();
          this.walkBody.velocity.x = nx * this.walkSpeed;
          this.walkBody.velocity.z = nz * this.walkSpeed;
          this.walkGroup.rotation.y = Math.atan2(nx, nz);
          moving = true;
        }
      } else if (this.behavior === 'follow_path') {
        // Fallback forward walk along facing angle if path has fewer than 2 points
        const rad = ((this.route.angleDeg ?? 0) * Math.PI) / 180;
        const nx = Math.sin(rad);
        const nz = Math.cos(rad);
        this.walkBody.wakeUp();
        this.walkBody.velocity.x = nx * this.walkSpeed;
        this.walkBody.velocity.z = nz * this.walkSpeed;
        this.walkGroup.rotation.y = rad;
        moving = true;
      } else if (this.behavior === 'jump') {
        this.jumpTimer -= dt;
        this.walkBody.wakeUp();
        if (this.route.angleDeg !== undefined) {
          this.walkGroup.rotation.y = (this.route.angleDeg * Math.PI) / 180;
        }
        const nearGround = this.walkBody.position.y <= groundY + 1.05;
        if (this.jumpTimer <= 0 && nearGround) {
          this.walkBody.velocity.y = 5.6;
          this.jumpTimer = 1.35;
        }
        if (this.route.waypoints && this.route.waypoints.length >= 2) {
          const pts = this.route.waypoints;
          const idx = Math.max(0, Math.min(pts.length - 1, this.waypointIdx));
          const target = pts[idx];
          const dx = target.x - this.walkBody.position.x;
          const dz = target.z - this.walkBody.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.75) {
            this.waypointIdx = (idx + 1) % pts.length;
          } else {
            const nx = dx / dist;
            const nz = dz / dist;
            this.walkBody.velocity.x = nx * this.walkSpeed * 0.7;
            this.walkBody.velocity.z = nz * this.walkSpeed * 0.7;
            this.walkGroup.rotation.y = Math.atan2(nx, nz);
            moving = true;
          }
        }
      } else if (this.behavior === 'chase_player' && playerPos) {
        const dx = playerPos.x - this.walkBody.position.x;
        const dz = playerPos.z - this.walkBody.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.9) {
          const nx = dx / dist;
          const nz = dz / dist;
          this.walkBody.wakeUp();
          this.walkBody.velocity.x = nx * this.walkSpeed;
          this.walkBody.velocity.z = nz * this.walkSpeed;
          this.walkGroup.rotation.y = Math.atan2(nx, nz);
          moving = true;
        }
      } else {
        // 'patrol'
        const tx = this.forward ? this.route.x2 : this.route.x1;
        const tz = this.forward ? this.route.z2 : this.route.z1;
        const dx = tx - this.walkBody.position.x;
        const dz = tz - this.walkBody.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.7) {
          this.forward = !this.forward;
        } else {
          const nx = dx / dist;
          const nz = dz / dist;
          this.walkBody.wakeUp();
          this.walkBody.velocity.x = nx * this.walkSpeed;
          this.walkBody.velocity.z = nz * this.walkSpeed;
          this.walkGroup.rotation.y = Math.atan2(nx, nz);
          moving = true;
        }
      }

      if (this.walkBody.position.y < groundY + 0.9) {
        this.walkBody.position.y = groundY + 0.9;
        this.walkBody.velocity.y = Math.max(0, this.walkBody.velocity.y);
      }

      this.walkGroup.position.set(
        this.walkBody.position.x,
        this.walkBody.position.y - 0.9,
        this.walkBody.position.z
      );

      if (moving) {
        this.stridePhase += dt * this.walkSpeed * 3.8;
        const swing = Math.sin(this.stridePhase) * 0.52;
        this.lLegMesh.rotation.x = swing;
        this.rLegMesh.rotation.x = -swing;
        this.lArmMesh.rotation.x = -swing * 0.72;
        this.rArmMesh.rotation.x = swing * 0.72;
      } else {
        this.lLegMesh.rotation.x *= 0.85;
        this.rLegMesh.rotation.x *= 0.85;
        this.lArmMesh.rotation.x *= 0.85;
        this.rArmMesh.rotation.x *= 0.85;
      }
    } else if (this.ragdoll) {
      this.ragdoll.stepEuphoriaBehavior();
      this.ragdoll.syncMeshes();
    }
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.walkBody) {
      this.world.removeBody(this.walkBody);
      this.walkBody = null;
    }
    this.scene.remove(this.walkGroup);
    if (this.ragdoll) {
      this.scene.remove(this.ragdoll.group);
      this.ragdoll.dispose();
      this.ragdoll = null;
    }
    this.disposables.forEach((d) => d.dispose());
  }
}
