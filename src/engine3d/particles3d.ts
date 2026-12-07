import * as THREE from 'three';
import { getWaterSurfaceY } from './skyWater';

interface Particle3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  scale: number;
  grow: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
  kind: 'smoke' | 'spark' | 'fire' | 'glass' | 'dust' | 'spray' | 'bubble' | 'leaf';
}

interface ExplosionFlashFX {
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  waveMesh: THREE.Mesh;
  waveMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  age: number;
  duration: number;
  maxRadius: number;
}

interface WaterRippleFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  age: number;
  duration: number;
  startRadius: number;
  maxRadius: number;
}

function createGlassShardGeometry(): THREE.BufferGeometry {
  // Sharp jagged triangular glass shard prism (double-faced thin wedge)
  const positions = new Float32Array([
    // Top face
    -0.16, 0.014, -0.14,
     0.24, 0.012, -0.02,
    -0.04, 0.015,  0.26,
    // Bottom face
    -0.16, -0.014, -0.14,
    -0.04, -0.015,  0.26,
     0.24, -0.012, -0.02,
    // Side edge 1
    -0.16,  0.014, -0.14,
    -0.16, -0.014, -0.14,
     0.24,  0.012, -0.02,
     0.24,  0.012, -0.02,
    -0.16, -0.014, -0.14,
     0.24, -0.012, -0.02,
    // Side edge 2
     0.24,  0.012, -0.02,
     0.24, -0.012, -0.02,
    -0.04,  0.015,  0.26,
    -0.04,  0.015,  0.26,
     0.24, -0.012, -0.02,
    -0.04, -0.015,  0.26,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export class ParticleSystem3D {
  private scene: THREE.Scene;
  private particles: Particle3D[] = [];
  private flashes: ExplosionFlashFX[] = [];
  private waterRipples: WaterRippleFX[] = [];
  private scorchDecals: THREE.Mesh[] = [];
  private smokeMesh: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;
  private glassMesh: THREE.InstancedMesh;
  private sprayMesh: THREE.InstancedMesh;
  private maxCount = 460;
  private maxGlass = 420;
  private maxSpray = 340;
  private dummy = new THREE.Object3D();
  private smokeGeo: THREE.DodecahedronGeometry;
  private smokeMat: THREE.MeshStandardMaterial;
  private sparkGeo: THREE.BoxGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private glassGeo: THREE.BufferGeometry;
  private glassMat: THREE.MeshPhysicalMaterial;
  private sprayGeo: THREE.DodecahedronGeometry;
  private sprayMat: THREE.MeshStandardMaterial;
  private coreGeo: THREE.SphereGeometry;
  private waveGeo: THREE.RingGeometry;
  private rippleGeo: THREE.RingGeometry;
  private scorchGeo: THREE.CircleGeometry;
  private scorchMat: THREE.MeshBasicMaterial;
  private elapsedTime = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.smokeGeo = new THREE.DodecahedronGeometry(0.48, 1);
    this.smokeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.72,
    });
    this.smokeMesh = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, this.maxCount);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.count = 0;

    this.sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.34);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, this.maxCount);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;

    // Dedicated shiny faceted translucent glass shard InstancedMesh
    this.glassGeo = createGlassShardGeometry();
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.04,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      envMapIntensity: 1.85,
    });
    this.glassMesh = new THREE.InstancedMesh(this.glassGeo, this.glassMat, this.maxGlass);
    this.glassMesh.frustumCulled = false;
    this.glassMesh.count = 0;

    // Dedicated translucent aerated water droplet & mist spray InstancedMesh
    this.sprayGeo = new THREE.DodecahedronGeometry(0.24, 0);
    this.sprayMat = new THREE.MeshStandardMaterial({
      color: 0xf0f9ff,
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.76,
    });
    this.sprayMesh = new THREE.InstancedMesh(this.sprayGeo, this.sprayMat, this.maxSpray);
    this.sprayMesh.frustumCulled = false;
    this.sprayMesh.count = 0;

    this.coreGeo = new THREE.SphereGeometry(1, 14, 10);
    this.waveGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    this.waveGeo.rotateX(-Math.PI / 2);
    this.rippleGeo = new THREE.RingGeometry(0.82, 1.0, 36);
    this.rippleGeo.rotateX(-Math.PI / 2);
    this.scorchGeo = new THREE.CircleGeometry(1, 20);
    this.scorchGeo.rotateX(-Math.PI / 2);
    this.scorchMat = new THREE.MeshBasicMaterial({
      color: 0x0b0f17,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    scene.add(this.smokeMesh, this.sparkMesh, this.glassMesh, this.sprayMesh);
  }

  private pushParticle(p: Omit<Particle3D, 'rx' | 'ry' | 'rz' | 'sx' | 'sy' | 'sz'> & Partial<Pick<Particle3D, 'rx' | 'ry' | 'rz' | 'sx' | 'sy' | 'sz'>>) {
    if (this.particles.length >= this.maxCount * 2.5) return;
    this.particles.push({
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      sx: (Math.random() - 0.5) * 14,
      sy: (Math.random() - 0.5) * 14,
      sz: (Math.random() - 0.5) * 14,
      ...p,
    });
  }

  public spawnExplosion(x: number, y: number, z: number, scale = 1.0) {
    if (this.flashes.length < 5) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfff7ed,
        transparent: true,
        opacity: 0.95,
      });
      const coreMesh = new THREE.Mesh(this.coreGeo, coreMat);
      coreMesh.position.set(x, Math.max(0.5, y + 0.4), z);
      coreMesh.scale.setScalar(0.6 * scale);

      const waveMat = new THREE.MeshBasicMaterial({
        color: 0xd6d3d1,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const waveMesh = new THREE.Mesh(this.waveGeo, waveMat);
      waveMesh.position.set(x, Math.max(0.09, y - 0.15), z);
      waveMesh.scale.setScalar(0.8 * scale);

      const light = new THREE.PointLight(0xffedd5, 22 * scale, 34 * scale, 1.8);
      light.position.set(x, y + 1.4, z);

      this.scene.add(coreMesh, waveMesh, light);
      this.flashes.push({
        coreMesh,
        coreMat,
        waveMesh,
        waveMat,
        light,
        age: 0,
        duration: 0.42,
        maxRadius: 9.5 * scale,
      });
    }

    if (y < 3.5 && x >= -168 && z <= 186) {
      if (this.scorchDecals.length >= 12) {
        const old = this.scorchDecals.shift();
        if (old) this.scene.remove(old);
      }
      const scorch = new THREE.Mesh(this.scorchGeo, this.scorchMat);
      scorch.position.set(x, 0.045, z);
      scorch.scale.setScalar(2.8 * scale);
      this.scene.add(scorch);
      this.scorchDecals.push(scorch);
    }

    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const rSpd = (1.5 + Math.random() * 5.8) * scale;
      const hotTone = i < 7 ? 0xfef08a : i < 18 ? 0xf97316 : 0xdc2626;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.1 * scale,
        y: y + Math.random() * 0.9 * scale,
        z: z + (Math.random() - 0.5) * 1.1 * scale,
        vx: Math.cos(a) * rSpd,
        vy: (2.8 + Math.random() * 6.2) * scale,
        vz: Math.sin(a) * rSpd,
        scale: (1.0 + Math.random() * 0.95) * scale,
        grow: 1.85 * scale,
        life: 0.42 + Math.random() * 0.38,
        maxLife: 0.8,
        color: new THREE.Color(hotTone),
        kind: 'fire',
      });
    }

    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (8 + Math.random() * 19) * scale;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.6,
        y: y + 0.35 + Math.random() * 0.6,
        z: z + (Math.random() - 0.5) * 0.6,
        vx: Math.cos(a) * spd,
        vy: (4 + Math.random() * 12) * scale,
        vz: Math.sin(a) * spd,
        scale: (0.75 + Math.random() * 0.85) * scale,
        grow: -0.45,
        life: 0.65 + Math.random() * 0.65,
        maxLife: 1.3,
        color: new THREE.Color(i % 3 === 0 ? 0xfef08a : i % 2 === 0 ? 0xfbbf24 : 0xea580c),
        kind: 'spark',
      });
    }

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (1.2 + Math.random() * 4.2) * scale;
      const shade = 0.08 + Math.random() * 0.11;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.6 * scale,
        y: y + 0.3 + Math.random() * 1.3 * scale,
        z: z + (Math.random() - 0.5) * 1.6 * scale,
        vx: Math.cos(a) * spd,
        vy: (3.0 + Math.random() * 4.8) * scale,
        vz: Math.sin(a) * spd,
        scale: (1.1 + Math.random() * 0.9) * scale,
        grow: 2.3 * scale,
        life: 2.1 + Math.random() * 1.5,
        maxLife: 3.6,
        color: new THREE.Color(shade, shade, shade),
        kind: 'smoke',
      });
    }

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
      const spd = (7.5 + Math.random() * 4.5) * scale;
      const dustShade = 0.42 + Math.random() * 0.14;
      this.pushParticle({
        x: x + Math.cos(a) * 0.9,
        y: Math.max(0.2, y),
        z: z + Math.sin(a) * 0.9,
        vx: Math.cos(a) * spd,
        vy: 0.4 + Math.random() * 0.9,
        vz: Math.sin(a) * spd,
        scale: (0.9 + Math.random() * 0.5) * scale,
        grow: 1.8 * scale,
        life: 0.85 + Math.random() * 0.45,
        maxLife: 1.3,
        color: new THREE.Color(dustShade, dustShade * 0.96, dustShade * 0.9),
        kind: 'dust',
      });
    }
  }

  public spawnSmoke(x: number, y: number, z: number, count = 4, dark = false) {
    for (let i = 0; i < count; i++) {
      const shade = dark ? 0.14 + Math.random() * 0.14 : 0.62 + Math.random() * 0.22;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.8,
        y: y + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 0.8,
        vx: (Math.random() - 0.5) * 1.8,
        vy: 1.8 + Math.random() * 2.8,
        vz: (Math.random() - 0.5) * 1.8,
        scale: 0.6 + Math.random() * 0.6,
        grow: 1.45,
        life: 1.6 + Math.random() * 1.2,
        maxLife: 2.6,
        color: new THREE.Color(shade, shade, shade),
        kind: 'smoke',
      });
    }
  }

  public spawnFire(x: number, y: number, z: number, count = 4) {
    for (let i = 0; i < count; i++) {
      const c = Math.random() > 0.4 ? 0xf97316 : 0xfacc15;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.6,
        y: y + Math.random() * 0.4,
        z: z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 2.5 + Math.random() * 3.5,
        vz: (Math.random() - 0.5) * 2.2,
        scale: 0.75 + Math.random() * 0.5,
        grow: -0.4,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        color: new THREE.Color(c),
        kind: 'fire',
      });
    }
  }

  public spawnSparks(x: number, y: number, z: number, count = 18) {
    for (let i = 0; i < count; i++) {
      const speed = 5 + Math.random() * 14;
      const a = Math.random() * Math.PI * 2;
      this.pushParticle({
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: 2 + Math.random() * 9,
        vz: Math.sin(a) * speed,
        scale: 0.7 + Math.random() * 0.7,
        grow: -0.6,
        life: 0.45 + Math.random() * 0.4,
        maxLife: 0.85,
        color: new THREE.Color(Math.random() > 0.35 ? 0xfbbf24 : 0xf97316),
        kind: 'spark',
      });
    }
  }

  public spawnGlass(
    x: number,
    y: number,
    z: number,
    count = 18,
    dirX = 0,
    dirY = 0,
    dirZ = 0,
    spread = 7.5,
    shardScale = 1.0
  ) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.25 + Math.random() * 0.85;
      const tint = i % 3 === 0 ? 0xf0f9ff : i % 3 === 1 ? 0xbae6fd : 0x7dd3fc;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.15 * shardScale,
        y: y + (Math.random() - 0.5) * 0.85 * shardScale,
        z: z + (Math.random() - 0.5) * 1.15 * shardScale,
        vx: dirX * (0.45 + Math.random() * 0.45) + Math.cos(a) * spread * rad,
        vy: dirY * 0.3 + 2.2 + Math.random() * (4.5 + spread * 0.35),
        vz: dirZ * (0.45 + Math.random() * 0.45) + Math.sin(a) * spread * rad,
        sx: (Math.random() - 0.5) * 22,
        sy: (Math.random() - 0.5) * 22,
        sz: (Math.random() - 0.5) * 22,
        scale: (0.75 + Math.random() * 1.15) * shardScale,
        grow: -0.05,
        life: 1.4 + Math.random() * 1.0,
        maxLife: 2.4,
        color: new THREE.Color(tint),
        kind: 'glass',
      });
    }
  }

  public spawnWaterSplash(
    x: number,
    y: number,
    z: number,
    count = 24,
    dirX = 0,
    dirZ = 0,
    intensity = 1.0
  ) {
    // 1. Expanding concentric water surface ripple rings
    const ringCount = intensity > 1.2 ? 3 : 2;
    for (let r = 0; r < ringCount; r++) {
      if (this.waterRipples.length >= 18) {
        const old = this.waterRipples.shift();
        if (old) {
          this.scene.remove(old.mesh);
          old.mat.dispose();
        }
      }
      const mat = new THREE.MeshBasicMaterial({
        color: r === 0 ? 0xf0f9ff : 0xbae6fd,
        transparent: true,
        opacity: 0.72 - r * 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.position.set(x, y + 0.04, z);
      const startR = 0.7 + r * 0.55;
      mesh.scale.setScalar(startR);
      this.scene.add(mesh);
      this.waterRipples.push({
        mesh,
        mat,
        x,
        z,
        age: -r * 0.08,
        duration: 1.35 + r * 0.25,
        startRadius: startR,
        maxRadius: (5.2 + intensity * 4.2) + r * 2.2,
      });
    }

    // 2. High-arcing crown water droplets & directional V-spray plumes
    const total = Math.min(54, Math.max(12, count));
    for (let i = 0; i < total; i++) {
      const a = Math.random() * Math.PI * 2;
      const radial = (2.8 + Math.random() * 7.8) * Math.min(1.8, Math.max(0.75, intensity));
      const mist = i % 3 === 0;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.4,
        y: y + 0.15 + Math.random() * 0.35,
        z: z + (Math.random() - 0.5) * 1.4,
        vx: dirX * 0.32 + Math.cos(a) * radial,
        vy: (mist ? 3.5 + Math.random() * 5.0 : 6.0 + Math.random() * 10.5) * Math.min(1.6, Math.max(0.75, intensity)),
        vz: dirZ * 0.32 + Math.sin(a) * radial,
        scale: mist ? 1.15 + Math.random() * 0.9 : 0.62 + Math.random() * 0.65,
        grow: mist ? 1.2 : -0.18,
        life: mist ? 0.75 + Math.random() * 0.45 : 0.95 + Math.random() * 0.55,
        maxLife: 1.5,
        color: new THREE.Color(mist ? 0xe0f2fe : i % 2 === 0 ? 0xf8fafc : 0xbae6fd),
        kind: mist ? 'smoke' : 'spray',
      });
    }
  }

  public spawnWaterFoam(x: number, y: number, z: number, count = 4) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 2.2;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.1,
        y: y + 0.08,
        z: z + (Math.random() - 0.5) * 1.1,
        vx: Math.cos(a) * spd,
        vy: 0.9 + Math.random() * 1.8,
        vz: Math.sin(a) * spd,
        scale: 0.45 + Math.random() * 0.45,
        grow: 0.65,
        life: 0.5 + Math.random() * 0.35,
        maxLife: 0.85,
        color: new THREE.Color(Math.random() > 0.35 ? 0xf0f9ff : 0xbae6fd),
        kind: 'spray',
      });
    }
  }

  public spawnWaterBubbles(x: number, y: number, z: number, count = 3) {
    for (let i = 0; i < count; i++) {
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.2,
        y: y + (Math.random() - 0.5) * 0.4,
        z: z + (Math.random() - 0.5) * 1.2,
        vx: (Math.random() - 0.5) * 0.7,
        vy: 1.6 + Math.random() * 2.2,
        vz: (Math.random() - 0.5) * 0.7,
        scale: 0.28 + Math.random() * 0.25,
        grow: 0.15,
        life: 0.8 + Math.random() * 0.5,
        maxLife: 1.3,
        color: new THREE.Color(0xe0f2fe),
        kind: 'bubble',
      });
    }
  }

  public spawnLeaves(x: number, y: number, z: number, count = 20) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 7.5;
      const isBark = i % 5 === 0;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.5,
        y: y + Math.random() * 1.8,
        z: z + (Math.random() - 0.5) * 1.5,
        vx: Math.cos(a) * spd,
        vy: 2.5 + Math.random() * 6.5,
        vz: Math.sin(a) * spd,
        scale: isBark ? 0.75 + Math.random() * 0.5 : 0.95 + Math.random() * 0.7,
        grow: -0.15,
        life: 1.1 + Math.random() * 0.7,
        maxLife: 1.8,
        color: new THREE.Color(
          isBark ? 0x78553a : Math.random() > 0.4 ? 0x2f8f46 : 0x4ade80
        ),
        kind: 'leaf',
      });
    }
  }

  public clear() {
    this.particles = [];
    this.smokeMesh.count = 0;
    this.sparkMesh.count = 0;
    this.glassMesh.count = 0;
    this.sprayMesh.count = 0;
    for (const fx of this.flashes) {
      this.scene.remove(fx.coreMesh, fx.waveMesh, fx.light);
      fx.coreMat.dispose();
      fx.waveMat.dispose();
    }
    this.flashes = [];
    for (const wr of this.waterRipples) {
      this.scene.remove(wr.mesh);
      wr.mat.dispose();
    }
    this.waterRipples = [];
    for (const s of this.scorchDecals) {
      this.scene.remove(s);
    }
    this.scorchDecals = [];
  }

  public update(dt: number) {
    this.elapsedTime += dt;

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fx = this.flashes[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      fx.coreMesh.scale.setScalar(0.6 + easeOut * 3.8);
      fx.coreMat.opacity = Math.max(0, (1 - t) * 0.95);
      fx.coreMat.color.setHex(t < 0.28 ? 0xfff7ed : t < 0.65 ? 0xfb923c : 0x9a3412);

      fx.waveMesh.scale.setScalar(0.8 + easeOut * fx.maxRadius);
      fx.waveMat.opacity = Math.max(0, (1 - t) * 0.55);

      fx.light.intensity = Math.max(0, (1 - t) * 24);
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.coreMesh, fx.waveMesh, fx.light);
        fx.coreMat.dispose();
        fx.waveMat.dispose();
        this.flashes.splice(i, 1);
      }
    }

    for (let i = this.waterRipples.length - 1; i >= 0; i--) {
      const wr = this.waterRipples[i];
      wr.age += dt;
      if (wr.age < 0) {
        wr.mesh.visible = false;
        continue;
      }
      wr.mesh.visible = true;
      const t = Math.min(1, wr.age / wr.duration);
      const easeOut = 1 - Math.pow(1 - t, 2.2);
      wr.mesh.position.y = getWaterSurfaceY(wr.x, wr.z, this.elapsedTime) + 0.04;
      wr.mesh.scale.setScalar(wr.startRadius + easeOut * (wr.maxRadius - wr.startRadius));
      wr.mat.opacity = Math.max(0, (1 - t) * 0.68);
      if (wr.age >= wr.duration) {
        this.scene.remove(wr.mesh);
        wr.mat.dispose();
        this.waterRipples.splice(i, 1);
      }
    }

    let smokeCount = 0;
    let sparkCount = 0;
    let glassCount = 0;
    let sprayCount = 0;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      if (p.kind === 'smoke' || p.kind === 'fire') {
        p.vx *= 0.96;
        p.vz *= 0.96;
      } else if (p.kind === 'dust') {
        p.vx *= 0.92;
        p.vz *= 0.92;
      } else if (p.kind === 'bubble') {
        const surfY = getWaterSurfaceY(p.x, p.z, this.elapsedTime);
        if (p.y >= surfY) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vx += Math.sin(this.elapsedTime * 7 + i) * 0.4 * dt;
      } else {
        p.vy -= 18 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.sx * dt;
      p.ry += p.sy * dt;
      p.rz += p.sz * dt;

      if (p.kind === 'spray' && (p.x < -168 || p.z > 186)) {
        const wy = getWaterSurfaceY(p.x, p.z, this.elapsedTime);
        if (p.y < wy && p.vy < 0) {
          this.particles.splice(i, 1);
          continue;
        }
      } else if (p.y < 0.08 && (p.kind === 'spark' || p.kind === 'glass' || p.kind === 'leaf')) {
        p.y = 0.08;
        p.vy = -p.vy * (p.kind === 'glass' ? 0.28 : 0.35);
        p.vx *= p.kind === 'glass' ? 0.62 : 0.7;
        p.vz *= p.kind === 'glass' ? 0.62 : 0.7;
        if (p.kind === 'glass') {
          p.sx *= 0.45;
          p.sy *= 0.45;
          p.sz *= 0.45;
        }
      }

      p.scale = Math.max(0.05, p.scale + p.grow * dt);
      const t = Math.max(0, p.life / p.maxLife);

      if (p.kind === 'smoke' || p.kind === 'dust') {
        if (smokeCount < this.maxCount) {
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(p.life * 0.8, p.life * 0.5, 0);
          this.dummy.scale.setScalar(p.scale * (0.5 + 0.5 * Math.sin((1 - t) * Math.PI)));
          this.dummy.updateMatrix();
          this.smokeMesh.setMatrixAt(smokeCount, this.dummy.matrix);
          this.smokeMesh.setColorAt(smokeCount, p.color);
          smokeCount++;
        }
      } else if (p.kind === 'glass') {
        if (glassCount < this.maxGlass) {
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(p.rx, p.ry, p.rz);
          const fadeScale = p.scale * Math.min(1, t * 2.2);
          this.dummy.scale.setScalar(fadeScale);
          this.dummy.updateMatrix();
          this.glassMesh.setMatrixAt(glassCount, this.dummy.matrix);
          this.glassMesh.setColorAt(glassCount, p.color);
          glassCount++;
        }
      } else if (p.kind === 'spray' || p.kind === 'bubble') {
        if (sprayCount < this.maxSpray) {
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(p.rx, p.ry, 0);
          this.dummy.scale.setScalar(p.scale * Math.min(1, t * 1.6));
          this.dummy.updateMatrix();
          this.sprayMesh.setMatrixAt(sprayCount, this.dummy.matrix);
          this.sprayMesh.setColorAt(sprayCount, p.color);
          sprayCount++;
        }
      } else {
        if (sparkCount < this.maxCount) {
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(p.life * 8, p.life * 6, 0);
          this.dummy.scale.setScalar(p.scale * t);
          this.dummy.updateMatrix();
          this.sparkMesh.setMatrixAt(sparkCount, this.dummy.matrix);
          this.sparkMesh.setColorAt(sparkCount, p.color);
          sparkCount++;
        }
      }
    }

    this.smokeMesh.count = smokeCount;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;

    this.sparkMesh.count = sparkCount;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    this.glassMesh.count = glassCount;
    this.glassMesh.instanceMatrix.needsUpdate = true;
    if (this.glassMesh.instanceColor) this.glassMesh.instanceColor.needsUpdate = true;

    this.sprayMesh.count = sprayCount;
    this.sprayMesh.instanceMatrix.needsUpdate = true;
    if (this.sprayMesh.instanceColor) this.sprayMesh.instanceColor.needsUpdate = true;
  }

  public dispose() {
    this.clear();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.glassGeo.dispose();
    this.glassMat.dispose();
    this.sprayGeo.dispose();
    this.sprayMat.dispose();
    this.coreGeo.dispose();
    this.waveGeo.dispose();
    this.rippleGeo.dispose();
    this.scorchGeo.dispose();
    this.scorchMat.dispose();
  }
}
