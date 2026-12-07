import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, Check, X } from 'lucide-react';
import { getVehicleSpec } from '../data/vehicleCatalog';
import { buildVehicleVisuals } from '../engine3d/vehicleVisuals';
import { CustomObstacleKind, ObstaclePreset } from '../types/simulation3d';

interface ObstacleOption {
  key: string;
  id?: ObstaclePreset;
  freeKind?: CustomObstacleKind;
  name: string;
  tag: string;
  description: string;
  massLabel: string;
  dangerLabel: string;
}

const OBSTACLE_ITEMS: ObstacleOption[] = [
  {
    key: 'ramp',
    id: 'ramp',
    freeKind: 'ramp',
    name: 'Rampa de Salto',
    tag: 'Acrobacia Aérea',
    description: 'Rampa inclinada de acero para lanzar vehículos o motos por los aires.',
    massLabel: 'Estático',
    dangerLabel: 'Medio',
  },
  {
    key: 'mega_ramp_prop',
    freeKind: 'mega_ramp_prop',
    name: 'Mega Rampa Gigante',
    tag: 'Salto Extremo',
    description: 'Rampa alta de gran inclinación para vuelos espectaculares sobre la ciudad.',
    massLabel: 'Estático',
    dangerLabel: 'Alto',
  },
  {
    key: 'spring_trap',
    freeKind: 'spring_trap',
    name: 'Trampa Catapulta',
    tag: 'Impulso Vertical',
    description: 'Plataforma hidráulica con resortes que dispara vehículos y muñecos hacia el cielo.',
    massLabel: 'Sensor',
    dangerLabel: 'Extremo',
  },
  {
    key: 'pendulum_hammer',
    freeKind: 'pendulum_hammer',
    name: 'Martillo Péndulo',
    tag: 'Trampa Oscilante',
    description: 'Pórtico de acero con mazo gigante balanceándose de lado a lado sobre el camino.',
    massLabel: 'Dinámico',
    dangerLabel: 'Extremo',
  },
  {
    key: 'spinning_blade',
    freeKind: 'spinning_blade',
    name: 'Sierra Giratoria',
    tag: 'Aspas Mortales',
    description: 'Cuchillas de acero rotando a alta velocidad para destrozar cualquier vehículo.',
    massLabel: 'Rotativo',
    dangerLabel: 'Extremo',
  },
  {
    key: 'spike_strip',
    freeKind: 'spike_strip',
    name: 'Trampa de Púas',
    tag: 'Ponchallantas',
    description: 'Banda policial con púas metálicas que revienta neumáticos y descontrola el auto.',
    massLabel: 'Estático',
    dangerLabel: 'Alto',
  },
  {
    key: 'oil_slick',
    freeKind: 'oil_slick',
    name: 'Charco de Aceite',
    tag: 'Derrape Total',
    description: 'Superficie resbaladiza que hace girar violentamente los vehículos sin control.',
    massLabel: 'Superficie',
    dangerLabel: 'Medio',
  },
  {
    key: 'concrete_barrier',
    freeKind: 'concrete_barrier',
    name: 'Barrera de Hormigón',
    tag: 'Bloque Pesado',
    description: 'Muro Jersey de concreto sólido para impactos frontales de alta energía.',
    massLabel: '750 kg',
    dangerLabel: 'Alto',
  },
  {
    key: 'explosive_barrels',
    id: 'explosive_barrels',
    freeKind: 'explosive_barrel',
    name: 'Barriles Explosivos',
    tag: 'Onda Expansiva',
    description: 'Barriles combustibles que detonan con fuego y onda de choque al recibir impacto.',
    massLabel: '35 kg c/u',
    dangerLabel: 'Extremo',
  },
  {
    key: 'minefield',
    id: 'minefield',
    freeKind: 'mine',
    name: 'Minas de Impulso',
    tag: 'Detonación Turbo',
    description: 'Minas terrestres luminosas que lanzan el vehículo hacia arriba al pisarlas.',
    massLabel: 'Sensor Proximidad',
    dangerLabel: 'Alto',
  },
  {
    key: 'speed_bumps',
    id: 'speed_bumps',
    freeKind: 'speed_bump',
    name: 'Topes Turbo',
    tag: 'Desestabilizador',
    description: 'Reductores de velocidad de alto perfil que hacen rebotar la suspensión.',
    massLabel: 'Estático',
    dangerLabel: 'Bajo',
  },
  {
    key: 'crates',
    id: 'crates',
    freeKind: 'crate',
    name: 'Cajas de Madera',
    tag: 'Destructible',
    description: 'Cajas ligeras que salen volando al atravesarlas sin detener el vehículo.',
    massLabel: '45 kg c/u',
    dangerLabel: 'Bajo',
  },
  {
    key: 'traffic_jam',
    id: 'traffic_jam',
    name: 'Autos Estacionados',
    tag: 'Colisión Múltiple',
    description: 'Tres vehículos estacionados atravesados en el camino para provocar choques en cadena.',
    massLabel: '1,400–2,200 kg',
    dangerLabel: 'Alto',
  },
  {
    key: 'none',
    id: 'none',
    name: 'Vía Despejada',
    tag: 'Sin Obstáculo',
    description: 'Camino completamente libre sin obstáculos frontales.',
    massLabel: '—',
    dangerLabel: 'Nulo',
  },
];

interface Props {
  mode: 'frontal' | 'free';
  currentPreset: ObstaclePreset;
  currentFreeKind?: CustomObstacleKind;
  onSelectFrontal?: (preset: ObstaclePreset) => void;
  onSelectFree?: (kind: CustomObstacleKind) => void;
  onClose: () => void;
}

function createHazardStripeTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#111827';
    for (let i = -128; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - 48, 128);
      ctx.lineTo(i - 64, 128);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function ObstacleGarageModal({
  mode,
  currentPreset,
  currentFreeKind,
  onSelectFrontal,
  onSelectFree,
  onClose,
}: Props) {
  const visibleItems = useMemo(
    () => (mode === 'free' ? OBSTACLE_ITEMS.filter((o) => Boolean(o.freeKind)) : OBSTACLE_ITEMS.filter((o) => Boolean(o.id))),
    [mode]
  );

  const initialKey: string = useMemo(() => {
    if (mode === 'free' && currentFreeKind) {
      return visibleItems.find((o) => o.freeKind === currentFreeKind)?.key ?? 'ramp';
    }
    return visibleItems.find((o) => o.id === currentPreset)?.key ?? 'none';
  }, [mode, currentFreeKind, currentPreset, visibleItems]);

  const [selectedKey, setSelectedKey] = useState<string>(initialKey);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const previewApiRef = useRef<{ setObstacle: (key: string) => void } | null>(null);

  const activeItem = useMemo(
    () => visibleItems.find((o) => o.key === selectedKey) ?? visibleItems[0],
    [visibleItems, selectedKey]
  );

  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(wrap.clientWidth || 380, wrap.clientHeight || 320);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1018);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, (wrap.clientWidth || 380) / (wrap.clientHeight || 320), 0.1, 150);
    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.9);
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(8, 14, 10);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-8, 5, -8);
    scene.add(hemi, keyLight, rimLight);

    const discGeo = new THREE.CylinderGeometry(4.0, 4.2, 0.24, 40);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x161c29, roughness: 0.35, metalness: 0.65 });
    const ringGeo = new THREE.RingGeometry(3.84, 4.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
    const platform = new THREE.Mesh(discGeo, discMat);
    platform.position.y = -0.14;
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.01;
    scene.add(platform, ring);

    const hazardTex = createHazardStripeTex();
    const turntable = new THREE.Group();
    scene.add(turntable);

    let currentGroup: THREE.Group | null = null;
    let currentDisposables: { dispose: () => void }[] = [];

    const loadPreview = (obsKey: string) => {
      if (currentGroup) {
        turntable.remove(currentGroup);
        currentGroup = null;
      }
      currentDisposables.forEach((d) => d.dispose());
      currentDisposables = [];

      const g = new THREE.Group();
      const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
        currentDisposables.push(geo);
        return geo;
      };
      const trackMat = <T extends THREE.Material>(mat: T): T => {
        currentDisposables.push(mat);
        return mat;
      };

      if (obsKey === 'ramp' || obsKey === 'mega_ramp_prop') {
        const isMega = obsKey === 'mega_ramp_prop';
        const rampMat = trackMat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55, metalness: 0.3 }));
        const deck = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(isMega ? 4.0 : 3.6, 0.32, isMega ? 6.4 : 5.2)),
          rampMat
        );
        deck.rotation.x = isMega ? -0.36 : -0.28;
        deck.position.y = isMega ? 1.25 : 0.9;
        const braceMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 }));
        const brace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, isMega ? 1.9 : 1.3, 0.4)), braceMat);
        brace.position.set(0, isMega ? 0.95 : 0.65, -2.1);
        g.add(deck, brace);
      } else if (obsKey === 'spring_trap') {
        const padMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.5, roughness: 0.35 }));
        const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 }));
        const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.2, 3.4)), steelMat);
        base.position.y = 0.1;
        const coil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.65, 0.75, 0.6, 16)), steelMat);
        coil.position.y = 0.45;
        const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.22, 3.2)), padMat);
        top.position.y = 0.85;
        g.add(base, coil, top);
      } else if (obsKey === 'pendulum_hammer') {
        const frameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 }));
        const headMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.6, roughness: 0.3 }));
        const pGeo = trackGeo(new THREE.BoxGeometry(0.35, 3.8, 0.35));
        const p1 = new THREE.Mesh(pGeo, frameMat);
        p1.position.set(-2.2, 1.9, 0);
        const p2 = new THREE.Mesh(pGeo, frameMat);
        p2.position.set(2.2, 1.9, 0);
        const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8, 0.35, 0.4)), frameMat);
        beam.position.set(0, 3.8, 0);
        const rod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 2.3, 10)), frameMat);
        rod.position.set(0.7, 2.6, 0);
        rod.rotation.z = 0.45;
        const hammer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.7, 0.7, 1.6, 16)), headMat);
        hammer.rotation.x = Math.PI / 2;
        hammer.position.set(1.25, 1.5, 0);
        g.add(p1, p2, beam, rod, hammer);
      } else if (obsKey === 'spinning_blade') {
        const hubMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.3 }));
        const bladeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 }));
        const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.7, 1.1, 16)), hubMat);
        hub.position.y = 0.55;
        const b1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.12, 0.48)), bladeMat);
        b1.position.y = 0.85;
        const b2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.12, 5.2)), bladeMat);
        b2.position.y = 0.85;
        g.add(hub, b1, b2);
      } else if (obsKey === 'spike_strip') {
        const barMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6, metalness: 0.4 }));
        const spikeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.15 }));
        const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8, 0.12, 0.8)), barMat);
        strip.position.y = 0.06;
        g.add(strip);
        const sGeo = trackGeo(new THREE.ConeGeometry(0.09, 0.42, 8));
        for (let i = -4; i <= 4; i++) {
          const sp = new THREE.Mesh(sGeo, spikeMat);
          sp.position.set(i * 0.5, 0.32, 0);
          g.add(sp);
        }
      } else if (obsKey === 'oil_slick') {
        const oilMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x09090b, roughness: 0.05, metalness: 0.35, clearcoat: 1.0 }));
        const puddle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.4, 2.5, 0.05, 24)), oilMat);
        puddle.position.y = 0.03;
        g.add(puddle);
      } else if (obsKey === 'concrete_barrier') {
        const concMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }));
        const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 1.3, 0.95)), concMat);
        wall.position.y = 0.65;
        const stripe = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(3.82, 0.25, 0.98)),
          trackMat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 }))
        );
        stripe.position.y = 1.1;
        g.add(wall, stripe);
      } else if (obsKey === 'explosive_barrels') {
        const bMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.55 }));
        const ringM = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
        const bGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 1.3, 16));
        const rGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 16));
        const coords: [number, number, number][] = [
          [-1.0, 0.65, 0],
          [0, 0.65, 0],
          [1.0, 0.65, 0],
          [-0.5, 1.95, 0],
          [0.5, 1.95, 0],
        ];
        for (const [bx, by, bz] of coords) {
          const barrel = new THREE.Mesh(bGeo, bMat);
          barrel.position.set(bx, by, bz);
          const stripe = new THREE.Mesh(rGeo, ringM);
          stripe.position.set(bx, by, bz);
          g.add(barrel, stripe);
        }
      } else if (obsKey === 'minefield') {
        const padMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xf97316,
            emissive: 0xef4444,
            emissiveIntensity: 1.1,
            roughness: 0.35,
          })
        );
        const capMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.6 }));
        const padGeo = trackGeo(new THREE.CylinderGeometry(0.7, 0.85, 0.18, 18));
        const capGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.1, 14));
        for (const [mx, mz] of [
          [-1.3, -0.7],
          [0, 0.9],
          [1.3, -0.7],
        ]) {
          const m = new THREE.Mesh(padGeo, padMat);
          m.position.set(mx, 0.09, mz);
          const c = new THREE.Mesh(capGeo, capMat);
          c.position.set(mx, 0.2, mz);
          g.add(m, c);
        }
      } else if (obsKey === 'speed_bumps') {
        const bumpMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 }));
        const bGeo = trackGeo(new THREE.BoxGeometry(4.6, 0.32, 0.75));
        for (let i = -1; i <= 1; i++) {
          const b = new THREE.Mesh(bGeo, bumpMat);
          b.position.set(0, 0.16, i * 1.5);
          g.add(b);
        }
      } else if (obsKey === 'crates') {
        const crateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.82 }));
        const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }));
        const cGeo = trackGeo(new THREE.BoxGeometry(1.15, 1.15, 1.15));
        const tGeo = trackGeo(new THREE.BoxGeometry(1.2, 0.14, 1.2));
        for (const [cx, cy] of [
          [-0.7, 0.58],
          [0.7, 0.58],
          [0, 1.75],
        ]) {
          const c = new THREE.Mesh(cGeo, crateMat);
          c.position.set(cx, cy, 0);
          const t = new THREE.Mesh(tGeo, trimMat);
          t.position.set(cx, cy, 0);
          g.add(c, t);
        }
      } else if (obsKey === 'traffic_jam') {
        const sedan = buildVehicleVisuals(getVehicleSpec('sedan'), currentDisposables, {
          colorOverride: 0x64748b,
          wheelScene: null,
          castShadow: false,
          addGroundShadow: false,
        });
        sedan.group.position.set(-1.3, 0.55, 0.2);
        sedan.group.rotation.y = Math.PI / 2;
        const van = buildVehicleVisuals(getVehicleSpec('van'), currentDisposables, {
          colorOverride: 0x38bdf8,
          wheelScene: null,
          castShadow: false,
          addGroundShadow: false,
        });
        van.group.position.set(1.3, 0.75, -0.4);
        van.group.rotation.y = Math.PI / 2;
        g.add(sedan.group, van.group);
      } else {
        const coneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.45 }));
        const baseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }));
        const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.45, 1.2, 16)), coneMat);
        cone.position.y = 0.65;
        const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.1, 1.1)), baseMat);
        base.position.y = 0.05;
        g.add(cone, base);
      }

      const box = new THREE.Box3().setFromObject(g);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      g.position.set(-center.x, -box.min.y + 0.04, -center.z);
      turntable.add(g);
      currentGroup = g;

      const maxDim = Math.max(size.x, size.y, size.z, 2.8);
      const camDist = maxDim * 1.48 + 1.4;
      camera.position.set(camDist * 0.72, maxDim * 0.52 + 0.9, camDist * 0.78);
      camera.lookAt(0, size.y * 0.42, 0);
    };

    previewApiRef.current = { setObstacle: loadPreview };
    loadPreview(selectedKey);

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
      turntable.rotation.y -= dt * 0.75;
      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      currentDisposables.forEach((d) => d.dispose());
      hazardTex.dispose();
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
    previewApiRef.current?.setObstacle(selectedKey);
  }, [selectedKey]);

  const confirmSelection = (item: ObstacleOption) => {
    if (mode === 'free' && item.freeKind && onSelectFree) {
      onSelectFree(item.freeKind);
    } else if (item.id && onSelectFrontal) {
      onSelectFrontal(item.id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Selector de Obstáculos 3D"
    >
      <div className="w-full max-w-5xl h-[82vh] max-h-[680px] bg-[#141822] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10 bg-[#10141d]">
          <div className="flex items-center gap-2.5">
            <Box className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-100">
                {mode === 'frontal' ? 'Selector 3D · Obstáculo Frontal' : 'Selector 3D · Obstáculo Libre'}
              </h2>
              <p className="text-xs text-slate-400">
                Vista 3D giratoria a la izquierda · Elige con qué quieres chocar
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

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* LEFT PANE: 3D Rotating Preview */}
          <div className="md:col-span-5 flex flex-col border-b md:border-b-0 md:border-r border-white/10 bg-[#0c1018]">
            <div ref={canvasWrapRef} className="relative flex-1 min-h-[220px] w-full overflow-hidden">
              <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-[#141822]/90 border border-white/10 text-[11px] font-medium text-amber-300">
                Vista 3D Giratoria
              </div>
            </div>

            <div className="p-4 border-t border-white/10 bg-[#111622] space-y-3">
              <div>
                <p className="text-[11px] text-amber-400 font-semibold uppercase tracking-wide">
                  {activeItem.tag}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-100 mt-0.5">
                  {activeItem.name}
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{activeItem.description}</p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular">
                <div className="bg-[#0b0e15] border border-white/10 rounded-lg p-2">
                  <p className="text-[10px] text-slate-400 font-sans">Masa / Tipo</p>
                  <p className="font-bold text-slate-100">{activeItem.massLabel}</p>
                </div>
                <div className="bg-[#0b0e15] border border-white/10 rounded-lg p-2">
                  <p className="text-[10px] text-slate-400 font-sans">Nivel de Impacto</p>
                  <p className="font-bold text-amber-400">{activeItem.dangerLabel}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => confirmSelection(activeItem)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 rounded-xl hover:bg-amber-300 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Elegir este Obstáculo</span>
              </button>
            </div>
          </div>

          {/* RIGHT PANE: Obstacle Cards */}
          <div className="md:col-span-7 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start bg-[#141822]">
            {visibleItems.map((item) => {
              const isSelected = selectedKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelectedKey(item.key)}
                  onDoubleClick={() => confirmSelection(item)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400/15 border-amber-400 text-amber-100'
                      : 'bg-[#0e121b] border-white/10 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold">{item.name}</p>
                    <span className="text-[10px] font-semibold text-amber-400">{item.tag}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5 line-clamp-2">{item.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
