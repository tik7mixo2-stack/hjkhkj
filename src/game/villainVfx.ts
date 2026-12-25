import * as THREE from 'three';
import type { CharacterAnimState, DemonMouthMode } from './types';

export interface DemonVfxRig {
  groups: THREE.Object3D[];
  update: (
    dt: number,
    time: number,
    state: CharacterAnimState,
    mouthMode: DemonMouthMode,
    spasm: number,
  ) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

export interface DemonVfxTargets {
  root: THREE.Group;
  spine: THREE.Group;
  headPivot: THREE.Group;
  eyeLSocket: THREE.Group;
  eyeRSocket: THREE.Group;
  eyeLMat: THREE.MeshStandardMaterial;
  eyeRMat: THREE.MeshStandardMaterial;
  handL: THREE.Group;
  handR: THREE.Group;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Organic billowing wispy smoke sprite (zero hard circle edges) */
function buildSmokeSpriteTex(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, size, size);

  const rnd = seededRand(9941);
  // Layer overlapping soft irregular puffs for realistic torn smoke/miasma
  for (let i = 0; i < 18; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = rnd() * size * 0.22;
    const cx = size * 0.5 + Math.cos(angle) * dist;
    const cy = size * 0.5 + Math.sin(angle) * dist;
    const r = size * (0.2 + rnd() * 0.24);
    const grad = g.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    const alpha = 0.08 + rnd() * 0.14;
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(210, 200, 195, ${(alpha * 0.55).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }

  // Smooth circular edge falloff so puffs never clip at quad border
  g.globalCompositeOperation = 'destination-in';
  const mask = g.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.49,
  );
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.65, 'rgba(255,255,255,0.72)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sharp glowing ember core with soft fiery halo */
function buildEmberTex(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255, 248, 210, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 165, 64, 0.92)');
  grad.addColorStop(0.45, 'rgba(215, 28, 12, 0.42)');
  grad.addColorStop(0.8, 'rgba(110, 8, 4, 0.10)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Elongated viscous arterial blood droplet */
function buildBloodDropTex(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, size, size);

  // Teardrop silhouette
  g.beginPath();
  g.moveTo(32, 5);
  g.bezierCurveTo(40, 22, 48, 36, 46, 46);
  g.bezierCurveTo(44, 57, 38, 60, 32, 60);
  g.bezierCurveTo(26, 60, 20, 57, 18, 46);
  g.bezierCurveTo(16, 36, 24, 22, 32, 5);
  g.closePath();

  const body = g.createLinearGradient(24, 8, 38, 60);
  body.addColorStop(0, '#a80c0c');
  body.addColorStop(0.45, '#6e0505');
  body.addColorStop(1, '#2a0202');
  g.fillStyle = body;
  g.fill();

  // Wet specular glint along the front curve
  g.beginPath();
  g.ellipse(26, 43, 3.6, 8.5, -0.2, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255, 195, 185, 0.72)';
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Predatory horizontal crimson ocular glare flare + tight iris bloom */
function buildEyeFlareTex(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, size, size);

  // Soft circular crimson halo
  const halo = g.createRadialGradient(64, 64, 1, 64, 64, 56);
  halo.addColorStop(0, 'rgba(255, 145, 78, 0.95)');
  halo.addColorStop(0.16, 'rgba(255, 42, 20, 0.78)');
  halo.addColorStop(0.42, 'rgba(180, 12, 8, 0.24)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);

  // Razor horizontal predator slit streak
  g.save();
  g.translate(64, 64);
  g.scale(1.0, 0.12);
  const streak = g.createRadialGradient(0, 0, 1, 0, 0, 62);
  streak.addColorStop(0, 'rgba(255, 225, 165, 0.95)');
  streak.addColorStop(0.28, 'rgba(255, 58, 18, 0.78)');
  streak.addColorStop(0.65, 'rgba(155, 10, 6, 0.25)');
  streak.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = streak;
  g.beginPath();
  g.arc(0, 0, 62, 0, Math.PI * 2);
  g.fill();
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft radial glow used inside the exposed ribcage core */
function buildCoreGlowTex(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 100, 48, 0.85)');
  grad.addColorStop(0.28, 'rgba(185, 14, 8, 0.62)');
  grad.addColorStop(0.65, 'rgba(72, 4, 3, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeParticleShaderMaterial(
  tex: THREE.Texture,
  blending: THREE.Blending,
  maxPx = 128.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uMaxPx: { value: maxPx },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aRot;
      attribute vec3 aColor;
      uniform float uMaxPx;
      varying float vAlpha;
      varying float vRot;
      varying vec3 vColor;

      void main() {
        vAlpha = aAlpha;
        vRot = aRot;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float depth = max(0.35, -mvPosition.z);
        gl_PointSize = clamp((aSize * 310.0) / depth, 1.5, uMaxPx);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying float vRot;
      varying vec3 vColor;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float s = sin(vRot);
        float c = cos(vRot);
        vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
        vec4 tex = texture2D(uMap, ruv);
        float alpha = tex.a * vAlpha;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(tex.rgb * vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending,
  });
}

/** Custom GLSL cracked blood-ember abyssal ground aura beneath the demon's feet */
function buildGroundAuraMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRage: { value: 0.3 },
      uBeat: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRage;
      uniform float uBeat;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.99) discard;

        float angle = atan(p.y, p.x);
        float swirl = angle + r * 3.4 - uTime * (0.28 + uRage * 0.42);
        vec2 warped = vec2(cos(swirl), sin(swirl)) * r * 3.2;

        float n = fbm(warped + vec2(uTime * 0.14, -uTime * 0.1));
        float n2 = fbm(warped * 1.9 - vec2(uTime * 0.22, uTime * 0.15));

        // Sharp organic magma/blood fissures radiating from center
        float crackRaw = abs(n - 0.5) * 2.0;
        float crack = smoothstep(0.18 + uRage * 0.08, 0.015, crackRaw);
        float fineCrack = smoothstep(0.11, 0.01, abs(n2 - 0.52) * 2.0) * 0.65;

        // Abyssal ink pool edge fade
        float poolFade = smoothstep(0.98, 0.22, r);
        float centerDark = smoothstep(0.62, 0.08, r);
        float pulse = 0.65 + uBeat * 0.55 + uRage * 0.45;

        // Subtle creeping dark ring of corrupted ash
        float ring = smoothstep(0.16, 0.0, abs(r - (0.58 + sin(uTime * 1.4 + n * 4.0) * 0.045)));
        float ringGlow = ring * (0.25 + n2 * 0.35) * pulse;

        vec3 ink = vec3(0.02, 0.005, 0.004);
        vec3 deepBlood = vec3(0.42, 0.025, 0.018);
        vec3 hotEmber = vec3(0.95, 0.24, 0.05);

        float fissureMask = clamp((crack + fineCrack) * smoothstep(0.92, 0.18, r) * pulse, 0.0, 1.0);
        vec3 col = mix(ink, deepBlood, clamp(fissureMask * 1.1 + ringGlow, 0.0, 1.0));
        col = mix(col, hotEmber, clamp(pow(fissureMask, 2.6) * (0.45 + uBeat * 0.55 + uRage * 0.35), 0.0, 1.0));

        float alpha = clamp(poolFade * (centerDark * 0.58 + fissureMask * 0.72 + ringGlow * 0.45), 0.0, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

/** Subtle dark dread silhouette halo behind torso so the demon feels surrounded by corrupted shadow */
function buildBackDreadHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRage: { value: 0.3 },
      uBeat: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.xy += position.xy;
        mv.z -= 0.46;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRage;
      uniform float uBeat;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float wisp = noise(vec2(a * 3.0, r * 3.5 - uTime * (0.45 + uRage * 0.6)));
        float wisp2 = noise(vec2(a * 5.0 - uTime * 0.35, r * 4.2 - uTime * 0.75));
        float env = smoothstep(0.98, 0.24, r) * (0.45 + wisp * 0.35 + wisp2 * 0.28);
        vec3 col = mix(vec3(0.05, 0.008, 0.006), vec3(0.55, 0.035, 0.018), smoothstep(0.68, 0.14, r) * (0.35 + uRage * 0.45 + uBeat * 0.45));
        gl_FragColor = vec4(col, env * (0.32 + uRage * 0.22));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

export function createDemonVfx(targets: DemonVfxTargets): DemonVfxRig {
  const { root, spine, headPivot, eyeLSocket, eyeRSocket, eyeLMat, eyeRMat, handL, handR } =
    targets;

  const rnd = seededRand(13666);
  const allGroups: THREE.Object3D[] = [];
  const allTextures: THREE.Texture[] = [];
  const allGeos: THREE.BufferGeometry[] = [];
  const allMats: THREE.Material[] = [];

  const smokeTex = buildSmokeSpriteTex();
  const emberTex = buildEmberTex();
  const bloodDropTex = buildBloodDropTex();
  const eyeFlareTex = buildEyeFlareTex();
  const coreGlowTex = buildCoreGlowTex();
  allTextures.push(smokeTex, emberTex, bloodDropTex, eyeFlareTex, coreGlowTex);

  // ---------------------------------------------------------------------------
  // 1. PREDATORY CRIMSON EYE FLARES & SUBTLE ORBITAL EMBER LIGHTS
  // ---------------------------------------------------------------------------
  const eyeFlareMatL = new THREE.SpriteMaterial({
    map: eyeFlareTex,
    color: new THREE.Color(0xff3418),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const eyeFlareMatR = eyeFlareMatL.clone();
  allMats.push(eyeFlareMatL, eyeFlareMatR);

  const eyeFlareL = new THREE.Sprite(eyeFlareMatL);
  eyeFlareL.name = 'vfx_eye_flare_L';
  eyeFlareL.position.set(0, 0.001, 0.026);
  eyeFlareL.scale.set(0.11, 0.055, 1);
  eyeLSocket.add(eyeFlareL);
  allGroups.push(eyeFlareL);

  const eyeFlareR = new THREE.Sprite(eyeFlareMatR);
  eyeFlareR.name = 'vfx_eye_flare_R';
  eyeFlareR.position.set(0, 0.001, 0.026);
  eyeFlareR.scale.set(0.11, 0.055, 1);
  eyeRSocket.add(eyeFlareR);
  allGroups.push(eyeFlareR);

  // Small-range crimson rim light tucked tightly between brow sockets (never washes face)
  const eyeRimLight = new THREE.PointLight(0xff2814, 0.45, 0.85, 2.0);
  eyeRimLight.position.set(0, 0.036, 0.255);
  headPivot.add(eyeRimLight);
  allGroups.push(eyeRimLight);

  // ---------------------------------------------------------------------------
  // 2. PULSING BLOODY RIBCAGE FURNACE CORE LIGHT + INTERNAL EMBER SPRITE
  // ---------------------------------------------------------------------------
  const ribLight = new THREE.PointLight(0xcf120c, 0.95, 1.35, 1.9);
  ribLight.position.set(0.015, 0.47, 0.26);
  spine.add(ribLight);
  allGroups.push(ribLight);

  const coreGlowMat = new THREE.SpriteMaterial({
    map: coreGlowTex,
    color: new THREE.Color(0xe62010),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  allMats.push(coreGlowMat);
  const coreGlowSprite = new THREE.Sprite(coreGlowMat);
  coreGlowSprite.name = 'vfx_rib_core';
  coreGlowSprite.position.set(0.012, 0.46, 0.165);
  coreGlowSprite.scale.set(0.46, 0.56, 1);
  spine.add(coreGlowSprite);
  allGroups.push(coreGlowSprite);

  // Back dread shadow halo behind torso (billboards smoothly in vertex shader)
  const haloGeo = new THREE.PlaneGeometry(2.35, 2.55);
  const haloMat = buildBackDreadHaloMaterial();
  allGeos.push(haloGeo);
  allMats.push(haloMat);
  const dreadHalo = new THREE.Mesh(haloGeo, haloMat);
  dreadHalo.name = 'vfx_dread_halo';
  dreadHalo.position.set(0, 0.62, 0.0);
  dreadHalo.renderOrder = -1;
  spine.add(dreadHalo);
  allGroups.push(dreadHalo);

  // ---------------------------------------------------------------------------
  // 3. CUSTOM GLSL GROUND TERROR AURA (Swirling abyssal ink + pulsing blood fissures)
  // ---------------------------------------------------------------------------
  const auraGeo = new THREE.PlaneGeometry(2.22, 2.22);
  auraGeo.rotateX(-Math.PI / 2);
  const auraMat = buildGroundAuraMaterial();
  allGeos.push(auraGeo);
  allMats.push(auraMat);
  const groundAura = new THREE.Mesh(auraGeo, auraMat);
  groundAura.name = 'vfx_ground_aura';
  groundAura.position.set(0, 0.014, 0.04);
  root.add(groundAura);
  allGroups.push(groundAura);

  // ---------------------------------------------------------------------------
  // 4. ABYSSAL BLACK SHADOW MIASMA SMOKE (NormalBlending, rising around body)
  // ---------------------------------------------------------------------------
  const SMOKE_COUNT = 52;
  const smokePos = new Float32Array(SMOKE_COUNT * 3);
  const smokeSize = new Float32Array(SMOKE_COUNT);
  const smokeAlpha = new Float32Array(SMOKE_COUNT);
  const smokeRot = new Float32Array(SMOKE_COUNT);
  const smokeCol = new Float32Array(SMOKE_COUNT * 3);
  const smokeLife = new Float32Array(SMOKE_COUNT);
  const smokeMaxLife = new Float32Array(SMOKE_COUNT);
  const smokeVel = new Float32Array(SMOKE_COUNT * 3);
  const smokeRotVel = new Float32Array(SMOKE_COUNT);

  const resetSmoke = (i: number, prewarm = false) => {
    const lowMiasma = i < 16;
    if (lowMiasma) {
      // Crawling ground mist hugging ankles & claws
      const ang = rnd() * Math.PI * 2;
      const rad = 0.25 + rnd() * 0.62;
      smokePos[i * 3] = Math.cos(ang) * rad;
      smokePos[i * 3 + 1] = 0.08 + rnd() * 0.26;
      smokePos[i * 3 + 2] = Math.sin(ang) * rad;
      smokeVel[i * 3] = (rnd() - 0.5) * 0.14;
      smokeVel[i * 3 + 1] = 0.08 + rnd() * 0.16;
      smokeVel[i * 3 + 2] = (rnd() - 0.5) * 0.14;
      smokeMaxLife[i] = 2.6 + rnd() * 1.8;
    } else {
      // Billowing dark soot rising off shoulders, back, ribcage & head silhouette
      const ang = rnd() * Math.PI * 2;
      const rad = 0.18 + rnd() * 0.36;
      smokePos[i * 3] = Math.cos(ang) * rad;
      smokePos[i * 3 + 1] = 0.95 + rnd() * 1.15;
      smokePos[i * 3 + 2] = Math.sin(ang) * rad * 0.72 - 0.08;
      smokeVel[i * 3] = Math.cos(ang) * (0.06 + rnd() * 0.11);
      smokeVel[i * 3 + 1] = 0.24 + rnd() * 0.34;
      smokeVel[i * 3 + 2] = Math.sin(ang) * 0.08 - 0.04;
      smokeMaxLife[i] = 1.9 + rnd() * 1.5;
    }
    smokeLife[i] = prewarm ? rnd() * smokeMaxLife[i] : 0;
    smokeRot[i] = rnd() * Math.PI * 2;
    smokeRotVel[i] = (rnd() - 0.5) * 0.85;
    smokeSize[i] = lowMiasma ? 1.5 + rnd() * 1.2 : 1.0 + rnd() * 0.95;

    // Pure soot-black to dark smoldering blood-char (ZERO purple)
    const bloodTint = rnd() < 0.28 ? 0.18 + rnd() * 0.12 : 0.035;
    smokeCol[i * 3] = bloodTint;
    smokeCol[i * 3 + 1] = 0.018 + rnd() * 0.016;
    smokeCol[i * 3 + 2] = 0.016;
  };
  for (let i = 0; i < SMOKE_COUNT; i++) resetSmoke(i, true);

  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(smokeSize, 1));
  smokeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(smokeAlpha, 1));
  smokeGeo.setAttribute('aRot', new THREE.BufferAttribute(smokeRot, 1));
  smokeGeo.setAttribute('aColor', new THREE.BufferAttribute(smokeCol, 3));
  const smokeMat = makeParticleShaderMaterial(smokeTex, THREE.NormalBlending, 160.0);
  allGeos.push(smokeGeo);
  allMats.push(smokeMat);

  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.name = 'vfx_shadow_smoke';
  smokePoints.frustumCulled = false;
  root.add(smokePoints);
  allGroups.push(smokePoints);

  // ---------------------------------------------------------------------------
  // 5. RISING BLOOD-RED & MOLTEN EMBER ASH SPARKS (AdditiveBlending spiral)
  // ---------------------------------------------------------------------------
  const EMBER_COUNT = 76;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  const emberSize = new Float32Array(EMBER_COUNT);
  const emberAlpha = new Float32Array(EMBER_COUNT);
  const emberRot = new Float32Array(EMBER_COUNT);
  const emberCol = new Float32Array(EMBER_COUNT * 3);
  const emberLife = new Float32Array(EMBER_COUNT);
  const emberMaxLife = new Float32Array(EMBER_COUNT);
  const emberAngle = new Float32Array(EMBER_COUNT);
  const emberRadius = new Float32Array(EMBER_COUNT);
  const emberRise = new Float32Array(EMBER_COUNT);

  const resetEmber = (i: number, prewarm = false) => {
    emberAngle[i] = rnd() * Math.PI * 2;
    emberRadius[i] = 0.16 + rnd() * 0.72;
    emberRise[i] = 0.38 + rnd() * 0.76;
    emberMaxLife[i] = 1.6 + rnd() * 2.2;
    emberLife[i] = prewarm ? rnd() * emberMaxLife[i] : 0;
    const h = (emberLife[i] / emberMaxLife[i]) * 2.45;
    emberPos[i * 3] = Math.cos(emberAngle[i]) * emberRadius[i];
    emberPos[i * 3 + 1] = 0.08 + h;
    emberPos[i * 3 + 2] = Math.sin(emberAngle[i]) * emberRadius[i];
    emberSize[i] = 0.07 + rnd() * 0.13;
    emberRot[i] = rnd() * Math.PI * 2;
    // Hot orange-amber sparks mixed with deep arterial crimson embers
    const isHot = rnd() < 0.42;
    emberCol[i * 3] = 1.0;
    emberCol[i * 3 + 1] = isHot ? 0.56 + rnd() * 0.25 : 0.1 + rnd() * 0.12;
    emberCol[i * 3 + 2] = isHot ? 0.14 : 0.03;
  };
  for (let i = 0; i < EMBER_COUNT; i++) resetEmber(i, true);

  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('aSize', new THREE.BufferAttribute(emberSize, 1));
  emberGeo.setAttribute('aAlpha', new THREE.BufferAttribute(emberAlpha, 1));
  emberGeo.setAttribute('aRot', new THREE.BufferAttribute(emberRot, 1));
  emberGeo.setAttribute('aColor', new THREE.BufferAttribute(emberCol, 3));
  const emberMat = makeParticleShaderMaterial(emberTex, THREE.AdditiveBlending, 42.0);
  allGeos.push(emberGeo);
  allMats.push(emberMat);

  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.name = 'vfx_embers';
  emberPoints.frustumCulled = false;
  root.add(emberPoints);
  allGroups.push(emberPoints);

  // ---------------------------------------------------------------------------
  // 7. DRIPPING ARTERIAL BLOOD DROPLETS (Jaw, Ribcage, & Both Clawed Hands!)
  // ---------------------------------------------------------------------------
  const DROP_COUNT = 42;
  const dropPos = new Float32Array(DROP_COUNT * 3);
  const dropSize = new Float32Array(DROP_COUNT);
  const dropAlpha = new Float32Array(DROP_COUNT);
  const dropRot = new Float32Array(DROP_COUNT);
  const dropCol = new Float32Array(DROP_COUNT * 3);
  const dropVelY = new Float32Array(DROP_COUNT);
  const dropDelay = new Float32Array(DROP_COUNT);
  const dropSource = new Uint8Array(DROP_COUNT); // 0=mouth, 1=chest, 2=handL, 3=handR

  const spawnDrop = (i: number) => {
    const src = dropSource[i];
    if (src === 0) {
      // Dripping off lower fangs & tongue tip (converted into root-local space)
      _vecA.set((rnd() - 0.5) * 0.14, -0.27 - rnd() * 0.08, 0.25 + (rnd() - 0.5) * 0.06);
      headPivot.localToWorld(_vecA);
      root.worldToLocal(_vecA);
      dropPos[i * 3] = _vecA.x;
      dropPos[i * 3 + 1] = _vecA.y;
      dropPos[i * 3 + 2] = _vecA.z;
    } else if (src === 1) {
      // Dripping off bloody protruding lower ribs & sternum
      _vecA.set((rnd() - 0.5) * 0.36, 0.2 + rnd() * 0.36, 0.22 + (rnd() - 0.5) * 0.08);
      spine.localToWorld(_vecA);
      root.worldToLocal(_vecA);
      dropPos[i * 3] = _vecA.x;
      dropPos[i * 3 + 1] = _vecA.y;
      dropPos[i * 3 + 2] = _vecA.z;
    } else {
      // Dripping straight off the blood-rooted talons of both clawed hands
      const hand = src === 2 ? handL : handR;
      _vecA.set((rnd() - 0.5) * 0.14, -0.22 - rnd() * 0.14, 0.06 + (rnd() - 0.5) * 0.08);
      hand.localToWorld(_vecA);
      root.worldToLocal(_vecA);
      dropPos[i * 3] = _vecA.x;
      dropPos[i * 3 + 1] = _vecA.y;
      dropPos[i * 3 + 2] = _vecA.z;
    }
    dropVelY[i] = -0.15 - rnd() * 0.25;
    dropSize[i] = 0.085 + rnd() * 0.075;
    dropRot[i] = (rnd() - 0.5) * 0.14;
    dropCol[i * 3] = 0.92 + rnd() * 0.08;
    dropCol[i * 3 + 1] = 0.14 + rnd() * 0.12;
    dropCol[i * 3 + 2] = 0.1;
    dropAlpha[i] = 0.92;
  };

  for (let i = 0; i < DROP_COUNT; i++) {
    dropSource[i] = i % 4;
    dropDelay[i] = rnd() * 2.2;
    dropPos[i * 3 + 1] = -5; // Hidden until first delay expires
    dropAlpha[i] = 0;
    dropSize[i] = 0.1;
    dropCol[i * 3] = 0.9;
    dropCol[i * 3 + 1] = 0.15;
    dropCol[i * 3 + 2] = 0.1;
  }

  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  dropGeo.setAttribute('aSize', new THREE.BufferAttribute(dropSize, 1));
  dropGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dropAlpha, 1));
  dropGeo.setAttribute('aRot', new THREE.BufferAttribute(dropRot, 1));
  dropGeo.setAttribute('aColor', new THREE.BufferAttribute(dropCol, 3));
  const dropMat = makeParticleShaderMaterial(bloodDropTex, THREE.NormalBlending, 34.0);
  allGeos.push(dropGeo);
  allMats.push(dropMat);

  const dropPoints = new THREE.Points(dropGeo, dropMat);
  dropPoints.name = 'vfx_blood_drips';
  dropPoints.frustumCulled = false;
  root.add(dropPoints);
  allGroups.push(dropPoints);

  // ---------------------------------------------------------------------------
  // 8. CRACKLING HELLFIRE / BLOOD-STATIC ARCS (Sporadic jagged filaments on horns & shoulders)
  // ---------------------------------------------------------------------------
  const ARC_COUNT = 6;
  const ARC_SEGS = 6;
  const arcVerts = new Float32Array(ARC_COUNT * ARC_SEGS * 2 * 3);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcVerts, 3));
  const arcMat = new THREE.LineBasicMaterial({
    color: 0xff4218,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  allGeos.push(arcGeo);
  allMats.push(arcMat);
  const arcLines = new THREE.LineSegments(arcGeo, arcMat);
  arcLines.name = 'vfx_hell_arcs';
  arcLines.frustumCulled = false;
  spine.add(arcLines);
  allGroups.push(arcLines);

  // Anchor endpoints around horns and shoulders (in spine-local coords)
  const arcPairs: Array<[[number, number, number], [number, number, number]]> = [
    [[-0.28, 1.48, 0.24], [-0.42, 1.72, 0.16]], // Left horn arc
    [[0.28, 1.48, 0.24], [0.42, 1.72, 0.16]],   // Right horn arc
    [[-0.46, 0.86, 0.08], [-0.28, 1.18, 0.22]], // Left shoulder to neck
    [[0.46, 0.86, 0.08], [0.28, 1.18, 0.22]],   // Right shoulder to neck
    [[-0.28, 0.56, 0.2], [0.28, 0.52, 0.22]],   // Across open ribcage
    [[-0.18, 1.54, 0.3], [0.18, 1.54, 0.3]],    // Horn-to-horn crown static
  ];

  let arcTimer = 0;
  let arcFlash = 0;
  let curRage = 0.28;
  const baseEyeEmissive = eyeLMat.emissiveIntensity;

  const rebuildArcs = (jitter: number) => {
    let ptr = 0;
    for (let a = 0; a < ARC_COUNT; a++) {
      const [p0, p1] = arcPairs[a];
      _vecA.set(p0[0], p0[1], p0[2]);
      _vecB.set(p1[0], p1[1], p1[2]);
      let prevX = _vecA.x;
      let prevY = _vecA.y;
      let prevZ = _vecA.z;
      for (let s = 1; s <= ARC_SEGS; s++) {
        const f = s / ARC_SEGS;
        const amp = s === ARC_SEGS ? 0 : Math.sin(f * Math.PI) * jitter;
        const nx = _vecA.x + (_vecB.x - _vecA.x) * f + (Math.random() - 0.5) * amp;
        const ny = _vecA.y + (_vecB.y - _vecA.y) * f + (Math.random() - 0.5) * amp;
        const nz = _vecA.z + (_vecB.z - _vecA.z) * f + (Math.random() - 0.5) * amp;
        arcVerts[ptr++] = prevX;
        arcVerts[ptr++] = prevY;
        arcVerts[ptr++] = prevZ;
        arcVerts[ptr++] = nx;
        arcVerts[ptr++] = ny;
        arcVerts[ptr++] = nz;
        prevX = nx;
        prevY = ny;
        prevZ = nz;
      }
    }
    arcGeo.attributes.position.needsUpdate = true;
  };
  rebuildArcs(0.08);

  const update = (
    rawDt: number,
    t: number,
    state: CharacterAnimState,
    mouthMode: DemonMouthMode,
    spasm: number,
  ) => {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const isHorror = state === 'horror';
    const isWalk = state === 'walk';
    const isMouthOpen = mouthMode === 'full_open';
    const isMouthPart = mouthMode === 'partial';
    const spasmAmt = Math.min(1, Math.abs(spasm) * 18);

    const targetRage = isHorror
      ? 1.0
      : isMouthOpen
        ? 0.72
        : isWalk || isMouthPart
          ? 0.48
          : 0.28;
    curRage += (targetRage - curRage) * Math.min(1, dt * 4.5);

    // Organic double-peak lub-dub demonic heartbeat curve
    const heartRate = isHorror ? 1.85 : isMouthOpen ? 1.35 : 0.92;
    const hPhase = (t * heartRate) % 1;
    const beat1 = Math.exp(-Math.pow((hPhase - 0.12) / 0.055, 2));
    const beat2 = Math.exp(-Math.pow((hPhase - 0.27) / 0.068, 2)) * 0.62;
    const beat = Math.min(1, beat1 + beat2);

    // 1. Update eye flares + dynamic glowing iris emissive pulse
    const eyeFlareScale = 0.095 + curRage * 0.055 + beat * 0.025 + spasmAmt * 0.04;
    const eyeFlareOpacity = 0.45 + curRage * 0.42 + beat * 0.15 + spasmAmt * 0.25;
    eyeFlareL.scale.set(eyeFlareScale * 1.45, eyeFlareScale * 0.52, 1);
    eyeFlareR.scale.set(eyeFlareScale * 1.45, eyeFlareScale * 0.52, 1);
    eyeFlareMatL.opacity = Math.min(0.98, eyeFlareOpacity);
    eyeFlareMatR.opacity = Math.min(0.98, eyeFlareOpacity);
    eyeRimLight.intensity = 0.28 + curRage * 0.55 + beat * 0.35 + spasmAmt * 0.45;
    const irisGlow = baseEyeEmissive + curRage * 0.95 + beat * 0.45 + spasmAmt * 0.85;
    eyeLMat.emissiveIntensity = irisGlow;
    eyeRMat.emissiveIntensity = irisGlow;

    // 2. Update pulsing ribcage bloody core light & glow sprite
    ribLight.intensity = 0.48 + beat * (1.25 + curRage * 0.75) + curRage * 0.35;
    coreGlowMat.opacity = 0.22 + beat * 0.46 + curRage * 0.18;
    const cs = 0.42 + beat * 0.14 + curRage * 0.08;
    coreGlowSprite.scale.set(cs * 0.88, cs * 1.12, 1);

    // 3. Update GLSL shaders (ground aura + back dread halo)
    auraMat.uniforms.uTime.value = t;
    auraMat.uniforms.uRage.value = curRage;
    auraMat.uniforms.uBeat.value = beat;
    haloMat.uniforms.uTime.value = t;
    haloMat.uniforms.uRage.value = curRage;
    haloMat.uniforms.uBeat.value = beat;

    // 4. Update rising abyssal shadow smoke
    const smokeSpeed = 0.85 + curRage * 0.65;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      smokeLife[i] += dt * smokeSpeed;
      if (smokeLife[i] >= smokeMaxLife[i]) resetSmoke(i, false);
      const u = smokeLife[i] / smokeMaxLife[i];
      smokePos[i * 3] += (smokeVel[i * 3] + Math.sin(t * 1.2 + i) * 0.05) * dt;
      smokePos[i * 3 + 1] += smokeVel[i * 3 + 1] * dt;
      smokePos[i * 3 + 2] += smokeVel[i * 3 + 2] * dt;
      smokeRot[i] += smokeRotVel[i] * dt;
      const env = Math.sin(u * Math.PI);
      const baseOp = i < 16 ? 0.42 : 0.34;
      smokeAlpha[i] = env * (baseOp + curRage * 0.2);
    }
    smokeGeo.attributes.position.needsUpdate = true;
    smokeGeo.attributes.aAlpha.needsUpdate = true;
    smokeGeo.attributes.aRot.needsUpdate = true;

    // 5. Update spiraling embers / molten ash
    const emberSpeed = 0.8 + curRage * 1.1;
    for (let i = 0; i < EMBER_COUNT; i++) {
      emberLife[i] += dt * emberSpeed;
      if (emberLife[i] >= emberMaxLife[i]) resetEmber(i, false);
      const u = emberLife[i] / emberMaxLife[i];
      emberAngle[i] += (0.55 + curRage * 1.25) * dt;
      const rad = emberRadius[i] * (0.85 + u * 0.55) + Math.sin(t * 2.3 + i * 1.7) * 0.04;
      emberPos[i * 3] = Math.cos(emberAngle[i]) * rad;
      emberPos[i * 3 + 1] += emberRise[i] * emberSpeed * dt;
      emberPos[i * 3 + 2] = Math.sin(emberAngle[i]) * rad;
      const flicker = 0.65 + Math.sin(t * 18 + i * 5.1) * 0.35;
      emberAlpha[i] = Math.sin(u * Math.PI) * flicker * (0.55 + curRage * 0.45);
    }
    emberGeo.attributes.position.needsUpdate = true;
    emberGeo.attributes.aAlpha.needsUpdate = true;

    // 7. Update dripping arterial blood droplets (gravity + floor splash fade)
    const dripSpeedMul = isMouthOpen || isHorror ? 1.65 : 1.0;
    for (let i = 0; i < DROP_COUNT; i++) {
      if (dropDelay[i] > 0) {
        dropDelay[i] -= dt * dripSpeedMul;
        if (dropDelay[i] <= 0) {
          spawnDrop(i);
        }
        continue;
      }
      dropVelY[i] -= 4.2 * dt;
      dropPos[i * 3 + 1] += dropVelY[i] * dt;
      const y = dropPos[i * 3 + 1];
      if (y < 0.18) {
        dropAlpha[i] = Math.max(0, y / 0.18) * 0.85;
      }
      if (y <= 0.015) {
        dropAlpha[i] = 0;
        dropPos[i * 3 + 1] = -5;
        dropDelay[i] = 0.25 + rnd() * (isHorror || isMouthOpen ? 1.15 : 2.15);
      }
    }
    dropGeo.attributes.position.needsUpdate = true;
    dropGeo.attributes.aAlpha.needsUpdate = true;

    // 8. Sporadic crackling blood-orange hell arcs around horns & shoulders
    arcTimer -= dt;
    if (spasmAmt > 0.25) {
      arcFlash = 0.85;
      rebuildArcs(0.11);
      arcTimer = 0.06;
    } else if (arcTimer <= 0) {
      if (isHorror || (isMouthOpen && Math.random() < 0.55) || Math.random() < 0.18) {
        arcFlash = isHorror ? 0.82 : 0.48;
        rebuildArcs(isHorror ? 0.12 : 0.075);
        arcTimer = 0.07 + Math.random() * 0.1;
      } else {
        arcTimer = 0.38 + Math.random() * 0.85;
      }
    }
    arcFlash = Math.max(0, arcFlash - dt * 5.2);
    arcMat.opacity = arcFlash;
    arcLines.visible = arcFlash > 0.02;
  };

  const setVisible = (visible: boolean) => {
    for (let i = 0; i < allGroups.length; i++) {
      allGroups[i].visible = visible;
    }
  };

  const dispose = () => {
    allGroups.forEach((g) => g.parent?.remove(g));
    allGeos.forEach((geo) => geo.dispose());
    allMats.forEach((mat) => mat.dispose());
    allTextures.forEach((tex) => tex.dispose());
  };

  return { groups: allGroups, update, setVisible, dispose };
}
