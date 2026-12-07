import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { VEHICLE_CATALOG, getVehicleSpec } from './src/data/vehicleCatalog.ts';
import type {
  CargoKind,
  CrashCustomConfig,
  CustomNpcBehavior,
  CustomNpcSpawn,
  CustomObstacleKind,
  CustomObstacleSpawn,
  CustomVehicleSpawn,
  DismountPose,
  DistrictId,
  ObstaclePreset,
  PathPoint3D,
  WeatherType,
} from './src/types/simulation3d';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_DISTRICTS: DistrictId[] = [
  'avenue',
  'airport',
  'harbor_bay',
  'overpass_bridge',
  'mountain_pass',
  'mega_ramp',
  'bike_park',
  'skyscraper_roof',
  'scaffold_site',
  'free_roam',
];

const VALID_WEATHERS: WeatherType[] = ['sunny', 'rain', 'snow', 'storm', 'fog'];
const VALID_POSES: DismountPose[] = ['normal', 'superman', 'backflip', 'cannonball', 'hang_on'];
const VALID_CARGO: CargoKind[] = ['none', 'crates', 'barrels', 'concrete', 'logs', 'scrap_cars'];
const VALID_TRAFFIC: ('none' | 'normal' | 'heavy')[] = ['none', 'normal', 'heavy'];
const VALID_OBSTACLE_PRESETS: ObstaclePreset[] = [
  'none',
  'explosive_barrels',
  'speed_bumps',
  'minefield',
  'traffic_jam',
  'crates',
];
const VALID_CUSTOM_OBSTACLES: CustomObstacleKind[] = [
  'ramp',
  'mega_ramp_prop',
  'explosive_barrel',
  'mine',
  'crate',
  'speed_bump',
  'spike_strip',
  'spring_trap',
  'pendulum_hammer',
  'spinning_blade',
  'oil_slick',
  'concrete_barrier',
];

const VALID_NPC_BEHAVIORS: CustomNpcBehavior[] = [
  'still',
  'follow_path',
  'patrol',
  'jump',
  'chase_player',
];

const BUILDING_FOOTPRINTS = [
  { x: -58, z: -26, hw: 11, hd: 11, h: 38 },
  { x: -24, z: -60, hw: 11, hd: 11, h: 48 },
  { x: 24, z: -60, hw: 12, hd: 11, h: 42 },
  { x: 64, z: -24, hw: 11, hd: 11, h: 32 },
  { x: 28, z: 30, hw: 15, hd: 14, h: 54 },
  { x: 62, z: 60, hw: 12, hd: 12, h: 34 },
  { x: -64, z: 24, hw: 10, hd: 10, h: 28 },
  { x: -135, z: -135, hw: 19, hd: 19, h: 72 },
  { x: -135, z: -45, hw: 20, hd: 19, h: 58 },
  { x: -135, z: 45, hw: 18, hd: 20, h: 66 },
  { x: -135, z: 135, hw: 20, hd: 19, h: 46 },
  { x: -45, z: -135, hw: 19, hd: 18, h: 64 },
  { x: 45, z: -135, hw: 20, hd: 19, h: 82 },
  { x: -45, z: 135, hw: 19, hd: 19, h: 54 },
  { x: 45, z: 135, hw: 19, hd: 20, h: 60 },
];

const VEHICLE_SPANISH_ALIASES: [RegExp, string][] = [
  [/\b(peaton|persona|caminando|a pie|sin vehiculo|humano|muñeco|muneco)\b/i, 'pedestrian'],
  [/\b(tren bala|alta velocidad|shinkansen)\b/i, 'tren_bala'],
  [/\b(tren de carga|mercancias)\b/i, 'tren_carga'],
  [/\b(tren|ferrocarril)\b/i, 'tren_pasajeros'],
  [/\b(metro|subterraneo)\b/i, 'metro'],
  [/\b(tranvia)\b/i, 'tranvia'],
  [/\b(locomotora)\b/i, 'locomotora'],
  [/\b(a380|superjumbo)\b/i, 'airbus_a380'],
  [/\b(747|jumbo)\b/i, 'jumbo_747'],
  [/\b(antonov|carguero gigante)\b/i, 'antonov_cargo'],
  [/\b(concorde|supersonico)\b/i, 'concorde'],
  [/\b(caza|combate|f16|f-16|f22|f35|jet militar|avion militar)\b/i, 'avion_caza'],
  [/\b(bombardero)\b/i, 'avion_bombardero'],
  [/\b(jet privado|avion privado|learjet|jet ejecutivo)\b/i, 'avion_privado'],
  [/\b(avioneta|cesna|cessna|biplano|avion pequeno)\b/i, 'plane'],
  [/\b(avion comercial|boeing|airbus|avion de pasajeros|avion|aeroplano|jet)\b/i, 'avion_comercial'],
  [/\b(helicoptero militar|helicoptero de ataque|apache)\b/i, 'helicoptero_ataque'],
  [/\b(helicoptero de rescate)\b/i, 'helicoptero_rescate'],
  [/\b(helicoptero|heli|chopper aereo)\b/i, 'helicoptero_civil'],
  [/\b(cohete|rocket)\b/i, 'cohete_espacial'],
  [/\b(transbordador)\b/i, 'transbordador'],
  [/\b(dron|drone)\b/i, 'dron'],
  [/\b(dirigible|zepelin)\b/i, 'dirigible'],
  [/\b(globo)\b/i, 'globo_aerostatico'],
  [/\b(portaaviones)\b/i, 'portaaviones'],
  [/\b(crucero)\b/i, 'crucero'],
  [/\b(megayate)\b/i, 'megayate'],
  [/\b(yate)\b/i, 'yate'],
  [/\b(submarino)\b/i, 'submarino'],
  [/\b(jet ski|moto acuatica)\b/i, 'jet_ski'],
  [/\b(lancha|bote rapido)\b/i, 'lancha_rapida'],
  [/\b(ferry|transbordador maritimo)\b/i, 'ferry'],
  [/\b(petrolero|buque)\b/i, 'buque_petrolero'],
  [/\b(bomberos|camion de bomberos)\b/i, 'bomberos'],
  [/\b(ambulancia)\b/i, 'ambulancia'],
  [/\b(patrulla|policia)\b/i, 'patrulla'],
  [/\b(tanque|blindado pesado)\b/i, 'tanque_guerra'],
  [/\b(blindado)\b/i, 'vehiculo_blindado'],
  [/\b(autobus de dos pisos|dos pisos)\b/i, 'autobus_dos_pisos'],
  [/\b(autobus articulado)\b/i, 'autobus_articulado'],
  [/\b(microbus|pesero)\b/i, 'microbus'],
  [/\b(autobus escolar|autobus|camion de pasajeros|bus)\b/i, 'autobus_urbano'],
  [/\b(trailer|tractocamion|trailero|camion de carga|camion grande|torton)\b/i, 'tractocamion'],
  [/\b(pipa|cisterna)\b/i, 'pipa_cisterna'],
  [/\b(volteo)\b/i, 'camion_volteo'],
  [/\b(revolvedora|mezcladora)\b/i, 'revolvedora'],
  [/\b(basura)\b/i, 'recolector_basura'],
  [/\b(grua)\b/i, 'grua_arrastre'],
  [/\b(camioneta|pickup|pick-up|troca|lobo|f150|f-150|silverado|hilux|ram)\b/i, 'pickup'],
  [/\b(camion minero|dumper)\b/i, 'camion_minero'],
  [/\b(camion)\b/i, 'truck'],
  [/\b(excavadora)\b/i, 'excavadora'],
  [/\b(bulldozer|topadora)\b/i, 'bulldozer'],
  [/\b(tractor)\b/i, 'tractor_agricola'],
  [/\b(cosechadora)\b/i, 'cosechadora'],
  [/\b(montacargas)\b/i, 'montacargas'],
  [/\b(monster truck|camioneta monstruo)\b/i, 'monster_truck'],
  [/\b(formula 1|f1|monoplaza)\b/i, 'formula_1'],
  [/\b(hiperdeportivo|hiperauto|bugatti|koenigsegg|pagani|mclaren)\b/i, 'hiperdeportivo'],
  [/\b(superdeportivo|superauto|supercarro|lamborghini|lambo|ferrari|porsche|corvette)\b/i, 'superdeportivo'],
  [/\b(deportivo|carreras|auto deportivo|carro deportivo)\b/i, 'deportivo'],
  [/\b(muscle car|mustang|camaro|challenger|charger)\b/i, 'muscle_car'],
  [/\b(limusina)\b/i, 'limusina'],
  [/\b(todoterreno|4x4|jeep)\b/i, 'todoterreno'],
  [/\b(suv)\b/i, 'suv'],
  [/\b(van|furgoneta|combi)\b/i, 'van'],
  [/\b(go kart|kart)\b/i, 'go_kart'],
  [/\b(buggy)\b/i, 'buggy'],
  [/\b(motocross|moto de tierra)\b/i, 'motocross'],
  [/\b(chopper|harley)\b/i, 'cruiser_chopper'],
  [/\b(cuatrimoto|atv)\b/i, 'cuatrimoto_atv'],
  [/\b(moto|motocicleta)\b/i, 'moto_deportiva'],
  [/\b(bmx)\b/i, 'bici_bmx'],
  [/\b(bicicleta electrica|ebike|e-bike)\b/i, 'e_bike'],
  [/\b(bicicleta|bici)\b/i, 'bike'],
  [/\b(longboard)\b/i, 'longboard'],
  [/\b(patineta|skate|skateboard)\b/i, 'skateboard'],
  [/\b(monopatin electrico|patin electrico|e-scooter)\b/i, 'e_scooter'],
  [/\b(monopatin|scooter|patin del diablo|patin)\b/i, 'monopatin'],
  [/\b(patines)\b/i, 'patines_linea'],
  [/\b(coche|auto|carro|sedan|vocho|bocho|escarabajo|taxi|tsuru|automovil)\b/i, 'sedan'],
];

const CATALOG_ID_SET = new Set(VEHICLE_CATALOG.map((v) => v.id));

function normalizeStr(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function resolveVehicleId(input?: string): string {
  if (!input) return 'sedan';
  const raw = input.trim();
  const low = normalizeStr(raw);
  if (low === 'pedestrian' || low === 'peaton') return 'pedestrian';
  if (CATALOG_ID_SET.has(raw)) return raw;
  if (CATALOG_ID_SET.has(low)) return low;

  for (const [re, target] of VEHICLE_SPANISH_ALIASES) {
    if (re.test(low)) return target;
  }

  for (const v of VEHICLE_CATALOG) {
    const vn = normalizeStr(v.name);
    if (vn === low || vn.includes(low) || low.includes(v.id)) {
      return v.id;
    }
  }
  return getVehicleSpec(raw).id;
}

function resolveObstacleKind(input?: string): CustomObstacleKind {
  const raw = (input || '').trim().toLowerCase();
  if (VALID_CUSTOM_OBSTACLES.includes(raw as CustomObstacleKind)) {
    return raw as CustomObstacleKind;
  }
  const n = normalizeStr(raw);
  if (/mega\s*rampa|super\s*rampa|rampa\s*gigante/.test(n)) return 'mega_ramp_prop';
  if (/rampa|salto/.test(n)) return 'ramp';
  if (/catapulta|resorte|impulsor/.test(n)) return 'spring_trap';
  if (/martillo|pendulo|bola/.test(n)) return 'pendulum_hammer';
  if (/sierra|cuchilla|aspa/.test(n)) return 'spinning_blade';
  if (/pua|clavo|pincho/.test(n)) return 'spike_strip';
  if (/aceite|derrape|charco/.test(n)) return 'oil_slick';
  if (/barrera|muro|hormigon|concreto|jersey/.test(n)) return 'concrete_barrier';
  if (/mina|bomba/.test(n)) return 'mine';
  if (/tope|reductor/.test(n)) return 'speed_bump';
  if (/caja|madera/.test(n)) return 'crate';
  return 'explosive_barrel';
}

const COMPACT_VEHICLES = `
- A pie: pedestrian
- Autos: sedan, deportivo, superdeportivo, hiperdeportivo, formula_1, muscle_car, limusina, pickup, suv, todoterreno, van, autocaravana, monster_truck, buggy, go_kart
- Motos: moto_deportiva, motocross, cruiser_chopper, cuatrimoto_atv, utv, scooter_moto, moto_nieve
- Pesados/Emergencia: autobus_urbano, autobus_dos_pisos, autobus_articulado, tractocamion, truck, bomberos, ambulancia, patrulla, tanque_guerra, vehiculo_blindado, pipa_cisterna, camion_volteo, revolvedora, grua_arrastre
- Maquinaria: camion_minero, excavadora, bulldozer, tractor_agricola, cosechadora, montacargas
- MicromoV: bike, bici_bmx, e_bike, skateboard, longboard, monopatin, patines_linea, hoverboard
- Trenes: tren_bala, tren_pasajeros, tren_carga, metro, tranvia, locomotora
- Aéreos: avion_comercial, jumbo_747, airbus_a380, concorde, avion_caza, avion_bombardero, plane, helicoptero_civil, helicoptero_rescate, helicoptero_ataque, dron, dirigible, cohete_espacial
- Barcos: lancha_rapida, jet_ski, yate, megayate, crucero, portaaviones, submarino, buque_petrolero, ferry`;

const SYSTEM_INSTRUCTION = `Eres el Director IA experto de "Turbo Crash 3D" (Three.js + Cannon-es). Interpreta CADA detalle de lo que pide el usuario y constrúyelo exactamente en 3D.

REGLAS DE ORO:
1. CUMPLE LITERALMENTE TODO lo que pida el usuario: vehículo exacto del jugador, TODOS los vehículos rivales o estacionados con la cantidad exacta pedida, peatones exactos, clima, tráfico, carga, pose de eyección, seguridad (seatbelt, helmet, airbag), modo libre, caídas desde altura, rampas, trampas y obstáculos.
2. ORIENTACIÓN Y COORDENADAS DEL MAPA:
   - Heading: 0° = +Z (Sur), 180° = -Z (Norte), 90° = +X (Este), -90° = -X (Oeste).
   - Calles despejadas (Y=0.9): Cruce central (0,0.9,0). Avenidas N-S en X=-90, 0, 90 (Z:-165..165). E-W en Z=-90, 0, 90 (X:-160..115).
   - Edificios modulares con pisos destruibles e interiores (SOLO si pide chocar edificio): Torre central (28,30, H=54), Rascacielos alto (45,-135, H=82), Torre Norte-Oeste (-24,-60, H=48), Torre Norte-Este (24,-60, H=42). Si choca un vehículo terrestre usa impactPoint.y=2. Si choca un avión/helicóptero contra pisos altos usa impactPoint.y=26..44 y playerSpawnY=26..44!
   - Aeropuerto (district="airport"): pista X=155 (Z:-160..160). Choque en el aire: Y=35..55.
   - Mar/Barcos (district="harbor_bay"): agua profunda X=-250..-190, Z=32 (Y=0.9). Muelle (-152,0.9,32).
   - Puente (district="overpass_bridge"): Y=7.5, Z=164, X=-45..45.
   - Montaña (district="mountain_pass"): (0,22.4,-225) bajando a (0,1,-130).
   - Azotea (district="skyscraper_roof"): (36,55.2,30) cayendo a (28,1,90).
   - Si pide caer del cielo / desde muy alto: pon playerSpawnY = 50..85!
3. ROLES, CANTIDADES Y PUNTERÍA:
   - Si dice "soy un peatón / voy a pie / estoy parado y me atropella X", pon vehicle="pedestrian", speedKmh=0 en impactPoint y pon X en extraVehicles (a ~60m con aimAtImpact=true, speedKmh alto).
   - Si pide chocar contra vehículos en movimiento: ponlos en extraVehicles con aimAtImpact=true, syncArrival=true a 45-100m en otra dirección.
   - Si pide vehículos estacionados / fila de N autos (ej. "4 autos estacionados"): pon EXACTAMENTE N elementos en extraVehicles con speedKmh=0, aimAtImpact=false, separados ~5m frente al jugador en el impactPoint!
   - Si pide manejar él mismo ("quiero manejar", "modo libre"): freeDriveMode=true.
   - Si pide tráfico ("con tráfico", "mucho tráfico"): trafficDensity="normal" o "heavy" (si no pide tráfico: "none").
   - Seguridad y pose: seatbelt=true si pide "con cinturón" (si no: false), helmet=true si pide "con casco", airbag=false si pide "sin airbag" (sino true). pose="superman"|"backflip"|"cannonball"|"hang_on"|"normal".
4. OBSTÁCULOS, RAMPAS Y TRAMPAS ("obstacles"):
   - kinds: "ramp", "mega_ramp_prop", "spring_trap", "pendulum_hammer", "spinning_blade", "spike_strip", "oil_slick", "concrete_barrier", "explosive_barrel", "mine", "crate", "speed_bump".
   - IMPORTANTE: Pon las rampas/trampas SOBRE la línea recta entre (playerSpawnX,playerSpawnZ) e (impactPoint.x,impactPoint.z) para que el jugador pase exactamente por encima!
   - Pon headingDeg para orientar rampas/barreras/púas: la rampa sube hacia donde apunta headingDeg (yendo al Norte -Z -> 180; hacia el Sur +Z -> 0; hacia el Este +X -> 90; hacia el Oeste -X -> -90).
   - Si pide modificar la escena actual ("agrega", "ponle más", "cambia a lluvia", "gira la rampa"), conserva lo que ya existe en ESCENA ACTUAL y modifica/añade lo pedido!

EJEMPLO 1 ("Soy un peatón parado y una ambulancia a 140 km/h me atropella bajo lluvia"):
impactPoint:{x:0,y:0.9,z:0}, district:"avenue", vehicle:"pedestrian", speedKmh:0, weather:"rain", pose:"normal", seatbelt:false, helmet:false, airbag:true, trafficDensity:"none", freeDriveMode:false, familyMode:false, cargoKind:"none", cargoCount:0, playerSpawnX:0, playerSpawnY:0.9, playerSpawnZ:0, playerAimAtImpact:false, extraVehicles:[{vehicleId:"ambulancia",x:0,y:0.9,z:70,speedKmh:140,aimAtImpact:true,syncArrival:true}], npcs:[], obstacles:[]

EJEMPLO 2 ("Un avión comercial a 300 km/h se estrella contra los pisos altos de un rascacielos"):
impactPoint:{x:28,y:32,z:30}, district:"avenue", vehicle:"avion_comercial", speedKmh:300, weather:"sunny", pose:"normal", seatbelt:false, helmet:false, airbag:true, trafficDensity:"none", freeDriveMode:false, familyMode:true, cargoKind:"none", cargoCount:0, playerSpawnX:28, playerSpawnY:34, playerSpawnZ:170, playerAimAtImpact:true, extraVehicles:[], npcs:[], obstacles:[]

EJEMPLO 3 ("Un deportivo salta una rampa hacia 3 patrullas estacionadas con barriles explosivos"):
impactPoint:{x:0,y:0.9,z:-25}, district:"avenue", vehicle:"superdeportivo", speedKmh:175, weather:"sunny", pose:"superman", seatbelt:false, helmet:false, airbag:true, trafficDensity:"none", freeDriveMode:false, familyMode:true, cargoKind:"none", cargoCount:0, playerSpawnX:0, playerSpawnY:0.9, playerSpawnZ:85, playerAimAtImpact:true, extraVehicles:[{vehicleId:"patrulla",x:-4.8,y:0.9,z:-28,headingDeg:90,speedKmh:0,aimAtImpact:false,syncArrival:false},{vehicleId:"patrulla",x:0,y:0.9,z:-28,headingDeg:90,speedKmh:0,aimAtImpact:false,syncArrival:false},{vehicleId:"patrulla",x:4.8,y:0.9,z:-28,headingDeg:90,speedKmh:0,aimAtImpact:false,syncArrival:false}], npcs:[], obstacles:[{kind:"ramp",x:0,z:12,headingDeg:180},{kind:"explosive_barrel",x:-2.2,z:-23,headingDeg:180},{kind:"explosive_barrel",x:2.2,z:-23,headingDeg:180}]

CATÁLOGO DE IDs:${COMPACT_VEHICLES}`;

const CRASH_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    district: { type: Type.STRING },
    vehicle: { type: Type.STRING },
    speedKmh: { type: Type.INTEGER },
    weather: { type: Type.STRING },
    pose: { type: Type.STRING },
    seatbelt: { type: Type.BOOLEAN },
    helmet: { type: Type.BOOLEAN },
    airbag: { type: Type.BOOLEAN },
    trafficDensity: { type: Type.STRING },
    freeDriveMode: { type: Type.BOOLEAN },
    familyMode: { type: Type.BOOLEAN },
    cargoKind: { type: Type.STRING },
    cargoCount: { type: Type.INTEGER },
    impactPoint: {
      type: Type.OBJECT,
      properties: {
        x: { type: Type.NUMBER },
        y: { type: Type.NUMBER },
        z: { type: Type.NUMBER },
      },
      required: ['x', 'y', 'z'],
    },
    playerSpawnX: { type: Type.NUMBER },
    playerSpawnY: { type: Type.NUMBER },
    playerSpawnZ: { type: Type.NUMBER },
    playerAimAtImpact: { type: Type.BOOLEAN },
    extraVehicles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          vehicleId: { type: Type.STRING },
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
          z: { type: Type.NUMBER },
          headingDeg: { type: Type.NUMBER },
          speedKmh: { type: Type.NUMBER },
          aimAtImpact: { type: Type.BOOLEAN },
          syncArrival: { type: Type.BOOLEAN },
        },
        required: ['vehicleId', 'x', 'y', 'z', 'speedKmh', 'aimAtImpact', 'syncArrival'],
      },
    },
    npcs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          x: { type: Type.NUMBER },
          z: { type: Type.NUMBER },
          behavior: { type: Type.STRING },
        },
        required: ['x', 'z', 'behavior'],
      },
    },
    obstacles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kind: { type: Type.STRING },
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
          z: { type: Type.NUMBER },
          headingDeg: { type: Type.NUMBER },
        },
        required: ['kind', 'x', 'z'],
      },
    },
  },
  required: [
    'summary',
    'district',
    'vehicle',
    'speedKmh',
    'weather',
    'pose',
    'trafficDensity',
    'freeDriveMode',
    'cargoKind',
    'cargoCount',
    'impactPoint',
    'playerSpawnX',
    'playerSpawnY',
    'playerSpawnZ',
    'playerAimAtImpact',
    'extraVehicles',
    'npcs',
    'obstacles',
  ],
};

interface RawAiCrashPlan {
  summary?: string;
  district?: string;
  vehicle?: string;
  speedKmh?: number;
  weather?: string;
  pose?: string;
  seatbelt?: boolean;
  helmet?: boolean;
  airbag?: boolean;
  trafficDensity?: string;
  freeDriveMode?: boolean;
  cargoKind?: string;
  cargoCount?: number;
  familyMode?: boolean;
  obstaclePreset?: string;
  impactPoint?: { x: number; y: number; z: number };
  playerSpawnX?: number;
  playerSpawnY?: number;
  playerSpawnZ?: number;
  playerHeadingDeg?: number;
  playerAimAtImpact?: boolean;
  extraVehicles?: {
    vehicleId: string;
    x: number;
    y?: number;
    z: number;
    headingDeg?: number;
    speedKmh: number;
    aimAtImpact?: boolean;
    syncArrival?: boolean;
  }[];
  npcs?: {
    x: number;
    z: number;
    angleDeg?: number;
    speed?: number;
    behavior?: string;
    hasHelmet?: boolean;
  }[];
  obstacles?: {
    kind: string;
    x: number;
    y?: number;
    z: number;
    headingDeg?: number;
  }[];
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function headingToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (Math.hypot(dx, dz) < 0.05) return 0;
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}

function nudgeOutOfBuildings(x: number, z: number, pad = 4): { x: number; z: number } {
  let nx = x;
  let nz = z;
  for (const b of BUILDING_FOOTPRINTS) {
    const dx = nx - b.x;
    const dz = nz - b.z;
    const limX = b.hw + pad;
    const limZ = b.hd + pad;
    if (Math.abs(dx) < limX && Math.abs(dz) < limZ) {
      const pushX = limX - Math.abs(dx);
      const pushZ = limZ - Math.abs(dz);
      if (pushX < pushZ) {
        nx = b.x + (dx >= 0 ? limX : -limX);
      } else {
        nz = b.z + (dz >= 0 ? limZ : -limZ);
      }
    }
  }
  return { x: nx, z: nz };
}

function isNearBuilding(x: number, z: number): boolean {
  return BUILDING_FOOTPRINTS.some(
    (b) => Math.abs(x - b.x) <= b.hw + 3 && Math.abs(z - b.z) <= b.hd + 3
  );
}

function extractSecondaryVehicleFromPrompt(promptNorm: string): string | null {
  for (const [re, target] of VEHICLE_SPANISH_ALIASES) {
    if (target === 'pedestrian') continue;
    if (re.test(promptNorm)) return target;
  }
  return null;
}

function sanitizeAiPlan(
  raw: RawAiCrashPlan,
  userPrompt: string
): {
  config: CrashCustomConfig;
  summary: string;
} {
  const lp = normalizeStr(userPrompt);

  let district: DistrictId = VALID_DISTRICTS.includes(raw.district as DistrictId)
    ? (raw.district as DistrictId)
    : 'avenue';

  let vehicleId = resolveVehicleId(raw.vehicle);
  let speedKmh = Math.round(clampNum(raw.speedKmh, 0, 420, 120));

  // Enforce pedestrian role when user explicitly says "soy un peatón / voy a pie y me atropella..."
  const userIsPedestrian =
    /\b(soy\s+(?:un\s+)?peaton|voy\s+(?:a\s+pie|caminando)|estoy\s+parado|me\s+atropell)\b/.test(lp) &&
    !/\b(yo\s+atropello|atropello\s+a|embisto\s+a)\b/.test(lp);

  let extraRaw = Array.isArray(raw.extraVehicles) ? [...raw.extraVehicles] : [];

  if (userIsPedestrian && vehicleId !== 'pedestrian') {
    const attackerId = vehicleId;
    vehicleId = 'pedestrian';
    if (extraRaw.length === 0) {
      extraRaw.push({
        vehicleId: attackerId,
        x: 0,
        y: 0.9,
        z: 65,
        speedKmh: Math.max(85, speedKmh),
        aimAtImpact: true,
        syncArrival: true,
      });
    }
    speedKmh = 0;
  } else if (userIsPedestrian && extraRaw.length === 0) {
    const detected = extractSecondaryVehicleFromPrompt(lp);
    if (detected) {
      extraRaw.push({
        vehicleId: detected,
        x: 0,
        y: 0.9,
        z: 65,
        speedKmh: 120,
        aimAtImpact: true,
        syncArrival: true,
      });
    }
  }

  const playerSpec = vehicleId !== 'pedestrian' ? getVehicleSpec(vehicleId) : null;
  const isPlayerAircraft = playerSpec?.archetype === 'aircraft';
  const isPlayerBoat = playerSpec?.archetype === 'boat';

  let weather: WeatherType = VALID_WEATHERS.includes(raw.weather as WeatherType)
    ? (raw.weather as WeatherType)
    : 'sunny';
  if (weather === 'sunny') {
    if (/\b(tormenta|rayos|relampago|huracan)\b/.test(lp)) weather = 'storm';
    else if (/\b(lluvia|lloviendo|aguacero|mojado)\b/.test(lp)) weather = 'rain';
    else if (/\b(nieve|nevando|hielo|nevada)\b/.test(lp)) weather = 'snow';
    else if (/\b(niebla|neblina|bruma)\b/.test(lp)) weather = 'fog';
  }

  let pose: DismountPose = VALID_POSES.includes(raw.pose as DismountPose)
    ? (raw.pose as DismountPose)
    : 'normal';
  if (pose === 'normal') {
    if (/\bsuperman\b/.test(lp)) pose = 'superman';
    else if (/\b(mortal|backflip|voltereta)\b/.test(lp)) pose = 'backflip';
    else if (/\b(bola de canon|cannonball)\b/.test(lp)) pose = 'cannonball';
    else if (/\b(colgado|agarrado)\b/.test(lp)) pose = 'hang_on';
  }

  let seatbelt = /\b(con\s+cinturon|cinturon\s+puesto)\b/.test(lp)
    ? true
    : /\bsin\s+cinturon\b/.test(lp)
    ? false
    : Boolean(raw.seatbelt) && /\bcinturon\b/.test(lp);

  let helmet = Boolean(raw.helmet);
  if (/\bsin\s+casco\b/.test(lp)) helmet = false;
  else if (/\b(con\s+casco|casco\s+puesto)\b/.test(lp)) helmet = true;

  let airbag = raw.airbag !== false;
  if (/\bsin\s+airbag|sin\s+bolsa/.test(lp)) airbag = false;
  else if (/\b(con\s+airbag)\b/.test(lp)) airbag = true;

  const trafficDensity: 'none' | 'normal' | 'heavy' = VALID_TRAFFIC.includes(
    raw.trafficDensity as 'none' | 'normal' | 'heavy'
  )
    ? (raw.trafficDensity as 'none' | 'normal' | 'heavy')
    : /\bmucho\s+trafico|trafico\s+pesado\b/.test(lp)
    ? 'heavy'
    : /\bcon\s+trafico\b/.test(lp)
    ? 'normal'
    : 'none';

  const freeDriveMode =
    Boolean(raw.freeDriveMode) ||
    /\b(modo\s+libre|quiero\s+manejar|conducir\s+yo)\b/.test(lp);

  const cargoKind: CargoKind = VALID_CARGO.includes(raw.cargoKind as CargoKind)
    ? (raw.cargoKind as CargoKind)
    : 'none';

  const obstaclePreset: ObstaclePreset = VALID_OBSTACLE_PRESETS.includes(
    raw.obstaclePreset as ObstaclePreset
  )
    ? (raw.obstaclePreset as ObstaclePreset)
    : 'none';

  const cargoCount = Math.round(clampNum(raw.cargoCount, 0, 12, cargoKind === 'none' ? 0 : 6));

  const wantsBuildingCrash =
    /\b(edificio|rascacielos|torre|fachada|inmueble)\b/.test(lp) &&
    !/\b(desde\s+la\s+azotea|desde\s+el\s+edificio|azotea)\b/.test(lp);

  let impactPt: PathPoint3D = {
    x: clampNum(raw.impactPoint?.x, -260, 280, 0),
    y: clampNum(raw.impactPoint?.y, 0.4, 110, isPlayerAircraft ? 35 : 0.9),
    z: clampNum(raw.impactPoint?.z, -260, 240, 0),
  };

  let px = clampNum(raw.playerSpawnX, -270, 290, 0);
  let py = clampNum(raw.playerSpawnY, 0.2, 120, isPlayerAircraft ? 35 : 0.9);
  let pz = clampNum(raw.playerSpawnZ, -270, 250, vehicleId === 'pedestrian' ? impactPt.z : 58);

  // Snap to central tower if user requested building crash and impact isn't on any building
  if (wantsBuildingCrash && !isNearBuilding(impactPt.x, impactPt.z)) {
    impactPt = { x: 28, y: isPlayerAircraft ? 30 : 1.5, z: 30 };
    if (Math.hypot(px - 28, pz - 30) < 20 || isNearBuilding(px, pz)) {
      px = 28;
      pz = isPlayerAircraft ? 165 : 108;
      py = isPlayerAircraft ? 34 : 0.9;
    }
  }

  // Enforce water coordinates if player spawned a watercraft on dry land
  if (isPlayerBoat && px > -178 && pz < 185) {
    district = 'harbor_bay';
    px = -250;
    py = 0.9;
    pz = 32;
    if (impactPt.x > -178) {
      impactPt = { x: -200, y: 0.9, z: 32 };
    }
  }

  // Keep ground non-aircraft spawns outside building footprints
  if (!isPlayerAircraft) {
    const cleanP = nudgeOutOfBuildings(px, pz, 5);
    px = cleanP.x;
    pz = cleanP.z;

    if (!wantsBuildingCrash && isNearBuilding(impactPt.x, impactPt.z)) {
      const cleanImp = nudgeOutOfBuildings(impactPt.x, impactPt.z, 5);
      impactPt.x = cleanImp.x;
      impactPt.z = cleanImp.z;
    }
  }

  if (
    speedKmh > 5 &&
    Math.hypot(impactPt.x - px, impactPt.z - pz) < 10 &&
    vehicleId !== 'pedestrian'
  ) {
    pz = clampNum(impactPt.z + 55, -265, 245, 55);
    const cleanP = isPlayerAircraft ? { x: px, z: pz } : nudgeOutOfBuildings(px, pz, 5);
    px = cleanP.x;
    pz = cleanP.z;
  }

  const playerSpawnPos: PathPoint3D = { x: px, y: py, z: pz };

  const dxP = impactPt.x - px;
  const dzP = impactPt.z - pz;
  const distP = Math.hypot(dxP, dzP);

  const playerHeadingDeg =
    raw.playerAimAtImpact !== false && distP > 1.0
      ? headingToward(px, pz, impactPt.x, impactPt.z)
      : clampNum(raw.playerHeadingDeg, -360, 360, 180);

  let playerWaypoints: PathPoint3D[] | undefined;
  if (
    !freeDriveMode &&
    raw.playerAimAtImpact !== false &&
    distP > 2.5 &&
    vehicleId !== 'pedestrian' &&
    speedKmh > 2
  ) {
    const ux = dxP / distP;
    const uz = dzP / distP;
    playerWaypoints = [
      { x: px, y: py, z: pz },
      { x: impactPt.x, y: impactPt.y, z: impactPt.z },
      { x: impactPt.x + ux * 28, y: impactPt.y, z: impactPt.z + uz * 28 },
    ];
  }

  // If user requested explicit count N of extra vehicles (e.g. "4 autos estacionados" / "3 patrullas") and AI generated 1..N-1, fill up cleanly
  const countVehMatch = lp.match(
    /\b([2-8])\s+(?:autos?|carros?|coches?|patrullas?|camionetas?|motos?|camiones?|ambulancias?|autobuses?)\b/
  );
  if (countVehMatch && extraRaw.length > 0 && extraRaw.length < Number(countVehMatch[1])) {
    const wantedCount = Math.min(8, Number(countVehMatch[1]));
    const template = extraRaw[extraRaw.length - 1];
    while (extraRaw.length < wantedCount) {
      const stepIdx = extraRaw.length;
      const isStatic = (template.speedKmh ?? 0) <= 2 && template.aimAtImpact === false;
      const rightX = Math.cos((playerHeadingDeg * Math.PI) / 180);
      const rightZ = -Math.sin((playerHeadingDeg * Math.PI) / 180);
      extraRaw.push({
        ...template,
        x: isStatic ? template.x + rightX * (stepIdx * 4.8) : template.x + stepIdx * 7,
        z: isStatic ? template.z + rightZ * (stepIdx * 4.8) : template.z - stepIdx * 5,
      });
    }
  }

  const movedNpcsFromExtra: {
    x: number;
    z: number;
    angleDeg?: number;
    speed?: number;
    behavior?: string;
    hasHelmet?: boolean;
  }[] = [];
  extraRaw = extraRaw.filter((ev) => {
    if (resolveVehicleId(ev.vehicleId) === 'pedestrian') {
      movedNpcsFromExtra.push({
        x: ev.x,
        z: ev.z,
        behavior: (ev.speedKmh ?? 0) > 2 ? 'follow_path' : 'still',
        hasHelmet: helmet,
      });
      return false;
    }
    return true;
  });

  const playerSpeedMs = Math.max(4, speedKmh / 3.6);
  const playerTti = distP > 3 && speedKmh > 3 ? distP / playerSpeedMs : 2.2;

  const nowTs = Date.now();
  const occupiedSpots: { x: number; z: number }[] = [{ x: px, z: pz }];

  const customVehicles: CustomVehicleSpawn[] = extraRaw.slice(0, 10).map((v, idx) => {
    const resolvedId = resolveVehicleId(v.vehicleId);
    const vSpec = getVehicleSpec(resolvedId);
    const isVehAir = vSpec.archetype === 'aircraft';
    const isVehBoat = vSpec.archetype === 'boat';

    let vx = clampNum(v.x, -270, 290, 0);
    let vz = clampNum(v.z, -270, 250, -55);
    let vy =
      typeof v.y === 'number' && Number.isFinite(v.y)
        ? clampNum(v.y, 0.2, 120, isVehAir ? impactPt.y : 0.9)
        : isVehAir
        ? Math.max(20, impactPt.y)
        : undefined;
    const vSpeed = Math.round(clampNum(v.speedKmh, 0, 420, 110));

    if (isVehBoat && vx > -178 && vz < 185) {
      vx = -195 - idx * 14;
      vz = 32;
      vy = 0.9;
    }

    const aim = v.aimAtImpact !== false;
    let dxV = impactPt.x - vx;
    let dzV = impactPt.z - vz;
    let distV = Math.hypot(dxV, dzV);

    if (aim && vSpeed > 5 && distV < 8) {
      vx = clampNum(impactPt.x + (idx % 2 === 0 ? -50 : 50), -265, 285, -50);
      vz = clampNum(impactPt.z - 40, -265, 245, -40);
      dxV = impactPt.x - vx;
      dzV = impactPt.z - vz;
      distV = Math.hypot(dxV, dzV);
    }

    if (aim && (v.syncArrival ?? true) && vSpeed > 5 && distV > 4) {
      const ux = dxV / distV;
      const uz = dzV / distV;
      const desiredDist = clampNum((vSpeed / 3.6) * playerTti, 16, 190, distV);
      vx = clampNum(impactPt.x - ux * desiredDist, -268, 288, vx);
      vz = clampNum(impactPt.z - uz * desiredDist, -268, 248, vz);
    }

    if (!isVehAir && !isVehBoat) {
      const cleanV = nudgeOutOfBuildings(vx, vz, 5);
      vx = cleanV.x;
      vz = cleanV.z;
    }

    const minSep =
      vSpeed <= 2 && !aim
        ? Math.max(4.4, Math.min(vSpec.w * 1.65, 7.2))
        : Math.max(7.5, vSpec.l * 0.85);
    for (const occ of occupiedSpots) {
      const odx = vx - occ.x;
      const odz = vz - occ.z;
      const od = Math.hypot(odx, odz);
      if (od < minSep) {
        const ang = od > 0.1 ? Math.atan2(odz, odx) : idx * 1.3;
        vx = clampNum(occ.x + Math.cos(ang) * minSep, -268, 288, vx);
        vz = clampNum(occ.z + Math.sin(ang) * minSep, -268, 248, vz);
      }
    }
    occupiedSpots.push({ x: vx, z: vz });

    dxV = impactPt.x - vx;
    dzV = impactPt.z - vz;
    distV = Math.hypot(dxV, dzV);

    const hDeg =
      aim && distV > 1.0
        ? headingToward(vx, vz, impactPt.x, impactPt.z)
        : clampNum(v.headingDeg, -360, 360, playerHeadingDeg + 90);

    let waypoints: PathPoint3D[] | undefined;
    if (aim && vSpeed > 2 && distV > 2) {
      const ux = dxV / distV;
      const uz = dzV / distV;
      waypoints = [
        { x: vx, y: vy ?? 0.9, z: vz },
        { x: impactPt.x, y: impactPt.y, z: impactPt.z },
        { x: impactPt.x + ux * 20, y: impactPt.y, z: impactPt.z + uz * 20 },
      ];
    }

    return {
      id: `ai_veh_${nowTs}_${idx}`,
      vehicleId: vSpec.id,
      x: vx,
      y: vy,
      z: vz,
      headingDeg: hDeg,
      speedKmh: vSpeed,
      waypoints,
    };
  });

  const npcRaw = [
    ...(Array.isArray(raw.npcs) ? raw.npcs : []),
    ...movedNpcsFromExtra,
  ];
  const countNpcMatch = lp.match(/\b([2-9]|1[0-6])\s+(?:peatones?|personas?|dummies?|muñecos?|munecos?|transeuntes?)\b/);
  if (countNpcMatch && npcRaw.length > 0 && npcRaw.length < Number(countNpcMatch[1])) {
    const wantedNpcs = Math.min(16, Number(countNpcMatch[1]));
    const tmpl = npcRaw[npcRaw.length - 1];
    while (npcRaw.length < wantedNpcs) {
      const i = npcRaw.length;
      npcRaw.push({
        ...tmpl,
        x: tmpl.x + ((i % 4) - 1.5) * 2.4,
        z: tmpl.z + Math.floor(i / 4) * 2.4,
      });
    }
  }

  const customNpcs: CustomNpcSpawn[] = npcRaw.slice(0, 16).map((n, idx) => {
    const cleanN = nudgeOutOfBuildings(
      clampNum(n.x, -260, 280, impactPt.x),
      clampNum(n.z, -260, 240, impactPt.z),
      2
    );
    return {
      id: `ai_npc_${nowTs}_${idx}`,
      x: cleanN.x,
      z: cleanN.z,
      angleDeg: clampNum(n.angleDeg, -360, 360, 0),
      speed: clampNum(n.speed, 0, 8, 1.4),
      behavior: VALID_NPC_BEHAVIORS.includes(n.behavior as CustomNpcBehavior)
        ? (n.behavior as CustomNpcBehavior)
        : 'still',
      hasHelmet: Boolean(n.hasHelmet) || helmet,
      vestColor: idx % 2 === 0 ? 0xfacc15 : 0xf97316,
    };
  });

  const obsRaw = Array.isArray(raw.obstacles) ? [...raw.obstacles] : [];
  // Fallback safety net: if prompt clearly asked for ramps/traps/barrels and AI left obstacles empty, inject along player path
  if (obsRaw.length === 0 && distP > 12) {
    const mx = px + dxP * 0.55;
    const mz = pz + dzP * 0.55;
    if (/\bmega\s*rampa|rampa\s+gigante\b/.test(lp)) {
      obsRaw.push({ kind: 'mega_ramp_prop', x: mx, z: mz, headingDeg: playerHeadingDeg });
    } else if (/\brampa\b/.test(lp)) {
      obsRaw.push({ kind: 'ramp', x: mx, z: mz, headingDeg: playerHeadingDeg });
    }
    if (/\bpua|pinchos|clavos\b/.test(lp)) {
      obsRaw.push({ kind: 'spike_strip', x: px + dxP * 0.35, z: pz + dzP * 0.35, headingDeg: playerHeadingDeg });
    }
    if (/\bcatapulta|resorte\b/.test(lp)) {
      obsRaw.push({ kind: 'spring_trap', x: px + dxP * 0.45, z: pz + dzP * 0.45, headingDeg: playerHeadingDeg });
    }
    if (/\bmartillo|pendulo\b/.test(lp)) {
      obsRaw.push({ kind: 'pendulum_hammer', x: px + dxP * 0.65, z: pz + dzP * 0.65, headingDeg: playerHeadingDeg });
    }
    if (/\bsierra|cuchilla\b/.test(lp)) {
      obsRaw.push({ kind: 'spinning_blade', x: px + dxP * 0.72, z: pz + dzP * 0.72, headingDeg: playerHeadingDeg });
    }
    if (/\bbarriles?\s+explosivos?|barril\b/.test(lp)) {
      obsRaw.push(
        { kind: 'explosive_barrel', x: impactPt.x - 1.5, z: impactPt.z, headingDeg: playerHeadingDeg },
        { kind: 'explosive_barrel', x: impactPt.x + 1.5, z: impactPt.z, headingDeg: playerHeadingDeg }
      );
    }
  }

  const obsUsedSpots: { x: number; z: number }[] = [];
  const customObstacles: CustomObstacleSpawn[] = obsRaw.slice(0, 24).map((o, idx) => {
    const kind = resolveObstacleKind(o.kind);
    let ox = clampNum(o.x, -260, 280, impactPt.x);
    let oz = clampNum(o.z, -260, 240, impactPt.z);

    // Spread identical stacked coordinates slightly so multi-obstacle requests don't overlap
    for (const used of obsUsedSpots) {
      if (Math.hypot(ox - used.x, oz - used.z) < 1.3) {
        const ang = idx * 2.1;
        ox = clampNum(ox + Math.cos(ang) * 2.1, -260, 280, ox);
        oz = clampNum(oz + Math.sin(ang) * 2.1, -260, 240, oz);
      }
    }
    obsUsedSpots.push({ x: ox, z: oz });

    const cleanO = nudgeOutOfBuildings(ox, oz, 2);
    return {
      id: `ai_obs_${nowTs}_${idx}`,
      kind,
      x: cleanO.x,
      y: typeof o.y === 'number' && Number.isFinite(o.y) ? clampNum(o.y, 0, 110, 0) : undefined,
      z: cleanO.z,
      headingDeg:
        typeof o.headingDeg === 'number' && Number.isFinite(o.headingDeg)
          ? clampNum(o.headingDeg, -360, 360, playerHeadingDeg)
          : playerHeadingDeg,
    };
  });

  const config: CrashCustomConfig = {
    district,
    vehicle: vehicleId,
    pose,
    speedKmh,
    launchAngleDeg: 0,
    trafficDensity,
    obstaclePreset,
    seatbelt,
    airbag,
    helmet,
    absBrakes: false,
    freeDriveMode,
    weather,
    cargoKind,
    cargoCount,
    familyMode: raw.familyMode !== false,
    playerSpawnPos,
    playerHeadingDeg,
    playerWaypoints,
    customVehicles,
    customNpcs,
    customObstacles,
  };

  return {
    config,
    summary:
      typeof raw.summary === 'string' && raw.summary.trim().length > 0
        ? raw.summary.trim().slice(0, 180)
        : 'Escenario de choque configurado por IA.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const callGemini = (contents: string, thinkingLevel: ThinkingLevel, msCap: number) => {
    const genPromise = ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        thinkingConfig: { thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: CRASH_RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`TIMEOUT_${msCap}`)), msCap)
    );
    return Promise.race([genPromise, timeoutPromise]);
  };

  app.post('/api/ai-crash', async (req, res) => {
    const startMs = Date.now();
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ error: 'Escribe una descripción del choque que deseas crear.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'No hay clave GEMINI_API_KEY configurada en Settings > Secrets.',
        });
        return;
      }

      const cur = req.body?.currentConfig;
      const contextLine =
        cur && typeof cur === 'object'
          ? `\nESCENA ACTUAL (úsalos solo si el usuario pide agregar/modificar algo existente): ${JSON.stringify(cur)}`
          : '';
      const fullContents = `Petición del usuario: "${prompt}"${contextLine}`;

      let response;
      try {
        // Primary: ThinkingLevel.LOW for smart spatial reasoning within 5.8s
        response = await callGemini(fullContents, ThinkingLevel.LOW, 5800);
      } catch (lowErr: unknown) {
        const lMsg = lowErr instanceof Error ? lowErr.message : String(lowErr);
        if (lMsg === 'TIMEOUT_5800') {
          // Seamless fast fallback (< 3.5s) if LOW took >5.8s so total stays strictly < 10s
          response = await callGemini(fullContents, ThinkingLevel.MINIMAL, 3500);
        } else {
          throw lowErr;
        }
      }

      let rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'La IA devolvió una respuesta vacía. Intenta de nuevo.' });
        return;
      }

      if (rawText.startsWith('```')) {
        rawText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      }

      let parsed: RawAiCrashPlan;
      try {
        parsed = JSON.parse(rawText) as RawAiCrashPlan;
      } catch {
        res.status(502).json({
          error: 'La IA devolvió un formato inválido. Intenta reformular tu descripción.',
        });
        return;
      }

      const result = sanitizeAiPlan(parsed, prompt);
      const durationMs = Date.now() - startMs;

      res.json({
        ...result,
        durationMs,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('TIMEOUT_')) {
        res.status(504).json({
          error: 'La IA tardó demasiado (>9.5s). Intenta de nuevo.',
        });
        return;
      }
      if (
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('403') ||
        msg.includes('400')
      ) {
        res.status(400).json({
          error: 'Clave API inválida o sin permisos. Verifica tu clave en Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'Límite de peticiones alcanzado temporalmente. Espera unos segundos e intenta de nuevo.',
        });
        return;
      }
      res.status(500).json({
        error: `Error al generar el choque con IA: ${msg}`,
      });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Ruta API no encontrada.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
