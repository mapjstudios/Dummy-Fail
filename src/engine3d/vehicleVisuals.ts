import * as THREE from 'three';
import { VehicleSpec } from '../types/simulation3d';
import { SeatedPosture } from './ragdoll3d';
import { getCrashDummyTargetTexture } from './textures';

export interface WheelVisualDef {
  x: number;
  y: number;
  z: number;
  radius: number;
  thickness: number;
  isFront: boolean;
}

export interface CargoBedSpec {
  offset: THREE.Vector3;
  size: THREE.Vector3;
  isFlatbed?: boolean;
}

export interface PassengerSeatSpec {
  offset: THREE.Vector3;
  isChild?: boolean;
  posture?: SeatedPosture;
}

export interface VehicleVisualBuildResult {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  wheelDefs: WheelVisualDef[];
  driverSeatOffset: THREE.Vector3;
  riderPosture: SeatedPosture;
  passengerSeats: PassengerSeatSpec[];
  cargoBedSpec?: CargoBedSpec;
  chassisMesh: THREE.Mesh | null;
  cabinMesh: THREE.Mesh | null;
  hoodMesh: THREE.Mesh | null;
  bumperMesh: THREE.Mesh | null;
  rearBumperMesh: THREE.Mesh | null;
  spoilerMesh: THREE.Mesh | null;
  windshieldMesh: THREE.Mesh | null;
  rearWindowMesh: THREE.Mesh | null;
  leftSideGlassMesh: THREE.Mesh | null;
  rightSideGlassMesh: THREE.Mesh | null;
  leftDoorMesh: THREE.Mesh | null;
  rightDoorMesh: THREE.Mesh | null;
  leftWingMesh: THREE.Mesh | null;
  rightWingMesh: THREE.Mesh | null;
  propellerMesh: THREE.Mesh | null;
  rotorMeshes: THREE.Object3D[];
}

export function buildVehicleVisuals(
  spec: VehicleSpec,
  disposables: { dispose: () => void }[],
  options: {
    colorOverride?: number;
    wheelScene?: THREE.Scene | null;
    castShadow?: boolean;
    addGroundShadow?: boolean;
    includeNpcDriver?: boolean;
    includeNpcPassengers?: boolean;
    openCargoBed?: boolean;
  } = {}
): VehicleVisualBuildResult {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const wheelDefs: WheelVisualDef[] = [];
  const rotorMeshes: THREE.Object3D[] = [];
  const passengerSeats: PassengerSeatSpec[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const mainColor = options.colorOverride ?? spec.color;
  const accentColor = spec.accentColor;
  const castShadow = options.castShadow ?? true;
  const includeNpcPassengers = options.includeNpcPassengers ?? true;

  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: mainColor,
      roughness: 0.22,
      metalness: 0.62,
      clearcoat: 0.95,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.25,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.36,
      metalness: 0.55,
    })
  );
  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.85, metalness: 0.1 })
  );
  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x283142, roughness: 0.72, metalness: 0.15 })
  );
  const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe8edf3, roughness: 0.42 }));
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.16, metalness: 0.92, envMapIntensity: 1.3 })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x181f2c, roughness: 0.42, metalness: 0.78 })
  );
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.9, metalness: 0.05 })
  );
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9, envMapIntensity: 1.25 })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xbfe9ff,
      roughness: 0.06,
      metalness: 0.18,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const litCabinWinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    })
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.15 })
  );
  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.1 })
  );
  const beaconRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4 })
  );
  const beaconBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 1.4 })
  );
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9a5b25, roughness: 0.72 }));
  const dummyYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.44, metalness: 0.12 })
  );
  const dummyBlackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.2 })
  );
  const dummyTargetMat = trackMat(
    new THREE.MeshStandardMaterial({ map: getCrashDummyTargetTexture(), roughness: 0.42, metalness: 0.1 })
  );

  const res: VehicleVisualBuildResult = {
    group,
    wheels,
    wheelDefs,
    driverSeatOffset: new THREE.Vector3(0, 0.1, 0),
    riderPosture: 'car',
    passengerSeats,
    chassisMesh: null,
    cabinMesh: null,
    hoodMesh: null,
    bumperMesh: null,
    rearBumperMesh: null,
    spoilerMesh: null,
    windshieldMesh: null,
    rearWindowMesh: null,
    leftSideGlassMesh: null,
    rightSideGlassMesh: null,
    leftDoorMesh: null,
    rightDoorMesh: null,
    leftWingMesh: null,
    rightWingMesh: null,
    propellerMesh: null,
    rotorMeshes,
  };

  const w = spec.w;
  const h = spec.h;
  const l = spec.l;
  const sk = spec.shapeKind;

  if ((options.addGroundShadow ?? true) && spec.archetype !== 'aircraft') {
    const shadowGeo = trackGeo(new THREE.PlaneGeometry(w * 1.14, l * 1.05));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x05070a,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    const sp = new THREE.Mesh(shadowGeo, shadowMat);
    sp.position.y = -h / 2 + 0.05;
    group.add(sp);
  }

  const addBox = (
    bw: number,
    bh: number,
    bl: number,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, bh, bl)), mat);
    m.position.set(px, py, pz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    group.add(m);
    return m;
  };

  const addCyl = (
    rt: number,
    rb: number,
    ch: number,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0,
    segs = 14
  ) => {
    const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rt, rb, ch, segs)), mat);
    m.position.set(px, py, pz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    group.add(m);
    return m;
  };

  const addWheelMesh = (
    wx: number,
    wy: number,
    wz: number,
    radius: number,
    thickness: number,
    isFront: boolean,
    registerPhysics = true,
    customTireMat?: THREE.Material
  ) => {
    // Sculpted tire profile with beveled sidewall shoulders & deep-dish 5-spoke alloy rim + brake rotor/caliper
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(radius, radius, thickness, 26));
    wheelGeo.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(wheelGeo, customTireMat ?? tireMat);
    wheel.position.set(wx, wy, wz);
    wheel.castShadow = castShadow;

    // Stepped tire shoulder sidewall rings on both sides for authentic rounded tire profile
    const shoulder = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius * 0.78, radius * 0.17, 10, 22)).rotateY(Math.PI / 2),
      customTireMat ?? tireMat
    );
    shoulder.scale.set(thickness * 1.9, 1, 1);

    const rimBarrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, thickness + 0.012, 20)).rotateZ(
        Math.PI / 2
      ),
      darkMetalMat
    );
    const rimOuterLip = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius * 0.61, radius * 0.036, 8, 22)).rotateY(Math.PI / 2),
      rimMat
    );
    rimOuterLip.position.x = (wx >= 0 ? 1 : -1) * (thickness * 0.46);

    const hub = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, thickness + 0.032, 14)).rotateZ(
        Math.PI / 2
      ),
      rimMat
    );
    wheel.add(shoulder, rimBarrel, rimOuterLip, hub);

    // 5 sculpted twin-spoke alloy blades
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(thickness + 0.02, radius * 0.56, radius * 0.1)),
        rimMat
      );
      spoke.position.set(
        (wx >= 0 ? 1 : -1) * 0.008,
        Math.cos(ang) * radius * 0.34,
        Math.sin(ang) * radius * 0.34
      );
      spoke.rotation.x = -ang;
      wheel.add(spoke);
    }

    // Inner ventilated brake disc + red performance brake caliper (visible between alloy spokes!)
    if (radius >= 0.24) {
      const disc = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, thickness * 0.35, 16)).rotateZ(
          Math.PI / 2
        ),
        chromeMat
      );
      const caliper = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(thickness * 0.45, radius * 0.28, radius * 0.18)),
        beaconRedMat
      );
      caliper.position.set(0, radius * 0.14, radius * 0.32);
      wheel.add(disc, caliper);
    }

    if (registerPhysics) {
      if (options.wheelScene) {
        options.wheelScene.add(wheel);
      } else {
        group.add(wheel);
      }
      wheels.push(wheel);
      wheelDefs.push({ x: wx, y: wy, z: wz, radius, thickness, isFront });
    } else {
      group.add(wheel);
    }
    return wheel;
  };

  const addCarLights = (zFront: number, zRear: number, yLight: number, xSpan: number) => {
    for (const sx of [-xSpan, xSpan]) {
      // Projector LED headlight housing + glowing white DRL eyebrow strip
      addBox(w * 0.22, 0.11, 0.1, sx, yLight, zFront, darkMetalMat);
      addBox(w * 0.17, 0.075, 0.08, sx, yLight, zFront + 0.02, headlightMat);
      addBox(w * 0.21, 0.025, 0.09, sx, yLight + 0.055, zFront + 0.02, whiteMat);
      // Recessed rear LED taillight housing + glowing blade
      addBox(w * 0.24, 0.11, 0.09, sx, yLight, zRear, darkMetalMat);
      addBox(w * 0.2, 0.075, 0.08, sx, yLight, zRear - 0.02, taillightMat);
    }
    // Full-width center rear LED light bar accent & license plate
    addBox(w * 0.42, 0.032, 0.05, 0, yLight + 0.01, zRear - 0.02, taillightMat);
    addBox(w * 0.24, 0.11, 0.03, 0, yLight - 0.12, zRear - 0.01, whiteMat);
  };

  const addCockpitInterior = (
    seatX: number,
    seatY: number,
    seatZ: number,
    dualSeat = true,
    steerRadius = 0.19,
    hasRearBench = false,
    rearZOffset = -0.78
  ) => {
    addBox(w * 0.78, 0.06, l * (hasRearBench ? 0.54 : 0.44), 0, seatY - 0.14, seatZ + (hasRearBench ? -0.18 : 0.12), interiorMat);
    // Center console tunnel + gear shifter + glowing infotainment screen
    addBox(0.22, 0.18, 0.74, 0, seatY - 0.02, seatZ + 0.22, interiorMat);
    addCyl(0.018, 0.018, 0.16, 0, seatY + 0.13, seatZ + 0.34, chromeMat, 0.15);
    addBox(w * 0.78, 0.25, 0.34, 0, seatY + 0.26, seatZ + 0.62, interiorMat);
    // Illuminated dashboard gauge cluster & center navigation screen
    addBox(0.26, 0.1, 0.05, seatX, seatY + 0.38, seatZ + 0.52, litCabinWinMat);
    addBox(0.2, 0.13, 0.05, 0, seatY + 0.36, seatZ + 0.54, glassMat);

    const wheelRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(steerRadius, 0.026, 8, 18)),
      darkMetalMat
    );
    wheelRing.position.set(seatX, seatY + 0.38, seatZ + 0.42);
    wheelRing.rotation.x = -0.45;
    group.add(wheelRing);
    addCyl(0.026, 0.026, 0.28, seatX, seatY + 0.3, seatZ + 0.54, darkMetalMat, 1.15);

    const xs = dualSeat && Math.abs(seatX) > 0.15 ? [seatX, -seatX] : [seatX];
    for (const sx of xs) {
      addBox(0.46, 0.1, 0.48, sx, seatY - 0.04, seatZ + 0.04, seatMat);
      addBox(0.44, 0.54, 0.11, sx, seatY + 0.26, seatZ - 0.18, seatMat, -0.15, 0, 0);
      addBox(0.24, 0.16, 0.09, sx, seatY + 0.6, seatZ - 0.24, seatMat);
    }

    if (hasRearBench) {
      const rz = seatZ + rearZOffset;
      addBox(w * 0.72, 0.11, 0.46, 0, seatY - 0.04, rz, seatMat);
      addBox(w * 0.72, 0.5, 0.12, 0, seatY + 0.25, rz - 0.2, seatMat, -0.14, 0, 0);
      for (const rx of [-w * 0.22, w * 0.22]) {
        addBox(0.22, 0.15, 0.09, rx, seatY + 0.56, rz - 0.25, seatMat);
      }
    }
  };

  const addHollowGreenhouse = (
    cabW: number,
    cabH: number,
    cabLen: number,
    cabY: number,
    cabZ: number,
    pillarColorMat: THREE.Material
  ) => {
    const halfW = cabW * 0.5;
    const halfH = cabH * 0.5;
    const halfL = cabLen * 0.5;
    const roofY = cabY + halfH;
    const topInsetZ = Math.min(0.48, cabLen * 0.18);
    const frontBaseZ = cabZ + halfL;
    const frontRoofZ = frontBaseZ - topInsetZ;
    const rearBaseZ = cabZ - halfL;
    const rearRoofZ = rearBaseZ + topInsetZ * 0.85;
    const roofLen = frontRoofZ - rearRoofZ;

    res.cabinMesh = addBox(cabW * 0.9, 0.08, Math.max(0.5, roofLen), 0, roofY, (frontRoofZ + rearRoofZ) * 0.5, paintMat);

    const frontPitch = Math.atan2(topInsetZ, cabH);
    const aLen = Math.hypot(topInsetZ, cabH) + 0.04;
    for (const sx of [-halfW * 0.92, halfW * 0.92]) {
      addBox(0.08, aLen, 0.09, sx, cabY, (frontBaseZ + frontRoofZ) * 0.5, pillarColorMat, -frontPitch, 0, 0);
    }

    for (const sx of [-halfW * 0.94, halfW * 0.94]) {
      addBox(0.07, cabH, 0.11, sx, cabY, cabZ - cabLen * 0.05, pillarColorMat);
    }

    const rearPitch = Math.atan2(topInsetZ * 0.85, cabH);
    const cLen = Math.hypot(topInsetZ * 0.85, cabH) + 0.04;
    for (const sx of [-halfW * 0.92, halfW * 0.92]) {
      addBox(0.09, cLen, 0.12, sx, cabY, (rearBaseZ + rearRoofZ) * 0.5, pillarColorMat, rearPitch, 0, 0);
    }

    res.windshieldMesh = addBox(
      cabW * 0.86,
      aLen * 0.92,
      0.03,
      0,
      cabY,
      (frontBaseZ + frontRoofZ) * 0.5,
      glassMat,
      -frontPitch,
      0,
      0
    );

    res.rearWindowMesh = addBox(
      cabW * 0.84,
      cLen * 0.9,
      0.03,
      0,
      cabY,
      (rearBaseZ + rearRoofZ) * 0.5,
      glassMat,
      rearPitch,
      0,
      0
    );

    const sideGlassLen = Math.max(0.6, cabLen - topInsetZ * 1.4);
    res.leftSideGlassMesh = addBox(0.025, cabH * 0.82, sideGlassLen, -halfW * 0.93, cabY, cabZ - 0.04, glassMat);
    res.rightSideGlassMesh = addBox(0.025, cabH * 0.82, sideGlassLen, halfW * 0.93, cabY, cabZ - 0.04, glassMat);
  };

  // Authentic yellow+black crash-test dummy figure with target emblem
  const addCrashDummyFigure = (
    seatOffset: THREE.Vector3,
    posture: SeatedPosture,
    scale = 1.0,
    forceShow = false
  ) => {
    if (!forceShow && !options.includeNpcDriver) return;
    const g = new THREE.Group();
    g.position.copy(seatOffset);
    g.scale.setScalar(scale);

    const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.15, 0.18)), dummyBlackMat);
    pelvis.position.set(0, 0.04, 0);
    const torso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.14, 0.28, 5, 10)), dummyYellowMat);
    torso.position.set(0, 0.34, posture === 'moto' ? 0.06 : -0.04);
    torso.rotation.x = posture === 'moto' ? 0.28 : -0.14;

    const targetGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.01, 16)).rotateX(Math.PI / 2);
    const chestTarget = new THREE.Mesh(targetGeo, dummyTargetMat);
    chestTarget.position.set(0, 0.36, posture === 'moto' ? 0.2 : 0.1);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 14, 12)), dummyYellowMat);
    head.position.set(0, 0.66, posture === 'moto' ? 0.14 : -0.05);
    const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.114, 0.114, 0.032, 14)), dummyBlackMat);
    band.position.copy(head.position);
    const headSideL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.01, 14)).rotateZ(Math.PI / 2), dummyTargetMat);
    headSideL.position.set(-0.11, head.position.y, head.position.z);
    const headSideR = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.01, 14)).rotateZ(Math.PI / 2), dummyTargetMat);
    headSideR.position.set(0.11, head.position.y, head.position.z);

    const lArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.048, 0.26, 4, 8)), dummyYellowMat);
    lArm.position.set(-0.18, 0.38, posture === 'standing' ? 0.08 : 0.2);
    lArm.rotation.x = posture === 'standing' ? 0.3 : 1.15;
    const rArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.048, 0.26, 4, 8)), dummyYellowMat);
    rArm.position.set(0.18, 0.38, posture === 'standing' ? 0.08 : 0.2);
    rArm.rotation.x = posture === 'standing' ? 0.3 : 1.15;

    const lLeg = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.06, 0.32, 4, 8)), dummyYellowMat);
    const rLeg = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.06, 0.32, 4, 8)), dummyYellowMat);
    if (posture === 'standing') {
      pelvis.position.set(0, 0.85, 0);
      torso.position.set(0, 1.18, 0);
      chestTarget.position.set(0, 1.2, 0.145);
      head.position.set(0, 1.54, 0);
      band.position.copy(head.position);
      headSideL.position.set(-0.11, 1.54, 0);
      headSideR.position.set(0.11, 1.54, 0);
      lArm.position.set(-0.2, 1.18, 0.08);
      rArm.position.set(0.2, 1.18, 0.08);
      lLeg.position.set(-0.1, 0.44, 0);
      rLeg.position.set(0.1, 0.44, 0);
    } else {
      lLeg.position.set(-0.1, 0.0, 0.22);
      lLeg.rotation.x = 1.35;
      rLeg.position.set(0.1, 0.0, 0.22);
      rLeg.rotation.x = 1.35;
    }

    g.add(pelvis, torso, chestTarget, head, band, headSideL, headSideR, lArm, rArm, lLeg, rLeg);
    group.add(g);
  };

  // ==================== 1. CARS, FORMULA 1, MONSTER TRUCK & LIGHT 4-WHEELERS ====================
  if (
    sk === 'micro' ||
    sk === 'hatch' ||
    sk === 'sedan' ||
    sk === 'wagon' ||
    sk === 'coupe' ||
    sk === 'convertible' ||
    sk === 'suv' ||
    sk === 'pickup' ||
    sk === 'van' ||
    sk === 'supercar' ||
    sk === 'muscle' ||
    sk === 'limo' ||
    sk === 'camper' ||
    sk === 'buggy' ||
    sk === 'golf_cart' ||
    sk === 'kart' ||
    sk === 'police' ||
    sk === 'rover' ||
    sk === 'monster_truck' ||
    sk === 'formula1'
  ) {
    if (sk === 'formula1') {
      const wheelR = 0.34;
      const wheelY = -h / 2 + wheelR;
      const frontZ = l * 0.36;
      const rearZ = -l * 0.34;
      const wx = w * 0.46;

      // Sculpted central F1 monocoque + tapered nose cone
      res.chassisMesh = addBox(w * 0.34, 0.32, l * 0.58, 0, -0.1, -0.05, paintMat);
      res.hoodMesh = addBox(w * 0.22, 0.2, l * 0.36, 0, -0.14, l * 0.34, paintMat, 0.14, 0, 0);
      // Aerodynamic sidepods with dark cooling intakes
      for (const sx of [-w * 0.28, w * 0.28]) {
        addBox(0.38, 0.34, l * 0.34, sx, -0.1, -0.12, paintMat);
        addBox(0.32, 0.24, 0.08, sx, -0.1, 0.56, darkMetalMat);
      }
      // Carbon floor plank + front dual-element aero wing + endplates
      addBox(w * 0.86, 0.05, l * 0.62, 0, -0.26, -0.08, darkMetalMat);
      res.bumperMesh = addBox(w * 1.02, 0.07, 0.38, 0, -0.22, l * 0.48, accentMat);
      for (const sx of [-w * 0.5, w * 0.5]) {
        addBox(0.05, 0.24, 0.42, sx, -0.15, l * 0.48, paintMat);
      }
      // Huge rear DRS wing + rain light
      res.spoilerMesh = addBox(w * 0.94, 0.08, 0.38, 0, 0.42, -l * 0.44, accentMat, 0.18, 0, 0);
      for (const sx of [-w * 0.45, w * 0.45]) {
        addBox(0.05, 0.6, 0.42, sx, 0.18, -l * 0.44, darkMetalMat);
      }
      addBox(0.14, 0.1, 0.08, 0, -0.12, -l * 0.5, taillightMat);
      // Halo titanium cockpit arch + airbox roll hoop
      addBox(0.28, 0.38, 0.58, 0, 0.22, -0.35, paintMat);
      addCyl(0.025, 0.025, 0.52, 0, 0.25, 0.45, darkMetalMat, 0.65);
      const haloRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.32, 0.026, 8, 16, Math.PI)),
        darkMetalMat
      );
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.set(0, 0.32, 0.24);
      group.add(haloRing);
      // Exposed carbon suspension wishbones
      for (const sx of [-w * 0.32, w * 0.32]) {
        addCyl(0.022, 0.022, 0.65, sx, wheelY + 0.05, frontZ, darkMetalMat, 0, 0, Math.PI / 2);
        addCyl(0.022, 0.022, 0.65, sx, wheelY + 0.05, rearZ, darkMetalMat, 0, 0, Math.PI / 2);
      }

      addCockpitInterior(0, -0.08, 0.08, false, 0.14);
      addWheelMesh(wx, wheelY, frontZ, wheelR, 0.32, true);
      addWheelMesh(-wx, wheelY, frontZ, wheelR, 0.32, true);
      addWheelMesh(wx, wheelY, rearZ, wheelR * 1.04, 0.38, false);
      addWheelMesh(-wx, wheelY, rearZ, wheelR * 1.04, 0.38, false);
      res.driverSeatOffset.set(0, -0.06, 0.08);
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    if (sk === 'monster_truck') {
      const wheelR = 0.78;
      const wheelY = -h / 2 + wheelR * 0.92;
      const frontZ = l * 0.34;
      const rearZ = -l * 0.34;
      const wx = w * 0.48;

      // High lifted tubular suspension frame + coilover struts
      res.chassisMesh = addBox(w * 0.52, 0.32, l * 0.78, 0, -0.45, 0, darkMetalMat);
      for (const sx of [-w * 0.34, w * 0.34]) {
        for (const sz of [frontZ, rearZ]) {
          addCyl(0.09, 0.09, 0.78, sx, -0.45, sz, accentMat, 0, 0, sx > 0 ? -0.18 : 0.18);
        }
      }
      // Lifted muscle pickup body shell high above massive tires
      const bodyY = 0.25;
      addBox(w * 0.84, 0.52, l * 0.92, 0, bodyY, 0, paintMat);
      res.hoodMesh = addBox(w * 0.8, 0.36, l * 0.28, 0, bodyY + 0.22, l * 0.32, paintMat, 0.08);
      // Chrome rollbar & floodlights
      for (const sx of [-w * 0.36, w * 0.36]) {
        addCyl(0.05, 0.05, 0.68, sx, bodyY + 0.55, -0.2, chromeMat);
      }
      addCyl(0.05, 0.05, w * 0.76, 0, bodyY + 0.88, -0.2, chromeMat, 0, 0, Math.PI / 2);
      for (const lx of [-0.45, -0.15, 0.15, 0.45]) {
        addCyl(0.09, 0.09, 0.08, lx, bodyY + 0.96, -0.16, headlightMat, Math.PI / 2);
      }
      const cabZ = 0.38;
      addCockpitInterior(w * 0.22, bodyY + 0.16, cabZ - 0.05, true, 0.2);
      addHollowGreenhouse(w * 0.78, 0.56, l * 0.34, bodyY + 0.62, cabZ, paintMat);
      res.bumperMesh = addBox(w * 0.88, 0.24, 0.26, 0, bodyY - 0.12, l * 0.49, chromeMat);
      res.rearBumperMesh = addBox(w * 0.88, 0.22, 0.24, 0, bodyY - 0.12, -l * 0.48, chromeMat);
      addCarLights(l * 0.47, -l * 0.47, bodyY + 0.12, w * 0.32);

      addWheelMesh(wx, wheelY, frontZ, wheelR, 0.58, true);
      addWheelMesh(-wx, wheelY, frontZ, wheelR, 0.58, true);
      addWheelMesh(wx, wheelY, rearZ, wheelR, 0.58, false);
      addWheelMesh(-wx, wheelY, rearZ, wheelR, 0.58, false);
      res.driverSeatOffset.set(w * 0.22, bodyY + 0.16, cabZ - 0.05);
      passengerSeats.push(
        { offset: new THREE.Vector3(-w * 0.22, bodyY + 0.16, cabZ - 0.05), posture: 'car' }
      );
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    const wheelR =
      sk === 'kart'
        ? 0.18
        : sk === 'golf_cart'
        ? 0.24
        : sk === 'micro'
        ? 0.28
        : sk === 'suv' || sk === 'pickup' || sk === 'camper'
        ? 0.42
        : sk === 'van'
        ? 0.38
        : sk === 'buggy'
        ? 0.36
        : sk === 'rover'
        ? 0.34
        : 0.35;

    const wheelY = -h / 2 + wheelR * 0.85;
    const frontZ = l * 0.31;
    const rearZ = -l * 0.31;
    const wx = w * 0.47;

    if (sk === 'kart') {
      res.chassisMesh = addBox(w * 0.64, 0.12, l * 0.9, 0, -0.1, 0, paintMat);
      addBox(w * 0.9, 0.14, 0.72, 0, -0.06, 0, accentMat);
      addCockpitInterior(0, -0.02, -0.08, false, 0.14);
      res.bumperMesh = addBox(w * 0.85, 0.12, 0.22, 0, -0.07, l * 0.44, accentMat);
      res.spoilerMesh = addBox(w * 0.84, 0.08, 0.24, 0, 0.28, -l * 0.44, accentMat);
      res.driverSeatOffset.set(0, 0.0, -0.1);
    } else if (sk === 'golf_cart') {
      res.chassisMesh = addBox(w * 0.92, 0.3, l * 0.9, 0, -0.38, 0, paintMat);
      res.hoodMesh = addBox(w * 0.88, 0.34, l * 0.32, 0, -0.18, l * 0.3, paintMat);
      addCockpitInterior(w * 0.22, -0.15, -0.05, true, 0.16);
      res.cabinMesh = addBox(w * 0.9, 0.08, l * 0.76, 0, 0.72, -0.1, whiteMat);
      for (const sx of [-w * 0.4, w * 0.4]) {
        for (const sz of [-l * 0.4, l * 0.22]) {
          addCyl(0.03, 0.03, 0.96, sx, 0.24, sz, darkMetalMat);
        }
      }
      res.windshieldMesh = addBox(w * 0.82, 0.56, 0.03, 0, 0.34, l * 0.22, glassMat);
      res.driverSeatOffset.set(w * 0.22, -0.14, -0.05);
    } else if (sk === 'buggy') {
      res.chassisMesh = addBox(w * 0.66, 0.26, l * 0.88, 0, -0.26, 0, paintMat);
      addCockpitInterior(w * 0.18, -0.08, -0.08, true, 0.17);
      for (const sx of [-w * 0.32, w * 0.32]) {
        addCyl(0.035, 0.035, 0.82, sx, 0.24, 0.38, darkMetalMat, -0.45);
        addCyl(0.035, 0.035, 0.84, sx, 0.24, -0.48, darkMetalMat, 0.45);
        addCyl(0.035, 0.035, 0.86, sx, 0.56, -0.05, darkMetalMat, Math.PI / 2);
      }
      res.hoodMesh = addBox(w * 0.56, 0.2, l * 0.3, 0, -0.1, l * 0.34, paintMat, 0.2, 0, 0);
      res.spoilerMesh = addBox(w * 0.76, 0.07, 0.24, 0, 0.56, -l * 0.4, accentMat);
      res.driverSeatOffset.set(w * 0.18, -0.06, -0.08);
    } else if (sk === 'rover') {
      res.chassisMesh = addBox(w * 0.68, 0.38, l * 0.72, 0, 0.02, 0, whiteMat);
      addBox(w * 0.82, 0.06, l * 0.55, 0, 0.26, -0.1, accentMat);
      const mast = addBox(0.12, 0.62, 0.12, 0.2, 0.52, 0.45, chromeMat);
      addBox(0.32, 0.16, 0.2, 0.2, 0.82, 0.52, darkMetalMat);
      res.cabinMesh = mast;
      res.driverSeatOffset.set(0, 0.28, -0.15);
    } else if (sk === 'pickup') {
      res.chassisMesh = addBox(w * 0.94, 0.46, l * 0.94, 0, -0.32, 0, paintMat);
      res.hoodMesh = addBox(w * 0.88, 0.32, l * 0.28, 0, 0.0, l * 0.35, paintMat, 0.1, 0, 0);
      // Open cargo bed sidewalls, tailgate & ribbed dark metal floor slats
      addBox(0.11, 0.38, l * 0.4, -w * 0.44, 0.06, -l * 0.27, paintMat);
      addBox(0.11, 0.38, l * 0.4, w * 0.44, 0.06, -l * 0.27, paintMat);
      addBox(w * 0.92, 0.38, 0.1, 0, 0.06, -l * 0.46, paintMat);
      addBox(w * 0.8, 0.06, l * 0.38, 0, -0.08, -l * 0.27, interiorMat);
      for (let rs = -2; rs <= 2; rs++) {
        addBox(0.04, 0.02, l * 0.36, rs * (w * 0.14), -0.04, -l * 0.27, darkMetalMat);
      }
      // Flared wheel arches, side step rails & sport rollbar
      for (const sx of [-w * 0.47, w * 0.47]) {
        addBox(0.11, 0.06, l * 0.42, sx * 1.03, -0.52, 0.08, darkMetalMat);
        for (const wz of [frontZ, rearZ]) {
          const arch = new THREE.Mesh(
            trackGeo(new THREE.TorusGeometry(wheelR * 1.1, 0.05, 7, 14, Math.PI)).rotateY(Math.PI / 2),
            darkMetalMat
          );
          arch.position.set(sx, wheelY + 0.02, wz);
          group.add(arch);
        }
      }
      addCyl(0.04, 0.04, 0.6, -w * 0.4, 0.42, -l * 0.06, chromeMat);
      addCyl(0.04, 0.04, 0.6, w * 0.4, 0.42, -l * 0.06, chromeMat);
      addCyl(0.04, 0.04, w * 0.8, 0, 0.7, -l * 0.06, chromeMat, 0, 0, Math.PI / 2);

      const cabY = 0.44;
      const cabZ = 0.48;
      addCockpitInterior(w * 0.22, -0.06, cabZ - 0.1, true, 0.2, true, -0.42);
      addHollowGreenhouse(w * 0.86, 0.58, l * 0.35, cabY, cabZ - 0.04, paintMat);
      // Doors, handles & truck tow mirrors
      res.leftDoorMesh = addBox(0.07, 0.42, l * 0.3, -w * 0.46, -0.1, cabZ - 0.04, paintMat);
      res.rightDoorMesh = addBox(0.07, 0.42, l * 0.3, w * 0.46, -0.1, cabZ - 0.04, paintMat);
      for (const sx of [-w * 0.53, w * 0.53]) {
        addBox(0.14, 0.04, 0.07, sx * 0.92, 0.16, cabZ + 0.24, darkMetalMat);
        addBox(0.18, 0.13, 0.1, sx, 0.2, cabZ + 0.24, darkMetalMat);
      }
      res.bumperMesh = addBox(w * 0.98, 0.24, 0.22, 0, -0.48, l * 0.49, chromeMat);
      res.rearBumperMesh = addBox(w * 0.96, 0.22, 0.2, 0, -0.48, -l * 0.48, chromeMat);
      addBox(w * 0.54, 0.24, 0.08, 0, -0.1, l * 0.48, darkMetalMat);
      for (const gy of [-0.05, 0.02, 0.09]) {
        addBox(w * 0.48, 0.02, 0.09, 0, -0.1 + gy, l * 0.485, chromeMat);
      }
      addCarLights(l * 0.48, -l * 0.48, -0.1, w * 0.34);
      res.driverSeatOffset.set(w * 0.22, -0.05, cabZ - 0.1);
      passengerSeats.push(
        { offset: new THREE.Vector3(-w * 0.22, -0.05, cabZ - 0.1), posture: 'car' },
        { offset: new THREE.Vector3(w * 0.2, -0.05, cabZ - 0.52), isChild: true, posture: 'car' },
        { offset: new THREE.Vector3(-w * 0.2, -0.05, cabZ - 0.52), isChild: true, posture: 'car' }
      );
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.22, -l * 0.27),
        size: new THREE.Vector3(w * 0.72, 0.5, l * 0.34),
        isFlatbed: true,
      };
    } else if (sk === 'camper') {
      res.chassisMesh = addBox(w * 0.96, 0.64, l * 0.94, 0, -0.6, 0, whiteMat);
      addBox(w * 0.95, 1.38, l * 0.68, 0, 0.35, -l * 0.14, whiteMat);
      addBox(w * 0.97, 0.2, l * 0.66, 0, 0.15, -l * 0.14, accentMat);
      addBox(w * 0.97, 0.42, l * 0.45, 0, 0.48, -l * 0.15, glassMat);
      const cabZ = l * 0.32;
      addCockpitInterior(w * 0.24, -0.25, cabZ - 0.12, true, 0.22);
      res.hoodMesh = addBox(w * 0.9, 0.54, l * 0.22, 0, -0.34, l * 0.4, paintMat, 0.14, 0, 0);
      addHollowGreenhouse(w * 0.9, 0.72, l * 0.28, 0.42, cabZ, paintMat);
      addCarLights(l * 0.48, -l * 0.47, -0.42, w * 0.36);
      res.driverSeatOffset.set(w * 0.24, -0.24, cabZ - 0.12);
      passengerSeats.push(
        { offset: new THREE.Vector3(-w * 0.24, -0.24, cabZ - 0.12), posture: 'car' },
        { offset: new THREE.Vector3(w * 0.24, -0.24, cabZ - 0.95), isChild: true, posture: 'car' },
        { offset: new THREE.Vector3(-w * 0.24, -0.24, cabZ - 0.95), isChild: true, posture: 'car' }
      );
    } else {
      const isVan = sk === 'van';
      const isSuv = sk === 'suv';
      const isSupercar = sk === 'supercar';
      const isMuscle = sk === 'muscle';
      const isLimo = sk === 'limo';

      const beltY = isVan ? -0.15 : isSuv ? -0.05 : -0.12;
      const bodyH = isVan ? h * 0.48 : isSuv ? h * 0.38 : h * 0.36;
      const cabH = isVan ? h * 0.38 : isSupercar ? 0.44 : h * 0.38;
      const cabLen =
        sk === 'hatch' || sk === 'wagon' || isSuv || isVan || sk === 'micro'
          ? l * 0.58
          : isLimo
          ? l * 0.64
          : l * 0.48;
      const cabZ = isVan ? 0.1 : isSupercar ? 0.08 : isLimo ? -0.22 : -0.06;
      const driverSeatZ = isVan ? cabZ + 0.45 : isLimo ? cabZ + cabLen * 0.34 : cabZ + 0.24;
      const driverSeatY = beltY + bodyH * 0.18;
      const driverSeatX = w * 0.22;
      const rearSeatZ = driverSeatZ - (isLimo ? 1.55 : isSupercar ? 0.62 : 0.78);

      // Sculpted ExtrudeGeometry Automotive Body Shell (contoured nose, sloped hood, wheel arches, fastback/deck trunk, beveled panels!)
      const halfL = l * 0.49;
      const bodyBotY = beltY - bodyH * 0.48;
      const bodyTopY = beltY + bodyH * 0.46;
      const hoodDrop = isSupercar ? 0.16 : isVan ? 0.08 : 0.1;
      const noseH = isSupercar ? 0.22 : isSuv || isVan ? bodyH * 0.62 : bodyH * 0.5;
      const deckLen = sk === 'hatch' || isSuv || isVan ? l * 0.08 : l * 0.18;

      const bodyProfile = new THREE.Shape();
      bodyProfile.moveTo(-halfL, bodyBotY + 0.08);
      bodyProfile.lineTo(halfL - 0.08, bodyBotY + 0.04);
      bodyProfile.quadraticCurveTo(halfL + 0.06, bodyBotY + 0.08, halfL, bodyBotY + noseH);
      // Aerodynamic sloped hood up to cowl base
      bodyProfile.quadraticCurveTo(
        l * 0.34,
        bodyTopY - hoodDrop * 0.4,
        cabZ + cabLen * 0.48,
        bodyTopY
      );
      // Beltline shoulder back to decklid/tail
      bodyProfile.lineTo(cabZ - cabLen * 0.48, bodyTopY + (isSupercar ? 0.04 : 0));
      bodyProfile.quadraticCurveTo(
        -halfL + deckLen * 0.35,
        bodyTopY - (isSupercar ? 0.02 : 0.05),
        -halfL,
        bodyTopY - (sk === 'hatch' || isVan ? 0.02 : 0.1)
      );
      bodyProfile.closePath();

      const sculptedGeo = trackGeo(
        new THREE.ExtrudeGeometry(bodyProfile, {
          depth: w * 0.84,
          bevelEnabled: true,
          bevelThickness: 0.06,
          bevelSize: 0.045,
          bevelSegments: 2,
          curveSegments: 8,
        })
      );
      sculptedGeo.translate(0, 0, -w * 0.42);
      sculptedGeo.rotateY(-Math.PI / 2);
      const sculptedChassis = new THREE.Mesh(sculptedGeo, paintMat);
      sculptedChassis.castShadow = castShadow;
      group.add(sculptedChassis);
      res.chassisMesh = sculptedChassis;

      // Flared sculpted wheel-arch eyebrows & dark inner wheel wells + aerodynamic side skirts
      for (const sx of [-w * 0.46, w * 0.46]) {
        addBox(0.09, 0.09, l * 0.56, sx, beltY - bodyH * 0.42, 0, darkMetalMat);
        for (const wz of [frontZ, rearZ]) {
          const arch = new THREE.Mesh(
            trackGeo(new THREE.TorusGeometry(wheelR * 1.12, 0.045, 7, 14, Math.PI)).rotateY(Math.PI / 2),
            paintMat
          );
          arch.position.set(sx * 0.99, wheelY + 0.03, wz);
          group.add(arch);
          // Dark wheel well cavity behind tire
          addCyl(wheelR * 1.04, wheelR * 1.04, 0.16, sx * 0.72, wheelY + 0.04, wz, interiorMat, 0, 0, Math.PI / 2, 12);
        }
      }

      // Breakable / deformable outer door panels with sculpted side crease & chrome door handles
      res.leftDoorMesh = addBox(0.08, bodyH * 0.66, cabLen * 0.88, -w * 0.46, beltY + 0.04, cabZ, paintMat);
      res.rightDoorMesh = addBox(0.08, bodyH * 0.66, cabLen * 0.88, w * 0.46, beltY + 0.04, cabZ, paintMat);
      for (const sx of [-w * 0.505, w * 0.505]) {
        addBox(0.03, 0.045, 0.18, sx, beltY + 0.16, cabZ - 0.15, chromeMat);
        addBox(0.02, 0.035, cabLen * 0.86, sx * 0.99, beltY - 0.08, cabZ, darkMetalMat);
      }

      // Deformable sculpted hood panel (matches hood slope cleanly)
      res.hoodMesh = addBox(
        w * 0.8,
        0.08,
        l * 0.3,
        0,
        bodyTopY - hoodDrop * 0.35,
        l * 0.32,
        paintMat,
        isSupercar ? 0.16 : 0.09,
        0,
        0
      );

      // Detailed front radiator grille, chrome emblem bar, lower aero chin splitter & rear diffuser
      addBox(w * 0.54, bodyH * 0.32, 0.06, 0, beltY - 0.04, l * 0.49, darkMetalMat);
      for (const gy of [-0.06, 0.0, 0.06]) {
        addBox(w * 0.5, 0.018, 0.07, 0, beltY - 0.04 + gy, l * 0.495, chromeMat);
      }
      res.bumperMesh = addBox(w * 0.96, 0.14, 0.18, 0, bodyBotY + 0.06, l * 0.495, darkMetalMat);
      res.rearBumperMesh = addBox(w * 0.94, 0.16, 0.18, 0, bodyBotY + 0.07, -l * 0.485, darkMetalMat);
      // Rear aerodynamic diffuser fins & quad chrome exhaust tips
      for (const dx of [-w * 0.18, 0, w * 0.18]) {
        addBox(0.03, 0.1, 0.12, dx, bodyBotY + 0.02, -l * 0.505, darkMetalMat);
      }
      for (const ex of [-w * 0.29, -w * 0.21, w * 0.21, w * 0.29]) {
        addCyl(0.046, 0.046, 0.22, ex, bodyBotY + 0.05, -l * 0.5, chromeMat, Math.PI / 2);
      }

      // Sculpted side mirrors on angled stalks
      for (const sx of [-w * 0.52, w * 0.52]) {
        addBox(0.11, 0.035, 0.06, sx * 0.94, beltY + bodyH * 0.38, driverSeatZ + 0.42, darkMetalMat);
        addBox(0.16, 0.09, 0.11, sx, beltY + bodyH * 0.41, driverSeatZ + 0.42, paintMat);
      }

      const hasRearBench = !isSupercar && sk !== 'micro';
      addCockpitInterior(driverSeatX, driverSeatY, driverSeatZ, true, 0.18, hasRearBench, rearSeatZ - driverSeatZ);

      const greenhouseY = beltY + bodyH * 0.35 + cabH * 0.48;
      if (sk === 'convertible') {
        res.windshieldMesh = addBox(w * 0.8, cabH * 0.9, 0.04, 0, greenhouseY - 0.04, cabZ + cabLen * 0.48, glassMat, -0.58, 0, 0);
        for (const sx of [-w * 0.38, w * 0.38]) {
          addBox(0.07, cabH * 0.95, 0.08, sx, greenhouseY - 0.04, cabZ + cabLen * 0.48, chromeMat, -0.58, 0, 0);
          addCyl(0.04, 0.04, 0.32, sx * 0.72, beltY + 0.46, rearSeatZ - 0.18, chromeMat);
        }
      } else {
        addHollowGreenhouse(w * 0.86, cabH, cabLen, greenhouseY, cabZ, paintMat);
        // Panoramic tinted sunroof & shark-fin antenna on roof
        addBox(w * 0.52, 0.03, cabLen * 0.38, 0, greenhouseY + cabH * 0.5 + 0.025, cabZ + 0.08, darkMetalMat);
        addBox(0.04, 0.11, 0.2, 0, greenhouseY + cabH * 0.5 + 0.07, cabZ - cabLen * 0.28, paintMat, -0.35);
      }

      if (isSupercar || sk === 'coupe' || isMuscle) {
        res.spoilerMesh = addBox(w * 0.92, 0.06, 0.28, 0, bodyTopY + 0.2, -l * 0.45, darkMetalMat);
        addBox(0.06, 0.2, 0.15, -w * 0.3, bodyTopY + 0.09, -l * 0.44, darkMetalMat);
        addBox(0.06, 0.2, 0.15, w * 0.3, bodyTopY + 0.09, -l * 0.44, darkMetalMat);
        if (isMuscle) {
          addBox(0.46, 0.14, 0.54, 0, bodyTopY + 0.04, l * 0.28, chromeMat);
        }
      }
      if (isSuv) {
        for (const sx of [-w * 0.32, w * 0.32]) {
          addBox(0.06, 0.07, cabLen * 0.65, sx, greenhouseY + cabH * 0.55, cabZ, darkMetalMat);
        }
        addCyl(0.32, 0.32, 0.22, 0, beltY + 0.16, -l * 0.49, tireMat, Math.PI / 2);
      }
      if (sk === 'police') {
        addBox(0.09, 0.5, cabLen * 0.55, -w * 0.46, beltY + 0.06, cabZ, whiteMat);
        addBox(0.09, 0.5, cabLen * 0.55, w * 0.46, beltY + 0.06, cabZ, whiteMat);
        const roofY = greenhouseY + cabH * 0.56;
        addBox(0.55, 0.11, 0.24, -0.28, roofY, cabZ, beaconRedMat);
        addBox(0.55, 0.11, 0.24, 0.28, roofY, cabZ, beaconBlueMat);
        addBox(w * 0.86, 0.24, 0.12, 0, beltY - 0.16, l * 0.53, darkMetalMat);
      }

      addCarLights(l * 0.485, -l * 0.485, beltY + 0.03, w * 0.33);
      res.driverSeatOffset.set(driverSeatX, driverSeatY, driverSeatZ);

      if (hasRearBench) {
        passengerSeats.push(
          { offset: new THREE.Vector3(-driverSeatX, driverSeatY, driverSeatZ), posture: 'car' },
          { offset: new THREE.Vector3(driverSeatX * 0.9, driverSeatY, rearSeatZ), isChild: true, posture: 'car' },
          { offset: new THREE.Vector3(-driverSeatX * 0.9, driverSeatY, rearSeatZ), isChild: true, posture: 'car' }
        );
      } else if (w > 1.3) {
        passengerSeats.push({ offset: new THREE.Vector3(-driverSeatX, driverSeatY, driverSeatZ), posture: 'car' });
      }
    }

    if (sk === 'rover') {
      for (const rz of [frontZ, 0, rearZ]) {
        addWheelMesh(wx, wheelY, rz, wheelR, 0.22, rz > 0);
        addWheelMesh(-wx, wheelY, rz, wheelR, 0.22, rz > 0);
      }
    } else {
      const thick = sk === 'kart' ? 0.16 : sk === 'supercar' ? 0.3 : 0.24;
      addWheelMesh(wx, wheelY, frontZ, wheelR, thick, true);
      addWheelMesh(-wx, wheelY, frontZ, wheelR, thick, true);
      addWheelMesh(wx, wheelY, rearZ, wheelR, thick, false);
      addWheelMesh(-wx, wheelY, rearZ, wheelR, thick, false);
    }
    addCrashDummyFigure(res.driverSeatOffset, res.riderPosture);
    return res;
  }

  // ==================== 2. MOTOS & LIGHT MOTORIZED ====================
  if (
    sk === 'moto_sport' ||
    sk === 'chopper' ||
    sk === 'moto_dirt' ||
    sk === 'scooter_moto' ||
    sk === 'tuktuk' ||
    sk === 'quad' ||
    sk === 'utv' ||
    sk === 'snowmobile'
  ) {
    if (sk === 'quad' || sk === 'utv') {
      const wheelR = sk === 'utv' ? 0.36 : 0.3;
      const wheelY = -h / 2 + wheelR * 0.85;
      res.chassisMesh = addBox(w * 0.65, 0.34, l * 0.82, 0, -0.14, 0, paintMat);
      if (sk === 'utv') {
        addCockpitInterior(w * 0.2, -0.18, -0.05, true, 0.17);
        addHollowGreenhouse(w * 0.78, 0.74, l * 0.54, 0.4, -0.05, darkMetalMat);
        res.driverSeatOffset.set(w * 0.2, -0.16, -0.05);
        res.riderPosture = 'car';
      } else {
        res.cabinMesh = addBox(0.34, 0.18, 0.72, 0, 0.12, -0.1, seatMat);
        addBox(w * 0.64, 0.06, 0.07, 0, 0.38, 0.44, chromeMat);
        res.driverSeatOffset.set(0, 0.14, -0.12);
        res.riderPosture = 'moto';
      }
      addWheelMesh(w * 0.46, wheelY, l * 0.34, wheelR, 0.24, true);
      addWheelMesh(-w * 0.46, wheelY, l * 0.34, wheelR, 0.24, true);
      addWheelMesh(w * 0.46, wheelY, -l * 0.34, wheelR, 0.26, false);
      addWheelMesh(-w * 0.46, wheelY, -l * 0.34, wheelR, 0.26, false);
      addCrashDummyFigure(res.driverSeatOffset, res.riderPosture);
      return res;
    }

    if (sk === 'snowmobile') {
      res.chassisMesh = addBox(0.68, 0.38, l * 0.66, 0, -0.12, -0.22, paintMat);
      res.hoodMesh = addBox(0.72, 0.36, l * 0.34, 0, -0.02, l * 0.26, paintMat, 0.22, 0, 0);
      res.windshieldMesh = addBox(0.54, 0.36, 0.04, 0, 0.38, l * 0.22, glassMat, -0.5, 0, 0);
      addBox(0.16, 0.06, 0.95, -0.48, -h / 2 + 0.08, l * 0.32, darkMetalMat);
      addBox(0.16, 0.06, 0.95, 0.48, -h / 2 + 0.08, l * 0.32, darkMetalMat);
      addWheelMesh(0.42, -0.34, l * 0.3, 0.22, 0.14, true);
      addWheelMesh(-0.42, -0.34, l * 0.3, 0.22, 0.14, true);
      addWheelMesh(0.42, -0.34, -l * 0.32, 0.22, 0.18, false);
      addWheelMesh(-0.42, -0.34, -l * 0.32, 0.22, 0.18, false);
      res.driverSeatOffset.set(0, 0.1, -0.18);
      res.riderPosture = 'moto';
      addCrashDummyFigure(res.driverSeatOffset, 'moto');
      return res;
    }

    if (sk === 'tuktuk') {
      res.chassisMesh = addBox(w * 0.9, 0.44, l * 0.85, 0, -0.38, -0.08, paintMat);
      addCockpitInterior(0, -0.18, 0.26, false, 0.16);
      addHollowGreenhouse(w * 0.86, 0.92, l * 0.72, 0.35, -0.16, accentMat);
      addWheelMesh(0, -h / 2 + 0.24, l * 0.36, 0.24, 0.16, true, false);
      addWheelMesh(w * 0.44, -h / 2 + 0.24, -l * 0.32, 0.24, 0.16, false, false);
      addWheelMesh(-w * 0.44, -h / 2 + 0.24, -l * 0.32, 0.24, 0.16, false, false);
      wheelDefs.push(
        { x: 0.42, y: -h / 2 + 0.24, z: l * 0.32, radius: 0.24, thickness: 0.14, isFront: true },
        { x: -0.42, y: -h / 2 + 0.24, z: l * 0.32, radius: 0.24, thickness: 0.14, isFront: true },
        { x: 0.44, y: -h / 2 + 0.24, z: -l * 0.32, radius: 0.24, thickness: 0.16, isFront: false },
        { x: -0.44, y: -h / 2 + 0.24, z: -l * 0.32, radius: 0.24, thickness: 0.16, isFront: false }
      );
      res.driverSeatOffset.set(0, -0.16, 0.26);
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    const wheelR = sk === 'scooter_moto' ? 0.24 : 0.32;
    const thick = sk === 'chopper' ? 0.18 : 0.14;
    const rake = sk === 'chopper' ? -0.58 : -0.35;
    // Engine block, V-twin cooling fins & frame cradle
    res.chassisMesh = addBox(0.28, 0.34, l * 0.44, 0, -0.1, -0.02, darkMetalMat);
    addCyl(0.11, 0.11, 0.24, 0, -0.04, 0.08, chromeMat, 0.32);
    addCyl(0.11, 0.11, 0.24, 0, -0.04, -0.08, chromeMat, -0.32);
    // Chrome twin exhaust headers & mufflers
    addCyl(0.042, 0.056, 0.92, 0.17, -0.22, -0.36, chromeMat, Math.PI / 2 - 0.1);
    addCyl(0.042, 0.056, 0.92, -0.17, -0.22, -0.36, chromeMat, Math.PI / 2 - 0.1);
    // Sculpted teardrop LatheGeometry fuel tank + knee pads
    const tankGeo = trackGeo(new THREE.SphereGeometry(0.22, 14, 12)).scale(0.88, 0.72, 1.48);
    const tankMesh = new THREE.Mesh(tankGeo, paintMat);
    tankMesh.position.set(0, 0.2, 0.16);
    tankMesh.castShadow = castShadow;
    group.add(tankMesh);
    res.hoodMesh = tankMesh;
    res.cabinMesh = addBox(0.28, 0.11, 0.62, 0, 0.12, -0.28, seatMat);
    addBox(0.24, 0.14, 0.48, 0, 0.22, -0.64, paintMat, 0.26);
    // Rear swingarm & twin shock springs
    addBox(0.05, 0.06, l * 0.36, -0.12, -0.22, -l * 0.18, darkMetalMat);
    addBox(0.05, 0.06, l * 0.36, 0.12, -0.22, -l * 0.18, darkMetalMat);
    // Twin telescopic chrome front forks + handlebar grips + mirrors
    addCyl(0.032, 0.032, 0.82, -0.11, 0.08, l * 0.26, chromeMat, rake);
    addCyl(0.032, 0.032, 0.82, 0.11, 0.08, l * 0.26, chromeMat, rake);
    addCyl(0.025, 0.025, 0.74, 0, 0.4, l * 0.18, darkMetalMat, 0, 0, Math.PI / 2);
    addCyl(0.034, 0.034, 0.14, -0.34, 0.4, l * 0.18, tireMat, 0, 0, Math.PI / 2);
    addCyl(0.034, 0.034, 0.14, 0.34, 0.4, l * 0.18, tireMat, 0, 0, Math.PI / 2);
    // Front & rear wheel mudguards
    const frontFender = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(wheelR * 1.06, 0.06, 6, 12, Math.PI * 0.72)).rotateY(Math.PI / 2),
      paintMat
    );
    frontFender.position.set(0, -h / 2 + wheelR + 0.04, l * 0.36);
    frontFender.rotation.x = 0.6;
    group.add(frontFender);
    if (sk === 'moto_sport') {
      addBox(0.42, 0.32, 0.52, 0, 0.22, l * 0.28, paintMat);
      res.windshieldMesh = addBox(0.36, 0.28, 0.04, 0, 0.44, l * 0.34, glassMat, -0.6, 0, 0);
    }
    addBox(0.16, 0.14, 0.09, 0, 0.24, l * 0.42, headlightMat);
    addBox(0.14, 0.07, 0.06, 0, 0.26, -l * 0.42, taillightMat);
    addWheelMesh(0, -h / 2 + wheelR, l * 0.36, wheelR, thick, true);
    addWheelMesh(0, -h / 2 + wheelR, -l * 0.36, wheelR, thick, false);
    res.driverSeatOffset.set(0, 0.14, -0.26);
    res.riderPosture = 'moto';
    addCrashDummyFigure(res.driverSeatOffset, 'moto');
    return res;
  }

  // ==================== 3. HEAVY TRANSPORT & EMERGENCY ====================
  if (
    sk === 'bus' ||
    sk === 'articulated_bus' ||
    sk === 'double_bus' ||
    sk === 'trolleybus' ||
    sk === 'box_truck' ||
    sk === 'semi' ||
    sk === 'dump_truck' ||
    sk === 'mixer' ||
    sk === 'tanker' ||
    sk === 'car_carrier' ||
    sk === 'tow_truck' ||
    sk === 'garbage_truck' ||
    sk === 'ambulance' ||
    sk === 'fire_truck' ||
    sk === 'armored' ||
    sk === 'tank'
  ) {
    const wheelR = sk === 'tank' ? 0.38 : 0.48;
    const wheelY = -h / 2 + wheelR * 0.9;
    const wx = w * 0.45;

    if (sk === 'tank') {
      res.chassisMesh = addBox(w * 0.88, 0.85, l * 0.9, 0, -0.4, 0, paintMat);
      addBox(w * 0.98, 0.68, l * 0.92, 0, -0.66, 0, darkMetalMat);
      const turret = new THREE.Group();
      turret.position.set(0, 0.44, 0.1);
      const turretBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.72, 2.85)), paintMat);
      turretBox.castShadow = castShadow;
      const cupola = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.5, 0.24, 14)), accentMat);
      cupola.position.set(0.45, 0.45, -0.3);
      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.13, 0.16, 4.6, 14)).rotateX(Math.PI / 2),
        darkMetalMat
      );
      barrel.position.set(0, 0.05, 3.2);
      const muzzle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.28, 0.45)), darkMetalMat);
      muzzle.position.set(0, 0.05, 5.4);
      turret.add(turretBox, cupola, barrel, muzzle);
      group.add(turret);
      res.cabinMesh = turretBox;
      for (const wz of [l * 0.34, 0, -l * 0.34]) {
        addWheelMesh(wx, wheelY, wz, wheelR, 0.38, wz > 0);
        addWheelMesh(-wx, wheelY, wz, wheelR, 0.38, wz > 0);
      }
      res.driverSeatOffset.set(0.45, 0.45, -0.2);
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    if (sk === 'bus' || sk === 'articulated_bus' || sk === 'double_bus' || sk === 'trolleybus') {
      res.chassisMesh = addBox(w * 0.96, h * 0.38, l * 0.96, 0, -h * 0.22, 0, paintMat);
      const seatY = -h * 0.06;
      const cabZ = l * 0.38;
      addCockpitInterior(w * 0.28, seatY, cabZ, false, 0.24);
      addHollowGreenhouse(w * 0.94, h * 0.48, l * 0.92, h * 0.2, 0, paintMat);

      // Multi-row interior passenger seats along left & right aisles + vertical chrome grab poles + seated NPC dummies!
      const rowCount = Math.max(4, Math.floor((l * 0.68) / 1.15));
      const seatStartZ = cabZ - 1.35;
      const aisleX = w * 0.3;
      const rowStep = (l * 0.68) / rowCount;
      for (let r = 0; r < rowCount; r++) {
        const rz = seatStartZ - r * rowStep;
        for (const sx of [-aisleX, aisleX]) {
          addBox(0.56, 0.1, 0.46, sx, seatY - 0.02, rz, accentMat);
          addBox(0.54, 0.56, 0.1, sx, seatY + 0.26, rz - 0.2, seatMat, -0.14);
          if (includeNpcPassengers && (r + (sx > 0 ? 1 : 0)) % 2 === 0) {
            const seatVec = new THREE.Vector3(sx, seatY, rz);
            passengerSeats.push({ offset: seatVec, posture: 'car' });
            addCrashDummyFigure(seatVec, 'car', 0.94, true);
          }
        }
        if (r % 2 === 0) {
          addCyl(0.025, 0.025, h * 0.46, -0.24, h * 0.15, rz, chromeMat);
          addCyl(0.025, 0.025, h * 0.46, 0.24, h * 0.15, rz, chromeMat);
        }
      }

      // LED front destination header bar
      addBox(w * 0.62, 0.22, 0.08, 0, h * 0.42, l * 0.46, litCabinWinMat);

      if (sk === 'double_bus') {
        addBox(w * 0.96, 0.16, l * 0.94, 0, 0.04, 0, accentMat);
        addBox(w * 0.94, h * 0.22, l * 0.88, 0, h * 0.28, 0, glassMat);
        for (let r = 0; r < Math.min(5, rowCount); r++) {
          const rz = seatStartZ - r * rowStep;
          for (const sx of [-aisleX, aisleX]) {
            addBox(0.52, 0.45, 0.4, sx, h * 0.22, rz, seatMat);
            if (includeNpcPassengers && r % 2 === 1) {
              addCrashDummyFigure(new THREE.Vector3(sx, h * 0.16, rz), 'car', 0.9, true);
            }
          }
        }
      }
      if (sk === 'articulated_bus') {
        addBox(w * 0.9, h * 0.76, 1.15, 0, 0.02, 0, darkMetalMat);
      }
      if (sk === 'trolleybus') {
        addBox(0.06, 0.9, 2.8, -0.35, h * 0.56, -1.2, chromeMat, -0.32);
        addBox(0.06, 0.9, 2.8, 0.35, h * 0.56, -1.2, chromeMat, -0.32);
      }
      addCarLights(l * 0.48, -l * 0.48, -h * 0.26, w * 0.36);
      const axleZs = l > 12 ? [l * 0.34, -l * 0.06, -l * 0.36] : [l * 0.32, -l * 0.32];
      for (const wz of axleZs) {
        addWheelMesh(wx, wheelY, wz, wheelR, 0.32, wz > 0);
        addWheelMesh(-wx, wheelY, wz, wheelR, 0.32, wz > 0);
      }
      res.driverSeatOffset.set(w * 0.28, seatY, cabZ);
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    // Trucks, Semis, Fire Trucks, Ambulances, Mixers, Tankers — Sculpted Heavy Cab + Fuel Tanks + Mirrors + Authentic Details
    const cabZ = l * 0.34;
    const seatY = -0.22;
    res.chassisMesh = addBox(w * 0.88, 0.42, l * 0.94, 0, -h * 0.3, 0, darkMetalMat);
    res.hoodMesh = addBox(w * 0.92, h * 0.34, l * 0.24, 0, -h * 0.16, cabZ, paintMat);
    addCockpitInterior(w * 0.26, seatY, cabZ - 0.1, true, 0.22);
    addHollowGreenhouse(w * 0.88, h * 0.36, l * 0.22, h * 0.18, cabZ - 0.04, paintMat);
    // Aero roof deflector, vertical chrome grille slats, step plates, dual fuel tanks & tall side mirrors
    addBox(w * 0.84, 0.22, 0.48, 0, h * 0.4, cabZ - 0.15, accentMat, -0.35);
    addBox(w * 0.56, h * 0.24, 0.06, 0, -h * 0.16, cabZ + l * 0.125, darkMetalMat);
    for (const gx of [-w * 0.2, -w * 0.1, 0, w * 0.1, w * 0.2]) {
      addBox(0.04, h * 0.22, 0.07, gx, -h * 0.16, cabZ + l * 0.128, chromeMat);
    }
    res.bumperMesh = addBox(w * 0.96, 0.26, 0.24, 0, -h * 0.38, l * 0.48, chromeMat);
    addCyl(0.07, 0.07, h * 0.72, -w * 0.44, 0.12, cabZ - l * 0.12, chromeMat);
    addCyl(0.07, 0.07, h * 0.72, w * 0.44, 0.12, cabZ - l * 0.12, chromeMat);
    // Cylindrical aluminum fuel tanks + big truck mirrors
    for (const sx of [-w * 0.46, w * 0.46]) {
      addCyl(0.24, 0.24, 1.35, sx, -h * 0.32, cabZ - 1.15, chromeMat, Math.PI / 2, 0, 0, 12);
      addBox(0.14, 0.38, 0.1, sx * 1.16, h * 0.18, cabZ + 0.25, darkMetalMat);
      addBox(0.22, 0.04, 0.04, sx * 1.06, h * 0.28, cabZ + 0.25, chromeMat);
    }

    if (sk === 'mixer') {
      const drum = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.98, 1.12, l * 0.58, 18)).rotateX(Math.PI / 2 - 0.18),
        accentMat
      );
      drum.position.set(0, 0.45, -l * 0.14);
      drum.castShadow = castShadow;
      group.add(drum);
      res.cabinMesh = drum;
    } else if (sk === 'tanker') {
      const tank = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(1.08, 1.08, l * 0.66, 20)).rotateX(Math.PI / 2),
        chromeMat
      );
      tank.position.set(0, 0.38, -l * 0.14);
      tank.castShadow = castShadow;
      group.add(tank);
      res.cabinMesh = tank;
    } else if (sk === 'tow_truck') {
      addBox(0.32, 0.28, 3.8, 0, 0.55, -l * 0.22, accentMat, 0.38);
      res.cabinMesh = addBox(w * 0.88, 0.45, l * 0.45, 0, -0.05, -l * 0.2, darkMetalMat);
      addBox(0.85, 0.16, 0.26, 0, h * 0.4, cabZ, beaconRedMat);
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.35, -l * 0.22),
        size: new THREE.Vector3(w * 0.76, 0.7, l * 0.4),
        isFlatbed: true,
      };
    } else if (sk === 'car_carrier') {
      res.cabinMesh = addBox(w * 0.92, 0.22, l * 0.72, 0, 0.95, -l * 0.14, accentMat);
      addBox(w * 0.92, 0.22, l * 0.72, 0, -0.05, -l * 0.14, darkMetalMat);
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.38, -l * 0.14),
        size: new THREE.Vector3(w * 0.8, 0.65, l * 0.64),
        isFlatbed: true,
      };
    } else if (sk === 'fire_truck') {
      res.cabinMesh = addBox(w * 0.94, h * 0.68, l * 0.66, 0, 0.18, -l * 0.14, paintMat);
      // Extendable aluminum turntable ladder + side hose pump compartments
      for (const sx of [-w * 0.42, w * 0.42]) {
        addBox(0.06, 0.18, l * 0.66, sx, h * 0.56, -l * 0.14, chromeMat);
        addBox(0.05, h * 0.42, l * 0.48, sx * 1.12, 0.08, -l * 0.14, chromeMat);
      }
      for (let r = 0; r < 9; r++) {
        addBox(w * 0.82, 0.06, 0.08, 0, h * 0.56, -l * 0.42 + r * (l * 0.07), chromeMat);
      }
      addBox(0.55, 0.16, 0.26, -0.35, h * 0.42, cabZ, beaconRedMat);
      addBox(0.55, 0.16, 0.26, 0.35, h * 0.42, cabZ, beaconBlueMat);
    } else if (sk === 'ambulance') {
      res.cabinMesh = addBox(w * 0.96, h * 0.72, l * 0.64, 0, 0.15, -l * 0.15, whiteMat);
      addBox(w * 0.98, 0.22, l * 0.64, 0, 0.08, -l * 0.15, beaconRedMat);
      // Red Cross emblem on both sides + emergency lightbars
      for (const sx of [-w * 0.49, w * 0.49]) {
        addBox(0.04, 0.55, 0.16, sx, 0.34, -l * 0.15, beaconRedMat);
        addBox(0.04, 0.16, 0.55, sx, 0.34, -l * 0.15, beaconRedMat);
      }
      addBox(0.5, 0.14, 0.24, -0.3, h * 0.52, l * 0.1, beaconRedMat);
      addBox(0.5, 0.14, 0.24, 0.3, h * 0.52, l * 0.1, beaconBlueMat);
    } else if (sk === 'armored') {
      addBox(w * 0.94, h * 0.5, l * 0.68, 0, 0.05, -l * 0.15, paintMat);
      addBox(1.1, 0.36, 1.1, 0, h * 0.45, -0.2, accentMat);
    } else if (sk === 'dump_truck') {
      // Open-top sloped tipper bed exposing payload!
      addBox(w * 0.9, 0.12, l * 0.62, 0, -0.04, -l * 0.16, darkMetalMat);
      addBox(0.12, h * 0.5, l * 0.62, -w * 0.44, 0.24, -l * 0.16, paintMat);
      addBox(0.12, h * 0.5, l * 0.62, w * 0.44, 0.24, -l * 0.16, paintMat);
      addBox(w * 0.9, h * 0.5, 0.12, 0, 0.24, -l * 0.46, paintMat);
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.32, -l * 0.16),
        size: new THREE.Vector3(w * 0.72, h * 0.44, l * 0.54),
        isFlatbed: true,
      };
    } else {
      // box_truck / semi / garbage_truck: open stake/cutaway or open rear doors when carrying visible cargo!
      if (options.openCargoBed) {
        addBox(w * 0.94, 0.12, l * 0.64, 0, -0.06, -l * 0.16, darkMetalMat);
        // Side stake slats so cargo is clearly visible from the side and flies out on impact
        for (const sx of [-w * 0.45, w * 0.45]) {
          addBox(0.08, h * 0.38, l * 0.64, sx, 0.16, -l * 0.16, accentMat);
        }
        addBox(w * 0.94, h * 0.62, 0.12, 0, 0.25, l * 0.16, whiteMat);
      } else {
        addBox(w * 0.95, h * 0.72, l * 0.64, 0, 0.2, -l * 0.16, whiteMat);
        addBox(w * 0.96, 0.22, l * 0.64, 0, 0.22, -l * 0.16, accentMat);
      }
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.28, -l * 0.16),
        size: new THREE.Vector3(w * 0.76, h * 0.52, l * 0.56),
        isFlatbed: !!options.openCargoBed,
      };
    }

    addCarLights(l * 0.48, -l * 0.48, -h * 0.2, w * 0.35);
    const truckAxles = l > 8 ? [l * 0.34, -l * 0.08, -l * 0.34] : [l * 0.32, -l * 0.3];
    for (const wz of truckAxles) {
      addWheelMesh(wx, wheelY, wz, wheelR, 0.34, wz > 0);
      addWheelMesh(-wx, wheelY, wz, wheelR, 0.34, wz > 0);
    }
    res.driverSeatOffset.set(w * 0.26, seatY, cabZ - 0.1);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
    return res;
  }

  // ==================== 4. MACHINERY & AGRO ====================
  if (
    sk === 'mining_dumper' ||
    sk === 'loader' ||
    sk === 'excavator' ||
    sk === 'grader' ||
    sk === 'roller' ||
    sk === 'bulldozer' ||
    sk === 'forklift' ||
    sk === 'crane' ||
    sk === 'tractor' ||
    sk === 'harvester' ||
    sk === 'sprayer'
  ) {
    const wheelR = sk === 'mining_dumper' ? 0.95 : sk === 'forklift' ? 0.28 : 0.62;
    const wheelY = -h / 2 + wheelR * 0.9;
    const wx = w * 0.42;

    res.chassisMesh = addBox(w * 0.78, h * 0.32, l * 0.74, 0, -h * 0.14, 0, paintMat);
    const seatY = h * 0.02;
    addCockpitInterior(0, seatY, 0, false, 0.2);
    addHollowGreenhouse(w * 0.5, h * 0.44, l * 0.3, h * 0.24, 0, darkMetalMat);
    addBox(0.24, 0.16, 0.24, 0, h * 0.5, 0, beaconRedMat);

    if (sk === 'mining_dumper') {
      addBox(w * 0.92, 0.16, l * 0.66, 0, 0.18, -0.35, accentMat);
      addBox(0.14, h * 0.34, l * 0.64, -w * 0.44, 0.42, -0.35, paintMat);
      addBox(0.14, h * 0.34, l * 0.64, w * 0.44, 0.42, -0.35, paintMat);
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.48, -0.35),
        size: new THREE.Vector3(w * 0.72, h * 0.34, l * 0.56),
        isFlatbed: true,
      };
    } else if (sk === 'excavator' || sk === 'crane') {
      addBox(0.45, 0.45, l * 0.68, 0.35, h * 0.38, l * 0.28, paintMat, -0.45);
      addCyl(0.08, 0.08, 1.5, 0.35, h * 0.32, l * 0.22, chromeMat, -0.45);
      addBox(0.36, 0.36, l * 0.36, 0.35, h * 0.18, l * 0.58, darkMetalMat, 0.65);
    } else if (sk === 'bulldozer' || sk === 'loader') {
      addBox(w * 1.08, 0.95, 0.42, 0, -h * 0.22, l * 0.48, darkMetalMat);
      addCyl(0.09, 0.09, 1.2, -w * 0.35, -h * 0.18, l * 0.32, chromeMat, Math.PI / 2);
      addCyl(0.09, 0.09, 1.2, w * 0.35, -h * 0.18, l * 0.32, chromeMat, Math.PI / 2);
    } else if (sk === 'roller') {
      addCyl(0.68, 0.68, w * 0.92, 0, -h * 0.28, l * 0.34, darkMetalMat, 0, 0, Math.PI / 2, 18);
    } else if (sk === 'forklift') {
      addBox(0.14, 1.9, 0.14, -0.35, 0.1, l * 0.42, darkMetalMat);
      addBox(0.14, 1.9, 0.14, 0.35, 0.1, l * 0.42, darkMetalMat);
      addBox(0.12, 0.08, 1.1, -0.35, -h * 0.4, l * 0.65, chromeMat);
      addBox(0.12, 0.08, 1.1, 0.35, -h * 0.4, l * 0.65, chromeMat);
    } else if (sk === 'harvester') {
      addBox(w * 1.12, 0.72, 1.15, 0, -h * 0.24, l * 0.52, accentMat);
    } else if (sk === 'sprayer') {
      addBox(w * 2.2, 0.12, 0.14, 0, 0.2, -l * 0.38, chromeMat);
    }

    addWheelMesh(wx, wheelY, l * 0.32, wheelR * (sk === 'tractor' ? 0.76 : 1), 0.36, true);
    addWheelMesh(-wx, wheelY, l * 0.32, wheelR * (sk === 'tractor' ? 0.76 : 1), 0.36, true);
    addWheelMesh(wx, wheelY, -l * 0.32, wheelR, 0.42, false);
    addWheelMesh(-wx, wheelY, -l * 0.32, wheelR, 0.42, false);
    res.driverSeatOffset.set(0, seatY, 0);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
    return res;
  }

  // ==================== 5. BICYCLES & MICROMOBILITY ====================
  if (
    sk === 'bicycle' ||
    sk === 'cargo_bike' ||
    sk === 'tandem_bike' ||
    sk === 'tricycle' ||
    sk === 'skateboard' ||
    sk === 'kick_scooter' ||
    sk === 'skates' ||
    sk === 'unicycle' ||
    sk === 'onewheel' ||
    sk === 'hoverboard' ||
    sk === 'segway'
  ) {
    if (sk === 'skateboard') {
      // Sculpted concave 3D skateboard deck + upturned kicktail & kicknose + grip tape + metal trucks & urethane wheels!
      const deckW = Math.max(0.24, w * 0.78);
      const deckL = Math.max(0.86, l * 0.74);
      const deckShape = new THREE.Shape();
      deckShape.moveTo(0, deckL * 0.5);
      deckShape.quadraticCurveTo(deckW * 0.52, deckL * 0.45, deckW * 0.5, deckL * 0.24);
      deckShape.lineTo(deckW * 0.47, -deckL * 0.24);
      deckShape.quadraticCurveTo(deckW * 0.52, -deckL * 0.45, 0, -deckL * 0.5);
      deckShape.quadraticCurveTo(-deckW * 0.52, -deckL * 0.45, -deckW * 0.47, -deckL * 0.24);
      deckShape.lineTo(-deckW * 0.5, deckL * 0.24);
      deckShape.quadraticCurveTo(-deckW * 0.52, deckL * 0.45, 0, deckL * 0.5);

      const deckGeo = trackGeo(
        new THREE.ExtrudeGeometry(deckShape, {
          depth: 0.022,
          bevelEnabled: true,
          bevelThickness: 0.005,
          bevelSize: 0.006,
          bevelSegments: 2,
        })
      );
      deckGeo.rotateX(-Math.PI / 2);
      const deckMesh = new THREE.Mesh(deckGeo, woodMat);
      deckMesh.position.set(0, 0.0, 0);
      deckMesh.castShadow = castShadow;
      group.add(deckMesh);
      res.chassisMesh = deckMesh;

      // Painted underside deck graphic + black grip tape with colored racing stripe
      const graphic = new THREE.Mesh(
        trackGeo(new THREE.ExtrudeGeometry(deckShape, { depth: 0.006, bevelEnabled: false })).rotateX(-Math.PI / 2),
        paintMat
      );
      graphic.position.y = -0.005;
      const grip = new THREE.Mesh(
        trackGeo(new THREE.ExtrudeGeometry(deckShape, { depth: 0.006, bevelEnabled: false })).rotateX(-Math.PI / 2),
        darkMetalMat
      );
      grip.scale.set(0.92, 1, 0.94);
      grip.position.y = 0.026;
      const gripStripe = addBox(deckW * 0.24, 0.007, deckL * 0.72, 0, 0.027, 0, accentMat);
      group.add(graphic, grip, gripStripe);

      // Angled kicknose & kicktail risers
      for (const signZ of [1, -1]) {
        const kick = addBox(deckW * 0.84, 0.02, 0.16, 0, 0.036, signZ * (deckL * 0.52), woodMat, -signZ * 0.34);
        const kickGrip = addBox(deckW * 0.78, 0.006, 0.15, 0, 0.048, signZ * (deckL * 0.52), darkMetalMat, -signZ * 0.34);
        void kick;
        void kickGrip;
      }

      // Authentic aluminum skate trucks (baseplate + kingpin + urethane bushing + axle hanger)
      const truckZ = deckL * 0.34;
      for (const tz of [truckZ, -truckZ]) {
        addBox(0.11, 0.014, 0.13, 0, -0.014, tz, chromeMat); // baseplate
        addCyl(0.018, 0.022, 0.065, 0, -0.045, tz, accentMat); // urethane bushing
        addCyl(0.014, 0.014, w * 0.76, 0, -0.068, tz, chromeMat, 0, 0, Math.PI / 2); // steel axle hanger
      }

      const urethaneMat = trackMat(
        new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.34, metalness: 0.1 })
      );
      addWheelMesh(w * 0.36, -0.068, truckZ, 0.052, 0.046, true, true, urethaneMat);
      addWheelMesh(-w * 0.36, -0.068, truckZ, 0.052, 0.046, true, true, urethaneMat);
      addWheelMesh(w * 0.36, -0.068, -truckZ, 0.052, 0.046, false, true, urethaneMat);
      addWheelMesh(-w * 0.36, -0.068, -truckZ, 0.052, 0.046, false, true, urethaneMat);

      res.driverSeatOffset.set(0, 0.04, 0);
      res.riderPosture = 'standing';
      addCrashDummyFigure(res.driverSeatOffset, 'standing');
      return res;
    }

    if (sk === 'hoverboard' || sk === 'segway' || sk === 'onewheel' || sk === 'unicycle') {
      const wheelR = sk === 'unicycle' ? 0.28 : 0.16;
      res.chassisMesh = addBox(w * 0.84, 0.12, l * 0.78, 0, -0.04, 0, paintMat);
      if (sk === 'segway') {
        addCyl(0.035, 0.04, 1.05, 0, 0.52, 0.06, chromeMat);
        addCyl(0.025, 0.025, 0.56, 0, 1.05, 0.06, darkMetalMat, 0, 0, Math.PI / 2);
      }
      addWheelMesh(w * 0.42, -h / 2 + wheelR, 0.12, wheelR, 0.12, true, false);
      addWheelMesh(-w * 0.42, -h / 2 + wheelR, 0.12, wheelR, 0.12, true, false);
      wheelDefs.push(
        { x: 0.24, y: -h / 2 + wheelR, z: 0.25, radius: wheelR, thickness: 0.1, isFront: true },
        { x: -0.24, y: -h / 2 + wheelR, z: 0.25, radius: wheelR, thickness: 0.1, isFront: true },
        { x: 0.24, y: -h / 2 + wheelR, z: -0.25, radius: wheelR, thickness: 0.1, isFront: false },
        { x: -0.24, y: -h / 2 + wheelR, z: -0.25, radius: wheelR, thickness: 0.1, isFront: false }
      );
      res.driverSeatOffset.set(0, 0.04, 0);
      res.riderPosture = 'standing';
      addCrashDummyFigure(res.driverSeatOffset, 'standing');
      return res;
    }

    if (sk === 'skates') {
      res.chassisMesh = addBox(0.14, 0.18, 0.36, -0.14, 0.04, 0, paintMat);
      addBox(0.14, 0.18, 0.36, 0.14, 0.04, 0, paintMat);
      addWheelMesh(0.14, -0.1, 0.16, 0.06, 0.05, true);
      addWheelMesh(-0.14, -0.1, 0.16, 0.06, 0.05, true);
      addWheelMesh(0.14, -0.1, -0.16, 0.06, 0.05, false);
      addWheelMesh(-0.14, -0.1, -0.16, 0.06, 0.05, false);
      res.driverSeatOffset.set(0, 0.06, 0);
      res.riderPosture = 'standing';
      addCrashDummyFigure(res.driverSeatOffset, 'standing');
      return res;
    }

    if (sk === 'kick_scooter') {
      res.chassisMesh = addBox(0.18, 0.06, l * 0.82, 0, -h / 2 + 0.14, 0, paintMat);
      addCyl(0.028, 0.03, h * 0.85, 0, 0.05, l * 0.34, chromeMat, -0.15);
      addCyl(0.024, 0.024, 0.48, 0, h * 0.46, l * 0.3, darkMetalMat, 0, 0, Math.PI / 2);
      addWheelMesh(0, -h / 2 + 0.1, l * 0.38, 0.1, 0.06, true);
      addWheelMesh(0, -h / 2 + 0.1, -l * 0.38, 0.1, 0.06, false);
      res.driverSeatOffset.set(0, -h / 2 + 0.18, -0.05);
      res.riderPosture = 'standing';
      addCrashDummyFigure(res.driverSeatOffset, 'standing');
      return res;
    }

    const wheelR = 0.34;
    const axleY = -h / 2 + wheelR;
    const fz = l * 0.38;
    const rz = -l * 0.38;
    // Diamond bicycle frame: top tube, down tube, seat tube, head tube, twin fork blades, rear triangle & crankset!
    res.chassisMesh = addCyl(0.022, 0.022, l * 0.46, 0, 0.18, 0.04, paintMat, Math.PI / 2); // top tube
    addCyl(0.024, 0.024, 0.56, 0, -0.02, 0.12, paintMat, -0.78); // down tube
    addCyl(0.022, 0.022, 0.52, 0, 0.02, -0.14, paintMat, 0.26); // seat tube
    addCyl(0.025, 0.025, 0.24, 0, 0.22, l * 0.26, paintMat, -0.32); // head tube
    // Twin front fork blades
    addCyl(0.016, 0.014, 0.48, -0.06, axleY + 0.22, fz - 0.06, paintMat, -0.32);
    addCyl(0.016, 0.014, 0.48, 0.06, axleY + 0.22, fz - 0.06, paintMat, -0.32);
    // Rear chainstays & seatstays
    addCyl(0.014, 0.014, 0.4, -0.055, axleY + 0.04, rz + 0.18, paintMat, Math.PI / 2 - 0.12);
    addCyl(0.014, 0.014, 0.4, 0.055, axleY + 0.04, rz + 0.18, paintMat, Math.PI / 2 - 0.12);
    addCyl(0.013, 0.013, 0.46, -0.055, 0.04, rz + 0.14, paintMat, 0.72);
    addCyl(0.013, 0.013, 0.46, 0.055, 0.04, rz + 0.14, paintMat, 0.72);
    // Crankset chainring + pedals + handlebar stem & rubber grips
    addCyl(0.11, 0.11, 0.025, 0.04, -0.22, -0.06, chromeMat, 0, 0, Math.PI / 2, 14);
    addBox(0.24, 0.025, 0.07, 0, -0.22, -0.06, darkMetalMat);
    addCyl(0.02, 0.02, 0.16, 0, 0.34, l * 0.23, chromeMat, -0.2);
    addCyl(0.018, 0.018, w * 0.94, 0, 0.4, l * 0.21, chromeMat, 0, 0, Math.PI / 2);
    addCyl(0.026, 0.026, 0.14, -w * 0.42, 0.4, l * 0.21, tireMat, 0, 0, Math.PI / 2);
    addCyl(0.026, 0.026, 0.14, w * 0.42, 0.4, l * 0.21, tireMat, 0, 0, Math.PI / 2);
    addBox(0.15, 0.055, 0.26, 0, 0.3, -0.2, seatMat);
    if (sk === 'cargo_bike') {
      addBox(0.66, 0.38, 0.85, 0, 0.18, 0.42, woodMat);
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.46, 0.42),
        size: new THREE.Vector3(0.58, 0.35, 0.72),
        isFlatbed: true,
      };
    }
    if (sk === 'tricycle') {
      addWheelMesh(0, axleY, l * 0.36, wheelR, 0.1, true, false);
      addWheelMesh(w * 0.42, axleY, -l * 0.34, wheelR, 0.1, false, false);
      addWheelMesh(-w * 0.42, axleY, -l * 0.34, wheelR, 0.1, false, false);
      wheelDefs.push(
        { x: 0.25, y: axleY, z: l * 0.36, radius: wheelR, thickness: 0.1, isFront: true },
        { x: -0.25, y: axleY, z: l * 0.36, radius: wheelR, thickness: 0.1, isFront: true },
        { x: w * 0.42, y: axleY, z: -l * 0.34, radius: wheelR, thickness: 0.1, isFront: false },
        { x: -w * 0.42, y: axleY, z: -l * 0.34, radius: wheelR, thickness: 0.1, isFront: false }
      );
    } else {
      addWheelMesh(0, axleY, fz, wheelR, 0.08, true);
      addWheelMesh(0, axleY, rz, wheelR, 0.08, false);
    }
    res.driverSeatOffset.set(0, 0.28, -0.2);
    res.riderPosture = 'moto';
    addCrashDummyFigure(res.driverSeatOffset, 'moto');
    return res;
  }

  // ==================== 6. RAIL VEHICLES ====================
  if (
    sk === 'train' ||
    sk === 'freight_train' ||
    sk === 'bullet_train' ||
    sk === 'tram' ||
    sk === 'monorail' ||
    sk === 'locomotive' ||
    sk === 'funicular'
  ) {
    res.chassisMesh = addBox(w * 0.96, h * 0.42, l * 0.92, 0, -h * 0.22, 0, paintMat);
    const cabZ = l * 0.38;
    const seatY = -h * 0.04;
    addCockpitInterior(0, seatY, cabZ - 0.3, false, 0.2);
    addHollowGreenhouse(w * 0.94, h * 0.42, l * 0.88, h * 0.2, 0, paintMat);
    addBox(w * 0.98, 0.22, l * 0.94, 0, -0.22, 0, accentMat);

    // Passenger railcar rows & seated dummy passengers
    if (sk !== 'freight_train' && sk !== 'locomotive') {
      const rows = Math.max(4, Math.floor((l * 0.65) / 1.35));
      for (let r = 0; r < rows; r++) {
        const rz = cabZ - 1.5 - r * ((l * 0.65) / rows);
        for (const sx of [-w * 0.28, w * 0.28]) {
          addBox(0.58, 0.12, 0.5, sx, seatY, rz, accentMat);
          addBox(0.56, 0.58, 0.11, sx, seatY + 0.28, rz - 0.2, seatMat, -0.14);
          if (includeNpcPassengers && (r + (sx > 0 ? 0 : 1)) % 2 === 0) {
            addCrashDummyFigure(new THREE.Vector3(sx, seatY, rz), 'car', 0.95, true);
          }
        }
      }
    } else if (sk === 'freight_train') {
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.25, -l * 0.12),
        size: new THREE.Vector3(w * 0.78, 0.9, l * 0.58),
        isFlatbed: true,
      };
    }

    if (sk === 'bullet_train') {
      const nose = addCyl(0.2, w * 0.46, 3.2, 0, -0.28, l * 0.56, paintMat, Math.PI / 2, 0, 0, 16);
      res.hoodMesh = nose;
    } else if (sk === 'locomotive') {
      addCyl(0.32, 0.38, 0.95, 0, h * 0.52, l * 0.32, darkMetalMat);
    }
    addCarLights(l * 0.47, -l * 0.47, -h * 0.2, w * 0.35);
    const wheelR = 0.44;
    const wheelY = -h / 2 + wheelR;
    for (const wz of [l * 0.36, 0, -l * 0.36]) {
      addWheelMesh(w * 0.4, wheelY, wz, wheelR, 0.22, wz > 0);
      addWheelMesh(-w * 0.4, wheelY, wz, wheelR, 0.22, wz > 0);
    }
    res.driverSeatOffset.set(0, seatY, cabZ - 0.3);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
    return res;
  }

  // ==================== 7. AIRCRAFT & SPACECRAFT ====================
  if (
    sk === 'airliner' ||
    sk === 'jumbo_airliner' ||
    sk === 'super_airliner' ||
    sk === 'giant_cargo' ||
    sk === 'supersonic' ||
    sk === 'jet_exec' ||
    sk === 'prop_plane' ||
    sk === 'cargo_plane' ||
    sk === 'fighter' ||
    sk === 'bomber' ||
    sk === 'seaplane' ||
    sk === 'glider' ||
    sk === 'heli' ||
    sk === 'attack_heli' ||
    sk === 'drone' ||
    sk === 'balloon' ||
    sk === 'zeppelin' ||
    sk === 'paraglider' ||
    sk === 'hang_glider' ||
    sk === 'rocket' ||
    sk === 'shuttle' ||
    sk === 'capsule'
  ) {
    if (sk === 'heli' || sk === 'attack_heli') {
      // Sculpted teardrop LatheGeometry helicopter fuselage + bubble canopy + turbine nacelles + skids
      const heliPts = [
        new THREE.Vector2(0.02, l * 0.42),
        new THREE.Vector2(w * 0.24, l * 0.36),
        new THREE.Vector2(w * 0.42, l * 0.22),
        new THREE.Vector2(w * 0.44, 0.0),
        new THREE.Vector2(w * 0.36, -l * 0.16),
        new THREE.Vector2(0.18, -l * 0.28),
        new THREE.Vector2(0.11, -l * 0.58),
      ];
      const heliHullGeo = trackGeo(new THREE.LatheGeometry(heliPts, 18));
      heliHullGeo.rotateX(Math.PI / 2);
      heliHullGeo.scale(1, 0.88, 1);
      const heliHull = new THREE.Mesh(heliHullGeo, paintMat);
      heliHull.position.set(0, -0.05, 0);
      heliHull.castShadow = castShadow;
      group.add(heliHull);
      res.chassisMesh = heliHull;

      addCockpitInterior(0, -0.16, 0.72, true, 0.15);
      addHollowGreenhouse(w * 0.68, 0.72, l * 0.28, 0.2, 0.62, paintMat);
      // Overhead twin turbine engine nacelles + exhaust ports
      for (const sx of [-0.32, 0.32]) {
        addCyl(0.22, 0.2, 1.35, sx, 0.56, -0.2, darkMetalMat, Math.PI / 2, 0, 0, 12);
      }
      // Vertical tail fin + tail rotor spinner
      addBox(0.1, 1.0, 0.68, 0, 0.48, -l * 0.56, accentMat, -0.25);
      addBox(0.95, 0.06, 0.32, 0, 0.08, -l * 0.48, accentMat);
      const tailRotor = new THREE.Group();
      tailRotor.position.set(0.14, 0.58, -l * 0.57);
      tailRotor.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.9, 0.1)), chromeMat));
      group.add(tailRotor);
      // Curved landing skids & struts
      for (const sx of [-w * 0.38, w * 0.38]) {
        addCyl(0.05, 0.05, l * 0.46, sx, -h * 0.42, 0.12, darkMetalMat, Math.PI / 2);
        addCyl(0.035, 0.035, 0.52, sx * 0.85, -h * 0.26, 0.55, darkMetalMat, 0, 0, sx > 0 ? 0.3 : -0.3);
        addCyl(0.035, 0.035, 0.52, sx * 0.85, -h * 0.26, -0.35, darkMetalMat, 0, 0, sx > 0 ? 0.3 : -0.3);
      }
      if (sk === 'attack_heli') {
        addBox(w * 1.35, 0.09, 0.52, 0, -0.02, 0.1, accentMat);
        for (const sx of [-w * 0.58, w * 0.58]) {
          addCyl(0.18, 0.18, 0.95, sx, -0.18, 0.12, darkMetalMat, Math.PI / 2);
        }
      }
      const rotorHub = new THREE.Group();
      rotorHub.position.set(0, h * 0.48, 0);
      rotorHub.add(
        new THREE.Mesh(trackGeo(new THREE.BoxGeometry(l * 0.96, 0.05, 0.24)), darkMetalMat),
        new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.05, l * 0.96)), darkMetalMat),
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.22, 12)), chromeMat)
      );
      group.add(rotorHub);
      rotorMeshes.push(rotorHub);
      res.driverSeatOffset.set(0, -0.16, 0.72);
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    if (sk === 'drone') {
      res.chassisMesh = addBox(0.65, 0.24, 0.85, 0, 0, 0, paintMat);
      for (const [rx, rz] of [
        [-0.85, 0.85],
        [0.85, 0.85],
        [-0.85, -0.85],
        [0.85, -0.85],
      ]) {
        addBox(0.1, 0.08, 1.15, rx * 0.5, 0.04, rz * 0.5, darkMetalMat, 0, Math.atan2(rx, rz));
        const rh = new THREE.Group();
        rh.position.set(rx, 0.14, rz);
        rh.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 0.03, 0.1)), accentMat));
        group.add(rh);
        rotorMeshes.push(rh);
      }
      res.driverSeatOffset.set(0, 0.15, 0);
      return res;
    }

    if (sk === 'balloon') {
      const env = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(w * 0.48, 18, 16)), paintMat);
      env.position.set(0, 1.45, 0);
      env.scale.set(1, 1.25, 1);
      env.castShadow = castShadow;
      group.add(env);
      res.cabinMesh = env;
      res.chassisMesh = addBox(1.3, 0.72, 1.3, 0, -2.25, 0, woodMat);
      res.driverSeatOffset.set(0, -1.9, 0);
      res.riderPosture = 'standing';
      addCrashDummyFigure(res.driverSeatOffset, 'standing');
      return res;
    }

    if (sk === 'zeppelin') {
      const hull = addCyl(w * 0.44, w * 0.44, l * 0.68, 0, 0.6, 0, paintMat, Math.PI / 2, 0, 0, 16);
      res.chassisMesh = hull;
      addCockpitInterior(0, -1.75, 0.8, false, 0.18);
      addHollowGreenhouse(1.4, 0.85, 3.2, -1.45, 0.4, accentMat);
      res.driverSeatOffset.set(0, -1.75, 0.8);
      addCrashDummyFigure(res.driverSeatOffset, 'car');
      return res;
    }

    if (sk === 'paraglider' || sk === 'hang_glider') {
      res.leftWingMesh = addBox(w * 0.96, 0.12, l * 0.85, 0, 1.05, 0, paintMat);
      res.chassisMesh = addBox(0.55, 0.35, 0.75, 0, -0.75, 0, darkMetalMat);
      res.driverSeatOffset.set(0, -0.58, 0);
      res.riderPosture = 'moto';
      addCrashDummyFigure(res.driverSeatOffset, 'moto');
      return res;
    }

    if (sk === 'rocket') {
      res.chassisMesh = addCyl(0.78, 0.92, h * 0.72, 0, 0, 0, paintMat, 0, 0, 0, 16);
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.78, 2.2, 16)), accentMat);
      cone.position.set(0, h * 0.46, 0);
      group.add(cone);
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        addBox(0.14, 1.4, 1.1, Math.sin(ang) * 0.95, -h * 0.34, Math.cos(ang) * 0.95, darkMetalMat, 0, ang);
      }
      res.driverSeatOffset.set(0, h * 0.25, 0);
      return res;
    }

    if (sk === 'capsule') {
      const pod = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(w * 0.48, h * 0.9, 16)), paintMat);
      pod.castShadow = castShadow;
      group.add(pod);
      res.chassisMesh = pod;
      addBox(w * 0.94, 0.35, w * 0.94, 0, -h * 0.36, 0, accentMat);
      res.driverSeatOffset.set(0, 0, 0);
      return res;
    }

    // ==================== SCULPTED COMMERCIAL AIRLINERS, JUMBOS, FIGHTERS & PROP PLANES ====================
    const isCommercial =
      sk === 'airliner' || sk === 'jumbo_airliner' || sk === 'super_airliner' || sk === 'supersonic' || sk === 'jet_exec';
    const isLargeAir =
      isCommercial || sk === 'cargo_plane' || sk === 'giant_cargo' || sk === 'bomber' || sk === 'shuttle';
    const fuseR = sk === 'super_airliner' ? 1.58 : isLargeAir ? 1.28 : Math.min(1.1, w * 0.22);
    const fuseLen = l * 0.68;

    // Smooth LatheGeometry continuous aerodynamic fuselage (seamless nose radome -> cabin barrel -> tapered tailcone!)
    const noseTipZ = fuseLen * 0.5 + l * (sk === 'supersonic' ? 0.24 : 0.16);
    const tailTipZ = -fuseLen * 0.5 - l * 0.2;
    const fusePts = [
      new THREE.Vector2(0.01, tailTipZ),
      new THREE.Vector2(fuseR * 0.26, -fuseLen * 0.5 - l * 0.1),
      new THREE.Vector2(fuseR * 0.88, -fuseLen * 0.42),
      new THREE.Vector2(fuseR, -fuseLen * 0.2),
      new THREE.Vector2(fuseR, fuseLen * 0.34),
      new THREE.Vector2(fuseR * 0.82, fuseLen * 0.48),
      new THREE.Vector2(fuseR * 0.38, noseTipZ - 0.55),
      new THREE.Vector2(0.02, noseTipZ),
    ];
    const fuseGeo = trackGeo(new THREE.LatheGeometry(fusePts, 24));
    fuseGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuseGeo, paintMat);
    fuselage.castShadow = castShadow;
    group.add(fuselage);
    res.chassisMesh = fuselage;
    // Deformable aerodynamic nose radome cap
    const nose = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(fuseR * 0.46, 16, 12)).scale(1, 0.92, 1.8),
      accentMat
    );
    nose.position.set(0, -0.02, fuseLen * 0.5 + l * 0.06);
    nose.castShadow = castShadow;
    res.hoodMesh = nose;
    group.add(nose);

    // Lower fuselage belly fairing & airline livery cheatline
    if (isCommercial || sk === 'cargo_plane' || sk === 'giant_cargo') {
      addBox(fuseR * 2.04, 0.22, fuseLen * 0.94, 0, -0.14, 0, accentMat);
    }
    if (sk === 'jumbo_airliner') {
      // Iconic Boeing 747 upper deck hump!
      addCyl(fuseR * 0.72, fuseR * 0.78, fuseLen * 0.42, 0, fuseR * 0.65, fuseLen * 0.18, paintMat, Math.PI / 2, 0, 0, 16);
      addBox(fuseR * 1.48, 0.18, fuseLen * 0.34, 0, fuseR * 0.8, fuseLen * 0.2, litCabinWinMat);
    }
    if (sk === 'super_airliner') {
      // Double-deck A380 illuminated passenger window rows!
      addBox(fuseR * 2.04, 0.2, fuseLen * 0.86, 0, fuseR * 0.42, 0, litCabinWinMat);
    }
    if (isCommercial) {
      addBox(fuseR * 2.04, 0.2, fuseLen * 0.82, 0, 0.2, 0, litCabinWinMat);
      // Visible interior cabin seats & NPC passengers inside panoramic side strip!
      const cabinRows = Math.min(6, Math.floor(fuseLen / 2.2));
      for (let r = 0; r < cabinRows; r++) {
        const rz = fuseLen * 0.28 - r * 1.6;
        for (const sx of [-fuseR * 0.45, fuseR * 0.45]) {
          addBox(0.36, 0.36, 0.3, sx, 0.15, rz, seatMat);
          if (includeNpcPassengers && r % 2 === 0) {
            addCrashDummyFigure(new THREE.Vector3(sx, 0.12, rz), 'car', 0.85, true);
          }
        }
      }
    }

    // Wrap-around Flight Deck Windshield & Pilot Seat
    const cockZ = fuseLen * 0.44;
    const cockY = sk === 'jumbo_airliner' ? fuseR * 0.82 : fuseR * 0.38;
    addCockpitInterior(0, cockY - 0.15, cockZ, true, 0.16);
    addHollowGreenhouse(fuseR * 1.15, fuseR * 0.72, 1.55, cockY + 0.26, cockZ, paintMat);

    // Swept Tapered Wings with ExtrudeGeometry + Winglets!
    const wingSpan = sk === 'glider' ? l * 0.65 : sk === 'fighter' ? l * 0.36 : w * 0.48;
    const buildSweptWing = (side: -1 | 1) => {
      const ws = new THREE.Shape();
      if (sk === 'supersonic' || sk === 'fighter' || sk === 'shuttle') {
        // Delta / swept supersonic wing
        ws.moveTo(0, l * 0.16);
        ws.lineTo(side * wingSpan, -l * 0.26);
        ws.lineTo(side * wingSpan, -l * 0.34);
        ws.lineTo(0, -l * 0.32);
      } else {
        ws.moveTo(0, l * 0.1);
        ws.lineTo(side * wingSpan, -l * 0.16);
        ws.lineTo(side * wingSpan, -l * 0.26);
        ws.lineTo(0, -l * 0.14);
      }
      ws.closePath();
      const wg = trackGeo(
        new THREE.ExtrudeGeometry(ws, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 })
      );
      wg.rotateX(-Math.PI / 2);
      const wm = new THREE.Mesh(wg, paintMat);
      wm.position.set(side * fuseR * 0.45, sk === 'cargo_plane' || sk === 'giant_cargo' ? fuseR * 0.78 : -0.18, 0.25);
      wm.castShadow = castShadow;
      group.add(wm);

      // Upturned winglets on commercial jets
      if (isCommercial) {
        addBox(0.1, 0.75, 0.55, side * (wingSpan + fuseR * 0.42), 0.15, -l * 0.18, accentMat, 0, 0, -side * 0.28);
      }
      return wm;
    };
    res.leftWingMesh = buildSweptWing(-1);
    res.rightWingMesh = buildSweptWing(1);

    // Swept Tail Fin (Vertical Stabilizer) & Horizontal Tailplanes
    const tailZ = -l * 0.42;
    addBox(0.18, h * 0.72, 1.8, 0, h * 0.42, tailZ, accentMat, -0.32);
    addBox(wingSpan * 0.72, 0.12, 0.95, 0, 0.15, tailZ - 0.1, paintMat);

    // Under-wing Turbofan Jet Engines with hollow intake rings & spinning fan blades!
    const addJetPod = (px: number, py: number, pz: number, r = 0.38) => {
      addCyl(r, r * 0.9, 1.55, px, py, pz, chromeMat, Math.PI / 2, 0, 0, 16);
      addCyl(r * 0.82, r * 0.82, 0.18, px, py, pz + 0.74, darkMetalMat, Math.PI / 2, 0, 0, 16);
      const fan = new THREE.Group();
      fan.position.set(px, py, pz + 0.76);
      fan.add(
        new THREE.Mesh(trackGeo(new THREE.BoxGeometry(r * 1.4, 0.06, 0.04)), chromeMat),
        new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, r * 1.4, 0.04)), chromeMat)
      );
      group.add(fan);
      rotorMeshes.push(fan);
    };

    if (sk === 'giant_cargo') {
      for (const sx of [-1, 1]) {
        addJetPod(sx * wingSpan * 0.35, 0.25, 0.2, 0.42);
        addJetPod(sx * wingSpan * 0.62, 0.25, -0.3, 0.4);
        addJetPod(sx * wingSpan * 0.86, 0.25, -0.75, 0.36);
      }
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, 0.1, 0),
        size: new THREE.Vector3(fuseR * 1.2, fuseR, fuseLen * 0.45),
      };
    } else if (sk === 'jumbo_airliner' || sk === 'super_airliner' || sk === 'bomber') {
      for (const sx of [-1, 1]) {
        addJetPod(sx * wingSpan * 0.42, -0.45, 0.2, 0.44);
        addJetPod(sx * wingSpan * 0.72, -0.42, -0.45, 0.4);
      }
    } else if (sk === 'airliner' || sk === 'cargo_plane' || sk === 'jet_exec' || sk === 'supersonic') {
      for (const sx of [-1, 1]) {
        addJetPod(sx * wingSpan * 0.44, sk === 'cargo_plane' ? 0.3 : -0.44, 0.2, 0.38);
      }
      if (sk === 'cargo_plane') {
        res.cargoBedSpec = {
          offset: new THREE.Vector3(0, 0.05, 0),
          size: new THREE.Vector3(fuseR * 1.1, fuseR * 0.9, fuseLen * 0.42),
        };
      }
    }

    if (sk === 'prop_plane' || sk === 'seaplane') {
      res.propellerMesh = addBox(1.95, 0.14, 0.06, 0, -0.05, fuseLen * 0.5 + 0.95, darkMetalMat);
    }
    if (sk === 'seaplane') {
      addBox(0.48, 0.42, 4.6, -1.05, -1.05, 0.2, accentMat);
      addBox(0.48, 0.42, 4.6, 1.05, -1.05, 0.2, accentMat);
    } else {
      addWheelMesh(0, -h * 0.42, fuseLen * 0.34, 0.28, 0.18, true, false);
      addWheelMesh(-fuseR * 0.95, -h * 0.42, -0.4, 0.32, 0.22, false, false);
      addWheelMesh(fuseR * 0.95, -h * 0.42, -0.4, 0.32, 0.22, false, false);
    }
    res.driverSeatOffset.set(0, cockY - 0.12, cockZ);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
    return res;
  }

  // ==================== 8. BOATS & SHIPS ====================
  if (sk === 'submarine') {
    const subHull = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(w * 0.44, l * 0.72, 10, 16)).rotateX(Math.PI / 2),
      paintMat
    );
    subHull.castShadow = castShadow;
    group.add(subHull);
    res.chassisMesh = subHull;
    res.cabinMesh = addBox(0.75, 1.15, 2.2, 0, h * 0.44, 0.4, accentMat);
    res.driverSeatOffset.set(0, h * 0.55, 0.4);
    return res;
  }

  const buildBoatHull = (bw: number, bh: number, bl: number, mat: THREE.Material) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, bl * 0.52);
    shape.quadraticCurveTo(bw * 0.5, bl * 0.18, bw * 0.48, -bl * 0.48);
    shape.lineTo(-bw * 0.48, -bl * 0.48);
    shape.quadraticCurveTo(-bw * 0.5, bl * 0.18, 0, bl * 0.52);

    const geo = trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth: bh,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      })
    );
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, -bh * 0.55, 0);
    mesh.castShadow = castShadow;
    group.add(mesh);
    return mesh;
  };

  if (sk === 'catamaran') {
    buildBoatHull(0.85, h * 0.2, l * 0.94, paintMat).position.x = -w * 0.34;
    buildBoatHull(0.85, h * 0.2, l * 0.94, paintMat).position.x = w * 0.34;
    res.chassisMesh = addBox(w * 0.88, 0.22, l * 0.58, 0, -h * 0.12, -0.2, whiteMat);
    addCockpitInterior(0, -h * 0.02, -0.2, false, 0.18);
    addCyl(0.08, 0.08, h * 0.72, 0, h * 0.24, 0.3, chromeMat);
    addBox(0.08, h * 0.6, l * 0.42, 0, h * 0.28, -0.45, accentMat);
    res.driverSeatOffset.set(0, 0, -0.2);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
    return res;
  }

  if (sk === 'sailboat') {
    res.chassisMesh = buildBoatHull(w * 0.92, h * 0.22, l * 0.94, paintMat);
    addCockpitInterior(0, -h * 0.22, -l * 0.18, false, 0.18);
    addCyl(0.1, 0.1, h * 0.72, 0, h * 0.14, 0.25, chromeMat);
    res.cabinMesh = addBox(0.08, h * 0.62, l * 0.48, 0, h * 0.16, -0.45, accentMat);
    res.driverSeatOffset.set(0, -h * 0.2, -l * 0.18);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
    return res;
  }

  const hullH =
    sk === 'cruise' || sk === 'ferry' || sk === 'cargo_ship' || sk === 'carrier'
      ? h * 0.36
      : h * 0.52;
  res.chassisMesh = buildBoatHull(w * 0.96, hullH, l * 0.96, paintMat);

  if (sk === 'hovercraft') {
    addBox(w * 1.04, 0.48, l * 1.02, 0, -h * 0.3, 0, darkMetalMat);
    addCockpitInterior(0, -0.05, 0.2, false, 0.18);
    addHollowGreenhouse(w * 0.72, 0.76, l * 0.52, 0.32, 0.15, paintMat);
    const fan = addCyl(0.68, 0.68, 0.35, 0, 0.45, -l * 0.36, chromeMat, Math.PI / 2);
    res.propellerMesh = fan;
    res.driverSeatOffset.set(0, -0.04, 0.2);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
  } else if (sk === 'carrier') {
    addBox(w * 1.06, 0.22, l * 0.98, 0, h * 0.12, 0, darkMetalMat);
    res.cabinMesh = addBox(1.15, h * 0.48, 3.8, w * 0.36, h * 0.38, -1.2, accentMat);
    res.driverSeatOffset.set(w * 0.36, h * 0.5, -1.2);
  } else if (sk === 'cruise' || sk === 'yacht' || sk === 'ferry') {
    addBox(w * 0.84, 0.12, l * 0.72, 0, h * 0.08, -0.2, woodMat);
    addHollowGreenhouse(w * 0.76, h * 0.32, l * 0.54, h * 0.28, -0.25, whiteMat);
    res.driverSeatOffset.set(0, h * 0.22, 0.2);
    addCrashDummyFigure(res.driverSeatOffset, 'car');
  } else if (sk === 'cargo_ship' || sk === 'tanker_ship') {
    addBox(w * 0.78, h * 0.42, 2.8, 0, h * 0.24, -l * 0.32, whiteMat);
    if (sk === 'cargo_ship') {
      addBox(w * 0.78, 1.35, l * 0.46, 0, h * 0.18, l * 0.1, accentMat);
      res.cargoBedSpec = {
        offset: new THREE.Vector3(0, h * 0.46, l * 0.1),
        size: new THREE.Vector3(w * 0.68, 0.85, l * 0.42),
        isFlatbed: true,
      };
    }
    res.driverSeatOffset.set(0, h * 0.48, -l * 0.32);
  } else if (sk === 'warship') {
    res.cabinMesh = addBox(w * 0.65, h * 0.42, l * 0.42, 0, h * 0.22, -0.4, accentMat);
    addBox(0.22, 0.22, 2.2, 0, h * 0.14, l * 0.35, darkMetalMat);
    res.driverSeatOffset.set(0, h * 0.45, -0.4);
  } else {
    const seatY = sk === 'kayak' || sk === 'rowboat' ? -0.05 : 0.05;
    addBox(w * 0.74, 0.06, l * 0.58, 0, seatY - 0.1, -0.05, woodMat);
    addCockpitInterior(0, seatY, -0.1, false, 0.16);
    if (sk === 'speedboat' || sk === 'tugboat') {
      res.windshieldMesh = addBox(w * 0.68, 0.36, 0.04, 0, seatY + 0.34, l * 0.18, glassMat, -0.5, 0, 0);
      // Bow chrome rail & twin outboard motors
      addBox(w * 0.54, 0.05, 0.05, 0, seatY + 0.22, l * 0.42, chromeMat);
      for (const mx of [-w * 0.2, w * 0.2]) {
        addBox(0.24, 0.52, 0.32, mx, seatY - 0.12, -l * 0.52, darkMetalMat);
      }
    }
    res.driverSeatOffset.set(0, seatY, -0.1);
    res.riderPosture = sk === 'jetski' ? 'moto' : 'car';
    addCrashDummyFigure(res.driverSeatOffset, res.riderPosture);
  }

  return res;
}
