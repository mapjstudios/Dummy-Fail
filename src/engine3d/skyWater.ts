import * as THREE from 'three';
import { WeatherType } from '../types/simulation3d';

export const WATER_BASE_Y = -1.35;

export function getWaterSurfaceY(wx: number, wz: number, elapsed: number): number {
  const lx = wx + 140;
  const lz = wz - 40;
  const w1 = Math.sin(lx * 0.08 + elapsed * 1.5) * Math.cos(lz * 0.07 + elapsed * 1.2) * 0.28;
  const w2 = Math.sin(lx * 0.21 - elapsed * 2.1 + lz * 0.16) * 0.11;
  return WATER_BASE_Y + w1 + w2;
}

export interface SkyWaterRig {
  sunDirection: THREE.Vector3;
  setWeatherAppearance: (weather: WeatherType) => void;
  update: (dt: number, elapsed: number, camPos: THREE.Vector3) => void;
  dispose: () => void;
}

export function createSkyCloudsAndWater(
  scene: THREE.Scene,
  waterNormal: THREE.DataTexture,
  isSoftwareGl: boolean
): SkyWaterRig {
  const disposables: { dispose: () => void }[] = [];
  const sunDirection = new THREE.Vector3(0.55, 0.42, 0.48).normalize();

  // 1. Balanced Atmospheric Sky Dome + Wispy Cirrus + Controlled Solar Corona (no blown-out glare)
  const skyGeo = new THREE.SphereGeometry(560, 48, 28);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color(0x163d6e) },
      uMidSkyColor: { value: new THREE.Color(0x4072a6) },
      uHorizonColor: { value: new THREE.Color(0xa6c0d8) },
      uSunGlowColor: { value: new THREE.Color(0xffc896) },
      uSunPower: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform float uSunPower;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uZenithColor, pow(h, 0.68));

        if (dir.y > 0.04) {
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.008, uTime * 0.004);
          float c1 = noise2D(uv * 2.2) * 0.65 + noise2D(uv * 5.1) * 0.35;
          float cirrus = smoothstep(0.56, 0.88, c1) * smoothstep(0.04, 0.35, h) * 0.24;
          sky = mix(sky, vec3(0.92, 0.92, 0.94), cirrus);
        }

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = (pow(sunDot, 10.0) * 0.24 + pow(sunDot, 72.0) * 0.42) * uSunPower;
        float disc = smoothstep(0.9984, 0.9994, sunDot) * 1.75 * uSunPower;

        vec3 col = sky + uSunGlowColor * halo + vec3(1.0, 0.96, 0.88) * disc;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // 2. Drifting 3D Layered Clouds (soft PBR cloud puffs)
  const cloudGeo = new THREE.DodecahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0x94a3b8,
    emissiveIntensity: 0.04,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.8,
  });
  disposables.push(cloudGeo, cloudMat);

  const cloudClusters: { group: THREE.Group; speed: number }[] = [];
  const cloudRoot = new THREE.Group();
  for (let c = 0; c < 22; c++) {
    const cluster = new THREE.Group();
    const angle = (c / 22) * Math.PI * 2;
    const dist = 110 + (c % 5) * 42;
    cluster.position.set(
      Math.cos(angle) * dist,
      92 + (c % 4) * 14,
      Math.sin(angle) * dist
    );

    const puffs = 3 + (c % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(cloudGeo, cloudMat);
      puff.position.set((p - 1) * 11, (p % 2) * 2.5, ((p * 3) % 5) - 2);
      puff.scale.set(14 + (p % 3) * 4, 4.2 + (p % 2) * 1.5, 9 + (p % 2) * 3);
      cluster.add(puff);
    }
    cloudRoot.add(cluster);
    cloudClusters.push({ group: cluster, speed: 1.4 + (c % 4) * 0.45 });
  }
  scene.add(cloudRoot);

  // 3. HD ULTRA Waterfront Ocean / Bay Water (112x112 swells + wave-crest depth tint)
  const waterGeo = new THREE.PlaneGeometry(960, 960, 112, 112);
  waterGeo.rotateX(-Math.PI / 2);

  const waterUniforms = {
    uTime: { value: 0 },
  };

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b4360,
    roughness: 0.1,
    metalness: 0.16,
    clearcoat: isSoftwareGl ? 0.5 : 0.95,
    clearcoatRoughness: 0.08,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(1.08, 1.08),
    envMapIntensity: 1.55,
  });

  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = `uniform float uTime;\nvarying float vWaveH;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float w1 = sin(transformed.x * 0.08 + uTime * 1.5) * cos(transformed.z * 0.07 + uTime * 1.2) * 0.28;
      float w2 = sin(transformed.x * 0.21 - uTime * 2.1 + transformed.z * 0.16) * 0.11;
      vWaveH = w1 + w2;
      transformed.y += vWaveH;
      `
    );
    shader.fragmentShader = `varying float vWaveH;\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float crestMix = smoothstep(-0.28, 0.34, vWaveH);
      diffuseColor.rgb = mix(vec3(0.03, 0.16, 0.25), vec3(0.08, 0.36, 0.48), crestMix);
      `
    );
  };

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(-140, -1.35, 40);
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  const setWeatherAppearance = (weather: WeatherType) => {
    if (weather === 'rain') {
      skyMat.uniforms.uZenithColor.value.setHex(0x1f2b3d);
      skyMat.uniforms.uMidSkyColor.value.setHex(0x3b4d63);
      skyMat.uniforms.uHorizonColor.value.setHex(0x64748b);
      skyMat.uniforms.uSunPower.value = 0.22;
      cloudMat.color.setHex(0x64748b);
      cloudMat.opacity = 0.92;
      waterMat.roughness = 0.06;
    } else if (weather === 'storm') {
      skyMat.uniforms.uZenithColor.value.setHex(0x0f172a);
      skyMat.uniforms.uMidSkyColor.value.setHex(0x1e293b);
      skyMat.uniforms.uHorizonColor.value.setHex(0x334155);
      skyMat.uniforms.uSunPower.value = 0.08;
      cloudMat.color.setHex(0x334155);
      cloudMat.opacity = 0.95;
      waterMat.roughness = 0.05;
    } else if (weather === 'snow') {
      skyMat.uniforms.uZenithColor.value.setHex(0x475569);
      skyMat.uniforms.uMidSkyColor.value.setHex(0x7c8ea3);
      skyMat.uniforms.uHorizonColor.value.setHex(0xcbd5e1);
      skyMat.uniforms.uSunPower.value = 0.32;
      cloudMat.color.setHex(0xcbd5e1);
      cloudMat.opacity = 0.88;
      waterMat.roughness = 0.14;
    } else if (weather === 'fog') {
      skyMat.uniforms.uZenithColor.value.setHex(0x64748b);
      skyMat.uniforms.uMidSkyColor.value.setHex(0x94a3b8);
      skyMat.uniforms.uHorizonColor.value.setHex(0xb8c4d0);
      skyMat.uniforms.uSunPower.value = 0.18;
      cloudMat.color.setHex(0x94a3b8);
      cloudMat.opacity = 0.82;
      waterMat.roughness = 0.12;
    } else {
      skyMat.uniforms.uZenithColor.value.setHex(0x163d6e);
      skyMat.uniforms.uMidSkyColor.value.setHex(0x4072a6);
      skyMat.uniforms.uHorizonColor.value.setHex(0xa6c0d8);
      skyMat.uniforms.uSunPower.value = 1.0;
      cloudMat.color.setHex(0xe2e8f0);
      cloudMat.opacity = 0.8;
      waterMat.roughness = 0.1;
    }
  };

  return {
    sunDirection,
    setWeatherAppearance,
    update: (dt: number, elapsed: number, camPos: THREE.Vector3) => {
      skyMesh.position.copy(camPos);
      skyMat.uniforms.uTime.value = elapsed;
      waterUniforms.uTime.value = elapsed;
      waterNormal.offset.set(elapsed * 0.018, elapsed * 0.012);

      for (const cc of cloudClusters) {
        cc.group.position.x += cc.speed * dt;
        if (cc.group.position.x > 290) {
          cc.group.position.x = -290;
        }
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
