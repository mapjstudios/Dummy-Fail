export type ScenarioId =
  | 'car'
  | 'plane'
  | 'bike'
  | 'stairs'
  | 'pedestrian'
  | 'scaffold';

export type GameScreen = 'TITLE_MENU' | 'SIMULATOR';

export type SimPhase = 'SETUP' | 'RUNNING' | 'PAUSED' | 'SUMMARY' | 'REPLAY';

export type BodyZone = 'head' | 'torso' | 'arms' | 'legs';

export interface BodyStressMap {
  head: number;   // 0 - 100+
  torso: number;  // 0 - 100+
  arms: number;   // 0 - 100+
  legs: number;   // 0 - 100+
}

export interface SimulationParams {
  speed: number;           // km/h or % force
  angle: number;           // degrees (ramp/descent/push angle)
  gravity: number;         // m/s^2 (default 9.8)
  safetyPrimary: boolean;  // seatbelt / landing gear / helmet / wet floor / emergency brake / safety pad
  safetySecondary: boolean;// airbag / jump reaction
  variant: string;         // obstacle or vehicle variant
}

export interface ScenarioSliderConfig {
  key: 'speed' | 'angle' | 'gravity';
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}

export interface ScenarioToggleConfig {
  key: 'safetyPrimary' | 'safetySecondary';
  label: string;
  onLabel: string;
  offLabel: string;
}

export interface ScenarioVariantOption {
  id: string;
  label: string;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  title: string;
  subtitle: string;
  category: string;
  imageUrl: string;
  description: string;
  safetyInsightOn: string;
  safetyInsightOff: string;
  actionLabel: string;
  hasInteractiveAim?: boolean;
  defaultParams: SimulationParams;
  sliders: ScenarioSliderConfig[];
  toggles: ScenarioToggleConfig[];
  variants: {
    label: string;
    options: ScenarioVariantOption[];
  };
}

export interface RagdollNode {
  id: string;
  x: number;
  y: number;
  oldX: number;
  oldY: number;
  radius: number;
  mass: number;
  zone: BodyZone;
  pinned?: boolean;
  stress: number;
}

export interface RagdollConstraint {
  a: number;
  b: number;
  length: number;
  stiffness: number;
  visible: boolean;
  width: number;
  color: string;
  isAngleSpring?: boolean;
  minAngle?: number;
}

export interface BoxObstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number; // radians
  kind: 'concrete' | 'ramp' | 'stair' | 'crate' | 'mattress' | 'beam' | 'curb' | 'crosswalk';
  breakable?: boolean;
  broken?: boolean;
  vx?: number;
  vy?: number;
  va?: number;
  dynamic?: boolean;
  friction?: number;
  restitution?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'smoke' | 'glass' | 'debris' | 'dust';
  rot?: number;
  vRot?: number;
}

export interface ImpactPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface TelemetryData {
  speedKmh: number;
  peakG: number;
  currentG: number;
  energyKj: number;
  score: number;
  elapsedSec: number;
  impactsCount: number;
  airbagDeployed: boolean;
  ejected: boolean;
  bodyStress: BodyStressMap;
}

export interface ReplayFrame {
  nodes: { x: number; y: number; stress: number }[];
  vehicle?: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    crumple: number;
    wheelAngle: number;
    detachedWing?: boolean;
    airbag?: boolean;
    gearDown?: boolean;
    variant?: string;
  };
  dynamicBoxes: { x: number; y: number; angle: number; broken?: boolean }[];
  cameraX: number;
  cameraY: number;
  shake: number;
  telemetry: TelemetryData;
}

export interface ScenarioRecord {
  bestScore: number;
  peakG: number;
  runs: number;
}
