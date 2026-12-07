import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Box,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  CloudFog,
  CloudLightning,
  CloudRain,
  Crosshair,
  Eye,
  HeartPulse,
  MapPin,
  Move,
  Package,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { MedicalReportModal } from './components/MedicalReportModal';
import { ObstacleGarageModal } from './components/ObstacleGarageModal';
import { VehicleGarageModal } from './components/VehicleGarageModal';
import { getVehicleSpec, VEHICLE_CATALOG } from './data/vehicleCatalog';
import { DISTRICT_PRESETS, getDistrictPreset } from './engine3d/city';
import { CityCrashEngine3D } from './engine3d/world3d';
import { crashAudio } from './engine/sound';
import {
  BodyPartTrauma,
  CameraMode,
  CameraVisualSettings,
  CargoKind,
  CrashCustomConfig,
  CustomNpcBehavior,
  CustomNpcSpawn,
  CustomObstacleKind,
  CustomObstacleSpawn,
  CustomVehicleSpawn,
  DistrictId,
  EditorEntityTarget,
  ImpactCallout,
  LiveTelemetry3D,
  MedicalReport,
  NpcContextMenuState,
  ObstaclePreset,
  PathPoint3D,
  PlacementMode,
  SavedCrashPreset,
  SpectateTargetInfo,
  WeatherType,
} from './types/simulation3d';

type DockTab = 'districts' | 'customize' | 'ai_director' | 'camera';
type CustomSubTab = 'general' | 'vehicles' | 'npcs' | 'obstacles' | 'saved';
type CameraSubTab = 'view' | 'visuals';

const WEATHER_OPTIONS: { id: WeatherType; label: string; hint: string }[] = [
  { id: 'sunny', label: 'Soleado', hint: 'Agarre 100%' },
  { id: 'rain', label: 'Lluvia', hint: 'Asfalto mojado' },
  { id: 'storm', label: 'Tormenta', hint: 'Viento y rayos' },
  { id: 'snow', label: 'Nieve', hint: 'Hielo resbaloso' },
  { id: 'fog', label: 'Niebla', hint: 'Visibilidad baja' },
];

const CARGO_OPTIONS: { id: CargoKind; label: string }[] = [
  { id: 'none', label: 'Sin Carga' },
  { id: 'crates', label: 'Cajas de Madera' },
  { id: 'barrels', label: 'Barriles Explosivos' },
  { id: 'concrete', label: 'Bloques de Hormigón' },
  { id: 'logs', label: 'Troncos Pesados' },
  { id: 'scrap_cars', label: 'Autos Chatarra' },
];

const OBSTACLE_LABELS: Record<ObstaclePreset, string> = {
  explosive_barrels: 'Barriles Explosivos',
  minefield: 'Minas de Impulso',
  speed_bumps: 'Topes Turbo',
  ramp: 'Rampa de Salto',
  traffic_jam: 'Autos Estacionados',
  crates: 'Cajas de Madera',
  none: 'Vía Despejada',
};

const CUSTOM_OBSTACLE_LABELS: Record<CustomObstacleKind, string> = {
  ramp: 'Rampa de Salto',
  mega_ramp_prop: 'Mega Rampa Gigante',
  explosive_barrel: 'Barril Explosivo',
  mine: 'Mina Turbo',
  crate: 'Caja de Madera',
  speed_bump: 'Tope Turbo',
  spike_strip: 'Trampa de Púas',
  spring_trap: 'Trampa Catapulta',
  pendulum_hammer: 'Martillo Péndulo',
  spinning_blade: 'Sierra Giratoria',
  oil_slick: 'Charco de Aceite',
  concrete_barrier: 'Barrera de Hormigón',
};

const CAMERA_OPTIONS: { id: CameraMode; label: string }[] = [
  { id: 'follow', label: 'Seguimiento GTA' },
  { id: 'cinematic', label: 'Cámara Cinemática' },
  { id: 'orbit', label: 'Órbita Libre' },
  { id: 'first_person', label: 'Primera Persona' },
];

const NPC_BEHAVIOR_OPTIONS: { id: CustomNpcBehavior; label: string }[] = [
  { id: 'still', label: 'Quieto en su lugar' },
  { id: 'follow_path', label: 'Seguir línea dibujada' },
  { id: 'patrol', label: 'Patrulla (Ida y Vuelta)' },
  { id: 'jump', label: 'Saltando' },
  { id: 'chase_player', label: 'Correr hacia ti' },
];

const VEST_COLORS: { hex: number; css: string; label: string }[] = [
  { hex: 0xf97316, css: '#f97316', label: 'Naranja' },
  { hex: 0xfacc15, css: '#facc15', label: 'Amarillo' },
  { hex: 0x0ea5e9, css: '#0ea5e9', label: 'Azul' },
  { hex: 0x10b981, css: '#10b981', label: 'Verde' },
  { hex: 0xef4444, css: '#ef4444', label: 'Rojo' },
];

function sevFill(sev: BodyPartTrauma['severity']) {
  if (sev === 'critical') return '#ef4444';
  if (sev === 'moderate') return '#f97316';
  if (sev === 'minor') return '#facc15';
  return '#10b981';
}

function getNpcBehaviorLabel(b: CustomNpcBehavior): string {
  return NPC_BEHAVIOR_OPTIONS.find((o) => o.id === b)?.label ?? b;
}

let customUidSeq = 1;

const SAVED_CRASHES_STORAGE_KEY = 'turbo_crash_3d_saved_crashes_v1';

function cloneCrashConfig(cfg: CrashCustomConfig): CrashCustomConfig {
  return JSON.parse(JSON.stringify(cfg)) as CrashCustomConfig;
}

function loadSavedCrashesFromStorage(): SavedCrashPreset[] {
  try {
    const raw = window.localStorage.getItem(SAVED_CRASHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedCrashPreset =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            item.config &&
            typeof item.config.district === 'string' &&
            typeof item.config.vehicle === 'string'
        )
    );
  } catch {
    return [];
  }
}

function persistSavedCrashesToStorage(items: SavedCrashPreset[]) {
  try {
    window.localStorage.setItem(SAVED_CRASHES_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota/private mode errors silently
  }
}

function buildAutoCrashName(cfg: CrashCustomConfig): string {
  const vehName =
    cfg.vehicle === 'pedestrian' ? 'Peatón' : getVehicleSpec(cfg.vehicle).name;
  const distName = getDistrictPreset(cfg.district).title;
  const extraCount =
    (cfg.customVehicles?.length ?? 0) +
    (cfg.customNpcs?.length ?? 0) +
    (cfg.customObstacles?.length ?? 0);
  return extraCount > 0
    ? `${vehName} (+${extraCount} extras) · ${distName}`
    : `${vehName} · ${distName}`;
}

function syncCustomUidSeqFromConfig(cfg: CrashCustomConfig) {
  const bumpFromId = (id: string) => {
    const m = /_(\d+)$/.exec(id);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= customUidSeq) {
        customUidSeq = n + 1;
      }
    }
  };
  cfg.customVehicles?.forEach((v) => bumpFromId(v.id));
  cfg.customNpcs?.forEach((n) => bumpFromId(n.id));
  cfg.customObstacles?.forEach((o) => bumpFromId(o.id));
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CityCrashEngine3D | null>(null);

  const [config, setConfig] = useState<CrashCustomConfig>({
    ...DISTRICT_PRESETS[0].defaultConfig,
    customVehicles: [],
    customNpcs: [],
    customObstacles: [],
  });
  const configRef = useRef<CrashCustomConfig>(config);
  configRef.current = config;

  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('districts');
  const [customSubTab, setCustomSubTab] = useState<CustomSubTab>('general');
  const [cameraSubTab, setCameraSubTab] = useState<CameraSubTab>('view');
  const [cameraMode, setCameraMode] = useState<CameraMode>('follow');
  const [cameraVisuals, setCameraVisuals] = useState<CameraVisualSettings>({
    exposure: 0.86,
    fov: 56,
    bloom: 0.11,
    followDistance: 1.0,
    cameraShake: true,
  });
  const [timeScale, setTimeScale] = useState(1.0);
  const [muted, setMuted] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [gameStarted, setGameStarted] = useState<boolean>(false);
  const [callouts, setCallouts] = useState<ImpactCallout[]>([]);

  // AI Crash Director state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiElapsedSec, setAiElapsedSec] = useState(0);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<{ text: string; durationMs: number } | null>(null);
  const [aiAutoLaunch, setAiAutoLaunch] = useState(true);

  // Modals: 3D Vehicle Garage & 3D Obstacle Selector
  const [garageMode, setGarageMode] = useState<null | 'player' | 'extra'>(null);
  const [obstacleModalMode, setObstacleModalMode] = useState<null | 'frontal' | 'free'>(null);

  // Editor Selection & Right-Click NPC Context Menu
  const [selectedTarget, setSelectedTarget] = useState<EditorEntityTarget | null>(null);
  const [npcContextMenu, setNpcContextMenu] = useState<NpcContextMenuState | null>(null);

  // F5 Spectate Target Info
  const [spectateInfo, setSpectateInfo] = useState<SpectateTargetInfo>({
    index: 0,
    total: 1,
    label: 'Sedán (Tú)',
  });

  // Custom Spawner Drafts & Click-to-Place / Draw-Path State
  const [draftVehicleId, setDraftVehicleId] = useState<string>('camion_bomberos');
  const [draftVehSpeed, setDraftVehSpeed] = useState<number>(65);
  const [draftVehAngle, setDraftVehAngle] = useState<number>(0);

  const [draftNpcBehavior, setDraftNpcBehavior] = useState<CustomNpcBehavior>('follow_path');
  const [draftNpcSpeed, setDraftNpcSpeed] = useState<number>(2.0);
  const [draftNpcHelmet, setDraftNpcHelmet] = useState<boolean>(true);

  const [draftObsKind, setDraftObsKind] = useState<CustomObstacleKind>('ramp');
  const [draftObsAngle, setDraftObsAngle] = useState<number>(0);

  const [placementMode, setPlacementMode] = useState<PlacementMode>(null);
  const placementModeRef = useRef<PlacementMode>(placementMode);
  placementModeRef.current = placementMode;

  const [savedCrashes, setSavedCrashes] = useState<SavedCrashPreset[]>(() =>
    loadSavedCrashesFromStorage()
  );
  const [draftSaveName, setDraftSaveName] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const saveNoticeTimerRef = useRef<number | null>(null);

  const [telemetry, setTelemetry] = useState<LiveTelemetry3D>({
    speedKmh: 0,
    currentG: 0,
    peakG: 0,
    damageScore: 0,
    turboScore: 0,
    fracturesCount: 0,
    partsDetached: 0,
    ragdollActive: false,
    ejected: false,
    airbagDeployed: false,
    elapsedSec: 0,
    estimatedSurvival: 99,
    partSeverities: {
      head: 'nominal',
      neck: 'nominal',
      chest: 'nominal',
      pelvis: 'nominal',
      arms: 'nominal',
      legs: 'nominal',
    },
  });

  const [report, setReport] = useState<MedicalReport | null>(null);

  const applyNewConfig = useCallback((next: CrashCustomConfig, preserveCamera = true) => {
    configRef.current = next;
    setConfig(next);
    setReport(null);
    engineRef.current?.setupScenario(next, preserveCamera);
  }, []);

  // Sync React placementMode down to 3D engine
  useEffect(() => {
    engineRef.current?.setPlacementMode(placementMode);
  }, [placementMode]);

  // Initialize Three.js + cannon-es 3D World once in isolated mount container
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    try {
      const engine = new CityCrashEngine3D(el, configRef.current, {
        onTelemetry: (t) => setTelemetry(t),
        onFinished: (rep) => setReport(rep),
        onSpectateChange: (info) => setSpectateInfo(info),
        onSelectTarget: (target) => {
          setSelectedTarget(target);
          if (!target || target.kind !== 'npc') {
            setNpcContextMenu(null);
          }
        },
        onCommitEntityTransform: (target, pos, headingDeg) => {
          const cur = configRef.current;
          if (target.kind === 'player') {
            applyNewConfig(
              {
                ...cur,
                playerSpawnPos: pos,
                playerHeadingDeg: headingDeg,
              },
              true
            );
          } else if (target.kind === 'vehicle') {
            const list = (cur.customVehicles ?? []).map((v) =>
              v.id === target.id
                ? { ...v, x: pos.x, y: pos.y, z: pos.z, headingDeg }
                : v
            );
            applyNewConfig({ ...cur, customVehicles: list }, true);
          } else if (target.kind === 'npc') {
            const existing = cur.customNpcs ?? [];
            const has = existing.some((n) => n.id === target.id);
            let nextNpcs: CustomNpcSpawn[];
            if (has) {
              nextNpcs = existing.map((n) =>
                n.id === target.id
                  ? { ...n, x: pos.x, y: pos.y, z: pos.z, angleDeg: headingDeg }
                  : n
              );
            } else {
              const snap = engineRef.current?.getNpcSnapshot(target.id);
              nextNpcs = [
                ...existing,
                {
                  id: target.id,
                  x: pos.x,
                  y: pos.y,
                  z: pos.z,
                  angleDeg: headingDeg,
                  speed: snap?.speed ?? 1.8,
                  behavior: snap?.behavior ?? 'still',
                  hasHelmet: snap?.hasHelmet ?? false,
                  vestColor: snap?.vestColor ?? 0xf97316,
                },
              ];
            }
            applyNewConfig({ ...cur, customNpcs: nextNpcs }, true);
          } else if (target.kind === 'obstacle') {
            const list = (cur.customObstacles ?? []).map((o) =>
              o.id === target.id
                ? { ...o, x: pos.x, y: pos.y, z: pos.z, headingDeg }
                : o
            );
            applyNewConfig({ ...cur, customObstacles: list }, true);
          }
          engineRef.current?.selectEditorTarget(target);
          setSelectedTarget(target);
        },
        onCommitDrawnPath: (target, waypoints: PathPoint3D[]) => {
          const cur = configRef.current;
          const p0 = waypoints[0];
          const p1 = waypoints[1] ?? p0;
          const dirAngle = Math.round(
            (((Math.atan2(p1.x - p0.x, p1.z - p0.z) * 180) / Math.PI) % 360 + 360) % 360
          );

          if (target.kind === 'player') {
            applyNewConfig(
              {
                ...cur,
                playerWaypoints: waypoints,
                playerHeadingDeg: dirAngle,
                speedKmh: cur.speedKmh < 10 ? 95 : cur.speedKmh,
              },
              true
            );
          } else if (target.kind === 'vehicle') {
            const list = (cur.customVehicles ?? []).map((v) =>
              v.id === target.id
                ? {
                    ...v,
                    waypoints,
                    headingDeg: dirAngle,
                    speedKmh: v.speedKmh < 10 ? 85 : v.speedKmh,
                  }
                : v
            );
            applyNewConfig({ ...cur, customVehicles: list }, true);
          } else if (target.kind === 'npc') {
            const existing = cur.customNpcs ?? [];
            const has = existing.some((n) => n.id === target.id);
            let nextNpcs: CustomNpcSpawn[];
            if (has) {
              nextNpcs = existing.map((n) =>
                n.id === target.id
                  ? { ...n, behavior: 'follow_path', waypoints, angleDeg: dirAngle }
                  : n
              );
            } else {
              const snap = engineRef.current?.getNpcSnapshot(target.id);
              nextNpcs = [
                ...existing,
                {
                  id: target.id,
                  x: snap?.x ?? p0.x,
                  y: snap?.y ?? p0.y,
                  z: snap?.z ?? p0.z,
                  angleDeg: dirAngle,
                  speed: snap?.speed ?? 2.0,
                  behavior: 'follow_path',
                  hasHelmet: snap?.hasHelmet ?? false,
                  vestColor: snap?.vestColor ?? 0xf97316,
                  waypoints,
                },
              ];
            }
            applyNewConfig({ ...cur, customNpcs: nextNpcs }, true);
          }
          setPlacementMode(null);
          engineRef.current?.selectEditorTarget(target);
          setSelectedTarget(target);
        },
        onPlacePoint: (pt: PathPoint3D) => {
          const pm = placementModeRef.current;
          const cur = configRef.current;
          if (!pm || pm.kind === 'draw_path') return;

          if (pm.kind === 'vehicle') {
            const newVeh: CustomVehicleSpawn = {
              id: `cv_${customUidSeq++}`,
              vehicleId: pm.vehicleId,
              x: pt.x,
              y: pt.y,
              z: pt.z,
              headingDeg: pm.headingDeg,
              speedKmh: pm.speedKmh,
            };
            applyNewConfig(
              { ...cur, customVehicles: [...(cur.customVehicles ?? []), newVeh] },
              true
            );
            const t: EditorEntityTarget = { kind: 'vehicle', id: newVeh.id };
            setPlacementMode(null);
            engineRef.current?.selectEditorTarget(t);
            setSelectedTarget(t);
          } else if (pm.kind === 'npc') {
            const newNpc: CustomNpcSpawn = {
              id: `npc_${customUidSeq++}`,
              x: pt.x,
              y: pt.y,
              z: pt.z,
              angleDeg: pm.angleDeg,
              speed: pm.speed,
              behavior: pm.behavior,
              hasHelmet: pm.hasHelmet,
              vestColor: 0xf97316,
            };
            applyNewConfig(
              { ...cur, customNpcs: [...(cur.customNpcs ?? []), newNpc] },
              true
            );
            const t: EditorEntityTarget = { kind: 'npc', id: newNpc.id };
            engineRef.current?.selectEditorTarget(t);
            setSelectedTarget(t);
            if (pm.behavior === 'follow_path') {
              setPlacementMode({ kind: 'draw_path', target: t });
            } else {
              setPlacementMode(null);
            }
          } else if (pm.kind === 'obstacle') {
            const newObs: CustomObstacleSpawn = {
              id: `obs_${customUidSeq++}`,
              kind: pm.obstacleKind,
              x: pt.x,
              y: pt.y,
              z: pt.z,
              headingDeg: pm.headingDeg,
            };
            applyNewConfig(
              { ...cur, customObstacles: [...(cur.customObstacles ?? []), newObs] },
              true
            );
            const t: EditorEntityTarget = { kind: 'obstacle', id: newObs.id };
            setPlacementMode(null);
            engineRef.current?.selectEditorTarget(t);
            setSelectedTarget(t);
          }
        },
        onNpcRightClick: (menu) => {
          setNpcContextMenu(menu);
        },
        onCallout: (c) => {
          setCallouts((prev) => [...prev.slice(-2), c]);
          window.setTimeout(() => {
            setCallouts((prev) => prev.filter((item) => item.id !== c.id));
          }, 2200);
        },
        onContextLost: () => setWebglError(true),
      });
      engineRef.current = engine;
      setSpectateInfo(engine.getSpectateInfo());
      crashAudio.startBackgroundMusic();
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setWebglError(true);
    }
  }, [applyNewConfig]);

  // Keyboard shortcuts: H collapses dock, Escape cancels modes/menus, F5 prevented from browser reload
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F5') {
        e.preventDefault();
        return;
      }
      if (e.code === 'Escape') {
        setPlacementMode(null);
        setGarageMode(null);
        setObstacleModalMode(null);
        setNpcContextMenu(null);
        setSelectedTarget(null);
        engineRef.current?.selectEditorTarget(null);
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelectDistrict = useCallback(
    (id: DistrictId) => {
      const preset = getDistrictPreset(id);
      setNpcContextMenu(null);
      setSelectedTarget(null);
      engineRef.current?.selectEditorTarget(null);
      applyNewConfig(
        {
          ...preset.defaultConfig,
          customVehicles: configRef.current.customVehicles ?? [],
          customNpcs: configRef.current.customNpcs ?? [],
          customObstacles: configRef.current.customObstacles ?? [],
        },
        false
      );
    },
    [applyNewConfig]
  );

  const handleUpdateConfig = useCallback(
    (patch: Partial<CrashCustomConfig>, preserveCamera = true) => {
      const next = { ...configRef.current, ...patch };
      applyNewConfig(next, preserveCamera);
    },
    [applyNewConfig]
  );

  const handleSaveCurrentCrash = useCallback((explicitName?: string) => {
    const snapshot = cloneCrashConfig(configRef.current);
    const chosenName = (explicitName ?? '').trim() || buildAutoCrashName(snapshot);
    const entry: SavedCrashPreset = {
      id: `crash_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: chosenName,
      createdAt: Date.now(),
      config: snapshot,
    };
    setSavedCrashes((prev) => {
      const next = [entry, ...prev].slice(0, 40);
      persistSavedCrashesToStorage(next);
      return next;
    });
    setDraftSaveName('');
    setCustomSubTab('saved');
    setSaveNotice(`Guardado: ${chosenName}`);
    if (saveNoticeTimerRef.current !== null) {
      window.clearTimeout(saveNoticeTimerRef.current);
    }
    saveNoticeTimerRef.current = window.setTimeout(() => {
      setSaveNotice(null);
    }, 2400);
  }, []);

  const handleLoadSavedCrash = useCallback(
    (preset: SavedCrashPreset, autoLaunch: boolean) => {
      setPlacementMode(null);
      setNpcContextMenu(null);
      setSelectedTarget(null);
      engineRef.current?.selectEditorTarget(null);
      setReport(null);

      const restored = cloneCrashConfig(preset.config);
      syncCustomUidSeqFromConfig(restored);
      applyNewConfig(restored, false);

      if (autoLaunch) {
        window.requestAnimationFrame(() => {
          engineRef.current?.launchTest();
        });
      }
    },
    [applyNewConfig]
  );

  const handleDeleteSavedCrash = useCallback((id: string) => {
    setSavedCrashes((prev) => {
      const next = prev.filter((item) => item.id !== id);
      persistSavedCrashesToStorage(next);
      return next;
    });
  }, []);

  const startDrawPath = useCallback(
    (target: { kind: 'player' } | { kind: 'vehicle'; id: string } | { kind: 'npc'; id: string }) => {
      setNpcContextMenu(null);
      const cur = configRef.current;
      if (cur.freeDriveMode) {
        applyNewConfig({ ...cur, freeDriveMode: false }, true);
      } else if (engineRef.current && engineRef.current.phase !== 'READY') {
        engineRef.current.setupScenario(cur, true);
      }
      engineRef.current?.selectEditorTarget(target);
      setSelectedTarget(target);
      setPlacementMode({ kind: 'draw_path', target });
    },
    [applyNewConfig]
  );

  const handleLaunch = useCallback(() => {
    setPlacementMode(null);
    setNpcContextMenu(null);
    setSelectedTarget(null);
    engineRef.current?.selectEditorTarget(null);
    setReport(null);
    if (engineRef.current?.phase === 'FINISHED') {
      engineRef.current.setupScenario(configRef.current, false);
    }
    engineRef.current?.launchTest();
  }, []);

  const handleReset = useCallback(() => {
    setPlacementMode(null);
    setNpcContextMenu(null);
    setReport(null);
    engineRef.current?.setupScenario(configRef.current, false);
  }, []);

  const handleEject = useCallback(() => {
    setPlacementMode(null);
    setNpcContextMenu(null);
    engineRef.current?.triggerEjectOrJump();
  }, []);

  const handleOpenMedicalReport = useCallback(() => {
    if (!engineRef.current) return;
    setReport(engineRef.current.finishNow());
  }, []);

  const handleCameraChange = useCallback((mode: CameraMode) => {
    setCameraMode(mode);
    engineRef.current?.setCameraMode(mode);
  }, []);

  const handleCycleSpectate = useCallback(() => {
    engineRef.current?.cycleSpectateCamera(1);
  }, []);

  const handleTimeScaleChange = useCallback((scale: number) => {
    setTimeScale(scale);
    if (engineRef.current) {
      engineRef.current.timeScale = scale;
    }
  }, []);

  const handleUpdateVisuals = useCallback((patch: Partial<CameraVisualSettings>) => {
    setCameraVisuals((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setVisualSettings(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      crashAudio.setMuted(next);
      if (!next && !crashAudio.isCrashMusicActive()) {
        crashAudio.startBackgroundMusic();
      }
      return next;
    });
  }, []);

  const handleGenerateAiCrash = useCallback(
    async (customPrompt?: string) => {
      const text = (customPrompt ?? aiPrompt).trim();
      if (!text || aiLoading) return;

      setAiLoading(true);
      setAiError(null);
      setAiSummary(null);
      setAiElapsedSec(0);
      if (customPrompt) setAiPrompt(customPrompt);

      const startedAt = performance.now();
      const timer = window.setInterval(() => {
        setAiElapsedSec(Number(((performance.now() - startedAt) / 1000).toFixed(1)));
      }, 100);

      try {
        const cur = configRef.current;
        const res = await fetch('/api/ai-crash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: text,
            currentConfig: {
              district: cur.district,
              vehicle: cur.vehicle,
              pose: cur.pose,
              speedKmh: cur.speedKmh,
              weather: cur.weather ?? 'sunny',
              cargoKind: cur.cargoKind ?? 'none',
              cargoCount: cur.cargoCount ?? 0,
              trafficDensity: cur.trafficDensity,
              obstaclePreset: cur.obstaclePreset,
              seatbelt: cur.seatbelt,
              helmet: cur.helmet,
              airbag: cur.airbag,
              freeDriveMode: cur.freeDriveMode,
              familyMode: cur.familyMode !== false,
              playerSpawnPos: cur.playerSpawnPos,
              playerHeadingDeg: cur.playerHeadingDeg,
              customVehicles: (cur.customVehicles ?? []).map((v) => ({
                vehicleId: v.vehicleId,
                x: Math.round(v.x),
                y: v.y !== undefined ? Math.round(v.y) : 1,
                z: Math.round(v.z),
                headingDeg: Math.round(v.headingDeg),
                speedKmh: v.speedKmh,
              })),
              customNpcs: (cur.customNpcs ?? []).map((n) => ({
                x: Math.round(n.x),
                z: Math.round(n.z),
                behavior: n.behavior,
              })),
              customObstacles: (cur.customObstacles ?? []).map((o) => ({
                kind: o.kind,
                x: Math.round(o.x),
                z: Math.round(o.z),
                headingDeg: o.headingDeg,
              })),
            },
          }),
        });
        const rawBody = await res.text();
        let data: {
          error?: string;
          config?: CrashCustomConfig;
          summary?: string;
          durationMs?: number;
        } = {};
        try {
          data = rawBody ? JSON.parse(rawBody) : {};
        } catch {
          throw new Error(
            `El servidor respondió con un formato inesperado (${res.status}). Recarga la página e intenta de nuevo.`
          );
        }
        if (!res.ok || !data.config) {
          throw new Error(data?.error || `Error del servidor (${res.status})`);
        }
        setPlacementMode(null);
        setNpcContextMenu(null);
        setSelectedTarget(null);
        engineRef.current?.selectEditorTarget(null);
        setReport(null);

        applyNewConfig(data.config, false);
        setAiSummary({
          text: data.summary || 'Choque generado por IA.',
          durationMs: data.durationMs ?? Math.round(performance.now() - startedAt),
        });

        if (aiAutoLaunch) {
          window.requestAnimationFrame(() => {
            engineRef.current?.launchTest();
          });
        }
      } catch (err: unknown) {
        setAiError(err instanceof Error ? err.message : 'No se pudo generar el choque con la IA.');
      } finally {
        window.clearInterval(timer);
        setAiLoading(false);
      }
    },
    [aiPrompt, aiLoading, aiAutoLaunch, applyNewConfig]
  );

  // Helper to update or promote a right-clicked NPC (either custom or built-in)
  const updateNpcById = useCallback(
    (npcId: string, patch: Partial<CustomNpcSpawn>) => {
      const cur = configRef.current;
      const existing = cur.customNpcs ?? [];
      const found = existing.find((n) => n.id === npcId);
      let nextNpcs: CustomNpcSpawn[];
      if (found) {
        nextNpcs = existing.map((n) => (n.id === npcId ? { ...n, ...patch } : n));
      } else {
        const snap = engineRef.current?.getNpcSnapshot(npcId);
        if (!snap) return;
        nextNpcs = [...existing, { ...snap, ...patch }];
      }
      applyNewConfig({ ...cur, customNpcs: nextNpcs }, true);
      engineRef.current?.selectEditorTarget({ kind: 'npc', id: npcId });
      setSelectedTarget({ kind: 'npc', id: npcId });
    },
    [applyNewConfig]
  );

  const deleteNpcById = useCallback(
    (npcId: string) => {
      const cur = configRef.current;
      const existing = cur.customNpcs ?? [];
      if (existing.some((n) => n.id === npcId)) {
        applyNewConfig({ ...cur, customNpcs: existing.filter((n) => n.id !== npcId) }, true);
      }
      setNpcContextMenu(null);
      setSelectedTarget(null);
      engineRef.current?.selectEditorTarget(null);
    },
    [applyNewConfig]
  );

  const activeDistrict = getDistrictPreset(config.district);
  const currentVehicleName =
    config.vehicle === 'pedestrian' ? 'Peatón (A pie)' : getVehicleSpec(config.vehicle).name;
  const draftVehicleName = getVehicleSpec(draftVehicleId).name;
  const selectedVehicle =
    selectedTarget?.kind === 'vehicle'
      ? (config.customVehicles ?? []).find((v) => v.id === selectedTarget.id) ?? null
      : null;
  const selectedObstacle =
    selectedTarget?.kind === 'obstacle'
      ? (config.customObstacles ?? []).find((o) => o.id === selectedTarget.id) ?? null
      : null;

  const contextNpcSnapshot: CustomNpcSpawn | null = npcContextMenu
    ? (config.customNpcs ?? []).find((n) => n.id === npcContextMenu.npcId) ??
      engineRef.current?.getNpcSnapshot(npcContextMenu.npcId) ??
      null
    : null;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#11141c] text-slate-100 select-none">
      {/* Cover Splash Screen Modal using Dummy_Fail_1be42001.png */}
      {!gameStarted && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b0f19]/95 backdrop-blur-md p-6">
          <div className="max-w-3xl w-full bg-[#151923] border border-amber-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col items-center p-6 sm:p-8 space-y-6 text-center">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-amber-400 tracking-wide">
              LABORATORIO DE IMPACTOS
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl">
              Simulador físico ultra-realista de accidentes, pruebas de choque con maniquíes, destrucción de edificios y flotas aéreas y terrestres.
            </p>
            <div className="relative w-full aspect-[16/9] max-h-[380px] rounded-xl overflow-hidden border border-white/10 shadow-lg bg-black">
              <img
                src="/assets/aistudio/Dummy_Fail_1be42001.png"
                alt="Dummy Fail Portada"
                className="w-full h-full object-cover object-center"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setGameStarted(true);
                crashAudio.startBackgroundMusic();
              }}
              className="px-8 py-4 text-base sm:text-lg font-bold text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 rounded-xl shadow-xl hover:from-amber-300 hover:to-amber-400 transition-all transform hover:scale-105 cursor-pointer flex items-center gap-3"
            >
              <Play className="w-6 h-6 fill-slate-950" />
              ¡INICIAR SIMULACIÓN / JUGAR!
            </button>
          </div>
        </div>
      )}

      {/* Isolated WebGL Viewport Container */}
      <div
        ref={mountRef}
        className={`absolute inset-0 w-full h-full ${placementMode ? 'cursor-crosshair' : ''}`}
      />

      {/* Graceful WebGL Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#11141c] p-6">
          <div className="max-w-md bg-[#181c26] border border-white/15 rounded-xl p-6 text-center space-y-3">
            <h1 className="font-display text-xl font-bold text-slate-100">
              Motor 3D No Disponible
            </h1>
            <p className="text-sm text-slate-300">
              El contexto WebGL se interrumpió o no está habilitado en este navegador.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 cursor-pointer"
            >
              Recargar Simulador
            </button>
          </div>
        </div>
      )}

      {/* Placement / Draw-Path Floating Banner */}
      {placementMode && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 bg-[#151923] border border-amber-400 rounded-xl px-4 py-2.5 shadow-2xl max-w-[92vw]">
          {placementMode.kind === 'draw_path' ? (
            <Pencil className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          ) : (
            <Crosshair className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          )}
          <div className="text-xs font-semibold text-amber-200">
            {placementMode.kind === 'draw_path' ? (
              <div className="space-y-0.5">
                <p className="text-amber-300 font-bold">
                  Modo Dibujar Ruta (
                  {placementMode.target.kind === 'player'
                    ? 'Tu Vehículo'
                    : placementMode.target.kind === 'vehicle'
                    ? 'Auto Extra'
                    : 'NPC'}
                  )
                </p>
                <p className="text-[11px] text-slate-200 font-normal">
                  1. Haz clic izquierdo y arrastra por la calle · 2. Suelta para guardar · 3. Pulsa &quot;Lanzar Choque&quot;
                </p>
              </div>
            ) : placementMode.kind === 'vehicle' ? (
              `Haz clic en cualquier calle del mapa 3D para colocar: ${getVehicleSpec(placementMode.vehicleId).name}`
            ) : placementMode.kind === 'npc' ? (
              'Haz clic en cualquier lugar (calle, techo, rampa o monte) para colocar un NPC'
            ) : (
              'Haz clic en cualquier lugar del mapa 3D para colocar el obstáculo'
            )}
          </div>
          <button
            type="button"
            onClick={() => setPlacementMode(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
            <span>{placementMode.kind === 'draw_path' ? 'Cancelar' : 'Listo'}</span>
          </button>
        </div>
      )}

      {/* Floating Right-Click NPC Customization Menu */}
      {npcContextMenu && contextNpcSnapshot && (
        <div
          className="fixed z-35 w-72 bg-[#141822] border border-amber-400/50 rounded-xl p-3.5 shadow-2xl space-y-2.5 text-xs"
          style={{
            left: Math.min(Math.max(12, npcContextMenu.screenX + 10), window.innerWidth - 300),
            top: Math.min(Math.max(12, npcContextMenu.screenY - 20), window.innerHeight - 360),
          }}
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-bold text-slate-100">Personalizar NPC</span>
            </div>
            <button
              type="button"
              onClick={() => setNpcContextMenu(null)}
              aria-label="Cerrar menú NPC"
              className="p-1 rounded bg-[#1d2332] text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Comportamiento</label>
            <select
              value={contextNpcSnapshot.behavior}
              onChange={(e) =>
                updateNpcById(contextNpcSnapshot.id, {
                  behavior: e.target.value as CustomNpcBehavior,
                })
              }
              className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2 py-1.5 text-slate-100"
            >
              {NPC_BEHAVIOR_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              const t: EditorEntityTarget = { kind: 'npc', id: contextNpcSnapshot.id };
              startDrawPath(t);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 font-bold bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Dibujar Línea de Caminata</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Velocidad (m/s)</label>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={contextNpcSnapshot.speed}
                onChange={(e) =>
                  updateNpcById(contextNpcSnapshot.id, {
                    speed: Math.max(0, Math.min(15, Number(e.target.value) || 0)),
                  })
                }
                className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2 py-1 text-slate-100 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Ángulo (°)</label>
              <input
                type="number"
                min={-360}
                max={360}
                step={5}
                value={contextNpcSnapshot.angleDeg}
                onChange={(e) =>
                  updateNpcById(contextNpcSnapshot.id, {
                    angleDeg: Number(e.target.value) || 0,
                  })
                }
                className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2 py-1 text-slate-100 font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                updateNpcById(contextNpcSnapshot.id, { hasHelmet: !contextNpcSnapshot.hasHelmet })
              }
              className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                contextNpcSnapshot.hasHelmet
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#0f1219] border-white/10 text-slate-400'
              }`}
            >
              Casco: {contextNpcSnapshot.hasHelmet ? 'Sí' : 'No'}
            </button>

            <div className="flex items-center gap-1.5">
              {VEST_COLORS.map((vc) => (
                <button
                  key={vc.hex}
                  type="button"
                  title={vc.label}
                  onClick={() => updateNpcById(contextNpcSnapshot.id, { vestColor: vc.hex })}
                  className={`w-5 h-5 rounded-full border cursor-pointer ${
                    contextNpcSnapshot.vestColor === vc.hex
                      ? 'border-white scale-110'
                      : 'border-white/20'
                  }`}
                  style={{ backgroundColor: vc.css }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                const t: EditorEntityTarget = { kind: 'npc', id: contextNpcSnapshot.id };
                engineRef.current?.selectEditorTarget(t);
                setSelectedTarget(t);
                setNpcContextMenu(null);
              }}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-[#222836] border border-white/15 rounded-lg text-slate-100 hover:bg-[#2c3446] cursor-pointer"
            >
              <Move className="w-3.5 h-3.5 text-amber-400" />
              <span>Flechas 3D</span>
            </button>
            <button
              type="button"
              onClick={() => deleteNpcById(contextNpcSnapshot.id)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-red-950/60 border border-red-500/30 rounded-lg text-red-300 hover:bg-red-900/60 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar</span>
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top HUD Strip (No backdrop-filter over WebGL!) */}
      <header className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 bg-[#12151d]/92 border border-white/15 rounded-xl px-4 py-2.5 shadow-lg">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="font-display font-bold text-amber-400">Turbo Crash 3D</span>
                <span aria-hidden="true">·</span>
                <span className="font-medium">{activeDistrict.title}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 border-l border-white/10 pl-3">
              <button
                type="button"
                onClick={() => setGarageMode('player')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors cursor-pointer"
              >
                <Car className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Garaje ({currentVehicleName})</span>
              </button>

              <button
                type="button"
                onClick={handleCycleSpectate}
                title="Cambiar punto de vista entre autos (Tecla F5)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-sky-300 bg-[#1c2333] border border-sky-400/30 rounded-lg hover:bg-[#252f44] transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="max-w-[170px] truncate">
                  Vista [F5]: {spectateInfo.label} ({spectateInfo.index + 1}/{spectateInfo.total})
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDockOpen(true);
                  setDockTab('ai_director');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>IA Choques</span>
              </button>
            </div>
          </div>

          {/* Floating Turbo Dismount Impact & Fracture Callouts */}
          {callouts.length > 0 && (
            <div className="flex flex-col items-start gap-1.5">
              {callouts.map((c) => (
                <div
                  key={c.id}
                  className={`px-3 py-1 rounded-lg border text-xs font-bold shadow-md ${
                    c.tone === 'red'
                      ? 'bg-[#2a1215]/95 border-red-500/60 text-red-300'
                      : c.tone === 'orange'
                      ? 'bg-[#2a1a10]/95 border-orange-500/60 text-orange-300'
                      : 'bg-[#241f0f]/95 border-amber-400/60 text-amber-300'
                  }`}
                >
                  {c.text}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live Telemetry, Turbo Score & Mini Anatomy Diagram */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-4 bg-[#12151d]/92 border border-white/15 rounded-xl px-4 py-2 shadow-lg font-mono-tabular">
          <svg
            viewBox="0 0 60 90"
            className="w-7 h-10 shrink-0"
            aria-label="Estado corporal en vivo"
          >
            <circle cx="30" cy="11" r="7" fill={sevFill(telemetry.partSeverities.head)} />
            <rect x="20" y="21" width="20" height="22" rx="4" fill={sevFill(telemetry.partSeverities.chest)} />
            <rect x="21" y="45" width="18" height="10" rx="3" fill={sevFill(telemetry.partSeverities.pelvis)} />
            <rect x="10" y="22" width="7" height="24" rx="3" fill={sevFill(telemetry.partSeverities.arms)} />
            <rect x="43" y="22" width="7" height="24" rx="3" fill={sevFill(telemetry.partSeverities.arms)} />
            <rect x="21" y="57" width="7" height="28" rx="3" fill={sevFill(telemetry.partSeverities.legs)} />
            <rect x="32" y="57" width="7" height="28" rx="3" fill={sevFill(telemetry.partSeverities.legs)} />
          </svg>

          <div>
            <p className="text-[10px] text-slate-400 font-sans">Supervivencia</p>
            <p
              className={`text-sm font-bold ${
                telemetry.estimatedSurvival >= 80
                  ? 'text-emerald-400'
                  : telemetry.estimatedSurvival >= 45
                  ? 'text-amber-400'
                  : 'text-red-400'
              }`}
            >
              {telemetry.estimatedSurvival}%
            </p>
          </div>

          <div className="flex items-center gap-2 pl-2 border-l border-white/10 font-sans">
            <button
              type="button"
              onClick={handleOpenMedicalReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-[#222836] border border-white/10 rounded-lg hover:bg-[#2c3446] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HeartPulse className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Informe Médico</span>
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              className="p-1.5 text-slate-300 bg-[#222836] border border-white/10 rounded-lg hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Collapsible Bottom Control Dock */}
      <div
        className="fixed bottom-4 left-1/2 z-20 w-[95vw] max-w-[1040px] transition-transform duration-300 ease-out"
        style={{
          transform: dockOpen
            ? 'translateX(-50%) translateY(0)'
            : 'translateX(-50%) translateY(calc(100% - 34px))',
        }}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-1 text-xs font-medium text-slate-200 bg-[#151923]/95 border border-b-0 border-white/15 rounded-t-lg hover:text-amber-400 transition-colors cursor-pointer"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ocultar Controles (H)</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mostrar Controles (H)</span>
              </>
            )}
          </button>
        </div>

        <div className="bg-[#151923]/95 border border-white/15 rounded-xl p-4 shadow-2xl space-y-3">
          {/* Top Row: Tabs + Instant Simulation Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-1 bg-[#0f1219] p-1 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setDockTab('districts')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dockTab === 'districts'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Escenarios Ciudad</span>
              </button>
              <button
                type="button"
                onClick={() => setDockTab('customize')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dockTab === 'customize'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Personalizar Choque</span>
              </button>
              <button
                type="button"
                onClick={() => setDockTab('ai_director')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dockTab === 'ai_director'
                    ? 'bg-emerald-400 text-slate-950'
                    : 'text-emerald-300 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>IA Director</span>
              </button>
              <button
                type="button"
                onClick={() => setDockTab('camera')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dockTab === 'camera'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cámara y Tiempo</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!config.freeDriveMode && (
                <button
                  type="button"
                  onClick={handleLaunch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Lanzar Choque</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleEject}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-100 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2d3446] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Eyectar / Saltar (E)</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#232836] border border-white/10 rounded-lg hover:bg-[#2d3446] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reiniciar</span>
              </button>
            </div>
          </div>

          {/* Tab 1: City Districts */}
          {dockTab === 'districts' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {DISTRICT_PRESETS.map((d) => {
                const active = config.district === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleSelectDistrict(d.id)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                        : 'bg-[#0f1219] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{d.title}</p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{d.subtitle}</p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Tab 2: Personalizar Choque */}
          {dockTab === 'customize' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCustomSubTab('general')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    customSubTab === 'general'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Tu Vehículo y Choque</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomSubTab('vehicles')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    customSubTab === 'vehicles'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>Autos Extra ({config.customVehicles?.length ?? 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomSubTab('npcs')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    customSubTab === 'npcs'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>NPCs Muñecos ({config.customNpcs?.length ?? 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomSubTab('obstacles')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    customSubTab === 'obstacles'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" />
                  <span>Obstáculos Libres ({config.customObstacles?.length ?? 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomSubTab('saved')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    customSubTab === 'saved'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Mis Choques ({savedCrashes.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveCurrentCrash(draftSaveName)}
                  className="ml-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Guardar Choque</span>
                </button>
              </div>

              {/* Sub-Tab 2A: Tu Vehículo y Choque */}
              {customSubTab === 'general' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-4">
                      <span className="block text-slate-400 mb-1">
                        Vehículo Principal ({VEHICLE_CATALOG.length} modelos 3D)
                      </span>
                      <button
                        type="button"
                        onClick={() => setGarageMode('player')}
                        className="w-full flex items-center justify-between gap-2 bg-[#0f1219] border border-amber-400/50 rounded-lg px-3 py-2 text-left text-amber-200 hover:bg-[#161c28] cursor-pointer"
                      >
                        <span className="font-semibold truncate">{currentVehicleName}</span>
                        <span className="text-[11px] font-bold text-amber-400 shrink-0">Abrir Garaje 3D</span>
                      </button>
                    </div>

                    <div className="md:col-span-3">
                      <label htmlFor="zone-select-custom" className="block text-slate-400 mb-1">
                        Parte del Mapa (Ciudad / Zona)
                      </label>
                      <select
                        id="zone-select-custom"
                        value={config.district}
                        onChange={(e) => handleSelectDistrict(e.target.value as DistrictId)}
                        className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2.5 py-2 text-slate-100"
                      >
                        {DISTRICT_PRESETS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <span className="block text-slate-400 mb-1">Obstáculo Frontal</span>
                      <button
                        type="button"
                        onClick={() => setObstacleModalMode('frontal')}
                        className="w-full flex items-center justify-between gap-1.5 bg-[#0f1219] border border-amber-400/40 rounded-lg px-2.5 py-2 text-left text-amber-200 hover:bg-[#161c28] cursor-pointer"
                      >
                        <span className="truncate font-semibold">
                          {OBSTACLE_LABELS[config.obstaclePreset]}
                        </span>
                        <span className="text-[10px] font-bold text-amber-400 shrink-0">3D</span>
                      </button>
                    </div>

                    <div className="md:col-span-3 space-y-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const t: EditorEntityTarget = { kind: 'player' };
                            engineRef.current?.selectEditorTarget(t);
                            setSelectedTarget(t);
                            setPlacementMode(null);
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 font-semibold rounded-lg border cursor-pointer ${
                            selectedTarget?.kind === 'player'
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-[#222836] border-white/15 text-slate-100 hover:bg-[#2d3548]'
                          }`}
                        >
                          <Move className="w-3.5 h-3.5" />
                          <span>Flechas 3D</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => startDrawPath({ kind: 'player' })}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 font-bold rounded-lg border cursor-pointer ${
                            placementMode?.kind === 'draw_path' && placementMode.target.kind === 'player'
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-[#1d283a] border-amber-400/40 text-amber-300 hover:bg-[#25334a]'
                          }`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Dibujar Ruta</span>
                        </button>
                      </div>

                      {(config.playerWaypoints?.length ?? 0) >= 2 ? (
                        <div className="flex items-center justify-between bg-[#0f1219] border border-amber-400/30 rounded-lg px-2.5 py-1 text-[11px] text-amber-300">
                          <span>Ruta guardada · pulsa Lanzar Choque</span>
                          <button
                            type="button"
                            onClick={() => handleUpdateConfig({ playerWaypoints: undefined })}
                            className="text-red-400 hover:text-red-300 font-semibold cursor-pointer"
                          >
                            Borrar
                          </button>
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-400 leading-tight">
                          Pulsa &quot;Dibujar Ruta&quot; y arrastra con clic izquierdo por el mapa para trazar el camino.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Row 2: Weather Physics & Cargo Truck Load */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2.5 border-t border-white/10">
                    {/* Clima y Física de Conducción */}
                    <div className="md:col-span-7 bg-[#0f1219] border border-white/10 rounded-lg p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-200">Clima y Física de Ruta</span>
                        <span>
                          {WEATHER_OPTIONS.find((w) => w.id === (config.weather ?? 'sunny'))?.hint}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {WEATHER_OPTIONS.map((w) => {
                          const active = (config.weather ?? 'sunny') === w.id;
                          return (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => handleUpdateConfig({ weather: w.id })}
                              className={`flex flex-col items-center gap-0.5 px-1.5 py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                  : 'bg-[#161b26] border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              {w.id === 'sunny' && <Sun className="w-3.5 h-3.5 text-amber-300" />}
                              {w.id === 'rain' && <CloudRain className="w-3.5 h-3.5 text-sky-300" />}
                              {w.id === 'storm' && <CloudLightning className="w-3.5 h-3.5 text-indigo-300" />}
                              {w.id === 'snow' && <Snowflake className="w-3.5 h-3.5 text-cyan-200" />}
                              {w.id === 'fog' && <CloudFog className="w-3.5 h-3.5 text-slate-300" />}
                              <span>{w.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Carga Trasera (Camiones, Pick-up, Dumper, Tráiler) */}
                    <div className="md:col-span-5 bg-[#0f1219] border border-white/10 rounded-lg p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                          <Package className="w-3.5 h-3.5 text-amber-400" />
                          <span>Carga en Camión / Caja</span>
                        </span>
                        <span className="font-mono-tabular text-amber-300">
                          {(config.cargoKind ?? 'none') === 'none'
                            ? '0 piezas'
                            : `${config.cargoCount ?? 4} piezas`}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <select
                          aria-label="Tipo de carga"
                          value={config.cargoKind ?? 'none'}
                          onChange={(e) => {
                            const kind = e.target.value as CargoKind;
                            const curVehSpec =
                              config.vehicle === 'pedestrian' ? null : getVehicleSpec(config.vehicle);
                            const needsTruck =
                              kind !== 'none' &&
                              (!curVehSpec ||
                                (curVehSpec.archetype !== 'heavy' &&
                                  curVehSpec.shapeKind !== 'pickup' &&
                                  curVehSpec.shapeKind !== 'dump_truck' &&
                                  curVehSpec.shapeKind !== 'mining_dumper'));
                            handleUpdateConfig({
                              cargoKind: kind,
                              cargoCount: kind === 'none' ? 0 : Math.max(1, config.cargoCount ?? 4),
                              ...(needsTruck ? { vehicle: 'camion_ligero' } : {}),
                            });
                          }}
                          className="col-span-7 bg-[#161b26] border border-white/15 rounded-md px-2 py-1.5 text-slate-100"
                        >
                          {CARGO_OPTIONS.map((co) => (
                            <option key={co.id} value={co.id}>
                              {co.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="range"
                          aria-label="Cantidad de carga"
                          min={1}
                          max={12}
                          disabled={(config.cargoKind ?? 'none') === 'none'}
                          value={Math.max(1, config.cargoCount ?? 4)}
                          onChange={(e) =>
                            handleUpdateConfig({
                              cargoCount: Number(e.target.value),
                            })
                          }
                          className="col-span-5 accent-amber-400 cursor-pointer disabled:opacity-40"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Tab 2B: Autos Extra (Typed Speed & Angle, 3D Arrows, Draw Route Line) */}
              {customSubTab === 'vehicles' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-6 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-1">
                        <span className="block text-slate-400 mb-1">Vehículo Extra</span>
                        <button
                          type="button"
                          onClick={() => setGarageMode('extra')}
                          className="w-full flex items-center justify-between gap-1.5 bg-[#0f1219] border border-amber-400/40 rounded-lg px-2.5 py-1.5 text-left text-amber-200 hover:bg-[#161c28] cursor-pointer"
                        >
                          <span className="truncate font-semibold">{draftVehicleName}</span>
                          <span className="text-[10px] text-amber-400 shrink-0">Garaje</span>
                        </button>
                      </div>

                      <div>
                        <label htmlFor="veh-speed-input" className="block text-slate-400 mb-1">
                          Velocidad (km/h)
                        </label>
                        <input
                          id="veh-speed-input"
                          type="number"
                          min={0}
                          max={320}
                          value={selectedVehicle ? selectedVehicle.speedKmh : draftVehSpeed}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(320, Number(e.target.value) || 0));
                            if (selectedVehicle) {
                              handleUpdateConfig({
                                customVehicles: (config.customVehicles ?? []).map((v) =>
                                  v.id === selectedVehicle.id ? { ...v, speedKmh: val } : v
                                ),
                              });
                            } else {
                              setDraftVehSpeed(val);
                            }
                          }}
                          className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2.5 py-1.5 text-amber-300 font-mono-tabular font-semibold"
                        />
                      </div>

                      <div>
                        <label htmlFor="veh-angle-input" className="block text-slate-400 mb-1">
                          Dirección (°)
                        </label>
                        <input
                          id="veh-angle-input"
                          type="number"
                          min={-360}
                          max={360}
                          value={selectedVehicle ? selectedVehicle.headingDeg : draftVehAngle}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            if (selectedVehicle) {
                              handleUpdateConfig({
                                customVehicles: (config.customVehicles ?? []).map((v) =>
                                  v.id === selectedVehicle.id ? { ...v, headingDeg: val } : v
                                ),
                              });
                            } else {
                              setDraftVehAngle(val);
                            }
                          }}
                          className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2.5 py-1.5 text-amber-300 font-mono-tabular font-semibold"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPlacementMode({
                            kind: 'vehicle',
                            vehicleId: draftVehicleId,
                            speedKmh: draftVehSpeed,
                            headingDeg: draftVehAngle,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>Colocar en el Mapa (Clic 3D)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const n = (config.customVehicles?.length ?? 0) + 1;
                          const preset = getDistrictPreset(config.district);
                          const newVeh: CustomVehicleSpawn = {
                            id: `cv_${customUidSeq++}`,
                            vehicleId: draftVehicleId,
                            x: preset.spawnPos[0] + (n % 2 === 0 ? 5 : -5),
                            z: preset.spawnPos[2] - 18 - n * 6,
                            headingDeg: draftVehAngle,
                            speedKmh: draftVehSpeed,
                          };
                          handleUpdateConfig({
                            customVehicles: [...(config.customVehicles ?? []), newVeh],
                          });
                          const t: EditorEntityTarget = { kind: 'vehicle', id: newVeh.id };
                          engineRef.current?.selectEditorTarget(t);
                          setSelectedTarget(t);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold bg-[#222836] border border-white/10 text-slate-100 rounded-lg hover:bg-[#2d3548] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-amber-400" />
                        <span>Añadir Adelante</span>
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-6 bg-[#0f1219] border border-white/10 rounded-lg p-2.5 max-h-[140px] overflow-y-auto space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Autos en Escena (clic para Flechas 3D · F5 para cámara)</span>
                      {(config.customVehicles?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => handleUpdateConfig({ customVehicles: [] })}
                          className="text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                    {(config.customVehicles ?? []).map((cv, i) => {
                      const isSel = selectedTarget?.kind === 'vehicle' && selectedTarget.id === cv.id;
                      return (
                        <div
                          key={cv.id}
                          onClick={() => {
                            const t: EditorEntityTarget = { kind: 'vehicle', id: cv.id };
                            engineRef.current?.selectEditorTarget(t);
                            setSelectedTarget(t);
                          }}
                          className={`flex items-center justify-between gap-2 rounded px-2 py-1 cursor-pointer border ${
                            isSel
                              ? 'bg-sky-500/15 border-sky-400/60'
                              : 'bg-[#161b26] border-transparent hover:border-white/15'
                          }`}
                        >
                          <span className="truncate text-slate-200">
                            #{i + 1} {getVehicleSpec(cv.vehicleId).name} · {cv.speedKmh} km/h · {cv.headingDeg}°
                            {cv.waypoints && cv.waypoints.length >= 2 ? ' · Con Ruta' : ''}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startDrawPath({ kind: 'vehicle', id: cv.id });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-sky-500/20 border border-sky-400/40 text-sky-300 rounded hover:bg-sky-500/30 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Dibujar Ruta</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateConfig({
                                  customVehicles: (config.customVehicles ?? []).filter(
                                    (v) => v.id !== cv.id
                                  ),
                                });
                              }}
                              aria-label="Eliminar vehículo extra"
                              className="text-slate-400 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {(config.customVehicles?.length ?? 0) === 0 && (
                      <p className="text-[11px] text-slate-500 py-3 text-center">
                        Coloca un auto en el mapa, muévelo con las Flechas 3D y pulsa &quot;Dibujar Ruta&quot; para arrastrar su camino.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Sub-Tab 2C: NPCs Muñecos (Draw Walking Line + Right-Click Menu + 3D Arrows) */}
              {customSubTab === 'npcs' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-6 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label htmlFor="npc-beh" className="block text-slate-400 mb-1">
                          Comportamiento NPC
                        </label>
                        <select
                          id="npc-beh"
                          value={draftNpcBehavior}
                          onChange={(e) => setDraftNpcBehavior(e.target.value as CustomNpcBehavior)}
                          className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2 py-1.5 text-slate-100"
                        >
                          {NPC_BEHAVIOR_OPTIONS.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="npc-speed-input" className="block text-slate-400 mb-1">
                          Velocidad (m/s)
                        </label>
                        <input
                          id="npc-speed-input"
                          type="number"
                          min={0}
                          max={15}
                          step={0.5}
                          value={draftNpcSpeed}
                          onChange={(e) =>
                            setDraftNpcSpeed(Math.max(0, Math.min(15, Number(e.target.value) || 0)))
                          }
                          className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2.5 py-1.5 text-amber-300 font-mono-tabular font-semibold"
                        />
                      </div>

                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => setDraftNpcHelmet((v) => !v)}
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-left cursor-pointer ${
                            draftNpcHelmet
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-[#0f1219] border-white/10 text-slate-400'
                          }`}
                        >
                          Casco: {draftNpcHelmet ? 'Sí' : 'No'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPlacementMode({
                            kind: 'npc',
                            behavior: draftNpcBehavior,
                            angleDeg: 0,
                            speed: draftNpcSpeed,
                            hasHelmet: draftNpcHelmet,
                            vestColor: 0xf97316,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>Colocar NPC en el Mapa (Clic 3D)</span>
                      </button>

                      {selectedTarget?.kind === 'npc' && (
                        <button
                          type="button"
                          onClick={() => startDrawPath(selectedTarget)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Dibujar Línea de Caminata</span>
                        </button>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-400">
                      Tip: Haz <strong className="text-amber-300">clic derecho</strong> sobre cualquier NPC en el mapa 3D para abrir su menú completo (dibujar línea, mover flechas, velocidad y color).
                    </p>
                  </div>

                  <div className="md:col-span-6 bg-[#0f1219] border border-white/10 rounded-lg p-2.5 max-h-[140px] overflow-y-auto space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>NPCs Personalizados</span>
                      {(config.customNpcs?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => handleUpdateConfig({ customNpcs: [] })}
                          className="text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                    {(config.customNpcs ?? []).map((cn, i) => {
                      const isSel = selectedTarget?.kind === 'npc' && selectedTarget.id === cn.id;
                      return (
                        <div
                          key={cn.id}
                          onClick={() => {
                            const t: EditorEntityTarget = { kind: 'npc', id: cn.id };
                            engineRef.current?.selectEditorTarget(t);
                            setSelectedTarget(t);
                          }}
                          className={`flex items-center justify-between gap-2 rounded px-2 py-1 cursor-pointer border ${
                            isSel
                              ? 'bg-emerald-500/15 border-emerald-400/60'
                              : 'bg-[#161b26] border-transparent hover:border-white/15'
                          }`}
                        >
                          <span className="truncate text-slate-200">
                            NPC #{i + 1} · {getNpcBehaviorLabel(cn.behavior)} ({cn.speed} m/s)
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startDrawPath({ kind: 'npc', id: cn.id });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 rounded hover:bg-emerald-500/30 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Dibujar Línea</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteNpcById(cn.id);
                              }}
                              aria-label="Eliminar NPC"
                              className="text-slate-400 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {(config.customNpcs?.length ?? 0) === 0 && (
                      <p className="text-[11px] text-slate-500 py-3 text-center">
                        Coloca NPCs en cualquier lugar o haz clic derecho sobre los muñecos de la ciudad.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Sub-Tab 2D: Obstáculos Libres */}
              {customSubTab === 'obstacles' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-6 space-y-2.5">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="block text-slate-400 mb-1">Tipo de Obstáculo</span>
                        <button
                          type="button"
                          onClick={() => setObstacleModalMode('free')}
                          className="w-full flex items-center justify-between gap-2 bg-[#0f1219] border border-amber-400/40 rounded-lg px-2.5 py-1.5 text-left text-amber-200 hover:bg-[#161c28] cursor-pointer"
                        >
                          <span className="truncate font-semibold">
                            {CUSTOM_OBSTACLE_LABELS[draftObsKind]}
                          </span>
                          <span className="text-[10px] font-bold text-amber-400 shrink-0">Elegir 3D</span>
                        </button>
                      </div>

                      <div>
                        <label htmlFor="obs-angle-input" className="block text-slate-400 mb-1">
                          {selectedObstacle ? 'Rotación Sel. (°)' : 'Rotación (°)'}
                        </label>
                        <input
                          id="obs-angle-input"
                          type="number"
                          min={-360}
                          max={360}
                          value={selectedObstacle ? selectedObstacle.headingDeg : draftObsAngle}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            if (selectedObstacle) {
                              handleUpdateConfig({
                                customObstacles: (config.customObstacles ?? []).map((o) =>
                                  o.id === selectedObstacle.id ? { ...o, headingDeg: val } : o
                                ),
                              });
                            } else {
                              setDraftObsAngle(val);
                            }
                          }}
                          className="w-full bg-[#0f1219] border border-white/15 rounded-lg px-2.5 py-1.5 text-amber-300 font-mono-tabular font-semibold"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPlacementMode({
                          kind: 'obstacle',
                          obstacleKind: draftObsKind,
                          headingDeg: draftObsAngle,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Colocar Obstáculo en el Mapa (Clic 3D)</span>
                    </button>
                  </div>

                  <div className="md:col-span-6 bg-[#0f1219] border border-white/10 rounded-lg p-2.5 max-h-[140px] overflow-y-auto space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Obstáculos Personalizados (clic para Flechas 3D)</span>
                      {(config.customObstacles?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => handleUpdateConfig({ customObstacles: [] })}
                          className="text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                    {(config.customObstacles ?? []).map((co, i) => {
                      const isSel = selectedTarget?.kind === 'obstacle' && selectedTarget.id === co.id;
                      return (
                        <div
                          key={co.id}
                          onClick={() => {
                            const t: EditorEntityTarget = { kind: 'obstacle', id: co.id };
                            engineRef.current?.selectEditorTarget(t);
                            setSelectedTarget(t);
                          }}
                          className={`flex items-center justify-between gap-2 rounded px-2 py-1 cursor-pointer border ${
                            isSel
                              ? 'bg-amber-500/15 border-amber-400/60'
                              : 'bg-[#161b26] border-transparent hover:border-white/15'
                          }`}
                        >
                          <span className="truncate text-slate-200">
                            #{i + 1} {CUSTOM_OBSTACLE_LABELS[co.kind]} ({co.x}, {co.z})
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateConfig({
                                customObstacles: (config.customObstacles ?? []).filter(
                                  (o) => o.id !== co.id
                                ),
                              });
                            }}
                            aria-label="Eliminar obstáculo"
                            className="text-slate-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    {(config.customObstacles?.length ?? 0) === 0 && (
                      <p className="text-[11px] text-slate-500 py-3 text-center">
                        Coloca rampas, barriles explosivos, muros o minas y muévelos con las Flechas 3D.
                      </p>
                    )}
                  </div>
                </div>
              )}
              {/* Sub-Tab 2E: Mis Choques Guardados */}
              {customSubTab === 'saved' && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      aria-label="Nombre del choque a guardar"
                      value={draftSaveName}
                      onChange={(e) => setDraftSaveName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCurrentCrash(draftSaveName);
                        }
                      }}
                      maxLength={64}
                      placeholder={`Nombre opcional (ej: ${buildAutoCrashName(config)})`}
                      className="flex-1 bg-[#0f1219] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveCurrentCrash(draftSaveName)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Guardar Choque Actual</span>
                    </button>
                    {saveNotice && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 whitespace-nowrap shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span className="max-w-[180px] truncate">{saveNotice}</span>
                      </span>
                    )}
                  </div>

                  <div className="bg-[#0f1219] border border-white/10 rounded-lg p-2 max-h-[150px] overflow-y-auto space-y-1.5">
                    {savedCrashes.length === 0 ? (
                      <p className="text-[11px] text-slate-400 py-4 text-center">
                        Aún no tienes choques guardados. Personaliza tu vehículo, ruta, autos extra o trampas y pulsa &quot;Guardar Choque Actual&quot;.
                      </p>
                    ) : (
                      savedCrashes.map((item) => {
                        const c = item.config;
                        const vehTitle =
                          c.vehicle === 'pedestrian'
                            ? 'Peatón'
                            : getVehicleSpec(c.vehicle).name;
                        const distTitle = getDistrictPreset(c.district).title;
                        const extraVehs = c.customVehicles?.length ?? 0;
                        const extraNpcs = c.customNpcs?.length ?? 0;
                        const extraObs = c.customObstacles?.length ?? 0;
                        return (
                          <div
                            key={item.id}
                            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-[#161b26] border border-white/10 rounded-lg px-3 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-100 truncate">
                                {item.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 font-mono-tabular">
                                <span className="font-sans truncate max-w-[160px]">
                                  {vehTitle}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-sans truncate max-w-[140px]">
                                  {distTitle}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{Math.round(c.speedKmh)} km/h</span>
                                {extraVehs > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{extraVehs} autos</span>
                                  </>
                                )}
                                {extraNpcs > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{extraNpcs} NPCs</span>
                                  </>
                                )}
                                {extraObs > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{extraObs} obstáculos</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleLoadSavedCrash(item, false)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#222836] border border-white/15 text-slate-100 rounded-md hover:bg-[#2d3548] whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Cargar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLoadSavedCrash(item, true)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-amber-400 text-slate-950 rounded-md hover:bg-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>Chocar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSavedCrash(item.id)}
                                aria-label={`Eliminar choque ${item.name}`}
                                className="p-1 text-slate-400 hover:text-red-400 shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: IA Director de Choques (< 10s) */}
          {dockTab === 'ai_director' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch">
                <textarea
                  rows={2}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleGenerateAiCrash();
                    }
                  }}
                  placeholder="Describe el choque que quieres (ej: 'Un deportivo salta por una mega rampa entre martillos péndulo, sierras giratorias, púas y barriles explosivos' o 'Choque frontal bajo tormenta')..."
                  className="flex-1 bg-[#0f1219] border border-white/15 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none focus:border-emerald-400"
                />
                <div className="flex flex-col justify-between gap-2 sm:w-56 shrink-0">
                  <button
                    type="button"
                    disabled={aiLoading || !aiPrompt.trim()}
                    onClick={() => handleGenerateAiCrash()}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {aiLoading
                        ? `Creando (${aiElapsedSec.toFixed(1)}s)...`
                        : aiAutoLaunch
                        ? 'Crear y Chocar Ahora'
                        : 'Preparar Escenario IA'}
                    </span>
                  </button>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={aiAutoLaunch}
                      onChange={(e) => setAiAutoLaunch(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>Lanzar choque al terminar</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  'Avión Jumbo 747 choca contra el rascacielos central en tormenta',
                  'Choque frontal entre tráiler con barriles explosivos y autobús escolar bajo lluvia',
                  'Superdeportivo a 290 km/h embiste autos y peatones en el cruce con nieve',
                ].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    disabled={aiLoading}
                    onClick={() => handleGenerateAiCrash(idea)}
                    className="p-2 text-left text-[11px] text-slate-300 bg-[#0f1219] border border-white/10 rounded-lg hover:border-emerald-400/50 hover:text-emerald-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {idea}
                  </button>
                ))}
              </div>

              {aiSummary && (
                <div className="flex items-center justify-between gap-3 bg-emerald-500/10 border border-emerald-400/35 rounded-lg px-3 py-2 text-emerald-200">
                  <span className="font-medium">{aiSummary.text}</span>
                  <span className="font-mono-tabular text-[11px] text-emerald-300 shrink-0">
                    {(aiSummary.durationMs / 1000).toFixed(1)}s
                  </span>
                </div>
              )}

              {aiError && (
                <div className="bg-red-500/15 border border-red-400/40 rounded-lg px-3 py-2 text-red-200 text-xs">
                  {aiError}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Camera, Time Scale & Visual Optics Submenu */}
          {dockTab === 'camera' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCameraSubTab('view')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold cursor-pointer ${
                    cameraSubTab === 'view'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Vista y Tiempo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCameraSubTab('visuals')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-semibold cursor-pointer ${
                    cameraSubTab === 'visuals'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#0f1219] border-white/10 text-slate-300'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Óptica, Brillo y Efectos</span>
                </button>
              </div>

              {cameraSubTab === 'view' && (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Vista de Cámara:</span>
                    {CAMERA_OPTIONS.map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => handleCameraChange(cam.id)}
                        className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                          cameraMode === cam.id
                            ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-[#0f1219] border-white/10 text-slate-300 hover:text-white'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleCycleSpectate}
                      className="px-3 py-1.5 rounded-lg border border-sky-400/40 bg-[#1a2232] text-sky-300 font-semibold hover:bg-[#243046] cursor-pointer"
                    >
                      Cambiar Auto (F5)
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">Velocidad del Tiempo:</span>
                    {[0.25, 0.5, 1.0].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => handleTimeScaleChange(spd)}
                        className={`px-3 py-1.5 rounded-lg border font-mono-tabular cursor-pointer ${
                          timeScale === spd
                            ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-[#0f1219] border-white/10 text-slate-300'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {cameraSubTab === 'visuals' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="bg-[#0f1219] border border-white/10 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300 font-semibold">Brillo (Exposición)</span>
                      <span className="font-mono-tabular text-amber-300">
                        {Math.round(cameraVisuals.exposure * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Brillo de escena"
                      min={0.45}
                      max={1.35}
                      step={0.02}
                      value={cameraVisuals.exposure}
                      onChange={(e) => handleUpdateVisuals({ exposure: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="bg-[#0f1219] border border-white/10 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300 font-semibold">Campo de Visión (FOV)</span>
                      <span className="font-mono-tabular text-amber-300">{cameraVisuals.fov}°</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Campo de visión FOV"
                      min={42}
                      max={85}
                      step={1}
                      value={cameraVisuals.fov}
                      onChange={(e) => handleUpdateVisuals({ fov: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="bg-[#0f1219] border border-white/10 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-slate-300 font-semibold">
                        <Sparkles className="w-3 h-3 text-amber-400" />
                        <span>Resplandor (Bloom)</span>
                      </span>
                      <span className="font-mono-tabular text-amber-300">
                        {cameraVisuals.bloom.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Intensidad de bloom"
                      min={0}
                      max={0.4}
                      step={0.01}
                      value={cameraVisuals.bloom}
                      onChange={(e) => handleUpdateVisuals({ bloom: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="bg-[#0f1219] border border-white/10 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300 font-semibold">Distancia de Cámara</span>
                      <span className="font-mono-tabular text-amber-300">
                        {cameraVisuals.followDistance.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Distancia de cámara"
                      min={0.65}
                      max={1.75}
                      step={0.05}
                      value={cameraVisuals.followDistance}
                      onChange={(e) => handleUpdateVisuals({ followDistance: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="bg-[#0f1219] border border-white/10 rounded-lg p-2.5 flex flex-col justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleUpdateVisuals({ cameraShake: !cameraVisuals.cameraShake })}
                      className={`w-full px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                        cameraVisuals.cameraShake
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#161b26] border-white/10 text-slate-400'
                      }`}
                    >
                      Vibración: {cameraVisuals.cameraShake ? 'Sí' : 'No'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateVisuals({
                          exposure: 0.86,
                          fov: 56,
                          bloom: 0.11,
                          followDistance: 1.0,
                          cameraShake: true,
                        })
                      }
                      className="w-full px-2.5 py-1 rounded-md border border-white/15 bg-[#1a202c] text-slate-200 hover:bg-[#232b3b] cursor-pointer"
                    >
                      Restablecer Óptica
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3D Rotating Vehicle Garage Selector Modal */}
      {garageMode && (
        <VehicleGarageModal
          currentVehicleId={garageMode === 'player' ? config.vehicle : draftVehicleId}
          mode={garageMode === 'player' ? 'player' : 'spawn_extra'}
          onSelect={(vehId) => {
            if (garageMode === 'player') {
              handleUpdateConfig({ vehicle: vehId });
            } else {
              setDraftVehicleId(vehId);
            }
            setGarageMode(null);
          }}
          onClose={() => setGarageMode(null)}
        />
      )}

      {/* 3D Rotating Obstacle Selector Modal */}
      {obstacleModalMode && (
        <ObstacleGarageModal
          mode={obstacleModalMode}
          currentPreset={config.obstaclePreset}
          currentFreeKind={draftObsKind}
          onSelectFrontal={(preset) => {
            handleUpdateConfig({ obstaclePreset: preset });
            setObstacleModalMode(null);
          }}
          onSelectFree={(kind) => {
            setDraftObsKind(kind);
            setObstacleModalMode(null);
          }}
          onClose={() => setObstacleModalMode(null)}
        />
      )}

      {/* Medical Forensic & Survival Report Modal */}
      {report && (
        <MedicalReportModal
          report={report}
          onRetry={handleReset}
          onCustomize={() => {
            setReport(null);
            engineRef.current?.resumeFromReport();
            setDockOpen(true);
            setDockTab('customize');
          }}
          onClose={() => {
            setReport(null);
            engineRef.current?.resumeFromReport();
          }}
        />
      )}
    </div>
  );
}
