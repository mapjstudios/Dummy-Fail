import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { getVehicleSpec } from '../data/vehicleCatalog';
import { crashAudio } from '../engine/sound';
import {
  BodyPartId,
  CameraMode,
  CameraVisualSettings,
  CargoKind,
  CrashCustomConfig,
  CustomNpcSpawn,
  CustomObstacleSpawn,
  CustomVehicleSpawn,
  EditorEntityTarget,
  ImpactCallout,
  LiveTelemetry3D,
  MedicalReport,
  NpcContextMenuState,
  PathPoint3D,
  PlacementMode,
  SpectateTargetInfo,
  WeatherType,
} from '../types/simulation3d';
import {
  BreakableGlassPane,
  buildOpenCity3D,
  CityBuildResult,
  DestructibleBuildingSection,
  getDistrictPreset,
  getTerrainHeight,
} from './city';
import { EditorGizmo3D, GizmoAxis, PathVisualizer3D } from './editorGizmo';
import { NpcDummy3D, NpcPatrolRoute } from './npcDummy3d';
import { ParticleSystem3D } from './particles3d';
import { Ragdoll3D, SeatedPosture } from './ragdoll3d';
import { getWaterSurfaceY, createSkyCloudsAndWater, SkyWaterRig } from './skyWater';
import { createCityTextures, disposeCityTextures, ProceduralTextureSet } from './textures';
import { DestructibleVehicle3D } from './vehicles3d';

// Pre-allocated math helpers (Zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _right = new THREE.Vector3();
const _left = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _invQ = new THREE.Quaternion();
const _localHit = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _seatEulerTmp = new THREE.Euler();
const _precipDummy = new THREE.Object3D();

interface TrafficCar {
  vehicle: DestructibleVehicle3D;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCoord: number;
  headingRad: number;
  cruiseSpeed: number;
  currentSpeed: number;
  hit: boolean;
}

interface CustomAiVehicle {
  id: string;
  vehicle: DestructibleVehicle3D;
  spawnPos: THREE.Vector3;
  headingDeg: number;
  headingRad: number;
  cruiseSpeed: number;
  waypoints?: PathPoint3D[];
  waypointIdx: number;
  hit: boolean;
  fallCrashed?: boolean;
}

interface CustomObstacle {
  id?: string;
  mesh: THREE.Object3D;
  auxMesh?: THREE.Object3D;
  auxBody?: CANNON.Body;
  body: CANNON.Body;
  headingDeg: number;
  rotX: number;
  stepTrap?: (dt: number, worldTime: number) => void;
}

export class CityCrashEngine3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private visualSettings: CameraVisualSettings = {
    exposure: 0.86,
    fov: 56,
    bloom: 0.11,
    followDistance: 1.0,
    cameraShake: true,
  };
  private activeWeather: WeatherType = 'sunny';
  private precipMesh: THREE.InstancedMesh | null = null;
  private precipMat: THREE.MeshBasicMaterial | null = null;
  private precipOffsets: Float32Array | null = null;
  private precipCount = 0;
  private stormLightningTimer = 4.5;
  private stormFlashIntensity = 0;

  private world: CANNON.World;
  private groundMat: CANNON.Material;
  private vehicleMat: CANNON.Material;
  private ragdollMat: CANNON.Material;
  private propMat: CANNON.Material;

  private textures: ProceduralTextureSet;
  private skyWater: SkyWaterRig;
  private city: CityBuildResult;
  private particles: ParticleSystem3D;
  private gizmo: EditorGizmo3D;
  private pathViz: PathVisualizer3D;

  private playerVehicle: DestructibleVehicle3D | null = null;
  private ragdoll: Ragdoll3D | null = null;
  private trafficCars: TrafficCar[] = [];
  private customAiVehicles: CustomAiVehicle[] = [];
  private npcDummies: NpcDummy3D[] = [];
  private npcByWalkBody = new Map<CANNON.Body, NpcDummy3D>();
  private activeNpcRagdolls = 0;
  private customObstacles: CustomObstacle[] = [];
  private cargoProps: { mesh: THREE.Mesh; body: CANNON.Body; kind: CargoKind; detonated?: boolean }[] = [];
  private familyDummies: {
    ragdoll: Ragdoll3D;
    seatOffset: THREE.Vector3;
    posture: SeatedPosture;
    ejected: boolean;
  }[] = [];
  private buildingRubble: { mesh: THREE.Mesh; body: CANNON.Body; lastNpcCheckMs?: number }[] = [];
  private rubbleBodies = new Set<CANNON.Body>();
  private buildingDamageMeshes: { parent: THREE.Object3D; obj: THREE.Object3D }[] = [];
  private buildingFires: {
    x: number;
    y: number;
    z: number;
    life: number;
    building?: DestructibleBuildingSection;
    localOffset?: THREE.Vector3;
  }[] = [];
  private disposableExtras: { dispose: () => void }[] = [];

  public config: CrashCustomConfig;
  public cameraMode: CameraMode = 'follow';
  public timeScale = 1.0;
  private spectateIndex = 0;
  private playerWaypointIdx = 1;

  public phase: 'READY' | 'RUNNING' | 'FINISHED' = 'READY';
  private launched = false;
  private manualActive = false;
  private ejected = false;
  private airbagDeployed = false;
  private hasCrashed = false;
  private waterBodyStates = new WeakMap<
    CANNON.Body,
    { splashed: boolean; submergeSec: number; skipCount: number; lastBubbleSec: number }
  >();
  private reportShownForCurrentRun = false;
  private impactSpeedKmh = 0;
  private elapsedSec = 0;
  private worldTime = 0;
  private settleTimer = 0;
  private peakG = 0;
  private currentG = 0;
  private damageScore = 0;
  private partsDetached = 0;
  private screenShake = 0;
  private autoSlowMoTimer = 0;
  private currentSteerRad = 0;
  private lastCrushCalloutMs = 0;
  private lastShredCalloutMs = 0;

  // Editor Gizmo & Path Drawing State
  private placementMode: PlacementMode = null;
  private selectedTarget: EditorEntityTarget | null = null;
  private activeGizmoAxis: GizmoAxis | null = null;
  private gizmoStartObjPos = new THREE.Vector3();
  private gizmoStartHit = new THREE.Vector3();
  private gizmoStartHeadingDeg = 0;
  private gizmoStartAngleRad = 0;
  private gizmoDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private isDrawingPath = false;
  private liveStrokePoints: PathPoint3D[] = [];
  private pointerDownX = 0;
  private pointerDownY = 0;
  private rightDownX = 0;
  private rightDownY = 0;
  private lastHoverCheckMs = 0;
  private editorRaycaster = new THREE.Raycaster();
  private editorMouse = new THREE.Vector2();

  // Live Crash Camera Drag (Hold Left-Click during RUNNING / Free Drive)
  private isCameraDragging = false;
  private camDragLastX = 0;
  private camDragLastY = 0;
  private userCamActive = false;
  private userCamYaw = 0;
  private userCamPitch = 0.28;
  private fpYawOffset = 0;
  private fpPitchOffset = 0;

  private keys: Record<string, boolean> = {};
  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;

  private onTelemetry?: (t: LiveTelemetry3D) => void;
  private onFinished?: (report: MedicalReport) => void;
  private onCallout?: (callout: ImpactCallout) => void;
  private onSpectateChange?: (info: SpectateTargetInfo) => void;
  private onSelectTarget?: (target: EditorEntityTarget | null) => void;
  private onCommitEntityTransform?: (target: EditorEntityTarget, pos: PathPoint3D, headingDeg: number) => void;
  private onCommitDrawnPath?: (
    target: { kind: 'player' } | { kind: 'vehicle'; id: string } | { kind: 'npc'; id: string },
    waypoints: PathPoint3D[]
  ) => void;
  private onPlacePoint?: (pt: PathPoint3D) => void;
  private onNpcRightClick?: (menu: NpcContextMenuState) => void;
  private calloutIdSeq = 1;
  private uiSyncTimer = 0;

  constructor(
    container: HTMLElement,
    initialConfig: CrashCustomConfig,
    callbacks: {
      onTelemetry?: (t: LiveTelemetry3D) => void;
      onFinished?: (report: MedicalReport) => void;
      onCallout?: (callout: ImpactCallout) => void;
      onSpectateChange?: (info: SpectateTargetInfo) => void;
      onSelectTarget?: (target: EditorEntityTarget | null) => void;
      onCommitEntityTransform?: (target: EditorEntityTarget, pos: PathPoint3D, headingDeg: number) => void;
      onCommitDrawnPath?: (
        target: { kind: 'player' } | { kind: 'vehicle'; id: string } | { kind: 'npc'; id: string },
        waypoints: PathPoint3D[]
      ) => void;
      onPlacePoint?: (pt: PathPoint3D) => void;
      onNpcRightClick?: (menu: NpcContextMenuState) => void;
      onContextLost?: () => void;
    }
  ) {
    this.container = container;
    this.config = { ...initialConfig };
    this.onTelemetry = callbacks.onTelemetry;
    this.onFinished = callbacks.onFinished;
    this.onCallout = callbacks.onCallout;
    this.onSpectateChange = callbacks.onSpectateChange;
    this.onSelectTarget = callbacks.onSelectTarget;
    this.onCommitEntityTransform = callbacks.onCommitEntityTransform;
    this.onCommitDrawnPath = callbacks.onCommitDrawnPath;
    this.onPlacePoint = callbacks.onPlacePoint;
    this.onNpcRightClick = callbacks.onNpcRightClick;

    // 1. Software WebGL detection (only affects rendering cost)
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. WebGLRenderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.visualSettings.exposure;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    if (callbacks.onContextLost) {
      this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        callbacks.onContextLost?.();
      });
    }

    // 3. Scene, Environment Map, Balanced Sky/Sun/Clouds/Water, Lighting & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ab4cf);
    this.scene.fog = new THREE.FogExp2(0x9ab4cf, 0.00145);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.78;
    pmremGenerator.dispose();

    this.textures = createCityTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.skyWater = createSkyCloudsAndWater(this.scene, this.textures.waterNormal, this.isSoftwareGl);

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x3b3530, 0.58);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(0xffe6c7, 1.82);
    sun.position.copy(this.skyWater.sunDirection).multiplyScalar(195);
    sun.castShadow = !this.isSoftwareGl;
    const shadowSize = Math.min(4096, this.renderer.capabilities.maxTextureSize || 2048);
    sun.shadow.mapSize.width = shadowSize;
    sun.shadow.mapSize.height = shadowSize;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 420;
    const d = 82;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.radius = 2.2;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.022;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;

    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.36);
    rim.position.set(-110, 52, -120);
    this.scene.add(rim);
    this.rimLight = rim;

    const bounce = new THREE.DirectionalLight(0xfed7aa, 0.18);
    bounce.position.set(45, -18, 60);
    this.scene.add(bounce);

    this.initPrecipitationRig();

    // 4. Camera, OrbitControls & Balanced Post-Processing Pipeline (GPU only)
    const cw = container.clientWidth || window.innerWidth;
    const ch = container.clientHeight || window.innerHeight;
    const aspect = cw / ch;
    this.camera = new THREE.PerspectiveCamera(this.visualSettings.fov, aspect, 0.25, 950);

    if (!this.isSoftwareGl) {
      const msaaRt = new THREE.WebGLRenderTarget(cw, ch, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(this.renderer, msaaRt);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(cw, ch);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(cw, ch),
        this.visualSettings.bloom,
        0.35,
        1.18
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.composer.addPass(new FXAAPass());
    }
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 320;
    this.controls.enabled = false;

    // 5. Physics World (cannon-es)
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.82, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;

    this.groundMat = new CANNON.Material('ground');
    this.vehicleMat = new CANNON.Material('vehicle');
    this.ragdollMat = new CANNON.Material('ragdoll');
    this.propMat = new CANNON.Material('prop');

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMat, this.vehicleMat, {
        friction: 0.24,
        restitution: 0.02,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMat, this.ragdollMat, {
        friction: 0.85,
        restitution: 0.05,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.vehicleMat, this.ragdollMat, {
        friction: 0.65,
        restitution: 0.1,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.vehicleMat, this.vehicleMat, {
        friction: 0.45,
        restitution: 0.08,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMat, this.propMat, {
        friction: 0.65,
        restitution: 0.15,
      })
    );

    // 6. Build City, Particles, Editor Gizmo & Path Visualizer
    this.city = buildOpenCity3D(this.world, this.textures, this.groundMat, this.propMat);
    this.scene.add(this.city.group);
    this.particles = new ParticleSystem3D(this.scene);
    this.gizmo = new EditorGizmo3D(this.scene);
    this.pathViz = new PathVisualizer3D(this.scene);

    // 7. Initial Scenario Spawn
    this.setupScenario(initialConfig);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handleCanvasPointerDown, { capture: true });
    window.addEventListener('pointermove', this.handleCanvasPointerMove);
    window.addEventListener('pointerup', this.handleCanvasPointerUp);
    window.addEventListener('pointercancel', this.handleCameraDragCancel);
    window.addEventListener('blur', this.handleCameraDragCancel);
    this.renderer.domElement.addEventListener('wheel', this.handleCanvasWheel, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.handleCanvasContextMenu);

    this.lastTime = performance.now();
    this.startLoop();
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  };

  private isMovementKey(code: string): boolean {
    return (
      code === 'KeyW' ||
      code === 'KeyS' ||
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    );
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    this.keys[e.code] = true;

    // In Editor mode (READY & !freeDriveMode), WASD moves the free-roam camera across the map!
    const inEditorMode = this.phase === 'READY' && !this.config.freeDriveMode;
    if (inEditorMode) {
      if (e.code === 'F5') {
        e.preventDefault();
        this.cycleSpectateCamera();
      }
      return;
    }

    // Driving / Active Ragdoll mode: WASD drives vehicle or moves character in walking modes
    if (this.isMovementKey(e.code)) {
      if (this.phase === 'READY' || this.phase === 'FINISHED') {
        // After crashing and exiting a vehicle, holding movement keys must NOT walk the ejected ragdoll
        if (this.playerVehicle && this.ragdoll?.active) {
          return;
        }
        this.phase = 'RUNNING';
        this.launched = true;
        this.manualActive = true;
        this.settleTimer = 0;
        this.syncEditorOrbitMode();
        if (!this.playerVehicle && this.ragdoll && !this.ragdoll.active) {
          this.ragdoll.setKinematic(false);
        }
      } else if (this.phase === 'RUNNING' && (!this.playerVehicle || !this.ragdoll?.active)) {
        this.manualActive = true;
      }
    }

    if (e.code === 'F5') {
      e.preventDefault();
      this.cycleSpectateCamera();
      return;
    }

    if (e.code === 'KeyE') {
      e.preventDefault();
      if (e.repeat) return;
      if (this.phase === 'READY' || this.phase === 'FINISHED') {
        this.phase = 'RUNNING';
        this.launched = true;
        this.manualActive = true;
        this.syncEditorOrbitMode();
      }
      this.triggerEjectOrJump();
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      if (this.phase === 'READY' || this.phase === 'FINISHED') {
        this.phase = 'RUNNING';
        this.launched = true;
        this.manualActive = true;
        this.syncEditorOrbitMode();
      }
      if (!this.playerVehicle || this.ragdoll?.active) {
        this.triggerEjectOrJump();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private getSpectateTargets(): { label: string; vehicle: DestructibleVehicle3D | null }[] {
    const playerLabel =
      this.config.vehicle === 'pedestrian'
        ? 'Peatón (Jugador)'
        : `${getVehicleSpec(this.config.vehicle).name} (Tú)`;
    const list: { label: string; vehicle: DestructibleVehicle3D | null }[] = [
      { label: playerLabel, vehicle: this.playerVehicle },
    ];
    this.customAiVehicles.forEach((cv, idx) => {
      list.push({
        label: `Extra #${idx + 1}: ${cv.vehicle.spec.name}`,
        vehicle: cv.vehicle,
      });
    });
    this.trafficCars.forEach((tc, idx) => {
      list.push({
        label: `Tráfico #${idx + 1}: ${tc.vehicle.spec.name}`,
        vehicle: tc.vehicle,
      });
    });
    return list;
  }

  public getSpectateInfo(): SpectateTargetInfo {
    const targets = this.getSpectateTargets();
    const idx = Math.min(this.spectateIndex, Math.max(0, targets.length - 1));
    return {
      index: idx,
      total: targets.length,
      label: targets[idx]?.label ?? 'Jugador',
    };
  }

  public cycleSpectateCamera(delta = 1): SpectateTargetInfo {
    const targets = this.getSpectateTargets();
    if (targets.length === 0) return { index: 0, total: 1, label: 'Jugador' };
    this.spectateIndex = (this.spectateIndex + delta + targets.length) % targets.length;
    const info = this.getSpectateInfo();
    this.onSpectateChange?.(info);
    if (this.cameraMode === 'orbit') {
      this.controls.target.copy(this.getFocusPosition());
      this.controls.update();
    }
    return info;
  }

  public resetSpectateToPlayer() {
    this.spectateIndex = 0;
    this.onSpectateChange?.(this.getSpectateInfo());
  }

  public setPlacementMode(mode: PlacementMode) {
    this.placementMode = mode;
    this.isDrawingPath = false;
    this.liveStrokePoints = [];
    this.refreshPathVisuals();
    this.syncEditorOrbitMode();
  }

  public selectEditorTarget(target: EditorEntityTarget | null) {
    this.selectedTarget = target;
    this.syncGizmoToSelection();
  }

  public getNpcSnapshot(npcId: string): CustomNpcSpawn | null {
    const found = (this.config.customNpcs ?? []).find((n) => n.id === npcId);
    if (found) return { ...found };
    const dummy = this.npcDummies.find((d) => d.id === npcId);
    if (!dummy) return null;
    const p = dummy.walkGroup.position;
    return {
      id: npcId,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      z: Math.round(p.z * 10) / 10,
      angleDeg: Math.round(((dummy.walkGroup.rotation.y * 180) / Math.PI) % 360),
      speed: 1.8,
      behavior: 'still',
      hasHelmet: false,
      vestColor: 0xf97316,
    };
  }

  private syncEditorOrbitMode() {
    const inEditor = this.phase === 'READY' && !this.config.freeDriveMode;
    const isDrawPath = this.placementMode?.kind === 'draw_path';
    this.controls.enabled =
      (inEditor && !isDrawPath && !this.isDrawingPath && !this.activeGizmoAxis) ||
      (this.cameraMode === 'orbit' && !isDrawPath);
    this.controls.enableRotate = inEditor
      ? !isDrawPath && !this.isDrawingPath && !this.activeGizmoAxis
      : this.cameraMode === 'orbit' && !isDrawPath;
    this.controls.enablePan = inEditor || this.cameraMode === 'orbit';
    this.controls.maxDistance = inEditor ? 320 : 140;
    this.pathViz.setVisible(inEditor || isDrawPath);
    if (!inEditor && !isDrawPath) {
      this.gizmo.setTarget(null, 0, this.camera.position);
      this.renderer.domElement.style.cursor = 'default';
    } else if (isDrawPath) {
      this.renderer.domElement.style.cursor = 'crosshair';
      if (inEditor) this.syncGizmoToSelection();
    } else {
      this.syncGizmoToSelection();
    }
  }

  private refreshPathVisuals() {
    const paths: { points: PathPoint3D[]; color: number }[] = [];
    if (this.config.playerWaypoints && this.config.playerWaypoints.length >= 2) {
      paths.push({ points: this.config.playerWaypoints, color: 0xfbbf24 });
    }
    for (const cv of this.config.customVehicles ?? []) {
      if (cv.waypoints && cv.waypoints.length >= 2) {
        paths.push({ points: cv.waypoints, color: 0x38bdf8 });
      }
    }
    for (const cn of this.config.customNpcs ?? []) {
      if (cn.waypoints && cn.waypoints.length >= 2) {
        paths.push({ points: cn.waypoints, color: 0x34d399 });
      }
    }
    let liveStroke: { points: PathPoint3D[]; color: number } | null = null;
    if (this.liveStrokePoints.length >= 2 && this.placementMode?.kind === 'draw_path') {
      const col =
        this.placementMode.target.kind === 'player'
          ? 0xfbbf24
          : this.placementMode.target.kind === 'vehicle'
          ? 0x38bdf8
          : 0x34d399;
      liveStroke = { points: this.liveStrokePoints, color: col };
    }
    this.pathViz.updatePaths(paths, liveStroke);
  }

  private getEntityTransform(target: EditorEntityTarget): { pos: THREE.Vector3; headingDeg: number } | null {
    if (target.kind === 'player') {
      if (this.playerVehicle) {
        const p = this.playerVehicle.body.position;
        const fwd = this.playerVehicle.getForwardDir();
        return {
          pos: new THREE.Vector3(p.x, p.y, p.z),
          headingDeg: Math.round(((Math.atan2(fwd.x, fwd.z) * 180) / Math.PI + 360) % 360),
        };
      }
      if (this.ragdoll) {
        return { pos: this.ragdoll.getPelvisPos(), headingDeg: this.config.playerHeadingDeg ?? 0 };
      }
    } else if (target.kind === 'vehicle') {
      const cv = this.customAiVehicles.find((v) => v.id === target.id);
      if (cv) {
        const p = cv.vehicle.body.position;
        return { pos: new THREE.Vector3(p.x, p.y, p.z), headingDeg: cv.headingDeg };
      }
    } else if (target.kind === 'npc') {
      const npc = this.npcDummies.find((n) => n.id === target.id);
      if (npc) {
        const p = npc.walkGroup.position;
        return {
          pos: new THREE.Vector3(p.x, p.y, p.z),
          headingDeg: Math.round((((npc.walkGroup.rotation.y * 180) / Math.PI) % 360 + 360) % 360),
        };
      }
    } else if (target.kind === 'obstacle') {
      const obs = this.customObstacles.find((o) => o.id === target.id);
      if (obs) {
        const p = obs.body.position;
        return { pos: new THREE.Vector3(p.x, p.y, p.z), headingDeg: obs.headingDeg };
      }
    }
    return null;
  }

  private applyLiveTargetTransform(target: EditorEntityTarget, pos: THREE.Vector3, headingDeg: number) {
    const rad = (headingDeg * Math.PI) / 180;
    if (target.kind === 'player') {
      if (this.playerVehicle) {
        this.playerVehicle.body.wakeUp();
        this.playerVehicle.body.position.set(pos.x, pos.y, pos.z);
        this.playerVehicle.body.quaternion.setFromEuler(0, rad, 0);
        this.playerVehicle.body.velocity.set(0, 0, 0);
        this.playerVehicle.body.angularVelocity.set(0, 0, 0);
        this.playerVehicle.syncMesh(0);
        this.syncSeatedPlayerRagdoll();
      } else if (this.ragdoll) {
        _q1.setFromEuler(_seatEulerTmp.set(0, rad, 0));
        this.ragdoll.positionSeatedAt(pos, _q1, new CANNON.Vec3(0, 0, 0), 'standing');
      }
    } else if (target.kind === 'vehicle') {
      const cv = this.customAiVehicles.find((v) => v.id === target.id);
      if (cv) {
        cv.headingDeg = headingDeg;
        cv.headingRad = rad;
        cv.vehicle.body.wakeUp();
        cv.vehicle.body.position.set(pos.x, pos.y, pos.z);
        cv.vehicle.body.quaternion.setFromEuler(0, rad, 0);
        cv.vehicle.body.velocity.set(0, 0, 0);
        cv.vehicle.body.angularVelocity.set(0, 0, 0);
        cv.vehicle.syncMesh(0);
      }
    } else if (target.kind === 'npc') {
      const npc = this.npcDummies.find((n) => n.id === target.id);
      if (npc) {
        npc.setEditorTransform(pos.x, pos.y, pos.z, headingDeg);
      }
    } else if (target.kind === 'obstacle') {
      const obs = this.customObstacles.find((o) => o.id === target.id);
      if (obs) {
        obs.headingDeg = headingDeg;
        obs.body.position.set(pos.x, pos.y, pos.z);
        obs.body.quaternion.setFromEuler(obs.rotX, rad, 0, 'YXZ');
        obs.mesh.position.set(pos.x, pos.y, pos.z);
        obs.mesh.rotation.order = 'YXZ';
        obs.mesh.rotation.set(obs.rotX, rad, 0);
        if (obs.auxMesh) {
          const gh = Math.max(0, getTerrainHeight(pos.x, pos.z));
          obs.auxMesh.position.set(pos.x, gh, pos.z);
          obs.auxMesh.rotation.set(0, rad, 0);
        }
        if (obs.auxBody) {
          const gh = Math.max(0, getTerrainHeight(pos.x, pos.z));
          obs.auxBody.position.set(pos.x, gh, pos.z);
          obs.auxBody.quaternion.setFromEuler(0, rad, 0);
        }
      }
    }
    this.gizmo.setTarget(pos, headingDeg, this.camera.position);
  }

  private syncGizmoToSelection() {
    if (this.phase !== 'READY' || this.config.freeDriveMode || !this.selectedTarget) {
      this.gizmo.setTarget(null, 0, this.camera.position);
      return;
    }
    const tr = this.getEntityTransform(this.selectedTarget);
    if (!tr) {
      this.gizmo.setTarget(null, 0, this.camera.position);
      return;
    }
    this.gizmo.setTarget(tr.pos, tr.headingDeg, this.camera.position);
  }

  private updateEditorMouse(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.editorMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.editorMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  }

  private findEditorTargetFromObject(obj: THREE.Object3D | null): EditorEntityTarget | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData && cur.userData.editorTarget) {
        return cur.userData.editorTarget as EditorEntityTarget;
      }
      cur = cur.parent;
    }
    return null;
  }

  private pickEditorEntity(clientX: number, clientY: number, npcsOnly = false): EditorEntityTarget | null {
    if (!this.updateEditorMouse(clientX, clientY)) return null;
    this.editorRaycaster.setFromCamera(this.editorMouse, this.camera);

    const targets: THREE.Object3D[] = [];
    for (const npc of this.npcDummies) {
      if (!npc.hit && npc.id) targets.push(npc.walkGroup);
    }
    if (!npcsOnly) {
      if (this.playerVehicle) targets.push(this.playerVehicle.group);
      if (this.ragdoll && !this.playerVehicle) targets.push(this.ragdoll.group);
      for (const cv of this.customAiVehicles) targets.push(cv.vehicle.group);
      for (const obs of this.customObstacles) targets.push(obs.mesh);
    }

    const hits = this.editorRaycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (!h.object.visible) continue;
      const found = this.findEditorTargetFromObject(h.object);
      if (found) return found;
    }
    return null;
  }

  private handleCameraDragCancel = () => {
    if (this.isCameraDragging) {
      this.isCameraDragging = false;
      this.renderer.domElement.style.cursor = 'default';
    }
  };

  private handleCanvasWheel = (e: WheelEvent) => {
    if (this.controls.enabled) return;
    if (this.phase === 'READY' && !this.config.freeDriveMode) return;
    if (this.cameraMode === 'first_person') return;
    const step = e.deltaY > 0 ? 0.1 : -0.1;
    this.visualSettings.followDistance = THREE.MathUtils.clamp(
      (this.visualSettings.followDistance || 1.0) + step,
      0.55,
      2.6
    );
  };

  private getRouteFallbackY(target: { kind: 'player' } | { kind: 'vehicle'; id: string } | { kind: 'npc'; id: string }): number | undefined {
    const tr = this.getEntityTransform(target);
    if (!tr) return undefined;
    if (target.kind === 'player' && this.playerVehicle?.spec.archetype === 'aircraft') {
      return tr.pos.y;
    }
    if (target.kind === 'vehicle') {
      const cv = this.customAiVehicles.find((v) => v.id === target.id);
      if (cv?.vehicle.spec.archetype === 'aircraft') {
        return tr.pos.y;
      }
    }
    return undefined;
  }

  private downsampleRouteStroke(raw: PathPoint3D[]): PathPoint3D[] {
    if (raw.length <= 2) return raw;
    const out: PathPoint3D[] = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      const prev = out[out.length - 1];
      const cur = raw[i];
      if (Math.hypot(cur.x - prev.x, cur.z - prev.z) >= 4.0) {
        out.push(cur);
      }
    }
    const last = raw[raw.length - 1];
    const prev = out[out.length - 1];
    if (Math.hypot(last.x - prev.x, last.z - prev.z) >= 1.2) {
      out.push(last);
    } else if (out.length === 1) {
      out.push(last);
    } else {
      out[out.length - 1] = last;
    }
    return out;
  }

  private handleCanvasPointerDown = (e: PointerEvent) => {
    if (e.button === 2) {
      this.rightDownX = e.clientX;
      this.rightDownY = e.clientY;
      return;
    }
    if (e.button !== 0) return;

    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;

    // 1. Draw Path mode takes highest priority (works reliably without OrbitControls or camera-drag stealing events)
    if (this.placementMode?.kind === 'draw_path' && e.target === this.renderer.domElement) {
      e.preventDefault();
      e.stopPropagation();
      this.controls.enabled = false;
      this.controls.enableRotate = false;
      this.isDrawingPath = true;
      this.liveStrokePoints = [];

      const drawTarget = this.placementMode.target;
      const tr = this.getEntityTransform(drawTarget);
      const fallbackY = this.getRouteFallbackY(drawTarget);
      const pt = this.pickWorldPoint(e.clientX, e.clientY, { routeSurface: true, fallbackY });
      if (tr) {
        const gh = Math.max(0, getTerrainHeight(tr.pos.x, tr.pos.z));
        this.liveStrokePoints.push({
          x: Math.round(tr.pos.x * 10) / 10,
          y: Math.round((fallbackY !== undefined ? tr.pos.y : Math.max(gh, tr.pos.y)) * 10) / 10,
          z: Math.round(tr.pos.z * 10) / 10,
        });
      }
      if (pt) {
        const last = this.liveStrokePoints[0];
        if (!last || Math.hypot(pt.x - last.x, pt.z - last.z) >= 0.8) {
          this.liveStrokePoints.push(pt);
        }
      }
      this.refreshPathVisuals();
      return;
    }

    // Hold Left-Click to move/orbit camera freely while crash or free-drive is active
    if ((this.phase !== 'READY' || this.config.freeDriveMode) && this.cameraMode !== 'orbit') {
      this.isCameraDragging = true;
      this.camDragLastX = e.clientX;
      this.camDragLastY = e.clientY;
      if (this.cameraMode !== 'first_person' && !this.userCamActive) {
        const focus = this.getFocusPosition();
        const offX = this.camera.position.x - focus.x;
        const offY = this.camera.position.y - focus.y;
        const offZ = this.camera.position.z - focus.z;
        const hDist = Math.max(0.5, Math.hypot(offX, offZ));
        this.userCamYaw = Math.atan2(offX, offZ);
        this.userCamPitch = THREE.MathUtils.clamp(Math.atan2(offY, hDist), -0.1, 1.18);
        this.userCamActive = true;
      }
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.phase !== 'READY' || this.config.freeDriveMode) return;

    // 2. Check Roblox Studio Gizmo Handles first
    if (this.selectedTarget && this.gizmo.group.visible && this.updateEditorMouse(e.clientX, e.clientY)) {
      this.editorRaycaster.setFromCamera(this.editorMouse, this.camera);
      const gHits = this.editorRaycaster.intersectObjects(this.gizmo.hitHandles, false);
      if (gHits.length > 0) {
        const axis = gHits[0].object.userData.gizmoAxis as GizmoAxis | undefined;
        const tr = this.getEntityTransform(this.selectedTarget);
        if (axis && tr) {
          this.activeGizmoAxis = axis;
          this.controls.enabled = false;
          this.controls.enableRotate = false;
          this.gizmoStartObjPos.copy(tr.pos);
          this.gizmoStartHeadingDeg = tr.headingDeg;

          this.camera.getWorldDirection(_v1);
          if (axis === 'y') {
            _v2.set(_v1.x, 0, _v1.z);
            if (_v2.lengthSq() < 0.01) _v2.set(0, 0, 1);
            _v2.normalize();
            this.gizmoDragPlane.setFromNormalAndCoplanarPoint(_v2, tr.pos);
          } else if (axis === 'yaw') {
            this.gizmoDragPlane.setFromNormalAndCoplanarPoint(_v3.set(0, 1, 0), tr.pos);
          } else {
            // Horizontal X or Z drag: horizontal plane unless camera is nearly level
            if (Math.abs(_v1.y) > 0.25) {
              this.gizmoDragPlane.setFromNormalAndCoplanarPoint(_v3.set(0, 1, 0), tr.pos);
            } else {
              const normal = axis === 'x' ? _v3.set(0, 0, 1) : _v3.set(1, 0, 0);
              this.gizmoDragPlane.setFromNormalAndCoplanarPoint(normal, tr.pos);
            }
          }

          if (this.editorRaycaster.ray.intersectPlane(this.gizmoDragPlane, this.gizmoStartHit)) {
            if (axis === 'yaw') {
              this.gizmoStartAngleRad = Math.atan2(
                this.gizmoStartHit.x - tr.pos.x,
                this.gizmoStartHit.z - tr.pos.z
              );
            }
          }
          this.gizmo.setHoveredAxis(axis);
          return;
        }
      }
    }
  };

  private handleCanvasPointerMove = (e: PointerEvent) => {
    if (this.isDrawingPath && this.placementMode?.kind === 'draw_path') {
      const fallbackY = this.getRouteFallbackY(this.placementMode.target);
      const pt = this.pickWorldPoint(e.clientX, e.clientY, { routeSurface: true, fallbackY });
      if (pt) {
        const last = this.liveStrokePoints[this.liveStrokePoints.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.z - last.z) >= 1.5) {
          this.liveStrokePoints.push(pt);
          this.refreshPathVisuals();
        }
      }
      return;
    }

    if (this.isCameraDragging) {
      const dx = e.clientX - this.camDragLastX;
      const dy = e.clientY - this.camDragLastY;
      this.camDragLastX = e.clientX;
      this.camDragLastY = e.clientY;
      if (this.cameraMode === 'first_person') {
        this.fpYawOffset = THREE.MathUtils.clamp(this.fpYawOffset - dx * 0.0055, -1.7, 1.7);
        this.fpPitchOffset = THREE.MathUtils.clamp(this.fpPitchOffset - dy * 0.0045, -0.75, 0.75);
      } else {
        this.userCamYaw -= dx * 0.0075;
        this.userCamPitch = THREE.MathUtils.clamp(this.userCamPitch + dy * 0.0055, -0.08, 1.22);
      }
      return;
    }

    if (this.placementMode?.kind === 'draw_path') {
      this.renderer.domElement.style.cursor = 'crosshair';
      return;
    }

    if (this.phase !== 'READY' || this.config.freeDriveMode) return;

    if (this.activeGizmoAxis && this.selectedTarget) {
      if (!this.updateEditorMouse(e.clientX, e.clientY)) return;
      this.editorRaycaster.setFromCamera(this.editorMouse, this.camera);
      const hitPt = _v1;
      if (!this.editorRaycaster.ray.intersectPlane(this.gizmoDragPlane, hitPt)) return;

      const nextPos = _v2.copy(this.gizmoStartObjPos);
      let nextHeading = this.gizmoStartHeadingDeg;

      if (this.activeGizmoAxis === 'x') {
        nextPos.x = Math.round((this.gizmoStartObjPos.x + (hitPt.x - this.gizmoStartHit.x)) * 10) / 10;
      } else if (this.activeGizmoAxis === 'z') {
        nextPos.z = Math.round((this.gizmoStartObjPos.z + (hitPt.z - this.gizmoStartHit.z)) * 10) / 10;
      } else if (this.activeGizmoAxis === 'y') {
        nextPos.y = THREE.MathUtils.clamp(
          Math.round((this.gizmoStartObjPos.y + (hitPt.y - this.gizmoStartHit.y)) * 10) / 10,
          -1.5,
          120
        );
      } else if (this.activeGizmoAxis === 'yaw') {
        const curAngle = Math.atan2(hitPt.x - nextPos.x, hitPt.z - nextPos.z);
        const deltaDeg = ((curAngle - this.gizmoStartAngleRad) * 180) / Math.PI;
        nextHeading = Math.round((((this.gizmoStartHeadingDeg + deltaDeg) % 360) + 360) % 360);
      }

      this.applyLiveTargetTransform(this.selectedTarget, nextPos, nextHeading);
      return;
    }

    // Hover feedback for Gizmo handles (throttled)
    const now = performance.now();
    if (now - this.lastHoverCheckMs < 40) return;
    this.lastHoverCheckMs = now;

    if (this.placementMode) {
      this.renderer.domElement.style.cursor = 'crosshair';
      return;
    }

    if (this.selectedTarget && this.gizmo.group.visible && this.updateEditorMouse(e.clientX, e.clientY)) {
      this.editorRaycaster.setFromCamera(this.editorMouse, this.camera);
      const hits = this.editorRaycaster.intersectObjects(this.gizmo.hitHandles, false);
      const axis = (hits[0]?.object.userData.gizmoAxis as GizmoAxis | undefined) ?? null;
      this.gizmo.setHoveredAxis(axis);
      this.renderer.domElement.style.cursor = axis === 'y' ? 'ns-resize' : axis ? 'grab' : 'default';
    } else {
      this.gizmo.setHoveredAxis(null);
      this.renderer.domElement.style.cursor = 'default';
    }
  };

  private handleCanvasPointerUp = (e: PointerEvent) => {
    if (e.button !== 0) return;

    if (this.isDrawingPath && this.placementMode?.kind === 'draw_path') {
      this.isDrawingPath = false;
      const stroke = this.downsampleRouteStroke([...this.liveStrokePoints]);
      this.liveStrokePoints = [];
      const target = this.placementMode.target;
      this.syncEditorOrbitMode();
      if (stroke.length >= 2) {
        this.onCommitDrawnPath?.(target, stroke);
      }
      return;
    }

    if (this.isCameraDragging) {
      this.isCameraDragging = false;
      this.renderer.domElement.style.cursor = 'default';
      return;
    }
    if (this.phase !== 'READY' || this.config.freeDriveMode) return;

    if (this.activeGizmoAxis && this.selectedTarget) {
      const target = this.selectedTarget;
      this.activeGizmoAxis = null;
      this.gizmo.setHoveredAxis(null);
      this.syncEditorOrbitMode();
      const tr = this.getEntityTransform(target);
      if (tr) {
        this.onCommitEntityTransform?.(
          target,
          {
            x: Math.round(tr.pos.x * 10) / 10,
            y: Math.round(tr.pos.y * 10) / 10,
            z: Math.round(tr.pos.z * 10) / 10,
          },
          tr.headingDeg
        );
      }
      return;
    }

    const dragDist = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
    if (dragDist > 7) return;

    // Ignore clicks on overlay UI buttons
    if (e.target !== this.renderer.domElement) return;

    if (this.placementMode && this.placementMode.kind !== 'draw_path') {
      const pt = this.pickWorldPoint(e.clientX, e.clientY);
      if (pt) this.onPlacePoint?.(pt);
      return;
    }

    const picked = this.pickEditorEntity(e.clientX, e.clientY, false);
    this.selectEditorTarget(picked);
    this.onSelectTarget?.(picked);
  };

  private handleCanvasContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (this.phase !== 'READY' || this.config.freeDriveMode) return;
    const dragDist = Math.hypot(e.clientX - this.rightDownX, e.clientY - this.rightDownY);
    if (dragDist > 8) return;

    const npcHit = this.pickEditorEntity(e.clientX, e.clientY, true);
    if (npcHit && npcHit.kind === 'npc') {
      this.selectEditorTarget(npcHit);
      this.onSelectTarget?.(npcHit);
      this.onNpcRightClick?.({
        npcId: npcHit.id,
        screenX: e.clientX,
        screenY: e.clientY,
      });
    }
  };

  public pickWorldPoint(
    clientX: number,
    clientY: number,
    options?: { routeSurface?: boolean; fallbackY?: number }
  ): { x: number; y: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    // For aircraft altitude routes, keep drawn trajectory smoothly at flight altitude
    if (options?.routeSurface && options.fallbackY !== undefined && options.fallbackY > 3.5) {
      const airPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -options.fallbackY);
      const airPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(airPlane, airPt)) {
        return {
          x: Math.round(THREE.MathUtils.clamp(airPt.x, -300, 300) * 10) / 10,
          y: Math.round(options.fallbackY * 10) / 10,
          z: Math.round(THREE.MathUtils.clamp(airPt.z, -300, 300) * 10) / 10,
        };
      }
    }

    const targets: THREE.Object3D[] = [...this.city.group.children];
    for (const obs of this.customObstacles) {
      targets.push(obs.mesh);
    }
    const hits = raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (!h.object.visible) continue;
      if (options?.routeSurface) {
        if (h.object instanceof THREE.InstancedMesh) continue;
        const meshMat = (h.object as THREE.Mesh).material;
        const isTransparent = Array.isArray(meshMat)
          ? meshMat.some((m) => m.transparent)
          : Boolean((meshMat as THREE.Material | undefined)?.transparent);
        if (isTransparent) continue;
        if (h.face) {
          _v1.copy(h.face.normal).transformDirection(h.object.matrixWorld);
          if (_v1.y < 0.55) continue;
        }
      }
      return {
        x: Math.round(h.point.x * 10) / 10,
        y: Math.round(h.point.y * 10) / 10,
        z: Math.round(h.point.z * 10) / 10,
      };
    }

    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, pt)) {
      const gh = getTerrainHeight(pt.x, pt.z);
      return {
        x: Math.round(pt.x * 10) / 10,
        y: Math.round(Math.max(0, gh) * 10) / 10,
        z: Math.round(pt.z * 10) / 10,
      };
    }
    return null;
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    this.userCamActive = false;
    this.isCameraDragging = false;
    this.fpYawOffset = 0;
    this.fpPitchOffset = 0;
    this.syncEditorOrbitMode();
    if (mode === 'orbit') {
      const target = this.getFocusPosition();
      this.controls.target.copy(target);
      this.controls.update();
    }
  }

  public setupScenario(cfg: CrashCustomConfig, preserveCamera = false) {
    crashAudio.stopCrashMusic();
    this.config = { ...cfg };
    this.clearDynamicEntities();
    this.particles.clear();

    this.phase = cfg.freeDriveMode ? 'RUNNING' : 'READY';
    this.launched = cfg.freeDriveMode;
    this.manualActive = cfg.freeDriveMode;
    this.ejected = false;
    this.airbagDeployed = false;
    this.hasCrashed = false;
    this.waterBodyStates = new WeakMap();
    this.reportShownForCurrentRun = false;
    this.impactSpeedKmh = 0;
    this.elapsedSec = 0;
    this.settleTimer = 0;
    this.peakG = 0;
    this.currentG = 0;
    this.damageScore = 0;
    this.partsDetached = 0;
    this.screenShake = 0;
    this.autoSlowMoTimer = 0;
    this.currentSteerRad = 0;
    this.lastCrushCalloutMs = 0;
    this.lastShredCalloutMs = 0;
    this.activeNpcRagdolls = 0;
    this.userCamActive = false;
    this.isCameraDragging = false;
    this.fpYawOffset = 0;
    this.fpPitchOffset = 0;
    this.playerWaypointIdx = 1;

    // Reset breakable streetlamps and knockable roadside trees
    for (const dp of this.city.dynamicProps) {
      const [ix, iy, iz] = dp.initialPos;
      dp.body.position.set(ix, iy, iz);
      dp.body.quaternion.set(0, 0, 0, 1);
      dp.body.velocity.set(0, 0, 0);
      dp.body.angularVelocity.set(0, 0, 0);
      dp.body.sleep();
      dp.mesh.position.set(ix, iy, iz);
      dp.mesh.quaternion.set(0, 0, 0, 1);
    }

    // Reset destructible city buildings, modular structural tiers & breakable glass panes
    for (const b of this.city.buildings) {
      b.hp = b.maxHp;
      b.collapsed = false;
    }
    for (const sec of this.city.buildingSections) {
      sec.hp = sec.maxHp;
      sec.collapsed = false;
      sec.collapseAge = 0;
      sec.pivot.position.set(sec.x, sec.centerY, sec.z);
      sec.pivot.rotation.set(0, 0, 0);
      sec.body.type = CANNON.Body.STATIC;
      sec.body.mass = 0;
      sec.body.updateMassProperties();
      sec.body.velocity.set(0, 0, 0);
      sec.body.angularVelocity.set(0, 0, 0);
      sec.body.position.set(sec.x, sec.centerY, sec.z);
      sec.body.quaternion.set(0, 0, 0, 1);
      for (const panel of sec.facadePanels) {
        panel.visible = true;
      }
    }
    for (const gp of this.city.breakableGlassPanes) {
      gp.broken = false;
      gp.mesh.visible = true;
    }

    this.setWeather(cfg.weather ?? 'sunny');

    const preset = getDistrictPreset(cfg.district);
    const spawn = cfg.playerSpawnPos
      ? new THREE.Vector3(cfg.playerSpawnPos.x, cfg.playerSpawnPos.y, cfg.playerSpawnPos.z)
      : new THREE.Vector3(...preset.spawnPos);
    const groundAtSpawn = Math.max(0, getTerrainHeight(spawn.x, spawn.z));
    if (cfg.vehicle === 'pedestrian' && cfg.district === 'mountain_pass' && !cfg.playerSpawnPos) {
      spawn.y = Math.max(spawn.y, groundAtSpawn + 0.25);
    }
    const heading =
      cfg.playerHeadingDeg !== undefined
        ? (cfg.playerHeadingDeg * Math.PI) / 180
        : preset.headingRad + (cfg.launchAngleDeg * Math.PI) / 180;

    const playerSpec = cfg.vehicle !== 'pedestrian' ? getVehicleSpec(cfg.vehicle) : null;
    const hasCustomCargo = Boolean(cfg.cargoKind && cfg.cargoKind !== 'none' && (cfg.cargoCount ?? 0) > 0);

    if (cfg.vehicle !== 'pedestrian' && playerSpec) {
      const vSpawn = spawn.clone();
      if (!cfg.playerSpawnPos) {
        if (playerSpec.archetype === 'aircraft' && cfg.district === 'airport') {
          vSpawn.y = Math.max(14, groundAtSpawn + 14);
        } else if (playerSpec.archetype === 'boat') {
          vSpawn.y = Math.max(vSpawn.y, groundAtSpawn + playerSpec.h * 0.52);
        } else {
          vSpawn.y = Math.max(vSpawn.y, groundAtSpawn + Math.max(0.75, playerSpec.h * 0.55));
        }
      } else if (playerSpec.archetype !== 'aircraft' && playerSpec.archetype !== 'boat') {
        vSpawn.y = Math.max(vSpawn.y, groundAtSpawn + Math.max(0.75, playerSpec.h * 0.55));
      }
      this.playerVehicle = new DestructibleVehicle3D(
        this.world,
        this.scene,
        this.vehicleMat,
        this.propMat,
        cfg.vehicle,
        vSpawn,
        heading,
        undefined,
        true,
        hasCustomCargo
      );
      this.playerVehicle.group.traverse((obj) => {
        obj.userData.editorTarget = { kind: 'player' };
      });

      this.playerVehicle.body.addEventListener(
        'collide',
        (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
          if (!this.launched || !this.playerVehicle) return;
          const relVel = Math.abs(e.contact.getImpactVelocityAlongNormal());
          // Ignore minor suspension compression / runway wheel touchdowns on flat ground
          const softGroundLimit = this.playerVehicle.spec.archetype === 'aircraft' ? 9.5 : 6.5;
          if (e.body.mass === 0 && Math.abs(e.contact.ni.y) > 0.78 && relVel < softGroundLimit) return;

          const body = this.playerVehicle.body;
          const otherMass = e.body.mass;
          // Weight collision energy by mass ratio so hitting a 75kg NPC dummy doesn't crush/explode a 1500kg car!
          const massFactor =
            otherMass <= 0 ? 1.0 : Math.min(1.0, (2.0 * otherMass) / (body.mass + otherMass));
          const effectiveVel = relVel * massFactor;
          if (effectiveVel < 4.5) return;

          const isBi = e.contact.bi === body;
          const rVec = isBi ? e.contact.ri : e.contact.rj;
          const contactWorldX = body.position.x + rVec.x;
          const contactWorldY = body.position.y + rVec.y;
          const contactWorldZ = body.position.z + rVec.z;

          _invQ.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w).invert();
          _localHit.set(rVec.x, rVec.y, rVec.z).applyQuaternion(_invQ);

          const speedKmhNow = Math.round(body.velocity.length() * 3.6);
          if (!this.hasCrashed && effectiveVel > 8.5) {
            this.hasCrashed = true;
            this.impactSpeedKmh = Math.max(speedKmhNow, Math.round(effectiveVel * 3.6));
          }

          const hitBuilding = this.city.buildingByBody.get(e.body);
          if (hitBuilding && effectiveVel >= 7.0) {
            this.handleBuildingCollision(
              hitBuilding,
              _v1.set(contactWorldX, contactWorldY, contactWorldZ),
              effectiveVel,
              body.mass,
              this.playerVehicle.spec.archetype === 'aircraft'
            );
          }

          const prevWheels = this.playerVehicle.detachedWheelFlags.filter(Boolean).length;
          const detached = this.playerVehicle.applyImpactDestruction(
            effectiveVel,
            (gx, gy, gz) => {
              const pv = this.playerVehicle!.body.velocity;
              this.particles.spawnGlass(gx, gy, gz, 18, pv.x, pv.y, pv.z, 7.5, 1.0);
            },
            _localHit
          );
          const nowWheels = this.playerVehicle.detachedWheelFlags.filter(Boolean).length;
          if (nowWheels > prevWheels) {
            this.emitCallout('¡EJE ROTO · RUEDA DESPRENDIDA!', 'orange');
          }
          this.partsDetached += detached;

          this.particles.spawnSparks(
            contactWorldX,
            contactWorldY,
            contactWorldZ,
            Math.min(26, Math.round(effectiveVel * 1.25))
          );
          if (this.city.treeBodies.has(e.body)) {
            if (effectiveVel < 12.0) {
              e.body.sleep();
            } else {
              this.particles.spawnLeaves(
                contactWorldX,
                contactWorldY + 1.8,
                contactWorldZ,
                Math.min(28, Math.round(effectiveVel * 1.4))
              );
              this.emitCallout('¡CHOQUE CONTRA ÁRBOL!', 'orange');
            }
          }
          if (effectiveVel > 8.5) {
            this.particles.spawnSmoke(contactWorldX, contactWorldY + 0.35, contactWorldZ, 3, true);
          }

          this.screenShake = Math.min(1.3, effectiveVel * 0.042);
          crashAudio.playImpact(
            Math.min(1, effectiveVel / 30),
            this.city.treeBodies.has(e.body) ? 'body' : 'metal',
            this.timeScale < 0.6
          );

          if (effectiveVel > 16 && this.autoSlowMoTimer <= 0) {
            this.autoSlowMoTimer = 0.65;
          }

          if (this.ragdoll && !this.ragdoll.active && effectiveVel > 6.5) {
            const massIntrusion =
              otherMass > body.mass * 1.8
                ? Math.min(1.9, 1 + Math.log10(otherMass / Math.max(150, body.mass)) * 0.65)
                : 1.0;
            const gBase = effectiveVel * 2.45 * massIntrusion;
            const arch = this.playerVehicle.spec.archetype;
            if (cfg.airbag && (arch === 'car' || arch === 'heavy')) {
              this.airbagDeployed = true;
            }

            const openCockpit = arch === 'moto' || arch === 'micromobility';
            if (cfg.pose === 'hang_on' || (openCockpit && effectiveVel > 8.5) || (!cfg.seatbelt && effectiveVel > 13.5)) {
              this.ejectRagdollFromVehicle(effectiveVel);
            } else {
              const severeIntrusion = otherMass >= 4000 && body.mass < otherMass * 0.45 && effectiveVel > 8.5;
              const headMit = (this.airbagDeployed ? 0.35 : 0.72) * (severeIntrusion ? 1.45 : 1.0);
              const chestMit = (this.airbagDeployed ? 0.42 : 0.68) * (severeIntrusion ? 1.45 : 1.0);
              const crushMass = otherMass >= 2500 && severeIntrusion ? otherMass : 0;
              this.ragdoll.applyInstantTrauma('head', gBase * headMit, crushMass);
              this.ragdoll.applyInstantTrauma('chest', gBase * chestMit, crushMass);
              this.ragdoll.applyInstantTrauma('pelvis', gBase * 0.55, crushMass);
              this.peakG = Math.max(this.peakG, Math.round(gBase * headMit * 10) / 10);
              this.currentG = Math.round(gBase * headMit * 10) / 10;
              this.damageScore += Math.round(gBase * 18);
            }
          }

          // Family Mode impact & ejection check for all 3 passenger dummies
          if (this.familyDummies.length > 0 && effectiveVel > 7.5) {
            const gFam = effectiveVel * 2.15;
            const fwd = this.playerVehicle.getForwardDir();
            for (const fam of this.familyDummies) {
              if (fam.ejected || fam.ragdoll.active) continue;
              if (!cfg.seatbelt && effectiveVel > 12.2) {
                fam.ejected = true;
                fam.ragdoll.setIgnoreBodyTemporarily(this.playerVehicle.body, 0.45);
                const ejSpd = Math.min(22, Math.max(6.5, effectiveVel * 0.65));
                fam.ragdoll.launchWithPose(
                  'normal',
                  fwd.x * ejSpd + (Math.random() - 0.5) * 2.0,
                  3.2 + Math.random() * 1.5,
                  fwd.z * ejSpd + (Math.random() - 0.5) * 2.0
                );
              } else {
                const mit = cfg.airbag ? 0.45 : 0.78;
                fam.ragdoll.applyInstantTrauma('head', gFam * mit);
                fam.ragdoll.applyInstantTrauma('chest', gFam * mit);
                fam.ragdoll.applyInstantTrauma('pelvis', gFam * 0.52);
              }
            }
          }
        }
      );
    }

    const dummyPos = spawn.clone();
    if (this.playerVehicle) {
      dummyPos.y += cfg.pose === 'hang_on' ? 1.25 : 0.3;
    }

    const partLabels: Record<BodyPartId, string> = {
      head: 'CRÁNEO',
      neck: 'CUELLO',
      chest: 'TÓRAX',
      pelvis: 'PELVIS',
      arms: 'BRAZO',
      legs: 'PIERNA',
    };

    this.ragdoll = new Ragdoll3D(
      this.world,
      this.ragdollMat,
      dummyPos,
      cfg.helmet,
      (_pos, gForce, part: BodyPartId, fracturedNow: boolean) => {
        this.peakG = Math.max(this.peakG, Math.round(gForce * 10) / 10);
        this.currentG = Math.round(gForce * 10) / 10;
        this.damageScore += Math.round(gForce * 22);
        if (fracturedNow) {
          crashAudio.playImpact(Math.min(1, gForce / 40), 'bone', this.timeScale < 0.6);
          this.emitCallout(`¡IMPACTO EN ${partLabels[part]}!`, 'red');
          if (this.autoSlowMoTimer <= 0) {
            this.autoSlowMoTimer = 0.5;
          }
        } else if (gForce > 18) {
          crashAudio.playImpact(Math.min(1, gForce / 55), 'body', this.timeScale < 0.6);
        }
      }
    );
    this.scene.add(this.ragdoll.group);
    if (this.playerVehicle) {
      this.ragdoll.setVisible(true);
      this.syncSeatedPlayerRagdoll();
    } else if (cfg.freeDriveMode) {
      this.ragdoll.setVisible(true);
    }
    if (!this.playerVehicle) {
      this.ragdoll.group.traverse((obj) => {
        obj.userData.editorTarget = { kind: 'player' };
      });
    }

    if (this.playerVehicle && hasCustomCargo && cfg.cargoKind) {
      this.spawnPlayerCargo(cfg.cargoKind, cfg.cargoCount ?? 4);
    }
    if (
      this.playerVehicle &&
      playerSpec &&
      (playerSpec.archetype === 'car' || playerSpec.archetype === 'heavy') &&
      !['kart', 'formula1', 'buggy', 'golf_cart'].includes(playerSpec.shapeKind) &&
      this.playerVehicle.passengerSeats.length >= 1
    ) {
      this.spawnFamilyOccupants(cfg.helmet);
    }

    if (cfg.obstaclePreset !== 'none') {
      this.spawnPresetObstacles(spawn, heading, cfg.obstaclePreset);
    }
    if (cfg.customObstacles?.length) {
      this.spawnUserCustomObstacles(cfg.customObstacles);
    }

    this.spawnCityTraffic(cfg.trafficDensity);
    if (cfg.customVehicles?.length) {
      this.spawnCustomVehicles(cfg.customVehicles);
    }
    this.spawnNpcDummies(cfg.customNpcs ?? []);

    const totalTargets = 1 + this.customAiVehicles.length + this.trafficCars.length;
    if (this.spectateIndex >= totalTargets) {
      this.spectateIndex = 0;
    }
    this.onSpectateChange?.(this.getSpectateInfo());

    this.refreshPathVisuals();
    this.syncEditorOrbitMode();

    if (!preserveCamera) {
      const focus = this.getFocusPosition();
      const fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
      this.camera.position.copy(focus).addScaledVector(fwd, -13).add(new THREE.Vector3(0, 6.2, 0));
      this.controls.target.copy(focus);
      this.camera.lookAt(focus);
      this.controls.update();
    }
    this.syncGizmoToSelection();
    this.emitTelemetry();
  }

  private spawnPresetObstacles(
    origin: THREE.Vector3,
    heading: number,
    preset: CrashCustomConfig['obstaclePreset']
  ) {
    const dir = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const dist = this.config.vehicle === 'plane' ? 120 : this.config.vehicle === 'pedestrian' ? 12 : 44;
    const target =
      this.config.district === 'mountain_pass'
        ? new THREE.Vector3(0, 0, -162)
        : origin.clone().addScaledVector(dir, dist);
    target.y = Math.max(0, getTerrainHeight(target.x, target.z));

    const addObs = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      mass: number,
      color: number,
      rotX = 0
    ) => {
      const groundAtObs = Math.max(0, getTerrainHeight(x, z));
      const obsY = y + groundAtObs;
      const geo = new THREE.BoxGeometry(w, h, d);
      const isConcrete = preset === 'ramp';
      const mat = new THREE.MeshStandardMaterial({
        map: isConcrete ? this.textures.hazardStripe : undefined,
        normalMap: isConcrete ? this.textures.concreteWallNormal : undefined,
        normalScale: new THREE.Vector2(0.5, 0.5),
        color: isConcrete ? 0xffffff : color,
        roughness: 0.72,
      });
      this.disposableExtras.push(geo, mat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, obsY, z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(rotX, heading, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const body = new CANNON.Body({
        mass,
        material: mass > 0 ? this.propMat : this.groundMat,
        shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
        position: new CANNON.Vec3(x, obsY, z),
      });
      body.quaternion.setFromEuler(rotX, heading, 0, 'YXZ');
      this.world.addBody(body);
      this.customObstacles.push({
        mesh,
        body,
        headingDeg: Math.round((heading * 180) / Math.PI),
        rotX,
      });
    };

    if (preset === 'ramp') {
      const rampPos =
        this.config.district === 'mountain_pass'
          ? target
          : target.clone().addScaledVector(dir, -16);
      const rRotX = -0.26;
      const rH = 0.45;
      const rD = 9.5;
      const rFlushY = Math.sin(Math.abs(rRotX)) * (rD * 0.5) - Math.cos(rRotX) * (rH * 0.5) + 0.04;
      addObs(rampPos.x, rFlushY, rampPos.z, 6.5, rH, rD, 0, 0xf59e0b, rRotX);
    } else if (preset === 'explosive_barrels') {
      const barrelBase =
        this.config.district === 'mega_ramp'
          ? new THREE.Vector3(45, 0, 44)
          : target;
      const barrelGeo = new THREE.CylinderGeometry(0.48, 0.48, 1.35, 14);
      const barrelMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.38,
        metalness: 0.55,
      });
      this.disposableExtras.push(barrelGeo, barrelMat);

      for (let r = 0; r < 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const offset = c * 1.4;
          const bx = barrelBase.x + Math.cos(heading) * offset + dir.x * r * 1.5;
          const bz = barrelBase.z - Math.sin(heading) * offset + dir.z * r * 1.5;
          const by = Math.max(0, getTerrainHeight(bx, bz)) + 0.7 + r * 1.38;

          const mesh = new THREE.Mesh(barrelGeo, barrelMat);
          mesh.position.set(bx, by, bz);
          mesh.castShadow = true;
          this.scene.add(mesh);

          const body = new CANNON.Body({
            mass: 35,
            material: this.propMat,
            shape: new CANNON.Cylinder(0.48, 0.48, 1.35, 10),
            position: new CANNON.Vec3(bx, by, bz),
          });
          let detonated = false;
          body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
            if (detonated || !this.launched) return;
            const rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
            if (rel < 3.0) return;
            detonated = true;
            this.triggerExplosionBlast(body.position, 18, 1500, '¡BARRIL EXPLOSIVO!');
            mesh.visible = false;
          });
          this.world.addBody(body);
          this.customObstacles.push({ mesh, body, headingDeg: 0, rotX: 0 });
        }
      }
    } else if (preset === 'speed_bumps') {
      for (let i = 0; i < 5; i++) {
        const bp = origin.clone().addScaledVector(dir, 14 + i * 5.2);
        addObs(bp.x, 0.16, bp.z, 9.0, 0.34, 0.9, 0, 0xfacc15, -0.18);
      }
    } else if (preset === 'minefield') {
      const padGeo = new THREE.CylinderGeometry(0.9, 1.05, 0.16, 14);
      const padMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xef4444,
        emissiveIntensity: 1.2,
        roughness: 0.35,
      });
      this.disposableExtras.push(padGeo, padMat);

      for (let i = 0; i < 6; i++) {
        const lateral = ((i % 3) - 1) * 2.5;
        const forward = 18 + Math.floor(i / 3) * 14;
        const mx = origin.x + dir.x * forward + Math.cos(heading) * lateral;
        const mz = origin.z + dir.z * forward - Math.sin(heading) * lateral;
        const my = Math.max(0, getTerrainHeight(mx, mz)) + 0.09;

        const mesh = new THREE.Mesh(padGeo, padMat);
        mesh.position.set(mx, my, mz);
        this.scene.add(mesh);

        const body = new CANNON.Body({
          mass: 0,
          material: this.propMat,
          shape: new CANNON.Cylinder(0.95, 1.05, 0.18, 10),
          position: new CANNON.Vec3(mx, my, mz),
        });
        let triggered = false;
        body.addEventListener('collide', () => {
          if (triggered || !this.launched) return;
          triggered = true;
          this.triggerExplosionBlast(body.position, 22, 900, '¡MINA DETONADA!');
          mesh.visible = false;
        });
        this.world.addBody(body);
        this.customObstacles.push({ mesh, body, headingDeg: 0, rotX: 0 });
      }
    } else if (preset === 'crates') {
      const basePos =
        this.config.district === 'scaffold_site'
          ? new THREE.Vector3(45, 0, -29)
          : target;

      for (let r = 0; r < 3; r++) {
        for (let c = -1; c <= 1; c++) {
          const offset = c * 1.45;
          addObs(
            basePos.x + Math.cos(heading) * offset,
            0.65 + r * 1.3,
            basePos.z - Math.sin(heading) * offset,
            1.25,
            1.25,
            1.25,
            45,
            0xb45309
          );
        }
      }
    } else if (preset === 'traffic_jam') {
      for (let i = -1; i <= 1; i++) {
        const pos = target
          .clone()
          .add(new THREE.Vector3(Math.cos(heading) * i * 3.5, 0, -Math.sin(heading) * i * 3.5));
        pos.y = Math.max(0, getTerrainHeight(pos.x, pos.z)) + 0.9;
        const parked = new DestructibleVehicle3D(
          this.world,
          this.scene,
          this.vehicleMat,
          this.propMat,
          i === 0 ? 'van' : 'sedan',
          pos,
          heading + Math.PI / 2,
          i === 0 ? 0x38bdf8 : 0x64748b,
          false
        );
      this.trafficCars.push({
        vehicle: parked,
        axis: 'x',
        dir: 1,
        laneCoord: pos.z,
        headingRad: heading + Math.PI / 2,
        cruiseSpeed: 0,
        currentSpeed: 0,
        hit: true,
      });
    }
  }
}

  private spawnUserCustomObstacles(list: CustomObstacleSpawn[]) {
    const barrelGeo = new THREE.CylinderGeometry(0.48, 0.48, 1.35, 14);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.55 });
    const padGeo = new THREE.CylinderGeometry(0.9, 1.05, 0.16, 14);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xef4444,
      emissiveIntensity: 1.2,
      roughness: 0.35,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.35 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.16 });
    const springPadMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.55,
      roughness: 0.35,
    });
    const oilMat = new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      roughness: 0.04,
      metalness: 0.35,
      clearcoat: 1.0,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      normalMap: this.textures.concreteWallNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.85,
    });
    this.disposableExtras.push(
      barrelGeo,
      barrelMat,
      padGeo,
      padMat,
      steelMat,
      chromeMat,
      springPadMat,
      oilMat,
      concreteMat
    );

    const applySpikeHitToBody = (hitBody: CANNON.Body) => {
      if (this.playerVehicle && hitBody === this.playerVehicle.body) {
        this.playerVehicle.applyImpactDestruction(22, (gx, gy, gz) =>
          this.particles.spawnSparks(gx, gy, gz, 10)
        );
        hitBody.velocity.x *= 0.82;
        hitBody.velocity.z *= 0.82;
        hitBody.angularVelocity.y += (Math.random() > 0.5 ? 1 : -1) * 3.8;
        this.emitCallout('¡TRAMPA DE PÚAS · LLANTAS PONCHADAS!', 'red');
        return;
      }
      const cv = this.customAiVehicles.find((c) => c.vehicle.body === hitBody);
      if (cv) {
        cv.hit = true;
        cv.vehicle.applyImpactDestruction(22, (gx, gy, gz) =>
          this.particles.spawnSparks(gx, gy, gz, 8)
        );
        hitBody.angularVelocity.y += (Math.random() > 0.5 ? 1 : -1) * 3.6;
        return;
      }
      const tc = this.trafficCars.find((t) => t.vehicle.body === hitBody);
      if (tc) {
        tc.hit = true;
        tc.vehicle.applyImpactDestruction(22, (gx, gy, gz) =>
          this.particles.spawnSparks(gx, gy, gz, 8)
        );
        hitBody.angularVelocity.y += (Math.random() > 0.5 ? 1 : -1) * 3.6;
      }
    };

    list.forEach((item, idx) => {
      const heading = (item.headingDeg * Math.PI) / 180;
      const gh = Math.max(0, getTerrainHeight(item.x, item.z));
      const baseY = item.y !== undefined ? Math.max(item.y, gh) : gh;

      if (item.kind === 'explosive_barrel') {
        const by = baseY + 0.7;
        const mesh = new THREE.Mesh(barrelGeo, barrelMat);
        mesh.position.set(item.x, by, item.z);
        mesh.castShadow = true;
        mesh.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(mesh);

        const body = new CANNON.Body({
          mass: 35,
          material: this.propMat,
          shape: new CANNON.Cylinder(0.48, 0.48, 1.35, 10),
          position: new CANNON.Vec3(item.x, by, item.z),
        });
        let detonated = false;
        body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
          if (detonated || !this.launched) return;
          const rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
          if (rel < 3.0) return;
          detonated = true;
          this.triggerExplosionBlast(body.position, 18, 1500, '¡BARRIL EXPLOSIVO!');
          mesh.visible = false;
        });
        this.world.addBody(body);
        this.customObstacles.push({ id: item.id, mesh, body, headingDeg: item.headingDeg, rotX: 0 });
      } else if (item.kind === 'mine') {
        const my = baseY + 0.09;
        const mesh = new THREE.Mesh(padGeo, padMat);
        mesh.position.set(item.x, my, item.z);
        mesh.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(mesh);

        const body = new CANNON.Body({
          mass: 0,
          material: this.propMat,
          shape: new CANNON.Cylinder(0.95, 1.05, 0.18, 10),
          position: new CANNON.Vec3(item.x, my, item.z),
        });
        let triggered = false;
        body.addEventListener('collide', () => {
          if (triggered || !this.launched) return;
          triggered = true;
          this.triggerExplosionBlast(body.position, 22, 900, '¡MINA DETONADA!');
          mesh.visible = false;
        });
        this.world.addBody(body);
        this.customObstacles.push({ id: item.id, mesh, body, headingDeg: item.headingDeg, rotX: 0 });
      } else if (item.kind === 'spring_trap') {
        const sy = baseY + 0.18;
        const grp = new THREE.Group();
        const baseGeo = new THREE.BoxGeometry(4.8, 0.14, 4.8);
        const padTopGeo = new THREE.BoxGeometry(4.4, 0.22, 4.4);
        const coilGeo = new THREE.CylinderGeometry(0.45, 0.5, 0.28, 12);
        this.disposableExtras.push(baseGeo, padTopGeo, coilGeo);
        const baseM = new THREE.Mesh(baseGeo, steelMat);
        baseM.position.y = -0.1;
        const padTop = new THREE.Mesh(padTopGeo, springPadMat);
        padTop.position.y = 0.08;
        const coil = new THREE.Mesh(coilGeo, chromeMat);
        coil.position.y = -0.02;
        grp.add(baseM, coil, padTop);
        grp.position.set(item.x, sy, item.z);
        grp.rotation.set(0, heading, 0);
        grp.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(grp);

        const body = new CANNON.Body({
          mass: 0,
          material: this.propMat,
          shape: new CANNON.Box(new CANNON.Vec3(2.3, 0.18, 2.3)),
          position: new CANNON.Vec3(item.x, sy, item.z),
        });
        body.quaternion.setFromEuler(0, heading, 0);
        let lastFireMs = 0;
        let popTimer = 0;
        body.addEventListener('collide', (e: { body: CANNON.Body }) => {
          if (!this.launched || e.body.mass <= 0) return;
          const now = performance.now();
          if (now - lastFireMs < 650) return;
          lastFireMs = now;
          popTimer = 0.35;
          e.body.wakeUp();
          e.body.velocity.y = Math.max(e.body.velocity.y + 18, 20);
          e.body.angularVelocity.x += (Math.random() - 0.5) * 4.2;
          e.body.angularVelocity.z += (Math.random() - 0.5) * 4.2;
          this.particles.spawnSparks(body.position.x, body.position.y + 0.5, body.position.z, 18);
          crashAudio.playLaunch();
          this.emitCallout('¡TRAMPA CATAPULTA ACTIVADA!', 'gold');
        });
        this.world.addBody(body);
        this.customObstacles.push({
          id: item.id,
          mesh: grp,
          body,
          headingDeg: item.headingDeg,
          rotX: 0,
          stepTrap: (dt: number) => {
            if (popTimer > 0) {
              popTimer = Math.max(0, popTimer - dt);
              padTop.position.y = 0.08 + Math.sin((popTimer / 0.35) * Math.PI) * 1.15;
            } else {
              padTop.position.y = 0.08;
            }
          },
        });
      } else if (item.kind === 'spike_strip') {
        const sy = baseY + 0.1;
        const grp = new THREE.Group();
        const barGeo = new THREE.BoxGeometry(8.8, 0.14, 1.1);
        const barMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.65, metalness: 0.4 });
        const spikeGeo = new THREE.ConeGeometry(0.085, 0.36, 7);
        this.disposableExtras.push(barGeo, barMat, spikeGeo);
        const strip = new THREE.Mesh(barGeo, barMat);
        strip.castShadow = true;
        grp.add(strip);
        for (let i = -7; i <= 7; i++) {
          const sp = new THREE.Mesh(spikeGeo, chromeMat);
          sp.position.set(i * 0.56, 0.22, 0);
          grp.add(sp);
        }
        grp.position.set(item.x, sy, item.z);
        grp.rotation.set(0, heading, 0);
        grp.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(grp);

        const body = new CANNON.Body({
          mass: 0,
          material: this.propMat,
          shape: new CANNON.Box(new CANNON.Vec3(4.4, 0.16, 0.58)),
          position: new CANNON.Vec3(item.x, sy, item.z),
        });
        body.quaternion.setFromEuler(0, heading, 0);
        let lastSpikeMs = 0;
        body.addEventListener('collide', (e: { body: CANNON.Body }) => {
          if (!this.launched || e.body.mass <= 0) return;
          const now = performance.now();
          if (now - lastSpikeMs < 350) return;
          lastSpikeMs = now;
          applySpikeHitToBody(e.body);
        });
        this.world.addBody(body);
        this.customObstacles.push({ id: item.id, mesh: grp, body, headingDeg: item.headingDeg, rotX: 0 });
      } else if (item.kind === 'oil_slick') {
        const oy = baseY + 0.04;
        const discGeo = new THREE.CylinderGeometry(4.4, 4.6, 0.06, 22);
        this.disposableExtras.push(discGeo);
        const mesh = new THREE.Mesh(discGeo, oilMat);
        mesh.position.set(item.x, oy, item.z);
        mesh.receiveShadow = true;
        mesh.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(mesh);

        const body = new CANNON.Body({
          mass: 0,
          collisionResponse: false,
          shape: new CANNON.Cylinder(4.3, 4.3, 0.35, 14),
          position: new CANNON.Vec3(item.x, oy + 0.15, item.z),
        });
        let lastOilMs = 0;
        body.addEventListener('collide', (e: { body: CANNON.Body }) => {
          if (!this.launched || e.body.mass <= 0) return;
          const now = performance.now();
          if (now - lastOilMs < 400) return;
          lastOilMs = now;
          e.body.angularVelocity.y += (Math.random() > 0.5 ? 1 : -1) * 4.8;
          this.emitCallout('¡CHARCO DE ACEITE · DERRAPE!', 'orange');
        });
        this.world.addBody(body);
        this.customObstacles.push({ id: item.id, mesh, body, headingDeg: item.headingDeg, rotX: 0 });
      } else if (item.kind === 'pendulum_hammer') {
        const gantry = new THREE.Group();
        const postGeo = new THREE.BoxGeometry(0.65, 7.2, 0.65);
        const beamGeo = new THREE.BoxGeometry(12.4, 0.65, 0.75);
        const rodGeo = new THREE.CylinderGeometry(0.16, 0.16, 5.0, 10);
        const headGeo = new THREE.CylinderGeometry(1.05, 1.05, 2.5, 16);
        this.disposableExtras.push(postGeo, beamGeo, rodGeo, headGeo);

        const leftPost = new THREE.Mesh(postGeo, steelMat);
        leftPost.position.set(-5.7, 3.6, 0);
        const rightPost = new THREE.Mesh(postGeo, steelMat);
        rightPost.position.set(5.7, 3.6, 0);
        const topBeam = new THREE.Mesh(beamGeo, steelMat);
        topBeam.position.set(0, 7.1, 0);
        leftPost.castShadow = true;
        rightPost.castShadow = true;
        topBeam.castShadow = true;
        gantry.add(leftPost, rightPost, topBeam);
        gantry.position.set(item.x, baseY, item.z);
        gantry.rotation.set(0, heading, 0);
        this.scene.add(gantry);

        const gantryBody = new CANNON.Body({
          mass: 0,
          material: this.groundMat,
          position: new CANNON.Vec3(item.x, baseY, item.z),
        });
        gantryBody.quaternion.setFromEuler(0, heading, 0);
        gantryBody.addShape(new CANNON.Box(new CANNON.Vec3(0.325, 3.6, 0.325)), new CANNON.Vec3(-5.7, 3.6, 0));
        gantryBody.addShape(new CANNON.Box(new CANNON.Vec3(0.325, 3.6, 0.325)), new CANNON.Vec3(5.7, 3.6, 0));
        gantryBody.addShape(new CANNON.Box(new CANNON.Vec3(6.2, 0.325, 0.375)), new CANNON.Vec3(0, 7.1, 0));
        this.world.addBody(gantryBody);

        const hammerGroup = new THREE.Group();
        const rodMesh = new THREE.Mesh(rodGeo, chromeMat);
        rodMesh.position.y = 2.5;
        const headMesh = new THREE.Mesh(headGeo, barrelMat);
        headMesh.rotation.x = Math.PI / 2;
        headMesh.castShadow = true;
        hammerGroup.add(rodMesh, headMesh);
        hammerGroup.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(hammerGroup);

        const pivotH = 6.9;
        const armLen = 5.1;
        const phase = idx * 1.15;
        const body = new CANNON.Body({
          mass: 0,
          type: CANNON.Body.KINEMATIC,
          material: this.propMat,
          position: new CANNON.Vec3(item.x, baseY + pivotH - armLen, item.z),
        });
        const cylHeadQuat = new CANNON.Quaternion();
        cylHeadQuat.setFromEuler(Math.PI / 2, 0, 0);
        body.addShape(new CANNON.Cylinder(1.05, 1.05, 2.5, 12), new CANNON.Vec3(0, 0, 0), cylHeadQuat);
        body.addShape(new CANNON.Box(new CANNON.Vec3(0.16, 2.4, 0.16)), new CANNON.Vec3(0, 2.5, 0));
        body.quaternion.setFromEuler(0, heading, 0);
        let lastHitMs = 0;
        body.addEventListener('collide', (e: { body: CANNON.Body }) => {
          if (!this.launched || e.body.mass <= 0) return;
          const now = performance.now();
          if (now - lastHitMs < 250) return;
          lastHitMs = now;
          e.body.wakeUp();
          e.body.velocity.x += body.velocity.x * 0.8;
          e.body.velocity.z += body.velocity.z * 0.8;
          e.body.velocity.y += 4.5;
          this.particles.spawnSparks(body.position.x, body.position.y, body.position.z, 22);
          crashAudio.playImpact(0.85, 'metal', this.timeScale < 0.6);
          this.emitCallout('¡IMPACTO DE MARTILLO PÉNDULO!', 'red');
        });
        this.world.addBody(body);

        const obsRec: CustomObstacle = {
          id: item.id,
          mesh: hammerGroup,
          auxMesh: gantry,
          auxBody: gantryBody,
          body,
          headingDeg: item.headingDeg,
          rotX: 0,
          stepTrap: (_dt: number, worldTime: number) => {
            const curH = (obsRec.headingDeg * Math.PI) / 180;
            const gx = gantry.position.x;
            const gy = gantry.position.y;
            const gz = gantry.position.z;
            const freq = 2.5;
            const amp = 1.02;
            const angle = Math.sin(worldTime * freq + phase) * amp;
            const dAngle = Math.cos(worldTime * freq + phase) * amp * freq;
            const lx = Math.sin(angle) * armLen;
            const ly = pivotH - Math.cos(angle) * armLen;
            const cosH = Math.cos(curH);
            const sinH = Math.sin(curH);
            body.position.set(gx + lx * cosH, gy + ly, gz - lx * sinH);
            body.quaternion.setFromEuler(0, curH, angle, 'YXZ');
            const tangSpeed = Math.cos(angle) * armLen * dAngle;
            const vUp = Math.sin(angle) * armLen * dAngle;
            body.velocity.set(tangSpeed * cosH, vUp, -tangSpeed * sinH);
          },
        };
        this.customObstacles.push(obsRec);
      } else if (item.kind === 'spinning_blade') {
        const sy = baseY + 0.95;
        const grp = new THREE.Group();
        const hubGeo = new THREE.CylinderGeometry(0.62, 0.78, 1.35, 14);
        const bladeGeo1 = new THREE.BoxGeometry(8.8, 0.18, 0.7);
        const bladeGeo2 = new THREE.BoxGeometry(0.7, 0.18, 8.8);
        const hubMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.3 });
        this.disposableExtras.push(hubGeo, bladeGeo1, bladeGeo2, hubMat);
        const hub = new THREE.Mesh(hubGeo, hubMat);
        hub.position.y = -0.25;
        const b1 = new THREE.Mesh(bladeGeo1, chromeMat);
        const b2 = new THREE.Mesh(bladeGeo2, chromeMat);
        b1.castShadow = true;
        b2.castShadow = true;
        grp.add(hub, b1, b2);
        grp.position.set(item.x, sy, item.z);
        grp.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(grp);

        const body = new CANNON.Body({
          mass: 0,
          type: CANNON.Body.KINEMATIC,
          material: this.propMat,
          position: new CANNON.Vec3(item.x, sy, item.z),
        });
        body.addShape(new CANNON.Box(new CANNON.Vec3(4.4, 0.28, 0.45)));
        body.addShape(new CANNON.Box(new CANNON.Vec3(0.45, 0.28, 4.4)));
        body.addShape(new CANNON.Cylinder(0.62, 0.78, 1.35, 10), new CANNON.Vec3(0, -0.25, 0));
        let yaw = heading;
        let lastSliceMs = 0;
        body.addEventListener('collide', (e: { body: CANNON.Body }) => {
          if (!this.launched || e.body.mass <= 0) return;
          const now = performance.now();
          if (now - lastSliceMs < 240) return;
          lastSliceMs = now;
          e.body.wakeUp();
          e.body.velocity.y += 7.5;
          e.body.angularVelocity.y += 6.5;
          this.particles.spawnSparks(e.body.position.x, sy, e.body.position.z, 20);
          crashAudio.playImpact(0.75, 'metal', this.timeScale < 0.6);
          this.emitCallout('¡SIERRA GIRATORIA!', 'red');
        });
        this.world.addBody(body);
        this.customObstacles.push({
          id: item.id,
          mesh: grp,
          body,
          headingDeg: item.headingDeg,
          rotX: 0,
          stepTrap: (dt: number) => {
            yaw += 6.5 * dt;
            body.quaternion.setFromEuler(0, yaw, 0);
            body.angularVelocity.set(0, 6.5, 0);
          },
        });
      } else if (item.kind === 'concrete_barrier') {
        const w = 4.4;
        const h = 1.45;
        const d = 1.15;
        const cy = baseY + h / 2 + 0.02;
        const geo = new THREE.BoxGeometry(w, h, d);
        const stripeGeo = new THREE.BoxGeometry(w + 0.04, 0.28, d + 0.04);
        const stripeMat = new THREE.MeshStandardMaterial({ map: this.textures.hazardStripe, roughness: 0.6 });
        this.disposableExtras.push(geo, stripeGeo, stripeMat);
        const grp = new THREE.Group();
        const wall = new THREE.Mesh(geo, concreteMat);
        wall.castShadow = true;
        wall.receiveShadow = true;
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.position.y = 0.45;
        grp.add(wall, stripe);
        grp.position.set(item.x, cy, item.z);
        grp.rotation.set(0, heading, 0);
        grp.userData.editorTarget = { kind: 'obstacle', id: item.id };
        this.scene.add(grp);

        const body = new CANNON.Body({
          mass: 750,
          material: this.propMat,
          shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
          position: new CANNON.Vec3(item.x, cy, item.z),
        });
        body.quaternion.setFromEuler(0, heading, 0);
        this.world.addBody(body);
        this.customObstacles.push({ id: item.id, mesh: grp, body, headingDeg: item.headingDeg, rotX: 0 });
      } else {
        const isRamp = item.kind === 'ramp';
        const isMegaRamp = item.kind === 'mega_ramp_prop';
        const isBump = item.kind === 'speed_bump';
        const w = isMegaRamp ? 8.5 : isRamp ? 6.5 : isBump ? 8.5 : 1.4;
        const h = isMegaRamp ? 0.6 : isRamp ? 0.45 : isBump ? 0.34 : 1.4;
        const d = isMegaRamp ? 16.5 : isRamp ? 9.5 : isBump ? 0.9 : 1.4;
        const rotX = isMegaRamp ? -0.34 : isRamp ? -0.26 : isBump ? -0.18 : 0;
        const mass = item.kind === 'crate' ? 48 : 0;
        const flushOffset =
          isRamp || isMegaRamp
            ? Math.sin(Math.abs(rotX)) * (d * 0.5) - Math.cos(rotX) * (h * 0.5) + 0.04
            : isBump
            ? h * 0.5
            : h * 0.5 + 0.02;
        const oy = baseY + flushOffset;

        const geo = new THREE.BoxGeometry(w, h, d);
        const mat = new THREE.MeshStandardMaterial({
          map: isRamp || isMegaRamp ? this.textures.hazardStripe : undefined,
          normalMap: isRamp || isMegaRamp ? this.textures.concreteWallNormal : undefined,
          normalScale: new THREE.Vector2(0.5, 0.5),
          color: isRamp || isMegaRamp ? 0xffffff : isBump ? 0xfacc15 : 0xb45309,
          roughness: 0.72,
        });
        this.disposableExtras.push(geo, mat);

        const body = new CANNON.Body({
          mass,
          material: mass > 0 ? this.propMat : this.groundMat,
          shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
          position: new CANNON.Vec3(item.x, oy, item.z),
        });
        body.quaternion.setFromEuler(rotX, heading, 0, 'YXZ');

        let meshObj: THREE.Object3D;
        if (isRamp || isMegaRamp) {
          const grp = new THREE.Group();
          const deck = new THREE.Mesh(geo, mat);
          deck.castShadow = true;
          deck.receiveShadow = true;
          grp.add(deck);

          const legH = Math.max(0.8, Math.sin(Math.abs(rotX)) * (d * 0.9));
          const legGeo = new THREE.BoxGeometry(0.62, legH, 0.62);
          this.disposableExtras.push(legGeo);
          const invPitchT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -rotX);
          const downVec = new THREE.Vector3(0, -legH * 0.5, 0).applyQuaternion(invPitchT);
          const invPitchC = new CANNON.Quaternion();
          invPitchC.setFromEuler(-rotX, 0, 0);

          for (const sx of [-w * 0.42, w * 0.42]) {
            const lx = sx;
            const ly = -h * 0.5 + downVec.y;
            const lz = -d * 0.43 + downVec.z;
            const leg = new THREE.Mesh(legGeo, steelMat);
            leg.position.set(lx, ly, lz);
            leg.rotation.x = -rotX;
            leg.castShadow = true;
            leg.receiveShadow = true;
            grp.add(leg);
            body.addShape(new CANNON.Box(new CANNON.Vec3(0.31, legH * 0.5, 0.31)), new CANNON.Vec3(lx, ly, lz), invPitchC);
          }

          grp.position.set(item.x, oy, item.z);
          grp.rotation.order = 'YXZ';
          grp.rotation.set(rotX, heading, 0);
          grp.traverse((o) => {
            o.userData.editorTarget = { kind: 'obstacle', id: item.id };
          });
          meshObj = grp;
        } else {
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(item.x, oy, item.z);
          mesh.rotation.order = 'YXZ';
          mesh.rotation.set(rotX, heading, 0);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.editorTarget = { kind: 'obstacle', id: item.id };
          meshObj = mesh;
        }

        this.scene.add(meshObj);
        this.world.addBody(body);
        this.customObstacles.push({ id: item.id, mesh: meshObj, body, headingDeg: item.headingDeg, rotX });
      }
    });
  }

  private spawnCustomVehicles(list: CustomVehicleSpawn[]) {
    for (const item of list) {
      const spec = getVehicleSpec(item.vehicleId);
      const gh = Math.max(0, getTerrainHeight(item.x, item.z));
      const sy = item.y !== undefined ? Math.max(item.y, gh) : gh + Math.max(0.65, spec.h * 0.52);
      const heading = (item.headingDeg * Math.PI) / 180;
      const veh = new DestructibleVehicle3D(
        this.world,
        this.scene,
        this.vehicleMat,
        this.propMat,
        item.vehicleId,
        new THREE.Vector3(item.x, sy, item.z),
        heading,
        undefined,
        false
      );
      veh.group.traverse((obj) => {
        obj.userData.editorTarget = { kind: 'vehicle', id: item.id };
      });

      const entry: CustomAiVehicle = {
        id: item.id,
        vehicle: veh,
        spawnPos: new THREE.Vector3(item.x, sy, item.z),
        headingDeg: item.headingDeg,
        headingRad: heading,
        cruiseSpeed: item.speedKmh / 3.6,
        waypoints: item.waypoints,
        waypointIdx: 1,
        hit: item.speedKmh <= 0.1,
      };

      veh.body.addEventListener('collide', (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
        if (e.body.mass === 0 && Math.abs(e.contact.ni.y) > 0.85) return;
        const relVel = Math.abs(e.contact.getImpactVelocityAlongNormal());
        const otherMass = e.body.mass;
        const massFactor =
          otherMass <= 0 ? 1.0 : Math.min(1.0, (2.0 * otherMass) / (veh.body.mass + otherMass));
        const effectiveVel = relVel * massFactor;
        if (effectiveVel < 4.5) return;

        entry.hit = true;
        veh.body.angularDamping = 0.65;
        const isBi = e.contact.bi === veh.body;
        const rVec = isBi ? e.contact.ri : e.contact.rj;
        _invQ.set(veh.body.quaternion.x, veh.body.quaternion.y, veh.body.quaternion.z, veh.body.quaternion.w).invert();
        _localHit.set(rVec.x, rVec.y, rVec.z).applyQuaternion(_invQ);

        const hitBuilding = this.city.buildingByBody.get(e.body);
        if (hitBuilding && effectiveVel >= 7.0) {
          this.handleBuildingCollision(
            hitBuilding,
            _v1.set(
              veh.body.position.x + rVec.x,
              veh.body.position.y + rVec.y,
              veh.body.position.z + rVec.z
            ),
            effectiveVel,
            veh.body.mass,
            veh.spec.archetype === 'aircraft'
          );
        }

        const detached = veh.applyImpactDestruction(
          effectiveVel,
          (gx, gy, gz) => {
            const vv = veh.body.velocity;
            this.particles.spawnGlass(gx, gy, gz, 14, vv.x, vv.y, vv.z, 7.0, 0.95);
          },
          _localHit
        );
        this.partsDetached += detached;
        if (this.city.treeBodies.has(e.body)) {
          this.particles.spawnLeaves(
            veh.body.position.x + rVec.x,
            veh.body.position.y + rVec.y + 1.6,
            veh.body.position.z + rVec.z,
            18
          );
        }
        if (effectiveVel > 9) {
          this.particles.spawnSparks(veh.body.position.x + rVec.x, veh.body.position.y + rVec.y, veh.body.position.z + rVec.z, 10);
          this.particles.spawnSmoke(veh.body.position.x, veh.body.position.y + 0.5, veh.body.position.z, 2, true);
        }
      });

      this.customAiVehicles.push(entry);
    }
  }

  private spawnNpcDummies(customNpcs: CustomNpcSpawn[] = []) {
    const builtinBase: NpcPatrolRoute[] = [
      // Avenue sidewalks (safely outside driving lanes)
      { x1: -14, z1: 22, x2: -14, z2: 52, speed: 1.4, behavior: 'patrol' },
      { x1: 14, z1: 52, x2: 14, z2: 22, speed: 1.55, vestColor: 0x0ea5e9, behavior: 'patrol' },
      { x1: -14, z1: -24, x2: -14, z2: -58, speed: 1.3, behavior: 'patrol' },
      { x1: 14, z1: -58, x2: 14, z2: -24, speed: 1.45, hasHelmet: true, behavior: 'patrol' },
      // Bike park & plaza
      { x1: -36, z1: 30, x2: -36, z2: 54, speed: 1.4, hasHelmet: true, behavior: 'patrol' },
      { x1: -50, z1: -54, x2: -40, z2: -54, speed: 1.1, vestColor: 0xf97316, behavior: 'patrol' },
      // Mega Ramp & Construction tower
      { x1: 34, z1: 52, x2: 34, z2: 76, speed: 1.35, hasHelmet: true, behavior: 'patrol' },
      { x1: 35, z1: -28, x2: 55, z2: -28, speed: 1.3, vestColor: 0xf97316, behavior: 'patrol' },
      // West Bay & South Harbor Palm Promenade
      { x1: -158, z1: -26, x2: -158, z2: 26, speed: 1.45, behavior: 'patrol' },
      { x1: -68, z1: 174, x2: -32, z2: 174, speed: 1.5, vestColor: 0x10b981, behavior: 'patrol' },
      { x1: 18, z1: 174, x2: 56, z2: 174, speed: 1.4, behavior: 'patrol' },
      // Foot of Montes del Norte
      { x1: 14, z1: -168, x2: -14, z2: -168, speed: 1.35, hasHelmet: true, behavior: 'patrol' },
    ];

    const customIds = new Set(customNpcs.map((c) => c.id));
    const routes: NpcPatrolRoute[] = [];
    builtinBase.forEach((b, idx) => {
      const bid = `builtin_${idx}`;
      if (!customIds.has(bid)) {
        routes.push({ ...b, id: bid });
      }
    });

    for (const cn of customNpcs) {
      const rad = (cn.angleDeg * Math.PI) / 180;
      const gh = Math.max(0, getTerrainHeight(cn.x, cn.z));
      const y1 = cn.y !== undefined ? Math.max(cn.y, gh) : gh;
      routes.push({
        id: cn.id,
        x1: cn.x,
        y1,
        z1: cn.z,
        x2: cn.x + Math.sin(rad) * 18,
        z2: cn.z + Math.cos(rad) * 18,
        speed: cn.speed,
        behavior: cn.behavior,
        angleDeg: cn.angleDeg,
        hasHelmet: cn.hasHelmet,
        vestColor: cn.vestColor,
        waypoints: cn.waypoints,
      });
    }

    for (const r of routes) {
      const npc = new NpcDummy3D(this.world, this.scene, this.ragdollMat, r, {
        onConverted: (_npc, relVel, pos) => {
          this.activeNpcRagdolls += 1;
          crashAudio.playImpact(Math.min(1, relVel / 22), 'body', this.timeScale < 0.6);
          this.particles.spawnSparks(pos.x, pos.y + 0.4, pos.z, 5);
          if (this.ragdoll) {
            this.ragdoll.turboScore += 850;
          }
          this.damageScore += 650;
          this.emitCallout('¡MUÑECO DE PRUEBA IMPACTADO!', 'gold');
          if (this.activeNpcRagdolls > 8) {
            const oldest = this.npcDummies.find((d) => d.hit && d !== _npc && d.ragdoll);
            if (oldest && oldest.ragdoll) {
              this.scene.remove(oldest.ragdoll.group);
              oldest.ragdoll.dispose();
              oldest.ragdoll = null;
              this.activeNpcRagdolls = Math.max(0, this.activeNpcRagdolls - 1);
            }
          }
        },
        onRagdollImpact: (_pos, gForce) => {
          if (gForce > 26) {
            crashAudio.playImpact(Math.min(0.85, gForce / 50), 'bone', this.timeScale < 0.6);
          }
        },
      });
      if (npc.walkBody) {
        this.npcByWalkBody.set(npc.walkBody, npc);
      }
      this.npcDummies.push(npc);
    }
  }

  private spawnCityTraffic(density: CrashCustomConfig['trafficDensity']) {
    const count = density === 'none' ? 0 : density === 'normal' ? 4 : 8;
    // Calm, evenly spaced city street routes staying strictly on roads (X: [-148..102], Z: [-165..165])
    const routes: { axis: 'x' | 'z'; dir: 1 | -1; lane: number; pos: number }[] = [
      { axis: 'z', dir: 1, lane: -4.2, pos: -120 },
      { axis: 'z', dir: -1, lane: 4.2, pos: -35 },
      { axis: 'x', dir: 1, lane: 4.2, pos: -115 },
      { axis: 'x', dir: -1, lane: -4.2, pos: 65 },
      { axis: 'z', dir: 1, lane: -94.2, pos: -55 },
      { axis: 'z', dir: -1, lane: 85.8, pos: 75 },
      { axis: 'x', dir: 1, lane: 94.2, pos: -60 },
      { axis: 'x', dir: -1, lane: -85.8, pos: 45 },
    ];

    const preset = getDistrictPreset(this.config.district);
    const playerSpawn = new THREE.Vector3(...preset.spawnPos);
    const colors = [0x3b82f6, 0x10b981, 0xeab308, 0x94a3b8, 0xf97316];

    for (let i = 0; i < Math.min(count, routes.length); i++) {
      const r = routes[i];
      const pos =
        r.axis === 'z'
          ? new THREE.Vector3(r.lane, 0.9, r.pos)
          : new THREE.Vector3(r.pos, 0.9, r.lane);

      if (pos.distanceTo(playerSpawn) < 18) {
        if (r.axis === 'z') pos.z -= r.dir * 38;
        else pos.x -= r.dir * 38;
      }
      for (const obs of this.customObstacles) {
        if (
          Math.hypot(pos.x - obs.body.position.x, pos.z - obs.body.position.z) < 18
        ) {
          if (r.axis === 'z') pos.z -= r.dir * 32;
          else pos.x -= r.dir * 32;
        }
      }

      const heading =
        r.axis === 'z' ? (r.dir === 1 ? 0 : Math.PI) : r.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      const car = new DestructibleVehicle3D(
        this.world,
        this.scene,
        this.vehicleMat,
        this.propMat,
        i % 3 === 0 ? 'van' : 'sedan',
        pos,
        heading,
        colors[i % colors.length],
        false
      );
      const speed = 9.0 + (i % 4) * 0.9; // Calm ~32–42 km/h urban speed
      const tc: TrafficCar = {
        vehicle: car,
        axis: r.axis,
        dir: r.dir,
        laneCoord: r.lane,
        headingRad: heading,
        cruiseSpeed: speed,
        currentSpeed: speed,
        hit: false,
      };
      this.attachTrafficCollisionListener(tc);
      this.trafficCars.push(tc);
    }
  }

  private attachTrafficCollisionListener(tc: TrafficCar) {
    tc.vehicle.body.addEventListener('collide', (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
      if (e.body.mass === 0 && e.body.position.y < -0.5) return;
      const relVel = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const body = tc.vehicle.body;
      const otherMass = e.body.mass;
      const massFactor =
        otherMass <= 0 ? 1.0 : Math.min(1.0, (2.0 * otherMass) / (body.mass + otherMass));
      const effectiveVel = relVel * massFactor;

      const hitByPlayer = Boolean(this.playerVehicle && e.body === this.playerVehicle.body);
      if (hitByPlayer && effectiveVel > 1.8) {
        tc.hit = true;
        tc.vehicle.body.angularDamping = 0.72;
      }
      if (effectiveVel < 4.5) return;

      const isBi = e.contact.bi === body;
      const rVec = isBi ? e.contact.ri : e.contact.rj;
      _invQ.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w).invert();
      _localHit.set(rVec.x, rVec.y, rVec.z).applyQuaternion(_invQ);

      tc.hit = true;
      body.angularDamping = 0.72;
      const detached = tc.vehicle.applyImpactDestruction(
        effectiveVel,
        (gx, gy, gz) => {
          this.particles.spawnGlass(gx, gy, gz, 14, body.velocity.x, body.velocity.y, body.velocity.z, 7.0, 0.95);
        },
        _localHit
      );
      this.partsDetached += detached;
      if (effectiveVel > 9) {
        this.particles.spawnSparks(body.position.x + rVec.x, body.position.y + rVec.y, body.position.z + rVec.z, 10);
        this.particles.spawnSmoke(body.position.x, body.position.y + 0.5, body.position.z, 3, true);
      }
    });
  }

  private emitCallout(text: string, tone: ImpactCallout['tone']) {
    this.onCallout?.({
      id: this.calloutIdSeq++,
      text,
      tone,
    });
  }

  private triggerExplosionBlast(
    pos: CANNON.Vec3,
    power: number,
    bonusPts: number,
    label: string
  ) {
    this.particles.spawnExplosion(pos.x, pos.y + 0.35, pos.z, 1.15);
    crashAudio.playImpact(1.0, 'explosion', this.timeScale < 0.6);
    this.screenShake = 1.45;
    if (this.autoSlowMoTimer <= 0) {
      this.autoSlowMoTimer = 0.65;
    }

    if (this.ragdoll) {
      this.ragdoll.turboScore += bonusPts;
    }
    this.emitCallout(label, 'orange');

    const pushBody = (b: CANNON.Body, radius: number, upBoost: number) => {
      const dx = b.position.x - pos.x;
      const dy = b.position.y - pos.y;
      const dz = b.position.z - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < radius && dist > 0.01) {
        const falloff = 1 - dist / radius;
        b.wakeUp();
        b.velocity.x += (dx / dist) * power * falloff;
        b.velocity.y += upBoost * falloff;
        b.velocity.z += (dz / dist) * power * falloff;
      }
    };

    if (this.playerVehicle) {
      pushBody(this.playerVehicle.body, 14, power * 0.62);
      this.playerVehicle.onFire = true;
      this.playerVehicle.engineDamaged = true;
      if (!this.config.seatbelt || this.config.pose === 'hang_on') {
        this.ejectRagdollFromVehicle(power * 0.9);
      }
    }
    if (this.ragdoll?.active) {
      for (const s of this.ragdoll.segments) {
        pushBody(s.body, 14, power * 0.55);
      }
      this.ragdoll.applyInstantTrauma('chest', 28);
      this.ragdoll.applyInstantTrauma('legs', 24);
    }

    // Blast nearby NPC crash-test dummies into ragdolls!
    for (const npc of this.npcDummies) {
      if (npc.hit && npc.ragdoll) {
        for (const s of npc.ragdoll.segments) {
          pushBody(s.body, 16, power * 0.55);
        }
      } else if (!npc.hit && npc.walkBody) {
        const dx = npc.walkBody.position.x - pos.x;
        const dy = npc.walkBody.position.y - pos.y;
        const dz = npc.walkBody.position.z - pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 16 && dist > 0.01) {
          const falloff = 1 - dist / 16;
          npc.convertToRagdoll(
            (dx / dist) * power * falloff,
            Math.max(4, power * 0.48 * falloff),
            (dz / dist) * power * falloff,
            power * falloff
          );
        }
      }
    }

    // Shatter city & control tower glass windows within blast shockwave radius!
    let blastGlass = 0;
    for (const pane of this.city.breakableGlassPanes) {
      if (pane.broken) continue;
      const dx = pane.worldX - pos.x;
      const dy = pane.worldY - pos.y;
      const dz = pane.worldZ - pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 16 && d > 0.05) {
        pane.broken = true;
        pane.mesh.visible = false;
        blastGlass++;
        if (blastGlass <= 6) {
          this.particles.spawnGlass(
            pane.worldX,
            pane.worldY,
            pane.worldZ,
            10,
            (dx / d) * 14,
            2.5,
            (dz / d) * 14,
            6.5,
            1.0
          );
        }
      }
    }
    if (blastGlass > 0) {
      crashAudio.playImpact(0.85, 'glass', this.timeScale < 0.6);
    }
  }

  public launchTest() {
    if (this.phase === 'RUNNING' && this.launched && !this.manualActive) return;
    this.phase = 'RUNNING';
    this.launched = true;
    this.manualActive = false;
    this.playerWaypointIdx = 1;
    this.syncEditorOrbitMode();
    crashAudio.playLaunch();
    crashAudio.startCrashMusic();

    for (const cv of this.customAiVehicles) {
      cv.vehicle.body.wakeUp();
    }
    for (const tc of this.trafficCars) {
      tc.vehicle.body.wakeUp();
    }

    const preset = getDistrictPreset(this.config.district);
    const heading =
      this.config.playerHeadingDeg !== undefined
        ? (this.config.playerHeadingDeg * Math.PI) / 180
        : preset.headingRad + (this.config.launchAngleDeg * Math.PI) / 180;
    const spdMs = this.config.speedKmh / 3.6;

    let launchDirX = Math.sin(heading);
    let launchDirZ = Math.cos(heading);
    if (this.config.playerWaypoints && this.config.playerWaypoints.length >= 2 && this.playerVehicle) {
      const p0 = this.playerVehicle.body.position;
      const wp = this.config.playerWaypoints[1];
      const dx = wp.x - p0.x;
      const dz = wp.z - p0.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.2) {
        launchDirX = dx / d;
        launchDirZ = dz / d;
      }
    }

    const playerSpec = this.playerVehicle?.spec;
    if (this.playerVehicle && playerSpec) {
      const isAir = playerSpec.archetype === 'aircraft';
      const vy = isAir && spdMs > 0.5 ? (playerSpec.shapeKind === 'rocket' ? 10.0 : 0.6) : 0;
      const effSpd =
        isAir && spdMs <= 0.5
          ? 0
          : isAir && this.config.district === 'airport'
          ? Math.max(spdMs, 28)
          : spdMs;
      this.playerVehicle.body.wakeUp();
      this.playerVehicle.body.velocity.set(launchDirX * effSpd, vy, launchDirZ * effSpd);
    } else if (this.ragdoll) {
      if (spdMs <= 0.6) {
        this.ragdoll.launchVelocity(0, 0, 0, 0);
      } else {
        const pushMs = Math.min(18, spdMs * 0.72);
        this.ragdoll.launchWithPose(
          this.config.pose,
          launchDirX * pushMs,
          2.2,
          launchDirZ * pushMs
        );
      }
    }
  }

  public triggerEjectOrJump() {
    if (!this.ragdoll) return;
    if (this.phase !== 'RUNNING') {
      this.phase = 'RUNNING';
      this.launched = true;
      this.manualActive = true;
      this.settleTimer = 0;
      this.syncEditorOrbitMode();
    }
    if (this.playerVehicle && !this.ragdoll.active) {
      const spd = this.playerVehicle.body.velocity.length();
      this.ejectRagdollFromVehicle(Math.max(4, spd));
    } else if (this.ragdoll.active) {
      if (this.keys['KeyE'] && this.playerVehicle) {
        const rp = this.ragdoll.getPelvisPos();
        const vp = this.playerVehicle.body.position;
        if (Math.hypot(rp.x - vp.x, rp.z - vp.z) < 5.5) {
          this.ragdoll.setKinematic(true);
          this.ragdoll.setVisible(true);
          this.syncSeatedPlayerRagdoll();
          this.playerVehicle.body.wakeUp();
          return;
        }
      }
      if (!this.ragdoll.canJump(getTerrainHeight, this.world.contacts)) {
        return;
      }
      this.ragdoll.performJump(this.config.pose === 'backflip');
      crashAudio.playLaunch();
    }
  }

  private ejectRagdollFromVehicle(relVel: number) {
    if (!this.playerVehicle || !this.ragdoll || this.ragdoll.active) return;
    this.ejected = true;
    const isAircraft = this.playerVehicle.spec.archetype === 'aircraft';
    // Grace period prevents false self-collision spike against own chassis/fuselage on ejection
    this.ragdoll.setIgnoreBodyTemporarily(this.playerVehicle.body, isAircraft ? 1.25 : 0.45);

    const vp = this.playerVehicle.body.position;
    const vq = new THREE.Quaternion(
      this.playerVehicle.body.quaternion.x,
      this.playerVehicle.body.quaternion.y,
      this.playerVehicle.body.quaternion.z,
      this.playerVehicle.body.quaternion.w
    );
    const fwd = this.playerVehicle.getForwardDir();
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();

    if (isAircraft) {
      const vv = this.playerVehicle.body.velocity;
      const clearY = Math.max(1.4, this.playerVehicle.height * 0.55 + 0.9);
      const spawnPos = new THREE.Vector3(vp.x, vp.y + clearY, vp.z).addScaledVector(side, 2.2);
      this.ragdoll.positionSeatedAt(spawnPos, vq, vv, 'standing');
      this.ragdoll.launchWithPose(
        this.config.pose,
        vv.x * 0.65 + side.x * 5.5,
        Math.max(4.5, vv.y + 5.2),
        vv.z * 0.65 + side.z * 5.5
      );
      this.emitCallout('¡SALTO DE AERONAVE!', 'gold');
      return;
    }

    if (relVel < 7) {
      const spawnPos = new THREE.Vector3(vp.x, Math.max(0.6, vp.y + 0.5), vp.z).addScaledVector(side, 1.9);
      this.ragdoll.positionSeatedAt(spawnPos, vq, new CANNON.Vec3(0, 0, 0), 'standing');
      this.ragdoll.launchWithPose(this.config.pose, side.x * 3.0, 2.6, side.z * 3.0);
      return;
    }

    const liftY = Math.max(0.95, this.playerVehicle.height * 0.65);
    const spawnPos = new THREE.Vector3(vp.x, vp.y + liftY, vp.z).addScaledVector(fwd, 1.6);

    this.ragdoll.positionSeatedAt(
      spawnPos,
      vq,
      this.playerVehicle.body.velocity,
      this.playerVehicle.riderPosture
    );
    const ejectSpeed = Math.min(26, Math.max(7.5, relVel * 0.72));
    this.ragdoll.launchWithPose(
      this.config.pose,
      fwd.x * ejectSpeed + (Math.random() - 0.5) * 1.2,
      3.8 + Math.min(4.5, relVel * 0.12),
      fwd.z * ejectSpeed + (Math.random() - 0.5) * 1.2
    );
    this.emitCallout('¡EYECCCIÓN TURBO!', 'gold');
    this.particles.spawnGlass(
      spawnPos.x,
      spawnPos.y + 0.4,
      spawnPos.z,
      22,
      fwd.x * ejectSpeed,
      3.5,
      fwd.z * ejectSpeed,
      6.5,
      1.0
    );
    crashAudio.playImpact(0.85, 'glass', this.timeScale < 0.6);
  }

  public finishNow(): MedicalReport {
    crashAudio.stopCrashMusic();
    this.phase = 'FINISHED';
    this.reportShownForCurrentRun = true;
    const report = this.buildCurrentReport();
    this.onFinished?.(report);
    return report;
  }

  public resumeFromReport() {
    if (this.phase === 'FINISHED') {
      this.phase = 'RUNNING';
      this.launched = true;
      this.manualActive = true;
      this.settleTimer = 0;
      this.reportShownForCurrentRun = true;
    }
  }

  public setVisualSettings(settings: CameraVisualSettings) {
    this.visualSettings = { ...settings };
    this.renderer.toneMappingExposure = settings.exposure;
    if (this.camera.fov !== settings.fov) {
      this.camera.fov = settings.fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.bloomPass) {
      this.bloomPass.strength = settings.bloom;
    }
  }

  public setWeather(weather: WeatherType) {
    this.activeWeather = weather;
    this.skyWater.setWeatherAppearance(weather);
    this.stormFlashIntensity = 0;

    if (weather === 'sunny') {
      this.scene.background = new THREE.Color(0x9ab4cf);
      this.scene.fog = new THREE.FogExp2(0x9ab4cf, 0.00145);
      this.sunLight.intensity = 1.82;
      this.sunLight.color.setHex(0xffe6c7);
      this.hemiLight.intensity = 0.58;
      this.rimLight.intensity = 0.36;
      this.scene.environmentIntensity = 0.78;
    } else if (weather === 'rain') {
      this.scene.background = new THREE.Color(0x63768a);
      this.scene.fog = new THREE.FogExp2(0x63768a, 0.0038);
      this.sunLight.intensity = 0.92;
      this.sunLight.color.setHex(0xcbd5e1);
      this.hemiLight.intensity = 0.52;
      this.rimLight.intensity = 0.42;
      this.scene.environmentIntensity = 0.68;
    } else if (weather === 'storm') {
      this.scene.background = new THREE.Color(0x364354);
      this.scene.fog = new THREE.FogExp2(0x364354, 0.0052);
      this.sunLight.intensity = 0.55;
      this.sunLight.color.setHex(0x94a3b8);
      this.hemiLight.intensity = 0.42;
      this.rimLight.intensity = 0.48;
      this.scene.environmentIntensity = 0.54;
    } else if (weather === 'snow') {
      this.scene.background = new THREE.Color(0xb6c5d4);
      this.scene.fog = new THREE.FogExp2(0xb6c5d4, 0.0056);
      this.sunLight.intensity = 1.1;
      this.sunLight.color.setHex(0xe2e8f0);
      this.hemiLight.intensity = 0.64;
      this.rimLight.intensity = 0.32;
      this.scene.environmentIntensity = 0.72;
    } else {
      // Fog
      this.scene.background = new THREE.Color(0x8fa0b0);
      this.scene.fog = new THREE.FogExp2(0x8fa0b0, 0.0115);
      this.sunLight.intensity = 0.85;
      this.sunLight.color.setHex(0xdce6f0);
      this.hemiLight.intensity = 0.54;
      this.rimLight.intensity = 0.28;
      this.scene.environmentIntensity = 0.62;
    }

    if (this.precipMesh && this.precipMat) {
      const showPrecip = weather === 'rain' || weather === 'storm' || weather === 'snow';
      this.precipMesh.visible = showPrecip;
      if (weather === 'snow') {
        this.precipMat.color.setHex(0xf8fafc);
        this.precipMat.opacity = 0.85;
      } else {
        this.precipMat.color.setHex(weather === 'storm' ? 0xcbd5e1 : 0xbae6fd);
        this.precipMat.opacity = 0.52;
      }
    }
  }

  private initPrecipitationRig() {
    this.precipCount = this.isSoftwareGl ? 220 : 520;
    const geo = new THREE.BoxGeometry(0.055, 0.72, 0.055);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, this.precipCount);
    mesh.frustumCulled = false;
    mesh.visible = false;

    const offsets = new Float32Array(this.precipCount * 4);
    for (let i = 0; i < this.precipCount; i++) {
      offsets[i * 4 + 0] = (Math.random() - 0.5) * 90;
      offsets[i * 4 + 1] = Math.random() * 32;
      offsets[i * 4 + 2] = (Math.random() - 0.5) * 90;
      offsets[i * 4 + 3] = 0.8 + Math.random() * 0.45;
    }
    this.precipOffsets = offsets;
    this.precipMat = mat;
    this.precipMesh = mesh;
    this.scene.add(mesh);
  }

  private stepPrecipitation(dt: number) {
    if (!this.precipMesh || !this.precipOffsets || !this.precipMesh.visible) return;
    const cam = this.camera.position;
    const isSnow = this.activeWeather === 'snow';
    const isStorm = this.activeWeather === 'storm';
    const fallSpd = isSnow ? 3.8 : isStorm ? 28 : 22;
    const windX = isStorm ? -6.5 : isSnow ? Math.sin(this.worldTime * 0.8) * 1.8 : -1.5;

    for (let i = 0; i < this.precipCount; i++) {
      const idx = i * 4;
      let rx = this.precipOffsets[idx + 0];
      let ry = this.precipOffsets[idx + 1];
      let rz = this.precipOffsets[idx + 2];
      const spdScale = this.precipOffsets[idx + 3];

      ry -= fallSpd * spdScale * dt;
      rx += windX * dt;
      if (ry < -1) {
        ry += 32;
        rx = (Math.random() - 0.5) * 90;
        rz = (Math.random() - 0.5) * 90;
      }
      if (rx < -45) rx += 90;
      else if (rx > 45) rx -= 90;

      this.precipOffsets[idx + 0] = rx;
      this.precipOffsets[idx + 1] = ry;
      this.precipOffsets[idx + 2] = rz;

      _precipDummy.position.set(cam.x + rx, Math.max(0.2, cam.y - 10 + ry), cam.z + rz);
      if (isSnow) {
        _precipDummy.rotation.set(this.worldTime + i, this.worldTime * 0.7, 0);
        _precipDummy.scale.set(2.4, 0.22, 2.4);
      } else {
        _precipDummy.rotation.set(0, 0, isStorm ? 0.24 : 0.08);
        _precipDummy.scale.set(1, isStorm ? 1.3 : 1.0, 1);
      }
      _precipDummy.updateMatrix();
      this.precipMesh.setMatrixAt(i, _precipDummy.matrix);
    }
    this.precipMesh.instanceMatrix.needsUpdate = true;

    if (isStorm) {
      this.stormLightningTimer -= dt;
      if (this.stormLightningTimer <= 0) {
        this.stormLightningTimer = 4.5 + Math.random() * 7.5;
        this.stormFlashIntensity = 2.6;
      }
      if (this.stormFlashIntensity > 0.02) {
        this.stormFlashIntensity *= Math.max(0, 1 - 10 * dt);
        this.sunLight.intensity = 0.55 + this.stormFlashIntensity;
      } else {
        this.sunLight.intensity = 0.55;
      }
    }
  }

  private handleBuildingCollision(
    b: DestructibleBuildingSection,
    hitWorld: THREE.Vector3,
    effectiveVel: number,
    attackerMass: number,
    isAircraft = false
  ) {
    // 1. Shatter ONLY glass window bays directly at the impact point (keeps rest of facade intact!)
    let glassBurst = 0;
    const glassHitRadius = Math.min(3.2, 1.7 + effectiveVel * 0.04);
    const tmpP = _v2;
    for (const panel of b.facadePanels) {
      if (!panel.visible) continue;
      panel.getWorldPosition(tmpP);
      if (
        Math.hypot(tmpP.x - hitWorld.x, tmpP.z - hitWorld.z) < glassHitRadius &&
        Math.abs(tmpP.y - hitWorld.y) < 2.6
      ) {
        panel.visible = false;
        glassBurst++;
      }
    }
    if (glassBurst > 0) {
      this.particles.spawnGlass(
        hitWorld.x,
        hitWorld.y + 0.8,
        hitWorld.z,
        Math.min(36, 14 + glassBurst * 3),
        (hitWorld.x - b.x) * 0.4,
        2.5,
        (hitWorld.z - b.z) * 0.4,
        8.5,
        1.15
      );
      crashAudio.playImpact(Math.min(1, 0.45 + glassBurst * 0.08), 'glass', this.timeScale < 0.6);
    }

    // 2. Carve jagged black scorch breach & bent rebar directly onto the struck section wall
    if (this.buildingDamageMeshes.length < 32) {
      const localX = THREE.MathUtils.clamp(hitWorld.x - b.x, -b.w * 0.44, b.w * 0.44);
      const localY = THREE.MathUtils.clamp(hitWorld.y - b.centerY, -b.h * 0.44, b.h * 0.44);
      const localZ = THREE.MathUtils.clamp(hitWorld.z - b.z, -b.d * 0.44, b.d * 0.44);

      const dxEdge = Math.abs(Math.abs(localX) - b.w * 0.5);
      const dzEdge = Math.abs(Math.abs(localZ) - b.d * 0.5);
      const onXFace = dxEdge < dzEdge;

      const dmgGrp = new THREE.Group();
      dmgGrp.position.set(
        onXFace ? Math.sign(localX || 1) * (b.w * 0.5 + 0.04) : localX,
        localY,
        onXFace ? localZ : Math.sign(localZ || 1) * (b.d * 0.5 + 0.04)
      );
      if (onXFace) dmgGrp.rotation.y = Math.PI / 2;

      const scarMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.95,
        metalness: 0.1,
      });
      const emberMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.5,
        roughness: 0.5,
      });
      const radius = Math.min(3.4, 1.3 + effectiveVel * 0.06);
      const scarGeo = new THREE.CircleGeometry(radius, 9);
      const scar = new THREE.Mesh(scarGeo, scarMat);
      scar.material.side = THREE.DoubleSide;
      dmgGrp.add(scar);

      const rebarGeo = new THREE.CylinderGeometry(0.032, 0.032, radius * 1.15, 5);
      for (let r = 0; r < 5; r++) {
        const bar = new THREE.Mesh(rebarGeo, emberMat);
        bar.position.set((Math.random() - 0.5) * radius * 0.85, (Math.random() - 0.5) * radius * 0.75, 0.1);
        bar.rotation.set(Math.random() * 0.8 - 0.4, 0, Math.random() * 1.2);
        dmgGrp.add(bar);
      }

      this.disposableExtras.push(scarGeo, rebarGeo, scarMat, emberMat);
      b.pivot.add(dmgGrp);
      this.buildingDamageMeshes.push({ parent: b.pivot, obj: dmgGrp });
    }

    // 3. Spawn flying concrete slabs & broken interior office furniture chunks with active hitboxes
    const spawnRubbleChunk = (
      sx: number,
      sy: number,
      sz: number,
      vx: number,
      vy: number,
      vz: number,
      scaleFactor: number,
      massVal: number,
      colorHex: number
    ) => {
      if (this.buildingRubble.length >= 96) {
        const oldest = this.buildingRubble.shift();
        if (oldest) {
          this.rubbleBodies.delete(oldest.body);
          this.world.removeBody(oldest.body);
          this.scene.remove(oldest.mesh);
        }
      }
      const rubGeo = new THREE.BoxGeometry(0.8 * scaleFactor, 0.56 * scaleFactor, 0.76 * scaleFactor);
      const rubMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.88, metalness: 0.14 });
      this.disposableExtras.push(rubGeo, rubMat);

      const mesh = new THREE.Mesh(rubGeo, rubMat);
      mesh.position.set(sx, sy, sz);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const rBody = new CANNON.Body({
        mass: massVal,
        material: this.propMat,
        shape: new CANNON.Box(
          new CANNON.Vec3(0.4 * scaleFactor, 0.28 * scaleFactor, 0.38 * scaleFactor)
        ),
        position: new CANNON.Vec3(sx, sy, sz),
      });
      rBody.velocity.set(vx, vy, vz);
      rBody.angularVelocity.set(
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 7
      );

      rBody.addEventListener('collide', (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
        const hitNpc = this.npcByWalkBody.get(e.body);
        if (hitNpc && !hitNpc.disposed) {
          const rel = Math.max(Math.abs(e.contact.getImpactVelocityAlongNormal()), rBody.velocity.length());
          if (rel > 1.5) {
            const outcome = hitNpc.inflictDebrisOrBuildingImpact(
              rel,
              rBody.position,
              rel > 7.5 || massVal >= 85
            );
            if (outcome === 'killed') {
              this.emitCallout('¡NPC APLASTADO POR ESCOMBROS!', 'red');
            } else if (outcome === 'injured') {
              this.emitCallout('¡NPC HERIDO POR ESCOMBROS!', 'orange');
            }
          }
        }
      });

      this.world.addBody(rBody);
      this.rubbleBodies.add(rBody);
      this.buildingRubble.push({ mesh, body: rBody, lastNpcCheckMs: 0 });
    };

    const chunkCount = Math.min(10, Math.max(4, Math.round(effectiveVel * 0.35)));
    const outDirX = hitWorld.x - b.x;
    const outDirZ = hitWorld.z - b.z;
    const outLen = Math.max(0.1, Math.hypot(outDirX, outDirZ));

    for (let k = 0; k < chunkCount; k++) {
      const sx = hitWorld.x + (Math.random() - 0.5) * 2.4;
      const sy = Math.max(0.7, hitWorld.y + Math.random() * 2.4);
      const sz = hitWorld.z + (Math.random() - 0.5) * 2.4;
      const sc = 0.72 + Math.random() * 0.75;
      // Mix of concrete chunks and wooden interior desks flying out the broken windows!
      const isWoodDesk = k % 4 === 1;
      spawnRubbleChunk(
        sx,
        sy,
        sz,
        (outDirX / outLen) * (4 + Math.random() * 6) + (Math.random() - 0.5) * 6,
        3.2 + Math.random() * 5.2,
        (outDirZ / outLen) * (4 + Math.random() * 6) + (Math.random() - 0.5) * 6,
        sc,
        isWoodDesk ? 35 : 55 + sc * 25,
        isWoodDesk ? 0x9a6234 : k % 3 === 0 ? 0x334155 : 0x64748b
      );
    }

    // 4. Ignite persistent burning fire & smoke directly on the impacted part of the building section
    const impactLocalOffset = new THREE.Vector3(
      THREE.MathUtils.clamp(hitWorld.x - b.x, -b.w * 0.48, b.w * 0.48),
      THREE.MathUtils.clamp(hitWorld.y - b.centerY, -b.h * 0.48, b.h * 0.48),
      THREE.MathUtils.clamp(hitWorld.z - b.z, -b.d * 0.48, b.d * 0.48)
    );
    if (this.buildingFires.length < 36) {
      this.buildingFires.push({
        x: hitWorld.x,
        y: Math.max(0.8, hitWorld.y),
        z: hitWorld.z,
        life: 32,
        building: b,
        localOffset: impactLocalOffset,
      });
    }
    this.particles.spawnFire(hitWorld.x, Math.max(0.8, hitWorld.y), hitWorld.z, 14);
    this.particles.spawnSmoke(hitWorld.x, Math.max(1.2, hitWorld.y + 0.6), hitWorld.z, 7, true);

    // 5. Progressive Structural Failure & Real Dynamic Physics Collapse (1:1 Cannon-es Hitboxes!)
    const heavyAircraftHit = isAircraft && effectiveVel > 18;
    const dmg = heavyAircraftHit ? b.hp + 500 : effectiveVel * (7.5 + attackerMass * 0.004);
    b.hp -= dmg;

    if (b.hp <= 0 && !b.collapsed) {
      const parentBuilding = this.city.buildings[b.buildingId];
      const pushX = hitWorld.x - b.x;
      const pushZ = hitWorld.z - b.z;
      const pushLen = Math.max(0.1, Math.hypot(pushX, pushZ));
      const fallDirX = -pushX / pushLen;
      const fallDirZ = -pushZ / pushLen;

      const collapseSection = (sec: DestructibleBuildingSection, isDirectHit: boolean) => {
        if (sec.collapsed) return;
        sec.collapsed = true;
        sec.collapseAge = 0;

        // Shatter remaining glass bays on collapsing section
        for (const p of sec.facadePanels) {
          p.visible = false;
        }
        for (const gp of this.city.breakableGlassPanes) {
          if (!gp.broken && gp.section === sec) {
            gp.broken = true;
            gp.mesh.visible = false;
          }
        }

        // Convert section Cannon-es body into REAL heavy dynamic physics body so its visual === its exact hitbox!
        sec.body.type = CANNON.Body.DYNAMIC;
        sec.body.mass = Math.max(5500, sec.w * sec.h * sec.d * 3.2);
        sec.body.linearDamping = 0.08;
        sec.body.angularDamping = 0.28;
        sec.body.updateMassProperties();
        sec.body.wakeUp();

        if (isDirectHit) {
          sec.body.velocity.set(fallDirX * 5.2, -1.2, fallDirZ * 5.2);
          sec.body.angularVelocity.set(fallDirZ * 0.55, 0, -fallDirX * 0.55);
        } else {
          // Upper stories drop vertically and progressively tilt & pancake onto lower wreck!
          const tierShift = (sec.tierIndex - b.tierIndex) * 0.22;
          sec.body.velocity.set(fallDirX * (1.2 + tierShift), -3.5, fallDirZ * (1.2 + tierShift));
          sec.body.angularVelocity.set(
            fallDirZ * (0.34 + tierShift * 0.4),
            (Math.random() - 0.5) * 0.15,
            -fallDirX * (0.34 + tierShift * 0.4)
          );
        }

        // Attach burning fires to the collapsing structural section
        for (let f = 0; f < 2; f++) {
          if (this.buildingFires.length >= 36) break;
          const lx = (Math.random() - 0.5) * sec.w * 0.6;
          const ly = (Math.random() - 0.5) * sec.h * 0.5;
          const lz = (Math.random() - 0.5) * sec.d * 0.6;
          this.buildingFires.push({
            x: sec.x + lx,
            y: sec.centerY + ly,
            z: sec.z + lz,
            life: 36,
            building: sec,
            localOffset: new THREE.Vector3(lx, ly, lz),
          });
        }
      };

      // Collapse struck tier + cascade collapse every tier supported above it!
      if (parentBuilding) {
        parentBuilding.collapsed = true;
        for (const sec of parentBuilding.sections) {
          if (sec.tierIndex >= b.tierIndex) {
            collapseSection(sec, sec.id === b.id);
          }
        }
      } else {
        collapseSection(b, true);
      }

      // Cascade structural & furniture rubble chunks blasting from the collapsing floors
      for (let dIdx = 0; dIdx < 14; dIdx++) {
        const dropH = Math.max(1.5, b.centerY + (Math.random() - 0.2) * b.h);
        const rx = b.x + (Math.random() - 0.5) * b.w * 0.9;
        const rz = b.z + (Math.random() - 0.5) * b.d * 0.9;
        const sc = 0.9 + Math.random() * 0.95;
        spawnRubbleChunk(
          rx,
          dropH,
          rz,
          fallDirX * (3.5 + Math.random() * 6) + (Math.random() - 0.5) * 6,
          1.4 + Math.random() * 4.5,
          fallDirZ * (3.5 + Math.random() * 6) + (Math.random() - 0.5) * 6,
          sc,
          85 + sc * 42,
          dIdx % 4 === 1 ? 0x9a6234 : dIdx % 2 === 0 ? 0x1e293b : 0x475569
        );
      }

      this.particles.spawnExplosion(hitWorld.x, Math.max(1.5, hitWorld.y), hitWorld.z, 1.4);
      crashAudio.playImpact(1.0, 'explosion', this.timeScale < 0.6);
      this.screenShake = Math.max(this.screenShake, 1.4);
      if (this.ragdoll) this.ragdoll.turboScore += 2500;
      this.damageScore += 2500;
      this.emitCallout('¡ESTRUCTURA COLAPSANDO EN LLAMAS!', 'red');
    } else if (effectiveVel > 13) {
      this.emitCallout('¡IMPACTO EN PISO DEL EDIFICIO!', 'orange');
    }
  }

  private spawnPlayerCargo(kind: CargoKind, count: number) {
    if (!this.playerVehicle?.cargoBedSpec || kind === 'none') return;
    const bed = this.playerVehicle.cargoBedSpec;
    const clampedCount = Math.min(12, Math.max(1, count));
    const vp = this.playerVehicle.body.position;
    const vq = _q1.set(
      this.playerVehicle.body.quaternion.x,
      this.playerVehicle.body.quaternion.y,
      this.playerVehicle.body.quaternion.z,
      this.playerVehicle.body.quaternion.w
    );

    const cols = Math.max(1, Math.min(3, Math.floor(bed.size.x / 0.85)));
    const rows = Math.max(1, Math.min(3, Math.floor(bed.size.z / 0.95)));

    for (let i = 0; i < clampedCount; i++) {
      const layer = Math.floor(i / (cols * rows));
      const slot = i % (cols * rows);
      const cx = (slot % cols) - (cols - 1) * 0.5;
      const cz = Math.floor(slot / cols) - (rows - 1) * 0.5;

      let geo: THREE.BufferGeometry;
      let mat: THREE.MeshStandardMaterial;
      let shape: CANNON.Shape;
      let mass = 45;
      let itemH = 0.72;

      if (kind === 'barrels') {
        itemH = 0.88;
        mass = 38;
        geo = new THREE.CylinderGeometry(0.32, 0.32, itemH, 12);
        mat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.55 });
        shape = new CANNON.Cylinder(0.32, 0.32, itemH, 10);
      } else if (kind === 'concrete') {
        itemH = 0.64;
        mass = 240;
        geo = new THREE.BoxGeometry(0.76, itemH, 0.76);
        mat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9, metalness: 0.05 });
        shape = new CANNON.Box(new CANNON.Vec3(0.38, itemH / 2, 0.38));
      } else if (kind === 'logs') {
        itemH = 0.44;
        mass = 95;
        geo = new THREE.CylinderGeometry(0.22, 0.22, Math.min(2.6, bed.size.z * 0.84), 10);
        geo.rotateX(Math.PI / 2);
        mat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88, metalness: 0.04 });
        shape = new CANNON.Box(new CANNON.Vec3(0.22, 0.22, Math.min(1.3, bed.size.z * 0.42)));
      } else if (kind === 'scrap_cars') {
        itemH = 0.62;
        mass = 320;
        geo = new THREE.BoxGeometry(1.15, itemH, 1.55);
        mat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.7 });
        shape = new CANNON.Box(new CANNON.Vec3(0.57, itemH / 2, 0.77));
      } else {
        // crates
        itemH = 0.72;
        mass = 45;
        geo = new THREE.BoxGeometry(0.74, itemH, 0.74);
        mat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.82, metalness: 0.08 });
        shape = new CANNON.Box(new CANNON.Vec3(0.37, itemH / 2, 0.37));
      }

      this.disposableExtras.push(geo, mat);
      const localX = kind === 'scrap_cars' ? 0 : cx * Math.min(0.82, bed.size.x / Math.max(1.2, cols));
      const localZ =
        kind === 'logs'
          ? 0
          : cz * Math.min(0.95, bed.size.z / Math.max(1.2, rows));
      const localY = bed.offset.y - bed.size.y * 0.42 + itemH * 0.52 + layer * (itemH + 0.06);

      _v1.set(bed.offset.x + localX, localY, bed.offset.z + localZ).applyQuaternion(vq);
      const wx = vp.x + _v1.x;
      const wy = vp.y + _v1.y;
      const wz = vp.z + _v1.z;

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wx, wy, wz);
      mesh.quaternion.copy(vq);
      mesh.castShadow = !this.isSoftwareGl;
      this.scene.add(mesh);

      const cBody = new CANNON.Body({
        mass,
        material: this.propMat,
        shape,
        position: new CANNON.Vec3(wx, wy, wz),
      });
      cBody.quaternion.set(vq.x, vq.y, vq.z, vq.w);

      const entry = { mesh, body: cBody, kind, detonated: false };
      if (kind === 'barrels') {
        cBody.addEventListener('collide', (e: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
          if (entry.detonated || !this.launched || this.elapsedSec < 0.6) return;
          if (e.body === this.playerVehicle?.body) return;
          const rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
          if (rel < 5.5) return;
          entry.detonated = true;
          mesh.visible = false;
          this.triggerExplosionBlast(cBody.position, 16, 1200, '¡CARGA INFLAMABLE DETONADA!');
        });
      }

      this.world.addBody(cBody);
      this.cargoProps.push(entry);
    }
  }

  private spawnFamilyOccupants(hasHelmet: boolean) {
    if (!this.playerVehicle) return;
    const seats = this.playerVehicle.passengerSeats;
    const fallbackSeats = [
      { offset: new THREE.Vector3(-0.42, -0.05, 0.1), isChild: false, posture: 'car' as SeatedPosture },
      { offset: new THREE.Vector3(0.42, -0.05, -0.72), isChild: true, posture: 'car' as SeatedPosture },
      { offset: new THREE.Vector3(-0.42, -0.05, -0.72), isChild: true, posture: 'car' as SeatedPosture },
    ];
    const targetSeats = seats.length >= 1 ? seats.slice(0, 3) : fallbackSeats;

    for (let i = 0; i < targetSeats.length; i++) {
      const seat = targetSeats[i];
      const scale = seat.isChild ? 0.76 : 0.94;
      const r = new Ragdoll3D(
        this.world,
        this.ragdollMat,
        new THREE.Vector3(
          this.playerVehicle.body.position.x,
          this.playerVehicle.body.position.y + 0.3,
          this.playerVehicle.body.position.z
        ),
        hasHelmet,
        (_pos, gForce, _part, fracturedNow) => {
          if (fracturedNow) {
            this.damageScore += Math.round(gForce * 14);
          }
        },
        scale
      );
      r.setKinematic(true);
      r.setVisible(true);
      this.scene.add(r.group);
      this.familyDummies.push({
        ragdoll: r,
        seatOffset: seat.offset.clone(),
        posture: seat.posture ?? 'car',
        ejected: false,
      });
    }
    this.syncSeatedFamilyRagdolls();
  }

  private syncSeatedFamilyRagdolls() {
    if (!this.playerVehicle || this.familyDummies.length === 0) return;
    const vp = this.playerVehicle.body.position;
    _q1.set(
      this.playerVehicle.body.quaternion.x,
      this.playerVehicle.body.quaternion.y,
      this.playerVehicle.body.quaternion.z,
      this.playerVehicle.body.quaternion.w
    );
    for (const fam of this.familyDummies) {
      if (fam.ejected || fam.ragdoll.active) continue;
      _v2.copy(fam.seatOffset).applyQuaternion(_q1);
      _v1.set(vp.x + _v2.x, vp.y + _v2.y, vp.z + _v2.z);
      fam.ragdoll.positionSeatedAt(_v1, _q1, this.playerVehicle.body.velocity, fam.posture);
      fam.ragdoll.syncMeshes();
    }
  }

  public buildCurrentReport(): MedicalReport {
    const spd = this.impactSpeedKmh || Math.round(this.config.speedKmh);
    if (!this.ragdoll) {
      return {
        survivalProbability: 99,
        outcomeLabel: 'Ileso',
        outcomeTier: 'safe',
        maxG: 0,
        impactSpeedKmh: spd,
        fallHeightM: 0,
        turboScore: 0,
        fracturesCount: 0,
        totalImpacts: 0,
        partsDamagedCount: 0,
        parts: [],
        medicalSummary: 'Sin impactos registrados.',
        safetyFactorNote: '',
      };
    }
    return this.ragdoll.buildMedicalReport(this.config, spd, this.ejected, this.airbagDeployed);
  }

  private getActiveSpectateVehicle(): DestructibleVehicle3D | null {
    if (this.spectateIndex === 0) return this.playerVehicle;
    const targets = this.getSpectateTargets();
    return targets[this.spectateIndex]?.vehicle ?? this.playerVehicle;
  }

  private getFocusPosition(): THREE.Vector3 {
    const spectateVeh = this.getActiveSpectateVehicle();
    if (this.spectateIndex > 0 && spectateVeh) {
      const p = spectateVeh.body.position;
      return new THREE.Vector3(p.x, p.y, p.z);
    }
    if (this.ragdoll && this.ragdoll.active) {
      return this.ragdoll.getPelvisPos();
    }
    if (this.playerVehicle) {
      const p = this.playerVehicle.body.position;
      return new THREE.Vector3(p.x, p.y, p.z);
    }
    if (this.ragdoll) {
      return this.ragdoll.getPelvisPos();
    }
    return new THREE.Vector3(0, 1, 0);
  }

  private syncSeatedPlayerRagdoll() {
    if (!this.playerVehicle || !this.ragdoll || this.ragdoll.active) return;
    const vp = this.playerVehicle.body.position;
    _q1.set(
      this.playerVehicle.body.quaternion.x,
      this.playerVehicle.body.quaternion.y,
      this.playerVehicle.body.quaternion.z,
      this.playerVehicle.body.quaternion.w
    );
    const isHangOn = this.config.pose === 'hang_on';
    const posture: SeatedPosture = isHangOn ? 'hang_on' : this.playerVehicle.riderPosture;
    if (isHangOn) {
      _v2.set(0, this.playerVehicle.height * 0.28, this.playerVehicle.length * 0.25);
    } else {
      _v2.copy(this.playerVehicle.driverSeatOffset);
    }
    _v2.applyQuaternion(_q1);
    _v1.set(vp.x + _v2.x, vp.y + _v2.y, vp.z + _v2.z);
    this.ragdoll.positionSeatedAt(_v1, _q1, this.playerVehicle.body.velocity, posture);
    this.ragdoll.syncMeshes();
  }

  private stepSimulation(dt: number) {
    this.worldTime += dt;
    this.skyWater.update(dt, this.worldTime, this.camera.position);
    this.stepPrecipitation(dt);

    if (this.autoSlowMoTimer > 0) {
      this.autoSlowMoTimer = Math.max(0, this.autoSlowMoTimer - dt);
    }
    const effectiveScale =
      this.autoSlowMoTimer > 0 ? Math.min(this.timeScale, 0.32) : this.timeScale;
    const simDt = Math.min(0.033, dt) * effectiveScale;

    // Step dynamically collapsing building sections WITH exact 1:1 Cannon-es physics hitboxes!
    for (const sec of this.city.buildingSections) {
      if (!sec.collapsed) continue;
      sec.collapseAge += simDt;

      // Sync visual pivot directly to real Cannon-es dynamic rigid body (exact 1:1 hitbox!)
      sec.pivot.position.set(sec.body.position.x, sec.body.position.y, sec.body.position.z);
      sec.pivot.quaternion.set(
        sec.body.quaternion.x,
        sec.body.quaternion.y,
        sec.body.quaternion.z,
        sec.body.quaternion.w
      );

      const speed = sec.body.velocity.length();
      if (speed > 2.2) {
        // Crush any NPC dummies caught inside/under this collapsing section's real OBB hitbox
        _invQ.copy(sec.pivot.quaternion).invert();
        const halfW = sec.w * 0.5 + 0.55;
        const halfH = sec.h * 0.5 + 0.55;
        const halfD = sec.d * 0.5 + 0.55;
        for (const npc of this.npcDummies) {
          if (npc.disposed || npc.hit) continue;
          const np = npc.walkBody?.position;
          if (!np) continue;
          _v3
            .set(np.x - sec.body.position.x, np.y - sec.body.position.y, np.z - sec.body.position.z)
            .applyQuaternion(_invQ);
          if (Math.abs(_v3.x) < halfW && Math.abs(_v3.y) < halfH && Math.abs(_v3.z) < halfD) {
            const out = npc.inflictDebrisOrBuildingImpact(
              Math.max(18, speed * 2.5),
              sec.body.position,
              true
            );
            if (out !== 'none') {
              this.emitCallout('¡NPC APLASTADO POR EDIFICIO!', 'red');
            }
          }
        }

        if (Math.random() < 0.45 && sec.collapseAge < 6.0) {
          this.particles.spawnSmoke(
            sec.body.position.x + (Math.random() - 0.5) * sec.w * 0.7,
            Math.max(1.2, sec.body.position.y),
            sec.body.position.z + (Math.random() - 0.5) * sec.d * 0.7,
            2,
            true
          );
        }
      }
    }
    for (let i = this.buildingFires.length - 1; i >= 0; i--) {
      const bf = this.buildingFires[i];
      bf.life -= simDt;
      if (bf.life <= 0) {
        this.buildingFires.splice(i, 1);
        continue;
      }
      let fx = bf.x;
      let fy = bf.y;
      let fz = bf.z;
      if (bf.building && bf.localOffset) {
        _v1.copy(bf.localOffset).applyQuaternion(bf.building.pivot.quaternion).add(bf.building.pivot.position);
        fx = _v1.x;
        fy = Math.max(0.45, _v1.y);
        fz = _v1.z;
      }
      if (Math.random() < 0.58) {
        this.particles.spawnFire(fx, fy, fz, 2);
      }
      if (Math.random() < 0.42) {
        this.particles.spawnSmoke(fx, fy + 0.85, fz, 1, true);
      }
    }

    // Free-Roam Editor Camera WASD Flying while READY & !freeDriveMode
    if (this.phase === 'READY' && !this.config.freeDriveMode) {
      this.camera.getWorldDirection(_v1);
      _v1.y = 0;
      if (_v1.lengthSq() < 1e-4) _v1.set(0, 0, -1);
      _v1.normalize();
      _right.set(-_v1.z, 0, _v1.x).normalize();

      const flySpd = (this.keys['ShiftLeft'] || this.keys['ShiftRight'] ? 72 : 34) * dt;
      let dx = 0;
      let dy = 0;
      let dz = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) { dx += _v1.x; dz += _v1.z; }
      if (this.keys['KeyS'] || this.keys['ArrowDown']) { dx -= _v1.x; dz -= _v1.z; }
      if (this.keys['KeyD'] || this.keys['ArrowRight']) { dx += _right.x; dz += _right.z; }
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) { dx -= _right.x; dz -= _right.z; }
      if (this.keys['Space'] || this.keys['KeyE']) { dy += 1; }
      if (this.keys['KeyQ'] || this.keys['KeyC']) { dy -= 1; }

      const hLen = Math.hypot(dx, dz);
      if (hLen > 0.01 || Math.abs(dy) > 0.01) {
        if (hLen > 0.01) {
          dx = (dx / hLen) * flySpd;
          dz = (dz / hLen) * flySpd;
        }
        dy *= flySpd * 0.7;
        this.camera.position.x += dx;
        this.camera.position.z += dz;
        this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y + dy, 2.0, 175);
        this.controls.target.x += dx;
        this.controls.target.z += dz;
        this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y + dy, 0, 120);
      }
    }

    if (this.phase === 'RUNNING') {
      this.elapsedSec += simDt;

      const anyMoveKeyHeld = Boolean(
        this.keys['KeyW'] ||
          this.keys['KeyS'] ||
          this.keys['KeyA'] ||
          this.keys['KeyD'] ||
          this.keys['ArrowUp'] ||
          this.keys['ArrowDown'] ||
          this.keys['ArrowLeft'] ||
          this.keys['ArrowRight']
      );

      // Grounded WASD Controls: ALWAYS allow moving/flying your vehicle OR yourself (pedestrian)
      if (this.playerVehicle && !this.ragdoll?.active) {
        const isAir = this.playerVehicle.spec.archetype === 'aircraft';
        if (this.manualActive || this.config.freeDriveMode || anyMoveKeyHeld) {
          this.applyManualVehicleControls(simDt);
        } else if (this.launched && !this.hasCrashed) {
          const body = this.playerVehicle.body;
          const v = body.velocity;
          const targetMs = this.config.speedKmh / 3.6;
          const fwd = this.playerVehicle.getForwardDir();
          const fwdSpeed = v.x * fwd.x + v.z * fwd.z;
          const rv = this.playerVehicle.raycastVehicle;

          // Follow drawn 3D waypoints if user painted a route (advance past overshot points and finish cleanly at end)
          let steerAngle = 0;
          const path = this.config.playerWaypoints;
          if (path && path.length >= 2 && this.playerWaypointIdx < path.length) {
            while (this.playerWaypointIdx < path.length) {
              const wp = path[this.playerWaypointIdx];
              const wx = wp.x - body.position.x;
              const wz = wp.z - body.position.z;
              const wDist = Math.hypot(wx, wz);
              const captureR = Math.max(4.5, Math.min(11.0, Math.abs(fwdSpeed) * 0.25));
              const isLast = this.playerWaypointIdx === path.length - 1;
              const dot = wDist > 0.2 ? (fwd.x * wx + fwd.z * wz) / wDist : 1;
              if (
                wDist < captureR ||
                (!isLast && dot < 0.05 && wDist < 16) ||
                (isLast && dot < -0.1 && wDist < 14)
              ) {
                this.playerWaypointIdx += 1;
              } else {
                break;
              }
            }

            if (this.playerWaypointIdx < path.length) {
              const wp = path[this.playerWaypointIdx];
              const wx = wp.x - body.position.x;
              const wz = wp.z - body.position.z;
              const wDist = Math.hypot(wx, wz);
              if (wDist > 0.5) {
                const nx = wx / wDist;
                const nz = wz / wDist;
                const crossY = fwd.z * nx - fwd.x * nz;
                const dot = fwd.x * nx + fwd.z * nz;
                const errRad = Math.atan2(crossY, dot);
                const maxSteer = THREE.MathUtils.lerp(0.45, 0.16, Math.min(1, Math.abs(fwdSpeed) / 42));
                steerAngle = THREE.MathUtils.clamp(errRad * 0.9, -maxSteer, maxSteer);
                if (!rv || isAir || this.playerVehicle.spec.archetype === 'boat') {
                  const desiredYaw = Math.atan2(nx, nz);
                  body.quaternion.setFromEuler(0, desiredYaw, 0);
                }
              }
            }
          }

          const weatherGripMul =
            this.activeWeather === 'snow'
              ? 0.36
              : this.activeWeather === 'storm'
              ? 0.54
              : this.activeWeather === 'rain'
              ? 0.64
              : this.activeWeather === 'fog'
              ? 0.9
              : 1.0;

          if (rv && !isAir && this.playerVehicle.spec.archetype !== 'boat') {
            this.playerVehicle.applyAntiRollBar(simDt);
            const numW = rv.wheelInfos.length;
            const driveForce = (this.playerVehicle.massKg * 4.4 * Math.max(0.55, weatherGripMul)) / numW;
            const waterlogged = this.playerVehicle.waterSubmergeSec > 0.85;
            rv.setSteeringValue(steerAngle, 0);
            if (numW > 1) rv.setSteeringValue(steerAngle, 1);

            for (let i = 0; i < numW; i++) {
              rv.wheelInfos[i].frictionSlip = this.playerVehicle.baseFrictionSlip * weatherGripMul;
            }

            if (this.config.absBrakes && this.elapsedSec > 0.7) {
              for (let i = 0; i < numW; i++) {
                rv.applyEngineForce(0, i);
                rv.setBrake(this.playerVehicle.massKg * 0.14 * weatherGripMul, i);
              }
              if (fwdSpeed > 8 && Math.random() < 0.35) {
                this.particles.spawnSmoke(body.position.x, body.position.y - 0.5, body.position.z, 1, false);
              }
            } else {
              const force = !waterlogged && fwdSpeed < targetMs ? -driveForce : 0;
              for (let i = 0; i < numW; i++) {
                rv.applyEngineForce(force, i);
                rv.setBrake(0, i);
              }
            }
          } else if (isAir) {
            const airTarget = targetMs <= 1.5 ? 0 : Math.max(targetMs, 26);
            if (airTarget > 1.5 && fwdSpeed < airTarget) {
              const boost = (airTarget - fwdSpeed) * 2.8 * simDt;
              v.x += fwd.x * boost;
              v.z += fwd.z * boost;
            }
            this.applyAircraftAerodynamics(simDt, false);
            if (airTarget > 1.5 && path && path.length >= 2 && this.playerWaypointIdx < path.length) {
              const wp = path[this.playerWaypointIdx];
              const hDist = Math.max(4, Math.hypot(wp.x - body.position.x, wp.z - body.position.z));
              const dy = wp.y - body.position.y;
              if (Math.abs(dy) > 1.2) {
                const eta = Math.max(0.25, hDist / Math.max(12, airTarget));
                const desiredVy = THREE.MathUtils.clamp(dy / eta, -35, 35);
                v.y += (desiredVy - v.y) * Math.min(1, 5.0 * simDt);
              }
            }
          } else {
            if (this.config.absBrakes && this.elapsedSec > 0.7) {
              v.x *= 0.95;
              v.z *= 0.95;
            } else if (fwdSpeed < targetMs) {
              const boost = (targetMs - fwdSpeed) * 2.2 * simDt;
              v.x += fwd.x * boost;
              v.z += fwd.z * boost;
            }
          }
        } else if (this.playerVehicle.raycastVehicle) {
          const rv = this.playerVehicle.raycastVehicle;
          const coast = this.playerVehicle.massKg * 0.018;
          for (let i = 0; i < rv.wheelInfos.length; i++) {
            rv.applyEngineForce(0, i);
            rv.setBrake(coast, i);
          }
        }
      } else if (this.ragdoll && (this.ragdoll.active || !this.playerVehicle)) {
        if (this.playerVehicle?.raycastVehicle) {
          const rv = this.playerVehicle.raycastVehicle;
          const coast = this.playerVehicle.massKg * 0.015;
          for (let i = 0; i < rv.wheelInfos.length; i++) {
            rv.applyEngineForce(0, i);
            rv.setBrake(coast, i);
          }
        }
        // Only walk/move on foot in walking modes (!this.playerVehicle), NOT after crashing & exiting a vehicle
        if (!this.playerVehicle && (this.manualActive || this.config.freeDriveMode || anyMoveKeyHeld)) {
          this.applyManualPedestrianControls(simDt);
        }
      }

      // Check glass window pane collisions & realistic shatter across city buildings + airport tower
      this.stepGlassCollisions();

      // Check water splash, hydroplaning, buoyancy & drag for ALL bodies over the bay (X < -168 or Z > 186)
      this.checkWaterInteraction(simDt);

      this.stepTraffic(simDt);
      this.stepCustomVehicles(simDt);

      const pFocus = this.playerVehicle
        ? _v3.set(
            this.playerVehicle.body.position.x,
            this.playerVehicle.body.position.y,
            this.playerVehicle.body.position.z
          )
        : this.ragdoll
        ? this.ragdoll.getPelvisPos()
        : null;
      for (const npc of this.npcDummies) {
        npc.update(simDt, getTerrainHeight, pFocus);
      }

      if (this.ragdoll && this.ragdoll.active) {
        this.ragdoll.stepEuphoriaBehavior();
        for (const seg of this.ragdoll.segments) {
          const gh = Math.max(0, getTerrainHeight(seg.body.position.x, seg.body.position.z));
          if (seg.body.position.y < gh + 0.12) {
            seg.body.position.y = gh + 0.12;
            if (seg.body.velocity.y < 0) seg.body.velocity.y = 0;
          }
        }
      }
      for (const fam of this.familyDummies) {
        if (fam.ragdoll.active) {
          fam.ragdoll.stepEuphoriaBehavior();
        }
      }

      this.world.step(1 / 60, simDt, 2);

      // High-fall vehicle destruction check
      if (this.playerVehicle && this.launched && !this.hasCrashed) {
        const b = this.playerVehicle.body;
        const gh = Math.max(0, getTerrainHeight(b.position.x, b.position.z));
        if (b.position.y < gh + 1.8 && b.velocity.y < -14) {
          const fallImpactVel = Math.abs(b.velocity.y);
          this.particles.spawnExplosion(b.position.x, gh, b.position.z, 2.2);
          this.playerVehicle.applyImpactDestruction(fallImpactVel * 1.6, (gx, gy, gz) => {
            this.particles.spawnGlass(gx, gy, gz, 24, b.velocity.x, 3.0, b.velocity.z, 8.5, 1.05);
          });
          this.screenShake = 2.6;
          this.hasCrashed = true;
          this.emitCallout('¡CAÍDA DE GRAN ALTURA - DESTRUCCIÓN TOTAL!', 'red');
        }
      }

      // Helicopter blades & external wing turbines/propeller shredding ONLY if thrown directly into rotors/turbines (never on bailout & no explosion)
      if (
        this.ragdoll &&
        this.ragdoll.active &&
        this.playerVehicle &&
        !this.hasCrashed &&
        !this.ragdoll.isIgnoringBody(this.playerVehicle.body)
      ) {
        const spec = this.playerVehicle.spec;
        if (spec.archetype === 'aircraft') {
          const rp = this.ragdoll.segments[1].body.position;
          const vb = this.playerVehicle.body;
          const vp = vb.position;
          const sk = spec.shapeKind;
          const isHeli = sk === 'heli' || sk === 'attack_heli';
          const isSingleProp = sk === 'prop_plane';
          const isJetOrMulti =
            sk === 'airliner' ||
            sk === 'jumbo_airliner' ||
            sk === 'super_airliner' ||
            sk === 'cargo_plane' ||
            sk === 'giant_cargo' ||
            sk === 'supersonic' ||
            sk === 'jet_exec' ||
            sk === 'bomber' ||
            sk === 'fighter' ||
            sk === 'seaplane';

          if (isHeli || isSingleProp || isJetOrMulti) {
            _invQ
              .set(vb.quaternion.x, vb.quaternion.y, vb.quaternion.z, vb.quaternion.w)
              .invert();
            _localHit.set(rp.x - vp.x, rp.y - vp.y, rp.z - vp.z).applyQuaternion(_invQ);

            const hitRotor =
              isHeli &&
              _localHit.y > this.playerVehicle.height * 0.25 &&
              Math.hypot(_localHit.x, _localHit.z) < Math.max(2.6, this.playerVehicle.width * 0.7);
            const hitNoseProp =
              isSingleProp &&
              _localHit.z > this.playerVehicle.length * 0.38 &&
              Math.hypot(_localHit.x, _localHit.y) < 1.35;
            const hitWingTurbine =
              isJetOrMulti &&
              vb.velocity.length() > 6 &&
              Math.abs(_localHit.x) > 1.5 &&
              Math.abs(_localHit.x) < this.playerVehicle.width * 0.42 &&
              Math.abs(_localHit.y) < 1.3 &&
              Math.abs(_localHit.z) < this.playerVehicle.length * 0.25;

            const nowMs = performance.now();
            if ((hitRotor || hitNoseProp || hitWingTurbine) && nowMs - this.lastShredCalloutMs > 1800) {
              this.lastShredCalloutMs = nowMs;
              this.ragdoll.applyInstantTrauma('head', 98, spec.massKg);
              this.ragdoll.applyInstantTrauma('chest', 95, spec.massKg);
              this.particles.spawnSparks(rp.x, rp.y, rp.z, 18);
              crashAudio.playImpact(0.95, 'metal', this.timeScale < 0.6);
              this.emitCallout('¡TRITURADO POR HÉLICE O TURBINA!', 'red');
            }
          }
        }
      }

      // Continuous heavy-vehicle run-over / static crush physics (handles buses, trucks, & RaycastVehicle wheel clearance)
      if (this.ragdoll && this.ragdoll.active && (this.launched || this.manualActive)) {
        this.stepRagdollCrushChecks(simDt);
      }

      // Backup high-speed falling rubble -> NPC injury/death check
      if (this.buildingRubble.length > 0 && this.npcDummies.length > 0) {
        const nowMs = performance.now();
        for (const rub of this.buildingRubble) {
          const rSpd = rub.body.velocity.length();
          if (rSpd < 2.2) continue;
          const rp = rub.body.position;
          for (const npc of this.npcDummies) {
            if (npc.disposed) continue;
            const np = npc.walkBody ? npc.walkBody.position : npc.ragdoll?.segments[1]?.body.position;
            if (!np) continue;
            const dx = rp.x - np.x;
            const dy = rp.y - np.y;
            const dz = rp.z - np.z;
            if (dx * dx + dy * dy + dz * dz < 1.35 && nowMs - (rub.lastNpcCheckMs ?? 0) > 280) {
              rub.lastNpcCheckMs = nowMs;
              const outcome = npc.inflictDebrisOrBuildingImpact(
                rSpd,
                rp,
                rSpd > 7.5 || rub.body.mass >= 85
              );
              if (outcome === 'killed') {
                this.emitCallout('¡NPC APLASTADO POR ESCOMBROS!', 'red');
              } else if (outcome === 'injured') {
                this.emitCallout('¡NPC HERIDO POR ESCOMBROS!', 'orange');
              }
            }
          }
        }
      }

      if (this.playerVehicle && this.ragdoll && !this.ragdoll.active) {
        this.syncSeatedPlayerRagdoll();
      }
      if (this.playerVehicle && this.familyDummies.length > 0) {
        this.syncSeatedFamilyRagdolls();
      }

      // Turbo Dismount air-time score bonus while flying high
      if (this.ragdoll?.active && this.ragdoll.segments[1].body.position.y > 4.0) {
        this.ragdoll.turboScore += Math.round(simDt * 180);
      }

      if (this.playerVehicle) {
        const vp = this.playerVehicle.body.position;
        if (this.playerVehicle.engineDamaged && vp.y > -1.0 && Math.random() < 0.45) {
          this.particles.spawnSmoke(vp.x, vp.y + 0.6, vp.z, 1, true);
        }
        if (this.playerVehicle.onFire && vp.y > -1.0 && Math.random() < 0.65) {
          this.particles.spawnFire(vp.x, vp.y + 0.4, vp.z, 2);
        }
      }

      // Auto-finish settle check only once per crash run when not actively holding keys
      if (
        !this.reportShownForCurrentRun &&
        !this.config.freeDriveMode &&
        !anyMoveKeyHeld &&
        this.launched &&
        this.elapsedSec > 2.0
      ) {
        const vehSpd = this.playerVehicle ? this.playerVehicle.body.velocity.length() : 0;
        const ragSpd = this.ragdoll?.active ? this.ragdoll.segments[1].body.velocity.length() : 0;
        const isFlyingUncrashed =
          this.playerVehicle?.spec.archetype === 'aircraft' && !this.hasCrashed;
        if (
          !isFlyingUncrashed &&
          (this.hasCrashed || !this.playerVehicle || this.ejected) &&
          vehSpd < 0.75 &&
          ragSpd < 0.65
        ) {
          this.settleTimer += dt;
          const waitNeeded = this.manualActive ? 2.4 : 1.35;
          if (this.settleTimer > waitNeeded) {
            this.finishNow();
          }
        } else {
          this.settleTimer = 0;
        }

        if (this.elapsedSec > 16 && !this.manualActive && !isFlyingUncrashed) {
          this.finishNow();
        }
      }
    }

    if (this.playerVehicle) {
      const speed = this.playerVehicle.body.velocity.length();
      this.playerVehicle.syncMesh(speed * simDt * 1.4);
    }
    if (this.ragdoll) {
      this.ragdoll.syncMeshes();
    }
    for (const fam of this.familyDummies) {
      fam.ragdoll.syncMeshes();
    }
    for (const cp of this.cargoProps) {
      cp.mesh.position.set(cp.body.position.x, cp.body.position.y, cp.body.position.z);
      cp.mesh.quaternion.set(
        cp.body.quaternion.x,
        cp.body.quaternion.y,
        cp.body.quaternion.z,
        cp.body.quaternion.w
      );
    }
    for (const rub of this.buildingRubble) {
      rub.mesh.position.set(rub.body.position.x, rub.body.position.y, rub.body.position.z);
      rub.mesh.quaternion.set(
        rub.body.quaternion.x,
        rub.body.quaternion.y,
        rub.body.quaternion.z,
        rub.body.quaternion.w
      );
    }
    for (const obs of this.customObstacles) {
      if (this.phase === 'RUNNING' && obs.stepTrap) {
        obs.stepTrap(simDt, this.worldTime);
      }
      obs.mesh.position.set(obs.body.position.x, obs.body.position.y, obs.body.position.z);
      obs.mesh.quaternion.set(
        obs.body.quaternion.x,
        obs.body.quaternion.y,
        obs.body.quaternion.z,
        obs.body.quaternion.w
      );
    }
    for (const dp of this.city.dynamicProps) {
      dp.mesh.position.set(dp.body.position.x, dp.body.position.y, dp.body.position.z);
      dp.mesh.quaternion.set(
        dp.body.quaternion.x,
        dp.body.quaternion.y,
        dp.body.quaternion.z,
        dp.body.quaternion.w
      );
    }

    this.particles.update(simDt);
    this.updateCamera(dt);

    // Keep 4K shadow frustum snapped around active focus for razor-sharp shadows across the entire city
    if (this.sunLight && this.sunLight.castShadow) {
      const sFocus =
        this.phase === 'READY' && !this.config.freeDriveMode
          ? this.controls.target
          : this.getFocusPosition();
      const texelStep = (82 * 2) / (this.sunLight.shadow.mapSize.width || 2048);
      const sx = Math.round(sFocus.x / texelStep) * texelStep;
      const sz = Math.round(sFocus.z / texelStep) * texelStep;
      this.sunLight.target.position.set(sx, 0, sz);
      this.sunLight.target.updateMatrixWorld();
      this.sunLight.position
        .copy(this.skyWater.sunDirection)
        .multiplyScalar(195)
        .add(this.sunLight.target.position);
    }

    this.uiSyncTimer += dt;
    if (this.uiSyncTimer >= 0.065) {
      this.uiSyncTimer = 0;
      this.emitTelemetry();
    }
  }

  private applyManualVehicleControls(dt: number) {
    if (!this.playerVehicle) return;
    const body = this.playerVehicle.body;
    const rv = this.playerVehicle.raycastVehicle;
    const hasInput = Boolean(
      this.keys['KeyW'] ||
        this.keys['KeyS'] ||
        this.keys['KeyA'] ||
        this.keys['KeyD'] ||
        this.keys['ArrowUp'] ||
        this.keys['ArrowDown'] ||
        this.keys['ArrowLeft'] ||
        this.keys['ArrowRight'] ||
        this.keys['Space'] ||
        this.keys['ShiftLeft'] ||
        this.keys['ShiftRight']
    );
    if (hasInput) {
      body.wakeUp();
    }

    const fwd = this.playerVehicle.getForwardDir();
    const fwdSpeed = body.velocity.x * fwd.x + body.velocity.z * fwd.z;

    const spec = this.playerVehicle.spec;
    const arch = spec.archetype;
    const isAirOrBoat = arch === 'aircraft' || arch === 'boat';

    // Gentle torque-only self-righting assist ONLY if flipped onto roof
    _q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    _v1.set(0, 1, 0).applyQuaternion(_q1);
    if (!isAirOrBoat && hasInput && _v1.y < 0.35) {
      const upAxis = _v2.crossVectors(_v1, _v3.set(0, 1, 0));
      body.angularVelocity.x += upAxis.x * 5.2 * dt;
      body.angularVelocity.z += upAxis.z * 5.2 * dt;
    }

    const shiftBrake = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    const nitro = 1.0;
    const dmgFactor = this.playerVehicle.engineDamaged ? 0.78 : 1.0;

    // Ground wheeled vehicles (cars, motos, trucks, machinery, micromobility, rail)
    if (rv && !isAirOrBoat) {
      this.playerVehicle.applyAntiRollBar(dt);

      const maxSpeed = (spec.maxSpeedKmh / 3.6) * nitro;
      const numW = rv.wheelInfos.length;
      const waterlogged = this.playerVehicle.waterSubmergeSec > 0.85;

      // Aerodynamic drag & rolling resistance for natural top-speed curve and coasting
      const horizSpd = Math.hypot(body.velocity.x, body.velocity.z);
      if (horizSpd > 0.25) {
        const dragDecel = (0.00058 * horizSpd * horizSpd + 0.35) * dt;
        const factor = Math.max(0.75, 1 - dragDecel / horizSpd);
        body.velocity.x *= factor;
        body.velocity.z *= factor;
      }

      const accelG =
        arch === 'rail'
          ? 7.2
          : arch === 'heavy' || arch === 'machinery'
          ? 5.6
          : arch === 'moto' || arch === 'micromobility'
          ? 8.2
          : 7.6;

      // Determine driven wheels count by drivetrain
      let drivenCount = 0;
      for (let i = 0; i < numW; i++) {
        if (this.playerVehicle.detachedWheelFlags[i]) continue;
        const isF = rv.wheelInfos[i].isFrontWheel;
        if (
          this.playerVehicle.drivetrain === 'awd' ||
          (this.playerVehicle.drivetrain === 'fwd' && isF) ||
          (this.playerVehicle.drivetrain === 'rwd' && !isF)
        ) {
          drivenCount++;
        }
      }
      drivenCount = Math.max(1, drivenCount);

      const totalDrive = waterlogged ? 0 : this.playerVehicle.massKg * accelG * nitro * dmgFactor;
      const perWheelForce = totalDrive / drivenCount;
      const brakeMax = this.playerVehicle.massKg * 0.2;

      const throttle = Boolean(this.keys['KeyW'] || this.keys['ArrowUp']);
      const reverseOrBrake = Boolean(this.keys['KeyS'] || this.keys['ArrowDown']);
      const handbrake = Boolean(this.keys['Space']);

      let engineForce = 0;
      let frontBrake = 0;
      let rearBrake = 0;

      if (shiftBrake) {
        // Shift: strong 4-wheel service brake with full tire grip
        engineForce = 0;
        frontBrake = brakeMax * 1.45;
        rearBrake = brakeMax * 1.15;
        if (Math.abs(fwdSpeed) > 10 && Math.random() < 0.35) {
          this.particles.spawnSmoke(body.position.x, body.position.y - 0.35, body.position.z, 1, false);
        }
      } else if (handbrake) {
        engineForce = 0;
        frontBrake = 0;
        rearBrake = brakeMax * 1.55;
        if (Math.abs(fwdSpeed) > 6 && Math.random() < 0.5) {
          this.particles.spawnSmoke(body.position.x, body.position.y - 0.35, body.position.z, 1, false);
        }
      } else if (throttle && !waterlogged) {
        if (fwdSpeed < -1.2) {
          frontBrake = brakeMax * 1.15;
          rearBrake = brakeMax * 0.72;
        } else if (fwdSpeed < maxSpeed) {
          const speedRatio = Math.max(0.16, 1 - Math.max(0, fwdSpeed) / (maxSpeed * 1.08));
          engineForce = -perWheelForce * (0.45 + 0.55 * speedRatio);
        }
      } else if (reverseOrBrake) {
        if (fwdSpeed > 1.2) {
          // Realistic front-biased braking weight transfer
          frontBrake = brakeMax * 1.18;
          rearBrake = brakeMax * 0.68;
          // Completely eliminate forward pitching / tipping when braking on cars, bikes, skateboards, scooters
          body.angularVelocity.x = 0;
          body.angularVelocity.z = 0;
        } else if (!waterlogged && fwdSpeed > -maxSpeed * 0.4) {
          engineForce = perWheelForce * 0.65;
        }
      } else {
        const coast = this.playerVehicle.massKg * 0.012;
        frontBrake = coast;
        rearBrake = coast;
      }

      // Weather Physics: grip, braking distance, hydroplaning, icy drift & storm crosswind
      const weatherGripMul =
        this.activeWeather === 'snow'
          ? 0.34
          : this.activeWeather === 'storm'
          ? 0.54
          : this.activeWeather === 'rain'
          ? 0.62
          : this.activeWeather === 'fog'
          ? 0.9
          : 1.0;
      const weatherBrakeMul =
        this.activeWeather === 'snow'
          ? 0.5
          : this.activeWeather === 'storm'
          ? 0.68
          : this.activeWeather === 'rain'
          ? 0.76
          : this.activeWeather === 'fog'
          ? 0.92
          : 1.0;

      // Slightly lower tire grip on off-road grass/mountain hills vs paved roads
      const terrainH = getTerrainHeight(body.position.x, body.position.z);
      const isOffroadSurface = terrainH > 0.35 && Math.abs(body.position.x) > 12;
      const surfaceGripMul = (isOffroadSurface ? 0.84 : 1.0) * weatherGripMul;
      const baseFriction = this.playerVehicle.baseFrictionSlip * surfaceGripMul;

      if (this.activeWeather === 'storm' && horizSpd > 6) {
        const gust = Math.sin(this.worldTime * 1.45) * 2.8;
        body.velocity.x += gust * dt;
      }
      if ((this.activeWeather === 'rain' || this.activeWeather === 'storm' || this.activeWeather === 'snow') && Math.abs(this.currentSteerRad) > 0.12 && horizSpd > 16) {
        const slipPush = (this.activeWeather === 'snow' ? 3.2 : 1.8) * Math.sign(this.currentSteerRad);
        body.angularVelocity.y += slipPush * 0.45 * dt;
      }

      for (let i = 0; i < numW; i++) {
        if (this.playerVehicle.detachedWheelFlags[i]) continue;
        const wi = rv.wheelInfos[i];
        const isF = wi.isFrontWheel;
        const isDriven =
          this.playerVehicle.drivetrain === 'awd' ||
          (this.playerVehicle.drivetrain === 'fwd' && isF) ||
          (this.playerVehicle.drivetrain === 'rwd' && !isF);

        wi.frictionSlip = !isF && handbrake ? 1.12 * weatherGripMul : baseFriction;
        rv.applyEngineForce(isDriven ? engineForce : 0, i);
        rv.setBrake((isF ? frontBrake : rearBrake) * weatherBrakeMul, i);
      }

      // Speed-sensitive progressive steering with high-speed stability
      const maxSteer = THREE.MathUtils.lerp(0.52, 0.16, Math.min(1, Math.abs(fwdSpeed) / 42));
      let targetSteer = 0;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) targetSteer = maxSteer;
      else if (this.keys['KeyD'] || this.keys['ArrowRight']) targetSteer = -maxSteer;

      const steerRate = targetSteer !== 0 ? 6.2 : 9.0;
      this.currentSteerRad += (targetSteer - this.currentSteerRad) * Math.min(1, steerRate * dt);
      rv.setSteeringValue(this.currentSteerRad, 0);
      if (numW > 1) rv.setSteeringValue(this.currentSteerRad, 1);

      if ((arch === 'moto' || arch === 'micromobility') && _v1.y > 0.45) {
        const upAxis = _v2.crossVectors(_v1, _v3.set(0, 1, 0));
        body.angularVelocity.x += upAxis.x * 11 * dt;
        body.angularVelocity.z += upAxis.z * 11 * dt;
      }
      return;
    }

    if (arch === 'boat') {
      const accel = 24 * nitro * dmgFactor;
      const maxSpd = (spec.maxSpeedKmh / 3.6) * nitro;
      const p = body.position;
      const inWater = (p.x < -168 || p.z > 186) && p.y < getWaterSurfaceY(p.x, p.z, this.worldTime) + 1.2;
      const thrustScale = inWater ? 1.0 : 0.25;

      if (this.keys['KeyW'] || this.keys['ArrowUp']) {
        if (fwdSpeed < maxSpd) {
          body.velocity.x += fwd.x * accel * thrustScale * dt;
          body.velocity.z += fwd.z * accel * thrustScale * dt;
        }
        if (inWater && Math.random() < 0.55) {
          const sternX = p.x - fwd.x * (this.playerVehicle.length * 0.48);
          const sternZ = p.z - fwd.z * (this.playerVehicle.length * 0.48);
          this.particles.spawnWaterFoam(sternX, getWaterSurfaceY(sternX, sternZ, this.worldTime), sternZ, 2);
        }
      }
      if (this.keys['KeyS'] || this.keys['ArrowDown']) {
        if (fwdSpeed > -maxSpd * 0.45) {
          body.velocity.x -= fwd.x * accel * 0.72 * thrustScale * dt;
          body.velocity.z -= fwd.z * accel * 0.72 * thrustScale * dt;
        }
      }
      if (this.keys['Space'] || shiftBrake) {
        body.velocity.x *= Math.max(0.8, 1 - 3.6 * dt);
        body.velocity.z *= Math.max(0.8, 1 - 3.6 * dt);
      }
      let targetYaw = 0;
      const turnAuthority = inWater ? 1.4 : 0.35;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) targetYaw = turnAuthority;
      else if (this.keys['KeyD'] || this.keys['ArrowRight']) targetYaw = -turnAuthority;
      body.angularVelocity.y += (targetYaw - body.angularVelocity.y) * Math.min(1, 6.5 * dt);
      return;
    }

    // Aircraft, Helicopter, Drone, Balloon, Zeppelin & Rocket:
    // W = advance, S = slow/descend, A = turn left, D = turn right,
    // ArrowLeft = incline/bank left, ArrowRight = incline/bank right,
    // ArrowUp/Space = climb, ArrowDown = dive
    const sk = spec.shapeKind;
    const isVtol =
      sk === 'heli' ||
      sk === 'attack_heli' ||
      sk === 'drone' ||
      sk === 'balloon' ||
      sk === 'zeppelin' ||
      sk === 'rocket';
    const accel = (isVtol ? 32 : 42) * nitro * dmgFactor;
    const maxAirSpd = (spec.maxSpeedKmh / 3.6) * nitro;

    if (this.keys['KeyW']) {
      if (fwdSpeed < maxAirSpd) {
        body.velocity.x += fwd.x * accel * dt;
        body.velocity.y += fwd.y * accel * dt;
        body.velocity.z += fwd.z * accel * dt;
      }
      if (isVtol) {
        body.velocity.y += (sk === 'rocket' ? 22 : 10.5) * dt;
      } else {
        const groundY = Math.max(0, getTerrainHeight(body.position.x, body.position.z));
        const horizSpd = Math.hypot(body.velocity.x, body.velocity.z);
        // Smooth runway takeoff lift once forward speed builds
        if (horizSpd > 14 && body.position.y < groundY + 4.5) {
          body.velocity.y += 7.5 * dt;
        }
      }
    }
    if (this.keys['KeyS']) {
      if (isVtol) {
        body.velocity.y -= 9.5 * dt;
      }
      if (fwdSpeed > -12) {
        body.velocity.x -= fwd.x * accel * 0.78 * dt;
        body.velocity.z -= fwd.z * accel * 0.78 * dt;
      }
    }
    if (this.keys['Space'] || this.keys['ArrowUp']) {
      body.velocity.y += (isVtol ? 14.5 : 11.5) * dt;
    }
    if (this.keys['ArrowDown']) {
      body.velocity.y -= 11.5 * dt;
    }
    if (shiftBrake) {
      body.velocity.x *= Math.max(0.8, 1 - 3.8 * dt);
      body.velocity.z *= Math.max(0.8, 1 - 3.8 * dt);
    }

    this.applyAircraftAerodynamics(dt, true);
  }

  private applyAircraftAerodynamics(dt: number, allowManualRollPitchYaw: boolean) {
    if (!this.playerVehicle || this.playerVehicle.spec.archetype !== 'aircraft') return;
    const body = this.playerVehicle.body;
    const sk = this.playerVehicle.spec.shapeKind;
    const isVtol =
      sk === 'heli' ||
      sk === 'attack_heli' ||
      sk === 'drone' ||
      sk === 'balloon' ||
      sk === 'zeppelin' ||
      sk === 'rocket';

    _q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    const fwd = this.playerVehicle.getForwardDir();
    _left.set(1, 0, 0).applyQuaternion(_q1);
    _right.set(-1, 0, 0).applyQuaternion(_q1);
    _v2.set(0, 1, 0).applyQuaternion(_q1); // aircraft local up

    const horizSpd = Math.hypot(body.velocity.x, body.velocity.z);
    const wingsIntact = this.playerVehicle.leftWingMesh?.visible !== false;

    // 1. Wing lift & VTOL hover countering gravity ONLY when powered/flying (unpowered aircraft in the sky fall under gravity)
    const poweredFlight = Boolean(
      this.keys['KeyW'] ||
        this.keys['Space'] ||
        this.keys['ArrowUp'] ||
        (this.launched && !this.manualActive && this.config.speedKmh > 10)
    );
    if (wingsIntact && !this.hasCrashed) {
      if (isVtol && poweredFlight) {
        const hoverAssist = 9.4;
        body.velocity.y += hoverAssist * dt;
        if (!this.keys['Space'] && !this.keys['ArrowUp'] && !this.keys['ArrowDown'] && !this.keys['KeyS']) {
          body.velocity.y *= Math.max(0.82, 1 - 2.6 * dt);
        }
      } else if (!isVtol && horizSpd > 10) {
        const liftFactor = THREE.MathUtils.clamp((horizSpd - 9) / 14, 0, 1.03);
        const upLift = 9.82 * liftFactor * Math.max(0.35, _v2.y);
        body.velocity.y += upLift * dt;
        // Prevent level flight from drifting downward when no dive key is pressed
        if (!this.keys['ArrowDown'] && !this.keys['KeyS'] && body.velocity.y < 0 && horizSpd > 15 && _v2.y > 0.4) {
          body.velocity.y *= Math.max(0.8, 1 - 2.4 * dt);
        }
      }

      // Redirect horizontal flight momentum smoothly along nose heading (no sideways sliding)
      if (!isVtol && horizSpd > 5) {
        const fwdHorizLen = Math.hypot(fwd.x, fwd.z);
        if (fwdHorizLen > 0.05) {
          const fnx = fwd.x / fwdHorizLen;
          const fnz = fwd.z / fwdHorizLen;
          const alignAlpha = Math.min(1, 3.2 * dt);
          body.velocity.x += (fnx * horizSpd - body.velocity.x) * alignAlpha;
          body.velocity.z += (fnz * horizSpd - body.velocity.z) * alignAlpha;
        }
      }
    }

    // 2. Yaw (A = go left, D = go right), Roll/Incline (ArrowLeft / ArrowRight), Pitch (ArrowUp/Space / ArrowDown)
    let targetYaw = 0;
    let rollCmd = 0;
    let pitchCmd = 0;

    if (allowManualRollPitchYaw) {
      if (this.keys['KeyA']) targetYaw = 1.65;
      else if (this.keys['KeyD']) targetYaw = -1.65;

      if (this.keys['ArrowLeft']) rollCmd = -2.65; // Incline left (left wing down)
      else if (this.keys['ArrowRight']) rollCmd = 2.65; // Incline right (right wing down)

      if (this.keys['ArrowUp'] || this.keys['Space']) pitchCmd = 1.35; // Nose up
      else if (this.keys['ArrowDown']) pitchCmd = -1.35; // Nose down
    }

    // Smooth yaw turn around world Y
    body.angularVelocity.y += (targetYaw - body.angularVelocity.y) * Math.min(1, 8.5 * dt);

    // Roll inclination around local forward axis (fwd), with gentle self-leveling only when arrows released
    const curRollRate =
      body.angularVelocity.x * fwd.x +
      body.angularVelocity.y * fwd.y +
      body.angularVelocity.z * fwd.z;
    let desiredRollRate = rollCmd;
    if (rollCmd === 0 && !this.hasCrashed) {
      desiredRollRate = _right.y * 3.0;
    }
    const rollDelta = desiredRollRate - curRollRate;
    const rollGain = Math.min(1, (rollCmd !== 0 ? 10 : 5.5) * dt);
    body.angularVelocity.x += fwd.x * rollDelta * rollGain;
    body.angularVelocity.y += fwd.y * rollDelta * rollGain;
    body.angularVelocity.z += fwd.z * rollDelta * rollGain;

    // Pitch around local right/left axis (ArrowUp = nose up, ArrowDown = nose down)
    const curPitchRate =
      body.angularVelocity.x * _right.x +
      body.angularVelocity.y * _right.y +
      body.angularVelocity.z * _right.z;
    let desiredPitchRate = pitchCmd;
    if (pitchCmd === 0 && !this.hasCrashed) {
      const groundY = Math.max(0, getTerrainHeight(body.position.x, body.position.z));
      const desiredNoseY =
        !isVtol && this.keys['KeyW'] && horizSpd > 14 && body.position.y < groundY + 4.5
          ? 0.16
          : 0.0;
      desiredPitchRate = (desiredNoseY - fwd.y) * 2.4;
    }
    const pitchDelta = desiredPitchRate - curPitchRate;
    const pitchGain = Math.min(1, (pitchCmd !== 0 ? 8.5 : 5.0) * dt);
    body.angularVelocity.x += _right.x * pitchDelta * pitchGain;
    body.angularVelocity.y += _right.y * pitchDelta * pitchGain;
    body.angularVelocity.z += _right.z * pitchDelta * pitchGain;

    if (this.activeWeather === 'storm') {
      body.velocity.x += Math.sin(this.worldTime * 1.9) * 3.8 * dt;
      body.velocity.y += Math.cos(this.worldTime * 2.4) * 1.6 * dt;
    }
  }

  private applyManualPedestrianControls(dt: number) {
    if (!this.ragdoll) return;

    // Move relative to camera XZ forward/right
    this.camera.getWorldDirection(_v1);
    _v1.y = 0;
    if (_v1.lengthSq() < 1e-4) _v1.set(0, 0, -1);
    _v1.normalize();
    _right.set(-_v1.z, 0, _v1.x).normalize();

    const walkSpd = 6.8;
    let mx = 0;
    let mz = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) {
      mx += _v1.x;
      mz += _v1.z;
    }
    if (this.keys['KeyS'] || this.keys['ArrowDown']) {
      mx -= _v1.x;
      mz -= _v1.z;
    }
    if (this.cameraMode === 'first_person') {
      // In dummy first-person on foot, A/D turns the dummy's head & torso yaw smoothly
      let yawTurn = 0;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) yawTurn = 2.4;
      else if (this.keys['KeyD'] || this.keys['ArrowRight']) yawTurn = -2.4;
      if (yawTurn !== 0) {
        if (!this.ragdoll.active) this.ragdoll.setKinematic(false);
        for (const idx of [0, 1, 2]) {
          const b = this.ragdoll.segments[idx].body;
          b.wakeUp();
          b.angularVelocity.y += (yawTurn - b.angularVelocity.y) * Math.min(1, 10 * dt);
        }
      }
    } else {
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) {
        mx -= _right.x;
        mz -= _right.z;
      }
      if (this.keys['KeyD'] || this.keys['ArrowRight']) {
        mx += _right.x;
        mz += _right.z;
      }
    }

    const len = Math.hypot(mx, mz);
    if (len > 0.01) {
      this.ragdoll.stepActiveMovement(mx / len, mz / len, walkSpd, dt);
    }
  }

  private getWaterState(body: CANNON.Body) {
    let st = this.waterBodyStates.get(body);
    if (!st) {
      st = { splashed: false, submergeSec: 0, skipCount: 0, lastBubbleSec: 0 };
      this.waterBodyStates.set(body, st);
    }
    return st;
  }

  private shatterGlassPane(pane: BreakableGlassPane, body: CANNON.Body, isVehicle: boolean) {
    const spd = body.velocity.length();
    if (spd < 3.4 && !isVehicle) {
      // Gentle physical deflection if pedestrian slowly walks into intact glass
      if (pane.halfW < pane.halfD) {
        body.velocity.x = Math.sign(body.position.x - pane.worldX || 1) * 1.4;
      } else {
        body.velocity.z = Math.sign(body.position.z - pane.worldZ || 1) * 1.4;
      }
      return;
    }

    pane.broken = true;
    pane.mesh.visible = false;
    const vx = body.velocity.x;
    const vy = body.velocity.y;
    const vz = body.velocity.z;
    this.particles.spawnGlass(
      pane.worldX,
      pane.worldY,
      pane.worldZ,
      Math.min(30, 14 + Math.round(spd * 0.65)),
      vx,
      vy,
      vz,
      7.5,
      1.05
    );
    crashAudio.playImpact(Math.min(1, Math.max(0.38, spd / 18)), 'glass', this.timeScale < 0.6);

    const bleed = isVehicle ? 0.94 : 0.78;
    body.velocity.x *= bleed;
    body.velocity.z *= bleed;

    const isPlayerBody =
      body === this.playerVehicle?.body || body === this.ragdoll?.segments[1]?.body;
    if (isPlayerBody) {
      this.damageScore += 180;
      if (this.ragdoll) this.ragdoll.turboScore += 240;
      if (!pane.section) {
        this.emitCallout('¡VENTANAL DE TORRE DE CONTROL ROTO!', 'orange');
      } else if (!isVehicle && spd > 6.5) {
        this.ragdoll?.applyInstantTrauma('chest', spd * 0.95);
        this.emitCallout('¡VENTANAL ROTO!', 'orange');
      }
    }
  }

  private stepGlassCollisions() {
    const panes = this.city.breakableGlassPanes;
    if (panes.length === 0) return;

    const testBody = (body: CANNON.Body, radXZ: number, halfH: number, isVehicle: boolean) => {
      const spd = body.velocity.length();
      if (spd < 1.2) return;
      const bx = body.position.x;
      const by = body.position.y;
      const bz = body.position.z;
      for (let i = 0; i < panes.length; i++) {
        const pane = panes[i];
        if (pane.broken) continue;
        if (pane.section?.collapsed) continue;
        if (
          Math.abs(bx - pane.worldX) < pane.halfW + radXZ &&
          Math.abs(by - pane.worldY) < pane.halfH + halfH &&
          Math.abs(bz - pane.worldZ) < pane.halfD + radXZ
        ) {
          this.shatterGlassPane(pane, body, isVehicle);
        }
      }
    };

    const testVehicleGlass = (veh: DestructibleVehicle3D) => {
      const body = veh.body;
      if (body.velocity.lengthSquared() <= 2) return;
      const radXZ = Math.min(veh.width, veh.length) * 0.44;
      const halfH = veh.height * 0.38;
      const fwd = veh.getForwardDir();
      const noseOff = Math.max(0.4, veh.length * 0.34);
      const bx = body.position.x;
      const by = body.position.y;
      const bz = body.position.z;
      const nx = bx + fwd.x * noseOff;
      const nz = bz + fwd.z * noseOff;

      for (let i = 0; i < panes.length; i++) {
        const pane = panes[i];
        if (pane.broken) continue;
        if (pane.section?.collapsed) continue;
        if (Math.abs(by - pane.worldY) >= pane.halfH + halfH) continue;
        const hitCenter =
          Math.abs(bx - pane.worldX) < pane.halfW + radXZ &&
          Math.abs(bz - pane.worldZ) < pane.halfD + radXZ;
        const hitNose =
          Math.abs(nx - pane.worldX) < pane.halfW + radXZ * 0.9 &&
          Math.abs(nz - pane.worldZ) < pane.halfD + radXZ * 0.9;
        if (hitCenter || hitNose) {
          this.shatterGlassPane(pane, body, true);
        }
      }
    };

    if (this.playerVehicle) {
      testVehicleGlass(this.playerVehicle);
    }
    for (const cv of this.customAiVehicles) {
      testVehicleGlass(cv.vehicle);
    }
    for (const tc of this.trafficCars) {
      testVehicleGlass(tc.vehicle);
    }
    if (this.ragdoll?.active) {
      testBody(this.ragdoll.segments[1].body, 0.48, 0.65, false);
    }
    for (const npc of this.npcDummies) {
      if (npc.hit && npc.ragdoll) {
        testBody(npc.ragdoll.segments[1].body, 0.45, 0.62, false);
      }
    }
    for (const cp of this.cargoProps) {
      if (cp.body.velocity.lengthSquared() > 25) {
        testBody(cp.body, 0.55, 0.55, false);
      }
    }
    for (const rub of this.buildingRubble) {
      if (rub.body.velocity.lengthSquared() > 30) {
        testBody(rub.body, 0.6, 0.5, false);
      }
    }
  }

  private stepRagdollCrushChecks(dt: number) {
    if (!this.ragdoll || !this.ragdoll.active) return;
    const nowMs = performance.now();
    let anyCrushed = false;
    let maxCrushMass = 0;

    // 1. Direct Cannon-es contacts with heavy dynamic bodies (buses, trucks, falling rubble, cargo, traps)
    const contacts = this.world.contacts;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const partA = this.ragdoll.getSegmentPart(c.bi);
      const partB = this.ragdoll.getSegmentPart(c.bj);
      if ((partA && partB) || (!partA && !partB)) continue;

      const segBody = partA ? c.bi : c.bj;
      const segPart = (partA ?? partB)!;
      const otherBody = partA ? c.bj : c.bi;
      if (otherBody.mass < 250 || this.ragdoll.isIgnoringBody(otherBody)) continue;

      const relSpd = Math.hypot(
        otherBody.velocity.x - segBody.velocity.x,
        otherBody.velocity.y - segBody.velocity.y,
        otherBody.velocity.z - segBody.velocity.z
      );
      const otherSpd = otherBody.velocity.length();
      const pressingDown = otherBody.position.y > segBody.position.y - 0.12 && otherBody.mass >= 450;
      if (pressingDown || otherSpd >= 1.1 || relSpd >= 1.5) {
        const fractured = this.ragdoll.applyHeavyCrushTick(
          otherBody.mass,
          Math.max(relSpd, otherSpd, 2.2),
          dt,
          [segPart]
        );
        anyCrushed = true;
        maxCrushMass = Math.max(maxCrushMass, otherBody.mass);
        if (fractured) {
          this.damageScore += 420;
        }
      }
    }

    // 2. Underbody & wheel run-over OBB check (buses/trucks ride on suspension above lying ragdolls!)
    const vitalIndices = [0, 1, 2]; // pelvis, chest, head
    const checkVehCrush = (veh: DestructibleVehicle3D | null) => {
      if (!veh || this.ragdoll?.isIgnoringBody(veh.body)) return;
      if (veh.spec.archetype === 'aircraft' && veh.body.position.y > 5) return;
      const vp = veh.body.position;
      const chestPos = this.ragdoll!.segments[1]?.body.position;
      if (!chestPos) return;
      const maxReach = veh.length + veh.width + 2.0;
      const dx = chestPos.x - vp.x;
      const dz = chestPos.z - vp.z;
      if (dx * dx + dz * dz > maxReach * maxReach) return;

      _invQ.set(veh.body.quaternion.x, veh.body.quaternion.y, veh.body.quaternion.z, veh.body.quaternion.w).invert();
      const hitParts: BodyPartId[] = [];
      let minSegY = Infinity;
      for (const idx of vitalIndices) {
        const seg = this.ragdoll!.segments[idx];
        if (!seg) continue;
        const sp = seg.body.position;
        _localHit.set(sp.x - vp.x, sp.y - vp.y, sp.z - vp.z).applyQuaternion(_invQ);
        if (
          Math.abs(_localHit.x) <= veh.width * 0.5 &&
          Math.abs(_localHit.z) <= veh.length * 0.5 &&
          _localHit.y >= -veh.height * 0.78 &&
          _localHit.y <= veh.height * 0.45
        ) {
          hitParts.push(seg.part);
          minSegY = Math.min(minSegY, sp.y);
        }
      }
      if (hitParts.length === 0) return;

      const vehSpd = veh.body.velocity.length();
      const isUnderChassis = minSegY <= vp.y - veh.height * 0.08;
      if (vehSpd >= 0.85 || isUnderChassis) {
        const fractured = this.ragdoll!.applyHeavyCrushTick(
          veh.massKg,
          Math.max(vehSpd, 2.8),
          dt,
          hitParts
        );
        anyCrushed = true;
        maxCrushMass = Math.max(maxCrushMass, veh.massKg);
        if (fractured) {
          this.damageScore += 550;
        }
      }
    };

    checkVehCrush(this.playerVehicle);
    for (const cv of this.customAiVehicles) {
      checkVehCrush(cv.vehicle);
    }
    for (const tc of this.trafficCars) {
      checkVehCrush(tc.vehicle);
    }

    if (anyCrushed && maxCrushMass >= 800 && nowMs - this.lastCrushCalloutMs > 2200) {
      this.lastCrushCalloutMs = nowMs;
      const gApprox = Math.round(
        Math.min(165, 28 * Math.min(3.2, Math.sqrt(maxCrushMass / 2200))) * 10
      ) / 10;
      this.peakG = Math.max(this.peakG, gApprox);
      this.currentG = gApprox;
      crashAudio.playImpact(0.95, 'bone', this.timeScale < 0.6);
      this.emitCallout('¡APLASTADO POR VEHÍCULO!', 'red');
    }
  }

  private checkWaterInteraction(dt: number) {
    const isOverBay = (x: number, z: number) => x < -168 || z > 186;

    const handleVehicleWater = (veh: DestructibleVehicle3D, isPlayer: boolean, onCrashInWater?: () => void) => {
      const body = veh.body;
      const p = body.position;
      if (!isOverBay(p.x, p.z)) return;

      const waveY = getWaterSurfaceY(p.x, p.z, this.worldTime);
      const halfH = veh.height * 0.5;
      const bottomY = p.y - halfH;
      if (bottomY >= waveY) return;

      const st = this.getWaterState(body);
      const entrySpd = body.velocity.length();
      const horizSpd = Math.hypot(body.velocity.x, body.velocity.z);
      const isBoat = veh.spec.archetype === 'boat';
      const isSeaplane = veh.spec.shapeKind === 'seaplane';
      _q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      _v1.set(0, 1, 0).applyQuaternion(_q1);
      const uprightFloat = isBoat || (isSeaplane && _v1.y > 0.45 && !veh.engineDamaged);

      // Shallow high-speed hydroplane skim across water surface before submerging
      if (!uprightFloat && !st.splashed && st.skipCount < 2 && horizSpd > 17 && body.velocity.y > -11) {
        st.skipCount += 1;
        body.velocity.y = Math.max(4.4, horizSpd * 0.23);
        body.velocity.x *= 0.72;
        body.velocity.z *= 0.72;
        this.particles.spawnWaterSplash(p.x, waveY, p.z, 32, body.velocity.x, body.velocity.z, 1.3);
        crashAudio.playImpact(Math.min(1, horizSpd / 28), 'water', this.timeScale < 0.6);
        if (isPlayer) {
          this.emitCallout('¡HIDROPLANEO SOBRE EL AGUA!', 'gold');
        }
        return;
      }

      if (!st.splashed) {
        st.splashed = true;
        onCrashInWater?.();
        const intensity = Math.min(1.85, Math.max(0.7, entrySpd / 20));
        this.particles.spawnWaterSplash(
          p.x,
          waveY,
          p.z,
          Math.min(54, Math.max(20, Math.round(entrySpd * 1.6))),
          body.velocity.x,
          body.velocity.z,
          intensity
        );
        crashAudio.playImpact(Math.min(1, Math.max(0.38, entrySpd / 26)), 'water', this.timeScale < 0.6);

        if (!uprightFloat && entrySpd > 11) {
          body.velocity.scale(0.56, body.velocity);
          if (entrySpd > 16) {
            const det = veh.applyImpactDestruction(entrySpd * 0.78, (gx, gy, gz) => {
              this.particles.spawnGlass(gx, gy, gz, 16, body.velocity.x, 3.0, body.velocity.z, 6.5, 1.0);
            });
            if (isPlayer) {
              this.partsDetached += det;
              if (!this.hasCrashed) {
                this.hasCrashed = true;
                this.impactSpeedKmh = Math.round(entrySpd * 3.6);
              }
            }
          }
          if (isPlayer) {
            this.screenShake = Math.max(this.screenShake, Math.min(1.2, entrySpd * 0.035));
            this.emitCallout(
              entrySpd > 22 ? '¡IMPACTO VIOLENTO EN EL AGUA!' : '¡IMPACTO EN EL AGUA!',
              entrySpd > 22 ? 'red' : 'orange'
            );
            if (this.ragdoll && !this.ragdoll.active) {
              if (!this.config.seatbelt && entrySpd > 20) {
                this.ejectRagdollFromVehicle(entrySpd * 0.7);
              } else if (entrySpd > 18) {
                this.ragdoll.applyInstantTrauma('chest', (entrySpd - 14) * 2.1);
              }
            }
          }
        }
      }

      if (uprightFloat) {
        // 4-point wave surface buoyancy (bow, stern, port, starboard) + keel lateral drag
        const fwd = veh.getForwardDir();
        _right.set(-fwd.z, 0, fwd.x).normalize();
        const halfL = veh.length * 0.36;
        const halfW = veh.width * 0.36;

        const bowY = getWaterSurfaceY(p.x + fwd.x * halfL, p.z + fwd.z * halfL, this.worldTime);
        const sternY = getWaterSurfaceY(p.x - fwd.x * halfL, p.z - fwd.z * halfL, this.worldTime);
        const portY = getWaterSurfaceY(p.x + _right.x * halfW, p.z + _right.z * halfW, this.worldTime);
        const stbdY = getWaterSurfaceY(p.x - _right.x * halfW, p.z - _right.z * halfW, this.worldTime);

        const targetCenterY = (bowY + sternY + portY + stbdY) * 0.25 + veh.height * 0.16;
        const depth = targetCenterY - p.y;
        body.velocity.y += (depth * 24 - body.velocity.y * 4.2) * dt;

        const desiredPitch = Math.atan2(bowY - sternY, Math.max(1.2, halfL * 2));
        const desiredRoll = Math.atan2(portY - stbdY, Math.max(1.0, halfW * 2));
        const upErr = _v2.crossVectors(_v1, _v3.set(0, 1, 0));
        body.angularVelocity.x += (upErr.x * 9.5 + (fwd.z * desiredPitch - fwd.x * desiredRoll) * 1.4 - body.angularVelocity.x * 2.8) * dt;
        body.angularVelocity.z += (upErr.z * 9.5 + (-fwd.x * desiredPitch - fwd.z * desiredRoll) * 1.4 - body.angularVelocity.z * 2.8) * dt;

        const vFwd = body.velocity.x * fwd.x + body.velocity.z * fwd.z;
        const vLat = body.velocity.x * _right.x + body.velocity.z * _right.z;
        const newFwd = vFwd * Math.max(0.85, 1 - 0.35 * dt);
        const newLat = vLat * Math.max(0.45, 1 - 4.2 * dt);
        body.velocity.x = fwd.x * newFwd + _right.x * newLat;
        body.velocity.z = fwd.z * newFwd + _right.z * newLat;

        if (entrySpd > 3.5 && Math.random() < 0.35) {
          this.particles.spawnWaterFoam(p.x, waveY, p.z, 2);
        }
      } else {
        veh.waterSubmergeSec += dt;
        const submergedFrac = THREE.MathUtils.clamp((waveY - bottomY) / Math.max(0.8, veh.height), 0, 1);

        const spd = body.velocity.length();
        const waterDrag = Math.max(0.55, 1 - (1.9 + spd * 0.14) * submergedFrac * dt);
        body.velocity.x *= waterDrag;
        body.velocity.z *= waterDrag;
        body.velocity.y *= Math.max(0.65, 1 - 2.5 * submergedFrac * dt);

        if (veh.waterSubmergeSec < 1.5) {
          body.velocity.y += submergedFrac * 9.2 * dt;
        } else {
          body.velocity.y += submergedFrac * 4.2 * dt;
          const fwd = veh.getForwardDir();
          body.angularVelocity.x -= fwd.z * 0.45 * dt;
          body.angularVelocity.z += fwd.x * 0.45 * dt;
        }

        if (veh.waterSubmergeSec > 0.2) {
          veh.onFire = false;
        }
        if (veh.waterSubmergeSec > 0.75) {
          veh.engineDamaged = true;
        }
        if (spd > 2.5 && p.y > waveY - 1.5 && Math.random() < 0.4) {
          this.particles.spawnWaterFoam(p.x, waveY, p.z, 2);
        }
        if (this.worldTime - st.lastBubbleSec > 0.28 && p.y < waveY - 0.3) {
          st.lastBubbleSec = this.worldTime;
          this.particles.spawnWaterBubbles(p.x, Math.min(waveY - 0.2, p.y + 0.5), p.z, 2);
        }
      }
    };

    if (this.playerVehicle) {
      handleVehicleWater(this.playerVehicle, true);
    }
    for (const cv of this.customAiVehicles) {
      handleVehicleWater(cv.vehicle, false, () => {
        cv.hit = true;
      });
    }
    for (const tc of this.trafficCars) {
      handleVehicleWater(tc.vehicle, false, () => {
        tc.hit = true;
      });
    }

    const applyRagdollWater = (r: Ragdoll3D) => {
      const rp = r.segments[1].body.position;
      if (!isOverBay(rp.x, rp.z)) return;
      const waveY = getWaterSurfaceY(rp.x, rp.z, this.worldTime);
      if (rp.y >= waveY + 0.15) return;

      r.landedInWater = true;
      const chestBody = r.segments[1].body;
      const st = this.getWaterState(chestBody);
      if (!st.splashed) {
        st.splashed = true;
        const entrySpd = chestBody.velocity.length();
        this.particles.spawnWaterSplash(
          rp.x,
          waveY,
          rp.z,
          Math.min(34, Math.max(16, Math.round(entrySpd * 1.3))),
          chestBody.velocity.x,
          chestBody.velocity.z,
          Math.min(1.4, Math.max(0.6, entrySpd / 20))
        );
        crashAudio.playImpact(Math.min(0.88, Math.max(0.32, entrySpd / 26)), 'water', this.timeScale < 0.6);
      }

      for (let s = 0; s < r.segments.length; s++) {
        const segBody = r.segments[s].body;
        const sy = segBody.position.y;
        if (sy < waveY + 0.1) {
          const depth = Math.min(1.5, waveY - sy + 0.1);
          segBody.velocity.x *= Math.max(0.65, 1 - 2.6 * dt);
          segBody.velocity.z *= Math.max(0.65, 1 - 2.6 * dt);
          segBody.velocity.y *= Math.max(0.65, 1 - 3.0 * dt);
          const floatFactor = s <= 2 ? 12.2 : 9.4;
          segBody.velocity.y += floatFactor * Math.min(1, depth + 0.25) * dt;
          segBody.angularVelocity.scale(Math.max(0.7, 1 - 2.8 * dt), segBody.angularVelocity);
        }
      }
    };

    if (this.ragdoll?.active) {
      applyRagdollWater(this.ragdoll);
    }
    for (const fam of this.familyDummies) {
      if (fam.ragdoll.active) {
        applyRagdollWater(fam.ragdoll);
      }
    }
    for (const npc of this.npcDummies) {
      if (npc.hit && npc.ragdoll) {
        applyRagdollWater(npc.ragdoll);
      } else if (!npc.hit && npc.walkBody) {
        const np = npc.walkBody.position;
        if (isOverBay(np.x, np.z) && np.y < getWaterSurfaceY(np.x, np.z, this.worldTime) + 0.2) {
          npc.convertToRagdoll(0, 1.0, 0, 8);
        }
      }
    }

    const applyPropWater = (body: CANNON.Body, buoyant: boolean) => {
      const p = body.position;
      if (!isOverBay(p.x, p.z)) return;
      const waveY = getWaterSurfaceY(p.x, p.z, this.worldTime);
      if (p.y >= waveY + 0.12) return;
      const st = this.getWaterState(body);
      if (!st.splashed) {
        st.splashed = true;
        const spd = body.velocity.length();
        this.particles.spawnWaterSplash(
          p.x,
          waveY,
          p.z,
          Math.min(26, Math.max(12, Math.round(spd * 1.1))),
          body.velocity.x,
          body.velocity.z,
          Math.min(1.1, Math.max(0.45, spd / 22))
        );
        if (spd > 4) {
          crashAudio.playImpact(Math.min(0.65, spd / 28), 'water', this.timeScale < 0.6);
        }
      }
      const depth = Math.min(1.4, waveY - p.y + 0.12);
      body.velocity.x *= Math.max(0.62, 1 - 2.6 * dt);
      body.velocity.z *= Math.max(0.62, 1 - 2.6 * dt);
      body.velocity.y *= Math.max(0.65, 1 - 2.8 * dt);
      body.velocity.y += (buoyant ? 11.4 : 4.2) * Math.min(1, depth + 0.2) * dt;
      body.angularVelocity.scale(Math.max(0.7, 1 - 2.4 * dt), body.angularVelocity);
    };

    for (const cp of this.cargoProps) {
      applyPropWater(cp.body, cp.kind === 'logs' || cp.kind === 'barrels' || cp.kind === 'crates');
    }
    for (const rub of this.buildingRubble) {
      applyPropWater(rub.body, false);
    }
    if (this.playerVehicle) {
      for (const dp of this.playerVehicle.detachedParts) {
        applyPropWater(dp.body, false);
      }
    }
  }

  private stepTraffic(dt: number) {
    const intersections = [-90, 0, 90];
    const playerPos = this.playerVehicle
      ? this.playerVehicle.body.position
      : this.ragdoll?.active
      ? this.ragdoll.segments[1].body.position
      : null;

    for (let i = 0; i < this.trafficCars.length; i++) {
      const tc = this.trafficCars[i];
      const body = tc.vehicle.body;

      if (!tc.hit) {
        body.wakeUp();
        // Keep unhit traffic upright and aligned cleanly with its lane
        body.quaternion.setFromEuler(0, tc.headingRad, 0);
        body.angularVelocity.set(0, 0, 0);

        const curForward = tc.axis === 'x' ? body.position.x : body.position.z;
        const curLateral = tc.axis === 'x' ? body.position.z : body.position.x;

        // Smooth lateral lane centering
        const latCorr = Math.max(-2.5, Math.min(2.5, (tc.laneCoord - curLateral) * 2.8));
        if (tc.axis === 'x') {
          body.velocity.z = latCorr;
        } else {
          body.velocity.x = latCorr;
        }

        let desiredSpeed = tc.cruiseSpeed;

        // 1. Scan ahead for other traffic cars (same lane spacing + cross-traffic intersection yielding)
        for (let j = 0; j < this.trafficCars.length; j++) {
          if (i === j) continue;
          const other = this.trafficCars[j];
          const op = other.vehicle.body.position;
          const otherFwd = tc.axis === 'x' ? op.x : op.z;
          const otherLat = tc.axis === 'x' ? op.z : op.x;

          const aheadDist = (otherFwd - curForward) * tc.dir;
          if (aheadDist > 0 && aheadDist < 22 && Math.abs(otherLat - tc.laneCoord) < 3.6) {
            if (aheadDist < 9.5) {
              desiredSpeed = 0;
            } else {
              desiredSpeed = Math.min(desiredSpeed, other.hit ? 0 : other.currentSpeed * 0.85);
            }
          }
        }

        // Yield at street intersections (-90, 0, 90) with clear right-of-way (no deadlocks)
        for (const inter of intersections) {
          const distToInter = (inter - curForward) * tc.dir;
          if (distToInter > 7 && distToInter < 20) {
            const checkRadius = tc.axis === 'x' ? 18 : 9.5;
            for (let j = 0; j < this.trafficCars.length; j++) {
              if (i === j) continue;
              const other = this.trafficCars[j];
              if (other.axis === tc.axis) continue;
              const op = other.vehicle.body.position;
              const oCross = tc.axis === 'x' ? op.x : op.z;
              const oAlong = tc.axis === 'x' ? op.z : op.x;
              if (Math.abs(oCross - inter) < 16 && Math.abs(oAlong - tc.laneCoord) < checkRadius) {
                desiredSpeed = 0;
                break;
              }
            }
          }
        }

        // 2. Scan ahead for custom obstacles (concrete walls, ramps, crates) so AI cars never slam into walls!
        for (const obs of this.customObstacles) {
          const op = obs.body.position;
          const oFwd = tc.axis === 'x' ? op.x : op.z;
          const oLat = tc.axis === 'x' ? op.z : op.x;
          const aheadDist = (oFwd - curForward) * tc.dir;
          if (aheadDist > 0 && aheadDist < 22 && Math.abs(oLat - tc.laneCoord) < 6.0) {
            desiredSpeed = 0;
          }
        }

        // 3. Brake politely for the player
        if (playerPos) {
          const pFwd = tc.axis === 'x' ? playerPos.x : playerPos.z;
          const pLat = tc.axis === 'x' ? playerPos.z : playerPos.x;
          const aheadDist = (pFwd - curForward) * tc.dir;
          if (aheadDist > 0 && aheadDist < 19 && Math.abs(pLat - tc.laneCoord) < 3.6) {
            desiredSpeed = aheadDist < 11 ? 0 : Math.min(desiredSpeed, 3.0);
          }
        }

        // Smooth acceleration & braking
        if (tc.currentSpeed < desiredSpeed) {
          tc.currentSpeed = Math.min(desiredSpeed, tc.currentSpeed + 7.5 * dt);
        } else if (tc.currentSpeed > desiredSpeed) {
          tc.currentSpeed = Math.max(desiredSpeed, tc.currentSpeed - 18.0 * dt);
        }

        if (tc.axis === 'x') {
          body.velocity.x = tc.dir * tc.currentSpeed;
          // Wrap safely within city road bounds [-148, 102]
          if (body.position.x > 102 && tc.dir === 1) {
            const clear = !this.trafficCars.some(
              (o) => o !== tc && Math.abs(o.vehicle.body.position.x + 148) < 18 && Math.abs(o.vehicle.body.position.z - tc.laneCoord) < 5
            );
            if (clear) body.position.x = -148;
            else body.velocity.x = 0;
          } else if (body.position.x < -148 && tc.dir === -1) {
            const clear = !this.trafficCars.some(
              (o) => o !== tc && Math.abs(o.vehicle.body.position.x - 102) < 18 && Math.abs(o.vehicle.body.position.z - tc.laneCoord) < 5
            );
            if (clear) body.position.x = 102;
            else body.velocity.x = 0;
          }
        } else {
          body.velocity.z = tc.dir * tc.currentSpeed;
          if (body.position.z > 165 && tc.dir === 1) {
            const clear = !this.trafficCars.some(
              (o) => o !== tc && Math.abs(o.vehicle.body.position.z + 165) < 18 && Math.abs(o.vehicle.body.position.x - tc.laneCoord) < 5
            );
            if (clear) body.position.z = -165;
            else body.velocity.z = 0;
          } else if (body.position.z < -165 && tc.dir === -1) {
            const clear = !this.trafficCars.some(
              (o) => o !== tc && Math.abs(o.vehicle.body.position.z - 165) < 18 && Math.abs(o.vehicle.body.position.x - tc.laneCoord) < 5
            );
            if (clear) body.position.z = 165;
            else body.velocity.z = 0;
          }
        }
      } else {
        if (tc.vehicle.engineDamaged && Math.random() < 0.35) {
          this.particles.spawnSmoke(body.position.x, body.position.y + 0.5, body.position.z, 1, true);
        }
      }
      tc.vehicle.syncMesh(body.velocity.length() * dt * 1.3);
    }
  }

  private stepCustomVehicles(dt: number) {
    for (const cv of this.customAiVehicles) {
      const body = cv.vehicle.body;
      const gh = Math.max(0, getTerrainHeight(body.position.x, body.position.z));
      const airborne = body.position.y > gh + cv.vehicle.height * 1.05;

      // Always keep airborne vehicles awake so gravity drops sky-placed vehicles naturally
      if (airborne) {
        body.wakeUp();
      } else if (!cv.fallCrashed && body.velocity.y < -14) {
        cv.fallCrashed = true;
        cv.hit = true;
        const fallVel = Math.abs(body.velocity.y);
        this.particles.spawnExplosion(body.position.x, gh, body.position.z, 1.8);
        cv.vehicle.applyImpactDestruction(fallVel * 1.5, (gx, gy, gz) => {
          this.particles.spawnGlass(gx, gy, gz, 18, body.velocity.x, 2.5, body.velocity.z, 7.5, 1.0);
        });
      }

      if (!cv.hit && cv.cruiseSpeed > 0.1) {
        body.wakeUp();
        if (cv.waypoints && cv.waypoints.length >= 2 && cv.waypointIdx < cv.waypoints.length) {
          const fwdX = Math.sin(cv.headingRad);
          const fwdZ = Math.cos(cv.headingRad);
          while (cv.waypointIdx < cv.waypoints.length) {
            const wp = cv.waypoints[cv.waypointIdx];
            const dx = wp.x - body.position.x;
            const dz = wp.z - body.position.z;
            const dist = Math.hypot(dx, dz);
            const captureR = Math.max(4.5, Math.min(11.0, cv.cruiseSpeed * 0.25));
            const isLast = cv.waypointIdx === cv.waypoints.length - 1;
            const dot = dist > 0.2 ? (fwdX * dx + fwdZ * dz) / dist : 1;
            if (
              dist < captureR ||
              (!isLast && dot < 0.05 && dist < 16) ||
              (isLast && dot < -0.1 && dist < 14)
            ) {
              cv.waypointIdx += 1;
            } else {
              break;
            }
          }
          if (cv.waypointIdx < cv.waypoints.length) {
            const wp = cv.waypoints[cv.waypointIdx];
            const dx = wp.x - body.position.x;
            const dz = wp.z - body.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 0.4) {
              const targetAngle = Math.atan2(dx, dz);
              const diff = Math.atan2(Math.sin(targetAngle - cv.headingRad), Math.cos(targetAngle - cv.headingRad));
              cv.headingRad += diff * Math.min(1, 7.0 * dt);
            }
          }
        }

        if (cv.vehicle.spec.archetype === 'aircraft') {
          let vy = 0;
          if (cv.waypoints && cv.waypoints.length >= 2 && cv.waypointIdx < cv.waypoints.length) {
            const wp = cv.waypoints[cv.waypointIdx];
            const hDist = Math.max(4, Math.hypot(wp.x - body.position.x, wp.z - body.position.z));
            const dy = wp.y - body.position.y;
            if (Math.abs(dy) > 0.8) {
              const eta = Math.max(0.25, hDist / Math.max(12, cv.cruiseSpeed));
              vy = THREE.MathUtils.clamp(dy / eta, -35, 35);
            }
          }
          body.quaternion.setFromEuler(0, cv.headingRad, 0);
          body.angularVelocity.set(0, 0, 0);
          body.velocity.set(
            Math.sin(cv.headingRad) * cv.cruiseSpeed,
            vy,
            Math.cos(cv.headingRad) * cv.cruiseSpeed
          );
        } else if (!airborne) {
          body.quaternion.setFromEuler(0, cv.headingRad, 0);
          body.angularVelocity.set(0, 0, 0);
          body.position.y = Math.max(body.position.y, gh + Math.max(0.45, cv.vehicle.height * 0.48));
          body.velocity.y = 0;
          body.velocity.x = Math.sin(cv.headingRad) * cv.cruiseSpeed;
          body.velocity.z = Math.cos(cv.headingRad) * cv.cruiseSpeed;
        }
      } else if (cv.hit && cv.vehicle.engineDamaged && Math.random() < 0.3) {
        this.particles.spawnSmoke(body.position.x, body.position.y + 0.5, body.position.z, 1, true);
      }
      cv.vehicle.syncMesh(body.velocity.length() * dt * 1.3);
    }
  }

  private updateCamera(dt: number) {
    this.screenShake = Math.max(0, this.screenShake - dt * 2.5);
    const focus = this.getFocusPosition();
    const spectateVeh = this.getActiveSpectateVehicle();
    const spectatingOther = this.spectateIndex > 0 && Boolean(spectateVeh);

    // Free-roam camera in Editor Mode (READY & !freeDriveMode) or explicit Orbit mode
    if ((this.phase === 'READY' && !this.config.freeDriveMode) || this.cameraMode === 'orbit') {
      this.camera.up.set(0, 1, 0);
      this.ragdoll?.setHeadVisible(true);
      this.controls.update();
      if (this.phase === 'READY' && !this.config.freeDriveMode) {
        this.syncGizmoToSelection();
      }
      return;
    }

    if (this.cameraMode === 'first_person') {
      if (spectatingOther && spectateVeh) {
        this.ragdoll?.setHeadVisible(true);
        const vp = spectateVeh.body.position;
        _q1.set(
          spectateVeh.body.quaternion.x,
          spectateVeh.body.quaternion.y,
          spectateVeh.body.quaternion.z,
          spectateVeh.body.quaternion.w
        );
        _v2.copy(spectateVeh.driverSeatOffset).add(_v3.set(0, 0.72, 0.28)).applyQuaternion(_q1);
        _camDesired.set(vp.x + _v2.x, vp.y + _v2.y, vp.z + _v2.z);
        _v3.set(0, 0, 1);
        if (this.fpYawOffset !== 0 || this.fpPitchOffset !== 0) {
          _seatEulerTmp.set(-this.fpPitchOffset, this.fpYawOffset, 0, 'YXZ');
          _v3.applyEuler(_seatEulerTmp);
        }
        _v3.applyQuaternion(_q1);
        _camUp.set(0, 1, 0).applyQuaternion(_q1);
        _camTarget.copy(_camDesired).addScaledVector(_v3, 12);
        this.camera.position.copy(_camDesired);
        this.camera.up.copy(_camUp);
        this.camera.lookAt(_camTarget);
        return;
      }

      if (this.ragdoll) {
        // True Crash-Test Dummy Eye Perspective (inside vehicle, ejected, falling, or walking)
        this.ragdoll.setHeadVisible(false);
        const headBody = this.ragdoll.segments[2].body;
        _q1.set(
          headBody.quaternion.x,
          headBody.quaternion.y,
          headBody.quaternion.z,
          headBody.quaternion.w
        );
        _v1.set(0, 0.04, 0.14).applyQuaternion(_q1);
        _camDesired.set(
          headBody.position.x + _v1.x,
          headBody.position.y + _v1.y,
          headBody.position.z + _v1.z
        );
        _v2.set(0, 0, 1);
        if (this.fpYawOffset !== 0 || this.fpPitchOffset !== 0) {
          _seatEulerTmp.set(-this.fpPitchOffset, this.fpYawOffset, 0, 'YXZ');
          _v2.applyEuler(_seatEulerTmp);
        }
        _v2.applyQuaternion(_q1);
        _camUp.set(0, 1, 0).applyQuaternion(_q1);
        _camTarget.copy(_camDesired).addScaledVector(_v2, 14);
        this.camera.position.copy(_camDesired);
        this.camera.up.copy(_camUp);
        this.camera.lookAt(_camTarget);
        return;
      }
    }

    this.camera.up.set(0, 1, 0);
    this.ragdoll?.setHeadVisible(true);

    if (this.userCamActive) {
      const sizeScale = spectateVeh && (spectatingOther || !this.ragdoll?.active)
        ? Math.max(1, spectateVeh.length * 0.17)
        : 1;
      const distScale = this.visualSettings.followDistance || 1.0;
      const orbitDist = (spectateVeh && (spectatingOther || !this.ragdoll?.active) ? 11.2 * sizeScale : 7.8) * distScale;
      const cosP = Math.cos(this.userCamPitch);
      _camDesired.set(
        focus.x + Math.sin(this.userCamYaw) * cosP * orbitDist,
        focus.y + Math.sin(this.userCamPitch) * orbitDist,
        focus.z + Math.cos(this.userCamYaw) * cosP * orbitDist
      );
      const minCamY = Math.max(1.2, getTerrainHeight(_camDesired.x, _camDesired.z) + 1.2);
      if (_camDesired.y < minCamY) _camDesired.y = minCamY;
      if (this.visualSettings.cameraShake && this.screenShake > 0.01) {
        _camDesired.x += (Math.random() - 0.5) * this.screenShake;
        _camDesired.y += (Math.random() - 0.5) * this.screenShake;
      }
      const lerpRate = this.isCameraDragging ? 18 : 11;
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-lerpRate * dt));
      _camTarget.copy(focus).add(_v1.set(0, 0.9, 0));
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.cameraMode === 'cinematic') {
      const angle = this.worldTime * 0.42 + 0.8;
      _camDesired.set(
        focus.x + Math.cos(angle) * 11,
        Math.max(2.2, focus.y + 3.8),
        focus.z + Math.sin(angle) * 11
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(focus);
      return;
    }

    let backDir = _v2.set(0, 0, 1);
    if (spectateVeh && (spectatingOther || !this.ragdoll?.active)) {
      backDir.copy(spectateVeh.getForwardDir()).negate();
    } else if (this.ragdoll?.active) {
      const rv = this.ragdoll.segments[1].body.velocity;
      if (Math.hypot(rv.x, rv.z) > 2.2) {
        backDir.set(-rv.x, 0, -rv.z).normalize();
      } else {
        const preset = getDistrictPreset(this.config.district);
        const h = preset.headingRad + (this.config.launchAngleDeg * Math.PI) / 180;
        backDir.set(-Math.sin(h), 0, -Math.cos(h));
      }
    }

    const sizeScale = spectateVeh && (spectatingOther || !this.ragdoll?.active)
      ? Math.max(1, spectateVeh.length * 0.17)
      : 1;
    const distScale = this.visualSettings.followDistance || 1.0;
    const dist = (spectateVeh && (spectatingOther || !this.ragdoll?.active) ? 10.5 * sizeScale : 7.2) * distScale;
    const height = (spectateVeh && (spectatingOther || !this.ragdoll?.active) ? 4.1 * Math.min(1.6, sizeScale) : 3.2) * (0.75 + 0.25 * distScale);

    _camDesired.copy(focus).addScaledVector(backDir, dist).add(_v3.set(0, height, 0));
    const minCamY = Math.max(1.2, getTerrainHeight(_camDesired.x, _camDesired.z) + 1.4);
    if (_camDesired.y < minCamY) {
      _camDesired.y = minCamY;
    }

    if (this.visualSettings.cameraShake && this.screenShake > 0.01) {
      _camDesired.x += (Math.random() - 0.5) * this.screenShake;
      _camDesired.y += (Math.random() - 0.5) * this.screenShake;
    }

    this.camera.position.lerp(_camDesired, 1 - Math.exp(-6.5 * dt));
    _camTarget.copy(focus).add(_v1.set(0, 0.9, 0));
    this.camera.lookAt(_camTarget);
  }

  private emitTelemetry() {
    if (!this.onTelemetry) return;
    const speedKmh = this.ragdoll?.active
      ? this.ragdoll.getSpeedKmh()
      : this.playerVehicle
      ? Math.round(this.playerVehicle.body.velocity.length() * 3.6)
      : 0;
    const report = this.buildCurrentReport();
    this.currentG *= 0.88;

    this.onTelemetry({
      speedKmh,
      currentG: Math.round(this.currentG * 10) / 10,
      peakG: this.peakG,
      damageScore: this.damageScore,
      turboScore: this.ragdoll ? this.ragdoll.turboScore + this.partsDetached * 450 : 0,
      fracturesCount: this.ragdoll ? this.ragdoll.fracturesCount : 0,
      partsDetached: this.partsDetached,
      ragdollActive: Boolean(this.ragdoll?.active),
      ejected: this.ejected,
      airbagDeployed: this.airbagDeployed,
      elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      estimatedSurvival: report.survivalProbability,
      partSeverities: this.ragdoll
        ? this.ragdoll.getPartSeverities()
        : {
            head: 'nominal',
            neck: 'nominal',
            chest: 'nominal',
            pelvis: 'nominal',
            arms: 'nominal',
            legs: 'nominal',
          },
    });
  }

  private clearDynamicEntities() {
    if (this.playerVehicle) {
      this.playerVehicle.dispose();
      this.playerVehicle = null;
    }
    if (this.ragdoll) {
      this.scene.remove(this.ragdoll.group);
      this.ragdoll.dispose();
      this.ragdoll = null;
    }
    for (const fam of this.familyDummies) {
      this.scene.remove(fam.ragdoll.group);
      fam.ragdoll.dispose();
    }
    this.familyDummies = [];
    for (const cp of this.cargoProps) {
      this.world.removeBody(cp.body);
      this.scene.remove(cp.mesh);
    }
    this.cargoProps = [];
    for (const rub of this.buildingRubble) {
      this.world.removeBody(rub.body);
      this.scene.remove(rub.mesh);
    }
    this.buildingRubble = [];
    this.rubbleBodies.clear();
    for (const dm of this.buildingDamageMeshes) {
      dm.parent.remove(dm.obj);
    }
    this.buildingDamageMeshes = [];
    this.buildingFires = [];

    for (const tc of this.trafficCars) {
      tc.vehicle.dispose();
    }
    this.trafficCars = [];
    for (const cv of this.customAiVehicles) {
      cv.vehicle.dispose();
    }
    this.customAiVehicles = [];
    for (const npc of this.npcDummies) {
      npc.dispose();
    }
    this.npcDummies = [];
    this.npcByWalkBody.clear();
    for (const obs of this.customObstacles) {
      this.world.removeBody(obs.body);
      if (obs.auxBody) {
        this.world.removeBody(obs.auxBody);
      }
      this.scene.remove(obs.mesh);
      if (obs.auxMesh) {
        this.scene.remove(obs.auxMesh);
      }
    }
    this.customObstacles = [];
    this.disposableExtras.forEach((d) => d.dispose());
    this.disposableExtras = [];
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      this.stepSimulation(dt);
      if (this.composer && !this.isSoftwareGl) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleCanvasPointerDown, { capture: true });
    window.removeEventListener('pointermove', this.handleCanvasPointerMove);
    window.removeEventListener('pointerup', this.handleCanvasPointerUp);
    window.removeEventListener('pointercancel', this.handleCameraDragCancel);
    window.removeEventListener('blur', this.handleCameraDragCancel);
    this.renderer.domElement.removeEventListener('wheel', this.handleCanvasWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleCanvasContextMenu);

    this.clearDynamicEntities();
    if (this.precipMesh) {
      this.scene.remove(this.precipMesh);
      this.precipMesh.geometry.dispose();
      this.precipMat?.dispose();
    }
    this.gizmo.dispose();
    this.pathViz.dispose();
    this.particles.dispose();
    this.skyWater.dispose();
    this.city.dispose();
    disposeCityTextures(this.textures);
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
