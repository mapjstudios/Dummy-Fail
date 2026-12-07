export type DistrictId =
  | 'avenue'
  | 'skyscraper_roof'
  | 'mega_ramp'
  | 'mountain_pass'
  | 'airport'
  | 'harbor_bay'
  | 'overpass_bridge'
  | 'bike_park'
  | 'scaffold_site'
  | 'free_roam';

export type VehicleType = string;

export type VehicleCategoryId =
  | 'cars'
  | 'motos'
  | 'heavy'
  | 'machinery'
  | 'micromobility'
  | 'rail'
  | 'aircraft'
  | 'boats';

export type VehicleArchetype =
  | 'car'
  | 'moto'
  | 'heavy'
  | 'machinery'
  | 'micromobility'
  | 'rail'
  | 'aircraft'
  | 'boat';

export type VehicleShapeKind =
  | 'micro'
  | 'hatch'
  | 'sedan'
  | 'wagon'
  | 'coupe'
  | 'convertible'
  | 'suv'
  | 'pickup'
  | 'van'
  | 'supercar'
  | 'muscle'
  | 'limo'
  | 'camper'
  | 'buggy'
  | 'golf_cart'
  | 'kart'
  | 'monster_truck'
  | 'formula1'
  | 'moto_sport'
  | 'chopper'
  | 'moto_dirt'
  | 'scooter_moto'
  | 'tuktuk'
  | 'quad'
  | 'utv'
  | 'snowmobile'
  | 'bus'
  | 'articulated_bus'
  | 'double_bus'
  | 'trolleybus'
  | 'box_truck'
  | 'semi'
  | 'dump_truck'
  | 'mixer'
  | 'tanker'
  | 'car_carrier'
  | 'tow_truck'
  | 'garbage_truck'
  | 'ambulance'
  | 'fire_truck'
  | 'police'
  | 'armored'
  | 'tank'
  | 'mining_dumper'
  | 'loader'
  | 'excavator'
  | 'grader'
  | 'roller'
  | 'bulldozer'
  | 'forklift'
  | 'crane'
  | 'tractor'
  | 'harvester'
  | 'sprayer'
  | 'bicycle'
  | 'cargo_bike'
  | 'tandem_bike'
  | 'tricycle'
  | 'skateboard'
  | 'kick_scooter'
  | 'skates'
  | 'unicycle'
  | 'onewheel'
  | 'hoverboard'
  | 'segway'
  | 'train'
  | 'freight_train'
  | 'bullet_train'
  | 'tram'
  | 'monorail'
  | 'locomotive'
  | 'funicular'
  | 'airliner'
  | 'jumbo_airliner'
  | 'super_airliner'
  | 'giant_cargo'
  | 'supersonic'
  | 'jet_exec'
  | 'prop_plane'
  | 'cargo_plane'
  | 'fighter'
  | 'bomber'
  | 'seaplane'
  | 'glider'
  | 'heli'
  | 'attack_heli'
  | 'drone'
  | 'balloon'
  | 'zeppelin'
  | 'paraglider'
  | 'hang_glider'
  | 'rocket'
  | 'shuttle'
  | 'capsule'
  | 'rover'
  | 'rowboat'
  | 'speedboat'
  | 'jetski'
  | 'sailboat'
  | 'catamaran'
  | 'yacht'
  | 'cruise'
  | 'ferry'
  | 'cargo_ship'
  | 'tanker_ship'
  | 'tugboat'
  | 'carrier'
  | 'warship'
  | 'submarine'
  | 'hovercraft'
  | 'kayak';

export interface VehicleCategoryInfo {
  id: VehicleCategoryId;
  label: string;
}

export interface VehicleSpec {
  id: string;
  name: string;
  category: VehicleCategoryId;
  archetype: VehicleArchetype;
  shapeKind: VehicleShapeKind;
  w: number;
  h: number;
  l: number;
  massKg: number;
  maxSpeedKmh: number;
  accelPower: number;
  color: number;
  accentColor: number;
}

export type WeatherType = 'sunny' | 'rain' | 'snow' | 'storm' | 'fog';

export type CargoKind = 'none' | 'crates' | 'barrels' | 'concrete' | 'logs' | 'scrap_cars';

export interface CameraVisualSettings {
  exposure: number; // default ~0.86 (balanced, not too bright)
  fov: number; // 45..85
  bloom: number; // 0..0.45
  followDistance: number; // 0.65..1.75
  cameraShake: boolean;
}

export type ObstaclePreset =
  | 'none'
  | 'ramp'
  | 'explosive_barrels'
  | 'speed_bumps'
  | 'minefield'
  | 'traffic_jam'
  | 'crates';

export interface PathPoint3D {
  x: number;
  y: number;
  z: number;
}

export type CustomVehicleRoute = 'drawn' | 'straight' | 'parked';

export interface CustomVehicleSpawn {
  id: string;
  vehicleId: string;
  x: number;
  y?: number;
  z: number;
  headingDeg: number;
  speedKmh: number;
  route?: CustomVehicleRoute;
  waypoints?: PathPoint3D[];
}

export type CustomNpcBehavior = 'still' | 'follow_path' | 'patrol' | 'jump' | 'chase_player';

export interface CustomNpcSpawn {
  id: string;
  x: number;
  y?: number;
  z: number;
  angleDeg: number;
  speed: number;
  behavior: CustomNpcBehavior;
  hasHelmet: boolean;
  vestColor: number;
  waypoints?: PathPoint3D[];
}

export type CustomObstacleKind =
  | 'ramp'
  | 'mega_ramp_prop'
  | 'explosive_barrel'
  | 'mine'
  | 'crate'
  | 'speed_bump'
  | 'spike_strip'
  | 'spring_trap'
  | 'pendulum_hammer'
  | 'spinning_blade'
  | 'oil_slick'
  | 'concrete_barrier';

export interface CustomObstacleSpawn {
  id: string;
  kind: CustomObstacleKind;
  x: number;
  y?: number;
  z: number;
  headingDeg: number;
}

export type EditorEntityTarget =
  | { kind: 'player' }
  | { kind: 'vehicle'; id: string }
  | { kind: 'npc'; id: string }
  | { kind: 'obstacle'; id: string };

export type PlacementMode =
  | null
  | { kind: 'vehicle'; vehicleId: string; speedKmh: number; headingDeg: number }
  | { kind: 'npc'; behavior: CustomNpcBehavior; angleDeg: number; speed: number; hasHelmet: boolean; vestColor: number }
  | { kind: 'obstacle'; obstacleKind: CustomObstacleKind; headingDeg: number }
  | { kind: 'draw_path'; target: { kind: 'player' } | { kind: 'vehicle'; id: string } | { kind: 'npc'; id: string } };

export interface NpcContextMenuState {
  npcId: string;
  screenX: number;
  screenY: number;
}

export interface SpectateTargetInfo {
  index: number;
  total: number;
  label: string;
}

export type DismountPose = 'normal' | 'superman' | 'backflip' | 'cannonball' | 'hang_on';

export type CameraMode = 'follow' | 'cinematic' | 'orbit' | 'first_person';

export type BodyPartId = 'head' | 'neck' | 'chest' | 'pelvis' | 'arms' | 'legs';

export interface BodyPartTrauma {
  id: BodyPartId;
  label: string;
  peakG: number;
  damagePct: number; // 0 - 100
  diagnosis: string;
  severity: 'nominal' | 'minor' | 'moderate' | 'critical';
}

export interface ImpactCallout {
  id: number;
  text: string;
  tone: 'gold' | 'orange' | 'red';
}

export interface MedicalReport {
  survivalProbability: number; // 1 - 99 (%)
  outcomeLabel: string;
  outcomeTier: 'safe' | 'moderate' | 'critical' | 'fatal';
  maxG: number;
  impactSpeedKmh: number;
  fallHeightM: number;
  turboScore: number;
  fracturesCount: number;
  totalImpacts: number;
  partsDamagedCount: number;
  parts: BodyPartTrauma[];
  medicalSummary: string;
  safetyFactorNote: string;
}

export interface CrashCustomConfig {
  district: DistrictId;
  vehicle: VehicleType;
  pose: DismountPose;
  speedKmh: number;
  launchAngleDeg: number;
  trafficDensity: 'none' | 'normal' | 'heavy';
  obstaclePreset: ObstaclePreset;
  seatbelt: boolean;
  airbag: boolean;
  helmet: boolean;
  absBrakes: boolean;
  freeDriveMode: boolean;
  weather?: WeatherType;
  cargoKind?: CargoKind;
  cargoCount?: number;
  familyMode?: boolean;
  playerSpawnPos?: PathPoint3D;
  playerHeadingDeg?: number;
  playerWaypoints?: PathPoint3D[];
  customVehicles?: CustomVehicleSpawn[];
  customNpcs?: CustomNpcSpawn[];
  customObstacles?: CustomObstacleSpawn[];
}

export interface SavedCrashPreset {
  id: string;
  name: string;
  createdAt: number;
  config: CrashCustomConfig;
}

export interface LiveTelemetry3D {
  speedKmh: number;
  currentG: number;
  peakG: number;
  damageScore: number;
  turboScore: number;
  fracturesCount: number;
  partsDetached: number;
  ragdollActive: boolean;
  ejected: boolean;
  airbagDeployed: boolean;
  elapsedSec: number;
  estimatedSurvival: number;
  familyAliveCount?: number;
  familyTotalCount?: number;
  partSeverities: Record<BodyPartId, BodyPartTrauma['severity']>;
}

export interface DistrictPreset {
  id: DistrictId;
  title: string;
  subtitle: string;
  defaultConfig: CrashCustomConfig;
  spawnPos: [number, number, number];
  headingRad: number;
}
