import { ScenarioDefinition, ScenarioId } from '../types/simulation';

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: 'car',
    title: 'Choque Frontal en Auto',
    subtitle: 'Vehículo de pruebas contra barrera',
    category: 'Automotriz',
    imageUrl: '/src/assets/images/scenario_car_crash_1796254616102.jpg',
    description:
      'Evalúa la deformación de carrocería, eyección por parabrisas y eficacia del cinturón con airbag a distintas velocidades.',
    safetyInsightOn:
      'El cinturón y el airbag distribuyeron la desaceleración en el torso, reduciendo drásticamente el pico de fuerzas G en la cabeza.',
    safetyInsightOff:
      'Sin cinturón de seguridad, la inercia proyectó al maniquí hacia adelante contra el parabrisas y el obstáculo.',
    actionLabel: 'Eyectar Maniquí',
    defaultParams: {
      speed: 95,
      angle: 0,
      gravity: 9.8,
      safetyPrimary: true,
      safetySecondary: true,
      variant: 'barrier',
    },
    sliders: [
      { key: 'speed', label: 'Velocidad del vehículo', unit: 'km/h', min: 35, max: 180, step: 5 },
      { key: 'angle', label: 'Inclinación de rampa previa', unit: '°', min: 0, max: 25, step: 1 },
      { key: 'gravity', label: 'Gravedad', unit: 'm/s²', min: 3.0, max: 20.0, step: 0.2 },
    ],
    toggles: [
      {
        key: 'safetyPrimary',
        label: 'Cinturón de Seguridad',
        onLabel: 'Abrochado',
        offLabel: 'Sin Cinturón',
      },
      {
        key: 'safetySecondary',
        label: 'Airbag Frontal',
        onLabel: 'Activo',
        offLabel: 'Desactivado',
      },
    ],
    variants: {
      label: 'Escenario de impacto',
      options: [
        { id: 'barrier', label: 'Muro de Hormigón' },
        { id: 'crates', label: 'Pila de Cajas' },
        { id: 'oncoming', label: 'Choque Frontal Doble' },
      ],
    },
  },
  {
    id: 'plane',
    title: 'Accidente Aéreo en Pista',
    subtitle: 'Aterrizaje de emergencia y derrape',
    category: 'Aeronáutica',
    imageUrl: '/src/assets/images/scenario_plane_crash_1796254616245.jpg',
    description:
      'Simula un aterrizaje forzoso en pista húmeda con fallo de tren de aterrizaje, pérdida de sustentación y colisión final.',
    safetyInsightOn:
      'Con el tren desplegado, la absorción hidráulica mantuvo estable el fuselaje durante la toma de contacto.',
    safetyInsightOff:
      'Sin tren de aterrizaje, el fuselaje impactó directamente contra la pista generando chispas y desaceleración brusca.',
    actionLabel: 'Eyectar Cabina',
    defaultParams: {
      speed: 210,
      angle: -10,
      gravity: 9.8,
      safetyPrimary: false,
      safetySecondary: true,
      variant: 'runway_wall',
    },
    sliders: [
      { key: 'speed', label: 'Velocidad aérea', unit: 'km/h', min: 110, max: 320, step: 10 },
      { key: 'angle', label: 'Ángulo de descenso', unit: '°', min: -28, max: 4, step: 1 },
      { key: 'gravity', label: 'Gravedad', unit: 'm/s²', min: 4.0, max: 18.0, step: 0.2 },
    ],
    toggles: [
      {
        key: 'safetyPrimary',
        label: 'Tren de Aterrizaje',
        onLabel: 'Desplegado',
        offLabel: 'Retraído',
      },
      {
        key: 'safetySecondary',
        label: 'Arnés de Piloto',
        onLabel: 'Sujeto',
        offLabel: 'Suelto',
      },
    ],
    variants: {
      label: 'Condición de pista',
      options: [
        { id: 'runway_wall', label: 'Barrera de Fin de Pista' },
        { id: 'crates', label: 'Contenedores en Pista' },
        { id: 'clear', label: 'Pista Larga Abierta' },
      ],
    },
  },
  {
    id: 'bike',
    title: 'Accidente en Bicicleta',
    subtitle: 'Rampa de pruebas y obstáculo urbano',
    category: 'Ciclismo',
    imageUrl: '/src/assets/images/scenario_bike_crash_1796254617844.jpg',
    description:
      'Lanza al ciclista a alta velocidad contra bordillos, rampas o vehículos estacionados para analizar la proyección por el manillar.',
    safetyInsightOn:
      'El casco absorbió gran parte de la energía cinética craneal al salir proyectado sobre el manillar.',
    safetyInsightOff:
      'La ausencia de casco dejó expuesta la cabeza del maniquí al impacto directo contra el asfalto y obstáculos.',
    actionLabel: 'Soltar Manillar',
    defaultParams: {
      speed: 48,
      angle: 16,
      gravity: 9.8,
      safetyPrimary: true,
      safetySecondary: false,
      variant: 'curb',
    },
    sliders: [
      { key: 'speed', label: 'Velocidad de pedaleo', unit: 'km/h', min: 18, max: 80, step: 2 },
      { key: 'angle', label: 'Ángulo de rampa', unit: '°', min: 0, max: 42, step: 2 },
      { key: 'gravity', label: 'Gravedad', unit: 'm/s²', min: 3.0, max: 20.0, step: 0.2 },
    ],
    toggles: [
      {
        key: 'safetyPrimary',
        label: 'Casco Protector',
        onLabel: 'Con Casco',
        offLabel: 'Sin Casco',
      },
      {
        key: 'safetySecondary',
        label: 'Freno Delantero Brusco',
        onLabel: 'Bloqueado',
        offLabel: 'Libre',
      },
    ],
    variants: {
      label: 'Obstáculo en ruta',
      options: [
        { id: 'curb', label: 'Bordillo + Muro' },
        { id: 'parked_car', label: 'Auto Estacionado' },
        { id: 'double_ramp', label: 'Salto sobre Cajas' },
      ],
    },
  },
  {
    id: 'stairs',
    title: 'Caída por las Escaleras',
    subtitle: 'Desequilibrio en tramo de hormigón',
    category: 'Doméstico',
    imageUrl: '/src/assets/images/scenario_stair_fall_1796254616973.jpg',
    description:
      'Ajusta la fuerza y dirección del tropiezo en el rellano superior para estudiar los rebotes en cada escalón y barandilla.',
    safetyInsightOn:
      'El suelo seco permitió mayor fricción inicial, reduciendo el deslizamiento descontrolado al inicio de la caída.',
    safetyInsightOff:
      'El suelo mojado eliminó el agarre en el primer escalón, acelerando la rotación de la caída.',
    actionLabel: 'Impulso Extra',
    hasInteractiveAim: true,
    defaultParams: {
      speed: 65,
      angle: 22,
      gravity: 9.8,
      safetyPrimary: false,
      safetySecondary: true,
      variant: 'crates',
    },
    sliders: [
      { key: 'speed', label: 'Fuerza del tropiezo', unit: '%', min: 15, max: 100, step: 5 },
      { key: 'angle', label: 'Ángulo de empuje', unit: '°', min: -35, max: 55, step: 5 },
      { key: 'gravity', label: 'Gravedad', unit: 'm/s²', min: 3.0, max: 20.0, step: 0.2 },
    ],
    toggles: [
      {
        key: 'safetyPrimary',
        label: 'Superficie Antideslizante',
        onLabel: 'Seco',
        offLabel: 'Suelo Mojado',
      },
      {
        key: 'safetySecondary',
        label: 'Casco de Pruebas',
        onLabel: 'Con Casco',
        offLabel: 'Sin Casco',
      },
    ],
    variants: {
      label: 'Obstáculos al final',
      options: [
        { id: 'crates', label: 'Cajas de Madera' },
        { id: 'clear', label: 'Pared de Hormigón' },
        { id: 'mattress', label: 'Colchoneta de Seguridad' },
      ],
    },
  },
  {
    id: 'pedestrian',
    title: 'Atropello en Paso Peatonal',
    subtitle: 'Impacto urbano y distancia de frenado',
    category: 'Vial Urbano',
    imageUrl: '/src/assets/images/scenario_pedestrian_hit_1796254618001.jpg',
    description:
      'Compara la cinemática de atropello según el tipo de vehículo (sedán vs. camión) y la eficacia del frenado de emergencia.',
    safetyInsightOn:
      'El frenado de emergencia redujo la velocidad previa al contacto, disminuyendo exponencialmente la energía cinética.',
    safetyInsightOff:
      'Sin frenado previo, toda la masa y velocidad del vehículo se transfirió de inmediato al maniquí.',
    actionLabel: 'Saltar',
    defaultParams: {
      speed: 75,
      angle: 0,
      gravity: 9.8,
      safetyPrimary: false,
      safetySecondary: false,
      variant: 'sedan',
    },
    sliders: [
      { key: 'speed', label: 'Velocidad del vehículo', unit: 'km/h', min: 25, max: 150, step: 5 },
      { key: 'angle', label: 'Distancia de frenado', unit: 'm', min: 0, max: 35, step: 5 },
      { key: 'gravity', label: 'Gravedad', unit: 'm/s²', min: 3.0, max: 20.0, step: 0.2 },
    ],
    toggles: [
      {
        key: 'safetyPrimary',
        label: 'Frenado de Emergencia',
        onLabel: 'Activado',
        offLabel: 'Sin Frenar',
      },
      {
        key: 'safetySecondary',
        label: 'Salto Evasivo Automático',
        onLabel: 'Intentar Saltar',
        offLabel: 'Inmóvil',
      },
    ],
    variants: {
      label: 'Tipo de vehículo',
      options: [
        { id: 'sedan', label: 'Sedán Deportivo' },
        { id: 'van', label: 'Furgoneta' },
        { id: 'truck', label: 'Camión Pesado' },
      ],
    },
  },
  {
    id: 'scaffold',
    title: 'Caída desde Andamio',
    subtitle: 'Altura industrial y vigas estructurales',
    category: 'Construcción',
    imageUrl: '/src/assets/images/scenario_scaffold_fall_1796254618313.jpg',
    description:
      'Analiza el impacto vertical desde altura industrial atravesando plataformas y comparando superficies de caída.',
    safetyInsightOn:
      'La colchoneta de absorción deformó el tiempo de parada, reduciendo las fuerzas G pico sobre columna y cráneo.',
    safetyInsightOff:
      'El impacto directo sobre suelo rígido concentró toda la energía potencial gravitatoria en milisegundos.',
    actionLabel: 'Impulso Lateral',
    hasInteractiveAim: true,
    defaultParams: {
      speed: 45,
      angle: 10,
      gravity: 9.8,
      safetyPrimary: false,
      safetySecondary: true,
      variant: 'crates',
    },
    sliders: [
      { key: 'speed', label: 'Empuje horizontal', unit: '%', min: 0, max: 100, step: 5 },
      { key: 'angle', label: 'Ángulo de salida', unit: '°', min: -30, max: 45, step: 5 },
      { key: 'gravity', label: 'Gravedad', unit: 'm/s²', min: 3.0, max: 20.0, step: 0.2 },
    ],
    toggles: [
      {
        key: 'safetyPrimary',
        label: 'Colchoneta de Pruebas',
        onLabel: 'Instalada',
        offLabel: 'Sin Protección',
      },
      {
        key: 'safetySecondary',
        label: 'Casco de Obra',
        onLabel: 'Con Casco',
        offLabel: 'Sin Casco',
      },
    ],
    variants: {
      label: 'Altura y estructura',
      options: [
        { id: 'crates', label: 'Vigas + Cajas' },
        { id: 'high_tower', label: 'Torre Alta (14m)' },
        { id: 'beams', label: 'Obstáculos Escalonados' },
      ],
    },
  },
];

export function getScenarioById(id: ScenarioId): ScenarioDefinition {
  return SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
}
