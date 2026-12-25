import * as THREE from 'three';
import { makeCharTexture, makeIrisTexture } from './textures';
import type {
  CharacterAnimState,
  CharacterKey,
  LilyExpression,
} from './types';
import { buildUncannyVillain } from './villain';
import type { DemonVfxRig } from './villainVfx';

// Pre-allocated math helpers to avoid GC in the render loop
const _worldPos = new THREE.Vector3();
const _dir = new THREE.Vector3();

export interface BaseCharacterRig {
  type: CharacterKey;
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  state: CharacterAnimState;
  phase: number;
  talkTimer: number;
  blinkTimer: number;
  dispose: () => void;
}

export interface EyeRig {
  eg: THREE.Group;
  gaze: THREE.Group;
  lid: THREE.Mesh;
  baseLidRot: number;
}

export interface RedFaceRig extends BaseCharacterRig {
  type: 'redface';
  torso: THREE.Mesh;
  jaw: THREE.Group;
  mouthCav: THREE.Mesh;
  smileL: THREE.Mesh;
  smileR: THREE.Mesh;
  upperLipGrp?: THREE.Group;
  tongueGrp?: THREE.Group;
  mouthStrands?: THREE.Group;
  jawWebL?: THREE.Object3D;
  jawWebR?: THREE.Object3D;
  innerWebL?: THREE.Object3D;
  innerWebR?: THREE.Object3D;
  mouthMode?: 'closed' | 'partial' | 'full_open';
  eyeL: THREE.Group;
  eyeR: THREE.Group;
  armL: { sh: THREE.Group; el: THREE.Group; hand: THREE.Group };
  armR: { sh: THREE.Group; el: THREE.Group; hand: THREE.Group };
  legL: { hip: THREE.Group; knee: THREE.Group };
  legR: { hip: THREE.Group; knee: THREE.Group };
  faceGlow: THREE.PointLight;
  chestGlow: THREE.PointLight;
  heart: THREE.Mesh;
  coatTails: THREE.Mesh[];
  severedHead: THREE.Group;
  demonFaceMat?: THREE.MeshStandardMaterial;
  vfx?: DemonVfxRig;
  spasmTimer: number;
}

export interface LilyRig extends BaseCharacterRig {
  type: 'lily';
  eyeL: EyeRig;
  eyeR: EyeRig;
  browL: THREE.Mesh;
  browR: THREE.Mesh;
  mouth: THREE.Mesh;
  upperLip: THREE.Mesh;
  tongue: THREE.Mesh;
  mouthCav: THREE.Mesh;
  mouthJaw: THREE.Group;
  tearL: THREE.Mesh;
  tearR: THREE.Mesh;
  hairLocks: THREE.Group[];
  armL: { sh: THREE.Group; el: THREE.Group };
  armR: { sh: THREE.Group; el: THREE.Group };
  legL: { hip: THREE.Group; knee: THREE.Group };
  legR: { hip: THREE.Group; knee: THREE.Group };
  expression: LilyExpression;
}

export interface RonRig extends BaseCharacterRig {
  type: 'ron';
  eyeL: EyeRig;
  eyeR: EyeRig;
  mouth: THREE.Mesh;
  mouthCav: THREE.Mesh;
  mouthJaw: THREE.Group;
  armL: { sh: THREE.Group; el: THREE.Group };
  armR: { sh: THREE.Group; el: THREE.Group };
  legL: { hip: THREE.Group; knee: THREE.Group };
  legR: { hip: THREE.Group; knee: THREE.Group };
  fadeMats: THREE.MeshStandardMaterial[];
}

export interface MotherRig extends BaseCharacterRig {
  type: 'mother';
  eyeL: EyeRig;
  eyeR: EyeRig;
  mouthCav: THREE.Mesh;
  jaw: THREE.Group;
  skirt: THREE.Mesh;
  hairLocks: THREE.Group[];
  armL: { sh: THREE.Group; el: THREE.Group };
  armR: { sh: THREE.Group; el: THREE.Group };
  legL: { hip: THREE.Group; knee: THREE.Group };
  legR: { hip: THREE.Group; knee: THREE.Group };
  snapTimer: number;
  snapYawOffset: number;
}

export interface DollRig extends BaseCharacterRig {
  type: 'doll';
  glassEyePivot: THREE.Group;
  jawPivot: THREE.Group;
  armL: { sh: THREE.Group };
  armR: { sh: THREE.Group };
  legL: { hip: THREE.Group };
  legR: { hip: THREE.Group };
}

export type AnyCharacterRig =
  | RedFaceRig
  | LilyRig
  | RonRig
  | MotherRig
  | DollRig;

interface HeadOpts {
  r?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  asymmetry?: number;
  jawNarrow?: number;
  chinFwd?: number;
  gauntCheeks?: boolean;
  browProtrude?: number;
  socketDepth?: number;
  noseLen?: number;
  mouthWidth?: number;
  mouthDepth?: number;
}

interface TorsoOpts {
  h?: number;
  rTop?: number;
  rBot?: number;
  shoulderSpread?: number;
  depthScale?: number;
  foldAmp?: number;
}

function createDisposer(
  root: THREE.Group,
  textures: THREE.Texture[],
): () => void {
  return () => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        geos.add(mesh.geometry);
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => mats.add(m));
        } else {
          mats.add(mesh.material);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };
}

export function triggerCharacterTalk(
  rig: AnyCharacterRig | null,
  duration = 3.2,
): void {
  if (!rig) return;
  rig.talkTimer = Math.max(rig.talkTimer, duration);
}

function sculptHeadGeo(opts: HeadOpts): THREE.SphereGeometry {
  const r = opts.r ?? 0.12;
  const geo = new THREE.SphereGeometry(r, 36, 28);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    y *= opts.scaleY ?? 1.2;
    x *= opts.scaleX ?? 0.88;
    z *= opts.scaleZ ?? 0.98;
    if (opts.asymmetry) {
      x += Math.sin(y * 19) * opts.asymmetry;
      if (x > 0) y += opts.asymmetry * 0.7;
    }
    if (y < -0.01) {
      const j = Math.min(1, (-y - 0.01) / (r * 1.15));
      x *= 1 - j * (opts.jawNarrow ?? 0.42);
      if (z > 0) z += j * (opts.chinFwd ?? 0.016) * Math.exp(-x * x * 180);
    }
    if (
      opts.gauntCheeks &&
      y < 0.015 &&
      y > -0.08 &&
      Math.abs(x) > 0.034 &&
      z > 0
    ) {
      x *= 0.84;
      z -= 0.018;
    }
    if (z > 0.045) {
      if (y > 0.022 && y < 0.064 && Math.abs(x) < 0.078) {
        z +=
          (opts.browProtrude ?? 0.014) *
          Math.cos((Math.abs(x) / 0.078) * Math.PI * 0.5);
      }
      if (y > -0.012 && y < 0.036 && Math.abs(x) > 0.014 && Math.abs(x) < 0.068) {
        z -= opts.socketDepth ?? 0.016;
      }
      if (y > -0.046 && y < 0.032 && Math.abs(x) < 0.024) {
        const nx = 1 - Math.abs(x) / 0.024;
        const ny = (y + 0.046) / 0.078;
        z +=
          (opts.noseLen ?? 0.026) *
          nx *
          Math.max(0, ny < 0.32 ? ny / 0.32 : 1 - (ny - 0.32) * 0.55);
      }
      const mw = opts.mouthWidth ?? 0.045;
      if (y < -0.034 && y > -0.086 && Math.abs(x) < mw) {
        z -= (opts.mouthDepth ?? 0.014) * (1 - Math.abs(x) / mw);
      }
    }
    pos.setXYZ(i, x, y, z);
    uv.setXY(
      i,
      0.5 + Math.atan2(x, z) / (Math.PI * 2),
      Math.max(0, Math.min(1, 0.5 + y / (r * 2.5))),
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gauss2(dx: number, dy: number, sx: number, sy: number): number {
  return Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));
}

/** Measures the actual sculpted front-facing surface Z coordinate closest to (tx, ty). */
function sampleSurfaceZ(
  geo: THREE.BufferGeometry,
  tx: number,
  ty: number,
): number {
  const pos = geo.attributes.position;
  let bestDistSq = Infinity;
  let bestZ = 0.08;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z <= 0.02) continue;
    const dx = pos.getX(i) - tx;
    const dy = pos.getY(i) - ty;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestZ = z;
    }
  }
  return bestZ;
}

/**
 * Smooth, rounded 8-year-old human child skull with gentle full cheeks,
 * rounded forehead & back of skull, smooth brow/bridge integration, and
 * soft recessed orbital sockets. Zero hard step edges or angularity.
 */
function sculptChildHeadGeo(): THREE.SphereGeometry {
  const r = 0.112;
  const geo = new THREE.SphereGeometry(r, 44, 34);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const bx = pos.getX(i);
    const by = pos.getY(i);
    const bz = pos.getZ(i);
    const ny = by / r;
    const nz = bz / r;

    // Rounded childlike cranium (~20.6cm wide × 24.0cm tall × 21.7cm deep, ratio 1.16:1)
    let x = bx * 0.92;
    let y = by * 1.07;
    let z = bz * 0.97;

    const frontMask = smoothstep(-0.15, 0.55, nz);
    const backMask = smoothstep(0.05, -0.55, nz);

    // Gentle child cheek fullness narrowing softly toward a rounded chin
    if (ny < -0.04) {
      const t = smoothstep(-0.04, -0.96, ny);
      x *= 1 - t * 0.27;
    }
    const cheekFull =
      gauss2(Math.abs(x) - 0.044, y + 0.026, 0.027, 0.025) * frontMask;
    z += cheekFull * 0.0085;
    x +=
      Math.sign(x) *
      gauss2(Math.abs(x) - 0.066, y + 0.024, 0.024, 0.03) *
      smoothstep(-0.25, 0.35, nz) *
      0.0045;

    // Soft rounded chin
    z += gauss2(x, y + 0.088, 0.03, 0.022) * frontMask * 0.0085;

    // Full rounded forehead & full rounded back of skull (occiput)
    z += gauss2(x, y - 0.056, 0.056, 0.032) * smoothstep(0.1, 0.5, nz) * 0.005;
    z -= gauss2(x, y - 0.012, 0.072, 0.062) * backMask * 0.009;

    // Subtle brow ridge blending smoothly into nose bridge
    z +=
      gauss2(x, y - 0.034, 0.05, 0.014) * smoothstep(0.2, 0.65, nz) * 0.0045;

    // Smooth shallow recessed orbital sockets centered at exact eye coords (±0.034, 0.008)
    const sock =
      gauss2(x - 0.034, y - 0.008, 0.021, 0.0155) +
      gauss2(x + 0.034, y - 0.008, 0.021, 0.0155);
    z -= sock * smoothstep(0.3, 0.72, nz) * 0.0125;

    // Smooth nasal bridge emerging gently between the eyes
    z +=
      gauss2(x, y + 0.002, 0.0105, 0.022) * smoothstep(0.45, 0.8, nz) * 0.008;
    z +=
      gauss2(x, y + 0.02, 0.016, 0.011) * smoothstep(0.5, 0.85, nz) * 0.005;

    // Subtle soft mouth plane recession
    z -=
      gauss2(x, y + 0.052, 0.026, 0.013) * smoothstep(0.45, 0.8, nz) * 0.0045;

    pos.setXYZ(i, x, y, z);
    uv.setXY(
      i,
      0.5 + Math.atan2(x, z) / (Math.PI * 2),
      Math.max(0, Math.min(1, 0.5 + y / (r * 2.3))),
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded, anatomically coherent female skull with subtly elongated proportions
 * (1.44:1 ratio — NOT a cylinder or tube). Smooth cranium wider than jaw,
 * natural forehead & temples, defined cheekbones, subtly hollow cheeks,
 * tapering jawline, small chin, rounded occiput, and recessed orbital sockets.
 */
function sculptMotherHeadGeo(): THREE.SphereGeometry {
  const r = 0.112;
  const geo = new THREE.SphereGeometry(r, 48, 38);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const bx = pos.getX(i);
    const by = pos.getY(i);
    const bz = pos.getZ(i);
    const ny = by / r;
    const nz = bz / r;

    // Natural slightly elongated female skull (~17.6cm wide × 24.9cm tall × 20.6cm deep)
    let x = bx * 0.77;
    let y = by * 1.11;
    let z = bz * 0.89;

    const frontMask = smoothstep(-0.1, 0.55, nz);
    const backMask = smoothstep(0.05, -0.55, nz);

    // Broad rounded cranium at upper sides (visibly wider than lower jaw!)
    const craniumWiden = smoothstep(-0.08, 0.5, ny) * smoothstep(0.98, 0.42, ny);
    x *= 1 + craniumWiden * 0.095;

    // Rounded full occiput (back of the skull) for realistic side/rear silhouettes
    z -= gauss2(x, y - 0.02, 0.068, 0.064) * backMask * 0.015;

    // Natural smooth forehead curve (not flattened, not enormous)
    z += gauss2(x, y - 0.056, 0.048, 0.03) * smoothstep(0.15, 0.55, nz) * 0.0055;

    // Subtle inward temple curve just above outer brow
    const templeDip =
      gauss2(y - 0.042, nz - 0.25, 0.024, 0.42) *
      smoothstep(0.028, 0.072, Math.abs(x));
    x *= 1 - templeDip * 0.055;

    // Defined natural cheekbones (never skeletal spikes)
    const cheekBone =
      gauss2(Math.abs(x) - 0.044, y + 0.012, 0.02, 0.016) *
      smoothstep(0.08, 0.58, nz);
    x += Math.sign(x) * cheekBone * 0.007;
    z += cheekBone * 0.0065;

    // Smooth subtly hollow cheeks below cheekbones (continuous Gaussian, zero cliff!)
    const hollow =
      gauss2(Math.abs(x) - 0.041, y + 0.048, 0.022, 0.022) *
      smoothstep(0.12, 0.58, nz);
    x -= Math.sign(x) * hollow * 0.0072;
    z -= hollow * 0.006;

    // Gradually narrowing female jawline toward a small refined chin
    const jawT = smoothstep(-0.08, -0.98, ny);
    x *= 1 - jawT * 0.4;
    const jawAngle =
      gauss2(Math.abs(x) - 0.044, y + 0.066, 0.016, 0.018) *
      smoothstep(-0.3, 0.35, nz);
    x += Math.sign(x) * jawAngle * 0.004;
    z += gauss2(x, y + 0.098, 0.021, 0.019) * frontMask * 0.011;

    // Subtle brow ridge & smooth recessed eye sockets centered at (±0.029, 0.014)
    z +=
      gauss2(x, y - 0.038, 0.046, 0.012) * smoothstep(0.25, 0.65, nz) * 0.005;
    const sock =
      gauss2(x - 0.029, y - 0.014, 0.0185, 0.0138) +
      gauss2(x + 0.029, y - 0.014, 0.0185, 0.0138);
    z -= sock * smoothstep(0.3, 0.72, nz) * 0.013;

    // Narrow natural nasal bridge connecting cleanly between the eyes
    z +=
      gauss2(x, y - 0.002, 0.0095, 0.026) * smoothstep(0.45, 0.82, nz) * 0.0085;

    // Gentle mouth plane recession
    z -=
      gauss2(x, y + 0.054, 0.025, 0.013) * smoothstep(0.45, 0.82, nz) * 0.0048;

    pos.setXYZ(i, x, y, z);
    uv.setXY(
      i,
      0.5 + Math.atan2(x, z) / (Math.PI * 2),
      Math.max(0, Math.min(1, 0.5 + y / (r * 2.4))),
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a full-crown conformal scalp hair cap directly from the exact
 * sculpted head geometry, pushing every hair vertex outward along its normal
 * so the skull can NEVER poke through the crown, temples, sides, or back.
 */
function buildConformalHairCap(
  headGeo: THREE.BufferGeometry,
  hairMat: THREE.Material,
  opts: {
    thickness: number;
    crownLift: number;
    foreheadLineY: number;
    foreheadCurveDrop: number;
    sideFrontMaxZ: number;
    napeMinY: number;
    partX?: number;
  },
): THREE.Mesh {
  const srcPos = headGeo.attributes.position;
  const srcNorm = headGeo.attributes.normal;
  const srcIdx = headGeo.index;

  const isHairVertex = (x: number, y: number, z: number): boolean => {
    // Full rear skull down to nape
    if (z < -0.008) return y > opts.napeMinY;
    // Sides/temples behind the face opening
    if (z < opts.sideFrontMaxZ) return y > opts.napeMinY + 0.025;
    // Front forehead hairline curving gracefully down toward both temples
    const curveY = opts.foreheadLineY - x * x * opts.foreheadCurveDrop;
    return y > curveY;
  };

  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outUvs: number[] = [];
  const vRemap = new Map<number, number>();

  const pushVertex = (idx: number): number => {
    const existing = vRemap.get(idx);
    if (existing !== undefined) return existing;

    const x = srcPos.getX(idx);
    const y = srcPos.getY(idx);
    const z = srcPos.getZ(idx);
    const nx = srcNorm.getX(idx);
    const ny = srcNorm.getY(idx);
    const nz = srcNorm.getZ(idx);

    const topBlend = smoothstep(0.0, 0.09, y);
    const frontEdgeFade =
      z > 0.03 ? smoothstep(opts.foreheadLineY - 0.02, opts.foreheadLineY + 0.035, y) : 1;
    let offset = opts.thickness * (0.65 + 0.35 * frontEdgeFade) + opts.crownLift * topBlend;

    // Gentle hair parting crease along top crown
    if (opts.partX !== undefined && y > 0.04) {
      const partDip = gauss2(x - opts.partX, z - 0.015, 0.008, 0.055) * smoothstep(0.04, 0.09, y);
      offset -= partDip * 0.006;
    }

    const newIdx = outPositions.length / 3;
    outPositions.push(x + nx * offset, y + ny * offset, z + nz * offset);
    outNormals.push(nx, ny, nz);
    outUvs.push(0.5 + Math.atan2(x, z) / (Math.PI * 2), 0.5 + y * 4);
    vRemap.set(idx, newIdx);
    return newIdx;
  };

  const outIndices: number[] = [];
  if (srcIdx) {
    for (let i = 0; i < srcIdx.count; i += 3) {
      const a = srcIdx.getX(i);
      const b = srcIdx.getX(i + 1);
      const c = srcIdx.getX(i + 2);
      const ha = isHairVertex(srcPos.getX(a), srcPos.getY(a), srcPos.getZ(a));
      const hb = isHairVertex(srcPos.getX(b), srcPos.getY(b), srcPos.getZ(b));
      const hc = isHairVertex(srcPos.getX(c), srcPos.getY(c), srcPos.getZ(c));
      if (ha || hb || hc) {
        const na = pushVertex(a);
        const nb = pushVertex(b);
        const nc = pushVertex(c);
        outIndices.push(na, nb, nc);
      }
    }
  }

  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  capGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  capGeo.setIndex(outIndices);
  capGeo.computeVertexNormals();

  const mesh = new THREE.Mesh(capGeo, hairMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function sculptTorsoGeo(opts: TorsoOpts): THREE.CylinderGeometry {
  const h = opts.h ?? 0.58;
  const geo = new THREE.CylinderGeometry(
    opts.rTop ?? 0.18,
    opts.rBot ?? 0.145,
    h,
    26,
    14,
  );
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const spread = opts.shoulderSpread ?? 0.32;
  const foldAmp = opts.foldAmp ?? 0.004;
  const depthScale = opts.depthScale ?? 0.68;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = (y + h / 2) / h;
    let wScale = 1.0;
    if (t < 0.35) wScale = 0.98 - (t / 0.35) * 0.08;
    else if (t < 0.84) wScale = 0.9 + ((t - 0.35) / 0.49) * spread;
    else wScale = 0.9 + spread - ((t - 0.84) / 0.16) * 0.65;
    const fold = Math.sin(Math.atan2(x, z) * 6 + t * 5) * foldAmp;
    x = x * wScale + fold;
    z = z * depthScale + fold;
    if (z > 0 && t > 0.5 && t < 0.85) z += 0.015;
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, 0.5 + Math.atan2(x, z) / (Math.PI * 2), t);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeLimbGeo(
  rTop: number,
  rBot: number,
  len: number,
): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    [
      new THREE.Vector2(rBot * 0.72, -len),
      new THREE.Vector2(rBot, -len * 0.92),
      new THREE.Vector2((rTop + rBot) * 0.58, -len * 0.45),
      new THREE.Vector2(rTop, -len * 0.08),
      new THREE.Vector2(rTop * 0.88, 0.02),
    ],
    14,
  );
}

/** Creates a glossy domed eyeball with front-facing planar UVs so the iris texture centers perfectly on +Z. */
function makePlanarEyeGeo(radius: number): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(radius, 18, 14);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > -radius * 0.15) {
      uv.setXY(
        i,
        0.5 + (x / (radius * 2.05)),
        0.5 + (y / (radius * 2.05)),
      );
    } else {
      uv.setXY(i, 0.04, 0.04);
    }
  }
  return geo;
}

function buildDetailedEye(
  radius: number,
  eyeMat: THREE.Material,
  lidMat: THREE.Material,
  lashMat: THREE.Material,
  opts?: {
    scaleX?: number;
    scaleY?: number;
    scaleZ?: number;
    baseLidRot?: number;
    catchlight?: boolean;
  },
): EyeRig {
  const eg = new THREE.Group();
  const gaze = new THREE.Group();
  const eyeball = new THREE.Mesh(makePlanarEyeGeo(radius), eyeMat);
  eyeball.scale.set(
    opts?.scaleX ?? 1.06,
    opts?.scaleY ?? 0.96,
    opts?.scaleZ ?? 0.78,
  );
  gaze.add(eyeball);

  if (opts?.catchlight !== false) {
    const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.16, 6, 6),
      catchMat,
    );
    dot.position.set(
      radius * 0.28,
      radius * 0.26,
      radius * (opts?.scaleZ ?? 0.78) * 0.92,
    );
    gaze.add(dot);
  }
  eg.add(gaze);

  const lid = new THREE.Mesh(
    new THREE.SphereGeometry(
      radius * 1.12,
      14,
      8,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    ),
    lidMat,
  );
  lid.scale.set(
    opts?.scaleX ?? 1.08,
    opts?.scaleY ?? 0.98,
    opts?.scaleZ ?? 0.84,
  );
  const baseLidRot = opts?.baseLidRot ?? -0.58;
  lid.rotation.x = baseLidRot;

  const lash = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.07, radius * 0.048, 6, 16, Math.PI),
    lashMat,
  );
  lash.position.set(0, radius * 0.06, radius * 0.06);
  lash.rotation.x = -0.14;
  lid.add(lash);

  eg.add(lid);
  return { eg, gaze, lid, baseLidRot };
}

/**
 * Natural human eye integrated inside a sculpted orbital socket with solid
 * skin-colored upper & lower eyelid shells (NO face-texture UV blotches,
 * NO thick black ring masks, subtle delicate upper lash curve only).
 */
function buildNaturalEye(
  radius: number,
  eyeMat: THREE.Material,
  skinSolidMat: THREE.Material,
  lashMat: THREE.Material,
  opts?: {
    scaleX?: number;
    scaleY?: number;
    scaleZ?: number;
    baseLidRot?: number;
    lowerLidRot?: number;
    lashThickness?: number;
  },
): EyeRig {
  const sx = opts?.scaleX ?? 1.04;
  const sy = opts?.scaleY ?? 0.94;
  const sz = opts?.scaleZ ?? 0.84;

  const eg = new THREE.Group();
  const gaze = new THREE.Group();
  const eyeball = new THREE.Mesh(makePlanarEyeGeo(radius), eyeMat);
  eyeball.scale.set(sx, sy, sz);
  gaze.add(eyeball);

  // Subtle wet cornea catchlight dot
  const catchMat = new THREE.MeshBasicMaterial({
    color: 0xfefbf6,
    transparent: true,
    opacity: 0.85,
  });
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.11, 6, 6),
    catchMat,
  );
  dot.position.set(radius * 0.24, radius * 0.22, radius * sz * 0.94);
  gaze.add(dot);
  eg.add(gaze);

  // Soft natural upper eyelid shell matching solid face skin color (never blotchy!)
  const lid = new THREE.Mesh(
    new THREE.SphereGeometry(
      radius * 1.075,
      18,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    ),
    skinSolidMat,
  );
  lid.scale.set(sx * 1.01, sy * 1.01, sz * 1.02);
  const baseLidRot = opts?.baseLidRot ?? -0.62;
  lid.rotation.x = baseLidRot;

  // Delicate thin upper lash curve along the equatorial front rim of the upper lid
  const lash = new THREE.Mesh(
    new THREE.TorusGeometry(
      radius * 1.078,
      radius * (opts?.lashThickness ?? 0.022),
      6,
      18,
      Math.PI,
    ),
    lashMat,
  );
  lash.rotation.x = Math.PI / 2;
  lash.scale.set(sx * 1.01, sz * 1.02, 1.0);
  lid.add(lash);
  eg.add(lid);

  // Soft natural lower eyelid shell with subtle skin-colored thickness rim
  const lowerLid = new THREE.Mesh(
    new THREE.SphereGeometry(
      radius * 1.06,
      18,
      8,
      0,
      Math.PI * 2,
      Math.PI * 0.55,
      Math.PI * 0.45,
    ),
    skinSolidMat,
  );
  lowerLid.scale.set(sx * 1.01, sy * 1.01, sz * 1.02);
  lowerLid.rotation.x = opts?.lowerLidRot ?? 0.22;
  const lowerRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.062, radius * 0.026, 6, 16, Math.PI),
    skinSolidMat,
  );
  lowerRim.rotation.x = Math.PI / 2;
  lowerRim.position.y = -radius * 0.14;
  lowerRim.scale.set(sx * 1.01, sz * 1.02, 1.0);
  lowerLid.add(lowerRim);
  eg.add(lowerLid);

  return { eg, gaze, lid, baseLidRot };
}

function buildSculptedEar(
  skinMat: THREE.Material,
  innerMat: THREE.Material,
  scale = 1.0,
): THREE.Group {
  const ear = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.SphereGeometry(0.018 * scale, 10, 8),
    skinMat,
  );
  outer.scale.set(0.42, 1.24, 0.82);
  ear.add(outer);

  const inner = new THREE.Mesh(
    new THREE.SphereGeometry(0.01 * scale, 8, 6),
    innerMat,
  );
  inner.scale.set(0.3, 0.88, 0.54);
  inner.position.set(0.0035 * scale, 0, 0.0018 * scale);
  ear.add(inner);
  return ear;
}

function buildBedroomSlipper(
  upperMat: THREE.Material,
  soleMat: THREE.Material,
  innerMat: THREE.Material,
  scale = 1.0,
): THREE.Group {
  const foot = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.04 * scale, -0.055 * scale);
  shape.lineTo(0.04 * scale, -0.055 * scale);
  shape.quadraticCurveTo(0.052 * scale, 0.075 * scale, 0.044 * scale, 0.165 * scale);
  shape.quadraticCurveTo(0, 0.198 * scale, -0.044 * scale, 0.165 * scale);
  shape.quadraticCurveTo(
    -0.052 * scale,
    0.075 * scale,
    -0.04 * scale,
    -0.055 * scale,
  );

  // Thick soft sole resting flush at y = 0
  const soleGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022 * scale,
    bevelEnabled: true,
    bevelThickness: 0.005 * scale,
    bevelSize: 0.004 * scale,
    bevelSegments: 2,
  });
  soleGeo.rotateX(Math.PI / 2);
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, 0.026 * scale, -0.02 * scale);
  sole.castShadow = true;
  foot.add(sole);

  // Soft rounded slipper upper & toe cap
  const upperGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.042 * scale,
    bevelEnabled: true,
    bevelThickness: 0.016 * scale,
    bevelSize: 0.008 * scale,
    bevelSegments: 3,
  });
  upperGeo.rotateX(Math.PI / 2);
  const upper = new THREE.Mesh(upperGeo, upperMat);
  upper.position.set(0, 0.062 * scale, -0.022 * scale);
  upper.castShadow = true;
  foot.add(upper);

  // Defined slipper collar opening & cozy inner cuff
  const cuff = new THREE.Mesh(
    new THREE.TorusGeometry(0.036 * scale, 0.011 * scale, 6, 14),
    upperMat,
  );
  cuff.rotation.x = Math.PI / 2;
  cuff.scale.set(1.05, 1.25, 1.0);
  cuff.position.set(0, 0.068 * scale, -0.006 * scale);
  foot.add(cuff);

  const opening = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03 * scale, 0.03 * scale, 0.015 * scale, 12),
    innerMat,
  );
  opening.scale.set(1.0, 1.0, 1.22);
  opening.position.set(0, 0.064 * scale, -0.006 * scale);
  foot.add(opening);

  return foot;
}

function buildDetailedHand(
  skinMat: THREE.Material,
  scale = 1.0,
  clawNails = false,
  nailMat: THREE.Material | null = null,
  bloodMat: THREE.Material | null = null,
): THREE.Group {
  const hand = new THREE.Group();
  const palmGeo = new THREE.SphereGeometry(0.038 * scale, 10, 8);
  palmGeo.scale(0.46, 1.16, 0.86);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.y = -0.03 * scale;
  hand.add(palm);

  const fLen = (clawNails ? 0.105 : 0.05) * scale;
  const thumb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0072 * scale, 0.0095 * scale, fLen * 0.78, 6),
    skinMat,
  );
  thumb.position.set(0, -0.036 * scale, 0.034 * scale);
  thumb.rotation.x = 0.55;
  hand.add(thumb);

  for (let i = 0; i < 4; i++) {
    const fz = (-0.02 + i * 0.014) * scale;
    const len = fLen * (i === 1 || i === 2 ? 1.12 : i === 3 ? 0.86 : 0.96);
    const fPivot = new THREE.Group();
    fPivot.position.set(0, -0.066 * scale, fz);

    const seg1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0062 * scale, 0.008 * scale, len * 0.52, 6),
      skinMat,
    );
    seg1.position.y = -len * 0.25;
    fPivot.add(seg1);

    const seg2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0042 * scale, 0.006 * scale, len * 0.48, 6),
      skinMat,
    );
    seg2.position.set(-0.009 * scale, -len * 0.65, 0);
    seg2.rotation.z = -0.38;
    fPivot.add(seg2);

    if (clawNails && nailMat) {
      const nail = new THREE.Mesh(
        new THREE.ConeGeometry(0.0052 * scale, 0.044 * scale, 5),
        nailMat,
      );
      nail.position.set(-0.022 * scale, -len * 0.98, 0);
      nail.rotation.z = Math.PI + 0.55;
      fPivot.add(nail);

      if (bloodMat && i % 2 === 0) {
        const drop = new THREE.Mesh(
          new THREE.ConeGeometry(0.004 * scale, 0.028 * scale, 5),
          bloodMat,
        );
        drop.position.set(-0.032 * scale, -len * 1.16, 0);
        drop.rotation.z = Math.PI;
        fPivot.add(drop);
      }
    }
    hand.add(fPivot);
  }
  return hand;
}

function buildDetailedFoot(
  mat: THREE.Material,
  soleMat: THREE.Material | null = null,
  scale = 1.0,
): THREE.Group {
  const foot = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.035 * scale, -0.05 * scale);
  shape.lineTo(0.035 * scale, -0.05 * scale);
  shape.quadraticCurveTo(0.045 * scale, 0.08 * scale, 0.038 * scale, 0.16 * scale);
  shape.quadraticCurveTo(0, 0.19 * scale, -0.038 * scale, 0.16 * scale);
  shape.quadraticCurveTo(
    -0.045 * scale,
    0.08 * scale,
    -0.035 * scale,
    -0.05 * scale,
  );
  const upperGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.048 * scale,
    bevelEnabled: true,
    bevelThickness: 0.014 * scale,
    bevelSize: 0.008 * scale,
    bevelSegments: 2,
  });
  upperGeo.rotateX(Math.PI / 2);
  const upper = new THREE.Mesh(upperGeo, mat);
  upper.position.set(0, 0.035 * scale, -0.02 * scale);
  upper.castShadow = true;
  foot.add(upper);

  if (soleMat) {
    const soleGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.018 * scale,
      bevelEnabled: false,
    });
    soleGeo.rotateX(Math.PI / 2);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(0, -0.01 * scale, -0.02 * scale);
    foot.add(sole);
  }
  return foot;
}

function buildHairSections(
  style: 'lily' | 'ron' | 'mother' | 'doll',
  hairMat: THREE.Material,
  headGeo?: THREE.BufferGeometry,
): { hairGroup: THREE.Group; locks: THREE.Group[] } {
  const hairGroup = new THREE.Group();
  const locks: THREE.Group[] = [];

  if (style === 'lily' && headGeo) {
    // Full-crown conformal scalp cap derived directly from Lily's exact child skull
    hairGroup.add(
      buildConformalHairCap(headGeo, hairMat, {
        thickness: 0.011,
        crownLift: 0.015,
        foreheadLineY: 0.048,
        foreheadCurveDrop: 4.0,
        sideFrontMaxZ: 0.048,
        napeMinY: -0.072,
      }),
    );
  } else if (style === 'mother' && headGeo) {
    // Full-crown conformal scalp cap covering ENTIRE upper skull, temples & back (zero bald spot!)
    hairGroup.add(
      buildConformalHairCap(headGeo, hairMat, {
        thickness: 0.012,
        crownLift: 0.017,
        foreheadLineY: 0.058,
        foreheadCurveDrop: 4.8,
        sideFrontMaxZ: 0.044,
        napeMinY: -0.074,
        partX: -0.008,
      }),
    );
  } else {
    // Fitted scalp cap for Ron & Doll (untouched)
    const capRadius = style === 'doll' ? 0.092 : 0.123;
    const capGeo = new THREE.SphereGeometry(
      capRadius,
      22,
      14,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.58,
    );
    const cap = new THREE.Mesh(capGeo, hairMat);
    if (style === 'ron') {
      cap.scale.set(0.96, 1.13, 1.01);
      cap.position.set(0, 0.02, -0.006);
    } else {
      cap.scale.set(1.06, 1.08, 1.03);
      cap.position.set(0, 0.012, -0.006);
    }
    cap.castShadow = true;
    hairGroup.add(cap);
  }

  const addLock = (
    pts: [number, number, number][],
    rTop: number,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    ribbonFlat = 1.0,
    taperEnd = 0.24,
  ) => {
    const curve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    );
    const segs = 14;
    const radSegs = 8;
    const geo = new THREE.TubeGeometry(curve, segs, rTop, radSegs, false);
    const p = geo.attributes.position;
    const ring = radSegs + 1;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const taper =
        t < 0.12
          ? 0.72 + (t / 0.12) * 0.28
          : 1 - Math.pow((t - 0.12) / 0.88, 1.45) * (1 - taperEnd);
      const center = curve.getPointAt(t);
      for (let j = 0; j < ring; j++) {
        const idx = s * ring + j;
        const dx = (p.getX(idx) - center.x) * taper;
        const dy = (p.getY(idx) - center.y) * taper;
        const dz = (p.getZ(idx) - center.z) * taper * ribbonFlat;
        p.setXYZ(idx, center.x + dx, center.y + dy, center.z + dz);
      }
    }
    geo.computeVertexNormals();
    const pivot = new THREE.Group();
    pivot.position.set(px, py, pz);
    pivot.rotation.set(rx, ry, rz);
    const mesh = new THREE.Mesh(geo, hairMat);
    mesh.castShadow = true;
    pivot.add(mesh);
    hairGroup.add(pivot);
    locks.push(pivot);
  };

  if (style === 'lily') {
    // Medium shoulder-length dark brown hairstyle: soft wispy fringe resting cleanly above eyebrows
    const bangOffsets: [number, number, number, number, number][] = [
      [-0.068, 0.088, 0.06, -0.22, 0.046],
      [-0.05, 0.095, 0.068, -0.14, 0.048],
      [-0.032, 0.099, 0.073, -0.07, 0.045],
      [-0.012, 0.101, 0.075, -0.02, 0.043],
      [0.01, 0.1, 0.075, 0.03, 0.045],
      [0.03, 0.097, 0.073, 0.08, 0.048],
      [0.048, 0.094, 0.068, 0.14, 0.046],
      [0.067, 0.087, 0.06, 0.22, 0.044],
    ];
    for (let i = 0; i < bangOffsets.length; i++) {
      const [bx, by, bz, rz, drop] = bangOffsets[i];
      addLock(
        [
          [0, 0, -0.014],
          [bx * 0.06, -drop * 0.45, 0.024],
          [bx * 0.12, -drop, 0.03],
        ],
        0.017,
        bx,
        by,
        bz,
        0.08,
        0,
        rz,
        0.55,
        0.42,
      );
    }
    // Smooth temple-to-cheek side locks growing naturally from the scalp cap (subtle asymmetry)
    for (const sx of [-1, 1]) {
      const asym = sx > 0 ? 0.015 : 0.0;
      addLock(
        [
          [0, 0, 0],
          [sx * 0.026, -0.075, 0.018],
          [sx * 0.024, -0.175 - asym, 0.012],
          [sx * 0.01, -0.255 - asym, -0.002],
        ],
        0.024,
        sx * 0.084,
        0.064,
        0.024,
        0,
        0,
        0,
        0.72,
        0.34,
      );
      addLock(
        [
          [0, 0, 0],
          [sx * 0.028, -0.085, -0.002],
          [sx * 0.026, -0.205 - asym * 0.6, -0.01],
          [sx * 0.014, -0.275, -0.02],
        ],
        0.026,
        sx * 0.09,
        0.066,
        -0.002,
        0,
        0,
        0,
        0.75,
        0.32,
      );
    }
    // Dense overlapping full rear shoulder-length hair curtain
    for (let a = 0; a < 20; a++) {
      const ang = Math.PI * 0.36 + (a / 19) * Math.PI * 1.28;
      const lenVar = (a % 3) * 0.016;
      addLock(
        [
          [0, 0, 0],
          [Math.sin(ang) * 0.052, -0.085, Math.cos(ang) * 0.052],
          [Math.sin(ang) * 0.064, -0.195 - lenVar, Math.cos(ang) * 0.062],
          [Math.sin(ang) * 0.054, -0.275 - lenVar, Math.cos(ang) * 0.048],
        ],
        0.03,
        Math.sin(ang) * 0.062,
        0.072,
        Math.cos(ang) * 0.064,
        0,
        0,
        0,
        0.8,
        0.36,
      );
    }
  } else if (style === 'ron') {
    // Messy layered bangs
    for (let i = -4; i <= 4; i++) {
      addLock(
        [
          [0, 0, 0],
          [i * 0.009, -0.025, 0.04],
          [i * 0.015 + (i % 2) * 0.006, -0.06, 0.055],
        ],
        0.023,
        i * 0.017,
        0.108,
        0.052,
      );
    }
    // Side & back fullness
    for (let a = 0; a < 12; a++) {
      const ang = Math.PI * 0.34 + (a / 11) * Math.PI * 1.32;
      addLock(
        [
          [0, 0, 0],
          [Math.sin(ang) * 0.045, -0.06, Math.cos(ang) * 0.045],
          [Math.sin(ang) * 0.052, -0.135, Math.cos(ang) * 0.048],
        ],
        0.034,
        Math.sin(ang) * 0.058,
        0.094,
        Math.cos(ang) * 0.056,
      );
    }
  } else if (style === 'mother') {
    // Crown volume strands sweeping continuously outward from the off-center part (-0.008) over BOTH sides & temples
    const crownSweeps: [number, number, number][] = [
      [-1, 0.042, 0.56],
      [-1, 0.02, 0.68],
      [-1, -0.006, 0.72],
      [-1, -0.034, 0.7],
      [1, 0.044, 0.58],
      [1, 0.022, 0.7],
      [1, -0.004, 0.74],
      [1, -0.032, 0.71],
    ];
    for (const [sx, pz, len] of crownSweeps) {
      addLock(
        [
          [sx * 0.008, 0.012, 0],
          [sx * 0.062, -0.006, pz * 0.14],
          [sx * 0.098, -0.08, pz * 0.08],
          [sx * 0.106, -0.26, -0.008],
          [sx * 0.096, -len, -0.028],
        ],
        0.024,
        -0.008,
        0.132,
        pz,
        0,
        0,
        0,
        0.62,
        0.26,
      );
    }

    // Subtle wispy face-framing strands hugging temples/cheeks while keeping BOTH eyes completely clear
    const sideStrands: [number, number, number, number, number][] = [
      [-0.068, 0.092, 0.048, 0.48, 0.014],
      [-0.082, 0.072, 0.032, 0.66, 0.019],
      [-0.092, 0.058, 0.012, 0.74, 0.022],
      [0.068, 0.092, 0.048, 0.52, 0.014],
      [0.082, 0.072, 0.032, 0.68, 0.019],
      [0.092, 0.058, 0.012, 0.76, 0.022],
    ];
    for (const [fx, fy, fz, len, rad] of sideStrands) {
      const sx = Math.sign(fx);
      addLock(
        [
          [0, 0, -0.006],
          [sx * 0.014, -len * 0.24, 0.012],
          [sx * 0.022, -len * 0.58, -0.004],
          [sx * 0.012, -len, -0.028],
        ],
        rad,
        fx,
        fy,
        fz,
        0,
        0,
        0,
        0.65,
        0.22,
      );
    }

    // Dense layered back hair curtain wrapping seamlessly over rounded occiput past shoulder blades
    for (let a = 0; a < 22; a++) {
      const ang = Math.PI * 0.36 + (a / 21) * Math.PI * 1.28;
      const lenVar = (a % 4) * 0.036;
      addLock(
        [
          [0, 0, 0],
          [Math.sin(ang) * 0.056, -0.14, Math.cos(ang) * 0.058],
          [Math.sin(ang) * 0.08, -0.38 - lenVar * 0.4, Math.cos(ang) * 0.076],
          [Math.sin(ang) * 0.07, -0.68 - lenVar, Math.cos(ang) * 0.05],
        ],
        0.03,
        Math.sin(ang) * 0.058,
        0.076,
        Math.cos(ang) * 0.068,
        0,
        0,
        0,
        0.74,
        0.28,
      );
    }
  } else if (style === 'doll') {
    // Short porcelain bangs
    for (let i = -3; i <= 3; i++) {
      addLock(
        [
          [0, 0, 0],
          [i * 0.008, -0.022, 0.028],
          [i * 0.01, -0.044, 0.036],
        ],
        0.015,
        i * 0.015,
        0.072,
        0.044,
      );
    }
    // Curly ringed locks around sides & back
    for (let a = 0; a < 12; a++) {
      const ang = Math.PI * 0.32 + (a / 11) * Math.PI * 1.36;
      addLock(
        [
          [0, 0, 0],
          [Math.sin(ang) * 0.044, -0.055, Math.cos(ang) * 0.042],
          [Math.sin(ang) * 0.06, -0.11, Math.cos(ang) * 0.056],
          [Math.sin(ang) * 0.048, -0.155, Math.cos(ang) * 0.045],
        ],
        0.02,
        Math.sin(ang) * 0.054,
        0.078,
        Math.cos(ang) * 0.052,
      );
    }
  }

  return { hairGroup, locks };
}

function addBloodDrop(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  r: number,
  len: number,
  mat: THREE.Material,
): void {
  const drop = new THREE.Mesh(new THREE.ConeGeometry(r, len, 6), mat);
  drop.rotation.x = Math.PI;
  drop.position.set(x, y - len * 0.45, z);
  parent.add(drop);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(r * 1.15, 6, 6), mat);
  bead.position.set(x, y - len * 0.92, z);
  parent.add(bead);
}

export function createSeveredHeadProp(): THREE.Group {
  const severedHead = new THREE.Group();
  const corpseSkinMat = new THREE.MeshStandardMaterial({
    color: 0xb6a99c,
    roughness: 0.48,
  });
  const deadHairMat = new THREE.MeshStandardMaterial({
    color: 0x1c1410,
    roughness: 0.72,
  });
  const deadEyeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dcd6,
    emissive: 0x1c201c,
    roughness: 0.14,
  });
  const bloodMat = new THREE.MeshStandardMaterial({
    color: 0x820505,
    emissive: 0x2c0202,
    roughness: 0.1,
    metalness: 0.14,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xcab693,
    roughness: 0.36,
  });
  const mouthCavMat = new THREE.MeshBasicMaterial({ color: 0x050000 });

  // Tangled hair tuft pulled straight up (for hand grip / messy crest)
  for (let h = 0; h < 6; h++) {
    const ang = (h / 6) * Math.PI * 2;
    const strand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.017, 0.16, 6),
      deadHairMat,
    );
    strand.position.set(Math.cos(ang) * 0.026, 0.145, Math.sin(ang) * 0.024);
    strand.rotation.z = Math.cos(ang) * 0.24;
    strand.rotation.x = Math.sin(ang) * 0.24;
    severedHead.add(strand);
  }

  // Sculpted pale corpse head
  const sHead = new THREE.Mesh(
    sculptHeadGeo({
      r: 0.132,
      scaleX: 0.88,
      scaleY: 1.18,
      scaleZ: 0.96,
      gauntCheeks: true,
      jawNarrow: 0.36,
      noseLen: 0.024,
      mouthWidth: 0.055,
      mouthDepth: 0.018,
    }),
    corpseSkinMat,
  );
  sHead.castShadow = true;
  severedHead.add(sHead);

  // Dark hair cap
  const sHairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.136, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    deadHairMat,
  );
  sHairCap.scale.set(0.92, 1.16, 1.0);
  sHairCap.position.set(0, 0.014, -0.01);
  sHead.add(sHairCap);

  // Sunken dead milky eyes + dark eye rings + blood tears
  for (const sx of [-1, 1]) {
    const ring = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      mouthCavMat,
    );
    ring.scale.set(1.18, 0.86, 0.5);
    ring.position.set(sx * 0.039, 0.015, 0.098);
    sHead.add(ring);

    const dEye = new THREE.Mesh(
      new THREE.SphereGeometry(0.0135, 8, 8),
      deadEyeMat,
    );
    dEye.position.set(sx * 0.039, 0.015, 0.105);
    sHead.add(dEye);

    addBloodDrop(sHead, sx * 0.04, -0.005, 0.112, 0.0055, 0.068, bloodMat);
  }

  // Slack parted mouth leaking fresh blood
  const sMouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.026, 0.026),
    mouthCavMat,
  );
  sMouth.position.set(0, -0.056, 0.098);
  sHead.add(sMouth);
  addBloodDrop(sHead, -0.012, -0.072, 0.108, 0.007, 0.088, bloodMat);
  addBloodDrop(sHead, 0.018, -0.072, 0.106, 0.006, 0.075, bloodMat);

  // Jagged torn bloody neck stump with protruding spinal bone tip & dripping gore
  const neckStump = new THREE.Mesh(
    new THREE.CylinderGeometry(0.066, 0.082, 0.085, 10),
    bloodMat,
  );
  neckStump.position.set(0, -0.155, -0.01);
  sHead.add(neckStump);

  const spineStub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.013, 0.07, 7),
    boneMat,
  );
  spineStub.position.set(0, -0.205, -0.022);
  sHead.add(spineStub);

  addBloodDrop(sHead, -0.042, -0.19, 0.032, 0.01, 0.14, bloodMat);
  addBloodDrop(sHead, 0.036, -0.19, 0.024, 0.009, 0.12, bloodMat);
  addBloodDrop(sHead, 0.004, -0.215, 0.036, 0.011, 0.16, bloodMat);

  return severedHead;
}

// ============================================================================
// HUMANOID HORROR VILLAIN — ANATOMICALLY SCULPTED 3D HEAD & PBR SKIN SUITE
// Shared normalized UV landmark map (phiStart = -PI/2 -> u=0.5 front center,
// v=0 crown -> v=1 bottom of chin) so geometry and textures align precisely.
// ============================================================================

const VILLAIN_MARKS = {
  rx: 0.146,
  ry: 0.214,
  rz: 0.156,
  // Subtle deliberate left/right asymmetry (character's right = u < 0.5)
  eyeL: { u: 0.436, v: 0.456 },
  eyeR: { u: 0.566, v: 0.464 },
  browL: { u: 0.432, v: 0.394 },
  browR: { u: 0.568, v: 0.41 },
  cheekL: { u: 0.395, v: 0.556 },
  cheekR: { u: 0.61, v: 0.548 },
  hollowL: { u: 0.39, v: 0.642 },
  hollowR: { u: 0.614, v: 0.638 },
  noseBridgeTop: { u: 0.5, v: 0.445 },
  noseTip: { u: 0.504, v: 0.578 },
  mouthCenter: { u: 0.502, v: 0.706 },
  mouthL: { u: 0.412, v: 0.68 },
  mouthR: { u: 0.594, v: 0.692 },
};

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function mouthLineV(u: number): number {
  const { mouthL, mouthCenter, mouthR } = VILLAIN_MARKS;
  const du = Math.max(-1, Math.min(1, (u - mouthCenter.u) / 0.092));
  if (du < 0) {
    const t = -du;
    // Left corner curls subtly higher for a quiet crooked knowing grin
    return mouthCenter.v + (mouthL.v - mouthCenter.v) * Math.pow(t, 1.45);
  }
  const t = du;
  return mouthCenter.v + (mouthR.v - mouthCenter.v) * Math.pow(t, 1.55);
}

interface VillainFaceMaps {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/** Deterministic organic dried-crimson skin PBR maps aligned pixel-for-pixel to skull UVs */
function buildVillainFaceTextures(maxAnisotropy: number): VillainFaceMaps {
  const W = 512;
  const H = 512;
  const rand = seededRand(48271);

  const colorC = document.createElement('canvas');
  colorC.width = W;
  colorC.height = H;
  const cg = colorC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = W;
  bumpC.height = H;
  const bg = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = W;
  roughC.height = H;
  const rg = roughC.getContext('2d')!;

  // Base dried blood-red / deep burgundy biological skin
  cg.fillStyle = '#4e1615';
  cg.fillRect(0, 0, W, H);
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, W, H);
  // Mostly matte rough biological skin (high roughness = bright gray in Three.js roughnessMap)
  rg.fillStyle = '#d4d4d4';
  rg.fillRect(0, 0, W, H);

  // Broad organic crimson / dark-burgundy mottling (subsurface bruising & uneven tone)
  for (let i = 0; i < 680; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const rx = 10 + rand() * 38;
    const ry = 7 + rand() * 28;
    const rot = (rand() - 0.5) * Math.PI;
    const roll = rand();
    cg.fillStyle =
      roll < 0.34
        ? 'rgba(104, 24, 22, 0.16)'
        : roll < 0.68
          ? 'rgba(42, 8, 9, 0.22)'
          : 'rgba(132, 48, 38, 0.11)';
    cg.beginPath();
    cg.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    cg.fill();

    bg.fillStyle =
      roll < 0.5 ? 'rgba(155,155,155,0.08)' : 'rgba(92,92,92,0.09)';
    bg.beginPath();
    bg.ellipse(x, y, rx * 0.7, ry * 0.7, rot, 0, Math.PI * 2);
    bg.fill();
  }

  // Pale unhealthy sickly skin patches showing faintly beneath damaged dark crimson surface
  const palePatches: [number, number, number, number, number][] = [
    [0.495, 0.335, 0.068, 0.045, 0.28], // Forehead center
    [0.448, 0.305, 0.042, 0.03, 0.2], // Upper left brow boss
    [0.548, 0.352, 0.036, 0.025, 0.2], // Upper right forehead
    [0.402, 0.548, 0.034, 0.026, 0.26], // Left high cheekbone
    [0.605, 0.542, 0.031, 0.022, 0.22], // Right high cheekbone
    [0.502, 0.525, 0.015, 0.056, 0.28], // Narrow nose bridge ridge
    [0.504, 0.578, 0.02, 0.016, 0.24], // Nose tip worn thin skin
    [0.502, 0.815, 0.038, 0.032, 0.22], // Chin prominence
  ];
  for (const [pu, pv, prx, pry, pa] of palePatches) {
    const cx = pu * W;
    const cy = pv * H;
    const gr = cg.createRadialGradient(cx, cy, 1, cx, cy, prx * W);
    gr.addColorStop(0, `rgba(176, 134, 118, ${pa})`);
    gr.addColorStop(0.55, `rgba(132, 68, 56, ${pa * 0.55})`);
    gr.addColorStop(1, 'rgba(78, 22, 21, 0)');
    cg.fillStyle = gr;
    cg.beginPath();
    cg.ellipse(cx, cy, prx * W, pry * H, 0, 0, Math.PI * 2);
    cg.fill();

    // Slightly smoother thin skin on worn cheekbones/nose tip (never shiny plastic)
    const rr = rg.createRadialGradient(cx, cy, 1, cx, cy, prx * W * 0.9);
    rr.addColorStop(0, 'rgba(155, 155, 155, 0.35)');
    rr.addColorStop(1, 'rgba(212, 212, 212, 0)');
    rg.fillStyle = rr;
    rg.beginPath();
    rg.ellipse(cx, cy, prx * W, pry * H, 0, 0, Math.PI * 2);
    rg.fill();
  }

  // Dark bruised patches on temples, under cheekbones, back of skull, jaw sides
  const bruiseZones: [number, number, number, number, number][] = [
    [0.335, 0.425, 0.068, 0.095, 0.62], // Left temple hollow
    [0.665, 0.432, 0.068, 0.095, 0.6], // Right temple hollow
    [0.39, 0.642, 0.068, 0.088, 0.58], // Left gaunt cheek hollow
    [0.614, 0.638, 0.068, 0.088, 0.56], // Right gaunt cheek hollow
    [0.498, 0.415, 0.022, 0.028, 0.48], // Glabella frown shadow
    [0.34, 0.77, 0.075, 0.085, 0.45], // Left jaw angle shadow
    [0.66, 0.77, 0.075, 0.085, 0.45], // Right jaw angle shadow
    [0.18, 0.52, 0.16, 0.36, 0.48], // Back-left darkened cranium
    [0.82, 0.52, 0.16, 0.36, 0.48], // Back-right darkened cranium
    [0.5, 0.18, 0.28, 0.16, 0.44], // Crown darkened hairless scalp
  ];
  for (const [bu, bv, brx, bry, ba] of bruiseZones) {
    const cx = bu * W;
    const cy = bv * H;
    const rad = Math.max(brx * W, bry * H);
    const gr = cg.createRadialGradient(cx, cy, 2, cx, cy, rad);
    gr.addColorStop(0, `rgba(14, 4, 6, ${ba})`);
    gr.addColorStop(0.6, `rgba(28, 6, 8, ${ba * 0.5})`);
    gr.addColorStop(1, 'rgba(40, 8, 9, 0)');
    cg.fillStyle = gr;
    cg.beginPath();
    cg.ellipse(cx, cy, brx * W, bry * H, 0, 0, Math.PI * 2);
    cg.fill();
  }

  // Deep almost-black bruised eye sockets creating deeply sunken orbital illusion
  const drawSocketShadow = (eu: number, ev: number, skewY: number) => {
    const cx = eu * W;
    const cy = ev * H;
    const rx = 0.056 * W;
    const ry = 0.049 * H;
    const gr = cg.createRadialGradient(cx, cy + 2, 4, cx, cy + 3, rx);
    gr.addColorStop(0, 'rgba(5, 1, 2, 0.96)');
    gr.addColorStop(0.45, 'rgba(12, 2, 4, 0.9)');
    gr.addColorStop(0.75, 'rgba(34, 6, 8, 0.58)');
    gr.addColorStop(1, 'rgba(58, 12, 12, 0)');
    cg.fillStyle = gr;
    cg.beginPath();
    cg.ellipse(cx, cy + skewY * H, rx, ry, skewY * 4.5, 0, Math.PI * 2);
    cg.fill();

    // Dark recessed tear-trough bag directly underneath each lower lid
    cg.strokeStyle = 'rgba(12, 2, 3, 0.72)';
    cg.lineWidth = 4.5;
    cg.beginPath();
    cg.arc(cx, cy + 4, rx * 0.62, 0.18 * Math.PI, 0.82 * Math.PI);
    cg.stroke();

    bg.strokeStyle = 'rgba(26, 26, 26, 0.78)';
    bg.lineWidth = 5;
    bg.beginPath();
    bg.arc(cx, cy + 4, rx * 0.62, 0.18 * Math.PI, 0.82 * Math.PI);
    bg.stroke();

    // Deep crow's feet wrinkles radiating outward from eye corners
    const dir = eu < 0.5 ? -1 : 1;
    for (let k = -2; k <= 2; k++) {
      const ang = k * 0.24;
      const sx = cx + dir * rx * 0.58;
      const sy = cy + k * 4.5;
      const ex = sx + dir * (16 + Math.abs(k) * 2);
      const ey = sy + Math.sin(ang) * 14;
      cg.strokeStyle = 'rgba(18, 3, 4, 0.58)';
      cg.lineWidth = 1.4;
      cg.beginPath();
      cg.moveTo(sx, sy);
      cg.lineTo(ex, ey);
      cg.stroke();

      bg.strokeStyle = 'rgba(34, 34, 34, 0.68)';
      bg.lineWidth = 1.8;
      bg.beginPath();
      bg.moveTo(sx, sy);
      bg.lineTo(ex, ey);
      bg.stroke();
    }
  };
  drawSocketShadow(VILLAIN_MARKS.eyeL.u, VILLAIN_MARKS.eyeL.v, -0.004);
  drawSocketShadow(VILLAIN_MARKS.eyeR.u, VILLAIN_MARKS.eyeR.v, 0.005);

  // Nostril dark hollows & subtle nose-wing shadow creases
  for (const [nu, nv] of [
    [0.486, 0.598],
    [0.522, 0.601],
  ]) {
    const gr = cg.createRadialGradient(nu * W, nv * H, 1, nu * W, nv * H, 11);
    gr.addColorStop(0, 'rgba(6, 1, 2, 0.94)');
    gr.addColorStop(0.65, 'rgba(24, 4, 5, 0.52)');
    gr.addColorStop(1, 'rgba(40, 8, 8, 0)');
    cg.fillStyle = gr;
    cg.beginPath();
    cg.ellipse(nu * W, nv * H, 7, 9, nu < 0.5 ? -0.3 : 0.3, 0, Math.PI * 2);
    cg.fill();
  }

  // Deeply furrowed uneven forehead creases & angry frown lines between brows
  for (let i = 0; i < 4; i++) {
    const v = 0.282 + i * 0.026;
    const tilt = (i % 2 === 0 ? 1 : -1) * 3;
    const yL = (v - 0.006) * H + tilt;
    const yMid = (v + 0.014) * H;
    const yR = (v + 0.004) * H - tilt * 0.5;
    cg.strokeStyle = `rgba(18, 3, 4, ${0.46 + i * 0.1})`;
    cg.lineWidth = 1.6 + i * 0.5;
    cg.beginPath();
    cg.moveTo(0.4 * W, yL);
    cg.quadraticCurveTo(0.498 * W, yMid, 0.6 * W, yR);
    cg.stroke();

    bg.strokeStyle = `rgba(28, 28, 28, ${0.58 + i * 0.08})`;
    bg.lineWidth = 2.4 + i * 0.5;
    bg.beginPath();
    bg.moveTo(0.4 * W, yL);
    bg.quadraticCurveTo(0.498 * W, yMid, 0.6 * W, yR);
    bg.stroke();
  }
  // Vertical glabella frown grooves (creates cold hostile scowl)
  for (const [gu, tilt] of [
    [0.484, -0.01],
    [0.502, 0.002],
    [0.518, 0.012],
  ]) {
    cg.strokeStyle = 'rgba(14, 2, 3, 0.72)';
    cg.lineWidth = 2.2;
    cg.beginPath();
    cg.moveTo((gu + tilt * 0.4) * W, 0.365 * H);
    cg.lineTo(gu * W, 0.435 * H);
    cg.stroke();

    bg.strokeStyle = 'rgba(22, 22, 22, 0.78)';
    bg.lineWidth = 2.8;
    bg.beginPath();
    bg.moveTo((gu + tilt * 0.4) * W, 0.365 * H);
    bg.lineTo(gu * W, 0.435 * H);
    bg.stroke();
  }

  // Deep sparse dark brow hairs along asymmetrical lowered ridges
  const drawBrow = (uStart: number, vStart: number, uEnd: number, vEnd: number) => {
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      const bx = (uStart + (uEnd - uStart) * t) * W;
      const by = (vStart + (vEnd - vStart) * t - Math.sin(t * Math.PI) * 0.008) * H;
      const len = 5 + rand() * 5;
      cg.strokeStyle = `rgba(14, 5, 5, ${0.42 + rand() * 0.35})`;
      cg.lineWidth = 1 + rand() * 1.1;
      cg.beginPath();
      cg.moveTo(bx, by + (rand() - 0.5) * 4);
      cg.lineTo(bx + (uEnd > uStart ? 4 : -4), by - len * 0.65);
      cg.stroke();
    }
  };
  drawBrow(0.478, 0.412, 0.39, 0.392);
  drawBrow(0.522, 0.426, 0.614, 0.408);

  // Subtle deeply carved nasolabial smile folds curving around wide crooked grin
  const drawFold = (pts: [number, number][]) => {
    cg.strokeStyle = 'rgba(16, 3, 4, 0.72)';
    cg.lineWidth = 2.6;
    cg.beginPath();
    cg.moveTo(pts[0][0] * W, pts[0][1] * H);
    cg.quadraticCurveTo(pts[1][0] * W, pts[1][1] * H, pts[2][0] * W, pts[2][1] * H);
    cg.stroke();

    bg.strokeStyle = 'rgba(26, 26, 26, 0.75)';
    bg.lineWidth = 3.2;
    bg.beginPath();
    bg.moveTo(pts[0][0] * W, pts[0][1] * H);
    cg.quadraticCurveTo(pts[1][0] * W, pts[1][1] * H, pts[2][0] * W, pts[2][1] * H);
    bg.stroke();
  };
  drawFold([
    [0.474, 0.588],
    [0.414, 0.634],
    [0.398, 0.706],
  ]);
  drawFold([
    [0.532, 0.59],
    [0.592, 0.638],
    [0.608, 0.714],
  ]);

  // Subtle old healed scars & fine cracked skin damage (NOT glowing lava)
  const scars: [number, number, number, number][] = [
    [0.412, 0.292, 0.456, 0.368], // Old diagonal forehead scar
    [0.606, 0.525, 0.578, 0.612], // Thin cheek scar cutting cheekbone
    [0.455, 0.745, 0.432, 0.808], // Small chin scar
  ];
  for (const [x1, y1, x2, y2] of scars) {
    cg.strokeStyle = 'rgba(148, 92, 82, 0.42)';
    cg.lineWidth = 2.6;
    cg.beginPath();
    cg.moveTo(x1 * W, y1 * H);
    cg.lineTo(x2 * W, y2 * H);
    cg.stroke();
    cg.strokeStyle = 'rgba(28, 6, 7, 0.58)';
    cg.lineWidth = 1.0;
    cg.beginPath();
    cg.moveTo(x1 * W + 1.5, y1 * H);
    cg.lineTo(x2 * W + 1.5, y2 * H);
    cg.stroke();

    bg.strokeStyle = 'rgba(42, 42, 42, 0.65)';
    bg.lineWidth = 2.2;
    bg.beginPath();
    bg.moveTo(x1 * W, y1 * H);
    bg.lineTo(x2 * W, y2 * H);
    bg.stroke();
  }

  // Fine organic dried-blood skin cracks & dark subdermal capillaries
  for (let i = 0; i < 42; i++) {
    let cx = (0.28 + rand() * 0.44) * W;
    let cy = (0.18 + rand() * 0.68) * H;
    const isCrack = i < 20;
    cg.strokeStyle = isCrack
      ? 'rgba(18, 3, 4, 0.42)'
      : 'rgba(32, 4, 8, 0.28)';
    cg.lineWidth = isCrack ? 0.9 + rand() * 0.8 : 0.7 + rand() * 0.6;
    cg.beginPath();
    cg.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (rand() - 0.5) * 26;
      cy += (rand() - 0.5) * 22;
      cg.lineTo(cx, cy);
    }
    cg.stroke();
    if (isCrack) {
      bg.strokeStyle = 'rgba(48, 48, 48, 0.52)';
      bg.lineWidth = 1.2;
      bg.stroke();
    }
  }

  // Wide, thin-lipped, dark damaged cracked mouth line (crooked knowing smile)
  cg.strokeStyle = 'rgba(42, 7, 10, 0.92)';
  cg.lineWidth = 8;
  cg.lineCap = 'round';
  cg.beginPath();
  for (let i = 0; i <= 32; i++) {
    const u = VILLAIN_MARKS.mouthL.u - 0.004 + (i / 32) * (VILLAIN_MARKS.mouthR.u - VILLAIN_MARKS.mouthL.u + 0.008);
    const v = mouthLineV(u);
    if (i === 0) cg.moveTo(u * W, v * H);
    else cg.lineTo(u * W, v * H);
  }
  cg.stroke();

  // Dark lip seam + vertical dried-lip cracks
  cg.strokeStyle = 'rgba(8, 1, 2, 0.96)';
  cg.lineWidth = 2.8;
  cg.stroke();
  for (let i = 0; i < 18; i++) {
    const u = 0.42 + rand() * 0.165;
    const mv = mouthLineV(u) * H;
    cg.strokeStyle = 'rgba(12, 2, 3, 0.68)';
    cg.lineWidth = 0.9;
    cg.beginPath();
    cg.moveTo(u * W, mv - 5 - rand() * 3);
    cg.lineTo(u * W + (rand() - 0.5) * 2, mv + 5 + rand() * 3);
    cg.stroke();
  }

  // Fine retro PS2/early-2000s organic skin grain / pores
  const grain = cg.getImageData(0, 0, W, H);
  const bGrain = bg.getImageData(0, 0, W, H);
  const gd = grain.data;
  const bd = bGrain.data;
  for (let i = 0; i < gd.length; i += 4) {
    const n = (rand() - 0.5) * 18;
    gd[i] = Math.max(0, Math.min(255, gd[i] + n));
    gd[i + 1] = Math.max(0, Math.min(255, gd[i + 1] + n * 0.72));
    gd[i + 2] = Math.max(0, Math.min(255, gd[i + 2] + n * 0.68));

    const bn = (rand() - 0.5) * 28;
    bd[i] = Math.max(0, Math.min(255, bd[i] + bn));
    bd[i + 1] = bd[i];
    bd[i + 2] = bd[i];
  }
  cg.putImageData(grain, 0, 0);
  bg.putImageData(bGrain, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorC);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);

  return { colorMap, bumpMap, roughnessMap };
}

/** Seamless dark matte organic bone texture for secondary asymmetrical horns */
function buildVillainBoneTex(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const rand = seededRand(91243);
  g.fillStyle = '#251c18';
  g.fillRect(0, 0, 256, 256);
  // Subtle organic bone ridges & age striations
  for (let y = 0; y < 256; y += 5) {
    const shade = 26 + Math.round(rand() * 24);
    g.fillStyle = `rgba(${shade + 12}, ${shade + 4}, ${shade - 2}, 0.45)`;
    g.fillRect(0, y, 256, 2 + rand() * 2);
  }
  for (let x = 0; x < 256; x += 6) {
    g.strokeStyle =
      rand() < 0.5 ? 'rgba(12, 8, 6, 0.35)' : 'rgba(66, 52, 42, 0.22)';
    g.lineWidth = 1 + rand() * 1.4;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + (rand() - 0.5) * 14, 256);
    g.stroke();
  }
  // Dried crimson staining around bone base (v near 0)
  const stain = g.createLinearGradient(0, 0, 0, 120);
  stain.addColorStop(0, 'rgba(68, 14, 12, 0.72)');
  stain.addColorStop(1, 'rgba(37, 28, 24, 0)');
  g.fillStyle = stain;
  g.fillRect(0, 0, 256, 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/** Matching mottled dark-crimson organic skin texture for the elongated humanoid neck */
function buildVillainNeckTex(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const rand = seededRand(61717);
  g.fillStyle = '#461313';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 360; i++) {
    const r = rand();
    g.fillStyle =
      r < 0.4
        ? 'rgba(24, 5, 6, 0.28)'
        : r < 0.75
          ? 'rgba(88, 22, 20, 0.2)'
          : 'rgba(130, 62, 52, 0.12)';
    g.beginPath();
    g.ellipse(rand() * 256, rand() * 256, 5 + rand() * 22, 10 + rand() * 34, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Horizontal neck crease folds
  for (let y = 32; y < 230; y += 34) {
    g.strokeStyle = 'rgba(16, 3, 4, 0.48)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(0, y);
    g.quadraticCurveTo(128, y + 8, 256, y);
    g.stroke();
  }
  // Dark shadow under the jaw
  const jawShade = g.createLinearGradient(0, 0, 0, 96);
  jawShade.addColorStop(0, 'rgba(10, 2, 3, 0.72)');
  jawShade.addColorStop(1, 'rgba(10, 2, 3, 0)');
  g.fillStyle = jawShade;
  g.fillRect(0, 0, 256, 96);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/**
 * Anatomically sculpted elongated humanoid villain skull.
 * Uses phiStart = -PI/2 so u = 0.5 is exact front (+Z), u = 0/1 hidden at rear center.
 */
function sculptVillainHeadGeo(): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 64, 48, -Math.PI / 2, Math.PI * 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const { rx, ry, rz, eyeL, eyeR, browL, browR, cheekL, cheekR, hollowL, hollowR } =
    VILLAIN_MARKS;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 around skull (0.5 = front +Z)
    const v = 1 - uv.getY(i); // 0 = crown, 1 = bottom
    const x0 = pos.getX(i);
    const y0 = pos.getY(i);
    const z0 = pos.getZ(i);

    let x = x0 * rx;
    let y = y0 * ry;
    let z = z0 * rz;

    // Subtle full elongated occipital cranium (real human skull depth from side profile)
    if (z0 < 0 && y0 > -0.15) {
      z -= Math.pow(-z0, 1.35) * 0.032 * smoothstep(-0.15, 0.45, y0);
      y += Math.pow(-z0, 1.6) * 0.014 * smoothstep(0.0, 0.7, y0);
    }

    // Pronounced, slightly narrow, subtly uneven human forehead
    const foreheadZone = smoothstep(0.08, 0.78, y0) * smoothstep(-0.2, 0.85, z0);
    z += foreheadZone * 0.018;
    // Slight disturbing cranial asymmetry (right crown faintly higher/bulging)
    x += foreheadZone * 0.004 * smoothstep(0.1, 0.7, x0);
    y += foreheadZone * (0.007 * gauss2(u - 0.56, v - 0.25, 0.12, 0.1));
    x *= 1 - smoothstep(0.28, 0.92, y0) * 0.085;

    // Narrow elongated lower face tapering cleanly down toward jawline & chin
    if (y0 < 0.05) {
      const k = smoothstep(0.05, -0.88, y0);
      x *= 1 - k * 0.34;
      if (z0 > 0) {
        // Taper front-side volume gently into narrow pointed sinister chin
        x *= 1 - k * 0.09 * z0;
        // Chin protrusion forward & slightly elongated downward
        z += gauss2(u - 0.502, v - 0.825, 0.068, 0.068) * 0.032;
        y -= gauss2(u - 0.502, v - 0.84, 0.075, 0.065) * 0.014;
      } else {
        // Tuck underside of skull cleanly inward where thick neck attaches
        z += k * 0.036;
      }
    }

    // Front facial sculpting (applied strictly on forward-facing surface)
    const front = smoothstep(0.05, 0.55, z0);
    if (front > 0) {
      // Heavy uneven supraorbital brow ridges overhanging recessed eye sockets
      const bRidgeL = gauss2(u - browL.u, v - browL.v, 0.058, 0.028);
      const bRidgeR = gauss2(u - browR.u, v - browR.v, 0.058, 0.026);
      z += (bRidgeL * 0.026 + bRidgeR * 0.028) * front;
      // Central angry glabella furrow cleft
      z -= gauss2(u - 0.5, v - 0.405, 0.018, 0.03) * 0.012 * front;

      // Deeply recessed asymmetrical orbital eye sockets
      const sockL = gauss2(u - eyeL.u, v - eyeL.v, 0.044, 0.037);
      const sockR = gauss2(u - eyeR.u, v - eyeR.v, 0.043, 0.036);
      z -= (sockL * 0.037 + sockR * 0.036) * front;

      // Subtle infraorbital rim directly under eye sockets
      z += gauss2(u - eyeL.u, v - (eyeL.v + 0.048), 0.046, 0.016) * 0.01 * front;
      z += gauss2(u - eyeR.u, v - (eyeR.v + 0.048), 0.046, 0.016) * 0.01 * front;

      // Prominent high zygomatic cheekbones casting harsh shadows underneath
      const ckL = gauss2(u - cheekL.u, v - cheekL.v, 0.048, 0.038);
      const ckR = gauss2(u - cheekR.u, v - cheekR.v, 0.048, 0.038);
      z += (ckL * 0.022 + ckR * 0.024) * front;
      x += (-ckL * 0.012 + ckR * 0.013) * front;

      // Gaunt sunken buccal cheek hollows below cheekbones
      const hlL = gauss2(u - hollowL.u, v - hollowL.v, 0.048, 0.048);
      const hlR = gauss2(u - hollowR.u, v - hollowR.v, 0.048, 0.048);
      z -= (hlL * 0.02 + hlR * 0.019) * front;
      x += (hlL * 0.014 - hlR * 0.013) * front;

      // Slightly sunken hollow temples beside forehead
      const tmL = gauss2(u - 0.34, v - 0.42, 0.035, 0.065);
      const tmR = gauss2(u - 0.66, v - 0.428, 0.035, 0.065);
      x += (tmL * 0.009 - tmR * 0.009) * front;

      // Narrow, elongated, slightly crooked human nose (visible bridge, tip, nostrils)
      const bridgeMask =
        smoothstep(0.415, 0.46, v) * smoothstep(0.615, 0.56, v);
      const nCenter = 0.5 + smoothstep(0.45, 0.58, v) * 0.004; // slight unsettling tilt
      const nBridge = gauss2(u - nCenter, 0, 0.024, 1) * bridgeMask;
      const nTip = gauss2(u - 0.504, v - 0.575, 0.025, 0.024);
      const nWingL = gauss2(u - 0.478, v - 0.588, 0.018, 0.018);
      const nWingR = gauss2(u - 0.53, v - 0.59, 0.018, 0.018);
      z += (nBridge * 0.028 + nTip * 0.032 + (nWingL + nWingR) * 0.015) * front;
      y -= nTip * 0.008 * front;

      // Subtle nostril recesses on underside of wings
      z -= (gauss2(u - 0.486, v - 0.598, 0.011, 0.01) + gauss2(u - 0.522, v - 0.601, 0.011, 0.01)) * 0.009 * front;

      // Nasolabial smile fold indentation running from nose wings to mouth corners
      const foldL = gauss2(u - (0.465 - smoothstep(0.58, 0.7, v) * 0.065), v - 0.648, 0.014, 0.056);
      const foldR = gauss2(u - (0.542 + smoothstep(0.58, 0.7, v) * 0.065), v - 0.652, 0.014, 0.056);
      z -= (foldL + foldR) * 0.009 * front;

      // Subtle wide thin-lipped mouth cleft along crooked grin line
      if (u > 0.395 && u < 0.61) {
        const mv = mouthLineV(u);
        const cornerFade =
          smoothstep(0.395, 0.422, u) * smoothstep(0.61, 0.585, u);
        const slit = Math.exp(-Math.pow((v - mv) / 0.013, 2)) * cornerFade;
        const upLip = Math.exp(-Math.pow((v - (mv - 0.022)) / 0.016, 2)) * cornerFade;
        const loLip = Math.exp(-Math.pow((v - (mv + 0.024)) / 0.017, 2)) * cornerFade;
        z += (upLip * 0.008 + loLip * 0.007 - slit * 0.018) * front;
      }

      // Subtle defined jaw angle / masseter tension
      const jawL = gauss2(u - 0.365, v - 0.755, 0.04, 0.04);
      const jawR = gauss2(u - 0.635, v - 0.76, 0.04, 0.04);
      x += (-jawL * 0.008 + jawR * 0.009) * front;
    }

    // Subtle overall sinister jaw shift to one side for uncanny asymmetry
    if (y0 < -0.25) {
      x += smoothstep(-0.25, -0.9, y0) * 0.0038;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Articulated lower jaw & chin matching the upper skull seamlessly when closed */
function sculptVillainJawGeo(pivotY: number, pivotZ: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 40, 26, -Math.PI / 2, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const { rx, ry, rz } = VILLAIN_MARKS;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const v = 1 - uv.getY(i); // maps cleanly to lower face UVs ~0.62..1.0
    const x0 = pos.getX(i);
    const y0 = pos.getY(i);
    const z0 = pos.getZ(i);

    let x = x0 * (rx * 0.94);
    let y = y0 * (ry * 0.99);
    let z = z0 * (rz * 0.97);

    const k = smoothstep(0.05, -0.88, y0);
    x *= 1 - k * 0.35;
    if (z0 > 0) {
      x *= 1 - k * 0.09 * z0;
      z += gauss2(u - 0.502, v - 0.825, 0.068, 0.068) * 0.031;
      y -= gauss2(u - 0.502, v - 0.84, 0.075, 0.065) * 0.013;
      // Pull upper rim inward right under the upper lip slit
      const rim = smoothstep(0.76, 0.69, v);
      z -= rim * 0.014;
    } else {
      z += k * 0.04;
    }
    x += smoothstep(-0.25, -0.9, y0) * 0.0038;

    pos.setXYZ(i, x, y - pivotY, z - pivotZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Deeply sunken, narrow, asymmetrical human-like horror eye with dark bruised
 * eyelids, muted sclera, small intensely focused pupil, and subtle dim crimson glint.
 */
function buildVillainEye(
  side: -1 | 1,
  skinMat: THREE.Material,
  darkBruiseMat: THREE.Material,
): {
  socket: THREE.Group;
  eyeball: THREE.Group;
  tex: THREE.CanvasTexture;
} {
  const socket = new THREE.Group();
  const radius = 0.0175;

  // Custom low-intensity human-like iris texture: muted dark sclera, dim reddish-orange iris, tiny focused pupil
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const rand = seededRand(side < 0 ? 1117 : 2239);

  // Dark blood-tinted muted off-white sclera (never pure white or glowing)
  const scleraGrad = g.createRadialGradient(128, 128, 22, 128, 128, 128);
  scleraGrad.addColorStop(0, '#a68c82');
  scleraGrad.addColorStop(0.55, '#866960');
  scleraGrad.addColorStop(0.85, '#462220');
  scleraGrad.addColorStop(1, '#1a0707');
  g.fillStyle = scleraGrad;
  g.fillRect(0, 0, 256, 256);

  // Fine dark bloodshot capillaries creeping toward the iris
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    g.strokeStyle = `rgba(92, 14, 14, ${0.32 + rand() * 0.35})`;
    g.lineWidth = 0.8 + rand() * 1.1;
    g.beginPath();
    g.moveTo(128 + Math.cos(ang) * 116, 128 + Math.sin(ang) * 116);
    g.quadraticCurveTo(
      128 + Math.cos(ang + 0.14) * 74,
      128 + Math.sin(ang + 0.14) * 74,
      128 + Math.cos(ang) * 44,
      128 + Math.sin(ang) * 44,
    );
    g.stroke();
  }

  // Natural dark limbal ring + dim unnatural reddish-orange iris (NO bright headlight circle!)
  const irisR = 40;
  const irisG = g.createRadialGradient(128, 128, 6, 128, 128, irisR);
  irisG.addColorStop(0, '#090101');
  irisG.addColorStop(0.26, '#8f2c12');
  irisG.addColorStop(0.58, '#69190a');
  irisG.addColorStop(0.84, '#360904');
  irisG.addColorStop(1, '#140302');
  g.fillStyle = irisG;
  g.beginPath();
  g.arc(128, 128, irisR, 0, Math.PI * 2);
  g.fill();

  // Organic radial iris striations
  for (let i = 0; i < 54; i++) {
    const ang = (i / 54) * Math.PI * 2;
    g.strokeStyle =
      i % 3 === 0 ? 'rgba(182, 74, 28, 0.35)' : 'rgba(26, 4, 2, 0.4)';
    g.lineWidth = 1.0;
    g.beginPath();
    g.moveTo(128 + Math.cos(ang) * 11, 128 + Math.sin(ang) * 11);
    g.lineTo(128 + Math.cos(ang) * (irisR - 2), 128 + Math.sin(ang) * (irisR - 2));
    g.stroke();
  }

  // Small intensely focused pitch-black pupil
  g.fillStyle = '#030101';
  g.beginPath();
  g.arc(128, 128, 9.5, 0, Math.PI * 2);
  g.fill();

  // Restrained corneal pinpoint catchlight (intelligent, watching stare)
  g.fillStyle = 'rgba(235, 195, 165, 0.48)';
  g.beginPath();
  g.ellipse(121, 118, 3.8, 2.8, -0.35, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const eyeMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.14,
    metalness: 0.08,
    emissive: 0x521208,
    emissiveIntensity: 0.24, // Very subtle, restrained unnatural glint — NOT glowing headlights
  });

  const eyeball = new THREE.Group();
  const sphereGeo = makePlanarEyeGeo(radius);
  const ball = new THREE.Mesh(sphereGeo, eyeMat);
  eyeball.add(ball);
  socket.add(eyeball);

  // Dark inner orbital recess backing frame so zero gaps show behind eyelids
  const recess = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.15, radius * 0.42, 8, 16),
    darkBruiseMat,
  );
  recess.scale.set(1.22, 0.78, 0.55);
  recess.position.z = -0.002;
  socket.add(recess);

  // Narrow, partially lowered heavy upper eyelid (right eye slightly lower for sinister asymmetry)
  const upperLidGeo = new THREE.SphereGeometry(
    radius * 1.12,
    18,
    12,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5,
  );
  const upperLid = new THREE.Mesh(upperLidGeo, skinMat);
  upperLid.scale.set(1.18, 0.88, 1.08);
  upperLid.rotation.x = side < 0 ? 0.34 : 0.44;
  upperLid.rotation.z = side < 0 ? -0.1 : 0.14;
  upperLid.position.set(0, 0.003, 0.002);
  socket.add(upperLid);

  // Tight strained lower eyelid hood creating cold narrow squint
  const lowerLidGeo = new THREE.SphereGeometry(
    radius * 1.1,
    16,
    10,
    0,
    Math.PI * 2,
    Math.PI * 0.55,
    Math.PI * 0.45,
  );
  const lowerLid = new THREE.Mesh(lowerLidGeo, darkBruiseMat);
  lowerLid.scale.set(1.16, 0.82, 1.04);
  lowerLid.rotation.x = -0.22;
  lowerLid.rotation.z = side < 0 ? 0.05 : -0.08;
  lowerLid.position.set(0, -0.0025, 0.002);
  socket.add(lowerLid);

  return { socket, eyeball, tex };
}

/** Organic ribbed asymmetrical bone horn emerging naturally behind the temple */
function buildVillainHorn(
  pts: [number, number, number][],
  rBase: number,
  rTip: number,
  boneMat: THREE.Material,
  skinMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(
    pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
  const tubSegs = 20;
  const radSegs = 10;
  const geo = new THREE.TubeGeometry(curve, tubSegs, 1, radSegs, false);
  const pos = geo.attributes.position;
  const rings = tubSegs + 1;
  for (let i = 0; i < rings; i++) {
    const t = i / tubSegs;
    const center = curve.getPointAt(t);
    // Subtle organic growth ring ribbing along horn shaft (NOT smooth plastic cone)
    const rib = 1 + Math.sin(t * Math.PI * 13) * 0.075 * (1 - t * 0.7);
    const rad = (rBase * Math.pow(1 - t, 1.25) + rTip * t) * rib;
    for (let j = 0; j <= radSegs; j++) {
      const idx = i * (radSegs + 1) + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(
        idx,
        center.x + vx * rad,
        center.y + vy * rad,
        center.z + vz * rad,
      );
    }
  }
  geo.computeVertexNormals();
  const horn = new THREE.Mesh(geo, boneMat);
  horn.castShadow = true;
  group.add(horn);

  // Subtle flesh/skin collar blending horn base cleanly into skull bone
  const basePt = pts[0];
  const nextPt = pts[1];
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(rBase * 0.92, rBase * 0.28, 7, 14),
    skinMat,
  );
  collar.position.set(basePt[0], basePt[1], basePt[2]);
  collar.lookAt(nextPt[0], nextPt[1], nextPt[2]);
  group.add(collar);

  return group;
}


export function createMrRedFace(maxAnisotropy = 4): RedFaceRig {
  return buildUncannyVillain(maxAnisotropy, createSeveredHeadProp, createDisposer);
}

// Legacy helper retained below unused for reference safety; not invoked.
function _legacyMrRedFaceUnused(maxAnisotropy = 4): RedFaceRig {
  const root = new THREE.Group();
  root.scale.setScalar(1.06); // Towering ~2.52m silhouette, clears 2.8m apartment ceiling
  const hips = new THREE.Group();
  hips.position.y = 1.15;
  root.add(hips);

  const skinTex = makeCharTexture('redface_skin', maxAnisotropy);
  const suitTex = makeCharTexture('redface_suit', maxAnisotropy);
  const eyeTex = makeIrisTexture('#b50e0e', true);

  const skinMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: 0.3,
    metalness: 0.08,
    emissive: 0x3b0404,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    map: suitTex,
    roughness: 0.78,
    metalness: 0.04,
  });
  const coatClothMat = new THREE.MeshStandardMaterial({
    color: 0x100b0e,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const darkPantMat = new THREE.MeshStandardMaterial({
    color: 0x0e080a,
    roughness: 0.84,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x090404,
    roughness: 0.28,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    color: 0x1e110d,
    roughness: 0.55,
  });
  const buckleMat = new THREE.MeshStandardMaterial({
    color: 0x6f5a33,
    roughness: 0.35,
    metalness: 0.7,
  });
  const bloodMat = new THREE.MeshStandardMaterial({
    color: 0x820505,
    emissive: 0x300202,
    roughness: 0.1,
    metalness: 0.16,
  });
  const meatMat = new THREE.MeshStandardMaterial({
    color: 0x5c0608,
    emissive: 0x1e0102,
    roughness: 0.28,
    metalness: 0.08,
  });
  const heartMat = new THREE.MeshStandardMaterial({
    color: 0x6e0409,
    emissive: 0x3b0204,
    emissiveIntensity: 0.9,
    roughness: 0.12,
    metalness: 0.18,
  });
  const visceraMat = new THREE.MeshStandardMaterial({
    color: 0x6a1518,
    emissive: 0x240304,
    roughness: 0.14,
    metalness: 0.12,
  });
  const gumMat = new THREE.MeshStandardMaterial({
    color: 0x560707,
    roughness: 0.25,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xcab693,
    roughness: 0.36,
    metalness: 0.04,
  });
  const nailMat = new THREE.MeshStandardMaterial({
    color: 0x3b0404,
    roughness: 0.18,
    metalness: 0.24,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    map: eyeTex,
    emissive: 0x5e0a0a,
    emissiveIntensity: 0.85,
    roughness: 0.08,
  });
  const mouthCavMat = new THREE.MeshBasicMaterial({ color: 0x050000 });
  const toothMat = new THREE.MeshStandardMaterial({
    color: 0xd0bf98,
    roughness: 0.28,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0x4d0404,
    roughness: 0.24,
  });

  // Helper: curved organic bone segment (ribs, spine spikes, clavicles, elbow spurs)
  const makeCurvedBone = (
    pts: [number, number, number][],
    rStart: number,
    rEnd: number,
    mat: THREE.Material = boneMat,
    tubularSegs = 9,
    radialSegs = 6,
  ): THREE.Mesh => {
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    );
    const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
    const pos = geo.attributes.position;
    const rings = tubularSegs + 1;
    const stride = radialSegs + 1;
    for (let i = 0; i < rings; i++) {
      const t = i / tubularSegs;
      const rad = THREE.MathUtils.lerp(rStart, rEnd, t);
      const center = curve.getPointAt(t);
      for (let j = 0; j < stride; j++) {
        const idx = i * stride + j;
        pos.setXYZ(
          idx,
          center.x + (pos.getX(idx) - center.x) * rad,
          center.y + (pos.getY(idx) - center.y) * rad,
          center.z + (pos.getZ(idx) - center.z) * rad,
        );
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  };

  // Helper: jagged hanging shredded funeral coat strip (DoubleSide)
  const makeTatteredStrip = (
    topW: number,
    botW: number,
    len: number,
    curveOut: number,
    twist: number,
    mat: THREE.Material,
  ): THREE.Mesh => {
    const geo = new THREE.PlaneGeometry(topW, len, 2, 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i); // +len/2 top -> -len/2 bottom
      const t = (len / 2 - y) / len; // 0 top -> 1 bottom
      const wScale = THREE.MathUtils.lerp(1, botW / Math.max(0.01, topW), t);
      const jag = t > 0.72 ? Math.sin(pos.getX(i) * 45) * 0.032 * t : 0;
      const x = pos.getX(i) * wScale + Math.sin(t * Math.PI) * twist * 0.04;
      const z = t * t * curveOut + Math.sin(t * 7 + twist * 4) * 0.012;
      pos.setXYZ(i, x, y - len / 2 + jag, z);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  };

  // Emaciated distorted pelvis with rotting leather belt
  const pelvis = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 14, 10),
    darkPantMat,
  );
  pelvis.scale.set(1.16, 0.72, 0.8);
  hips.add(pelvis);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.17, 0.055, 16),
    beltMat,
  );
  belt.scale.set(1.16, 1, 0.84);
  belt.position.y = 0.068;
  hips.add(belt);

  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.072, 0.058, 0.025),
    buckleMat,
  );
  buckle.position.set(0, 0.068, 0.145);
  hips.add(buckle);

  // Massively hunched broad spine & gaunt emaciated torso
  const spine = new THREE.Group();
  spine.rotation.x = 0.2;
  hips.add(spine);

  const torso = new THREE.Mesh(
    sculptTorsoGeo({
      rTop: 0.235,
      rBot: 0.145,
      h: 0.84,
      shoulderSpread: 0.56,
      depthScale: 0.8,
      foldAmp: 0.011,
    }),
    suitMat,
  );
  torso.position.y = 0.42;
  torso.castShadow = true;
  spine.add(torso);

  // ---- GROTESQUE OPEN RIPPED-APART CHEST CAVITY ----
  const cavityBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 12),
    mouthCavMat,
  );
  cavityBack.scale.set(0.84, 1.52, 0.26);
  cavityBack.position.set(0, 0.5, 0.162);
  spine.add(cavityBack);

  // Raw jagged crimson meat border ringing the open chest hole
  const meatRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.122, 0.026, 7, 18),
    meatMat,
  );
  meatRim.scale.set(0.92, 1.62, 0.72);
  meatRim.position.set(0, 0.5, 0.184);
  spine.add(meatRim);

  // Visible pulsing dark-crimson heart suspended inside the open ribcage
  const heart = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 12, 10),
    heartMat,
  );
  heart.scale.set(0.88, 1.24, 0.85);
  heart.position.set(0.018, 0.535, 0.192);
  heart.rotation.z = -0.28;
  spine.add(heart);

  // Major dark arteries connecting heart into upper chest cavity
  spine.add(
    makeCurvedBone(
      [
        [0.018, 0.575, 0.188],
        [0.004, 0.635, 0.182],
        [-0.022, 0.685, 0.168],
      ],
      0.016,
      0.009,
      bloodMat,
    ),
  );
  spine.add(
    makeCurvedBone(
      [
        [0.032, 0.57, 0.19],
        [0.055, 0.625, 0.18],
        [0.072, 0.675, 0.164],
      ],
      0.012,
      0.007,
      visceraMat,
    ),
  );

  // Subtle internal arterial PointLight so exposed ribs & beating heart gleam in darkness
  const chestGlow = new THREE.PointLight(0xd81010, 0.85, 1.45, 1.75);
  chestGlow.position.set(0, 0.52, 0.34);
  spine.add(chestGlow);

  // Split fractured sternum bone at center top & bottom of cavity
  spine.add(
    makeCurvedBone(
      [
        [0, 0.71, 0.195],
        [-0.008, 0.65, 0.218],
        [0.006, 0.605, 0.224],
      ],
      0.019,
      0.012,
      boneMat,
    ),
  );

  // 5 pairs of curved pale exposed ribs wrapping around the open chest cavity
  for (let ri = 0; ri < 5; ri++) {
    const ry = 0.635 - ri * 0.068;
    const rw = 0.128 - Math.abs(ri - 1.5) * 0.012;
    for (const sx of [-1, 1]) {
      const broken = (ri === 1 && sx === 1) || (ri === 2 && sx === -1);
      const ribEndX = broken ? sx * 0.055 : sx * (0.022 + ri * 0.006);
      const ribEndZ = broken ? 0.258 : 0.216 - ri * 0.005;
      const ribEndY = broken ? ry + 0.016 : ry - 0.018;
      spine.add(
        makeCurvedBone(
          [
            [sx * (rw + 0.022), ry + 0.012, 0.132],
            [sx * (rw * 0.92), ry + 0.004, 0.198],
            [ribEndX, ribEndY, ribEndZ],
          ],
          0.014,
          broken ? 0.006 : 0.0095,
          boneMat,
        ),
      );
      if (broken) {
        // Wet bloody tip on snapped protruding rib
        const tipBlood = new THREE.Mesh(
          new THREE.SphereGeometry(0.012, 6, 6),
          bloodMat,
        );
        tipBlood.position.set(ribEndX, ribEndY, ribEndZ);
        spine.add(tipBlood);
      }
    }
  }

  // Stretched glistening crimson sinew fibers webbing across the torn ribs
  for (let fi = 0; fi < 6; fi++) {
    const fy = 0.6 - fi * 0.055;
    const sx = fi % 2 === 0 ? -1 : 1;
    spine.add(
      makeCurvedBone(
        [
          [sx * 0.095, fy + 0.012, 0.204],
          [0, fy - 0.014, 0.212],
          [-sx * 0.088, fy + 0.006, 0.202],
        ],
        0.0048,
        0.0032,
        bloodMat,
      ),
    );
  }

  // Torn sculpted funeral coat lapels framing the open ribcage
  for (const sx of [-1, 1]) {
    const lapel = makeTatteredStrip(0.085, 0.135, 0.56, 0.035, sx * 0.85, coatClothMat);
    lapel.position.set(sx * 0.135, 0.72, 0.184);
    lapel.rotation.set(0.04, sx * 0.36, sx * -0.14);
    spine.add(lapel);

    // Jagged bloody shoulder mantle flapping wide to widen silhouette
    const mantle = makeTatteredStrip(0.16, 0.22, 0.22, 0.08, sx * 0.5, coatClothMat);
    mantle.position.set(sx * 0.275, 0.77, -0.02);
    mantle.rotation.set(0.28, sx * 0.48, sx * -0.68);
    spine.add(mantle);

    // Sharp exposed clavicle bone bursting through torn bloody shoulder
    spine.add(
      makeCurvedBone(
        [
          [sx * 0.055, 0.74, 0.172],
          [sx * 0.15, 0.77, 0.146],
          [sx * 0.245, 0.785, 0.06],
        ],
        0.016,
        0.01,
        boneMat,
      ),
    );
    // Wet raw deltoid tear peeking through ripped shoulder seam
    const shWound = new THREE.Mesh(
      new THREE.SphereGeometry(0.072, 10, 8),
      skinMat,
    );
    shWound.scale.set(1.15, 0.72, 0.9);
    shWound.position.set(sx * 0.255, 0.745, 0.02);
    spine.add(shWound);
  }

  // Heavy dripping gore spilling straight out of the open chest cavity
  addBloodDrop(spine, 0.022, 0.35, 0.205, 0.013, 0.145, bloodMat);
  addBloodDrop(spine, -0.048, 0.36, 0.2, 0.01, 0.12, bloodMat);
  addBloodDrop(spine, 0.068, 0.38, 0.194, 0.009, 0.105, bloodMat);
  addBloodDrop(spine, -0.012, 0.33, 0.208, 0.011, 0.16, bloodMat);

  // ---- EXPOSED ABDOMINAL TEAR & DROOPING VISCERA COILS ----
  const gut1 = makeCurvedBone(
    [
      [-0.065, 0.265, 0.165],
      [-0.04, 0.175, 0.204],
      [0.02, 0.165, 0.208],
      [0.058, 0.245, 0.17],
    ],
    0.022,
    0.019,
    visceraMat,
    12,
    7,
  );
  spine.add(gut1);
  const gut2 = makeCurvedBone(
    [
      [-0.032, 0.23, 0.174],
      [-0.005, 0.13, 0.214],
      [0.044, 0.148, 0.204],
      [0.072, 0.215, 0.168],
    ],
    0.019,
    0.017,
    meatMat,
    10,
    7,
  );
  spine.add(gut2);
  addBloodDrop(spine, -0.008, 0.13, 0.214, 0.01, 0.13, bloodMat);
  addBloodDrop(spine, 0.04, 0.15, 0.206, 0.0085, 0.105, bloodMat);

  // ---- GROTESQUE HUNCHBACK DORSAL MASS & 9 CURVED SPINAL VERTEBRAE ----
  const hump = new THREE.Mesh(
    new THREE.SphereGeometry(0.165, 14, 12),
    skinMat,
  );
  hump.scale.set(1.08, 1.05, 0.85);
  hump.position.set(0, 0.65, -0.105);
  hump.castShadow = true;
  spine.add(hump);

  for (let i = 0; i < 9; i++) {
    const frac = i / 8;
    const baseY = 0.14 + frac * 0.72;
    const baseZ = -0.145 - Math.sin(frac * Math.PI) * 0.095;
    const offX = (i % 2 === 0 ? 1 : -1) * 0.011;
    const spikeLen = 0.115 + Math.sin(frac * Math.PI) * 0.065;

    // Wet bloody crater around erupted vertebra
    const crater = new THREE.Mesh(
      new THREE.TorusGeometry(0.025, 0.008, 6, 10),
      bloodMat,
    );
    crater.position.set(offX, baseY, baseZ + 0.008);
    spine.add(crater);

    // Curved jagged bone dorsal spike arching menacingly upward/back
    spine.add(
      makeCurvedBone(
        [
          [offX, baseY, baseZ + 0.025],
          [offX * 1.1, baseY + spikeLen * 0.25, baseZ - spikeLen * 0.55],
          [offX * 0.7, baseY + spikeLen * 0.62, baseZ - spikeLen * 0.92],
        ],
        0.024 - frac * 0.004,
        0.004,
        boneMat,
        7,
        6,
      ),
    );
  }

  // ---- TATTERED HANGING FUNERAL COAT TAILS (animated sway) ----
  const coatTails: THREE.Mesh[] = [];
  const tailSpecs: [number, number, number, number, number, number, number][] = [
    [-0.145, 0.12, 0.115, 0.12, 0.055, 0.42, 0.08],
    [0.145, 0.12, 0.115, 0.12, 0.05, 0.48, 0.07],
    [-0.195, 0.12, 0.0, 0.14, 0.06, 0.54, 0.12],
    [0.195, 0.12, 0.0, 0.14, 0.06, 0.5, 0.12],
    [-0.13, 0.13, -0.115, 0.15, 0.065, 0.62, 0.14],
    [0.0, 0.14, -0.14, 0.17, 0.08, 0.68, 0.16],
    [0.13, 0.13, -0.115, 0.15, 0.065, 0.58, 0.14],
    [0.02, 0.11, 0.13, 0.075, 0.028, 0.36, 0.06],
  ];
  tailSpecs.forEach(([tx, ty, tz, tw, bw, len, out], idx) => {
    const strip = makeTatteredStrip(
      tw,
      bw,
      len,
      out,
      idx % 2 === 0 ? 1 : -1,
      idx === 7 ? meatMat : coatClothMat,
    );
    strip.position.set(tx, ty, tz);
    strip.rotation.y = Math.atan2(tx, tz);
    spine.add(strip);
    coatTails.push(strip);
  });

  // --- Coherent thick elongated humanoid neck seamlessly joining shoulders to skull ---
  const neckTex = buildVillainNeckTex(maxAnisotropy);
  const faceMaps = buildVillainFaceTextures(maxAnisotropy);
  const hornBoneTex = buildVillainBoneTex(maxAnisotropy);

  const villainSkinMat = new THREE.MeshStandardMaterial({
    map: faceMaps.colorMap,
    bumpMap: faceMaps.bumpMap,
    bumpScale: 0.011,
    roughnessMap: faceMaps.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
  });
  const neckMat = new THREE.MeshStandardMaterial({
    map: neckTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const darkBruiseMat = new THREE.MeshStandardMaterial({
    color: 0x160506,
    roughness: 0.86,
    metalness: 0.02,
  });
  const hornBoneMat = new THREE.MeshStandardMaterial({
    map: hornBoneTex,
    roughness: 0.86,
    metalness: 0.04,
  });
  const yellowedToothMat = new THREE.MeshStandardMaterial({
    color: 0xc2aa74,
    roughness: 0.56,
    metalness: 0.02,
  });
  const darkLipMat = new THREE.MeshStandardMaterial({
    color: 0x2b0a0c,
    roughness: 0.72,
    metalness: 0.02,
  });
  const gumDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2e090a,
    roughness: 0.62,
  });

  // Sculpted thick elongated neck flaring smoothly into upper shoulders / trapezius
  const neckGeo = new THREE.CylinderGeometry(0.072, 0.118, 0.3, 18, 8);
  const np = neckGeo.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const nx = np.getX(i);
    const ny = np.getY(i);
    const nz = np.getZ(i);
    const t = (ny + 0.15) / 0.3; // 0 bottom -> 1 top
    // Flare wider along X at base for natural trapezius muscles joining shoulders
    const trapFlare = Math.pow(1 - t, 1.8) * 0.048;
    const xOut = nx * (1 + trapFlare * 6.5);
    // Subtle Adam's apple / front throat cartilage ridge
    const throatBump = nz > 0 ? gauss2(nx, ny - 0.015, 0.024, 0.042) * 0.011 : 0;
    // Slight front-to-back anatomical taper under jaw
    const zOut = nz * (0.94 + Math.pow(1 - t, 1.4) * 0.22) + throatBump;
    np.setXYZ(i, xOut, ny, zOut);
  }
  neckGeo.computeVertexNormals();
  const neck = new THREE.Mesh(neckGeo, neckMat);
  neck.position.set(0, 0.89, 0.042);
  neck.rotation.x = 0.14;
  neck.castShadow = true;
  neck.receiveShadow = true;
  spine.add(neck);

  // Subtle sternocleidomastoid muscle tendons flanking throat
  for (const sx of [-1, 1]) {
    spine.add(
      makeCurvedBone(
        [
          [sx * 0.048, 0.77, 0.105],
          [sx * 0.058, 0.89, 0.092],
          [sx * 0.068, 1.0, 0.068],
        ],
        0.014,
        0.011,
        neckMat,
        10,
        8,
      ),
    );
  }

  // Dark weathered collar rim blending neck cleanly into coat shoulders
  const collarTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.118, 0.022, 8, 18),
    suitMat,
  );
  collarTrim.rotation.x = Math.PI / 2 + 0.12;
  collarTrim.scale.set(1.18, 0.92, 1.0);
  collarTrim.position.set(0, 0.79, 0.028);
  spine.add(collarTrim);

  // --- Anatomically sculpted elongated humanoid horror villain head ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.06, 0.078);

  const headGeo = sculptVillainHeadGeo();
  const headMesh = new THREE.Mesh(headGeo, villainSkinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Slightly narrow, elongated humanoid ears tucked cleanly behind cheekbones
  for (const sx of [-1, 1]) {
    const ear = buildSculptedEar(neckMat, darkBruiseMat, 1.35);
    ear.position.set(sx * 0.142, 0.008 + (sx < 0 ? 0.003 : -0.004), -0.016);
    ear.rotation.y = sx < 0 ? Math.PI - 0.22 : 0.22;
    ear.rotation.z = sx * -0.08;
    ear.scale.set(0.95, 1.18, 1.05);
    headPivot.add(ear);
  }

  // Secondary organic dark ribbed bone horns curving backward behind temples
  // (left horn slightly longer for subtle asymmetry; never hiding face/forehead)
  headPivot.add(
    buildVillainHorn(
      [
        [-0.098, 0.105, -0.052],
        [-0.148, 0.168, -0.108],
        [-0.172, 0.242, -0.188],
        [-0.156, 0.292, -0.258],
      ],
      0.024,
      0.005,
      hornBoneMat,
      darkBruiseMat,
    ),
  );
  headPivot.add(
    buildVillainHorn(
      [
        [0.102, 0.098, -0.048],
        [0.156, 0.154, -0.096],
        [0.186, 0.212, -0.168],
        [0.178, 0.254, -0.228],
      ],
      0.022,
      0.005,
      hornBoneMat,
      darkBruiseMat,
    ),
  );

  // Deeply sunken, narrow, asymmetrical human-like eyes placed right inside sculpted sockets
  const eyeCoord = (u: number, v: number) => {
    const phi = -Math.PI / 2 + u * Math.PI * 2;
    const theta = v * Math.PI;
    const x = -Math.cos(phi) * Math.sin(theta) * VILLAIN_MARKS.rx;
    const y = Math.cos(theta) * VILLAIN_MARKS.ry;
    return { x, y, z: sampleSurfaceZ(headGeo, x, y) + 0.001 };
  };
  const posEL = eyeCoord(VILLAIN_MARKS.eyeL.u, VILLAIN_MARKS.eyeL.v);
  const posER = eyeCoord(VILLAIN_MARKS.eyeR.u, VILLAIN_MARKS.eyeR.v);

  const builtEyeL = buildVillainEye(-1, darkBruiseMat, darkBruiseMat);
  builtEyeL.socket.position.set(posEL.x, posEL.y, posEL.z);
  builtEyeL.socket.rotation.y = -0.12;
  headPivot.add(builtEyeL.socket);

  const builtEyeR = buildVillainEye(1, darkBruiseMat, darkBruiseMat);
  builtEyeR.socket.position.set(posER.x, posER.y, posER.z);
  builtEyeR.socket.rotation.y = 0.12;
  headPivot.add(builtEyeR.socket);

  const eyeL = builtEyeL.eyeball;
  const eyeR = builtEyeR.eyeball;

  // Deep dark hollow mouth interior behind lips (visible when jaw unhinges during ambush/talk)
  const mouthCavity = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 14, 10),
    mouthCavMat,
  );
  mouthCavity.scale.set(1.18, 0.52, 0.72);
  mouthCavity.position.set(0, -0.126, 0.068);
  headPivot.add(mouthCavity);

  // Subtle recessed nostril openings under the narrow crooked nose tip
  for (const sx of [-1, 1]) {
    const nostril = new THREE.Mesh(
      new THREE.SphereGeometry(0.0055, 8, 6),
      mouthCavMat,
    );
    nostril.scale.set(0.85, 0.55, 1.1);
    nostril.position.set(sx * 0.0115 + 0.002, -0.065, 0.168);
    headPivot.add(nostril);
  }

  // Thin cracked dark upper lip rim following the asymmetrical crooked smile curve
  const upperLipPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const u =
      VILLAIN_MARKS.mouthL.u +
      (i / 14) * (VILLAIN_MARKS.mouthR.u - VILLAIN_MARKS.mouthL.u);
    const phi = -Math.PI / 2 + u * Math.PI * 2;
    const theta = (mouthLineV(u) - 0.008) * Math.PI;
    const lx = -Math.cos(phi) * Math.sin(theta) * VILLAIN_MARKS.rx;
    const ly = Math.cos(theta) * VILLAIN_MARKS.ry;
    const lz = sampleSurfaceZ(headGeo, lx, ly) + 0.0015;
    upperLipPts.push(new THREE.Vector3(lx, ly, lz));
  }
  const upperLipGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(upperLipPts),
    18,
    0.0046,
    6,
    false,
  );
  headPivot.add(new THREE.Mesh(upperLipGeo, darkLipMat));

  // Individual slightly crooked, irregular yellowish human-like upper teeth embedded in dark gum
  const toothRand = seededRand(33199);
  const upperGum = new THREE.Mesh(
    new THREE.TorusGeometry(0.044, 0.006, 6, 14, Math.PI * 0.72),
    gumDarkMat,
  );
  upperGum.rotation.x = Math.PI / 2;
  upperGum.rotation.z = Math.PI * 0.14;
  upperGum.scale.set(1.18, 0.78, 1.0);
  upperGum.position.set(0, -0.118, 0.09);
  headPivot.add(upperGum);

  const upperToothGeo = new THREE.BoxGeometry(0.0095, 0.014, 0.0065);
  for (let ti = 0; ti < 8; ti++) {
    const frac = (ti - 3.5) / 3.5; // -1 .. +1
    const tx = frac * 0.046;
    const ty = -0.125 + Math.abs(frac) * 0.004 + (toothRand() - 0.5) * 0.003;
    const tz = 0.122 - frac * frac * 0.022;
    const tooth = new THREE.Mesh(upperToothGeo, yellowedToothMat);
    tooth.position.set(tx, ty, tz);
    tooth.scale.set(0.84 + toothRand() * 0.28, 0.72 + toothRand() * 0.42, 1.0);
    tooth.rotation.z = (toothRand() - 0.5) * 0.16;
    tooth.rotation.y = -frac * 0.42;
    headPivot.add(tooth);
  }

  // Articulated lower jaw & elongated chin carrying thin lower lip & irregular lower human teeth
  const jawPivotY = -0.088;
  const jawPivotZ = 0.015;
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, jawPivotY, jawPivotZ);

  const jawGeo = sculptVillainJawGeo(jawPivotY, jawPivotZ);
  const jawMesh = new THREE.Mesh(jawGeo, villainSkinMat);
  jawMesh.castShadow = true;
  jawMesh.receiveShadow = true;
  jawPivot.add(jawMesh);

  // Lower cracked thin lip hugging the resting smile slit
  const lowerLipPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const u =
      VILLAIN_MARKS.mouthL.u +
      (i / 14) * (VILLAIN_MARKS.mouthR.u - VILLAIN_MARKS.mouthL.u);
    const phi = -Math.PI / 2 + u * Math.PI * 2;
    const theta = (mouthLineV(u) + 0.012) * Math.PI;
    const lx = -Math.cos(phi) * Math.sin(theta) * VILLAIN_MARKS.rx;
    const ly = Math.cos(theta) * VILLAIN_MARKS.ry;
    const lz = sampleSurfaceZ(headGeo, lx, ly) + 0.0005;
    lowerLipPts.push(new THREE.Vector3(lx, ly - jawPivotY, lz - jawPivotZ));
  }
  const lowerLipGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(lowerLipPts),
    18,
    0.0044,
    6,
    false,
  );
  jawPivot.add(new THREE.Mesh(lowerLipGeo, darkLipMat));

  // Individual uneven yellowed human-like lower teeth (revealed wider when jaw unhinges)
  const lowerToothGeo = new THREE.BoxGeometry(0.0086, 0.0125, 0.006);
  for (let ti = 0; ti < 7; ti++) {
    const frac = (ti - 3) / 3;
    const tx = frac * 0.039;
    const ty = -0.138 - jawPivotY + Math.abs(frac) * 0.003 + (toothRand() - 0.5) * 0.0025;
    const tz = 0.118 - jawPivotZ - frac * frac * 0.019;
    const tooth = new THREE.Mesh(lowerToothGeo, yellowedToothMat);
    tooth.position.set(tx, ty, tz);
    tooth.scale.set(0.84 + toothRand() * 0.25, 0.72 + toothRand() * 0.36, 1.0);
    tooth.rotation.z = (toothRand() - 0.5) * 0.18;
    tooth.rotation.y = -frac * 0.38;
    jawPivot.add(tooth);
  }

  // Hidden API-compatible smile anchors retained for engine.ts ambush & animation rig
  const smileL = new THREE.Mesh(
    new THREE.BoxGeometry(0.001, 0.001, 0.001),
    darkLipMat,
  );
  smileL.visible = false;
  const smileR = new THREE.Mesh(
    new THREE.BoxGeometry(0.001, 0.001, 0.001),
    darkLipMat,
  );
  smileR.visible = false;
  jawPivot.add(smileL, smileR);

  jawPivot.rotation.x = 0.015; // Resting almost-closed restrained crooked grin
  headPivot.add(jawPivot);
  spine.add(headPivot);

  // Subtle restrained dark-crimson highlight (keeps face readable in dim lighting without neon washout)
  const faceGlow = new THREE.PointLight(0x8e1810, 0.26, 3.2, 1.8);
  faceGlow.position.set(0, 1.04, 0.44);
  spine.add(faceGlow);

  // Elongated, twisted predatory arms with ripped sleeves, exposed bone & elbow spurs
  const armUpperGeo = makeLimbGeo(0.078, 0.056, 0.52);
  const armForeSleeveGeo = makeLimbGeo(0.058, 0.048, 0.18);
  const armForeFleshGeo = makeLimbGeo(0.046, 0.034, 0.36);
  const makeArm = (side: number) => {
    const sh = new THREE.Group();
    // Subtle grotesque shoulder asymmetry
    sh.position.set(side * 0.3, side < 0 ? 0.735 : 0.71, 0);
    const shJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.088, 12, 10),
      suitMat,
    );
    sh.add(shJoint);

    const ua = new THREE.Mesh(armUpperGeo, suitMat);
    ua.castShadow = true;
    sh.add(ua);

    // Torn bicep flesh tear + bloody bone shard on upper arm
    const bicepWound = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 8, 8),
      meatMat,
    );
    bicepWound.scale.set(0.65, 1.65, 0.8);
    bicepWound.position.set(side * 0.048, -0.26, 0.025);
    sh.add(bicepWound);

    const el = new THREE.Group();
    el.position.y = -0.52;

    // Shredded torn upper sleeve cuff
    const sleeveEnd = new THREE.Mesh(armForeSleeveGeo, suitMat);
    sleeveEnd.castShadow = true;
    el.add(sleeveEnd);

    const shredRing = makeTatteredStrip(0.095, 0.05, 0.15, 0.045, side, coatClothMat);
    shredRing.position.set(side * 0.038, -0.14, 0.015);
    shredRing.rotation.y = side * Math.PI * 0.45;
    el.add(shredRing);

    // Jagged bloody elbow bone spur bursting straight out backward
    el.add(
      makeCurvedBone(
        [
          [0, -0.02, -0.025],
          [side * 0.022, -0.005, -0.095],
          [side * 0.018, 0.045, -0.148],
        ],
        0.019,
        0.004,
        boneMat,
        7,
        6,
      ),
    );
    const elbowBlood = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 7, 7),
      bloodMat,
    );
    elbowBlood.position.set(0, -0.01, -0.048);
    el.add(elbowBlood);

    // Raw flayed skeletal forearm with exposed pale ulna bone ridge
    const fa = new THREE.Mesh(armForeFleshGeo, skinMat);
    fa.position.y = -0.16;
    fa.castShadow = true;
    el.add(fa);

    el.add(
      makeCurvedBone(
        [
          [side * 0.026, -0.18, -0.022],
          [side * 0.032, -0.34, -0.02],
          [side * 0.022, -0.49, -0.014],
        ],
        0.012,
        0.008,
        boneMat,
      ),
    );

    const cuffBlood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.038, 0.1, 10),
      bloodMat,
    );
    cuffBlood.position.y = -0.47;
    el.add(cuffBlood);

    const hand = buildDetailedHand(skinMat, 1.72, true, nailMat, bloodMat);
    hand.position.y = -0.52;
    if (side > 0) {
      // Fresh arterial blood strands dripping off right claw
      addBloodDrop(hand, -0.04, -0.14, 0.02, 0.007, 0.13, bloodMat);
      addBloodDrop(hand, 0.015, -0.16, 0.026, 0.008, 0.16, bloodMat);
      addBloodDrop(hand, 0.055, -0.13, 0.016, 0.0065, 0.11, bloodMat);
    }
    el.add(hand);
    sh.add(el);
    spine.add(sh);
    return { sh, el, hand };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Build gruesome severed human head gripped by tangled dark hair in left clawed hand
  const severedHead = createSeveredHeadProp();
  severedHead.position.set(0, -0.36, 0.035);
  severedHead.rotation.set(0.28, 0.22, -0.18);
  armL.hand.add(severedHead);

  // Predatory gaunt legs with ripped bloody knees, exposed kneecaps & tattered cuffs
  const thighGeo = makeLimbGeo(0.102, 0.068, 0.58);
  const calfGeo = makeLimbGeo(0.068, 0.042, 0.56);
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.125, 0, 0);
    const th = new THREE.Mesh(thighGeo, darkPantMat);
    th.castShadow = true;
    hip.add(th);

    // Bloody slashed tear across thigh front
    const thSlash = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.032, 0.03),
      bloodMat,
    );
    thSlash.position.set(0, -0.34, 0.072);
    thSlash.rotation.z = side * 0.25;
    hip.add(thSlash);

    const knee = new THREE.Group();
    knee.position.y = -0.58;

    // Torn-open knee revealing raw crimson cavity & exposed pale patella bone
    const kneeBlood = new THREE.Mesh(
      new THREE.SphereGeometry(0.064, 10, 8),
      meatMat,
    );
    kneeBlood.scale.set(0.92, 1.12, 0.72);
    kneeBlood.position.set(0, 0, 0.036);
    knee.add(kneeBlood);

    const patella = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      boneMat,
    );
    patella.scale.set(1.0, 0.92, 0.65);
    patella.position.set(0, 0.005, 0.064);
    knee.add(patella);

    const cf = new THREE.Mesh(calfGeo, darkPantMat);
    cf.castShadow = true;
    knee.add(cf);

    // Raw crimson ankle exposed beneath ragged trouser cuff
    const ankleMeat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.04, 0.12, 10),
      skinMat,
    );
    ankleMeat.position.y = -0.49;
    knee.add(ankleMeat);

    const cuffFlap = makeTatteredStrip(0.11, 0.055, 0.14, 0.03, side, coatClothMat);
    cuffFlap.position.set(0, -0.4, 0.048);
    knee.add(cuffFlap);

    const shoe = buildDetailedFoot(shoeMat, bloodMat, 1.42);
    shoe.position.y = -0.56;
    knee.add(shoe);
    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    type: 'redface',
    root,
    hips,
    spine,
    head: headPivot,
    torso,
    jaw: jawPivot,
    mouthCav: mouthCavity,
    smileL,
    smileR,
    eyeL,
    eyeR,
    armL,
    armR,
    legL,
    legR,
    faceGlow,
    chestGlow,
    heart,
    coatTails,
    severedHead,
    state: 'idle',
    phase: 0,
    talkTimer: 0,
    blinkTimer: 0,
    spasmTimer: 4.0,
    dispose: createDisposer(root, [
      skinTex,
      suitTex,
      eyeTex,
      faceMaps.colorMap,
      faceMaps.bumpMap,
      faceMaps.roughnessMap,
      neckTex,
      hornBoneTex,
      builtEyeL.tex,
      builtEyeR.tex,
    ]),
  };
}

export function createLily(maxAnisotropy = 4): LilyRig {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.56; // Total height ~1.27m (true 8-year-old child proportions)
  root.add(hips);

  const skinTex = makeCharTexture('lily_skin', maxAnisotropy);
  const pjTex = makeCharTexture('lily_pajamas', maxAnisotropy);
  const irisTex = makeIrisTexture('#5b3822', false);

  const skinMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: 0.64,
    metalness: 0.0,
  });
  // Solid matching warm brown skin for eyelids, nose, ears, neck & hands (ZERO face-texture blotches!)
  const skinSolidMat = new THREE.MeshStandardMaterial({
    color: 0xd5a983,
    roughness: 0.64,
    metalness: 0.0,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: 0xb18260,
    roughness: 0.72,
  });
  const pjMat = new THREE.MeshStandardMaterial({
    map: pjTex,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pjTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbc4, // Pale muted cream/sage collar & cuff trim
    roughness: 0.84,
  });
  const pjPlacketMat = new THREE.MeshStandardMaterial({
    color: 0x1b3b3a,
    roughness: 0.9,
  });
  const buttonMat = new THREE.MeshStandardMaterial({
    color: 0xdfd8c5,
    roughness: 0.42,
  });
  const slipperMat = new THREE.MeshStandardMaterial({
    color: 0xd8ceb8, // Muted warm cream bedroom slippers
    roughness: 0.92,
  });
  const slipperSoleMat = new THREE.MeshStandardMaterial({
    color: 0x8e8470,
    roughness: 0.95,
  });
  const slipperInMat = new THREE.MeshStandardMaterial({
    color: 0x625a4c,
    roughness: 0.95,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x362116, // Rich dark brown hair with subtle readable sheen
    roughness: 0.5,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x2c1b12,
    roughness: 0.52,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    map: irisTex,
    emissive: 0xffffff,
    emissiveMap: irisTex,
    emissiveIntensity: 0.08,
    roughness: 0.14,
    metalness: 0.0,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xb66960,
    roughness: 0.42,
  });
  const mouthCavMat = new THREE.MeshBasicMaterial({ color: 0x2a0a0d });
  const tongueMat = new THREE.MeshStandardMaterial({
    color: 0xc85d60,
    roughness: 0.48,
  });
  const tearMat = new THREE.MeshStandardMaterial({
    color: 0xaad4eb,
    transparent: true,
    opacity: 0.78,
    roughness: 0.08,
  });

  // Pelvis & visible pajama trouser waistband
  const pelvis = new THREE.Mesh(
    new THREE.SphereGeometry(0.114, 14, 10),
    pjMat,
  );
  pelvis.scale.set(1.02, 0.74, 0.8);
  hips.add(pelvis);

  const waistband = new THREE.Mesh(
    new THREE.TorusGeometry(0.106, 0.014, 8, 22),
    pjPlacketMat,
  );
  waistband.rotation.x = Math.PI / 2;
  waistband.scale.set(1.0, 0.78, 1.0);
  waistband.position.y = 0.04;
  hips.add(waistband);

  const spine = new THREE.Group();
  hips.add(spine);

  // Childlike anatomical pajama shirt torso (soft rounded abdomen, narrow shoulders, loose hem)
  const torso = new THREE.Mesh(
    sculptTorsoGeo({
      rTop: 0.122,
      rBot: 0.112,
      h: 0.37,
      shoulderSpread: 0.24,
      depthScale: 0.76,
      foldAmp: 0.006,
    }),
    pjMat,
  );
  torso.position.y = 0.195;
  torso.castShadow = true;
  spine.add(torso);

  // Slightly bunched shirt hem ring overlapping waistband
  const shirtHem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.114, 0.126, 0.065, 22, 1, true),
    pjMat,
  );
  shirtHem.scale.set(1.0, 1.0, 0.78);
  shirtHem.position.y = 0.032;
  shirtHem.castShadow = true;
  spine.add(shirtHem);

  // Central vertical button placket + 6 individually modeled cream buttons
  const placket = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.34, 0.018),
    pjPlacketMat,
  );
  placket.position.set(0, 0.19, 0.088);
  spine.add(placket);

  for (let b = 0; b < 6; b++) {
    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0068, 0.0068, 0.008, 10),
      buttonMat,
    );
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, 0.055 + b * 0.052, 0.098);
    spine.add(btn);
  }

  // Left chest patch pocket with pale trim
  const pocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.058, 0.012),
    pjPlacketMat,
  );
  pocket.position.set(0.056, 0.26, 0.082);
  pocket.rotation.y = 0.22;
  spine.add(pocket);

  const pocketTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.058, 0.009, 0.014),
    pjTrimMat,
  );
  pocketTrim.position.set(0.056, 0.288, 0.083);
  pocketTrim.rotation.y = 0.22;
  spine.add(pocketTrim);

  // Sculpted two-lapel pale cream-green shirt collar
  const collarBase = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.012, 8, 18),
    pjTrimMat,
  );
  collarBase.rotation.x = Math.PI / 2;
  collarBase.position.set(0, 0.375, 0.006);
  spine.add(collarBase);

  for (const sx of [-1, 1]) {
    const lapel = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.012, 0.044),
      pjTrimMat,
    );
    lapel.position.set(sx * 0.036, 0.372, 0.042);
    lapel.rotation.set(0.45, sx * 0.35, sx * -0.25);
    spine.add(lapel);
  }

  // Short proportionate child neck (clean solid skin color)
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.044, 0.088, 16),
    skinSolidMat,
  );
  neck.position.set(0, 0.412, 0.004);
  spine.add(neck);

  // Smooth rounded 8-year-old human child head
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.525, 0.008);
  const headGeo = sculptChildHeadGeo();
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Softly modeled small childlike nose integrated seamlessly between the eyes
  const noseBridgeZ = sampleSurfaceZ(headGeo, 0, -0.008);
  const noseBridge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0048, 0.0088, 0.026, 10),
    skinSolidMat,
  );
  noseBridge.position.set(0, -0.011, noseBridgeZ - 0.008);
  noseBridge.rotation.x = -0.34;
  headPivot.add(noseBridge);
  const noseTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.0094, 12, 10),
    skinSolidMat,
  );
  noseTip.scale.set(1.06, 0.82, 0.88);
  noseTip.position.set(0, -0.024, noseBridgeZ - 0.002);
  headPivot.add(noseTip);

  // Natural sculpted ears at both sides
  for (const sx of [-1, 1]) {
    const ear = buildSculptedEar(skinSolidMat, earInnerMat, 0.96);
    ear.position.set(sx * 0.1, -0.004, -0.006);
    ear.rotation.y = sx > 0 ? Math.PI * 0.1 : -Math.PI * 0.1;
    ear.rotation.z = sx * -0.06;
    headPivot.add(ear);
  }

  // Conformal full-crown hairstyle & soft bangs above eyebrows
  const { hairGroup, locks } = buildHairSections('lily', hairMat, headGeo);
  headPivot.add(hairGroup);

  // Naturally recessed warm dark-brown human eyes (ZERO bulging, ZERO dark circular masks!)
  const lilyEyeX = 0.034;
  const lilyEyeY = 0.008;
  const lilySocketZ = sampleSurfaceZ(headGeo, lilyEyeX, lilyEyeY);
  const lilyEyeZ = lilySocketZ - 0.0052;

  const eyeL = buildNaturalEye(0.0165, eyeMat, skinSolidMat, lashMat, {
    scaleX: 1.04,
    scaleY: 0.94,
    scaleZ: 0.84,
    baseLidRot: -0.62,
    lowerLidRot: 0.22,
    lashThickness: 0.022,
  });
  eyeL.eg.position.set(-lilyEyeX, lilyEyeY, lilyEyeZ);

  const eyeR = buildNaturalEye(0.0165, eyeMat, skinSolidMat, lashMat, {
    scaleX: 1.04,
    scaleY: 0.94,
    scaleZ: 0.84,
    baseLidRot: -0.62,
    lowerLidRot: 0.22,
    lashThickness: 0.022,
  });
  eyeR.eg.position.set(lilyEyeX, lilyEyeY, lilyEyeZ);
  headPivot.add(eyeL.eg, eyeR.eg);

  // Subtle thin arched dark brown eyebrows seated gently along the brow ridge
  const browZ = sampleSurfaceZ(headGeo, lilyEyeX, 0.036);
  const makeArchBrow = (side: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.016 * side, -0.002, 0.002),
      new THREE.Vector3(0, 0.0028, 0.003),
      new THREE.Vector3(0.016 * side, -0.002, -0.001),
    ]);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.0023, 6, false),
      hairMat,
    );
    mesh.position.set(side * lilyEyeX, 0.036, browZ - 0.001);
    return mesh;
  };
  const browL = makeArchBrow(-1);
  const browR = makeArchBrow(1);
  headPivot.add(browL, browR);

  // Relaxed natural child mouth seated accurately on the sculpted lip plane
  const mouthZ = sampleSurfaceZ(headGeo, 0, -0.05);
  const mouthCav = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 10, 8),
    mouthCavMat,
  );
  mouthCav.scale.set(1.3, 0.22, 0.36);
  mouthCav.position.set(0, -0.05, mouthZ - 0.004);
  headPivot.add(mouthCav);

  const teethHint = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.0036, 0.005),
    new THREE.MeshBasicMaterial({ color: 0xeee9e0 }),
  );
  teethHint.position.set(0, -0.046, mouthZ - 0.001);
  headPivot.add(teethHint);

  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 8, 6),
    tongueMat,
  );
  tongue.scale.set(1.04, 0.4, 0.62);
  tongue.position.set(0, -0.055, mouthZ - 0.003);
  tongue.visible = false;
  headPivot.add(tongue);

  const upperLip = new THREE.Mesh(
    new THREE.SphereGeometry(0.017, 12, 8),
    lipMat,
  );
  upperLip.scale.set(1.32, 0.22, 0.44);
  upperLip.position.set(0, -0.047, mouthZ + 0.001);
  headPivot.add(upperLip);

  const mouthJaw = new THREE.Group();
  mouthJaw.position.set(0, -0.0525, mouthZ + 0.001);
  const mouthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.0168, 12, 8),
    lipMat,
  );
  mouthMesh.scale.set(1.26, 0.24, 0.46);
  mouthJaw.add(mouthMesh);
  headPivot.add(mouthJaw);

  const tearL = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0025, 0.0042, 0.032, 6),
    tearMat,
  );
  tearL.position.set(-lilyEyeX + 0.004, -0.012, lilyEyeZ + 0.012);
  tearL.visible = false;
  const tearR = tearL.clone();
  tearR.position.x = lilyEyeX - 0.004;
  headPivot.add(tearL, tearR);
  spine.add(headPivot);

  // Child arms with pale sleeve cuffs & complete 5-finger hands
  const armUGeo = makeLimbGeo(0.04, 0.033, 0.185);
  const armFGeo = makeLimbGeo(0.033, 0.025, 0.175);
  const makeArm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.128, 0.34, 0);
    sh.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.041, 10, 8), pjMat),
      new THREE.Mesh(armUGeo, pjMat),
    );
    const el = new THREE.Group();
    el.position.y = -0.185;
    const elb = new THREE.Mesh(new THREE.SphereGeometry(0.031, 8, 8), pjMat);
    el.add(elb, new THREE.Mesh(armFGeo, pjMat));
    // Pale cuff trim at wrist
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.025, 0.007, 6, 14),
      pjTrimMat,
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.168;
    el.add(cuff);
    const hand = buildDetailedHand(skinSolidMat, 0.76, false);
    hand.position.y = -0.175;
    el.add(hand);
    sh.add(el);
    spine.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Separate left & right deep teal pajama trouser legs + knee fold hints + ankle hems + cream slippers
  const thighGeo = makeLimbGeo(0.06, 0.047, 0.27);
  const calfGeo = makeLimbGeo(0.047, 0.034, 0.25);
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.066, 0, 0);
    const th = new THREE.Mesh(thighGeo, pjMat);
    th.castShadow = true;
    hip.add(th);
    const knee = new THREE.Group();
    knee.position.y = -0.27;
    const kneeFold = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.006, 6, 14),
      pjPlacketMat,
    );
    kneeFold.rotation.x = Math.PI / 2;
    kneeFold.position.y = 0.005;
    const cf = new THREE.Mesh(calfGeo, pjMat);
    cf.castShadow = true;
    const ankleHem = new THREE.Mesh(
      new THREE.TorusGeometry(0.035, 0.007, 6, 14),
      pjTrimMat,
    );
    ankleHem.rotation.x = Math.PI / 2;
    ankleHem.position.y = -0.242;
    const slipper = buildBedroomSlipper(
      slipperMat,
      slipperSoleMat,
      slipperInMat,
      0.74,
    );
    slipper.position.y = -0.29;
    knee.add(kneeFold, cf, ankleHem, slipper);
    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    type: 'lily',
    root,
    hips,
    spine,
    head: headPivot,
    eyeL,
    eyeR,
    browL,
    browR,
    mouth: mouthMesh,
    upperLip,
    tongue,
    mouthCav,
    mouthJaw,
    tearL,
    tearR,
    hairLocks: locks,
    armL,
    armR,
    legL,
    legR,
    state: 'idle',
    expression: 'neutral',
    phase: 0,
    talkTimer: 0,
    blinkTimer: 2.2,
    dispose: createDisposer(root, [skinTex, pjTex, irisTex]),
  };
}

export function createRon(maxAnisotropy = 4): RonRig {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.6;
  root.add(hips);

  const skinTex = makeCharTexture('ron_skin', maxAnisotropy);
  const pjTex = makeCharTexture('ron_pajamas', maxAnisotropy);
  const irisTex = makeIrisTexture('#483c34', false);

  const skinMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: 0.5,
    transparent: true,
    opacity: 1,
  });
  const pjMat = new THREE.MeshStandardMaterial({
    map: pjTex,
    roughness: 0.84,
    transparent: true,
    opacity: 1,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xd0cec4,
    roughness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: 0xc2bfb4,
    roughness: 0.88,
    transparent: true,
    opacity: 1,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x221812,
    roughness: 0.54,
    metalness: 0.05,
    transparent: true,
    opacity: 1,
  });
  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x16110e,
    roughness: 0.5,
    transparent: true,
    opacity: 1,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    map: irisTex,
    emissive: 0xffffff,
    emissiveMap: irisTex,
    emissiveIntensity: 0.24,
    roughness: 0.12,
    transparent: true,
    opacity: 1,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x80564e,
    roughness: 0.4,
    transparent: true,
    opacity: 1,
  });
  const mouthCavMat = new THREE.MeshBasicMaterial({
    color: 0x1c0808,
    transparent: true,
    opacity: 1,
  });

  const pelvis = new THREE.Mesh(
    new THREE.SphereGeometry(0.112, 12, 10),
    pjMat,
  );
  pelvis.scale.set(1.0, 0.72, 0.78);
  hips.add(pelvis);

  const spine = new THREE.Group();
  hips.add(spine);

  const torso = new THREE.Mesh(
    sculptTorsoGeo({
      rTop: 0.132,
      rBot: 0.108,
      h: 0.38,
      shoulderSpread: 0.25,
      depthScale: 0.7,
    }),
    pjMat,
  );
  torso.position.y = 0.19;
  torso.castShadow = true;
  spine.add(torso);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.064, 0.013, 8, 18),
    collarMat,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.375, 0.008);
  spine.add(collar);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.05, 0.09, 10),
    skinMat,
  );
  neck.position.y = 0.4;
  spine.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.52, 0.01);
  const headMesh = new THREE.Mesh(
    sculptHeadGeo({
      r: 0.118,
      scaleX: 0.92,
      scaleY: 1.12,
      scaleZ: 0.96,
      noseLen: 0.02,
    }),
    skinMat,
  );
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  const { hairGroup } = buildHairSections('ron', hairMat);
  headPivot.add(hairGroup);

  const eyeL = buildDetailedEye(0.0175, eyeMat, skinMat, lashMat, {
    baseLidRot: -0.45,
  });
  eyeL.eg.position.set(-0.038, 0.011, 0.093);
  const eyeR = buildDetailedEye(0.0175, eyeMat, skinMat, lashMat, {
    baseLidRot: -0.45,
  });
  eyeR.eg.position.set(0.038, 0.011, 0.093);
  headPivot.add(eyeL.eg, eyeR.eg);

  const browL = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.007, 0.009),
    hairMat,
  );
  browL.position.set(-0.038, 0.037, 0.099);
  const browR = browL.clone();
  browR.position.x = 0.038;
  headPivot.add(browL, browR);

  const mouthCav = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 10, 8),
    mouthCavMat,
  );
  mouthCav.scale.set(1.25, 0.25, 0.4);
  mouthCav.position.set(0, -0.048, 0.093);
  headPivot.add(mouthCav);

  const mouthJaw = new THREE.Group();
  mouthJaw.position.set(0, -0.048, 0.096);
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.034, 0.006, 0.01),
    mouthMat,
  );
  mouthJaw.add(mouth);
  headPivot.add(mouthJaw);
  spine.add(headPivot);

  const armUGeo = makeLimbGeo(0.043, 0.035, 0.2);
  const armFGeo = makeLimbGeo(0.035, 0.026, 0.19);
  const makeArm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.136, 0.34, 0);
    sh.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.043, 8, 8), pjMat),
      new THREE.Mesh(armUGeo, pjMat),
    );
    const el = new THREE.Group();
    el.position.y = -0.2;
    el.add(new THREE.Mesh(armFGeo, pjMat));
    const hand = buildDetailedHand(skinMat, 0.76, false);
    hand.position.y = -0.19;
    el.add(hand);
    sh.add(el);
    spine.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const thighGeo = makeLimbGeo(0.058, 0.045, 0.29);
  const calfGeo = makeLimbGeo(0.045, 0.031, 0.28);
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.064, 0, 0);
    hip.add(new THREE.Mesh(thighGeo, pjMat));
    const knee = new THREE.Group();
    knee.position.y = -0.29;
    knee.add(new THREE.Mesh(calfGeo, pjMat));
    const foot = buildDetailedFoot(sockMat, null, 0.74);
    foot.position.y = -0.28;
    knee.add(foot);
    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    type: 'ron',
    root,
    hips,
    spine,
    head: headPivot,
    eyeL,
    eyeR,
    mouth,
    mouthCav,
    mouthJaw,
    armL,
    armR,
    legL,
    legR,
    fadeMats: [
      skinMat,
      pjMat,
      collarMat,
      sockMat,
      hairMat,
      lashMat,
      eyeMat,
      mouthMat,
    ],
    state: 'idle',
    phase: 0,
    talkTimer: 0,
    blinkTimer: 3.1,
    dispose: createDisposer(root, [skinTex, pjTex, irisTex]),
  };
}

export function createPaleMother(maxAnisotropy = 4): MotherRig {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 1.08; // Tall slender ~2.02m height from balanced body proportions, not stretched skull
  root.add(hips);

  const skinTex = makeCharTexture('mother_skin', maxAnisotropy);
  const dressTex = makeCharTexture('mother_dress', maxAnisotropy);
  const irisTex = makeIrisTexture('#434641', false);

  const skinMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: 0.68,
    metalness: 0.0,
  });
  // Solid pale ivory-gray skin for eyelids, nose, ears, neck & hands (zero face-texture blotches)
  const skinSolidMat = new THREE.MeshStandardMaterial({
    color: 0xc8bdb0,
    roughness: 0.68,
    metalness: 0.0,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: 0x998e82,
    roughness: 0.75,
  });
  const dressMat = new THREE.MeshStandardMaterial({
    map: dressTex,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x5c4f31, // Dark aged ochre trim for collar, waist seam & cuffs
    roughness: 0.92,
  });
  const buttonMat = new THREE.MeshStandardMaterial({
    color: 0x3b311e,
    roughness: 0.55,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1e1918, // Very dark black with subtle espresso undertone so layers stay readable
    roughness: 0.44,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x1a1515,
    roughness: 0.5,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    map: irisTex,
    emissive: 0xd8d3c8,
    emissiveMap: irisTex,
    emissiveIntensity: 0.08,
    roughness: 0.16,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0x876c65, // Thin desaturated cold lips
    roughness: 0.58,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x26201b,
    roughness: 0.66,
  });
  const nailMat = new THREE.MeshStandardMaterial({
    color: 0x544b46,
    roughness: 0.44,
  });
  const mouthCavMat = new THREE.MeshBasicMaterial({ color: 0x120808 });

  // Sculpted long pleated vintage skirt (36 radial × 16 vertical rings) grazing cleanly above floor
  const skirtPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 15; i++) {
    const t = i / 15;
    const y = -1.04 + t * 1.08;
    const r = 0.345 - Math.pow(t, 0.85) * 0.22;
    skirtPts.push(new THREE.Vector2(r, y));
  }
  const skirtGeo = new THREE.LatheGeometry(skirtPts, 36);
  const sp = skirtGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    let y = sp.getY(i);
    const z = sp.getZ(i);
    const ang = Math.atan2(x, z);
    const drop = Math.max(0, 0.04 - y);
    const broadPleat = Math.sin(ang * 7) * 0.028 * drop;
    const narrowFold = Math.sin(ang * 15 + 0.8) * 0.014 * drop;
    const total = broadPleat + narrowFold;
    // Slightly uneven intentional vintage hemline at the very bottom
    if (y < -0.96) {
      y += Math.sin(ang * 5) * 0.016 + Math.cos(ang * 9) * 0.009;
    }
    sp.setXYZ(
      i,
      x + Math.sin(ang) * total,
      y,
      z * 0.84 + Math.cos(ang) * total,
    );
  }
  skirtGeo.computeVertexNormals();
  const skirt = new THREE.Mesh(skirtGeo, dressMat);
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  hips.add(skirt);

  const spine = new THREE.Group();
  hips.add(spine);

  // Narrow gathered waistline seam & dark aged sash trim
  const waistTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.126, 0.017, 8, 24),
    trimMat,
  );
  waistTrim.rotation.x = Math.PI / 2;
  waistTrim.scale.set(1.0, 0.72, 1.0);
  waistTrim.position.y = 0.03;
  spine.add(waistTrim);

  // Fitted slender elongated dress bodice
  const bodice = new THREE.Mesh(
    sculptTorsoGeo({
      rTop: 0.138,
      rBot: 0.114,
      h: 0.56,
      shoulderSpread: 0.24,
      depthScale: 0.64,
      foldAmp: 0.006,
    }),
    dressMat,
  );
  bodice.position.y = 0.285;
  bodice.castShadow = true;
  spine.add(bodice);

  // Subtle vertical front placket & antique small buttons
  const frontSeam = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.5, 0.012),
    trimMat,
  );
  frontSeam.position.set(0, 0.3, 0.088);
  spine.add(frontSeam);
  for (let b = 0; b < 5; b++) {
    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.007, 8),
      buttonMat,
    );
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, 0.14 + b * 0.085, 0.094);
    spine.add(btn);
  }

  // Modest high neckline vintage collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.068, 0.048, 20),
    trimMat,
  );
  collar.position.set(0, 0.565, 0.004);
  spine.add(collar);

  // Gracefully sculpted anatomical female neck (NO 19cm straight cylinder pole!)
  const neckPts = [
    new THREE.Vector2(0.068, -0.02),
    new THREE.Vector2(0.056, 0.008),
    new THREE.Vector2(0.044, 0.038),
    new THREE.Vector2(0.039, 0.072),
    new THREE.Vector2(0.04, 0.104),
    new THREE.Vector2(0.047, 0.132),
  ];
  const neckGeo = new THREE.LatheGeometry(neckPts, 20);
  const neck = new THREE.Mesh(neckGeo, skinSolidMat);
  neck.position.set(0, 0.578, 0.002);
  neck.castShadow = true;
  spine.add(neck);

  // Rounded, anatomically coherent female skull (ratio 1.44:1 — NOT a cylindrical tube!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.785, 0.012);
  const headGeo = sculptMotherHeadGeo();
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Narrow natural female nose bridge & tip integrated seamlessly between the eyes
  const mNoseBridgeZ = sampleSurfaceZ(headGeo, 0, -0.004);
  const noseBridge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.0082, 0.042, 10),
    skinSolidMat,
  );
  noseBridge.position.set(0, -0.003, mNoseBridgeZ - 0.007);
  noseBridge.rotation.x = -0.24;
  headPivot.add(noseBridge);
  const noseTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.008, 10, 8),
    skinSolidMat,
  );
  noseTip.scale.set(0.86, 0.78, 0.96);
  noseTip.position.set(0, -0.025, mNoseBridgeZ - 0.001);
  headPivot.add(noseTip);

  // Sculpted ears tucked beneath full dark hair
  for (const sx of [-1, 1]) {
    const ear = buildSculptedEar(skinSolidMat, earInnerMat, 0.92);
    ear.position.set(sx * 0.086, -0.004, -0.008);
    ear.rotation.y = sx > 0 ? Math.PI * 0.1 : -Math.PI * 0.1;
    headPivot.add(ear);
  }

  // Full-crown conformal layered black hair covering ENTIRE skull, temples, sides & rear
  const { hairGroup, locks } = buildHairSections('mother', hairMat, headGeo);
  headPivot.add(hairGroup);

  // Deeply set unsettling eyes seated accurately inside sculpted orbital hollows
  const mEyeX = 0.029;
  const mEyeY = 0.014;
  const mSocketZ = sampleSurfaceZ(headGeo, mEyeX, mEyeY);
  const mEyeZ = mSocketZ - 0.0048;

  const eyeL = buildNaturalEye(0.0148, eyeMat, skinSolidMat, lashMat, {
    scaleX: 1.06,
    scaleY: 0.88,
    scaleZ: 0.82,
    baseLidRot: -0.34,
    lowerLidRot: 0.18,
    lashThickness: 0.02,
  });
  eyeL.eg.position.set(-mEyeX, mEyeY, mEyeZ);

  const eyeR = buildNaturalEye(0.0148, eyeMat, skinSolidMat, lashMat, {
    scaleX: 1.06,
    scaleY: 0.88,
    scaleZ: 0.82,
    baseLidRot: -0.34,
    lowerLidRot: 0.18,
    lashThickness: 0.02,
  });
  eyeR.eg.position.set(mEyeX, mEyeY, mEyeZ);
  headPivot.add(eyeL.eg, eyeR.eg);

  // Thin desaturated slightly downturned lips seated cleanly on mouth plane + articulated jaw
  const mMouthZ = sampleSurfaceZ(headGeo, 0, -0.054);
  const mouthCav = new THREE.Mesh(
    new THREE.SphereGeometry(0.0145, 10, 8),
    mouthCavMat,
  );
  mouthCav.scale.set(1.26, 0.2, 0.36);
  mouthCav.position.set(0, -0.054, mMouthZ - 0.004);
  headPivot.add(mouthCav);

  const upperLip = new THREE.Mesh(
    new THREE.SphereGeometry(0.0165, 12, 8),
    lipMat,
  );
  upperLip.scale.set(1.3, 0.17, 0.38);
  upperLip.position.set(0, -0.051, mMouthZ + 0.001);
  headPivot.add(upperLip);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.0565, mMouthZ + 0.001);
  const lowerLip = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 12, 8),
    lipMat,
  );
  lowerLip.scale.set(1.22, 0.18, 0.4);
  jaw.add(lowerLip);
  headPivot.add(jaw);
  spine.add(headPivot);

  // Long unnaturally elegant arms reaching mid-thigh with old-fashioned sleeves, cuffs & 5 slender fingers
  const armUGeo = makeLimbGeo(0.041, 0.031, 0.36);
  const armFGeo = makeLimbGeo(0.031, 0.023, 0.34);
  const makeArm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.144, 0.535, 0);
    sh.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), dressMat),
      new THREE.Mesh(armUGeo, dressMat),
    );
    const el = new THREE.Group();
    el.position.y = -0.36;
    el.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.029, 8, 8), dressMat),
      new THREE.Mesh(armFGeo, dressMat),
    );
    // Defined cuff wrapping narrow wrist
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.007, 6, 14),
      trimMat,
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.332;
    el.add(cuff);
    const hand = buildDetailedHand(skinSolidMat, 1.04, true, nailMat);
    hand.position.y = -0.34;
    // Fingers rest slightly curved inward
    hand.rotation.z = side * 0.1;
    el.add(hand);
    sh.add(el);
    spine.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Complete underlying anatomy beneath the dress standing flush at y = 0 (~2.02m total)
  const thighGeo = makeLimbGeo(0.056, 0.04, 0.52);
  const calfGeo = makeLimbGeo(0.04, 0.028, 0.5);
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.072, 0, 0);
    hip.add(new THREE.Mesh(thighGeo, skinSolidMat));
    const knee = new THREE.Group();
    knee.position.y = -0.52;
    knee.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), skinSolidMat),
      new THREE.Mesh(calfGeo, skinSolidMat),
    );
    const shoe = buildDetailedFoot(shoeMat, shoeMat, 0.9);
    shoe.position.y = -0.535;
    knee.add(shoe);
    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    type: 'mother',
    root,
    hips,
    spine,
    head: headPivot,
    eyeL,
    eyeR,
    mouthCav,
    jaw,
    skirt,
    hairLocks: locks,
    armL,
    armR,
    legL,
    legR,
    state: 'idle',
    phase: 0,
    talkTimer: 0,
    blinkTimer: 9.5, // Very long intervals without blinking
    snapTimer: 7.0,
    snapYawOffset: 0,
    dispose: createDisposer(root, [skinTex, dressTex, irisTex]),
  };
}

export function createTheDoll(maxAnisotropy = 4): DollRig {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.22;
  root.add(hips);

  const porcTex = makeCharTexture('doll_porcelain', maxAnisotropy);
  const dressTex = makeCharTexture('doll_dress', maxAnisotropy);
  const irisTex = makeIrisTexture('#5f8296', false);

  const porcMat = new THREE.MeshStandardMaterial({
    map: porcTex,
    roughness: 0.2,
    metalness: 0.08,
  });
  const dressMat = new THREE.MeshStandardMaterial({
    map: dressTex,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0x9c1c1c,
    roughness: 0.45,
  });
  const bellMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    metalness: 0.92,
    roughness: 0.2,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x261810,
    roughness: 0.56,
    metalness: 0.05,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    map: irisTex,
    roughness: 0.05,
    metalness: 0.1,
  });

  const skirtGeo = new THREE.LatheGeometry(
    [new THREE.Vector2(0.145, -0.18), new THREE.Vector2(0.082, 0.04)],
    18,
  );
  const skirt = new THREE.Mesh(skirtGeo, dressMat);
  skirt.castShadow = true;
  hips.add(skirt);

  const spine = new THREE.Group();
  hips.add(spine);

  const torso = new THREE.Mesh(
    sculptTorsoGeo({
      rTop: 0.075,
      rBot: 0.068,
      h: 0.16,
      shoulderSpread: 0.18,
      depthScale: 0.78,
    }),
    dressMat,
  );
  torso.position.y = 0.08;
  torso.castShadow = true;
  spine.add(torso);

  const ribbon = new THREE.Mesh(
    new THREE.TorusGeometry(0.046, 0.009, 6, 14),
    ribbonMat,
  );
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.y = 0.175;
  spine.add(ribbon);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), bellMat);
  bell.position.set(0, 0.155, 0.048);
  spine.add(bell);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.24, 0.01);
  headPivot.rotation.z = 0.22;
  const headMesh = new THREE.Mesh(
    sculptHeadGeo({
      r: 0.088,
      scaleX: 1.02,
      scaleY: 1.06,
      scaleZ: 0.98,
      jawNarrow: 0.28,
    }),
    porcMat,
  );
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  const { hairGroup } = buildHairSections('doll', hairMat);
  headPivot.add(hairGroup);

  const bow1 = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.048, 6), ribbonMat);
  bow1.rotation.z = Math.PI / 2;
  bow1.position.set(-0.024, 0.094, 0.022);
  const bow2 = bow1.clone();
  bow2.rotation.z = -Math.PI / 2;
  bow2.position.x = 0.024;
  headPivot.add(bow1, bow2);

  // Intact glossy glass eye tracking player
  const eyePivot = new THREE.Group();
  eyePivot.position.set(-0.032, 0.008, 0.072);
  const glassEye = new THREE.Mesh(makePlanarEyeGeo(0.0155), eyeMat);
  glassEye.scale.set(1.0, 1.0, 0.85);
  const catchDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.0028, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  catchDot.position.set(0.0045, 0.0045, 0.012);
  eyePivot.add(glassEye, catchDot);
  headPivot.add(eyePivot);

  const damagedSocket = new THREE.Mesh(
    new THREE.SphereGeometry(0.0165, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x050202 }),
  );
  damagedSocket.position.set(0.032, 0.008, 0.07);
  headPivot.add(damagedSocket);
  const jaggedRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.0165, 0.0032, 5, 7),
    porcMat,
  );
  jaggedRim.position.set(0.032, 0.008, 0.076);
  headPivot.add(jaggedRim);

  // Articulated stitched lower jaw
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.036, 0.082);
  const stitchMat = new THREE.MeshBasicMaterial({ color: 0x1a0808 });
  const mLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.0045, 0.008),
    stitchMat,
  );
  jawPivot.add(mLine);
  for (let sx = -0.022; sx <= 0.022; sx += 0.011) {
    const st = new THREE.Mesh(
      new THREE.BoxGeometry(0.003, 0.018, 0.01),
      stitchMat,
    );
    st.position.set(sx, 0, 0.002);
    jawPivot.add(st);
  }
  headPivot.add(jawPivot);
  spine.add(headPivot);

  const armGeo = makeLimbGeo(0.022, 0.016, 0.12);
  const makeArm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.078, 0.14, 0);
    sh.add(new THREE.Mesh(armGeo, dressMat));
    const hand = buildDetailedHand(porcMat, 0.48, false);
    hand.position.y = -0.12;
    sh.add(hand);
    spine.add(sh);
    return { sh };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const legGeo = makeLimbGeo(0.024, 0.018, 0.14);
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1a1512 });
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.042, 0, 0);
    hip.add(new THREE.Mesh(legGeo, porcMat));
    const foot = buildDetailedFoot(shoeMat, null, 0.48);
    foot.position.y = -0.14;
    hip.add(foot);
    hips.add(hip);
    return { hip };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    type: 'doll',
    root,
    hips,
    spine,
    head: headPivot,
    glassEyePivot: eyePivot,
    jawPivot,
    armL,
    armR,
    legL,
    legR,
    state: 'idle',
    phase: 0,
    talkTimer: 0,
    blinkTimer: 0,
    dispose: createDisposer(root, [porcTex, dressTex, irisTex]),
  };
}

export function setLilyExpression(rig: LilyRig, expr: LilyExpression): void {
  rig.expression = expr;
  const cryingOrSad = expr === 'crying' || expr === 'sadness';
  rig.tearL.visible = cryingOrSad;
  rig.tearR.visible = cryingOrSad;

  rig.browL.rotation.z = 0;
  rig.browR.rotation.z = 0;
  rig.browL.position.y = 0.036;
  rig.browR.position.y = 0.036;
  rig.eyeL.baseLidRot = -0.62;
  rig.eyeR.baseLidRot = -0.62;
  rig.mouth.scale.set(1.26, 0.24, 0.46);

  if (expr === 'curious') {
    rig.browL.position.y = 0.042;
    rig.browR.rotation.z = -0.1;
    rig.mouth.scale.set(1.06, 0.36, 0.48);
  } else if (expr === 'fear') {
    rig.browL.rotation.z = 0.22;
    rig.browR.rotation.z = -0.22;
    rig.eyeL.baseLidRot = -0.88;
    rig.eyeR.baseLidRot = -0.88;
    rig.mouth.scale.set(1.24, 0.5, 0.56);
  } else if (expr === 'crying') {
    rig.browL.rotation.z = 0.28;
    rig.browR.rotation.z = -0.28;
    rig.eyeL.baseLidRot = -0.34;
    rig.eyeR.baseLidRot = -0.34;
    rig.mouth.scale.set(1.36, 0.64, 0.58);
  } else if (expr === 'confusion') {
    rig.browL.position.y = 0.043;
    rig.browR.position.y = 0.033;
    rig.browR.rotation.z = 0.14;
    rig.mouth.scale.set(0.94, 0.32, 0.48);
  } else if (expr === 'shock') {
    rig.browL.position.y = 0.046;
    rig.browR.position.y = 0.046;
    rig.eyeL.baseLidRot = -0.96;
    rig.eyeR.baseLidRot = -0.96;
    rig.mouth.scale.set(1.12, 0.82, 0.62);
  } else if (expr === 'sadness') {
    rig.browL.rotation.z = 0.2;
    rig.browR.rotation.z = -0.2;
    rig.eyeL.baseLidRot = -0.44;
    rig.eyeR.baseLidRot = -0.44;
    rig.mouth.scale.set(1.06, 0.24, 0.46);
  }
}

function updateEyeBlinkAndGaze(
  eyeL: EyeRig,
  eyeR: EyeRig,
  rig: BaseCharacterRig,
  dt: number,
  camPos: THREE.Vector3 | null,
  blend: number,
  minBlink = 2.6,
  maxBlink = 5.4,
): void {
  rig.blinkTimer -= dt;
  let blinkAmt = 0;
  if (rig.blinkTimer < 0.14 && rig.blinkTimer > 0) {
    blinkAmt = Math.sin((rig.blinkTimer / 0.14) * Math.PI);
  } else if (rig.blinkTimer <= 0) {
    rig.blinkTimer = minBlink + Math.random() * (maxBlink - minBlink);
  }
  eyeL.lid.rotation.x = eyeL.baseLidRot + blinkAmt * (0.45 - eyeL.baseLidRot);
  eyeR.lid.rotation.x = eyeR.baseLidRot + blinkAmt * (0.45 - eyeR.baseLidRot);

  if (camPos) {
    rig.head.getWorldPosition(_worldPos);
    _dir.copy(camPos).sub(_worldPos);
    const localYaw =
      Math.atan2(_dir.x, _dir.z) - (rig.root.rotation.y + rig.head.rotation.y);
    const clampedY = Math.max(
      -0.32,
      Math.min(0.32, Math.atan2(Math.sin(localYaw), Math.cos(localYaw))),
    );
    const distXZ = Math.hypot(_dir.x, _dir.z) || 0.001;
    const clampedX = Math.max(
      -0.18,
      Math.min(0.18, -Math.atan2(_dir.y, distXZ)),
    );
    eyeL.gaze.rotation.y += (clampedY - eyeL.gaze.rotation.y) * blend;
    eyeL.gaze.rotation.x += (clampedX - eyeL.gaze.rotation.x) * blend;
    eyeR.gaze.rotation.y = eyeL.gaze.rotation.y;
    eyeR.gaze.rotation.x = eyeL.gaze.rotation.x;
  }
}

export function updateCharacterAnimation(
  rig: AnyCharacterRig | null,
  dt: number,
  camPos: THREE.Vector3 | null = null,
): void {
  if (!rig) return;
  rig.phase += dt;
  if (rig.talkTimer > 0) rig.talkTimer = Math.max(0, rig.talkTimer - dt);
  const t = rig.phase;
  const blend = Math.min(1, dt * 8);
  const lerp = (cur: number, tar: number) => cur + (tar - cur) * blend;
  const talking = rig.talkTimer > 0 || rig.state === 'interact';
  const talkEnv = talking
    ? Math.max(0, Math.sin(t * 15) * 0.65 + Math.sin(t * 23) * 0.35)
    : 0;

  if (rig.type === 'redface') {
    rig.spasmTimer -= dt;
    const spasm = rig.spasmTimer < 0.12 ? Math.sin(t * 48) * 0.06 : 0;
    if (rig.spasmTimer <= 0) rig.spasmTimer = 4.2 + Math.random() * 3.8;

    // Heavy predatory breathing heaving massive upper torso
    const breath = 1 + Math.sin(t * 1.9) * 0.028;
    rig.torso.scale.set(breath, 1, breath * 1.02);
    rig.chestGlow.intensity = 0;
    rig.faceGlow.intensity = 0.72 + Math.sin(t * 1.8) * 0.08;

    // Slow ominous sway on dark tattered hide waist wraps
    for (let i = 0; i < rig.coatTails.length; i++) {
      const tail = rig.coatTails[i];
      tail.rotation.x =
        0.04 + Math.sin(t * (rig.state === 'walk' ? 4.0 : 1.5) + i * 0.8) * 0.06;
    }

    // Track viewer with narrow, cruel, predatory crimson-glinting eyes
    if (camPos) {
      rig.head.getWorldPosition(_worldPos);
      _dir.copy(camPos).sub(_worldPos);
      const localYaw =
        Math.atan2(_dir.x, _dir.z) - (rig.root.rotation.y + rig.head.rotation.y);
      const gy = Math.max(
        -0.32,
        Math.min(0.32, Math.atan2(Math.sin(localYaw), Math.cos(localYaw))),
      );
      const distXZ = Math.max(0.25, Math.hypot(_dir.x, _dir.z));
      const gx = Math.max(-0.22, Math.min(0.22, -Math.atan2(_dir.y, distXZ)));
      rig.eyeL.rotation.y = lerp(rig.eyeL.rotation.y, gy);
      rig.eyeL.rotation.x = lerp(rig.eyeL.rotation.x, gx);
      rig.eyeR.rotation.y = rig.eyeL.rotation.y;
      rig.eyeR.rotation.x = rig.eyeL.rotation.x;
    }

    rig.severedHead.rotation.z = Math.sin(t * 1.9) * 0.08;
    rig.severedHead.rotation.x = Math.cos(t * 1.5) * 0.06;

    // Resolve active monstrous jaw state (3 distinct states: closed, partial, full_open)
    const mouthMode =
      rig.mouthMode ??
      (rig.state === 'horror'
        ? 'full_open'
        : rig.state === 'walk' || talking
          ? 'partial'
          : 'closed');

    // CLOSED: exact approved original face silhouette (tongue tucked neatly inside skull)
    let targetJaw = 0.08 + Math.sin(t * 1.9) * 0.014;
    let targetJawY = -0.068;
    let targetJawZ = 0.025;
    let targetJawRoll = 0;
    let targetLipY = 0;
    let targetLipZ = 0;
    let targetCavY = 0.62;
    let targetCavPosY = -0.135;
    let targetTongueX = 0.02;
    let targetTongueZ = 0;
    let targetTongueY = 0;
    let targetTonguePosY = -0.105;
    let targetTongueScaleX = 0.85;
    let targetTongueScaleY = 0.8;
    let targetTongueScaleZ = 0.34;
    let targetStrandScaleY = 0;

    if (mouthMode === 'partial') {
      // PARTIALLY OPEN: lips separate clearly exposing bloody teeth, fangs & peeking wet tongue
      targetJaw = (talking ? 0.24 + talkEnv * 0.14 : 0.28) + Math.sin(t * 3.6) * 0.024;
      targetJawY = -0.1 - (talking ? talkEnv * 0.018 : 0);
      targetJawZ = 0.032;
      targetJawRoll = Math.sin(t * 2.8) * 0.01;
      targetLipY = 0.02 + Math.sin(t * 6.4) * 0.004;
      targetLipZ = -0.01;
      targetCavY = 0.92 + talkEnv * 0.14;
      targetCavPosY = -0.145;
      targetTongueX = -0.16;
      targetTongueZ = 0.028;
      targetTongueY = Math.sin(t * 4.5) * 0.07;
      targetTonguePosY = -0.092;
      targetTongueScaleX = 0.96;
      targetTongueScaleY = 0.86;
      targetTongueScaleZ = 0.68;
      targetStrandScaleY = 0.82;
    } else if (mouthMode === 'full_open') {
      // FULL MONSTROUS OPEN: jaw drops dramatically LOW & stays FORWARD so lower fangs, bloody throat, uvula & dangling tongue are ALL clearly visible!
      targetJaw = 0.54 + Math.sin(t * 2.9) * 0.04;
      targetJawY = -0.175 - Math.sin(t * 2.5) * 0.01;
      targetJawZ = 0.046;
      targetJawRoll = Math.sin(t * 2.2) * 0.026 + spasm * 0.38;
      targetLipY = 0.032 + Math.sin(t * 5.8) * 0.004;
      targetLipZ = -0.016;
      targetCavY = 1.25;
      targetCavPosY = -0.185;
      // Total X rotation = 0.54 - 0.24 = +0.30 rad -> tongue drapes cleanly out over lower teeth & chin!
      targetTongueX = -0.24 + Math.sin(t * 3.4) * 0.08;
      targetTongueZ = 0.065 + Math.sin(t * 3.2) * 0.015;
      targetTongueY = Math.sin(t * 2.8) * 0.15;
      targetTonguePosY = -0.072;
      targetTongueScaleX = 1.04;
      targetTongueScaleY = 1.06;
      targetTongueScaleZ = 1.18;
      targetStrandScaleY = 2.15;
    }

    rig.jaw.rotation.x = lerp(rig.jaw.rotation.x, targetJaw);
    rig.jaw.rotation.z = lerp(rig.jaw.rotation.z, targetJawRoll);
    rig.jaw.position.y = lerp(rig.jaw.position.y, targetJawY);
    rig.jaw.position.z = lerp(rig.jaw.position.z, targetJawZ);
    rig.mouthCav.scale.y = lerp(rig.mouthCav.scale.y, targetCavY);
    rig.mouthCav.position.y = lerp(rig.mouthCav.position.y, targetCavPosY);
    if (rig.upperLipGrp) {
      rig.upperLipGrp.position.y = lerp(rig.upperLipGrp.position.y, targetLipY);
      rig.upperLipGrp.position.z = lerp(rig.upperLipGrp.position.z, targetLipZ);
    }
    if (rig.tongueGrp) {
      rig.tongueGrp.rotation.x = lerp(rig.tongueGrp.rotation.x, targetTongueX);
      rig.tongueGrp.rotation.y = lerp(rig.tongueGrp.rotation.y, targetTongueY);
      rig.tongueGrp.rotation.z = lerp(rig.tongueGrp.rotation.z, mouthMode === 'full_open' ? Math.sin(t * 3.8) * 0.08 : 0);
      rig.tongueGrp.position.y = lerp(rig.tongueGrp.position.y, targetTonguePosY);
      rig.tongueGrp.position.z = lerp(rig.tongueGrp.position.z, 0.015 + targetTongueZ);
      rig.tongueGrp.scale.set(
        lerp(rig.tongueGrp.scale.x, targetTongueScaleX),
        lerp(rig.tongueGrp.scale.y, targetTongueScaleY),
        lerp(rig.tongueGrp.scale.z, targetTongueScaleZ),
      );
      rig.tongueGrp.visible = rig.tongueGrp.scale.z > 0.4;
    }
    if (rig.mouthStrands) {
      const nextSy = lerp(rig.mouthStrands.scale.y, targetStrandScaleY);
      rig.mouthStrands.scale.y = Math.max(0.01, nextSy);
      rig.mouthStrands.visible = nextSy > 0.12;
    }
    // Stretch outer & inner jaw ligament webs dynamically as lower jaw dislocates vertically
    const jawDrop = Math.max(0, -0.068 - rig.jaw.position.y);
    const webScaleY = Math.max(1.0, 1.0 + rig.jaw.rotation.x * 2.25 + jawDrop * 13.5);
    if (rig.jawWebL) rig.jawWebL.scale.y = webScaleY;
    if (rig.jawWebR) rig.jawWebR.scale.y = webScaleY;
    if (rig.innerWebL) rig.innerWebL.scale.y = webScaleY * 1.08;
    if (rig.innerWebR) rig.innerWebR.scale.y = webScaleY * 1.08;

    // Update terrifying demonic visual effects synchronized with jaw, heartbeat & rage state
    rig.vfx?.update(dt, t, rig.state, mouthMode, spasm);

    if (rig.state === 'idle' && rig.talkTimer <= 0) {
      // Menacing forward-curved predatory crouch displaying massive elongated arms & splayed talons
      rig.head.rotation.z = lerp(rig.head.rotation.z, Math.sin(t * 0.5) * 0.02 + spasm);
      rig.head.rotation.y = lerp(rig.head.rotation.y, Math.sin(t * 0.35) * 0.05);
      rig.head.rotation.x = lerp(rig.head.rotation.x, -0.14 + Math.sin(t * 1.9) * 0.02);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.26 + Math.sin(t * 1.6) * 0.035);
      rig.armL.sh.rotation.z = lerp(rig.armL.sh.rotation.z, -0.3);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.44);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.24 - Math.sin(t * 1.5) * 0.035);
      rig.armR.sh.rotation.z = lerp(rig.armR.sh.rotation.z, 0.3);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.42);
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, -0.3);
      rig.legL.knee.rotation.x = lerp(rig.legL.knee.rotation.x, 0.52);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, -0.3);
      rig.legR.knee.rotation.x = lerp(rig.legR.knee.rotation.x, 0.52);
      rig.smileL.scale.x = lerp(rig.smileL.scale.x, 1.0);
      rig.smileR.scale.x = lerp(rig.smileR.scale.x, 1.0);
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.22);
      rig.spine.rotation.z = lerp(rig.spine.rotation.z, Math.sin(t * 0.5) * 0.015);
      rig.spine.scale.set(1, 1, 1);
    } else if (rig.state === 'walk' && rig.talkTimer <= 0) {
      const sw = Math.sin(t * 3.5) * 0.2;
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, -0.3 + sw);
      rig.legL.knee.rotation.x = lerp(rig.legL.knee.rotation.x, 0.52 - sw * 0.25);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, -0.3 - sw);
      rig.legR.knee.rotation.x = lerp(rig.legR.knee.rotation.x, 0.52 + sw * 0.25);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.38 - sw * 0.35);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.5);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, sw * 0.35 - 0.22);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.46);
      rig.head.rotation.z = lerp(rig.head.rotation.z, -0.06 + spasm * 0.4);
      rig.head.rotation.x = lerp(rig.head.rotation.x, -0.12);
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.25);
      rig.spine.rotation.z = lerp(rig.spine.rotation.z, sw * 0.08 + spasm * 0.14);
      rig.spine.scale.set(1, 1, 1);
    } else {
      // Horror / threatening / lunging terror presenting talons & wide unhinged jaw
      const widen = 1.1 + (Math.sin(t * 2.4) * 0.5 + 0.5) * 0.22;
      rig.smileL.scale.x = lerp(rig.smileL.scale.x, widen);
      rig.smileR.scale.x = lerp(rig.smileR.scale.x, widen);
      rig.head.rotation.z = lerp(rig.head.rotation.z, 0.28 + spasm);
      rig.head.rotation.x = lerp(rig.head.rotation.x, -0.06 + Math.sin(t * 9) * 0.04);
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.28);
      rig.spine.rotation.z = lerp(rig.spine.rotation.z, -0.06 + Math.sin(t * 2.1) * 0.05 + spasm * 0.32);
      // Left arm thrusts forward displaying severed head & obsidian talons
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -1.04 + Math.sin(t * 3.4) * 0.12);
      rig.armL.sh.rotation.z = lerp(rig.armL.sh.rotation.z, -0.2);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.46 + Math.sin(t * 4.0) * 0.1);
      // Right arm claws menacingly
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.92 - Math.sin(t * 4.2) * 0.26);
      rig.armR.sh.rotation.z = lerp(rig.armR.sh.rotation.z, 0.26);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.74 - Math.sin(t * 5.2) * 0.18);
    }
  } else if (rig.type === 'lily') {
    updateEyeBlinkAndGaze(rig.eyeL, rig.eyeR, rig, dt, camPos, blend);
    const lilyBreath = 1 + Math.sin(t * 2.1) * 0.014;
    rig.spine.scale.set(lilyBreath, 1, 1 + Math.sin(t * 2.1) * 0.018);

    // Distinct articulated lip-sync: upper lip lifts, lower lip drops, cavity & tongue animate
    if (talking) {
      const shapeRound = Math.sin(t * 9.5) * 0.12;
      rig.upperLip.position.y = -0.047 + talkEnv * 0.005;
      rig.upperLip.scale.x = 1.32 - shapeRound;
      rig.mouthJaw.position.y = -0.0525 - talkEnv * 0.015;
      rig.mouth.scale.x = 1.26 - shapeRound;
      rig.mouth.scale.y = 0.24 + talkEnv * 0.32;
      rig.mouthCav.scale.y = 0.22 + talkEnv * 1.5;
      rig.tongue.position.y = -0.055 - talkEnv * 0.007;
      rig.tongue.visible = talkEnv > 0.2;
    } else {
      rig.upperLip.position.y = lerp(rig.upperLip.position.y, -0.047);
      rig.upperLip.scale.x = lerp(rig.upperLip.scale.x, 1.32);
      rig.mouthJaw.position.y = lerp(rig.mouthJaw.position.y, -0.0525);
      rig.mouth.scale.x = lerp(rig.mouth.scale.x, 1.26);
      rig.mouthCav.scale.y = lerp(rig.mouthCav.scale.y, 0.18);
      rig.tongue.visible = false;
    }

    rig.hairLocks.forEach((lk, i) => {
      lk.rotation.z = Math.sin(t * 1.8 + i * 0.5) * 0.015;
    });

    if (talking) {
      // Expressive both-hand conversational gestures, head nods & slight forward lean
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.08 + Math.sin(t * 3.2) * 0.03);
      rig.head.rotation.x = lerp(rig.head.rotation.x, -0.04 + Math.sin(t * 5.8) * 0.1);
      rig.head.rotation.y = lerp(rig.head.rotation.y, Math.sin(t * 2.4) * 0.15);
      rig.head.rotation.z = lerp(rig.head.rotation.z, Math.sin(t * 1.8) * 0.04);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.68 + Math.sin(t * 5.4) * 0.26);
      rig.armR.sh.rotation.z = lerp(rig.armR.sh.rotation.z, 0.22 + Math.cos(t * 3.8) * 0.16);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.98 + Math.sin(t * 6.8) * 0.3);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.56 + Math.cos(t * 4.8) * 0.22);
      rig.armL.sh.rotation.z = lerp(rig.armL.sh.rotation.z, -0.2 + Math.sin(t * 3.4) * 0.12);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.88 + Math.cos(t * 5.8) * 0.26);
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, 0);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, 0);
    } else if (rig.state === 'idle') {
      rig.head.rotation.x = lerp(
        rig.head.rotation.x,
        0.14 + Math.sin(t * 1.2) * 0.06,
      );
      rig.head.rotation.y = lerp(rig.head.rotation.y, Math.sin(t * 0.7) * 0.22);
      rig.head.rotation.z = lerp(rig.head.rotation.z, Math.sin(t * 0.85) * 0.035);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.24);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.24);
      rig.armL.sh.rotation.z = lerp(rig.armL.sh.rotation.z, 0);
      rig.armR.sh.rotation.z = lerp(rig.armR.sh.rotation.z, 0);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.68);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.68);
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, 0);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, 0);
      rig.legL.knee.rotation.x = lerp(rig.legL.knee.rotation.x, 0);
      rig.legR.knee.rotation.x = lerp(rig.legR.knee.rotation.x, 0);
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0);
    } else if (rig.state === 'walk') {
      const sw = Math.sin(t * 5.2) * 0.42;
      rig.legL.hip.rotation.x = -sw;
      rig.legR.hip.rotation.x = sw;
      rig.legL.knee.rotation.x = 0.08 + Math.max(0, Math.cos(t * 5.2)) * 0.55;
      rig.legR.knee.rotation.x = 0.08 + Math.max(0, -Math.cos(t * 5.2)) * 0.55;
      rig.armL.sh.rotation.x = sw * 0.6;
      rig.armR.sh.rotation.x = -sw * 0.6;
      rig.armL.el.rotation.x = -0.25;
      rig.armR.el.rotation.x = -0.25;
    } else if (rig.state === 'horror') {
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, -0.14);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.72 + Math.sin(t * 14) * 0.04);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.72 - Math.sin(t * 14) * 0.04);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -1.25);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -1.25);
      setLilyExpression(rig, 'fear');
    }
  } else if (rig.type === 'ron') {
    updateEyeBlinkAndGaze(rig.eyeL, rig.eyeR, rig, dt, camPos, blend);
    const op =
      rig.state === 'horror'
        ? 0.45 + Math.sin(t * 3.5) * 0.25
        : 0.8 + Math.sin(t * 1.8) * 0.12;
    rig.fadeMats.forEach((m) => {
      m.opacity = op;
    });
    (rig.mouthCav.material as THREE.MeshBasicMaterial).opacity = op;

    if (talking) {
      rig.mouthJaw.position.y = -0.048 - talkEnv * 0.012;
      rig.mouthCav.scale.y = 0.25 + talkEnv * 1.3;
      rig.head.rotation.x = lerp(rig.head.rotation.x, Math.sin(t * 4.8) * 0.08);
      rig.head.rotation.y = lerp(rig.head.rotation.y, Math.sin(t * 2.1) * 0.14);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.68 + Math.sin(t * 4.8) * 0.2);
      rig.armR.sh.rotation.z = lerp(rig.armR.sh.rotation.z, 0.2 + Math.sin(t * 5.6) * 0.14);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.88 + Math.cos(t * 5.8) * 0.24);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.32 + Math.sin(t * 3.2) * 0.1);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.58);
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, 0);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, 0);
    } else if (rig.state === 'walk') {
      const sw = Math.sin(t * 4.2) * 0.35;
      rig.legL.hip.rotation.x = -sw;
      rig.legR.hip.rotation.x = sw;
      rig.armL.sh.rotation.x = sw * 0.5;
      rig.armR.sh.rotation.x = -sw * 0.5;
      rig.armL.el.rotation.x = -0.2;
      rig.armR.el.rotation.x = -0.2;
      rig.mouthJaw.position.y = lerp(rig.mouthJaw.position.y, -0.048);
      rig.mouthCav.scale.y = lerp(rig.mouthCav.scale.y, 0.22);
    } else {
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, 0);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, 0);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.08);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.08);
      rig.armR.sh.rotation.z = lerp(rig.armR.sh.rotation.z, 0);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.28);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.28);
      rig.head.rotation.y = Math.sin(t * 0.6) * 0.18;
      rig.mouthJaw.position.y = lerp(rig.mouthJaw.position.y, -0.048);
      rig.mouthCav.scale.y = lerp(rig.mouthCav.scale.y, 0.22);
    }
  } else if (rig.type === 'mother') {
    // Very long intervals without blinking (8.5-14s) for unsettling cold stare
    updateEyeBlinkAndGaze(
      rig.eyeL,
      rig.eyeR,
      rig,
      dt,
      camPos,
      blend * 0.55,
      8.5,
      14.0,
    );

    // Subtle drifting hair locks & delayed vintage skirt sway
    rig.hairLocks.forEach((lk, i) => {
      lk.rotation.z = Math.sin(t * 0.9 + i * 0.45) * 0.025;
    });
    const breath = 1 + Math.sin(t * 0.85) * 0.008;
    rig.spine.scale.set(breath, 1, breath);
    rig.skirt.rotation.z = lerp(
      rig.skirt.rotation.z,
      Math.sin(t * 0.7 - 0.6) * (rig.state === 'walk' ? 0.05 : 0.015),
    );

    // Occasional controlled head twitch/snap when idle or horror
    rig.snapTimer -= dt;
    if (rig.snapTimer <= 0) {
      rig.snapTimer = 5.5 + Math.random() * 5.0;
      rig.snapYawOffset = (Math.random() - 0.5) * 0.24;
    } else if (rig.snapTimer < 4.8) {
      rig.snapYawOffset = lerp(rig.snapYawOffset, 0);
    }

    if (talking) {
      rig.jaw.position.y = -0.0565 - talkEnv * 0.012;
      rig.mouthCav.scale.y = 0.22 + talkEnv * 1.35;
      rig.armR.sh.rotation.x = lerp(
        rig.armR.sh.rotation.x,
        -0.84 + Math.sin(t * 2.2) * 0.08,
      );
      rig.armR.el.rotation.x = lerp(
        rig.armR.el.rotation.x,
        -0.4 + Math.cos(t * 2.6) * 0.1,
      );
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.32);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.28);
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.06);
    } else if (rig.state === 'walk') {
      // Unnaturally smooth slow gliding walk
      const sw = Math.sin(t * 1.65) * 0.2;
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, -sw);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, sw);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, sw * 0.26);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -sw * 0.26);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.14);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.14);
      rig.jaw.position.y = lerp(rig.jaw.position.y, -0.0565);
      rig.mouthCav.scale.y = lerp(rig.mouthCav.scale.y, 0.18);
    } else {
      rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, 0);
      rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, 0);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.04);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.04);
      rig.armL.el.rotation.x = lerp(rig.armL.el.rotation.x, -0.16);
      rig.armR.el.rotation.x = lerp(rig.armR.el.rotation.x, -0.16);
      rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.02);
      rig.jaw.position.y = lerp(rig.jaw.position.y, -0.0565);
      rig.mouthCav.scale.y = lerp(rig.mouthCav.scale.y, 0.18);
    }

    if (camPos && (rig.state === 'horror' || rig.state === 'idle' || talking)) {
      rig.head.getWorldPosition(_worldPos);
      _dir.copy(camPos).sub(_worldPos);
      const targetYaw =
        Math.atan2(_dir.x, _dir.z) - rig.root.rotation.y + rig.snapYawOffset;
      const clamped = Math.max(
        -1.05,
        Math.min(1.05, Math.atan2(Math.sin(targetYaw), Math.cos(targetYaw))),
      );
      const headSpeed = rig.snapTimer > 5.0 ? Math.min(1, dt * 16) : Math.min(1, dt * 3.2);
      rig.head.rotation.y += (clamped - rig.head.rotation.y) * headSpeed;
      rig.head.rotation.z = lerp(rig.head.rotation.z, rig.snapYawOffset * 0.22);
    }
  } else if (rig.type === 'doll') {
    rig.head.rotation.z = 0.22 + Math.sin(t * 0.9) * 0.06;
    if (talking) {
      rig.jawPivot.position.y = -0.036 - talkEnv * 0.008;
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.9 + Math.sin(t * 6.5) * 0.16);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.9 - Math.sin(t * 6.5) * 0.16);
      rig.head.rotation.x = lerp(rig.head.rotation.x, Math.sin(t * 5.2) * 0.14);
    } else if (rig.state === 'horror') {
      rig.head.rotation.y = Math.sin(t * 2.5) * 0.45;
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, -0.5);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, -0.5);
      rig.jawPivot.position.y = lerp(rig.jawPivot.position.y, -0.036);
    } else {
      rig.head.rotation.y = lerp(rig.head.rotation.y, Math.sin(t * 0.5) * 0.12);
      rig.armL.sh.rotation.x = lerp(rig.armL.sh.rotation.x, 0);
      rig.armR.sh.rotation.x = lerp(rig.armR.sh.rotation.x, 0);
      rig.jawPivot.position.y = lerp(rig.jawPivot.position.y, -0.036);
    }

    if (camPos) {
      rig.glassEyePivot.getWorldPosition(_worldPos);
      _dir.copy(camPos).sub(_worldPos);
      const angY = Math.atan2(_dir.x, _dir.z) - rig.root.rotation.y;
      rig.glassEyePivot.rotation.y = Math.max(
        -0.4,
        Math.min(0.4, Math.atan2(Math.sin(angY), Math.cos(angY))),
      );
    }
  }
}
