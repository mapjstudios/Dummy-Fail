import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DistrictId, DistrictPreset } from '../types/simulation3d';
import { ProceduralTextureSet } from './textures';

export interface DynamicProp {
  mesh: THREE.Object3D;
  body: CANNON.Body;
  kind: 'crate' | 'lamp' | 'cone' | 'barrier' | 'tree';
  isLamp?: boolean;
  initialPos: [number, number, number];
}

export interface DestructibleBuildingSection {
  id: number;
  buildingId: number;
  tierIndex: number;
  x: number;
  baseY: number;
  centerY: number;
  z: number;
  w: number;
  h: number;
  d: number;
  isTop: boolean;
  isJumpTower?: boolean;
  pivot: THREE.Group;
  body: CANNON.Body;
  facadePanels: THREE.Mesh[];
  hp: number;
  maxHp: number;
  collapsed: boolean;
  collapseAge: number;
}

export interface DestructibleBuilding {
  id: number;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  isJumpTower?: boolean;
  sections: DestructibleBuildingSection[];
  hp: number;
  maxHp: number;
  collapsed: boolean;
}

export interface BreakableGlassPane {
  id: number;
  mesh: THREE.Mesh;
  section: DestructibleBuildingSection | null;
  localPos: THREE.Vector3;
  worldX: number;
  worldY: number;
  worldZ: number;
  halfW: number;
  halfH: number;
  halfD: number;
  broken: boolean;
}

export interface CityBuildResult {
  group: THREE.Group;
  staticBodies: CANNON.Body[];
  treeBodies: Set<CANNON.Body>;
  dynamicProps: DynamicProp[];
  buildings: DestructibleBuilding[];
  buildingSections: DestructibleBuildingSection[];
  buildingByBody: Map<CANNON.Body, DestructibleBuildingSection>;
  breakableGlassPanes: BreakableGlassPane[];
  dispose: () => void;
}

export function getTerrainHeight(wx: number, wz: number): number {
  let h = 0;

  // 1. Northern Mountain Range ("Montes del Norte", Z < -170) with drivable central Mountain Pass along X = 0
  if (wz < -170 && wx >= -176 && wx <= 330) {
    const northDist = -170 - wz;
    const northBlend = Math.min(1, northDist / 48);
    const northSmooth = northBlend * northBlend * (3 - 2 * northBlend);

    // Base rolling mountain ridge height (up to ~42m)
    const ridgeA = Math.sin(wx * 0.026 + 0.4) * 10.5 + Math.cos(wz * 0.032) * 8.5;
    const ridgeB = Math.sin(wx * 0.058 - wz * 0.044) * 5.2;
    const rawMountain = Math.max(4, 21 + ridgeA + ridgeB);

    // Smooth drivable Mountain Pass corridor around X = 0 (width ~22m each side)
    const passT = Math.min(1, Math.max(0, (-170 - wz) / 62));
    const passSmooth = passT * passT * (3 - 2 * passT);
    const passElev = passSmooth * 21.5;

    const absX = Math.abs(wx);
    const passBlend = Math.min(1, Math.max(0, (absX - 11) / 22));
    const flankMix = passBlend * passBlend * (3 - 2 * passBlend);

    const mountainH = rawMountain * northSmooth;
    h = Math.max(h, passElev * (1 - flankMix) + mountainH * flankMix);
  }

  // 2. Eastern Sierra Mountains (X > 192, behind Airport Control Tower)
  if (wx > 192 && wz >= -295 && wz <= 184) {
    const eastDist = wx - 192;
    const eastBlend = Math.min(1, eastDist / 44);
    const eastSmooth = eastBlend * eastBlend * (3 - 2 * eastBlend);
    const eastRidge =
      22 +
      Math.sin(wz * 0.031 + 1.1) * 9.5 +
      Math.cos(wx * 0.042 - wz * 0.025) * 6.5;
    h = Math.max(h, Math.max(3, eastRidge) * eastSmooth);
  }

  // 3. Two Drivable Grassy Park Hills inside the East Greenbelt (between X=90 ave and X=155 runway)
  const parkHills: [number, number, number, number][] = [
    [120, -48, 19, 6.2],
    [120, 48, 19, 5.8],
  ];
  for (const [hx, hz, rad, peak] of parkHills) {
    const d = Math.hypot(wx - hx, wz - hz);
    if (d < rad) {
      const u = 1 - d / rad;
      const smooth = u * u * (3 - 2 * u);
      h = Math.max(h, peak * smooth);
    }
  }

  return h;
}

export const DISTRICT_PRESETS: DistrictPreset[] = [
  {
    id: 'avenue',
    title: 'Ciudad · Avenida Central',
    subtitle: 'Zona urbana principal · Área: 9,854,673 km²',
    spawnPos: [0, 0.9, 72],
    headingRad: Math.PI,
    defaultConfig: {
      district: 'avenue',
      vehicle: 'sedan',
      pose: 'normal',
      speedKmh: 120,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: true,
      helmet: false,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'airport',
    title: 'Aeropuerto Municipal',
    subtitle: 'Pista larga y aviones · Área: 9,854,673 km²',
    spawnPos: [155, 16, 140],
    headingRad: Math.PI,
    defaultConfig: {
      district: 'airport',
      vehicle: 'plane',
      pose: 'normal',
      speedKmh: 210,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: true,
      airbag: false,
      helmet: true,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'harbor_bay',
    title: 'Puerto y Bahía',
    subtitle: 'Muelle costero y agua · Área: 9,854,673 km²',
    spawnPos: [-152, 0.9, 32],
    headingRad: Math.PI / 2,
    defaultConfig: {
      district: 'harbor_bay',
      vehicle: 'lancha_rapida',
      pose: 'normal',
      speedKmh: 105,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: false,
      helmet: false,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'overpass_bridge',
    title: 'Puente Autopista',
    subtitle: 'Paso elevado urbano · Área: 9,854,673 km²',
    spawnPos: [36, 7.4, 164],
    headingRad: -Math.PI / 2,
    defaultConfig: {
      district: 'overpass_bridge',
      vehicle: 'sedan',
      pose: 'normal',
      speedKmh: 135,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: true,
      helmet: false,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'mountain_pass',
    title: 'Montes del Norte',
    subtitle: 'Paso de montaña · Área: 9,854,673 km²',
    spawnPos: [0, 22.4, -228],
    headingRad: 0,
    defaultConfig: {
      district: 'mountain_pass',
      vehicle: 'sedan',
      pose: 'normal',
      speedKmh: 105,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: true,
      helmet: false,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'mega_ramp',
    title: 'Zona Continental',
    subtitle: 'Área abierta gigante · Área: 9,854,673 km²',
    spawnPos: [45, 0.9, 106],
    headingRad: Math.PI,
    defaultConfig: {
      district: 'mega_ramp',
      vehicle: 'sedan',
      pose: 'hang_on',
      speedKmh: 155,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'explosive_barrels',
      seatbelt: false,
      airbag: false,
      helmet: false,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'bike_park',
    title: 'Parque Urbano',
    subtitle: 'Zona de bicicletas y movilidad · Área: 9,854,673 km²',
    spawnPos: [-45, 0.8, 74],
    headingRad: Math.PI,
    defaultConfig: {
      district: 'bike_park',
      vehicle: 'bike',
      pose: 'backflip',
      speedKmh: 64,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: false,
      helmet: true,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'skyscraper_roof',
    title: 'Azotea Rascacielos (55m)',
    subtitle: 'Salto desde torre alta · Área: 9,854,673 km²',
    spawnPos: [36, 55.2, 30],
    headingRad: -Math.PI / 2,
    defaultConfig: {
      district: 'skyscraper_roof',
      vehicle: 'pedestrian',
      pose: 'superman',
      speedKmh: 65,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: false,
      helmet: false,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'scaffold_site',
    title: 'Torre de Andamios',
    subtitle: 'Zona de construcción · Área: 9,854,673 km²',
    spawnPos: [45, 13.4, -45],
    headingRad: 0,
    defaultConfig: {
      district: 'scaffold_site',
      vehicle: 'pedestrian',
      pose: 'cannonball',
      speedKmh: 24,
      launchAngleDeg: 15,
      trafficDensity: 'none',
      obstaclePreset: 'crates',
      seatbelt: false,
      airbag: false,
      helmet: true,
      absBrakes: false,
      freeDriveMode: false,
      familyMode: true,
    },
  },
  {
    id: 'free_roam',
    title: 'Ciudad Libre',
    subtitle: 'Exploración continental sin límites · Área: 9,854,673 km²',
    spawnPos: [0, 0.9, 36],
    headingRad: Math.PI,
    defaultConfig: {
      district: 'free_roam',
      vehicle: 'sedan',
      pose: 'normal',
      speedKmh: 95,
      launchAngleDeg: 0,
      trafficDensity: 'none',
      obstaclePreset: 'none',
      seatbelt: false,
      airbag: true,
      helmet: false,
      absBrakes: false,
      freeDriveMode: true,
      familyMode: true,
    },
  },
];

export function getDistrictPreset(id: DistrictId): DistrictPreset {
  return DISTRICT_PRESETS.find((d) => d.id === id) || DISTRICT_PRESETS[0];
}

export function buildOpenCity3D(
  world: CANNON.World,
  textures: ProceduralTextureSet,
  groundMat: CANNON.Material,
  propMat: CANNON.Material
): CityBuildResult {
  const group = new THREE.Group();
  const staticBodies: CANNON.Body[] = [];
  const treeBodies = new Set<CANNON.Body>();
  const dynamicProps: DynamicProp[] = [];
  const buildings: DestructibleBuilding[] = [];
  const buildingSections: DestructibleBuildingSection[] = [];
  const buildingByBody = new Map<CANNON.Body, DestructibleBuildingSection>();
  const breakableGlassPanes: BreakableGlassPane[] = [];
  let nextGlassId = 0;
  const disposables: { dispose: () => void }[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // 1. City Land Slab (Bounded so West X < -168 and South Z > 186 open onto the HD harbor water!)
  // Land spans X: [-168, +320] (w=488, center=76), Z: [-300, +186] (d=486, center=-57)
  const landW = 488;
  const landD = 486;
  const landCX = 76;
  const landCZ = -57;

  const landBody = new CANNON.Body({
    mass: 0,
    material: groundMat,
    shape: new CANNON.Box(new CANNON.Vec3(landW / 2, 2.5, landD / 2)),
    position: new CANNON.Vec3(landCX, -2.5, landCZ),
  });
  world.addBody(landBody);
  staticBodies.push(landBody);

  // Seabed floor beneath water at Y = -6.5
  const seabedBody = new CANNON.Body({
    mass: 0,
    material: groundMat,
    shape: new CANNON.Plane(),
    position: new CANNON.Vec3(0, -6.5, 0),
  });
  seabedBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(seabedBody);
  staticBodies.push(seabedBody);

  // HD Wet-Sheen Asphalt Surface (with roughness puddles + normal grain)
  const floorGeo = trackGeo(new THREE.BoxGeometry(landW, 4.0, landD));
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphalt,
      roughnessMap: textures.asphaltRoughness,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.96,
      metalness: 0.12,
      envMapIntensity: 1.75,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(landCX, -2.0, landCZ);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Concrete Seawall Trim along West (-168) and South (+186) Waterfront
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteWall,
      normalMap: textures.concreteWallNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const westWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 4.0, landD)), concreteMat);
  westWall.position.set(-167.0, -2.0, landCZ);
  westWall.receiveShadow = true;
  group.add(westWall);

  const southWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(landW, 4.0, 2.0)), concreteMat);
  southWall.position.set(landCX, -2.0, 185.0);
  southWall.receiveShadow = true;
  group.add(southWall);

  // 1b. Natural Mountains & Drivable Park Hills (CANNON.Heightfield + Textured Vertex-Colored Terrain)
  const hfOriginX = -168;
  const hfOriginZ = 186;
  const hfStep = 8;
  const hfNx = 62; // X: -168 .. +320
  const hfNy = 62; // Z: +186 .. -302
  const hfMatrix: number[][] = [];

  for (let i = 0; i < hfNx; i++) {
    const col: number[] = [];
    const wx = hfOriginX + i * hfStep;
    for (let j = 0; j < hfNy; j++) {
      const wz = hfOriginZ - j * hfStep;
      const rawH = getTerrainHeight(wx, wz);
      // Dip flat street zones and bay boundary below y = 0 so no underwater collision lip extends into water
      const isWaterEdge = wx <= -167.5 || wz >= 185.5;
      col.push(isWaterEdge ? -3.5 : rawH > 0.03 ? rawH : -0.38);
    }
    hfMatrix.push(col);
  }

  const hfShape = new CANNON.Heightfield(hfMatrix, { elementSize: hfStep });
  const hfBody = new CANNON.Body({
    mass: 0,
    material: groundMat,
    shape: hfShape,
    position: new CANNON.Vec3(hfOriginX, 0, hfOriginZ),
  });
  hfBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(hfBody);
  staticBodies.push(hfBody);

  // Build matching Three.js terrain surface mesh
  const tPositions: number[] = [];
  const tNormals: number[] = [];
  const tUvs: number[] = [];
  const tColors: number[] = [];
  const tIndices: number[] = [];

  const cGrass = new THREE.Color(0x4d7c3f);
  const cSlope = new THREE.Color(0x7c6f55);
  const cRock = new THREE.Color(0x8c8780);
  const cRoadPass = new THREE.Color(0x525860);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < hfNx; i++) {
    const wx = hfOriginX + i * hfStep;
    for (let j = 0; j < hfNy; j++) {
      const wz = hfOriginZ - j * hfStep;
      const wy = hfMatrix[i][j];
      tPositions.push(wx, wy, wz);
      tNormals.push(0, 1, 0);
      tUvs.push(wx * 0.04, wz * 0.04);

      if (wz < -168 && Math.abs(wx) < 12) {
        tmpCol.copy(cRoadPass);
      } else if (wy < 7) {
        tmpCol.copy(cGrass).lerp(cSlope, Math.max(0, wy) / 14);
      } else if (wy < 22) {
        tmpCol.copy(cSlope).lerp(cRock, (wy - 7) / 15);
      } else {
        tmpCol.copy(cRock);
      }
      tColors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  for (let i = 0; i < hfNx - 1; i++) {
    for (let j = 0; j < hfNy - 1; j++) {
      const a = i * hfNy + j;
      const b = (i + 1) * hfNy + j;
      const c = i * hfNy + (j + 1);
      const d = (i + 1) * hfNy + (j + 1);
      // Upward-facing winding (+X cross -Z = +Y)
      tIndices.push(a, b, c);
      tIndices.push(b, d, c);
    }
  }

  const terrainGeo = trackGeo(new THREE.BufferGeometry());
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPositions, 3));
  terrainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNormals, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(tColors, 3));
  terrainGeo.setIndex(tIndices);
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.terrainHill,
      normalMap: textures.terrainHillNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.03,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  group.add(terrainMesh);

  // 2. Sidewalk City Block Pads (with normal-mapped concrete slabs)
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sidewalk,
      normalMap: textures.sidewalkNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.86,
      metalness: 0.04,
    })
  );

  const blockCoords = [-135, -45, 45, 135];
  const blockGeo = trackGeo(new THREE.BoxGeometry(70, 0.16, 70));

  for (const bx of blockCoords) {
    for (const bz of blockCoords) {
      if (bx === 135) continue; // Airport runway side
      const pad = new THREE.Mesh(blockGeo, sidewalkMat);
      pad.position.set(bx, 0.08, bz);
      pad.receiveShadow = true;
      group.add(pad);
    }
  }

  // Road Lane Stripes
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const roadStripGeo = trackGeo(new THREE.PlaneGeometry(0.45, 5.5));
  const roadLines = new THREE.InstancedMesh(roadStripGeo, stripeMat, 190);
  const dummy = new THREE.Object3D();
  let stripIdx = 0;
  for (const rx of [-90, 0, 90]) {
    for (let z = -168; z <= 178; z += 14) {
      if (Math.abs(z) < 12 || Math.abs(z - 90) < 12 || Math.abs(z + 90) < 12) continue;
      if (stripIdx < 190) {
        dummy.position.set(rx, 0.03, z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        roadLines.setMatrixAt(stripIdx++, dummy.matrix);
      }
    }
  }
  for (const rz of [-90, 0, 90]) {
    for (let x = -160; x <= 115; x += 14) {
      if (Math.abs(x) < 12 || Math.abs(x - 90) < 12 || Math.abs(x + 90) < 12) continue;
      if (stripIdx < 190) {
        dummy.position.set(x, 0.03, rz);
        dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        dummy.updateMatrix();
        roadLines.setMatrixAt(stripIdx++, dummy.matrix);
      }
    }
  }
  roadLines.count = stripIdx;
  roadLines.instanceMatrix.needsUpdate = true;
  roadLines.computeBoundingSphere();
  group.add(roadLines);

  // 3. Airport Runway District (X = 155)
  const runwayGeo = trackGeo(new THREE.PlaneGeometry(26, 355));
  const runwayMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.runway,
      roughnessMap: textures.asphaltRoughness,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const runwayMesh = new THREE.Mesh(runwayGeo, runwayMat);
  runwayMesh.position.set(155, 0.04, 2);
  runwayMesh.rotation.x = -Math.PI / 2;
  runwayMesh.receiveShadow = true;
  group.add(runwayMesh);

  const addStaticBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const body = new CANNON.Body({
      mass: 0,
      material: groundMat,
      shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
      position: new CANNON.Vec3(x, y, z),
    });
    world.addBody(body);
    staticBodies.push(body);
    return mesh;
  };

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a3342, roughness: 0.35, metalness: 0.78 })
  );
  const glassBlueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.08,
      metalness: 0.45,
      clearcoat: 1.0,
      envMapIntensity: 1.6,
    })
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.hazardStripe,
      normalMap: textures.concreteWallNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.65,
    })
  );

  // Airport Control Tower (hollow observation deck with 4 corner pillars, console desk hitbox & 4 breakable glass walls!)
  addStaticBox(182, 12, -30, 8, 24, 8, concreteMat);
  addStaticBox(182, 24.3, -30, 12, 0.6, 12, concreteMat);
  addStaticBox(182, 28.2, -30, 12, 0.6, 12, concreteMat);
  for (const px of [182 - 5.55, 182 + 5.55]) {
    for (const pz of [-30 - 5.55, -30 + 5.55]) {
      addStaticBox(px, 26.25, pz, 0.55, 3.3, 0.55, darkMetalMat);
    }
  }
  addStaticBox(182, 25.15, -30, 5.5, 1.1, 5.5, darkMetalMat);

  const ctrlGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const ctrlWinGeoX = trackGeo(new THREE.BoxGeometry(10.55, 3.3, 0.16));
  const ctrlWinGeoZ = trackGeo(new THREE.BoxGeometry(0.16, 3.3, 10.55));
  const ctrlPaneSpecs: [number, number, number, number, number, number, THREE.BufferGeometry][] = [
    [182, 26.25, -30 + 5.7, 5.275, 1.65, 0.12, ctrlWinGeoX],
    [182, 26.25, -30 - 5.7, 5.275, 1.65, 0.12, ctrlWinGeoX],
    [182 + 5.7, 26.25, -30, 0.12, 1.65, 5.275, ctrlWinGeoZ],
    [182 - 5.7, 26.25, -30, 0.12, 1.65, 5.275, ctrlWinGeoZ],
  ];
  for (const [cx, cy, cz, hw, hh, hd, g] of ctrlPaneSpecs) {
    const paneMesh = new THREE.Mesh(g, ctrlGlassMat);
    paneMesh.position.set(cx, cy, cz);
    group.add(paneMesh);
    breakableGlassPanes.push({
      id: nextGlassId++,
      mesh: paneMesh,
      section: null,
      localPos: new THREE.Vector3(cx, cy, cz),
      worldX: cx,
      worldY: cy,
      worldZ: cz,
      halfW: hw,
      halfH: hh,
      halfD: hd,
      broken: false,
    });
  }

  // Harbor Shipping Containers near South-West Docks
  const containerRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6, metalness: 0.25 }));
  const containerBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.6, metalness: 0.25 }));
  const containerTealMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.6, metalness: 0.25 }));
  addStaticBox(-152, 1.5, 148, 3.2, 3.0, 9.0, containerRedMat);
  addStaticBox(-147, 1.5, 148, 3.2, 3.0, 9.0, containerBlueMat);
  addStaticBox(-150, 4.5, 148, 3.2, 3.0, 9.0, containerTealMat);
  addStaticBox(-154, 1.5, -148, 9.0, 3.0, 3.2, containerBlueMat);
  addStaticBox(-154, 1.5, -143, 9.0, 3.0, 3.2, containerRedMat);

  // 4. Construction Scaffolding Tower at (45, 0, -45)
  const yellowSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4, metalness: 0.6 })
  );
  for (const px of [39, 51]) {
    for (const pz of [-51, -39]) {
      addStaticBox(px, 7.5, pz, 0.6, 15, 0.6, yellowSteelMat);
    }
  }
  addStaticBox(45, 12.2, -45, 12.5, 0.6, 12.5, darkMetalMat);
  addStaticBox(45, 7.2, -37.5, 13, 0.5, 6.5, darkMetalMat);
  addStaticBox(45, 3.6, -33.5, 13, 0.5, 6.0, darkMetalMat);

  // 6. Stunt Ramps + Overpass Bridge
  const addRamp = (
    x: number,
    z: number,
    w: number,
    len: number,
    height: number,
    rotY = 0,
    baseY = 0
  ) => {
    const angle = Math.atan2(height, len);
    const hyp = Math.hypot(len, height);
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.5, hyp)), hazardMat);
    mesh.position.set(x, baseY + height / 2, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(angle, rotY, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const body = new CANNON.Body({
      mass: 0,
      material: groundMat,
      shape: new CANNON.Box(new CANNON.Vec3(w / 2, 0.25, hyp / 2)),
      position: new CANNON.Vec3(x, baseY + height / 2, z),
    });
    body.quaternion.setFromEuler(angle, rotY, 0, 'YXZ');
    world.addBody(body);
    staticBodies.push(body);
  };
  void addRamp;

  // 6b. Elevated Coastal Overpass Bridge ("Puente Urbano") along Z = 164 crossing over X = 0
  addStaticBox(0, 5.2, 164, 52, 0.7, 13, concreteMat);
  addStaticBox(0, 6.0, 157.8, 52, 0.9, 0.5, darkMetalMat);
  addStaticBox(0, 6.0, 170.2, 52, 0.9, 0.5, darkMetalMat);
  for (const px of [-22, -13, 13, 22]) {
    addStaticBox(px, 2.5, 159.5, 1.8, 5.0, 1.8, concreteMat);
    addStaticBox(px, 2.5, 168.5, 1.8, 5.0, 1.8, concreteMat);
  }

  // 7. Modular Glass-Windowed Destructible Skyscrapers & Apartments with Visible Furnished Interiors!
  const steelFrameMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.34,
      metalness: 0.68,
      clearcoat: 0.45,
      envMapIntensity: 1.35,
    })
  );
  const brickFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c5142,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const windowGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.06,
      metalness: 0.16,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.35,
    })
  );
  const interiorFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.84,
      metalness: 0.08,
    })
  );
  const interiorWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9a6234,
      roughness: 0.68,
      metalness: 0.12,
    })
  );
  const interiorScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
  );
  const interiorCeilingWarmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde68a,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    })
  );

  const buildingSpots: {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    alt: boolean;
    jumpTower?: boolean;
  }[] = [
    { x: -58, z: -26, w: 18, h: 38, d: 18, alt: false },
    { x: -24, z: -60, w: 18, h: 48, d: 18, alt: true },
    { x: 24, z: -60, w: 20, h: 42, d: 18, alt: false },
    { x: 64, z: -24, w: 18, h: 32, d: 18, alt: true },
    { x: 28, z: 30, w: 26, h: 54, d: 24, alt: true, jumpTower: true },
    { x: 62, z: 60, w: 20, h: 34, d: 20, alt: false },
    { x: -64, z: 24, w: 16, h: 28, d: 16, alt: true },
    { x: -135, z: -135, w: 34, h: 72, d: 34, alt: false },
    { x: -135, z: -45, w: 36, h: 58, d: 34, alt: true },
    { x: -135, z: 45, w: 32, h: 66, d: 36, alt: false },
    { x: -135, z: 135, w: 36, h: 46, d: 34, alt: true },
    { x: -45, z: -135, w: 34, h: 64, d: 32, alt: true },
    { x: 45, z: -135, w: 36, h: 82, d: 34, alt: false },
    { x: -45, z: 135, w: 34, h: 54, d: 34, alt: false },
    { x: 45, z: 135, w: 34, h: 60, d: 36, alt: true },
  ];

  const pushBox = (
    arr: THREE.BufferGeometry[],
    bw: number,
    bh: number,
    bd: number,
    px: number,
    py: number,
    pz: number
  ) => {
    const g = new THREE.BoxGeometry(bw, bh, bd);
    g.translate(px, py, pz);
    arr.push(g);
  };

  let nextSectionId = 0;

  buildingSpots.forEach((b, bIdx) => {
    const extMat = b.alt ? brickFrameMat : steelFrameMat;
    const floorStep = 4.2;
    const totalFloors = Math.max(4, Math.round(b.h / floorStep));
    const numTiers = b.h >= 62 ? 5 : b.h >= 42 ? 4 : 3;
    const floorsPerTier = Math.max(1, Math.floor(totalFloors / numTiers));

    // Compute exact tier heights summing exactly to b.h
    const tierHeights: number[] = [];
    let assignedH = 0;
    for (let t = 0; t < numTiers; t++) {
      if (t === numTiers - 1) {
        tierHeights.push(Math.max(4.0, b.h - assignedH));
      } else {
        const th = Number((floorsPerTier * floorStep).toFixed(2));
        tierHeights.push(th);
        assignedH += th;
      }
    }

    const sections: DestructibleBuildingSection[] = [];
    let curBaseY = 0;
    const colThick = 1.15;

    tierHeights.forEach((secH, tIdx) => {
      const secCenterY = curBaseY + secH * 0.5;
      const isTop = tIdx === numTiers - 1;
      const pivot = new THREE.Group();
      pivot.position.set(b.x, secCenterY, b.z);
      group.add(pivot);

      const frameGeos: THREE.BufferGeometry[] = [];
      const floorGeos: THREE.BufferGeometry[] = [];
      const furnGeos: THREE.BufferGeometry[] = [];
      const screenGeos: THREE.BufferGeometry[] = [];
      const lightGeos: THREE.BufferGeometry[] = [];
      const facadePanels: THREE.Mesh[] = [];

      const secGlassDrafts: {
        mesh: THREE.Mesh;
        lx: number;
        ly: number;
        lz: number;
        hw: number;
        hh: number;
        hd: number;
      }[] = [];

      // Outer structural corner columns & mullions strictly within [-w/2..w/2, -secH/2..secH/2, -d/2..d/2]
      for (const sx of [-b.w * 0.5 + colThick * 0.5, b.w * 0.5 - colThick * 0.5]) {
        for (const sz of [-b.d * 0.5 + colThick * 0.5, b.d * 0.5 - colThick * 0.5]) {
          pushBox(frameGeos, colThick, secH, colThick, sx, 0, sz);
        }
      }

      // Intermediate facade mullions on wide towers so glass bays look realistic & architectural
      const segsX = Math.max(2, Math.round(b.w / 6.2));
      const segsZ = Math.max(2, Math.round(b.d / 6.2));
      for (let i = 1; i < segsX; i++) {
        const mx = -b.w * 0.5 + (b.w * i) / segsX;
        pushBox(frameGeos, 0.48, secH, 0.42, mx, 0, b.d * 0.5 - 0.21);
        pushBox(frameGeos, 0.48, secH, 0.42, mx, 0, -b.d * 0.5 + 0.21);
      }
      for (let i = 1; i < segsZ; i++) {
        const mz = -b.d * 0.5 + (b.d * i) / segsZ;
        pushBox(frameGeos, 0.42, secH, 0.48, b.w * 0.5 - 0.21, 0, mz);
        pushBox(frameGeos, 0.42, secH, 0.48, -b.w * 0.5 + 0.21, 0, mz);
      }

      // Central structural elevator core inside the building (leaves wide open perimeter office space!)
      pushBox(frameGeos, b.w * 0.24, secH - 0.2, b.d * 0.24, 0, 0, 0);

      // Sub-floors inside this tier: spandrel beams, floor slabs, warm ceiling lights, desks, chairs & glowing monitors!
      const localFloors = Math.max(1, Math.round(secH / floorStep));
      const localStep = secH / localFloors;
      const spandrelH = 0.65;

      for (let lf = 0; lf < localFloors; lf++) {
        const fBottomY = -secH * 0.5 + lf * localStep;
        const slabY = fBottomY + 0.16;
        const ceilY = fBottomY + localStep - 0.28;

        // Exterior spandrel band on all 4 walls
        pushBox(frameGeos, b.w, spandrelH, 0.34, 0, fBottomY + spandrelH * 0.5, b.d * 0.5 - 0.17);
        pushBox(frameGeos, b.w, spandrelH, 0.34, 0, fBottomY + spandrelH * 0.5, -b.d * 0.5 + 0.17);
        pushBox(frameGeos, 0.34, spandrelH, b.d, b.w * 0.5 - 0.17, fBottomY + spandrelH * 0.5, 0);
        pushBox(frameGeos, 0.34, spandrelH, b.d, -b.w * 0.5 + 0.17, fBottomY + spandrelH * 0.5, 0);

        // Interior light-colored floor slab (reflects warm office lighting clearly through the windows!)
        pushBox(floorGeos, b.w - 0.68, 0.28, b.d - 0.68, 0, slabY, 0);

        // Ceiling warm fluorescent light strips around all 4 perimeter zones so interiors glow visibly!
        const litFloor = (bIdx + tIdx + lf) % 4 !== 0;
        if (litFloor) {
          const ringW = b.w * 0.34;
          const ringD = b.d * 0.34;
          pushBox(lightGeos, b.w * 0.56, 0.08, 0.55, 0, ceilY, ringD);
          pushBox(lightGeos, b.w * 0.56, 0.08, 0.55, 0, ceilY, -ringD);
          pushBox(lightGeos, 0.55, 0.08, b.d * 0.56, ringW, ceilY, 0);
          pushBox(lightGeos, 0.55, 0.08, b.d * 0.56, -ringW, ceilY, 0);
        }

        // Furnished office workstations, chairs & glowing monitors right near windows on all 4 sides!
        const deskRingX = b.w * 0.33;
        const deskRingZ = b.d * 0.33;
        const deskSpots: [number, number, boolean][] = [
          [0, deskRingZ, false],
          [0, -deskRingZ, false],
          [deskRingX, 0, true],
          [-deskRingX, 0, true],
          [deskRingX, deskRingZ, false],
          [-deskRingX, -deskRingZ, false],
        ];
        for (const [dx, dz, rotZ] of deskSpots) {
          const dw = rotZ ? 0.95 : 2.1;
          const dd = rotZ ? 2.1 : 0.95;
          // Desk top + legs
          pushBox(furnGeos, dw, 0.12, dd, dx, slabY + 0.78, dz);
          pushBox(furnGeos, dw * 0.85, 0.68, dd * 0.85, dx, slabY + 0.42, dz);
          // Office chair
          pushBox(furnGeos, 0.65, 0.85, 0.65, dx * 0.78, slabY + 0.48, dz * 0.78);
          // Glowing computer monitor on desk (visible through windows!)
          pushBox(screenGeos, rotZ ? 0.12 : 0.75, 0.46, rotZ ? 0.75 : 0.12, dx, slabY + 1.12, dz);
        }

        // Interior glass partition wall on wider buildings
        if (b.w >= 24) {
          pushBox(floorGeos, 0.18, localStep * 0.58, b.d * 0.25, b.w * 0.22, slabY + localStep * 0.3, -b.d * 0.22);
        }

        // Breakable transparent glass window bays on ALL 4 facades of this floor!
        const winH = Math.max(1.4, localStep - spandrelH - 0.12);
        const winCenterY = fBottomY + spandrelH + winH * 0.5;
        const bayW = (b.w - colThick * 1.6) / segsX;
        const bayD = (b.d - colThick * 1.6) / segsZ;
        const paneW = Math.max(1.2, bayW - 0.52);
        const paneD = Math.max(1.2, bayD - 0.52);
        const winGeoX = trackGeo(new THREE.BoxGeometry(paneW, winH, 0.14));
        const winGeoZ = trackGeo(new THREE.BoxGeometry(0.14, winH, paneD));

        for (let i = 0; i < segsX; i++) {
          const wx = -b.w * 0.5 + colThick * 0.8 + bayW * (i + 0.5);
          for (const sz of [b.d * 0.5 - 0.12, -b.d * 0.5 + 0.12]) {
            const wp = new THREE.Mesh(winGeoX, windowGlassMat);
            wp.position.set(wx, winCenterY, sz);
            pivot.add(wp);
            facadePanels.push(wp);
            secGlassDrafts.push({
              mesh: wp,
              lx: wx,
              ly: winCenterY,
              lz: sz,
              hw: paneW * 0.5,
              hh: winH * 0.5,
              hd: 0.14,
            });
          }
        }
        for (let i = 0; i < segsZ; i++) {
          const wz = -b.d * 0.5 + colThick * 0.8 + bayD * (i + 0.5);
          for (const sx of [b.w * 0.5 - 0.12, -b.w * 0.5 + 0.12]) {
            const wp = new THREE.Mesh(winGeoZ, windowGlassMat);
            wp.position.set(sx, winCenterY, wz);
            pivot.add(wp);
            facadePanels.push(wp);
            secGlassDrafts.push({
              mesh: wp,
              lx: sx,
              ly: winCenterY,
              lz: wz,
              hw: 0.14,
              hh: winH * 0.5,
              hd: paneD * 0.5,
            });
          }
        }
      }

      // Top roof slab closing this tier cleanly within secH/2
      pushBox(frameGeos, b.w, 0.36, b.d, 0, secH * 0.5 - 0.18, 0);
      if (isTop && b.jumpTower) {
        // Hazard parapet on top of the jump tower
        const railL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(b.w, 1.35, 0.75)), hazardMat);
        railL.position.set(0, secH * 0.5 + 0.65, -b.d * 0.5 + 0.38);
        const railR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(b.w, 1.35, 0.75)), hazardMat);
        railR.position.set(0, secH * 0.5 + 0.65, b.d * 0.5 - 0.38);
        pivot.add(railL, railR);
      }

      const mergeAndAdd = (
        geos: THREE.BufferGeometry[],
        mat: THREE.Material,
        castSh: boolean,
        recvSh: boolean
      ) => {
        if (geos.length === 0) return;
        const merged = BufferGeometryUtils.mergeGeometries(geos, false);
        geos.forEach((g) => g.dispose());
        if (!merged) return;
        trackGeo(merged);
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = castSh;
        mesh.receiveShadow = recvSh;
        pivot.add(mesh);
      };

      mergeAndAdd(frameGeos, extMat, true, true);
      mergeAndAdd(floorGeos, interiorFloorMat, false, true);
      mergeAndAdd(furnGeos, interiorWoodMat, false, true);
      mergeAndAdd(screenGeos, interiorScreenMat, false, false);
      mergeAndAdd(lightGeos, interiorCeilingWarmMat, false, false);

      // Structural 1:1 Cannon-es Hitboxes: open glass window bays let high-speed crashes smash into offices!
      const sBody = new CANNON.Body({
        mass: 0,
        material: groundMat,
        position: new CANNON.Vec3(b.x, secCenterY, b.z),
      });
      // 4 structural corner columns
      for (const sx of [-b.w * 0.5 + colThick * 0.5, b.w * 0.5 - colThick * 0.5]) {
        for (const sz of [-b.d * 0.5 + colThick * 0.5, b.d * 0.5 - colThick * 0.5]) {
          sBody.addShape(
            new CANNON.Box(new CANNON.Vec3(colThick * 0.5, secH * 0.5, colThick * 0.5)),
            new CANNON.Vec3(sx, 0, sz)
          );
        }
      }
      // Intermediate perimeter facade mullions
      for (let i = 1; i < segsX; i++) {
        const mx = -b.w * 0.5 + (b.w * i) / segsX;
        sBody.addShape(new CANNON.Box(new CANNON.Vec3(0.24, secH * 0.5, 0.21)), new CANNON.Vec3(mx, 0, b.d * 0.5 - 0.21));
        sBody.addShape(new CANNON.Box(new CANNON.Vec3(0.24, secH * 0.5, 0.21)), new CANNON.Vec3(mx, 0, -b.d * 0.5 + 0.21));
      }
      for (let i = 1; i < segsZ; i++) {
        const mz = -b.d * 0.5 + (b.d * i) / segsZ;
        sBody.addShape(new CANNON.Box(new CANNON.Vec3(0.21, secH * 0.5, 0.24)), new CANNON.Vec3(b.w * 0.5 - 0.21, 0, mz));
        sBody.addShape(new CANNON.Box(new CANNON.Vec3(0.21, secH * 0.5, 0.24)), new CANNON.Vec3(-b.w * 0.5 + 0.21, 0, mz));
      }
      // Central structural elevator core
      sBody.addShape(
        new CANNON.Box(new CANNON.Vec3(b.w * 0.12, Math.max(0.5, (secH - 0.2) * 0.5), b.d * 0.12)),
        new CANNON.Vec3(0, 0, 0)
      );
      // Floor slabs + spandrels for each story inside this tier
      for (let lf = 0; lf < localFloors; lf++) {
        const fBottomY = -secH * 0.5 + lf * localStep;
        sBody.addShape(
          new CANNON.Box(new CANNON.Vec3(b.w * 0.5, spandrelH * 0.5, b.d * 0.5)),
          new CANNON.Vec3(0, fBottomY + spandrelH * 0.5, 0)
        );
      }
      // Top roof slab + jump tower parapets
      sBody.addShape(
        new CANNON.Box(new CANNON.Vec3(b.w * 0.5, 0.18, b.d * 0.5)),
        new CANNON.Vec3(0, secH * 0.5 - 0.18, 0)
      );
      if (isTop && b.jumpTower) {
        sBody.addShape(
          new CANNON.Box(new CANNON.Vec3(b.w * 0.5, 0.675, 0.375)),
          new CANNON.Vec3(0, secH * 0.5 + 0.65, -b.d * 0.5 + 0.38)
        );
        sBody.addShape(
          new CANNON.Box(new CANNON.Vec3(b.w * 0.5, 0.675, 0.375)),
          new CANNON.Vec3(0, secH * 0.5 + 0.65, b.d * 0.5 - 0.38)
        );
      }
      world.addBody(sBody);
      staticBodies.push(sBody);

      const secMaxHp = b.jumpTower ? 5600 : Math.round(2400 + b.w * 65);
      const secRecord: DestructibleBuildingSection = {
        id: nextSectionId++,
        buildingId: bIdx,
        tierIndex: tIdx,
        x: b.x,
        baseY: curBaseY,
        centerY: secCenterY,
        z: b.z,
        w: b.w,
        h: secH,
        d: b.d,
        isTop,
        isJumpTower: b.jumpTower,
        pivot,
        body: sBody,
        facadePanels,
        hp: secMaxHp,
        maxHp: secMaxHp,
        collapsed: false,
        collapseAge: 0,
      };
      for (const gd of secGlassDrafts) {
        breakableGlassPanes.push({
          id: nextGlassId++,
          mesh: gd.mesh,
          section: secRecord,
          localPos: new THREE.Vector3(gd.lx, gd.ly, gd.lz),
          worldX: b.x + gd.lx,
          worldY: secCenterY + gd.ly,
          worldZ: b.z + gd.lz,
          halfW: gd.hw,
          halfH: gd.hh,
          halfD: gd.hd,
          broken: false,
        });
      }
      sections.push(secRecord);
      buildingSections.push(secRecord);
      buildingByBody.set(sBody, secRecord);

      curBaseY += secH;
    });

    const totalHp = sections.reduce((acc, s) => acc + s.maxHp, 0);
    buildings.push({
      id: bIdx,
      x: b.x,
      z: b.z,
      w: b.w,
      h: b.h,
      d: b.d,
      isJumpTower: b.jumpTower,
      sections,
      hp: totalHp,
      maxHp: totalHp,
      collapsed: false,
    });
  });

  // 8. Tropical Palm Trees + Mature Oak & Pine Trees (All Physically Collidable!) + Knockable Street Trees
  const isClearTreeSpot = (tx: number, tz: number): boolean => {
    if (tx < -165 || tx > 265 || tz < -255 || tz > 183) return false;
    // Keep main streets clear (-90, 0, +90) and mountain pass corridor clear
    if (Math.abs(tx + 90) < 12.5 || Math.abs(tx) < 12.5 || Math.abs(tx - 90) < 12.5) return false;
    if (Math.abs(tz + 90) < 12.5 || Math.abs(tz) < 12.5 || Math.abs(tz - 90) < 12.5) return false;
    // Keep airport runway, overpass bridge, mega ramp, stairs, scaffold, and containers clear
    if (tx > 138 && tx < 176) return false;
    if (Math.abs(tz - 164) < 11.5 && Math.abs(tx) < 58) return false;
    if (Math.abs(tx - 45) < 11 && tz > 40 && tz < 115) return false;
    if (tx > -58 && tx < -32 && tz > -62 && tz < -28) return false;
    if (tx > 35 && tx < 55 && tz > -55 && tz < -28) return false;
    if (tx < -138 && (tz > 134 || tz < -134)) return false;
    for (const b of buildingSpots) {
      if (Math.abs(tx - b.x) < b.w * 0.5 + 3.2 && Math.abs(tz - b.z) < b.d * 0.5 + 3.2) return false;
    }
    return true;
  };

  const palmCandidates: [number, number][] = [
    // West Bay Waterfront Promenade (X = -163)
    [-163, -155], [-163, -125], [-163, -72], [-163, -45], [-163, -18],
    [-163, 18], [-163, 45], [-163, 72], [-163, 110], [-163, 138], [-163, 172],
    // South Harbor Promenade (Z = 180)
    [-142, 180], [-115, 180], [-68, 180], [-42, 180], [-16, 180],
    [16, 180], [42, 180], [68, 180], [105, 180], [132, 180],
    // Central Plazas & Boulevards
    [-18, -18], [18, -18], [-18, 18], [18, 18],
    [-104, -18], [-104, 18], [104, -18], [104, 18],
    [-18, -104], [18, -104], [-18, 104], [18, 104],
    [-72, -16], [72, -16], [-72, 16], [72, 16],
    // Northern Foothills & Park Hills
    [-112, -166], [-72, -166], [-24, -166], [24, -166], [72, -166], [112, -166],
    [108, -66], [132, -62], [108, -32], [132, -32],
    [108, 32], [132, 32], [108, 62], [132, 66],
  ];
  const palmCoords = palmCandidates.filter(([px, pz]) => isClearTreeSpot(px, pz));

  const palmTrunkSegGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 2.3, 7));
  const palmTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.92 }));
  const palmFrondGeo = trackGeo(new THREE.ConeGeometry(0.62, 3.8, 5));
  palmFrondGeo.scale(1.0, 1.0, 0.16);
  const palmFrondMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f8f46, roughness: 0.72 }));

  const segsPerTrunk = 4;
  const frondsPerPalm = 7;
  const palmTrunks = new THREE.InstancedMesh(
    palmTrunkSegGeo,
    palmTrunkMat,
    palmCoords.length * segsPerTrunk
  );
  const palmFronds = new THREE.InstancedMesh(
    palmFrondGeo,
    palmFrondMat,
    palmCoords.length * frondsPerPalm
  );
  palmTrunks.castShadow = true;
  palmFronds.castShadow = true;

  let pTrunkIdx = 0;
  let pFrondIdx = 0;
  palmCoords.forEach(([px, pz], idx) => {
    const baseY = Math.max(0, getTerrainHeight(px, pz));
    const leanDir = (idx * 1.618) % (Math.PI * 2);
    const scale = 0.9 + (idx % 4) * 0.14;
    let curX = px;
    let curY = baseY;
    let curZ = pz;

    for (let s = 0; s < segsPerTrunk; s++) {
      const leanAngle = 0.025 + s * 0.025;
      const segLen = 2.15 * scale;
      const dx = Math.cos(leanDir) * Math.sin(leanAngle) * segLen * 0.5;
      const dz = Math.sin(leanDir) * Math.sin(leanAngle) * segLen * 0.5;
      const dy = Math.cos(leanAngle) * segLen;

      dummy.position.set(curX + dx, curY + dy * 0.5, curZ + dz);
      dummy.rotation.set(
        Math.sin(leanDir) * leanAngle,
        0,
        -Math.cos(leanDir) * leanAngle
      );
      const taper = 1 - s * 0.14;
      dummy.scale.set(taper * scale, scale, taper * scale);
      dummy.updateMatrix();
      palmTrunks.setMatrixAt(pTrunkIdx++, dummy.matrix);

      curX += dx * 1.4;
      curY += dy * 0.92;
      curZ += dz * 1.4;
    }

    // Crown of 7 arched tropical fronds at top of curved trunk
    for (let f = 0; f < frondsPerPalm; f++) {
      const yaw = leanDir + (f / frondsPerPalm) * Math.PI * 2 + (idx % 3) * 0.2;
      const tilt = 1.05 + (f % 2) * 0.22;
      dummy.position.set(
        curX + Math.sin(yaw) * 1.35 * scale,
        curY + 0.18 * scale,
        curZ + Math.cos(yaw) * 1.35 * scale
      );
      dummy.rotation.set(tilt, yaw, 0, 'YXZ');
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      palmFronds.setMatrixAt(pFrondIdx, dummy.matrix);
      palmFronds.setColorAt(
        pFrondIdx++,
        new THREE.Color().setHSL(0.31 + (f % 3) * 0.025, 0.62, 0.34 + (idx % 2) * 0.04)
      );
    }

    // Solid collidable trunk physics body tilted & centered along the curved palm trunk!
    const midX = px + (curX - px) * 0.5;
    const midY = baseY + (curY - baseY) * 0.5;
    const midZ = pz + (curZ - pz) * 0.5;
    const trunkSpan = Math.max(4.5 * scale, Math.hypot(curX - px, curY - baseY, curZ - pz));
    const palmBody = new CANNON.Body({
      mass: 0,
      material: groundMat,
      shape: new CANNON.Cylinder(0.26 * scale, 0.36 * scale, trunkSpan, 8),
      position: new CANNON.Vec3(midX, midY, midZ),
    });
    const palmLean = Math.atan2(Math.hypot(curX - px, curZ - pz), Math.max(0.1, curY - baseY));
    palmBody.quaternion.setFromEuler(
      Math.sin(leanDir) * palmLean,
      0,
      -Math.cos(leanDir) * palmLean
    );
    world.addBody(palmBody);
    staticBodies.push(palmBody);
    treeBodies.add(palmBody);
  });
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmFronds.instanceMatrix.needsUpdate = true;
  if (palmFronds.instanceColor) palmFronds.instanceColor.needsUpdate = true;
  palmTrunks.computeBoundingSphere();
  palmFronds.computeBoundingSphere();
  group.add(palmTrunks, palmFronds);

  // Mature Oak & Pine Forest + Urban Park Trees (3-part composite silhouettes + solid trunk colliders)
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 2.8, 8));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 }));
  const canopyGeo = trackGeo(new THREE.DodecahedronGeometry(2.05, 1));
  const canopyTopGeo = trackGeo(new THREE.DodecahedronGeometry(1.45, 1));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.85 }));

  const treeCandidates: [number, number][] = [
    // Urban Plazas & Corners
    [-70, -18], [20, 70], [70, 20], [-70, 70], [-22, -18], [-22, 18], [22, -18], [72, -68],
    [-105, -75], [-105, 75], [75, -105], [75, 105], [-74, -68], [-74, 48], [-106, -42], [-106, 42],
    [-156, -62], [-156, -34], [-156, 34], [-156, 62],
    // East Greenbelt Park & Hills (X = 104 .. 136)
    [106, -145], [122, -135], [134, -118], [108, -108], [128, -98],
    [106, -78], [126, -74], [116, -54], [128, -42], [112, -24], [132, -16],
    [108, 16], [128, 22], [118, 42], [130, 56], [110, 74], [126, 82],
    [108, 108], [128, 118], [114, 138], [132, 152],
    // Northern Mountain Slopes & Forests (Z < -172)
    [-142, -182], [-115, -188], [-85, -198], [-55, -185], [-35, -218], [-22, -182],
    [22, -184], [40, -222], [48, -188], [74, -198], [88, -205], [115, -186], [138, -204],
    [-125, -220], [-65, -230], [65, -228], [118, -226],
    // Eastern Sierra Foothills (X > 186)
    [198, -140], [205, -95], [205, -60], [196, -12], [212, 30], [200, 68], [208, 105], [198, 145],
  ];
  const treeCoords = treeCandidates.filter(([tx, tz]) => isClearTreeSpot(tx, tz));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCoords.length);
  const canopyTops = new THREE.InstancedMesh(canopyTopGeo, canopyMat, treeCoords.length);
  trunks.castShadow = true;
  canopies.castShadow = true;
  canopyTops.castShadow = true;

  treeCoords.forEach(([tx, tz], i) => {
    const baseY = Math.max(0, getTerrainHeight(tx, tz));
    const scale = 0.88 + (i % 4) * 0.16;
    dummy.position.set(tx, baseY + 1.4 * scale, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, baseY + 3.65 * scale, tz);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx + Math.sin(i) * 0.35, baseY + 4.95 * scale, tz + Math.cos(i) * 0.35);
    dummy.updateMatrix();
    canopyTops.setMatrixAt(i, dummy.matrix);

    const leafCol = new THREE.Color().setHSL(0.31 + (i % 5) * 0.02, 0.56, 0.31 + (i % 3) * 0.03);
    canopies.setColorAt(i, leafCol);
    canopyTops.setColorAt(i, leafCol.clone().offsetHSL(0.01, 0.03, 0.05));

    // Solid trunk physics collider matching visible tree trunk (no phantom canopy box)
    const treeBody = new CANNON.Body({
      mass: 0,
      material: groundMat,
      shape: new CANNON.Cylinder(0.3 * scale, 0.44 * scale, 3.0 * scale, 8),
      position: new CANNON.Vec3(tx, baseY + 1.5 * scale, tz),
    });
    world.addBody(treeBody);
    staticBodies.push(treeBody);
    treeBodies.add(treeBody);
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  canopyTops.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  if (canopyTops.instanceColor) canopyTops.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  canopyTops.computeBoundingSphere();
  group.add(trunks, canopies, canopyTops);

  // Knockable Young Roadside Trees (DynamicProp kind: 'tree' — trunk base flush with terrain!)
  const smallTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 7));
  const smallCrownGeo = trackGeo(new THREE.DodecahedronGeometry(1.35, 1));
  const smallCrownTopGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 1));
  const smallCrownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8c42, roughness: 0.82 }));
  const knockTreeSpots: [number, number][] = [
    [-13.5, 42], [13.5, 42], [-13.5, -42], [13.5, -42],
    [-42, -13.5], [42, -13.5], [-42, 13.5], [42, 13.5],
    [-13.5, 125], [13.5, 125], [-104, 52], [104, -52],
    [104, 52], [-104, -52], [-66, 174], [66, 174],
  ];
  for (const [ktx, ktz] of knockTreeSpots) {
    if (!isClearTreeSpot(ktx, ktz)) continue;
    const baseY = Math.max(0, getTerrainHeight(ktx, ktz));
    const treeGroup = new THREE.Group();
    const tMesh = new THREE.Mesh(smallTrunkGeo, trunkMat);
    tMesh.position.y = -0.4;
    tMesh.castShadow = true;
    const c1 = new THREE.Mesh(smallCrownGeo, smallCrownMat);
    c1.position.y = 1.25;
    c1.castShadow = true;
    const c2 = new THREE.Mesh(smallCrownTopGeo, smallCrownMat);
    c2.position.set(0.25, 2.15, -0.15);
    c2.castShadow = true;
    treeGroup.add(tMesh, c1, c2);

    const centerY = baseY + 1.6;
    treeGroup.position.set(ktx, centerY, ktz);
    group.add(treeGroup);

    const kBody = new CANNON.Body({
      mass: 145,
      material: propMat,
      linearDamping: 0.25,
      angularDamping: 0.42,
      shape: new CANNON.Cylinder(0.24, 0.3, 3.2, 8),
      position: new CANNON.Vec3(ktx, centerY, ktz),
    });
    kBody.sleepSpeedLimit = 0.35;
    kBody.sleep();
    world.addBody(kBody);
    treeBodies.add(kBody);
    dynamicProps.push({
      mesh: treeGroup,
      body: kBody,
      kind: 'tree',
      initialPos: [ktx, centerY, ktz],
    });
  }

  // Scenic Mountain Boulders (with matching Cannon-es sphere colliders!)
  const boulderGeo = trackGeo(new THREE.DodecahedronGeometry(2.4, 1));
  const boulderMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.94 }));
  const boulderCoords: [number, number][] = [
    [-28, -192], [28, -196], [-44, -214], [46, -218], [-76, -182], [74, -184],
    [206, -95], [218, -15], [204, 65], [128, -58], [112, 56],
  ];
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCoords.length);
  boulders.castShadow = true;
  boulders.receiveShadow = true;
  boulderCoords.forEach(([bx, bz], i) => {
    const by = Math.max(0, getTerrainHeight(bx, bz));
    const s = 0.8 + (i % 3) * 0.38;
    const cy = by + s * 0.9;
    dummy.position.set(bx, cy, bz);
    dummy.rotation.set(i * 0.5, i * 1.1, i * 0.3);
    dummy.scale.set(s * 1.25, s * 0.85, s);
    dummy.updateMatrix();
    boulders.setMatrixAt(i, dummy.matrix);

    const bBody = new CANNON.Body({
      mass: 0,
      material: groundMat,
      shape: new CANNON.Sphere(s * 1.95),
      position: new CANNON.Vec3(bx, cy, bz),
    });
    world.addBody(bBody);
    staticBodies.push(bBody);
  });
  boulders.instanceMatrix.needsUpdate = true;
  boulders.computeBoundingSphere();
  group.add(boulders);

  // 9. Breakable Dynamic Streetlamps (exact cylindrical pole hitbox + terrain-aligned base)
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 6.2, 8));
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.22, 0.45));
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.3 }));
  const bulbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.9 }));

  const lampSpots: [number, number][] = [
    [-10, 26], [10, 26], [-10, 56], [10, 56],
    [-10, -26], [10, -26], [-26, 10], [26, 10],
  ];
  for (const [lx, lz] of lampSpots) {
    const ly = Math.max(0, getTerrainHeight(lx, lz)) + 3.1;
    const lampGroup = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.castShadow = true;
    const head = new THREE.Mesh(lampHeadGeo, bulbMat);
    head.position.set(lx < 0 ? 0.45 : -0.45, 3.1, 0);
    lampGroup.add(pole, head);
    lampGroup.position.set(lx, ly, lz);
    group.add(lampGroup);

    const body = new CANNON.Body({
      mass: 65,
      material: propMat,
      linearDamping: 0.25,
      angularDamping: 0.35,
      shape: new CANNON.Cylinder(0.16, 0.22, 6.2, 8),
      position: new CANNON.Vec3(lx, ly, lz),
    });
    body.sleepSpeedLimit = 0.3;
    body.sleep();
    world.addBody(body);
    dynamicProps.push({
      mesh: lampGroup,
      body,
      kind: 'lamp',
      isLamp: true,
      initialPos: [lx, ly, lz],
    });
  }

  return {
    group,
    staticBodies,
    treeBodies,
    dynamicProps,
    buildings,
    buildingSections,
    buildingByBody,
    breakableGlassPanes,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
