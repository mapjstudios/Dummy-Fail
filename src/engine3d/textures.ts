import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphalt: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkNormal: THREE.DataTexture;
  buildingFacadeA: THREE.CanvasTexture;
  buildingFacadeARoughness: THREE.CanvasTexture;
  buildingFacadeB: THREE.CanvasTexture;
  buildingFacadeBNormal: THREE.DataTexture;
  concreteWall: THREE.CanvasTexture;
  concreteWallNormal: THREE.DataTexture;
  waterNormal: THREE.DataTexture;
  hazardStripe: THREE.CanvasTexture;
  runway: THREE.CanvasTexture;
  crosswalk: THREE.CanvasTexture;
  terrainHill: THREE.CanvasTexture;
  terrainHillNormal: THREE.DataTexture;
}

let cachedDummyTargetTex: THREE.CanvasTexture | null = null;

export function getCrashDummyTargetTexture(): THREE.CanvasTexture {
  if (cachedDummyTargetTex) return cachedDummyTargetTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const cx = 128;
  const cy = 128;
  const r = 116;

  // Bright crash-test yellow base disc
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Two opposite black 90-degree quadrants (classic crash-test dummy calibration / radiation-style mark)
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r - 8, 0, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r - 8, Math.PI, Math.PI * 1.5);
  ctx.closePath();
  ctx.fill();

  // Outer black border ring
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
  ctx.stroke();

  // Center calibration dot ring
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedDummyTargetTex = tex;
  return tex;
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function configureDataCanvasTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createHeightNormalMap(
  size: number,
  heightFn: (x: number, y: number) => number,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightFn(x, y);
    }
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size;
      const xr = (x + 1) % size;
      const yu = (y - 1 + size) % size;
      const yd = (y + 1) % size;

      const dX = (heights[y * size + xr] - heights[y * size + xl]) * strength;
      const dY = (heights[yd * size + x] - heights[yu * size + x]) * strength;

      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createCityTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. HD Ultra Wet-Sheen Asphalt (1024px Albedo + 512px Roughness puddle map + 256px Normal grain)
  const aspCanvas = document.createElement('canvas');
  aspCanvas.width = 1024;
  aspCanvas.height = 1024;
  const actx = aspCanvas.getContext('2d')!;
  actx.fillStyle = '#1c2028';
  actx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 42000; i++) {
    const v = 22 + Math.floor(Math.random() * 38);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 7})`;
    actx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  // Subtle micro-cracks and tire wear streaks
  actx.strokeStyle = 'rgba(10, 12, 18, 0.45)';
  actx.lineWidth = 1.5;
  for (let i = 0; i < 18; i++) {
    let cx = Math.random() * 1024;
    let cy = Math.random() * 1024;
    actx.beginPath();
    actx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (Math.random() - 0.5) * 90;
      cy += (Math.random() - 0.5) * 90;
      actx.lineTo(cx, cy);
    }
    actx.stroke();
  }
  // Subtle darker damp patches
  for (let i = 0; i < 16; i++) {
    const px = Math.random() * 1024;
    const py = Math.random() * 1024;
    const pr = 65 + Math.random() * 130;
    const g = actx.createRadialGradient(px, py, 10, px, py, pr);
    g.addColorStop(0, 'rgba(10, 14, 22, 0.48)');
    g.addColorStop(1, 'rgba(10, 14, 22, 0)');
    actx.fillStyle = g;
    actx.beginPath();
    actx.arc(px, py, pr, 0, Math.PI * 2);
    actx.fill();
  }
  const asphalt = configureColorTexture(aspCanvas, 34, 34, maxAnisotropy);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#cfcfcf';
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const pr = 38 + Math.random() * 82;
    const g = rctx.createRadialGradient(px, py, 6, px, py, pr);
    g.addColorStop(0, 'rgba(20, 20, 20, 0.94)'); // crisp glossy wet sheen
    g.addColorStop(1, 'rgba(207, 207, 207, 0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(px, py, pr, 0, Math.PI * 2);
    rctx.fill();
  }
  const asphaltRoughness = configureDataCanvasTexture(roughCanvas, 34, 34, maxAnisotropy);

  const asphaltNormal = createHeightNormalMap(
    256,
    (x, y) => Math.sin(x * 1.3) * Math.cos(y * 1.5) * 0.4 + Math.random() * 0.65,
    2.1,
    48,
    48,
    maxAnisotropy
  );

  // 2. HD Sidewalk Concrete Slabs + Joint Normal Map
  const swCanvas = document.createElement('canvas');
  swCanvas.width = 1024;
  swCanvas.height = 1024;
  const sctx = swCanvas.getContext('2d')!;
  sctx.fillStyle = '#6c7482';
  sctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 16000; i++) {
    const v = 88 + Math.floor(Math.random() * 38);
    sctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    sctx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  sctx.strokeStyle = '#3b424d';
  sctx.lineWidth = 6;
  for (let i = 0; i <= 1024; i += 256) {
    sctx.beginPath();
    sctx.moveTo(i, 0);
    sctx.lineTo(i, 1024);
    sctx.moveTo(0, i);
    sctx.lineTo(1024, i);
    sctx.stroke();
  }
  const sidewalk = configureColorTexture(swCanvas, 18, 18, maxAnisotropy);
  const sidewalkNormal = createHeightNormalMap(
    256,
    (x, y) => (x % 64 < 3 || y % 64 < 3 ? 0.0 : 0.92 + Math.random() * 0.08),
    2.6,
    18,
    18,
    maxAnisotropy
  );

  // 3A. HD ULTRA Glass Curtain-Wall Skyscraper Facade + Roughness Map (1024px)
  const fACanvas = document.createElement('canvas');
  fACanvas.width = 1024;
  fACanvas.height = 1024;
  const fA = fACanvas.getContext('2d')!;
  fA.fillStyle = '#182230'; // Dark architectural aluminum mullions
  fA.fillRect(0, 0, 1024, 1024);

  const fARCanvas = document.createElement('canvas');
  fARCanvas.width = 512;
  fARCanvas.height = 512;
  const fAR = fARCanvas.getContext('2d')!;
  fAR.fillStyle = '#b4b4b4';
  fAR.fillRect(0, 0, 512, 512);

  const colsA = 8;
  const rowsA = 12;
  const padA = 14;
  const wA = (1024 - padA * (colsA + 1)) / colsA;
  const hA = (1024 - padA * (rowsA + 1)) / rowsA;

  for (let r = 0; r < rowsA; r++) {
    for (let c = 0; c < colsA; c++) {
      const x = padA + c * (wA + padA);
      const y = padA + r * (hA + padA);
      const lit = Math.random() > 0.64;
      const g = fA.createLinearGradient(x, y, x, y + hA);
      if (lit) {
        g.addColorStop(0, '#fef3c7');
        g.addColorStop(0.5, '#fbbf24');
        g.addColorStop(1, '#b45309');
      } else {
        g.addColorStop(0, '#5b7290');
        g.addColorStop(0.45, '#1e2c3f');
        g.addColorStop(1, '#0b1320');
      }
      fA.fillStyle = g;
      fA.fillRect(x, y, wA, hA);
      // Subtle window blind/transom detail
      fA.fillStyle = 'rgba(255,255,255,0.08)';
      fA.fillRect(x, y, wA, hA * 0.22);

      // Glossy glass reflection in roughness map
      fAR.fillStyle = '#141414';
      fAR.fillRect(x * 0.5, y * 0.5, wA * 0.5, hA * 0.5);
    }
  }
  const buildingFacadeA = configureColorTexture(fACanvas, 1, 2, maxAnisotropy);
  const buildingFacadeARoughness = configureDataCanvasTexture(fARCanvas, 1, 2, maxAnisotropy);

  // 3B. HD ULTRA Brick & Limestone Building Facade + Normal Map (1024px)
  const fBCanvas = document.createElement('canvas');
  fBCanvas.width = 1024;
  fBCanvas.height = 1024;
  const fB = fBCanvas.getContext('2d')!;
  fB.fillStyle = '#6f4c3f';
  fB.fillRect(0, 0, 1024, 1024);
  fB.fillStyle = 'rgba(28, 18, 14, 0.24)';
  for (let y = 0; y < 1024; y += 24) {
    fB.fillRect(0, y, 1024, 3);
  }
  for (let i = 0; i < 5000; i++) {
    fB.fillStyle = Math.random() > 0.5 ? 'rgba(255,210,180,0.06)' : 'rgba(20,10,8,0.08)';
    fB.fillRect(Math.random() * 1024, Math.random() * 1024, 14, 8);
  }
  const colsB = 6;
  const rowsB = 10;
  const padXB = 38;
  const padYB = 26;
  const wB = (1024 - padXB * (colsB + 1)) / colsB;
  const hB = (1024 - padYB * (rowsB + 1)) / rowsB;
  for (let r = 0; r < rowsB; r++) {
    for (let c = 0; c < colsB; c++) {
      const x = padXB + c * (wB + padXB);
      const y = padYB + r * (hB + padYB);
      fB.fillStyle = '#a8b0bc';
      fB.fillRect(x - 6, y + hB - 4, wB + 12, 9);
      const winG = fB.createLinearGradient(x, y, x, y + hB);
      if (Math.random() > 0.6) {
        winG.addColorStop(0, '#fef08a');
        winG.addColorStop(1, '#ca8a04');
      } else {
        winG.addColorStop(0, '#334155');
        winG.addColorStop(1, '#0f172a');
      }
      fB.fillStyle = winG;
      fB.fillRect(x, y, wB, hB - 4);
      fB.fillStyle = '#2d3748';
      fB.fillRect(x + wB / 2 - 3, y, 6, hB - 4);
      fB.fillRect(x, y + hB * 0.48, wB, 4);
    }
  }
  const buildingFacadeB = configureColorTexture(fBCanvas, 1, 2, maxAnisotropy);
  const buildingFacadeBNormal = createHeightNormalMap(
    256,
    (x, y) => {
      const gx = x % 42;
      const gy = y % 25;
      return gx > 8 && gx < 34 && gy > 4 && gy < 21 ? 0.12 : 0.92;
    },
    2.8,
    1,
    2,
    maxAnisotropy
  );

  // 4. Concrete Seawall / Crash Wall + Normal Map
  const cwWallCanvas = document.createElement('canvas');
  cwWallCanvas.width = 512;
  cwWallCanvas.height = 512;
  const cwW = cwWallCanvas.getContext('2d')!;
  cwW.fillStyle = '#64748b';
  cwW.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const v = 78 + Math.floor(Math.random() * 48);
    cwW.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
    cwW.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  cwW.strokeStyle = '#475569';
  cwW.lineWidth = 5;
  cwW.strokeRect(4, 4, 504, 248);
  cwW.strokeRect(4, 256, 504, 252);
  const concreteWall = configureColorTexture(cwWallCanvas, 2, 2, maxAnisotropy);
  const concreteWallNormal = createHeightNormalMap(
    256,
    (x, y) => Math.sin(x * 0.35) * Math.cos(y * 0.35) * 0.3 + Math.random() * 0.45,
    2.4,
    2,
    2,
    maxAnisotropy
  );

  // 5. High-Res Multi-Octave Water Ripple Normal Map
  const waterNormal = createHeightNormalMap(
    256,
    (x, y) => {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      return (
        Math.sin(u * 2 + Math.cos(v * 2)) * 0.36 +
        Math.cos(v * 3 - Math.sin(u * 3)) * 0.3 +
        Math.sin(u * 6 + v * 5) * 0.2 +
        Math.cos(u * 9 - v * 7) * 0.14
      );
    },
    2.2,
    22,
    22,
    maxAnisotropy
  );

  // 6. Hazard Stripe
  const hazCanvas = document.createElement('canvas');
  hazCanvas.width = 512;
  hazCanvas.height = 512;
  const hctx = hazCanvas.getContext('2d')!;
  hctx.fillStyle = '#eab308';
  hctx.fillRect(0, 0, 512, 512);
  hctx.fillStyle = '#111827';
  for (let i = -512; i < 1024; i += 128) {
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i + 64, 0);
    hctx.lineTo(i - 192, 512);
    hctx.lineTo(i - 256, 512);
    hctx.closePath();
    hctx.fill();
  }
  const hazardStripe = configureColorTexture(hazCanvas, 2, 1, maxAnisotropy);

  // 7. Airport Runway
  const runCanvas = document.createElement('canvas');
  runCanvas.width = 1024;
  runCanvas.height = 1024;
  const rnctx = runCanvas.getContext('2d')!;
  rnctx.fillStyle = '#1d2129';
  rnctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 14000; i++) {
    const v = 26 + Math.floor(Math.random() * 24);
    rnctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    rnctx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  rnctx.fillStyle = '#e2e8f0';
  rnctx.fillRect(32, 0, 24, 1024);
  rnctx.fillRect(968, 0, 24, 1024);
  for (let y = 40; y < 1024; y += 168) {
    rnctx.fillRect(492, y, 40, 88);
  }
  const runway = configureColorTexture(runCanvas, 1, 10, maxAnisotropy);

  // 8. Zebra Crosswalk
  const cwCanvas = document.createElement('canvas');
  cwCanvas.width = 1024;
  cwCanvas.height = 512;
  const cctx = cwCanvas.getContext('2d')!;
  cctx.fillStyle = '#1d2129';
  cctx.fillRect(0, 0, 1024, 512);
  cctx.fillStyle = '#f8fafc';
  for (let x = 48; x < 976; x += 144) {
    cctx.fillRect(x, 36, 80, 440);
  }
  const crosswalk = configureColorTexture(cwCanvas, 1, 1, maxAnisotropy);

  // 9. Coastal Grass & Mountain Rock Terrain Texture + Normal Map (1024px)
  const terCanvas = document.createElement('canvas');
  terCanvas.width = 1024;
  terCanvas.height = 1024;
  const tctx = terCanvas.getContext('2d')!;
  tctx.fillStyle = '#587844';
  tctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 52000; i++) {
    const shade = Math.random();
    tctx.fillStyle =
      shade > 0.65
        ? 'rgba(132, 156, 104, 0.35)'
        : shade > 0.3
        ? 'rgba(68, 100, 48, 0.38)'
        : 'rgba(94, 86, 74, 0.34)';
    tctx.fillRect(Math.random() * 1024, Math.random() * 1024, 4, 4);
  }
  const terrainHill = configureColorTexture(terCanvas, 16, 16, maxAnisotropy);
  const terrainHillNormal = createHeightNormalMap(
    256,
    (x, y) => Math.sin(x * 0.35) * Math.cos(y * 0.28) * 0.5 + Math.random() * 0.5,
    2.6,
    16,
    16,
    maxAnisotropy
  );

  return {
    asphalt,
    asphaltRoughness,
    asphaltNormal,
    sidewalk,
    sidewalkNormal,
    buildingFacadeA,
    buildingFacadeARoughness,
    buildingFacadeB,
    buildingFacadeBNormal,
    concreteWall,
    concreteWallNormal,
    waterNormal,
    hazardStripe,
    runway,
    crosswalk,
    terrainHill,
    terrainHillNormal,
  };
}

export function disposeCityTextures(set: ProceduralTextureSet) {
  Object.values(set).forEach((tex) => tex.dispose());
}
