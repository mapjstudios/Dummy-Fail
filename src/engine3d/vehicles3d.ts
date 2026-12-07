import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { getVehicleSpec } from '../data/vehicleCatalog';
import { VehicleSpec, VehicleType } from '../types/simulation3d';
import { buildVehicleVisuals, CargoBedSpec, PassengerSeatSpec } from './vehicleVisuals';
import { SeatedPosture } from './ragdoll3d';

export interface DetachedPart {
  mesh: THREE.Mesh;
  body: CANNON.Body;
}

const _tmpV = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();

export class DestructibleVehicle3D {
  public type: VehicleType;
  public spec: VehicleSpec;
  public group = new THREE.Group();
  public body: CANNON.Body;
  public raycastVehicle: CANNON.RaycastVehicle | null = null;
  public wheels: THREE.Mesh[] = [];
  public detachedWheelFlags: boolean[] = [];

  public chassisMesh: THREE.Mesh | null = null;
  public cabinMesh: THREE.Mesh | null = null;
  public hoodMesh: THREE.Mesh | null = null;
  public bumperMesh: THREE.Mesh | null = null;
  public rearBumperMesh: THREE.Mesh | null = null;
  public spoilerMesh: THREE.Mesh | null = null;
  public windshieldMesh: THREE.Mesh | null = null;
  public rearWindowMesh: THREE.Mesh | null = null;
  public leftSideGlassMesh: THREE.Mesh | null = null;
  public rightSideGlassMesh: THREE.Mesh | null = null;
  public leftDoorMesh: THREE.Mesh | null = null;
  public rightDoorMesh: THREE.Mesh | null = null;
  public leftWingMesh: THREE.Mesh | null = null;
  public rightWingMesh: THREE.Mesh | null = null;
  public propellerMesh: THREE.Mesh | null = null;
  public rotorMeshes: THREE.Object3D[] = [];

  public crumple = 0; // 0 - 1
  public engineDamaged = false;
  public onFire = false;
  public windshieldBroken = false;
  public rearWindowBroken = false;
  public leftGlassBroken = false;
  public rightGlassBroken = false;
  public detachedParts: DetachedPart[] = [];
  public massKg: number;
  public width: number;
  public height: number;
  public length: number;
  public wheelRadius: number;
  public driverSeatOffset = new THREE.Vector3(0, 0.1, 0);
  public riderPosture: SeatedPosture = 'car';
  public passengerSeats: PassengerSeatSpec[] = [];
  public cargoBedSpec?: CargoBedSpec;
  public baseFrictionSlip = 3.5;
  public drivetrain: 'fwd' | 'rwd' | 'awd' = 'rwd';
  public waterSubmergeSec = 0;

  private world: CANNON.World;
  private scene: THREE.Scene;
  private propMat: CANNON.Material;
  private disposables: { dispose: () => void }[] = [];
  private usesSceneWheels: boolean;
  private isTwoWheelInline = false;
  private wingColliderShapes: CANNON.Shape[] = [];

  constructor(
    world: CANNON.World,
    scene: THREE.Scene,
    vehicleMat: CANNON.Material,
    propMat: CANNON.Material,
    type: VehicleType,
    pos: THREE.Vector3,
    headingRad: number,
    colorHex?: number,
    useRaycastSuspension = true,
    openCargoBed = false
  ) {
    this.world = world;
    this.scene = scene;
    this.propMat = propMat;
    this.type = type;
    this.spec = getVehicleSpec(type);

    this.width = this.spec.w;
    this.height = this.spec.h;
    this.length = this.spec.l;
    this.massKg = this.spec.massKg;

    const isAirOrBoat = this.spec.archetype === 'aircraft' || this.spec.archetype === 'boat';
    const enableRaycast = useRaycastSuspension && !isAirOrBoat;
    this.usesSceneWheels = enableRaycast;

    const visuals = buildVehicleVisuals(this.spec, this.disposables, {
      colorOverride: colorHex,
      wheelScene: enableRaycast ? this.scene : null,
      castShadow: true,
      addGroundShadow: true,
      includeNpcDriver: !useRaycastSuspension,
      includeNpcPassengers: true,
      openCargoBed,
    });

    this.group = visuals.group;
    this.wheels = visuals.wheels;
    this.chassisMesh = visuals.chassisMesh;
    this.cabinMesh = visuals.cabinMesh;
    this.hoodMesh = visuals.hoodMesh;
    this.bumperMesh = visuals.bumperMesh;
    this.rearBumperMesh = visuals.rearBumperMesh;
    this.spoilerMesh = visuals.spoilerMesh;
    this.windshieldMesh = visuals.windshieldMesh;
    this.rearWindowMesh = visuals.rearWindowMesh;
    this.leftSideGlassMesh = visuals.leftSideGlassMesh;
    this.rightSideGlassMesh = visuals.rightSideGlassMesh;
    this.leftDoorMesh = visuals.leftDoorMesh;
    this.rightDoorMesh = visuals.rightDoorMesh;
    this.leftWingMesh = visuals.leftWingMesh;
    this.rightWingMesh = visuals.rightWingMesh;
    this.propellerMesh = visuals.propellerMesh;
    this.rotorMeshes = visuals.rotorMeshes;
    this.driverSeatOffset.copy(visuals.driverSeatOffset);
    this.riderPosture = visuals.riderPosture;
    this.passengerSeats = visuals.passengerSeats;
    this.cargoBedSpec = visuals.cargoBedSpec;

    const wheelDefs = visuals.wheelDefs;
    this.wheelRadius = wheelDefs[0]?.radius ?? Math.min(0.45, this.height * 0.28);
    this.isTwoWheelInline = wheelDefs.length === 2;

    this.body = new CANNON.Body({
      mass: this.massKg,
      material: vehicleMat,
      allowSleep: false,
      linearDamping:
        this.spec.archetype === 'aircraft' ? 0.05 : this.spec.archetype === 'boat' ? 0.14 : enableRaycast ? 0.05 : 0.1,
      angularDamping:
        this.spec.archetype === 'aircraft'
          ? 0.45
          : this.spec.archetype === 'boat'
          ? 0.52
          : enableRaycast
          ? 0.34
          : 0.62,
      position: new CANNON.Vec3(pos.x, pos.y, pos.z),
    });

    if (enableRaycast && wheelDefs.length > 0) {
      this.addSilhouetteColliderShapes(wheelDefs, false);
      this.body.quaternion.setFromEuler(0, headingRad, 0);

      this.raycastVehicle = new CANNON.RaycastVehicle({
        chassisBody: this.body,
        indexRightAxis: 0,
        indexForwardAxis: 2,
        indexUpAxis: 1,
      });

      const restLen = THREE.MathUtils.clamp(this.wheelRadius * 0.92, 0.16, 0.68);
      const sk = this.spec.shapeKind;
      const arch = this.spec.archetype;
      const isSport =
        sk === 'supercar' ||
        sk === 'formula1' ||
        sk === 'muscle' ||
        sk === 'coupe' ||
        sk === 'convertible' ||
        sk === 'kart' ||
        sk === 'moto_sport';
      const isOffroad =
        sk === 'suv' ||
        sk === 'pickup' ||
        sk === 'monster_truck' ||
        sk === 'buggy' ||
        sk === 'quad' ||
        sk === 'utv' ||
        sk === 'moto_dirt';
      const isHeavy = arch === 'heavy' || arch === 'machinery' || arch === 'rail';

      this.drivetrain =
        isOffroad || sk === 'supercar' || arch === 'rail'
          ? 'awd'
          : isSport || isHeavy || this.isTwoWheelInline
          ? 'rwd'
          : 'fwd';

      const stiffness = isSport ? 44 : isHeavy ? 27 : sk === 'monster_truck' ? 28 : isOffroad ? 30 : 34;
      const dampComp = isSport ? 4.8 : isHeavy ? 5.2 : 4.2;
      const dampRelax = isSport ? 5.3 : isHeavy ? 5.8 : 4.7;
      this.baseFrictionSlip = sk === 'formula1' ? 4.8 : isSport ? 4.2 : isHeavy ? 2.95 : isOffroad ? 3.55 : 3.65;
      const rollInf = this.isTwoWheelInline ? 0.035 : isSport ? 0.08 : isOffroad ? 0.17 : isHeavy ? 0.15 : 0.13;

      const baseWheelOpts = {
        radius: this.wheelRadius,
        directionLocal: new CANNON.Vec3(0, -1, 0),
        axleLocal: new CANNON.Vec3(-1, 0, 0),
        suspensionStiffness: stiffness,
        suspensionRestLength: restLen,
        frictionSlip: this.baseFrictionSlip,
        dampingRelaxation: dampRelax,
        dampingCompression: dampComp,
        maxSuspensionForce: this.massKg * 95,
        rollInfluence: rollInf,
        maxSuspensionTravel: Math.min(0.42, restLen * 0.88),
        customSlidingRotationalSpeed: -26,
        useCustomSlidingRotationalSpeed: true,
      };

      if (this.isTwoWheelInline) {
        // Outrigger virtual 4-wheel pairs for crisp 2-wheel physics stability
        const fDef = wheelDefs[0];
        const rDef = wheelDefs[1];
        const trackHalf = Math.max(0.2, Math.min(0.32, this.width * 0.35));
        const fy = fDef.y + restLen * 0.65;
        const ry = rDef.y + restLen * 0.65;
        this.raycastVehicle.addWheel({
          ...baseWheelOpts,
          chassisConnectionPointLocal: new CANNON.Vec3(trackHalf, fy, fDef.z),
          isFrontWheel: true,
        });
        this.raycastVehicle.addWheel({
          ...baseWheelOpts,
          chassisConnectionPointLocal: new CANNON.Vec3(-trackHalf, fy, fDef.z),
          isFrontWheel: true,
        });
        this.raycastVehicle.addWheel({
          ...baseWheelOpts,
          chassisConnectionPointLocal: new CANNON.Vec3(trackHalf, ry, rDef.z),
          isFrontWheel: false,
        });
        this.raycastVehicle.addWheel({
          ...baseWheelOpts,
          chassisConnectionPointLocal: new CANNON.Vec3(-trackHalf, ry, rDef.z),
          isFrontWheel: false,
        });
      } else {
        for (const wd of wheelDefs) {
          this.raycastVehicle.addWheel({
            ...baseWheelOpts,
            chassisConnectionPointLocal: new CANNON.Vec3(wd.x, wd.y + restLen * 0.72, wd.z),
            isFrontWheel: wd.isFront,
          });
        }
      }

      this.raycastVehicle.addToWorld(this.world);
    } else {
      // Exact 1:1 silhouette compound colliders for aircraft, boats, and custom/AI vehicles
      this.addSilhouetteColliderShapes(wheelDefs, !isAirOrBoat);
      this.body.quaternion.setFromEuler(0, headingRad, 0);
      this.world.addBody(this.body);
    }

    this.scene.add(this.group);
    this.detachedWheelFlags = this.wheels.map(() => false);
    this.syncMesh();
  }

  private addSilhouetteColliderShapes(
    wheelDefs: { x: number; y: number; z: number; radius: number }[],
    includeWheelSpheres: boolean
  ) {
    const w = this.width;
    const h = this.height;
    const l = this.length;
    const sk = this.spec.shapeKind;
    const arch = this.spec.archetype;

    if (arch === 'aircraft') {
      if (sk === 'heli' || sk === 'attack_heli') {
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(w * 0.38, h * 0.34, l * 0.28)),
          new CANNON.Vec3(0, 0.0, 0.22)
        );
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(0.22, 0.22, l * 0.3)),
          new CANNON.Vec3(0, 0.14, -l * 0.34)
        );
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(0.1, 0.48, 0.34)),
          new CANNON.Vec3(0, 0.46, -l * 0.54)
        );
        for (const sx of [-w * 0.38, w * 0.38]) {
          this.body.addShape(
            new CANNON.Box(new CANNON.Vec3(0.08, 0.08, l * 0.23)),
            new CANNON.Vec3(sx, -h * 0.42, 0.12)
          );
        }
      } else if (sk === 'drone') {
        this.body.addShape(new CANNON.Box(new CANNON.Vec3(0.36, 0.14, 0.45)), new CANNON.Vec3(0, 0, 0));
        for (const [rx, rz] of [
          [-0.85, 0.85],
          [0.85, 0.85],
          [-0.85, -0.85],
          [0.85, -0.85],
        ]) {
          this.body.addShape(new CANNON.Sphere(0.16), new CANNON.Vec3(rx, 0.1, rz));
        }
      } else if (sk === 'balloon') {
        this.body.addShape(new CANNON.Sphere(w * 0.46), new CANNON.Vec3(0, 1.45, 0));
        this.body.addShape(new CANNON.Box(new CANNON.Vec3(0.65, 0.36, 0.65)), new CANNON.Vec3(0, -2.25, 0));
      } else if (sk === 'rocket' || sk === 'capsule') {
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(Math.max(0.6, w * 0.38), h * 0.44, Math.max(0.6, w * 0.38))),
          new CANNON.Vec3(0, 0, 0)
        );
      } else if (sk === 'paraglider' || sk === 'hang_glider') {
        this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.48, 0.1, l * 0.42)), new CANNON.Vec3(0, 1.05, 0));
        this.body.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.22, 0.4)), new CANNON.Vec3(0, -0.75, 0));
      } else {
        const isCommercial =
          sk === 'airliner' ||
          sk === 'jumbo_airliner' ||
          sk === 'super_airliner' ||
          sk === 'supersonic' ||
          sk === 'jet_exec';
        const isLargeAir =
          isCommercial || sk === 'cargo_plane' || sk === 'giant_cargo' || sk === 'bomber' || sk === 'shuttle';
        const fuseR = sk === 'super_airliner' ? 1.58 : isLargeAir ? 1.28 : Math.min(1.1, w * 0.22);
        const fuseLen = l * 0.68;

        // Cylindrical-approximated fuselage barrel (matches LatheGeometry 1:1!)
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(fuseR * 0.94, fuseR * 0.92, l * 0.46)),
          new CANNON.Vec3(0, 0, 0.04)
        );
        // Swept main wings split into root & swept outer panels (matches swept wing silhouette 1:1!)
        const wingSpan = sk === 'glider' ? l * 0.65 : sk === 'fighter' ? l * 0.36 : w * 0.48;
        const wingY = sk === 'cargo_plane' || sk === 'giant_cargo' ? fuseR * 0.78 : -0.18;
        const innerSpan = wingSpan * 0.52;
        const outerSpan = wingSpan * 0.5;
        const rootZ = sk === 'supersonic' || sk === 'fighter' || sk === 'shuttle' ? -l * 0.04 : 0.02;
        const outerZ = sk === 'supersonic' || sk === 'fighter' || sk === 'shuttle' ? -l * 0.24 : -l * 0.14;
        for (const side of [-1, 1]) {
          const innerShape = new CANNON.Box(
            new CANNON.Vec3(innerSpan * 0.5, 0.12, Math.max(0.55, l * 0.1))
          );
          const outerShape = new CANNON.Box(
            new CANNON.Vec3(outerSpan * 0.5, 0.1, Math.max(0.45, l * 0.065))
          );
          this.wingColliderShapes.push(innerShape, outerShape);
          this.body.addShape(
            innerShape,
            new CANNON.Vec3(side * (fuseR * 0.45 + innerSpan * 0.5), wingY, rootZ)
          );
          this.body.addShape(
            outerShape,
            new CANNON.Vec3(side * (fuseR * 0.45 + innerSpan + outerSpan * 0.48), wingY, outerZ)
          );
        }
        // Vertical tail stabilizer
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(0.14, h * 0.34, 0.85)),
          new CANNON.Vec3(0, h * 0.38, -l * 0.42)
        );
        // Landing gear / pontoons
        if (sk === 'seaplane') {
          for (const sx of [-1.05, 1.05]) {
            this.body.addShape(new CANNON.Box(new CANNON.Vec3(0.24, 0.21, 2.3)), new CANNON.Vec3(sx, -1.05, 0.2));
          }
        } else {
          const wr = 0.28;
          const wy = -h * 0.42;
          this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(0, wy, fuseLen * 0.34));
          this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(-fuseR * 0.95, wy, -0.4));
          this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(fuseR * 0.95, wy, -0.4));
        }
      }
      return;
    }

    if (arch === 'boat') {
      if (sk === 'submarine') {
        this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.4, w * 0.36, l * 0.42)), new CANNON.Vec3(0, 0, 0));
        this.body.addShape(new CANNON.Box(new CANNON.Vec3(0.38, 0.56, 1.1)), new CANNON.Vec3(0, h * 0.44, 0.4));
      } else {
        const hullH =
          sk === 'cruise' || sk === 'ferry' || sk === 'cargo_ship' || sk === 'carrier' ? h * 0.36 : h * 0.52;
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(w * 0.44, hullH * 0.52, l * 0.31)),
          new CANNON.Vec3(0, -hullH * 0.08, -l * 0.14)
        );
        // Narrower tapered bow box matching pointed ExtrudeGeometry hull
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(w * 0.24, hullH * 0.48, l * 0.17)),
          new CANNON.Vec3(0, -hullH * 0.06, l * 0.32)
        );
        if (sk === 'cruise' || sk === 'yacht' || sk === 'ferry' || sk === 'hovercraft') {
          this.body.addShape(
            new CANNON.Box(new CANNON.Vec3(w * 0.38, h * 0.18, l * 0.27)),
            new CANNON.Vec3(0, h * 0.26, -0.2)
          );
        } else if (sk === 'carrier') {
          this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.52, 0.16, l * 0.48)), new CANNON.Vec3(0, h * 0.12, 0));
          this.body.addShape(
            new CANNON.Box(new CANNON.Vec3(0.58, h * 0.24, 1.9)),
            new CANNON.Vec3(w * 0.36, h * 0.38, -1.2)
          );
        } else if (sk === 'cargo_ship' || sk === 'tanker_ship') {
          this.body.addShape(
            new CANNON.Box(new CANNON.Vec3(w * 0.39, h * 0.21, 1.4)),
            new CANNON.Vec3(0, h * 0.24, -l * 0.32)
          );
          if (sk === 'cargo_ship') {
            this.body.addShape(
              new CANNON.Box(new CANNON.Vec3(w * 0.39, 0.65, l * 0.23)),
              new CANNON.Vec3(0, h * 0.18, l * 0.1)
            );
          }
        }
      }
      return;
    }

    // Ground / Rail / Moto / Micromobility silhouette compound shapes
    if (sk === 'skateboard' || sk === 'skates' || sk === 'hoverboard' || sk === 'onewheel' || sk === 'unicycle') {
      this.body.addShape(
        new CANNON.Box(new CANNON.Vec3(Math.max(0.15, w * 0.42), 0.06, Math.max(0.38, l * 0.42))),
        new CANNON.Vec3(0, 0.0, 0)
      );
    } else if (arch === 'moto' || arch === 'micromobility') {
      this.body.addShape(
        new CANNON.Box(new CANNON.Vec3(Math.max(0.18, w * 0.36), Math.max(0.22, h * 0.25), l * 0.44)),
        new CANNON.Vec3(0, 0.02, 0)
      );
    } else if (sk === 'pickup') {
      // Lower chassis + open rear bed floor + front cab only
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.47, 0.24, l * 0.47)), new CANNON.Vec3(0, -0.32, 0));
      this.body.addShape(
        new CANNON.Box(new CANNON.Vec3(w * 0.43, 0.29, l * 0.18)),
        new CANNON.Vec3(0, 0.4, 0.44)
      );
    } else if (sk === 'bus' || sk === 'articulated_bus' || sk === 'double_bus' || sk === 'trolleybus' || sk === 'van' || sk === 'camper' || arch === 'rail') {
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.48, h * 0.22, l * 0.48)), new CANNON.Vec3(0, -h * 0.18, 0));
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.46, h * 0.23, l * 0.45)), new CANNON.Vec3(0, h * 0.2, 0));
    } else if (arch === 'heavy' || arch === 'machinery') {
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.47, h * 0.22, l * 0.48)), new CANNON.Vec3(0, -h * 0.18, 0));
      if (sk === 'semi' || sk === 'tow_truck' || sk === 'dump_truck' || sk === 'car_carrier') {
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(w * 0.45, h * 0.25, l * 0.19)),
          new CANNON.Vec3(0, h * 0.22, l * 0.27)
        );
      } else {
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(w * 0.45, h * 0.25, l * 0.43)),
          new CANNON.Vec3(0, h * 0.22, 0)
        );
      }
    } else if (sk === 'kart' || sk === 'formula1' || sk === 'buggy') {
      this.body.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.46, h * 0.22, l * 0.47)), new CANNON.Vec3(0, -h * 0.06, 0));
    } else {
      // Cars (sedan, supercar, muscle, coupe, convertible, hatch, wagon, suv, limo, police, micro)
      const isLongCab = sk === 'hatch' || sk === 'wagon' || sk === 'suv' || sk === 'limo' || sk === 'micro';
      const cabHalfL = l * (isLongCab ? 0.29 : 0.23);
      const cabZ = sk === 'supercar' ? 0.06 : sk === 'limo' ? -0.22 : -0.05;
      this.body.addShape(
        new CANNON.Box(new CANNON.Vec3(w * 0.47, h * 0.2, l * 0.48)),
        new CANNON.Vec3(0, -h * 0.12, 0)
      );
      if (sk !== 'convertible') {
        this.body.addShape(
          new CANNON.Box(new CANNON.Vec3(w * 0.42, h * 0.18, cabHalfL)),
          new CANNON.Vec3(0, h * 0.2, cabZ)
        );
      }
    }

    if (includeWheelSpheres) {
      if (wheelDefs.length > 0) {
        for (const wd of wheelDefs) {
          this.body.addShape(new CANNON.Sphere(wd.radius), new CANNON.Vec3(wd.x, wd.y, wd.z));
        }
      } else {
        const wr = this.wheelRadius;
        const wy = -h * 0.5 + wr;
        const wx = Math.max(0.2, w * 0.42);
        const wz = Math.max(0.3, l * 0.35);
        this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(-wx, wy, wz));
        this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(wx, wy, wz));
        this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(-wx, wy, -wz));
        this.body.addShape(new CANNON.Sphere(wr), new CANNON.Vec3(wx, wy, -wz));
      }
    }
  }

  public applyImpactDestruction(
    impulseSpeedMs: number,
    spawnGlassFn?: (x: number, y: number, z: number) => void,
    localHit?: THREE.Vector3
  ): number {
    if (impulseSpeedMs < 5.2) return 0;
    const severity = Math.min(1, impulseSpeedMs / 34);
    this.crumple = Math.min(1, this.crumple + severity * 0.55);

    const hitX = localHit?.x ?? 0;
    const hitY = localHit?.y ?? 0;
    const hitZ = localHit?.z ?? 1.5;

    const isFront = hitZ > 0.55;
    const isRear = hitZ < -0.55;
    const isLeft = hitX < -0.45;
    const isRight = hitX > 0.45;
    const isRoof = hitY > 0.38;

    if (isFront && this.hoodMesh) {
      this.hoodMesh.scale.z = Math.max(0.58, this.hoodMesh.scale.z - severity * 0.3);
      this.hoodMesh.rotation.x = Math.max(-0.32, this.hoodMesh.rotation.x - severity * 0.2);
      this.hoodMesh.position.y += severity * 0.04;
      this.hoodMesh.position.z -= severity * 0.05;
    }
    if (isRear && this.chassisMesh) {
      this.chassisMesh.scale.z = Math.max(0.78, this.chassisMesh.scale.z - severity * 0.14);
      this.chassisMesh.position.z += severity * 0.04;
    }
    if ((isLeft || isRight) && this.cabinMesh) {
      const sign = isLeft ? 1 : -1;
      this.cabinMesh.scale.x = Math.max(0.78, this.cabinMesh.scale.x - severity * 0.12);
      this.cabinMesh.rotation.z = THREE.MathUtils.clamp(
        this.cabinMesh.rotation.z + sign * severity * 0.09,
        -0.18,
        0.18
      );
    }
    if (isRoof && this.cabinMesh) {
      this.cabinMesh.scale.y = Math.max(0.65, this.cabinMesh.scale.y - severity * 0.2);
      this.cabinMesh.position.y -= severity * 0.04;
    }

    // Engine smoke only after significant front damage; fire ONLY on catastrophic wreck!
    if (this.crumple > 0.48 && (isFront || severity > 0.58)) {
      this.engineDamaged = true;
    }
    if (this.crumple > 0.94 && this.spec.archetype !== 'boat') {
      this.onFire = true;
    }

    let detachedCount = 0;

    const breakGlassMesh = (mesh: THREE.Mesh | null) => {
      if (!mesh || !mesh.visible) return false;
      mesh.visible = false;
      if (spawnGlassFn) {
        mesh.getWorldPosition(_tmpV);
        spawnGlassFn(_tmpV.x, _tmpV.y, _tmpV.z);
      }
      return true;
    };

    if (!this.windshieldBroken && this.windshieldMesh && (severity > 0.34 || (isFront && severity > 0.24))) {
      if (breakGlassMesh(this.windshieldMesh)) this.windshieldBroken = true;
    }
    if (!this.rearWindowBroken && this.rearWindowMesh && (severity > 0.48 || (isRear && severity > 0.26) || (isRoof && severity > 0.36))) {
      if (breakGlassMesh(this.rearWindowMesh)) this.rearWindowBroken = true;
    }
    if (!this.leftGlassBroken && this.leftSideGlassMesh && (severity > 0.52 || (isLeft && severity > 0.26) || (isRoof && severity > 0.34))) {
      if (breakGlassMesh(this.leftSideGlassMesh)) this.leftGlassBroken = true;
    }
    if (!this.rightGlassBroken && this.rightSideGlassMesh && (severity > 0.52 || (isRight && severity > 0.26) || (isRoof && severity > 0.34))) {
      if (breakGlassMesh(this.rightSideGlassMesh)) this.rightGlassBroken = true;
    }

    const detachPart = (mesh: THREE.Mesh | null, size: [number, number, number], mass: number) => {
      if (!mesh || !mesh.visible) return;
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      mesh.getWorldPosition(wp);
      mesh.getWorldQuaternion(wq);
      mesh.visible = false;

      const clone = new THREE.Mesh(mesh.geometry, mesh.material);
      clone.castShadow = true;
      clone.position.copy(wp);
      clone.quaternion.copy(wq);
      this.scene.add(clone);

      const partBody = new CANNON.Body({
        mass,
        material: this.propMat,
        linearDamping: 0.12,
        angularDamping: 0.25,
        position: new CANNON.Vec3(wp.x, wp.y, wp.z),
        shape: new CANNON.Box(new CANNON.Vec3(size[0] / 2, size[1] / 2, size[2] / 2)),
      });
      partBody.velocity.set(
        this.body.velocity.x * 0.45 + (Math.random() - 0.5) * 8,
        3.5 + Math.random() * 5,
        this.body.velocity.z * 0.45 + (Math.random() - 0.5) * 8
      );
      partBody.angularVelocity.set(
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8
      );
      this.world.addBody(partBody);
      this.detachedParts.push({ mesh: clone, body: partBody });
      detachedCount++;
    };

    if ((isFront || severity > 0.45) && severity > 0.36 && this.bumperMesh?.visible) {
      detachPart(this.bumperMesh, [1.8, 0.24, 0.24], 25);
    }
    if (isRear && severity > 0.38 && this.rearBumperMesh?.visible) {
      detachPart(this.rearBumperMesh, [1.8, 0.24, 0.22], 22);
    }
    if (isRear && severity > 0.48 && this.spoilerMesh?.visible) {
      detachPart(this.spoilerMesh, [1.7, 0.1, 0.28], 12);
    }
    if ((isLeft || severity > 0.58) && severity > 0.46 && this.leftDoorMesh?.visible) {
      detachPart(this.leftDoorMesh, [0.12, 0.56, 1.1], 32);
    }
    if ((isRight || severity > 0.58) && severity > 0.46 && this.rightDoorMesh?.visible) {
      detachPart(this.rightDoorMesh, [0.12, 0.56, 1.1], 32);
    }
    if (this.spec.archetype === 'aircraft' && severity > 0.46 && this.leftWingMesh?.visible) {
      detachPart(this.leftWingMesh, [4.0, 0.16, 1.3], 180);
      detachPart(this.rightWingMesh, [4.0, 0.16, 1.3], 180);
      for (const ws of this.wingColliderShapes) {
        this.body.removeShape(ws);
      }
      this.wingColliderShapes = [];
    }

    if (
      this.raycastVehicle &&
      !this.isTwoWheelInline &&
      this.wheels.length >= 4 &&
      severity > 0.68
    ) {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < this.wheels.length; i++) {
        if (this.detachedWheelFlags[i]) continue;
        const wi = this.raycastVehicle.wheelInfos[i];
        if (!wi) continue;
        const d = Math.hypot(
          wi.chassisConnectionPointLocal.x - hitX,
          wi.chassisConnectionPointLocal.z - hitZ
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx !== -1 && bestDist < 2.2) {
        this.detachedWheelFlags[bestIdx] = true;
        const wi = this.raycastVehicle.wheelInfos[bestIdx];
        wi.suspensionStiffness = 0;
        wi.maxSuspensionForce = 0;
        wi.frictionSlip = 0;
        wi.brake = 0;
        wi.engineForce = 0;

        const wm = this.wheels[bestIdx];
        if (wm && wm.visible) {
          const wp = new THREE.Vector3();
          wm.getWorldPosition(wp);
          wm.visible = false;

          const clone = new THREE.Mesh(wm.geometry, wm.material);
          clone.castShadow = true;
          clone.position.copy(wp);
          this.scene.add(clone);

          const wheelBody = new CANNON.Body({
            mass: 24,
            material: this.propMat,
            linearDamping: 0.08,
            angularDamping: 0.18,
            position: new CANNON.Vec3(wp.x, wp.y + 0.1, wp.z),
            shape: new CANNON.Sphere(this.wheelRadius),
          });
          wheelBody.velocity.set(
            this.body.velocity.x * 0.55 + (Math.random() - 0.5) * 10,
            3.2 + Math.random() * 4.5,
            this.body.velocity.z * 0.55 + (Math.random() - 0.5) * 10
          );
          wheelBody.angularVelocity.set(
            (Math.random() - 0.5) * 12,
            (Math.random() - 0.5) * 12,
            (Math.random() - 0.5) * 12
          );
          this.world.addBody(wheelBody);
          this.detachedParts.push({ mesh: clone, body: wheelBody });
          detachedCount++;
        }
      }
    }

    return detachedCount;
  }

  public syncMesh(wheelSpinDelta = 0) {
    this.group.position.set(this.body.position.x, this.body.position.y, this.body.position.z);
    this.group.quaternion.set(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );

    if (this.raycastVehicle && this.usesSceneWheels) {
      if (this.isTwoWheelInline && this.raycastVehicle.wheelInfos.length >= 4) {
        for (let i = 0; i < 4; i++) {
          this.raycastVehicle.updateWheelTransform(i);
        }
        const f0 = this.raycastVehicle.wheelInfos[0].worldTransform;
        const f1 = this.raycastVehicle.wheelInfos[1].worldTransform;
        const r0 = this.raycastVehicle.wheelInfos[2].worldTransform;
        const r1 = this.raycastVehicle.wheelInfos[3].worldTransform;

        if (this.wheels[0]) {
          _tmpV.set(
            (f0.position.x + f1.position.x) * 0.5,
            (f0.position.y + f1.position.y) * 0.5,
            (f0.position.z + f1.position.z) * 0.5
          );
          this.wheels[0].position.copy(_tmpV);
          this.wheels[0].quaternion.set(f0.quaternion.x, f0.quaternion.y, f0.quaternion.z, f0.quaternion.w);
        }
        if (this.wheels[1]) {
          _tmpV2.set(
            (r0.position.x + r1.position.x) * 0.5,
            (r0.position.y + r1.position.y) * 0.5,
            (r0.position.z + r1.position.z) * 0.5
          );
          this.wheels[1].position.copy(_tmpV2);
          this.wheels[1].quaternion.set(r0.quaternion.x, r0.quaternion.y, r0.quaternion.z, r0.quaternion.w);
        }
      } else {
        for (let i = 0; i < Math.min(this.wheels.length, this.raycastVehicle.wheelInfos.length); i++) {
          this.raycastVehicle.updateWheelTransform(i);
          const wt = this.raycastVehicle.wheelInfos[i].worldTransform;
          const wm = this.wheels[i];
          if (wm && wm.visible) {
            wm.position.set(wt.position.x, wt.position.y, wt.position.z);
            wm.quaternion.set(wt.quaternion.x, wt.quaternion.y, wt.quaternion.z, wt.quaternion.w);
          }
        }
      }
    } else if (wheelSpinDelta !== 0) {
      for (const w of this.wheels) {
        w.rotation.x += wheelSpinDelta;
      }
    }

    if (this.propellerMesh) {
      this.propellerMesh.rotation.z += 0.45;
    }
    for (const r of this.rotorMeshes) {
      r.rotation.y += 0.52;
    }

    for (const dp of this.detachedParts) {
      dp.mesh.position.set(dp.body.position.x, dp.body.position.y, dp.body.position.z);
      dp.mesh.quaternion.set(
        dp.body.quaternion.x,
        dp.body.quaternion.y,
        dp.body.quaternion.z,
        dp.body.quaternion.w
      );
    }
  }

  public applyAntiRollBar(dt: number) {
    if (!this.raycastVehicle || this.isTwoWheelInline) return;
    const infos = this.raycastVehicle.wheelInfos;
    if (infos.length < 4) return;
    // Compute left vs right suspension compression differential across front & rear axles
    let rollDelta = 0;
    let groundedPairs = 0;
    for (let i = 0; i + 1 < infos.length; i += 2) {
      if (this.detachedWheelFlags[i] || this.detachedWheelFlags[i + 1]) continue;
      const wl = infos[i];
      const wr = infos[i + 1];
      if (!wl.isInContact || !wr.isInContact) continue;
      const diff = (wl.suspensionLength - wr.suspensionLength) / Math.max(0.15, wl.suspensionRestLength);
      // Left wheel compressed more (shorter length) => chassis leans left => rollDelta negative
      rollDelta += wl.chassisConnectionPointLocal.x >= 0 ? diff : -diff;
      groundedPairs++;
    }
    if (groundedPairs > 0) {
      const avgDelta = rollDelta / groundedPairs;
      const fwd = this.getForwardDir();
      // Apply counter-roll angular impulse around chassis forward axis
      const corr = avgDelta * 7.5 * dt;
      this.body.angularVelocity.x -= fwd.x * corr;
      this.body.angularVelocity.z -= fwd.z * corr;
    }
  }

  public getForwardDir(): THREE.Vector3 {
    _tmpQ.set(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );
    return new THREE.Vector3(0, 0, 1).applyQuaternion(_tmpQ).normalize();
  }

  public dispose() {
    if (this.raycastVehicle) {
      this.raycastVehicle.removeFromWorld(this.world);
      this.raycastVehicle = null;
    } else {
      this.world.removeBody(this.body);
    }
    this.scene.remove(this.group);
    if (this.usesSceneWheels) {
      for (const w of this.wheels) {
        this.scene.remove(w);
      }
    }
    for (const dp of this.detachedParts) {
      this.world.removeBody(dp.body);
      this.scene.remove(dp.mesh);
    }
    this.disposables.forEach((d) => d.dispose());
  }
}
