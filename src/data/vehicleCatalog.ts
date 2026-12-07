import type {
  VehicleArchetype,
  VehicleCategoryId,
  VehicleCategoryInfo,
  VehicleShapeKind,
  VehicleSpec,
} from '../types/simulation3d';

export const VEHICLE_CATEGORIES: VehicleCategoryInfo[] = [
  { id: 'cars', label: 'Automóviles y camionetas' },
  { id: 'motos', label: 'Motocicletas y ligeros' },
  { id: 'heavy', label: 'Transporte pesado y carga' },
  { id: 'machinery', label: 'Construcción, minería y agro' },
  { id: 'micromobility', label: 'Bicicletas y micromovilidad' },
  { id: 'rail', label: 'Vehículos ferroviarios' },
  { id: 'aircraft', label: 'Aeronaves (Aire y espacio)' },
  { id: 'boats', label: 'Embarcaciones (Agua)' },
];

type RawTuple = [
  id: string,
  name: string,
  category: VehicleCategoryId,
  archetype: VehicleArchetype,
  shapeKind: VehicleShapeKind,
  w: number,
  h: number,
  l: number,
  massKg: number,
  maxSpeedKmh: number,
  color: number,
  accentColor?: number
];

const RAW_VEHICLES: RawTuple[] = [
  // 1. Automóviles y camionetas (25)
  ['microcoche', 'Microcoche', 'cars', 'car', 'micro', 1.48, 1.46, 2.65, 720, 105, 0x38bdf8, 0x0f172a],
  ['subcompacto', 'Subcompacto', 'cars', 'car', 'hatch', 1.72, 1.48, 3.7, 1040, 145, 0x10b981, 0x1e293b],
  ['hatchback', 'Hatchback', 'cars', 'car', 'hatch', 1.82, 1.46, 4.15, 1260, 165, 0xf59e0b, 0x111827],
  ['sedan', 'Sedán', 'cars', 'car', 'sedan', 1.92, 1.4, 4.45, 1480, 180, 0xe11d48, 0x1e293b],
  ['familiar', 'Familiar (Station Wagon)', 'cars', 'car', 'wagon', 1.9, 1.48, 4.78, 1650, 175, 0x64748b, 0x0f172a],
  ['coupe', 'Coupé', 'cars', 'car', 'coupe', 1.92, 1.34, 4.5, 1440, 205, 0xef4444, 0x09090b],
  ['descapotable', 'Descapotable (Cabriolet)', 'cars', 'car', 'convertible', 1.9, 1.24, 4.42, 1460, 195, 0xec4899, 0xf8fafc],
  ['roadster', 'Roadster', 'cars', 'car', 'convertible', 1.86, 1.15, 4.1, 1180, 215, 0xf97316, 0x18181b],
  ['suv', 'SUV', 'cars', 'car', 'suv', 2.04, 1.78, 4.82, 2150, 165, 0x334155, 0xe2e8f0],
  ['crossover', 'Crossover', 'cars', 'car', 'suv', 1.92, 1.62, 4.45, 1680, 170, 0x0ea5e9, 0x1e293b],
  ['todoterreno', 'Todoterreno (4x4)', 'cars', 'car', 'suv', 2.06, 1.88, 4.65, 2280, 155, 0x4d7c0f, 0x111827],
  ['pickup', 'Pick-up', 'cars', 'car', 'pickup', 2.06, 1.82, 5.35, 2320, 160, 0xb91c1c, 0x1e293b],
  ['monovolumen', 'Monovolumen (Minivan)', 'cars', 'car', 'van', 1.98, 1.78, 4.95, 1980, 155, 0x94a3b8, 0x0f172a],
  ['van', 'Furgoneta (Van)', 'cars', 'car', 'van', 2.08, 2.24, 5.1, 2400, 145, 0x0284c7, 0xf8fafc],
  ['deportivo', 'Deportivo', 'cars', 'car', 'coupe', 1.98, 1.26, 4.55, 1380, 235, 0xfacc15, 0x111827],
  ['superdeportivo', 'Superdeportivo', 'cars', 'car', 'supercar', 2.06, 1.14, 4.62, 1340, 275, 0xdc2626, 0x09090b],
  ['hiperdeportivo', 'Hiperdeportivo', 'cars', 'car', 'supercar', 2.1, 1.1, 4.72, 1280, 315, 0x8b5cf6, 0x18181b],
  ['gran_turismo', 'Gran Turismo (GT)', 'cars', 'car', 'coupe', 1.98, 1.32, 4.82, 1690, 250, 0x0f766e, 0xe2e8f0],
  ['muscle_car', 'Muscle Car', 'cars', 'car', 'muscle', 2.02, 1.36, 4.86, 1740, 230, 0xea580c, 0x09090b],
  ['limusina', 'Limusina', 'cars', 'car', 'limo', 2.02, 1.48, 7.6, 2950, 150, 0x111827, 0xe2e8f0],
  ['autocaravana', 'Autocaravana (Camper)', 'cars', 'heavy', 'camper', 2.34, 2.85, 6.8, 4200, 125, 0xf8fafc, 0x0284c7],
  ['kei_car', 'Kei Car', 'cars', 'car', 'micro', 1.48, 1.66, 3.35, 860, 120, 0x22c55e, 0xf8fafc],
  ['buggy', 'Buggy', 'cars', 'car', 'buggy', 1.88, 1.38, 3.35, 720, 155, 0xf97316, 0x1e293b],
  ['carro_golf', 'Carro de golf', 'cars', 'car', 'golf_cart', 1.24, 1.72, 2.45, 420, 48, 0xf8fafc, 0x15803d],
  ['go_kart', 'Go-Kart', 'cars', 'car', 'kart', 1.32, 0.72, 1.95, 190, 115, 0xdc2626, 0xfacc15],
  ['monster_truck', 'Monster Truck 4x4', 'cars', 'car', 'monster_truck', 3.1, 2.85, 5.4, 4800, 165, 0x2563eb, 0xfacc15],
  ['formula_1', 'Fórmula 1 (Monoplaza)', 'cars', 'car', 'formula1', 2.02, 0.98, 5.1, 798, 340, 0xdc2626, 0x111827],

  // 2. Motocicletas y vehículos ligeros de motor (13)
  ['moto_deportiva', 'Motocicleta deportiva', 'motos', 'moto', 'moto_sport', 0.72, 1.12, 2.05, 205, 240, 0xdc2626, 0x111827],
  ['moto_naked', 'Motocicleta Naked', 'motos', 'moto', 'moto_sport', 0.76, 1.1, 2.02, 195, 205, 0x3b82f6, 0x0f172a],
  ['cruiser_chopper', 'Cruiser (Chopper)', 'motos', 'moto', 'chopper', 0.84, 1.15, 2.42, 295, 165, 0x18181b, 0xe2e8f0],
  ['doble_proposito', 'Doble propósito (Adventure)', 'motos', 'moto', 'moto_dirt', 0.86, 1.34, 2.22, 235, 180, 0xf59e0b, 0x1e293b],
  ['motocross', 'Motocross', 'motos', 'moto', 'moto_dirt', 0.78, 1.24, 2.12, 115, 130, 0x22c55e, 0x111827],
  ['enduro', 'Enduro', 'motos', 'moto', 'moto_dirt', 0.8, 1.26, 2.16, 128, 138, 0xea580c, 0x0f172a],
  ['touring', 'Touring', 'motos', 'moto', 'moto_sport', 0.94, 1.38, 2.52, 385, 190, 0x475569, 0xe2e8f0],
  ['scooter_moto', 'Scooter', 'motos', 'moto', 'scooter_moto', 0.7, 1.14, 1.85, 135, 95, 0x06b6d4, 0xf8fafc],
  ['ciclomotor', 'Ciclomotor', 'motos', 'moto', 'scooter_moto', 0.64, 1.08, 1.72, 85, 62, 0xfacc15, 0x1e293b],
  ['tuktuk', 'Motocarro (Tuk-tuk)', 'motos', 'car', 'tuktuk', 1.38, 1.76, 2.75, 480, 75, 0x16a34a, 0xfacc15],
  ['cuatrimoto_atv', 'Cuatrimoto (ATV)', 'motos', 'car', 'quad', 1.26, 1.18, 2.15, 340, 105, 0xb91c1c, 0x111827],
  ['utv', 'UTV (Side-by-Side)', 'motos', 'car', 'utv', 1.68, 1.76, 3.05, 680, 122, 0xf97316, 0x0f172a],
  ['moto_nieve', 'Moto de nieve (Snowmobile)', 'motos', 'car', 'snowmobile', 1.22, 1.24, 2.95, 290, 148, 0x0ea5e9, 0x09090b],

  // 3. Transporte pesado, pasajeros y carga (20)
  ['autobus_urbano', 'Autobús urbano', 'heavy', 'heavy', 'bus', 2.55, 3.15, 11.4, 13500, 95, 0x0284c7, 0xf8fafc],
  ['autocar', 'Autocar (Autobús foráneo)', 'heavy', 'heavy', 'bus', 2.58, 3.55, 12.6, 16500, 120, 0xe2e8f0, 0x1d4ed8],
  ['autobus_articulado', 'Autobús articulado', 'heavy', 'heavy', 'articulated_bus', 2.55, 3.15, 16.5, 21000, 88, 0xdc2626, 0xf8fafc],
  ['autobus_dos_pisos', 'Autobús de dos pisos', 'heavy', 'heavy', 'double_bus', 2.55, 4.35, 11.2, 17500, 90, 0xb91c1c, 0xfef08a],
  ['microbus', 'Microbús', 'heavy', 'heavy', 'bus', 2.25, 2.68, 7.2, 5800, 110, 0x16a34a, 0xf8fafc],
  ['trolebus', 'Trolebús', 'heavy', 'heavy', 'trolleybus', 2.55, 3.25, 11.6, 14200, 92, 0x2563eb, 0xfacc15],
  ['camion_ligero', 'Camión ligero (Rabón)', 'heavy', 'heavy', 'box_truck', 2.38, 2.9, 6.8, 5400, 122, 0xf59e0b, 0xf1f5f9],
  ['truck', 'Camión pesado (Torton)', 'heavy', 'heavy', 'box_truck', 2.54, 3.35, 9.2, 11800, 112, 0xea580c, 0xe2e8f0],
  ['tractocamion', 'Tractocamión (Tráiler)', 'heavy', 'heavy', 'semi', 2.58, 3.85, 14.4, 24000, 118, 0xdc2626, 0xf8fafc],
  ['camion_volteo', 'Camión de volteo', 'heavy', 'heavy', 'dump_truck', 2.55, 3.25, 8.2, 14500, 98, 0xeab308, 0x1e293b],
  ['revolvedora', 'Revolvedora de concreto', 'heavy', 'heavy', 'mixer', 2.55, 3.65, 8.6, 16800, 92, 0xf8fafc, 0xf97316],
  ['pipa_cisterna', 'Pipa (Cisterna)', 'heavy', 'heavy', 'tanker', 2.55, 3.45, 10.4, 18500, 105, 0x94a3b8, 0x0284c7],
  ['camion_madrina', 'Camión madrina', 'heavy', 'heavy', 'car_carrier', 2.58, 3.9, 14.8, 22000, 105, 0x0f766e, 0xe2e8f0],
  ['grua_arrastre', 'Grúa de arrastre', 'heavy', 'heavy', 'tow_truck', 2.48, 2.95, 7.6, 7800, 115, 0xfacc15, 0x111827],
  ['recolector_basura', 'Camión recolector de basura', 'heavy', 'heavy', 'garbage_truck', 2.54, 3.35, 8.8, 15200, 92, 0x15803d, 0xf8fafc],
  ['ambulancia', 'Ambulancia', 'heavy', 'heavy', 'ambulance', 2.22, 2.58, 5.8, 3600, 155, 0xf8fafc, 0xef4444],
  ['bomberos', 'Camión de bomberos', 'heavy', 'heavy', 'fire_truck', 2.55, 3.35, 9.6, 15800, 128, 0xdc2626, 0xf8fafc],
  ['patrulla', 'Patrulla', 'heavy', 'car', 'police', 1.96, 1.52, 4.7, 1780, 210, 0x0f172a, 0xf8fafc],
  ['vehiculo_blindado', 'Vehículo blindado', 'heavy', 'heavy', 'armored', 2.52, 2.65, 6.4, 12500, 125, 0x334155, 0x0f172a],
  ['tanque_guerra', 'Tanque de guerra', 'heavy', 'heavy', 'tank', 3.45, 2.65, 7.9, 58000, 74, 0x4d7c0f, 0x1e293b],

  // 4. Maquinaria de construcción, minería y agricultura (12)
  ['camion_minero', 'Camión minero (Dumper)', 'machinery', 'machinery', 'mining_dumper', 4.3, 4.4, 9.4, 65000, 62, 0xfacc15, 0x111827],
  ['cargador_frontal', 'Cargador frontal (Payloader)', 'machinery', 'machinery', 'loader', 2.75, 3.35, 7.4, 17500, 52, 0xeab308, 0x1e293b],
  ['excavadora', 'Excavadora', 'machinery', 'machinery', 'excavator', 2.85, 3.4, 7.8, 22500, 28, 0xf59e0b, 0x111827],
  ['retroexcavadora', 'Retroexcavadora', 'machinery', 'machinery', 'loader', 2.38, 3.15, 6.4, 8600, 48, 0xeab308, 0x0f172a],
  ['motoniveladora', 'Motoniveladora', 'machinery', 'machinery', 'grader', 2.52, 3.25, 8.9, 15400, 52, 0xfacc15, 0x1e293b],
  ['aplanadora', 'Aplanadora (Compactadora)', 'machinery', 'machinery', 'roller', 2.25, 2.9, 5.6, 11200, 32, 0xf97316, 0x111827],
  ['bulldozer', 'Bulldozer', 'machinery', 'machinery', 'bulldozer', 3.2, 3.1, 6.2, 29000, 26, 0xeab308, 0x1e293b],
  ['montacargas', 'Montacargas', 'machinery', 'machinery', 'forklift', 1.32, 2.25, 3.15, 3600, 38, 0xf97316, 0x111827],
  ['grua_telescopica', 'Grúa telescópica', 'machinery', 'machinery', 'crane', 2.7, 3.75, 11.4, 38000, 78, 0xeab308, 0xdc2626],
  ['tractor_agricola', 'Tractor agrícola', 'machinery', 'machinery', 'tractor', 2.25, 2.85, 4.45, 5200, 56, 0x16a34a, 0xfacc15],
  ['cosechadora', 'Cosechadora', 'machinery', 'machinery', 'harvester', 3.45, 3.75, 7.6, 14800, 40, 0x15803d, 0xfacc15],
  ['fumigadora', 'Fumigadora autopropulsada', 'machinery', 'machinery', 'sprayer', 2.85, 3.65, 6.8, 9200, 62, 0x0284c7, 0xf8fafc],

  // 5. Bicicletas y micromovilidad (29)
  ['bici_ruta', 'Bicicleta de ruta', 'micromobility', 'micromobility', 'bicycle', 0.48, 1.02, 1.78, 72, 74, 0xef4444, 0x0f172a],
  ['bike', 'Bicicleta de montaña (MTB)', 'micromobility', 'micromobility', 'bicycle', 0.62, 1.06, 1.84, 82, 66, 0x22c55e, 0x111827],
  ['bici_urbana', 'Bicicleta urbana', 'micromobility', 'micromobility', 'bicycle', 0.56, 1.08, 1.82, 84, 54, 0x0ea5e9, 0x1e293b],
  ['bici_hibrida', 'Bicicleta híbrida', 'micromobility', 'micromobility', 'bicycle', 0.58, 1.06, 1.82, 80, 60, 0x14b8a6, 0x0f172a],
  ['bici_gravel', 'Bicicleta Gravel', 'micromobility', 'micromobility', 'bicycle', 0.54, 1.04, 1.8, 78, 66, 0xb45309, 0x111827],
  ['bici_bmx', 'Bicicleta BMX', 'micromobility', 'micromobility', 'bicycle', 0.64, 0.94, 1.48, 76, 52, 0xf97316, 0x18181b],
  ['bici_plegable', 'Bicicleta plegable', 'micromobility', 'micromobility', 'bicycle', 0.52, 0.98, 1.44, 77, 46, 0x8b5cf6, 0xf8fafc],
  ['bici_fixie', 'Bicicleta Fixie', 'micromobility', 'micromobility', 'bicycle', 0.46, 1.02, 1.76, 74, 64, 0xe11d48, 0xfacc15],
  ['bici_cruiser', 'Bicicleta Cruiser', 'micromobility', 'micromobility', 'bicycle', 0.66, 1.1, 1.96, 86, 48, 0x38bdf8, 0xf8fafc],
  ['fat_bike', 'Fat Bike', 'micromobility', 'micromobility', 'bicycle', 0.7, 1.08, 1.92, 88, 56, 0x334155, 0xf97316],
  ['bici_carga', 'Bicicleta de carga', 'micromobility', 'micromobility', 'cargo_bike', 0.78, 1.08, 2.45, 115, 45, 0xf59e0b, 0x1e293b],
  ['bici_tandem', 'Bicicleta tándem', 'micromobility', 'micromobility', 'tandem_bike', 0.58, 1.06, 2.48, 142, 62, 0x2563eb, 0xf8fafc],
  ['bici_reclinada', 'Bicicleta reclinada', 'micromobility', 'micromobility', 'bicycle', 0.6, 0.82, 2.15, 84, 72, 0xeab308, 0x111827],
  ['e_bike', 'Bicicleta eléctrica (E-Bike)', 'micromobility', 'micromobility', 'bicycle', 0.62, 1.08, 1.88, 95, 76, 0x10b981, 0x0f172a],
  ['triciclo', 'Triciclo', 'micromobility', 'micromobility', 'tricycle', 0.88, 1.04, 1.82, 92, 42, 0xdc2626, 0xfacc15],
  ['skateboard', 'Skateboard', 'micromobility', 'micromobility', 'skateboard', 0.24, 0.22, 0.84, 68, 48, 0xf97316, 0x111827],
  ['longboard', 'Longboard', 'micromobility', 'micromobility', 'skateboard', 0.26, 0.22, 1.15, 70, 68, 0x0ea5e9, 0x0f172a],
  ['penny_cruiser', 'Cruiser (Penny)', 'micromobility', 'micromobility', 'skateboard', 0.2, 0.2, 0.68, 66, 44, 0xec4899, 0xfef08a],
  ['surfskate', 'Surfskate', 'micromobility', 'micromobility', 'skateboard', 0.26, 0.24, 0.88, 68, 46, 0x14b8a6, 0xf8fafc],
  ['mountainboard', 'Mountainboard', 'micromobility', 'micromobility', 'skateboard', 0.42, 0.3, 1.08, 76, 62, 0x4d7c0f, 0xf97316],
  ['monopatin', 'Monopatín (Scooter)', 'micromobility', 'micromobility', 'kick_scooter', 0.44, 0.96, 0.85, 68, 42, 0x3b82f6, 0xe2e8f0],
  ['e_scooter', 'Monopatín eléctrico (E-Scooter)', 'micromobility', 'micromobility', 'kick_scooter', 0.48, 1.14, 1.12, 82, 68, 0x1e293b, 0x22c55e],
  ['patines_linea', 'Patines en línea', 'micromobility', 'micromobility', 'skates', 0.36, 0.34, 0.56, 68, 52, 0x6366f1, 0x0f172a],
  ['patines_quad', 'Patines tradicionales (Quad)', 'micromobility', 'micromobility', 'skates', 0.38, 0.34, 0.52, 68, 44, 0xf43f5e, 0xf8fafc],
  ['monociclo', 'Monociclo', 'micromobility', 'micromobility', 'unicycle', 0.42, 0.92, 0.58, 70, 38, 0xf59e0b, 0x111827],
  ['euc', 'Monociclo eléctrico (EUC)', 'micromobility', 'micromobility', 'unicycle', 0.44, 0.68, 0.56, 86, 86, 0x0f172a, 0x38bdf8],
  ['onewheel', 'Onewheel', 'micromobility', 'micromobility', 'onewheel', 0.3, 0.34, 0.82, 78, 54, 0x0284c7, 0x111827],
  ['hoverboard', 'Hoverboard', 'micromobility', 'micromobility', 'hoverboard', 0.64, 0.24, 0.3, 76, 36, 0x8b5cf6, 0x06b6d4],
  ['segway', 'Segway', 'micromobility', 'micromobility', 'segway', 0.68, 1.24, 0.64, 108, 44, 0xe2e8f0, 0x0f172a],

  // 6. Vehículos ferroviarios (9)
  ['tren_pasajeros', 'Tren de pasajeros', 'rail', 'rail', 'train', 3.05, 3.85, 16.5, 48000, 155, 0x0284c7, 0xf8fafc],
  ['tren_carga', 'Tren de carga', 'rail', 'rail', 'freight_train', 3.1, 4.0, 16.8, 82000, 118, 0xb91c1c, 0x1e293b],
  ['tren_bala', 'Tren de alta velocidad (Tren bala)', 'rail', 'rail', 'bullet_train', 3.05, 3.65, 17.5, 52000, 290, 0xf8fafc, 0x2563eb],
  ['metro', 'Metro (Subterráneo)', 'rail', 'rail', 'train', 2.85, 3.55, 14.8, 36000, 112, 0xf97316, 0xe2e8f0],
  ['tranvia', 'Tranvía', 'rail', 'rail', 'tram', 2.55, 3.45, 13.4, 26000, 92, 0x16a34a, 0xfef08a],
  ['tren_ligero', 'Tren ligero', 'rail', 'rail', 'tram', 2.65, 3.55, 14.5, 30000, 105, 0x0ea5e9, 0xf8fafc],
  ['monorriel', 'Monorriel', 'rail', 'rail', 'monorail', 2.68, 3.4, 14.2, 24000, 128, 0xe2e8f0, 0xe11d48],
  ['locomotora', 'Locomotora', 'rail', 'rail', 'locomotive', 3.1, 4.15, 14.6, 115000, 132, 0xfacc15, 0x111827],
  ['funicular', 'Funicular', 'rail', 'rail', 'funicular', 2.6, 3.3, 9.2, 16000, 68, 0xdc2626, 0xf8fafc],

  // 7. Aeronaves (Aire y espacio) (27)
  ['avion_comercial', 'Avión comercial', 'aircraft', 'aircraft', 'airliner', 3.6, 3.6, 17.4, 38000, 320, 0xf8fafc, 0x0284c7],
  ['jumbo_747', 'Jumbo Comercial 747 (4 Motores)', 'aircraft', 'aircraft', 'jumbo_airliner', 4.6, 4.4, 21.0, 68000, 340, 0xf8fafc, 0x1d4ed8],
  ['airbus_a380', 'Superjumbo A380 (Doble Piso)', 'aircraft', 'aircraft', 'super_airliner', 5.0, 4.9, 22.8, 82000, 345, 0xf8fafc, 0xdc2626],
  ['antonov_cargo', 'Avión Carguero Gigante (6 Motores)', 'aircraft', 'aircraft', 'giant_cargo', 5.2, 4.7, 22.2, 92000, 295, 0xe2e8f0, 0x0284c7],
  ['concorde', 'Avión Supersónico Concorde', 'aircraft', 'aircraft', 'supersonic', 3.4, 2.9, 18.8, 44000, 420, 0xf8fafc, 0xef4444],
  ['avion_privado', 'Avión privado (Jet ejecutivo)', 'aircraft', 'aircraft', 'jet_exec', 2.2, 2.25, 10.6, 8500, 295, 0xf8fafc, 0x1e293b],
  ['plane', 'Avioneta', 'aircraft', 'aircraft', 'prop_plane', 2.5, 1.9, 7.4, 2400, 215, 0xf8fafc, 0x0284c7],
  ['avion_carga', 'Avión de carga', 'aircraft', 'aircraft', 'cargo_plane', 3.6, 3.6, 16.4, 46000, 270, 0x64748b, 0x0f172a],
  ['avion_caza', 'Avión caza (Combate)', 'aircraft', 'aircraft', 'fighter', 2.4, 1.95, 10.8, 9200, 360, 0x475569, 0xf97316],
  ['avion_bombardero', 'Avión bombardero', 'aircraft', 'aircraft', 'bomber', 3.8, 2.5, 14.8, 36000, 305, 0x1e293b, 0x09090b],
  ['avion_militar', 'Avión de transporte militar', 'aircraft', 'aircraft', 'cargo_plane', 3.6, 3.5, 15.6, 42000, 255, 0x4d7c0f, 0x1e293b],
  ['hidroavion', 'Hidroavión', 'aircraft', 'aircraft', 'seaplane', 2.5, 2.45, 8.2, 2800, 195, 0xfacc15, 0x0284c7],
  ['planeador', 'Planeador', 'aircraft', 'aircraft', 'glider', 1.4, 1.35, 6.8, 420, 165, 0xf8fafc, 0xef4444],
  ['ultraligero', 'Ultraligero', 'aircraft', 'aircraft', 'prop_plane', 1.6, 1.65, 5.2, 310, 135, 0xf97316, 0x111827],
  ['helicoptero_civil', 'Helicóptero civil', 'aircraft', 'aircraft', 'heli', 2.2, 2.7, 7.8, 2600, 210, 0x0284c7, 0xf8fafc],
  ['helicoptero_rescate', 'Helicóptero de rescate', 'aircraft', 'aircraft', 'heli', 2.4, 2.85, 8.6, 3900, 225, 0xef4444, 0xf8fafc],
  ['helicoptero_ataque', 'Helicóptero militar de ataque', 'aircraft', 'aircraft', 'attack_heli', 2.15, 2.75, 9.2, 5200, 245, 0x365314, 0x111827],
  ['autogiro', 'Autogiro', 'aircraft', 'aircraft', 'heli', 1.55, 2.25, 4.5, 460, 155, 0xeab308, 0x1e293b],
  ['dron', 'Dron', 'aircraft', 'aircraft', 'drone', 2.2, 0.72, 2.2, 48, 125, 0x1e293b, 0x38bdf8],
  ['globo_aerostatico', 'Globo aerostático', 'aircraft', 'aircraft', 'balloon', 3.8, 6.4, 3.8, 950, 58, 0xef4444, 0xfacc15],
  ['dirigible', 'Dirigible (Zepelín)', 'aircraft', 'aircraft', 'zeppelin', 4.2, 4.6, 13.8, 4800, 96, 0xe2e8f0, 0x2563eb],
  ['parapente', 'Parapente', 'aircraft', 'aircraft', 'paraglider', 3.6, 3.1, 2.1, 95, 76, 0x10b981, 0xfacc15],
  ['ala_delta', 'Ala delta', 'aircraft', 'aircraft', 'hang_glider', 4.4, 1.3, 2.9, 105, 94, 0xf97316, 0xf8fafc],
  ['cohete_espacial', 'Cohete espacial', 'aircraft', 'aircraft', 'rocket', 2.4, 8.8, 2.4, 28000, 380, 0xf8fafc, 0xdc2626],
  ['transbordador', 'Transbordador espacial', 'aircraft', 'aircraft', 'shuttle', 3.4, 2.9, 12.6, 36000, 360, 0xf8fafc, 0x111827],
  ['capsula_espacial', 'Cápsula espacial', 'aircraft', 'aircraft', 'capsule', 2.8, 2.8, 2.8, 4200, 220, 0xe2e8f0, 0x18181b],
  ['rover_planetario', 'Rover planetario', 'aircraft', 'car', 'rover', 2.2, 1.65, 2.85, 980, 46, 0xe2e8f0, 0xf59e0b],

  // 8. Embarcaciones (Agua) (28)
  ['bote_remos', 'Bote de remos', 'boats', 'boat', 'rowboat', 1.45, 0.72, 4.1, 140, 28, 0xb45309, 0xf8fafc],
  ['lancha_rapida', 'Lancha rápida', 'boats', 'boat', 'speedboat', 2.25, 1.15, 6.4, 1350, 128, 0xef4444, 0xf8fafc],
  ['lancha_motora', 'Lancha motora', 'boats', 'boat', 'speedboat', 2.35, 1.32, 6.8, 1750, 96, 0x0284c7, 0xf8fafc],
  ['jet_ski', 'Moto acuática (Jet Ski)', 'boats', 'boat', 'jetski', 1.22, 1.04, 3.05, 360, 114, 0xfacc15, 0x111827],
  ['velero', 'Velero', 'boats', 'boat', 'sailboat', 2.65, 5.4, 8.8, 3600, 52, 0xf8fafc, 0x0ea5e9],
  ['catamaran', 'Catamarán', 'boats', 'boat', 'catamaran', 3.65, 4.8, 8.6, 3200, 68, 0xf8fafc, 0xf97316],
  ['trimaran', 'Trimarán', 'boats', 'boat', 'catamaran', 4.1, 5.0, 9.2, 2900, 78, 0xe2e8f0, 0x16a34a],
  ['yate', 'Yate', 'boats', 'boat', 'yacht', 3.4, 2.65, 11.4, 14000, 76, 0xf8fafc, 0x1e293b],
  ['megayate', 'Megayate', 'boats', 'boat', 'yacht', 4.2, 3.6, 15.8, 38000, 66, 0xf8fafc, 0x0284c7],
  ['crucero', 'Crucero', 'boats', 'boat', 'cruise', 4.8, 5.4, 18.0, 75000, 56, 0xf8fafc, 0x1d4ed8],
  ['ferry', 'Transbordador (Ferry)', 'boats', 'boat', 'ferry', 4.4, 3.6, 14.8, 42000, 52, 0xf97316, 0xf8fafc],
  ['portacontenedores', 'Buque portacontenedores', 'boats', 'boat', 'cargo_ship', 4.8, 4.2, 18.2, 85000, 48, 0xb91c1c, 0x0284c7],
  ['buque_petrolero', 'Buque petrolero', 'boats', 'boat', 'tanker_ship', 4.6, 3.2, 18.0, 90000, 44, 0x991b1b, 0x111827],
  ['buque_granelero', 'Buque graneleros', 'boats', 'boat', 'tanker_ship', 4.5, 3.3, 17.4, 78000, 45, 0x475569, 0x991b1b],
  ['rompehielos', 'Buque rompehielos', 'boats', 'boat', 'tugboat', 4.0, 3.4, 13.6, 48000, 54, 0xea580c, 0xf8fafc],
  ['remolcador', 'Remolcador', 'boats', 'boat', 'tugboat', 3.1, 2.95, 8.6, 18500, 48, 0xdc2626, 0x1e293b],
  ['pesquero', 'Barco pesquero', 'boats', 'boat', 'tugboat', 2.85, 2.6, 9.2, 12500, 44, 0x0284c7, 0xf8fafc],
  ['portaaviones', 'Portaaviones', 'boats', 'boat', 'carrier', 5.6, 3.8, 19.5, 95000, 62, 0x64748b, 0x1e293b],
  ['destructor', 'Destructor', 'boats', 'boat', 'warship', 3.5, 3.4, 15.4, 46000, 74, 0x64748b, 0x334155],
  ['fragata', 'Fragata', 'boats', 'boat', 'warship', 3.2, 3.1, 13.8, 34000, 68, 0x64748b, 0x475569],
  ['corbeta', 'Corbeta', 'boats', 'boat', 'warship', 2.9, 2.75, 11.4, 21000, 72, 0x64748b, 0x1e293b],
  ['submarino', 'Submarino', 'boats', 'boat', 'submarine', 2.6, 2.4, 14.5, 44000, 62, 0x1e293b, 0x09090b],
  ['batiscafo', 'Batiscafo', 'boats', 'boat', 'submarine', 2.0, 1.9, 5.4, 11000, 38, 0xfacc15, 0x1e293b],
  ['hovercraft', 'Aerodeslizador (Hovercraft)', 'boats', 'boat', 'hovercraft', 3.2, 1.9, 6.8, 4200, 96, 0x16a34a, 0x111827],
  ['kayak', 'Kayak', 'boats', 'boat', 'kayak', 0.78, 0.45, 3.8, 85, 34, 0xf97316, 0x1e293b],
  ['canoa', 'Canoa', 'boats', 'boat', 'kayak', 0.92, 0.52, 4.4, 105, 32, 0x15803d, 0xb45309],
  ['gondola', 'Góndola', 'boats', 'boat', 'rowboat', 1.25, 0.72, 6.2, 420, 26, 0x111827, 0xeab308],
  ['balsa', 'Balsa', 'boats', 'boat', 'rowboat', 2.2, 0.42, 3.8, 260, 24, 0xb45309, 0x78350f],
];

export const VEHICLE_CATALOG: VehicleSpec[] = RAW_VEHICLES.map(
  ([id, name, category, archetype, shapeKind, w, h, l, massKg, maxSpeedKmh, color, accentColor]) => ({
    id,
    name,
    category,
    archetype,
    shapeKind,
    w,
    h,
    l,
    massKg,
    maxSpeedKmh,
    accelPower:
      archetype === 'aircraft'
        ? 30
        : archetype === 'rail'
        ? 22
        : archetype === 'boat'
        ? 20
        : Math.max(4, Math.min(28, maxSpeedKmh / 10)),
    color,
    accentColor: accentColor ?? 0x1e293b,
  })
);

const SPEC_MAP = new Map<string, VehicleSpec>(VEHICLE_CATALOG.map((v) => [v.id, v]));

export function getVehicleSpec(id: string): VehicleSpec {
  const direct = SPEC_MAP.get(id);
  if (direct) return direct;
  if (id === 'truck') return SPEC_MAP.get('truck')!;
  if (id === 'van') return SPEC_MAP.get('van')!;
  if (id === 'plane') return SPEC_MAP.get('plane')!;
  if (id === 'bike') return SPEC_MAP.get('bike')!;
  return SPEC_MAP.get('sedan')!;
}
