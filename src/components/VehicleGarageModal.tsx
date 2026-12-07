import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Check, Search, Sparkles, User, X } from 'lucide-react';
import { getVehicleSpec, VEHICLE_CATALOG, VEHICLE_CATEGORIES } from '../data/vehicleCatalog';
import { buildVehicleVisuals } from '../engine3d/vehicleVisuals';
import { VehicleCategoryId, VehicleSpec } from '../types/simulation3d';

interface Props {
  currentVehicleId: string;
  mode: 'player' | 'spawn_extra';
  onSelect: (vehicleId: string) => void;
  onClose: () => void;
}

const ARCHETYPE_LABELS: Record<VehicleSpec['archetype'], string> = {
  car: 'Automóvil / Terrestre',
  moto: 'Motocicleta / Ligero',
  heavy: 'Transporte Pesado',
  machinery: 'Maquinaria Especial',
  micromobility: 'Micromovilidad',
  rail: 'Ferroviario',
  aircraft: 'Aéreo / Espacial',
  boat: 'Marítimo / Acuático',
};

export function VehicleGarageModal({ currentVehicleId, mode, onSelect, onClose }: Props) {
  const initialSpec =
    currentVehicleId === 'pedestrian'
      ? VEHICLE_CATALOG[3] // sedán as default 3D preview if currently pedestrian
      : getVehicleSpec(currentVehicleId);

  const [selectedId, setSelectedId] = useState<string>(
    currentVehicleId === 'pedestrian' ? 'sedan' : initialSpec.id
  );
  const [activeCategory, setActiveCategory] = useState<VehicleCategoryId | 'all'>(
    initialSpec.category
  );
  const [search, setSearch] = useState('');

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const previewApiRef = useRef<{ setVehicle: (id: string) => void } | null>(null);

  const activeSpec = useMemo(() => getVehicleSpec(selectedId), [selectedId]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return VEHICLE_CATALOG.filter((v) => {
      if (!q && activeCategory !== 'all' && v.category !== activeCategory) return false;
      if (q) {
        return (
          v.name.toLowerCase().includes(q) ||
          v.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeCategory, search]);

  // Isolated 3D Showroom Renderer (Turntable spinning to its left on the left pane)
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(wrap.clientWidth || 380, wrap.clientHeight || 320);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1018);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.88;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (wrap.clientWidth || 380) / (wrap.clientHeight || 320),
      0.1,
      200
    );

    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.72);
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.82);
    keyLight.position.set(10, 14, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-10, 6, -8);
    scene.add(hemi, keyLight, rimLight);

    // Showroom turntable platform
    const discGeo = new THREE.CylinderGeometry(4.2, 4.4, 0.24, 48);
    const discMat = new THREE.MeshStandardMaterial({
      color: 0x161c29,
      roughness: 0.28,
      metalness: 0.72,
      envMapIntensity: 1.4,
    });
    const ringGeo = new THREE.RingGeometry(4.02, 4.18, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
    const platform = new THREE.Mesh(discGeo, discMat);
    platform.position.y = -0.14;
    platform.receiveShadow = true;
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.01;
    scene.add(platform, ring);

    const turntable = new THREE.Group();
    scene.add(turntable);

    let currentGroup: THREE.Group | null = null;
    let currentDisposables: { dispose: () => void }[] = [];

    const loadPreviewModel = (vehId: string) => {
      if (currentGroup) {
        turntable.remove(currentGroup);
        currentGroup = null;
      }
      currentDisposables.forEach((d) => d.dispose());
      currentDisposables = [];

      const spec = getVehicleSpec(vehId);
      const built = buildVehicleVisuals(spec, currentDisposables, {
        wheelScene: null,
        castShadow: true,
        addGroundShadow: true,
      });

      const g = built.group;
      // Compute bounding box to center and frame any vehicle from skateboard to cruise ship cleanly!
      const box = new THREE.Box3().setFromObject(g);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      g.position.set(-center.x, -box.min.y + 0.04, -center.z);
      turntable.add(g);
      currentGroup = g;

      const maxDim = Math.max(size.x, size.y, size.z, 2.2);
      const scaleDisc = Math.max(1, maxDim / 6.5);
      platform.scale.set(scaleDisc, 1, scaleDisc);
      ring.scale.set(scaleDisc, scaleDisc, 1);

      const camDist = maxDim * 1.55 + 1.4;
      camera.position.set(camDist * 0.72, maxDim * 0.56 + 0.8, camDist * 0.78);
      camera.lookAt(0, size.y * 0.42, 0);
    };

    previewApiRef.current = { setVehicle: loadPreviewModel };
    loadPreviewModel(selectedId);

    const handleResize = () => {
      if (!wrap) return;
      const rw = wrap.clientWidth || 380;
      const rh = wrap.clientHeight || 320;
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
      renderer.setSize(rw, rh);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Spin continuously toward the vehicle's left
      turntable.rotation.y -= dt * 0.75;
      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      currentDisposables.forEach((d) => d.dispose());
      discGeo.dispose();
      discMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === wrap) {
        wrap.removeChild(renderer.domElement);
      }
      previewApiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    previewApiRef.current?.setVehicle(selectedId);
  }, [selectedId]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Selector de Vehículos 3D"
    >
      <div className="w-full max-w-6xl h-[88vh] max-h-[760px] bg-[#141822] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10 bg-[#10141d]">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-100">
                {mode === 'player'
                  ? 'Garaje Completo · Elige tu Vehículo'
                  : 'Añadir Vehículo Extra a la Escena'}
              </h2>
              <p className="text-xs text-slate-400">
                {VEHICLE_CATALOG.length} vehículos disponibles en 8 categorías · Vista 3D girando a la izquierda
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar selector"
            className="p-2 rounded-lg bg-[#1d2332] border border-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Split Body: Left 3D Turntable + Right Categories & Vehicle Grid */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* LEFT PANE: 3D Rotating Vehicle Preview */}
          <div className="md:col-span-5 flex flex-col border-b md:border-b-0 md:border-r border-white/10 bg-[#0c1018]">
            <div ref={canvasWrapRef} className="relative flex-1 min-h-[220px] w-full overflow-hidden">
              <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-[#141822]/90 border border-white/10 text-[11px] font-medium text-amber-300">
                Vista 3D Giratoria
              </div>
            </div>

            {/* Active Vehicle Details & Confirm CTA */}
            <div className="p-4 border-t border-white/10 bg-[#111622] space-y-3">
              <div>
                <p className="text-[11px] text-amber-400 font-semibold uppercase tracking-wide">
                  {ARCHETYPE_LABELS[activeSpec.archetype]}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-100 mt-0.5">
                  {activeSpec.name}
                </h3>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular">
                <div className="bg-[#0b0e15] border border-white/10 rounded-lg p-2">
                  <p className="text-[10px] text-slate-400 font-sans">Masa</p>
                  <p className="font-bold text-slate-100">
                    {activeSpec.massKg.toLocaleString()} kg
                  </p>
                </div>
                <div className="bg-[#0b0e15] border border-white/10 rounded-lg p-2">
                  <p className="text-[10px] text-slate-400 font-sans">Vel. Máx</p>
                  <p className="font-bold text-amber-400">{activeSpec.maxSpeedKmh} km/h</p>
                </div>
                <div className="bg-[#0b0e15] border border-white/10 rounded-lg p-2">
                  <p className="text-[10px] text-slate-400 font-sans">Largo × Ancho</p>
                  <p className="font-bold text-slate-200">
                    {activeSpec.l.toFixed(1)}×{activeSpec.w.toFixed(1)}m
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSelect(activeSpec.id)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 rounded-xl hover:bg-amber-300 transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {mode === 'player' ? 'Conducir este Vehículo' : 'Seleccionar para Añadir'}
                  </span>
                </button>
                {mode === 'player' && (
                  <button
                    type="button"
                    onClick={() => onSelect('pedestrian')}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-200 bg-[#1c2231] border border-white/15 rounded-xl hover:bg-[#262e42] cursor-pointer"
                  >
                    <User className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>Modo Peatón</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT PANE: Search, Categories & Vehicle Cards */}
          <div className="md:col-span-7 flex flex-col min-h-0 bg-[#141822]">
            <div className="p-3.5 border-b border-white/10 space-y-2.5">
              {/* Search Box */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Buscar entre ${VEHICLE_CATALOG.length} vehículos (ej. avión, fórmula 1, monster truck, skate, autobús)...`}
                  className="w-full bg-[#0c1018] border border-white/15 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Category Tabs */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                    activeCategory === 'all' && !search
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-[#0f131c] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  Todos ({VEHICLE_CATALOG.length})
                </button>
                {VEHICLE_CATEGORIES.map((cat) => {
                  const active = activeCategory === cat.id && !search;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setActiveCategory(cat.id);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-[#0f131c] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Vehicle Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2 content-start">
              {filteredVehicles.map((v) => {
                const isSelected = selectedId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    onDoubleClick={() => onSelect(v.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                        : 'bg-[#0e121b] border-white/10 text-slate-200 hover:border-white/30'
                    }`}
                  >
                    <p className="text-xs font-bold leading-snug line-clamp-2">{v.name}</p>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 font-mono-tabular">
                      <span>{v.massKg >= 1000 ? `${(v.massKg / 1000).toFixed(1)}t` : `${v.massKg}kg`}</span>
                      <span className="text-amber-300">{v.maxSpeedKmh} km/h</span>
                    </div>
                  </button>
                );
              })}
              {filteredVehicles.length === 0 && (
                <div className="col-span-full py-12 text-center text-xs text-slate-400">
                  No se encontraron vehículos para "{search}".
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
