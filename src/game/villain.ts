import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { RedFaceRig } from './characters';
import { createDemonVfx } from './villainVfx';

/**
 * FULL 360° SOLID SCULPTED 3D DEMONIC BEAST
 * Zero flat extrusion walls, zero pixelated ridges, zero seams from ANY viewing angle.
 * - Preserves the terrifying demonic face: broad brow, sunken dark sockets with crimson-amber glints,
 *   skeletal nose ridge, wide grinning snarling jaw with real dark cavity & individual jagged sharp teeth,
 *   thick curved ringed horns rooted firmly into the skull.
 * - Raised boldly atop a thick, corded, muscular 3D NECK & dorsal trapezius bridge (never buried in chest).
 * - Smooth, organic, muscular 360° anatomy: continuous V-taper torso, rounded boulder shoulders,
 *   sculpted pectorals/ribs/abs (subtle organic depth, never boxy balls), dorsal spine ridges,
 *   rounded powerful arms with swept elbow spurs, enormous 5-digit hands with 1.5x curved obsidian talons,
 *   seamless thighs, bony kneecaps, semi-digitigrade calves & wide 4-toed clawed feet flush on y = 0.
 * - High-resolution matte dark crimson/burgundy/charcoal muscle-fiber PBR maps (albedo + smooth Sobel normal + roughness).
 */

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function gauss2(dx: number, dy: number, sx: number, sy: number): number {
  return Math.exp(-((dx * dx) / (2 * sx * sx) + (dy * dy) / (2 * sy * sy)));
}

function hash3(ix: number, iy: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

/** Smooth low-amplitude organic FBM (gives real flesh depth without ugly crumpled tinfoil!) */
function fbm3(x: number, y: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.02;
    amp *= 0.48;
  }
  return sum / norm;
}

function displaceSoftOrganic(
  geo: THREE.BufferGeometry,
  amp: number,
  freq: number,
  seedOffset = 0,
): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const d = (fbm3(x * freq + seedOffset, y * freq - seedOffset * 0.6, z * freq + seedOffset * 0.4, 3) - 0.5) * amp;
    pos.setXYZ(i, x + nrm.getX(i) * d, y + nrm.getY(i) * d, z + nrm.getZ(i) * d);
  }
  geo.computeVertexNormals();
}

// ---------------------------------------------------------------------------
// Smooth 360° Parametric Loft, Tube & Crest Builders
// ---------------------------------------------------------------------------

interface LoftSection {
  y: number;
  cx?: number;
  cz?: number;
  rx: number;
  rz: number;
  shape?: (theta: number) => number;
}

function createSmoothLoft(
  sections: LoftSection[],
  radialSegs: number,
  mat: THREE.Material,
  uvRepeatY = 1.6,
  capTop = true,
  capBottom = true,
): THREE.Mesh {
  const rings = sections.length;
  const stride = radialSegs + 1;
  const vertCount = rings * stride + (capTop ? 1 : 0) + (capBottom ? 1 : 0);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const yMin = sections[0].y;
  const yMax = sections[rings - 1].y;
  const ySpan = Math.max(0.001, Math.abs(yMax - yMin));

  for (let r = 0; r < rings; r++) {
    const s = sections[r];
    const cx = s.cx ?? 0;
    const cz = s.cz ?? 0;
    const vCoord = ((s.y - yMin) / ySpan) * uvRepeatY;
    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const th = u * Math.PI * 2;
      const m = s.shape ? s.shape(th) : 1;
      const idx = r * stride + j;
      positions[idx * 3] = cx + Math.cos(th) * s.rx * m;
      positions[idx * 3 + 1] = s.y;
      positions[idx * 3 + 2] = cz + Math.sin(th) * s.rz * m;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = vCoord;
    }
  }

  const flip = yMax < yMin;
  for (let r = 0; r < rings - 1; r++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = r * stride + j;
      const b = a + 1;
      const c = (r + 1) * stride + j;
      const d = c + 1;
      if (!flip) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }

  let extra = rings * stride;
  if (capBottom) {
    const s0 = sections[0];
    positions[extra * 3] = s0.cx ?? 0;
    positions[extra * 3 + 1] = s0.y;
    positions[extra * 3 + 2] = s0.cz ?? 0;
    uvs[extra * 2] = 0.5;
    uvs[extra * 2 + 1] = 0;
    for (let j = 0; j < radialSegs; j++) {
      if (!flip) indices.push(extra, j, j + 1);
      else indices.push(extra, j + 1, j);
    }
    extra++;
  }
  if (capTop) {
    const s1 = sections[rings - 1];
    const base = (rings - 1) * stride;
    positions[extra * 3] = s1.cx ?? 0;
    positions[extra * 3 + 1] = s1.y;
    positions[extra * 3 + 2] = s1.cz ?? 0;
    uvs[extra * 2] = 0.5;
    uvs[extra * 2 + 1] = uvRepeatY;
    for (let j = 0; j < radialSegs; j++) {
      if (!flip) indices.push(extra, base + j + 1, base + j);
      else indices.push(extra, base + j, base + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeSmoothTube(
  pts: [number, number, number][],
  rStart: number,
  rEnd: number,
  mat: THREE.Material,
  tubSegs = 16,
  radSegs = 10,
  grooveAmp = 0,
  grooveFreq = 18,
  radiusPow = 1.0,
  scaleX = 1.0,
  scaleY = 1.0,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
  const geo = new THREE.TubeGeometry(curve, tubSegs, 1, radSegs, false);
  const pos = geo.attributes.position;
  for (let i = 0; i <= tubSegs; i++) {
    const t = i / tubSegs;
    const center = curve.getPointAt(t);
    const groove =
      grooveAmp > 0
        ? 1 + Math.sin(t * Math.PI * grooveFreq) * grooveAmp * (1 - t * 0.45)
        : 1;
    const rad = Math.max(
      0.0008,
      (rStart * Math.pow(1 - t, radiusPow) + rEnd * Math.pow(t, 1.08)) * groove,
    );
    for (let j = 0; j <= radSegs; j++) {
      const idx = i * (radSegs + 1) + j;
      pos.setXYZ(
        idx,
        center.x + (pos.getX(idx) - center.x) * rad * scaleX,
        center.y + (pos.getY(idx) - center.y) * rad * scaleY,
        center.z + (pos.getZ(idx) - center.z) * rad,
      );
    }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeBoneCrest(
  baseLen: number,
  height: number,
  thickness: number,
  sweepZ: number,
  mat: THREE.Material,
): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(0, -baseLen * 0.5);
  s.quadraticCurveTo(height * 0.56, -baseLen * 0.14, height, sweepZ);
  s.quadraticCurveTo(height * 0.42, baseLen * 0.24, 0, baseLen * 0.5);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.52,
    bevelSize: thickness * 0.36,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// High-Res Smooth Matte PBR Textures (Deep Crimson / Burgundy / Charcoal Hide)
// ---------------------------------------------------------------------------

function buildNormalFromHeight(
  height: Float32Array,
  W: number,
  H: number,
  strength: number,
): THREE.CanvasTexture {
  const nc = document.createElement('canvas');
  nc.width = W;
  nc.height = H;
  const ng = nc.getContext('2d')!;
  const img = ng.createImageData(W, H);
  const d = img.data;

  const at = (x: number, y: number) =>
    height[(((y % H) + H) % H) * W + (((x % W) + W) % W)];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))) * strength;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))) * strength;
      const dz = 1.0;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * W + x) * 4;
      d[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ng.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(nc);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildDemonHidePBR(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1024;
  const height = new Float32Array(W * H);
  const bloodMask = new Float32Array(W * H);
  const rand = seededRand(74211);

  for (let y = 0; y < H; y++) {
    const ty = y / H;
    const ay = ty * Math.PI * 2;
    const sy = Math.sin(ay);
    const cy = Math.cos(ay);
    for (let x = 0; x < W; x++) {
      const tx = x / W;
      const ax = tx * Math.PI * 2;
      const sx = Math.sin(ax);
      const cx = Math.cos(ax);

      // High-detail flayed striated muscle fibers, deep organic leather folds & micro pores
      const nBase = fbm3(cx * 2.4 + 1.1, sy * 2.4 + 3.4, sx * 2.4 + cy * 1.4, 4);
      const nMid = fbm3(cx * 7.2 - 2.3, sy * 7.2 + 1.8, sx * 7.2 - cy * 3.1, 3);
      const nFine = fbm3(cx * 16.5 + 3.7, sy * 16.5 - 2.2, sx * 16.5 + cy * 1.9, 2);
      const nPore = fbm3(cx * 32.0 + 4.1, sy * 32.0 - 1.5, sx * 32.0 + cy * 2.3, 2);
      const striation = Math.sin((tx * 28 + nBase * 3.1) * Math.PI * 2) * 0.5 + 0.5;
      const fold = 1 - Math.abs(nMid - 0.5) * 1.85;
      height[y * W + x] = clamp01(
        nBase * 0.36 + nMid * 0.22 + striation * 0.18 + nFine * 0.1 + nPore * 0.06 + clamp01(fold) * 0.08,
      );

      // Glistening vertical dripping gore & pooled blood patches
      const dripNoise = fbm3(cx * 4.2 + 9.4, sy * 1.6 - 4.1, sx * 4.2 + ty * 3.2, 3);
      bloodMask[y * W + x] = smoothstep(0.56, 0.84, dripNoise);
    }
  }

  // Etched deep lacerations, branching pulsing veins & fresh wet blood streaks
  const vC = document.createElement('canvas');
  vC.width = W;
  vC.height = H;
  const vg = vC.getContext('2d')!;
  vg.fillStyle = '#808080';
  vg.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    let px = rand() * W;
    let py = rand() * H;
    const isVein = i < 64;
    const isScar = i >= 104;
    vg.strokeStyle = isVein
      ? 'rgba(198,198,198,0.48)'
      : isScar
        ? 'rgba(20,20,20,0.78)'
        : 'rgba(48,48,48,0.52)';
    vg.lineWidth = isScar ? 2.6 + rand() * 3.2 : isVein ? 1.8 + rand() * 2.2 : 1.5 + rand() * 2.5;
    vg.beginPath();
    vg.moveTo(px, py);
    const steps = isScar ? 5 : 7;
    for (let s = 0; s < steps; s++) {
      px += (rand() - 0.5) * (isScar ? 68 : 84);
      py += (rand() - 0.5) * (isScar ? 88 : 112);
      vg.lineTo(px, py);
    }
    vg.stroke();
  }
  // Vertical wet gore drips painted into height & blood mask
  const bC = document.createElement('canvas');
  bC.width = W;
  bC.height = H;
  const bg = bC.getContext('2d')!;
  bg.fillStyle = '#000000';
  bg.fillRect(0, 0, W, H);
  for (let i = 0; i < 95; i++) {
    let px = rand() * W;
    let py = rand() * H;
    const len = 8 + rand() * 16;
    bg.strokeStyle = `rgba(255,255,255,${0.32 + rand() * 0.55})`;
    bg.lineWidth = 2.0 + rand() * 5.8;
    bg.lineCap = 'round';
    bg.beginPath();
    bg.moveTo(px, py);
    for (let s = 0; s < len; s++) {
      px += (rand() - 0.5) * 10;
      py += 10 + rand() * 16;
      bg.lineTo(px, py);
    }
    bg.stroke();
  }
  const vd = vg.getImageData(0, 0, W, H).data;
  const bd = bg.getImageData(0, 0, W, H).data;
  for (let i = 0; i < W * H; i++) {
    const k = (vd[i * 4] - 128) / 255;
    height[i] = clamp01(height[i] + k * 0.48);
    bloodMask[i] = clamp01(bloodMask[i] + (bd[i * 4] / 255) * 0.72);
  }

  const colorC = document.createElement('canvas');
  colorC.width = W;
  colorC.height = H;
  const cg = colorC.getContext('2d')!;
  const cImg = cg.createImageData(W, H);
  const cd = cImg.data;

  const roughC = document.createElement('canvas');
  roughC.width = W;
  roughC.height = H;
  const rg = roughC.getContext('2d')!;
  const rImg = rg.createImageData(W, H);
  const rd = rImg.data;

  for (let i = 0; i < W * H; i++) {
    const px = i % W;
    const py = Math.floor(i / W);
    const ax = (px / W) * Math.PI * 2;
    const ay = (py / H) * Math.PI * 2;
    const h = height[i];
    const bWet = bloodMask[i];
    const gNoise = (rand() - 0.5) * 8;

    // Multi-tone horror palette: dark red, charred necrotic black,
    // sickly decaying yellow/ochre, pale ash & glistening wet arterial blood (no violet).
    const patch = fbm3(Math.cos(ax) * 2.1 + 7.2, Math.sin(ay) * 2.1 - 3.4, Math.sin(ax) * 2.1 + Math.cos(ay) * 1.3, 3);
    const yellowPatch = fbm3(Math.cos(ax) * 3.8 + 2.3, Math.sin(ay) * 3.8 - 6.1, Math.sin(ax) * 3.2 + Math.cos(ay) * 2.0, 3);
    const blackPatch = fbm3(Math.cos(ax) * 2.8 - 1.9, Math.sin(ay) * 2.8 + 2.4, Math.cos(ax) * 3.1 + Math.sin(ay) * 1.7, 3);
    const veinMask = smoothstep(0.5, 0.78, fbm3(Math.cos(ax) * 5.6 - 1.4, Math.sin(ay) * 5.6 + 2.8, Math.sin(ax) * 4.8, 2));
    const shadowCrease = smoothstep(0.36, 0.05, h);
    const ridgeHi = smoothstep(0.62, 0.96, h);

    // Base dark clotted crimson / rotten burgundy flesh (NOT flat bright red)
    const cherryMix = smoothstep(0.32, 0.72, patch) * 0.62;
    let r = 34 + h * 76;
    let g = 5 + Math.pow(h, 1.4) * 14;
    let b = 5 + Math.pow(h, 1.4) * 10;
    r = r * (1 - cherryMix) + (68 + h * 54) * cherryMix;
    g = g * (1 - cherryMix) + (6 + h * 10) * cherryMix;
    b = b * (1 - cherryMix) + (6 + h * 8) * cherryMix;

    // Sickly diseased yellow-ochre / sulfur pus mottling
    const yellowMix = smoothstep(0.5, 0.82, yellowPatch) * (0.45 + ridgeHi * 0.42);
    r = r * (1 - yellowMix) + (168 + ridgeHi * 52) * yellowMix;
    g = g * (1 - yellowMix) + (132 + ridgeHi * 46) * yellowMix;
    b = b * (1 - yellowMix) + (24 + ridgeHi * 18) * yellowMix;

    // Subtle corpse olive-grey edge decay on transitions
    const decayBand = smoothstep(0.44, 0.56, yellowPatch) * smoothstep(0.68, 0.56, yellowPatch) * 0.55;
    r = r * (1 - decayBand) + 64 * decayBand;
    g = g * (1 - decayBand) + 68 * decayBand;
    b = b * (1 - decayBand) + 32 * decayBand;

    // Charred / necrotic obsidian-black rot spreading across torso & deep valleys
    const blackMix = clamp01(smoothstep(0.44, 0.76, blackPatch) * 0.78 + shadowCrease * 0.86);
    r = r * (1 - blackMix) + 11 * blackMix;
    g = g * (1 - blackMix) + 8 * blackMix;
    b = b * (1 - blackMix) + 7 * blackMix;

    // Dark dried-blood / charred black branching veins
    r = r * (1 - veinMask * 0.62) + 26 * (veinMask * 0.62);
    g = g * (1 - veinMask * 0.68) + 6 * (veinMask * 0.68);
    b = b * (1 - veinMask * 0.68) + 5 * (veinMask * 0.68);

    // Glistening fresh wet arterial blood streaks & dark clotted gore drips
    const bloodCore = smoothstep(0.3, 0.9, bWet);
    r = r * (1 - bWet * 0.72) + (142 + ridgeHi * 62) * (bWet * 0.72);
    g = g * (1 - bWet * 0.82) + (5 + bloodCore * 6) * (bWet * 0.82);
    b = b * (1 - bWet * 0.82) + (8 + bloodCore * 6) * (bWet * 0.82);

    // Subtle pale bone-yellow sheen on sharpest ridges
    r += ridgeHi * 14;
    g += ridgeHi * 10;
    b += ridgeHi * 6;

    cd[i * 4] = Math.max(5, Math.min(255, Math.round(r + gNoise)));
    cd[i * 4 + 1] = Math.max(3, Math.min(255, Math.round(g + gNoise * 0.35)));
    cd[i * 4 + 2] = Math.max(4, Math.min(255, Math.round(b + gNoise * 0.35)));
    cd[i * 4 + 3] = 255;

    // Extreme wet-vs-matte contrast: glistening blood (0.16..0.30) vs dead charred/yellowed hide (0.76..0.94)
    const dryRough = 238 - h * 46 + blackMix * 16;
    const wetRough = 40 + (1 - h) * 32;
    const rv = Math.max(38, Math.min(244, Math.round(dryRough * (1 - bWet * 0.88) + wetRough * (bWet * 0.88) + (rand() - 0.5) * 8)));
    rd[i * 4] = rv;
    rd[i * 4 + 1] = rv;
    rd[i * 4 + 2] = rv;
    rd[i * 4 + 3] = 255;
  }

  cg.putImageData(cImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorC);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);

  const normalMap = buildNormalFromHeight(height, W, H, 2.35);
  normalMap.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);

  return { colorMap, normalMap, roughnessMap };
}

function buildHornBonePBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const W = 256;
  const H = 256;
  const height = new Float32Array(W * H);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  const d = img.data;
  const rand = seededRand(61209);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = x / W;
      const ring = Math.sin(t * Math.PI * 28 + fbm3(t * 8, (y / H) * 6, 1.4, 2) * 2.0) * 0.5 + 0.5;
      const streak = fbm3(t * 3.5, (y / H) * 18, 2.7, 3);
      const h = clamp01(ring * 0.62 + streak * 0.38);
      height[y * W + x] = h;

      // Horrifying horns: blood-soaked dark crimson root -> burnt umber & sickly aged yellow-amber bone -> charred black tip
      const baseBlood = smoothstep(0.28, 0.0, t);
      const midSoot = Math.exp(-Math.pow((t - 0.28) / 0.14, 2));
      const tipChar = smoothstep(0.42, 0.92, t);
      let r = 132 + h * 74;
      let gr = 104 + h * 58;
      let b = 42 + h * 26;
      // Dark burnt-umber soot stain above bloody root
      r = r * (1 - midSoot * 0.45) + 46 * (midSoot * 0.45);
      gr = gr * (1 - midSoot * 0.55) + 22 * (midSoot * 0.55);
      b = b * (1 - midSoot * 0.55) + 14 * (midSoot * 0.55);
      // Fresh blood creeping up from skull root
      r = r * (1 - baseBlood * 0.72) + 148 * (baseBlood * 0.72);
      gr = gr * (1 - baseBlood * 0.84) + 10 * (baseBlood * 0.84);
      b = b * (1 - baseBlood * 0.86) + 10 * (baseBlood * 0.86);
      // Charred black upper curve
      const dk = 1 - tipChar * 0.88;
      const n = (rand() - 0.5) * 9;

      const idx = (y * W + x) * 4;
      d[idx] = Math.max(8, Math.min(255, Math.round(r * dk + n)));
      d[idx + 1] = Math.max(6, Math.min(255, Math.round(gr * dk + n)));
      d[idx + 2] = Math.max(8, Math.min(255, Math.round(b * dk + n)));
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(4, maxAnisotropy);

  const normalMap = buildNormalFromHeight(height, W, H, 1.9);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = Math.min(4, maxAnisotropy);

  return { map, normalMap };
}

// ---------------------------------------------------------------------------
// Matching-Palette High-Res Facial Skin PBR (Wrinkles, Pores, Leathery Folds)
// Uses the EXACT same dark burgundy / charcoal palette as buildDemonHidePBR.
// ---------------------------------------------------------------------------

function buildDemonFacePBR(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 512;
  const height = new Float32Array(W * H);
  const rand = seededRand(91423);

  for (let y = 0; y < H; y++) {
    const tv = y / H; // 0 = crown, 1 = under-chin
    const ay = tv * Math.PI * 2;
    const sy = Math.sin(ay);
    const cy = Math.cos(ay);

    for (let x = 0; x < W; x++) {
      const tu = x / W; // 0.5 = center front face
      const ax = tu * Math.PI * 2;
      const sx = Math.sin(ax);
      const cx = Math.cos(ax);

      // Base organic dermal heightfield matching torso roughness & leather grain
      const nMacro = fbm3(cx * 3.0 + 2.1, sy * 3.0 + 0.7, sx * 3.0 + cy * 1.9, 4);
      const nMid = fbm3(cx * 9.5 - 1.4, sy * 9.5 + 3.2, sx * 9.5 - cy * 2.1, 3);
      const nPore = fbm3(cx * 22.0 + 4.3, sy * 22.0 - 2.6, sx * 22.0 + cy * 1.2, 2);

      let h = nMacro * 0.48 + nMid * 0.28 + nPore * 0.16;

      // Subtle anatomical forehead/brow wrinkles & glabella frown creases (centered on front face)
      const dx = tu - 0.5;
      const frontMask = smoothstep(0.28, 0.43, 1 - Math.abs(dx) * 2.6);

      // Arched forehead tension creases
      const fhBand = smoothstep(0.16, 0.25, tv) * smoothstep(0.41, 0.33, tv);
      const fhWave = Math.sin((tv - Math.abs(dx) * 0.22) * 145 + nMacro * 2.4);
      h += fhWave * 0.085 * fhBand * frontMask;

      // Deep vertical glabella frown furrows between the brows
      const glabBand = smoothstep(0.28, 0.35, tv) * smoothstep(0.49, 0.42, tv);
      const glabLines =
        -Math.exp(-Math.pow((dx - 0.014) / 0.008, 2)) -
        Math.exp(-Math.pow((dx + 0.014) / 0.008, 2)) -
        Math.exp(-Math.pow(dx / 0.007, 2)) * 0.7;
      h += glabLines * 0.13 * glabBand;

      // Radiating crow's feet & under-eye stress creases
      const underEye =
        gauss2(Math.abs(dx) - 0.088, tv - 0.515, 0.045, 0.028);
      const eyeWave = Math.sin((tv * 120 + Math.abs(dx) * 90) + nMid * 3.0);
      h += eyeWave * 0.075 * underEye;

      // Deep organic nasolabial folds flanking the muzzle
      const nLabL = Math.exp(-Math.pow((dx + 0.068 + (tv - 0.54) * 0.48) / 0.011, 2));
      const nLabR = Math.exp(-Math.pow((dx - 0.068 - (tv - 0.54) * 0.48) / 0.011, 2));
      const nLabBand = smoothstep(0.51, 0.56, tv) * smoothstep(0.76, 0.68, tv);
      h -= (nLabL + nLabR) * 0.12 * nLabBand;

      // Snarling horizontal wrinkles across upper nasal bridge
      const noseWrinkle = gauss2(dx, tv - 0.505, 0.042, 0.032);
      h += Math.sin(tv * 210 + nMid * 1.8) * 0.075 * noseWrinkle;

      // Leathery cellular crack micro-pattern (subtle ridges, zero scribbles)
      const cell = Math.abs(nMid - 0.5) * 2;
      h -= smoothstep(0.18, 0.0, cell) * 0.085;

      // Sculpted ancient asymmetrical scar cutting across left brow into cheekbone
      const scarDist = Math.abs(dx + 0.068 - (tv - 0.43) * 0.34);
      const scarMask =
        smoothstep(0.012, 0.0025, scarDist) *
        smoothstep(0.28, 0.34, tv) *
        smoothstep(0.62, 0.55, tv);
      const scarRim =
        smoothstep(0.024, 0.011, scarDist) *
        smoothstep(0.004, 0.012, scarDist) *
        smoothstep(0.28, 0.34, tv) *
        smoothstep(0.62, 0.55, tv);
      h = h - scarMask * 0.22 + scarRim * 0.07;

      height[y * W + x] = clamp01(h);
    }
  }

  const colorC = document.createElement('canvas');
  colorC.width = W;
  colorC.height = H;
  const cg = colorC.getContext('2d')!;
  const cImg = cg.createImageData(W, H);
  const cd = cImg.data;

  const roughC = document.createElement('canvas');
  roughC.width = W;
  roughC.height = H;
  const rg = roughC.getContext('2d')!;
  const rImg = rg.createImageData(W, H);
  const rd = rImg.data;

  for (let i = 0; i < W * H; i++) {
    const px = i % W;
    const py = Math.floor(i / W);
    const ax = (px / W) * Math.PI * 2;
    const ay = (py / H) * Math.PI * 2;
    const h = height[i];
    const gNoise = (rand() - 0.5) * 6;

    // Multi-tone horror facial skin: dark clotted red, charred black shadows,
    // sunken dark eye sockets, sickly yellow-ochre rot & blood streaks (no violet).
    const pyN = py / H;
    const pxN = px / W;
    const dx = pxN - 0.5;
    const patch = fbm3(Math.cos(ax) * 2.0 + 4.8, Math.sin(ay) * 2.0 - 2.1, Math.sin(ax) * 2.0 + Math.cos(ay) * 1.3, 3);
    const yellowPatch = fbm3(Math.cos(ax) * 4.0 + 6.1, Math.sin(ay) * 4.0 - 1.7, Math.cos(ay) * 3.1, 3);
    const blackPatch = fbm3(Math.cos(ax) * 2.6 - 1.8, Math.sin(ay) * 2.6 - 3.3, Math.sin(ax) * 2.9, 3);
    const veinMask = smoothstep(0.5, 0.8, fbm3(Math.cos(ax) * 5.2 + 1.2, Math.sin(ay) * 5.2 - 2.2, Math.sin(ax) * 4.5, 2));
    const bloodDrip = smoothstep(0.58, 0.84, fbm3(Math.cos(ax) * 6.5 + 8.1, Math.sin(ay) * 2.0 - 4.0, pyN * 4.6, 3));
    const shadowCrease = smoothstep(0.35, 0.05, h);
    const ridgeHi = smoothstep(0.62, 0.96, h);

    // Dark sunken eye sockets & charred mouth/temple periphery
    const eyeShadow =
      gauss2(Math.abs(dx) - 0.088, pyN - 0.47, 0.075, 0.068);
    const browChar = gauss2(dx, pyN - 0.36, 0.16, 0.075) * smoothstep(0.45, 0.78, blackPatch);
    const mouthBlood = gauss2(dx, pyN - 0.69, 0.14, 0.095);

    // Base dark clotted blood-crimson
    const cherryMix = smoothstep(0.34, 0.72, patch) * 0.58;
    let r = 36 + h * 78;
    let g = 6 + Math.pow(h, 1.4) * 15;
    let b = 6 + Math.pow(h, 1.4) * 11;
    r = r * (1 - cherryMix) + (66 + h * 52) * cherryMix;
    g = g * (1 - cherryMix) + (6 + h * 10) * cherryMix;
    b = b * (1 - cherryMix) + (6 + h * 9) * cherryMix;

    // Sickly diseased yellow-ochre high brow/cheekbone/forehead mottling
    const yellowMix = smoothstep(0.5, 0.82, yellowPatch) * (0.42 + ridgeHi * 0.44);
    r = r * (1 - yellowMix) + (176 + ridgeHi * 48) * yellowMix;
    g = g * (1 - yellowMix) + (138 + ridgeHi * 44) * yellowMix;
    b = b * (1 - yellowMix) + (26 + ridgeHi * 18) * yellowMix;

    // Charred obsidian-black wrinkles, eye hollows, deep scars & decaying patches
    const blackMix = clamp01(shadowCrease * 0.84 + smoothstep(0.46, 0.78, blackPatch) * 0.66 + browChar * 0.65 + eyeShadow * 0.78);
    r = r * (1 - blackMix) + 11 * blackMix;
    g = g * (1 - blackMix) + 7 * blackMix;
    b = b * (1 - blackMix) + 6 * blackMix;

    // Dark dried-blood / black pulsing veins under facial skin
    r = r * (1 - veinMask * 0.56) + 28 * (veinMask * 0.56);
    g = g * (1 - veinMask * 0.64) + 6 * (veinMask * 0.64);
    b = b * (1 - veinMask * 0.64) + 6 * (veinMask * 0.64);

    // Wet fresh blood drips & smeared arterial gore around jaw/muzzle
    const wetBlood = clamp01(bloodDrip * 0.72 + mouthBlood * 0.68);
    r = r * (1 - wetBlood * 0.76) + (148 + ridgeHi * 56) * (wetBlood * 0.76);
    g = g * (1 - wetBlood * 0.86) + 6 * (wetBlood * 0.86);
    b = b * (1 - wetBlood * 0.86) + 9 * (wetBlood * 0.86);

    r += ridgeHi * 12;
    g += ridgeHi * 8;
    b += ridgeHi * 6;

    cd[i * 4] = Math.max(5, Math.min(255, Math.round(r + gNoise)));
    cd[i * 4 + 1] = Math.max(3, Math.min(255, Math.round(g + gNoise * 0.35)));
    cd[i * 4 + 2] = Math.max(4, Math.min(255, Math.round(b + gNoise * 0.35)));
    cd[i * 4 + 3] = 255;

    // Wet glistening blood around mouth/streaks vs matte bruised/charred/yellowed hide
    const dryRough = 234 - h * 52 + blackMix * 16;
    const wetRough = 42 + (1 - h) * 30;
    const rv = Math.max(40, Math.min(242, Math.round(dryRough * (1 - wetBlood * 0.82) + wetRough * (wetBlood * 0.82) + (rand() - 0.5) * 8)));
    rd[i * 4] = rv;
    rd[i * 4 + 1] = rv;
    rd[i * 4 + 2] = rv;
    rd[i * 4 + 3] = 255;
  }

  cg.putImageData(cImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorC);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);

  const normalMap = buildNormalFromHeight(height, W, H, 1.85);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);

  return { colorMap, normalMap, roughnessMap };
}

// ---------------------------------------------------------------------------
// Terrifying Sculpted 3D Demonic Skull, Muzzle, Ears, Mandible & Curved Fangs
// ---------------------------------------------------------------------------

function sculptDemonicSkullGeo(): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 96, 72, -Math.PI / 2, Math.PI * 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0.5 = front (+Z)
    const v = 1 - uv.getY(i); // 0 = crown, 1 = bottom
    const x0 = pos.getX(i);
    const y0 = pos.getY(i);
    const z0 = pos.getZ(i);

    const du = u - 0.5;
    const adu = Math.abs(du);

    // Massive, heavy, angular predatory cranium (no egg silhouette!)
    let x = x0 * 0.198;
    let y = y0 * 0.25;
    let z = z0 * 0.232;

    // Upper cranial vault: angular sagittal crown, flattened temples, sweeping occipital bone at back
    if (y0 > 0) {
      const k = smoothstep(0.0, 0.85, y0);
      // Slight lateral flare at parietal bosses, tapering to angular crest at crown
      x *= 1 + k * 0.14 - smoothstep(0.62, 1.0, y0) * 0.28;
      y -= smoothstep(0.76, 1.0, y0) * 0.018;

      // Central sagittal ridge running front-to-back across crown
      const sag = Math.exp(-Math.pow(x0 / 0.22, 2)) * smoothstep(0.18, 0.85, y0);
      y += sag * 0.022;

      // Flattened/hollowed temporal fossae behind the brow
      const tempHollow =
        gauss2(adu - 0.215, v - 0.36, 0.068, 0.088) *
        smoothstep(-0.35, 0.45, z0);
      x -= Math.sign(x0) * tempHollow * 0.032;

      // Sweeping rear occipital skull shelf anchoring smoothly into the upper neck
      if (z0 < -0.1) {
        const rear = Math.pow(-z0, 1.2);
        z -= rear * 0.056 * (1 - smoothstep(0.65, 1.0, y0) * 0.55);
        y += smoothstep(0.1, 0.65, y0) * rear * 0.012;
      }
    } else {
      // Lower skull: strong wide maxillary base above the jaw hinge, tapering inward to the muzzle
      const lk = smoothstep(0.0, -0.95, y0);
      x *= 1 - lk * 0.24;
      // Tuck rear underside cleanly into the thick muscular neck
      if (z0 < -0.05) {
        z += lk * 0.045;
      } else {
        // Projecting forward demonic maxillary muzzle!
        z += lk * 0.072 * smoothstep(0.0, 0.72, z0);
      }
    }

    // Prominent angular cheekbones (zygomatic arches sweeping outward and backward toward ears)
    const cheek = gauss2(adu - 0.145, v - 0.525, 0.062, 0.04);
    const zygoArch =
      gauss2(adu - 0.215, v - 0.51, 0.055, 0.026) * smoothstep(-0.45, 0.3, z0);
    x += Math.sign(x0) * (cheek * 0.054 + zygoArch * 0.038);
    z += cheek * 0.046 * smoothstep(-0.1, 0.75, z0);

    // Subtle organic asymmetry (left side slightly sharper/more scarred, right heavier)
    if (x0 < 0) {
      x -= gauss2(du + 0.155, v - 0.5, 0.045, 0.038) * 0.008;
    }

    const front = smoothstep(0.0, 0.42, z0);
    if (front > 0) {
      // Steep angular frontal forehead bone with dual boss ridges & central furrow
      const fhBossL = gauss2(du + 0.088, v - 0.275, 0.062, 0.056);
      const fhBossR = gauss2(du - 0.088, v - 0.275, 0.062, 0.056);
      const fhFurrow = gauss2(du, v - 0.295, 0.022, 0.062);
      z += (fhBossL * 0.034 + fhBossR * 0.034 - fhFurrow * 0.026) * front;

      // Aggressive overhanging V-shaped supraorbital brow ridges
      const browCurveV = 0.368 + (0.14 - Math.min(0.14, adu)) * -0.46;
      const browL = gauss2(du + 0.082, v - browCurveV, 0.082, 0.034);
      const browR = gauss2(du - 0.082, v - browCurveV, 0.082, 0.034);
      const glabellaPit = gauss2(du, v - 0.398, 0.02, 0.044);
      z += ((browL + browR) * 0.088 - glabellaPit * 0.046) * front;
      // Drop brow ledge down slightly over outer eye edge for ferocious scowl
      y -= (browL + browR) * 0.016 * front;

      // Deeply hollowed caverns for the predatory eye sockets
      const socL = gauss2(du + 0.082, v - 0.465, 0.055, 0.042);
      const socR = gauss2(du - 0.082, v - 0.465, 0.055, 0.042);
      z -= (socL + socR) * 0.118 * front;

      // Lower orbital rim bone shelf right under each socket
      const rimL = gauss2(du + 0.084, v - 0.514, 0.052, 0.016);
      const rimR = gauss2(du - 0.084, v - 0.514, 0.052, 0.016);
      z += (rimL + rimR) * 0.036 * front;

      // Deep hollowed sub-zygomatic cheek cavities creating skull-like tension
      const hL = gauss2(du + 0.118, v - 0.618, 0.046, 0.052);
      const hR = gauss2(du - 0.118, v - 0.618, 0.046, 0.052);
      z -= (hL + hR) * 0.048 * front;

      // Projecting non-human demonic MUZZLE & nasal bridge
      const muzzleBulk = gauss2(du, v - 0.615, 0.095, 0.088);
      z += muzzleBulk * 0.056 * front;

      const nBridge = gauss2(du, v - 0.488, 0.025, 0.084);
      const nTip = gauss2(du, v - 0.562, 0.034, 0.026);
      const nWing = gauss2(adu - 0.044, v - 0.578, 0.022, 0.028);
      const nCav =
        gauss2(du + 0.028, v - 0.588, 0.017, 0.028) +
        gauss2(du - 0.028, v - 0.588, 0.017, 0.028);
      z += (nBridge * 0.064 + nTip * 0.032 + nWing * 0.04 - nCav * 0.072) * front;

      // Pronounced snarling nasolabial ridges sweeping down around the muzzle
      const nlWave =
        gauss2(adu - (0.064 + Math.max(0, v - 0.53) * 0.46), v - 0.625, 0.018, 0.085);
      const nlGroove =
        gauss2(adu - (0.048 + Math.max(0, v - 0.53) * 0.44), v - 0.63, 0.012, 0.085);
      z += (nlWave * 0.022 - nlGroove * 0.024) * front;

      // Wide ferocious snarling upper mouth recess carved DEEP into the lower skull
      if (u > 0.3 && u < 0.7) {
        const edge = smoothstep(0.3, 0.345, u) * smoothstep(0.7, 0.655, u);
        const grinV = 0.692 - Math.pow(du / 0.165, 2) * 0.078;
        // Pulled-back wrinkled upper lip ridge above the fangs
        const uLip = Math.exp(-Math.pow((v - (grinV - 0.032)) / 0.017, 2)) * edge;
        // Deep gaping hollow beneath the upper lip
        const mouthHole = Math.exp(-Math.pow((v - (grinV + 0.026)) / 0.044, 2)) * edge;
        z += (uLip * 0.04 - mouthHole * 0.118) * front;
      }

      // Carved forehead & cheek organic bone striations
      const frownRidges =
        Math.sin((v - 0.24) * 58 + adu * 16) *
        0.0045 *
        gauss2(du, v - 0.28, 0.12, 0.075);
      z += frownRidges * front;
    }

    // Subtle natural organic surface variation (same crisp rocky-leather fidelity as shoulders!)
    const micro =
      (fbm3(x * 18.0 + 3.1, y * 18.0 - 1.7, z * 18.0 + 2.4, 3) - 0.5) * 0.011;
    const nLen = Math.max(0.001, Math.hypot(x0, y0, z0));
    x += (x0 / nLen) * micro;
    y += (y0 / nLen) * micro;
    z += (z0 / nLen) * micro;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Smooth, angular, sculpted horseshoe mandible (replaces boxy BoxGeometry completely!) */
function createMandibleGeo(pivotZ: number): THREE.BufferGeometry {
  const segsU = 40; // Horseshoe arch from left hinge (-1) -> chin (0) -> right hinge (+1)
  const segsV = 14; // Cross-section around jawbone body

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segsU; i++) {
    const s = (i / segsU) * 2 - 1; // -1..+1
    const absS = Math.abs(s);

    // Horseshoe spine path: flares wide at gonial corners, curves strongly to sharp angular chin
    const xC = s * (0.148 - Math.pow(1 - absS, 1.55) * 0.018);
    // Slight upward sweep toward jaw hinge (ramus) at |s| -> 1
    const ramusLift = smoothstep(0.58, 1.0, absS);
    const yC = -0.146 + Math.pow(absS, 1.65) * 0.068 + ramusLift * 0.088;
    const zC = 0.22 - Math.pow(absS, 1.55) * 0.225 - pivotZ;

    // Cross-section radii: strong deep chin, heavy muscular gonial corners, tall hinge ramus
    const chinPoint = Math.exp(-Math.pow(absS / 0.22, 2));
    const cornerBulk = gauss2(absS - 0.62, 0, 0.22, 1);
    const rx = 0.028 + cornerBulk * 0.018 + ramusLift * 0.012;
    const ry = 0.048 + chinPoint * 0.018 + cornerBulk * 0.014 + ramusLift * 0.028;

    // Forward-jutting angular chin spur & chin cleft
    const chinJut = chinPoint * 0.032;

    // Tangent approx in XZ plane for proper ring orientation
    const eps = 0.02;
    const sNext = Math.min(1, s + eps);
    const aNext = Math.abs(sNext);
    const dx =
      sNext * (0.148 - Math.pow(1 - aNext, 1.55) * 0.018) - xC;
    const dz =
      0.22 - Math.pow(aNext, 1.55) * 0.225 - pivotZ - zC;
    const lenXZ = Math.max(0.001, Math.hypot(dx, dz));
    const nOutX = -dz / lenXZ;
    const nOutZ = dx / lenXZ;

    for (let j = 0; j <= segsV; j++) {
      const vt = j / segsV;
      const th = vt * Math.PI * 2;
      const cosT = Math.cos(th);
      const sinT = Math.sin(th);

      // Flat-angled outer jaw ridge + slightly squared lower chin bevel
      const angMul = 1 + Math.max(0, cosT) * (cornerBulk * 0.28 + chinPoint * 0.14);
      const rOut = cosT * rx * angMul + (cosT > 0 ? chinJut * cosT : 0);
      const rUp = sinT * ry * (sinT < 0 ? 1.12 + chinPoint * 0.22 : 0.72);

      // Slight cleft notch at bottom center of chin
      const cleft =
        sinT < -0.2 ? -Math.exp(-Math.pow(absS / 0.09, 2)) * 0.009 * -sinT : 0;

      let vx = xC + nOutX * (rOut + cleft);
      let vy = yC + rUp - chinPoint * (sinT < -0.1 ? 0.014 * -sinT : 0);
      let vz = zC + nOutZ * (rOut + cleft);

      const micro =
        (fbm3(vx * 22 + 5.2, vy * 22 - 1.3, vz * 22 + 3.1, 2) - 0.5) * 0.006;
      vx += nOutX * micro;
      vy += sinT * micro;
      vz += nOutZ * micro;

      positions.push(vx, vy, vz);
      uvs.push(i / segsU, vt);
    }
  }

  const stride = segsV + 1;
  for (let i = 0; i < segsU; i++) {
    for (let j = 0; j < segsV; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Cap left and right ramus ends cleanly
  for (const endIdx of [0, segsU]) {
    const base = endIdx * stride;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let j = 0; j < segsV; j++) {
      cx += positions[(base + j) * 3];
      cy += positions[(base + j) * 3 + 1];
      cz += positions[(base + j) * 3 + 2];
    }
    cx /= segsV;
    cy /= segsV;
    cz /= segsV;
    const centerIdx = positions.length / 3;
    positions.push(cx, cy, cz);
    uvs.push(0.5, 0.5);
    for (let j = 0; j < segsV; j++) {
      if (endIdx === 0) indices.push(centerIdx, base + j, base + j + 1);
      else indices.push(centerIdx, base + j + 1, base + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Curved needle-sharp demonic fang/tooth (never a straight ConeGeometry!) */
function makeCurvedTooth(
  rad: number,
  len: number,
  dirY: -1 | 1,
  curveBack: number,
  mat: THREE.Material,
): THREE.Mesh {
  const mesh = makeSmoothTube(
    [
      [0, 0, 0],
      [0, dirY * len * 0.42, -curveBack * 0.25],
      [0, dirY * len * 0.78, -curveBack * 0.72],
      [0, dirY * len, -curveBack],
    ],
    rad,
    0.001,
    mat,
    8,
    7,
    0,
    0,
    1.15,
    0.82,
    1.0,
  );
  mesh.castShadow = true;
  return mesh;
}

/** Sculpted pointed, ribbed, demonic ear sweeping back behind the temple & horn base */
function buildDemonicEar(
  side: -1 | 1,
  skinMat: THREE.Material,
  darkMat: THREE.Material,
): THREE.Group {
  const ear = new THREE.Group();
  ear.name = side < 0 ? 'ear_L' : 'ear_R';

  // Tapered curved helix blade
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.055);
  shape.quadraticCurveTo(0.068, -0.058, 0.135, 0.025);
  shape.quadraticCurveTo(0.175, 0.072, 0.195, 0.125); // Sharp swept tip
  shape.quadraticCurveTo(0.12, 0.095, 0.052, 0.068);
  shape.quadraticCurveTo(0.012, 0.048, 0, 0.025);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.007,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.008);
  if (side < 0) {
    geo.scale(-1, 1, 1);
    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, b);
      }
      idx.needsUpdate = true;
    } else {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1);
        p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
        p.setXYZ(i + 2, x1, y1, z1);
      }
      p.needsUpdate = true;
    }
  }
  geo.computeVertexNormals();

  const blade = new THREE.Mesh(geo, skinMat);
  blade.rotation.y = side * -0.58;
  blade.rotation.x = 0.08;
  blade.castShadow = true;
  blade.receiveShadow = true;
  ear.add(blade);

  // Thick rolled antihelix rim ridge for sculpted anatomy
  ear.add(
    makeSmoothTube(
      [
        [side * 0.008, 0.024, 0.008],
        [side * 0.058, 0.06, -0.025],
        [side * 0.125, 0.098, -0.068],
      ],
      0.014,
      0.005,
      skinMat,
      9,
      6,
    ),
  );

  // Recessed dark inner auditory bowl / canal
  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 10, 8),
    darkMat,
  );
  bowl.scale.set(0.55, 1.15, 0.85);
  bowl.position.set(side * 0.018, -0.01, -0.006);
  ear.add(bowl);

  return ear;
}

function buildDemonicEye(
  side: -1 | 1,
  skinMat: THREE.Material,
  darkSocketMat: THREE.Material,
): {
  socket: THREE.Group;
  eyeball: THREE.Group;
  tex: THREE.CanvasTexture;
  mat: THREE.MeshStandardMaterial;
} {
  const socket = new THREE.Group();
  const radius = 0.0215;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#070203';
  g.fillRect(0, 0, 256, 256);

  // Dark bloodshot veins radiating across deep obsidian sclera
  const eRand = seededRand(side < 0 ? 4419 : 7813);
  for (let i = 0; i < 22; i++) {
    const ang = eRand() * Math.PI * 2;
    g.strokeStyle = 'rgba(115,16,18,0.55)';
    g.lineWidth = 1.4 + eRand() * 1.4;
    g.beginPath();
    g.moveTo(128 + Math.cos(ang) * 44, 128 + Math.sin(ang) * 44);
    g.quadraticCurveTo(
      128 + Math.cos(ang + (eRand() - 0.5) * 0.4) * 76,
      128 + Math.sin(ang + (eRand() - 0.5) * 0.4) * 76,
      128 + Math.cos(ang + (eRand() - 0.5) * 0.5) * 114,
      128 + Math.sin(ang + (eRand() - 0.5) * 0.5) * 114,
    );
    g.stroke();
  }

  // Deep crimson-amber predatory iris with striated fibers
  const ig = g.createRadialGradient(128, 128, 8, 128, 128, 56);
  ig.addColorStop(0, '#ff8e38');
  ig.addColorStop(0.24, '#e02818');
  ig.addColorStop(0.58, '#6e0c0d');
  ig.addColorStop(0.88, '#260405');
  ig.addColorStop(1, '#060102');
  g.fillStyle = ig;
  g.beginPath();
  g.arc(128, 128, 56, 0, Math.PI * 2);
  g.fill();

  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    g.strokeStyle = i % 2 === 0 ? 'rgba(255,140,60,0.34)' : 'rgba(25,2,3,0.45)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * 14, 128 + Math.sin(a) * 14);
    g.lineTo(128 + Math.cos(a) * 52, 128 + Math.sin(a) * 52);
    g.stroke();
  }

  // Razor-narrow vertical predatory slit pupil
  g.fillStyle = '#030000';
  g.beginPath();
  g.ellipse(128, 128, 5.2, 26, 0, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const eyeMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.08,
    metalness: 0.14,
    emissive: 0x7c110d,
    emissiveIntensity: 0.58,
  });

  const ball = new THREE.SphereGeometry(radius, 18, 14);
  const pos = ball.attributes.position;
  const uv = ball.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getZ(i) >= -radius * 0.15) {
      uv.setXY(i, 0.5 + pos.getX(i) / (radius * 2.15), 0.5 + pos.getY(i) / (radius * 2.15));
    } else {
      uv.setXY(i, 0.04, 0.04);
    }
  }

  const eyeball = new THREE.Group();
  eyeball.add(new THREE.Mesh(ball, eyeMat));
  socket.add(eyeball);

  // Dark deep recessed orbital pit lining behind the eyelids
  const backShadow = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.48, 14, 10),
    darkSocketMat,
  );
  backShadow.scale.set(1.38, 0.92, 0.55);
  backShadow.position.z = -0.015;
  socket.add(backShadow);

  // Sculpted heavy gnarled upper eyelid hooding the eye with angry slant
  const upperLid = makeSmoothTube(
    [
      [-0.036, -0.008 * side - 0.004, 0.014],
      [-0.012, 0.016 - 0.004 * side, 0.025],
      [0.014, 0.018 + 0.004 * side, 0.024],
      [0.037, 0.004 + 0.008 * side, 0.012],
    ],
    0.0115,
    0.0095,
    skinMat,
    10,
    7,
  );
  upperLid.castShadow = true;
  socket.add(upperLid);

  // Wrinkled lower orbital eyelid shelf
  const lowerLid = makeSmoothTube(
    [
      [-0.035, -0.012 - 0.004 * side, 0.012],
      [-0.008, -0.021, 0.022],
      [0.018, -0.019, 0.02],
      [0.036, -0.006 + 0.006 * side, 0.011],
    ],
    0.0085,
    0.007,
    skinMat,
    10,
    7,
  );
  socket.add(lowerLid);

  return { socket, eyeball, tex, mat: eyeMat };
}

// ---------------------------------------------------------------------------
// Dedicated Multi-Tone Horrifying Arm & Hand PBR + Sculpted Topography Helpers
// Blends: necrotic charred black, deep clotted burgundy, bright arterial crimson,
// dried dark veins, sickly yellow-ochre rot, and blood-stained pale bone / raw sinew.
// ---------------------------------------------------------------------------

function buildDemonArmPBR(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1024;
  const height = new Float32Array(W * H);
  const wetMask = new Float32Array(W * H);
  const veinMaskArr = new Float32Array(W * H);
  const necroMaskArr = new Float32Array(W * H);
  const gashMaskArr = new Float32Array(W * H);
  const rand = seededRand(88317);

  for (let y = 0; y < H; y++) {
    const ty = y / H;
    const ay = ty * Math.PI * 2;
    const sy = Math.sin(ay);
    const cy = Math.cos(ay);
    for (let x = 0; x < W; x++) {
      const tx = x / W;
      const ax = tx * Math.PI * 2;
      const sx = Math.sin(ax);
      const cx = Math.cos(ax);

      // Extreme organic flayed muscle striation + ridged sinew crags + pitted scarred skin
      const nMacro = fbm3(cx * 2.2 + 3.1, sy * 2.2 - 1.7, sx * 2.2 + cy * 1.6, 4);
      const nMid = fbm3(cx * 6.8 - 4.2, sy * 6.8 + 2.5, sx * 6.8 - cy * 2.9, 3);
      const nFine = fbm3(cx * 18.0 + 1.4, sy * 18.0 - 3.6, sx * 18.0 + cy * 2.1, 2);
      const nMicro = fbm3(cx * 36.0 - 2.1, sy * 36.0 + 4.3, sx * 36.0 + cy * 1.2, 2);

      // Ridged cracked tissue height (sharp valleys + bulbous flayed ridges)
      const ridgeA = 1 - Math.abs(nMid - 0.5) * 2.0;
      const ridgeB = 1 - Math.abs(nFine - 0.5) * 2.0;
      const fiber = Math.sin((tx * 22 + nMacro * 3.8 + nMid * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const h = clamp01(
        nMacro * 0.28 + ridgeA * 0.26 + fiber * 0.16 + ridgeB * 0.16 + nMicro * 0.08 + nFine * 0.06,
      );
      const idx = y * W + x;
      height[idx] = h;

      // Necrotic charred black patches spreading from crevices and scarred zones
      const necroNoise = fbm3(cx * 3.4 - 7.1, sy * 3.4 + 5.2, sx * 3.4 + cy * 2.2, 3);
      necroMaskArr[idx] = smoothstep(0.46, 0.78, necroNoise);

      // Fresh glistening blood pools & dripping streaks
      const wetNoise = fbm3(cx * 4.8 + 6.3, sy * 1.5 - 2.9, sx * 4.8 + ty * 3.8, 3);
      wetMask[idx] = smoothstep(0.5, 0.78, wetNoise);
    }
  }

  // Painted branching pulsing veins (raised!) & jagged deep torn flesh gashes (carved!)
  const veinC = document.createElement('canvas');
  veinC.width = W;
  veinC.height = H;
  const vCtx = veinC.getContext('2d')!;
  vCtx.fillStyle = '#000000';
  vCtx.fillRect(0, 0, W, H);

  const gashC = document.createElement('canvas');
  gashC.width = W;
  gashC.height = H;
  const gCtx = gashC.getContext('2d')!;
  gCtx.fillStyle = '#000000';
  gCtx.fillRect(0, 0, W, H);

  const dripC = document.createElement('canvas');
  dripC.width = W;
  dripC.height = H;
  const dCtx = dripC.getContext('2d')!;
  dCtx.fillStyle = '#000000';
  dCtx.fillRect(0, 0, W, H);

  // Branching bulging vein network
  for (let i = 0; i < 62; i++) {
    let px = rand() * W;
    let py = rand() * H;
    let ang = Math.PI * 0.5 + (rand() - 0.5) * 1.4;
    const baseW = 2.6 + rand() * 5.2;
    vCtx.strokeStyle = `rgba(255,255,255,${0.55 + rand() * 0.42})`;
    vCtx.lineWidth = baseW;
    vCtx.lineCap = 'round';
    vCtx.beginPath();
    vCtx.moveTo(px, py);
    const segs = 10 + Math.floor(rand() * 10);
    for (let s = 0; s < segs; s++) {
      ang += (rand() - 0.5) * 0.85;
      const step = 18 + rand() * 24;
      px += Math.cos(ang) * step;
      py += Math.sin(ang) * step;
      vCtx.lineTo(px, py);
      // Spawn jagged vein fork
      if (s > 1 && rand() < 0.34) {
        let fx = px;
        let fy = py;
        let fAng = ang + (rand() < 0.5 ? -0.75 : 0.75) + (rand() - 0.5) * 0.3;
        vCtx.stroke();
        vCtx.save();
        vCtx.lineWidth = Math.max(1.2, baseW * 0.52);
        vCtx.strokeStyle = 'rgba(220,220,220,0.68)';
        vCtx.beginPath();
        vCtx.moveTo(fx, fy);
        for (let fs = 0; fs < 5; fs++) {
          fAng += (rand() - 0.5) * 0.9;
          fx += Math.cos(fAng) * (14 + rand() * 16);
          fy += Math.sin(fAng) * (14 + rand() * 16);
          vCtx.lineTo(fx, fy);
        }
        vCtx.stroke();
        vCtx.restore();
        vCtx.beginPath();
        vCtx.moveTo(px, py);
      }
    }
    vCtx.stroke();
  }

  // Deep ripped lacerations & open bloody fissures
  for (let i = 0; i < 48; i++) {
    let px = rand() * W;
    let py = rand() * H;
    let ang = (rand() - 0.5) * Math.PI * 2;
    gCtx.strokeStyle = `rgba(255,255,255,${0.6 + rand() * 0.4})`;
    gCtx.lineWidth = 2.8 + rand() * 6.8;
    gCtx.lineCap = 'round';
    gCtx.beginPath();
    gCtx.moveTo(px, py);
    const steps = 4 + Math.floor(rand() * 5);
    for (let s = 0; s < steps; s++) {
      ang += (rand() - 0.5) * 0.7;
      px += Math.cos(ang) * (18 + rand() * 34);
      py += Math.sin(ang) * (18 + rand() * 34);
      gCtx.lineTo(px, py);
    }
    gCtx.stroke();
  }

  // Heavy vertical running wet blood streaks & arterial splatters
  for (let i = 0; i < 115; i++) {
    let px = rand() * W;
    let py = rand() * H;
    const len = 8 + Math.floor(rand() * 18);
    dCtx.strokeStyle = `rgba(255,255,255,${0.36 + rand() * 0.6})`;
    dCtx.lineWidth = 2.0 + rand() * 7.2;
    dCtx.lineCap = 'round';
    dCtx.beginPath();
    dCtx.moveTo(px, py);
    for (let s = 0; s < len; s++) {
      px += (rand() - 0.5) * 12;
      py += 11 + rand() * 18;
      dCtx.lineTo(px, py);
    }
    dCtx.stroke();
  }

  const vData = vCtx.getImageData(0, 0, W, H).data;
  const gData = gCtx.getImageData(0, 0, W, H).data;
  const dData = dCtx.getImageData(0, 0, W, H).data;

  for (let i = 0; i < W * H; i++) {
    const vn = vData[i * 4] / 255;
    const gn = gData[i * 4] / 255;
    const dn = dData[i * 4] / 255;
    veinMaskArr[i] = vn;
    gashMaskArr[i] = gn;
    // Veins bulge strongly outward; gashes carve deeply inward!
    height[i] = clamp01(height[i] + vn * 0.34 - gn * 0.42 + dn * 0.06);
    wetMask[i] = clamp01(wetMask[i] + dn * 0.78 + gn * 0.92 + vn * 0.35);
  }

  const colorC = document.createElement('canvas');
  colorC.width = W;
  colorC.height = H;
  const cg = colorC.getContext('2d')!;
  const cImg = cg.createImageData(W, H);
  const cd = cImg.data;

  const roughC = document.createElement('canvas');
  roughC.width = W;
  roughC.height = H;
  const rg = roughC.getContext('2d')!;
  const rImg = rg.createImageData(W, H);
  const rd = rImg.data;

  for (let i = 0; i < W * H; i++) {
    const px = i % W;
    const py = Math.floor(i / W);
    const ax = (px / W) * Math.PI * 2;
    const ay = (py / H) * Math.PI * 2;

    const h = height[i];
    const vn = veinMaskArr[i];
    const gn = gashMaskArr[i];
    const necro = necroMaskArr[i];
    const wet = wetMask[i];
    const gNoise = (rand() - 0.5) * 9;

    const yellowRotPatch = fbm3(Math.cos(ax) * 3.9 - 3.2, Math.sin(ay) * 3.9 + 5.8, Math.sin(ax) * 3.4 + Math.cos(ay) * 1.9, 3);
    const brightFleshPatch = fbm3(Math.cos(ax) * 2.5 - 5.1, Math.sin(ay) * 2.5 + 1.9, Math.cos(ay) * 2.2, 3);
    const boneSpeck = smoothstep(0.74, 0.93, fbm3(Math.cos(ax) * 9.0 + 4.0, Math.sin(ay) * 9.0 - 1.0, Math.sin(ax) * 7.0, 2));

    // Base dark clotted crimson / dead maroon muscle (no violet)
    let r = 36 + h * 78;
    let g = 5 + Math.pow(h, 1.45) * 14;
    let b = 6 + Math.pow(h, 1.5) * 10;

    // Deep raw arterial crimson flashes
    const rawMix = smoothstep(0.46, 0.78, brightFleshPatch) * 0.52;
    r = r * (1 - rawMix) + (132 + h * 68) * rawMix;
    g = g * (1 - rawMix) + (9 + h * 12) * rawMix;
    b = b * (1 - rawMix) + (8 + h * 9) * rawMix;

    // Sickly infected sulfur-yellow / pus-ochre rotting tissue streaks & halos
    const yMix = smoothstep(0.48, 0.82, yellowRotPatch) * 0.72;
    r = r * (1 - yMix) + (178 + h * 52) * yMix;
    g = g * (1 - yMix) + (138 + h * 46) * yMix;
    b = b * (1 - yMix) + (22 + h * 18) * yMix;

    // Subtle olive-yellow putrid border
    const bileRim = smoothstep(0.42, 0.52, yellowRotPatch) * smoothstep(0.64, 0.52, yellowRotPatch) * 0.48;
    r = r * (1 - bileRim) + 74 * bileRim;
    g = g * (1 - bileRim) + 78 * bileRim;
    b = b * (1 - bileRim) + 28 * bileRim;

    // Pale sickly grey-yellow bone/sinew flecks on high ridges
    const sMix = boneSpeck * smoothstep(0.58, 0.92, h) * 0.62;
    r = r * (1 - sMix) + 178 * sMix;
    g = g * (1 - sMix) + 158 * sMix;
    b = b * (1 - sMix) + 104 * sMix;

    // Deep charred / necrotic obsidian-black spreading heavily through valleys & rot patches
    const blackMix = clamp01(necro * 0.8 + smoothstep(0.4, 0.06, h) * 0.9);
    r = r * (1 - blackMix) + 10 * blackMix;
    g = g * (1 - blackMix) + 7 * blackMix;
    b = b * (1 - blackMix) + 6 * blackMix;

    // Bulging veins: charred black outer wall with vivid arterial red pulse on crest
    if (vn > 0.08) {
      const vOuter = smoothstep(0.08, 0.55, vn);
      const vCore = smoothstep(0.55, 0.95, vn);
      r = r * (1 - vOuter * 0.82) + 22 * (vOuter * 0.82);
      g = g * (1 - vOuter * 0.84) + 5 * (vOuter * 0.84);
      b = b * (1 - vOuter * 0.84) + 5 * (vOuter * 0.84);

      r = r * (1 - vCore * 0.78) + 196 * (vCore * 0.78);
      g = g * (1 - vCore * 0.78) + 12 * (vCore * 0.78);
      b = b * (1 - vCore * 0.8) + 12 * (vCore * 0.8);
    }

    // Wet dripping fresh bright blood streaks
    if (wet > 0.15) {
      const wMix = smoothstep(0.15, 0.85, wet) * 0.68;
      r = r * (1 - wMix) + (152 + h * 58) * wMix;
      g = g * (1 - wMix) + 6 * wMix;
      b = b * (1 - wMix) + 7 * wMix;
    }

    // Open ripped gashes: bright raw red/yellow rim -> dark clotted blood-black interior
    if (gn > 0.12) {
      const gRim = smoothstep(0.12, 0.45, gn) * (1 - smoothstep(0.45, 0.82, gn));
      const gDeep = smoothstep(0.45, 0.9, gn);
      r = r * (1 - gRim * 0.85) + 215 * (gRim * 0.85);
      g = g * (1 - gRim * 0.85) + 32 * (gRim * 0.85);
      b = b * (1 - gRim * 0.85) + 14 * (gRim * 0.85);
      r = r * (1 - gDeep * 0.86) + 24 * (gDeep * 0.86);
      g = g * (1 - gDeep * 0.86) + 3 * (gDeep * 0.86);
      b = b * (1 - gDeep * 0.86) + 4 * (gDeep * 0.86);
    }

    cd[i * 4] = Math.max(4, Math.min(255, Math.round(r + gNoise)));
    cd[i * 4 + 1] = Math.max(2, Math.min(255, Math.round(g + gNoise * 0.35)));
    cd[i * 4 + 2] = Math.max(3, Math.min(255, Math.round(b + gNoise * 0.35)));
    cd[i * 4 + 3] = 255;

    // Extreme wet-vs-matte PBR contrast: wet blood/veins (0.14..0.28) vs dead charred/yellow skin (0.82..0.95)
    const dryRough = 238 - h * 50 + necro * 18;
    const wetRough = 34 + (1 - h) * 32;
    const rv = Math.max(32, Math.min(244, Math.round(dryRough * (1 - wet * 0.9) + wetRough * (wet * 0.9) + (rand() - 0.5) * 6)));
    rd[i * 4] = rv;
    rd[i * 4 + 1] = rv;
    rd[i * 4 + 2] = rv;
    rd[i * 4 + 3] = 255;
  }

  cg.putImageData(cImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorC);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);

  const normalMap = buildNormalFromHeight(height, W, H, 3.15);
  normalMap.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);

  return { colorMap, normalMap, roughnessMap };
}

function buildClawBloodTex(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 256, 0);
  // TubeGeometry U runs 0 (bloody cuticle root) -> 0.4 (aged yellow bone) -> 1 (charred black tip)
  grad.addColorStop(0.0, '#c40d18');
  grad.addColorStop(0.18, '#590808');
  grad.addColorStop(0.36, '#7a5d22');
  grad.addColorStop(0.56, '#1e140e');
  grad.addColorStop(1.0, '#070606');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 64);

  const rand = seededRand(40491);
  for (let i = 0; i < 36; i++) {
    const x = rand() * 170;
    const y = rand() * 64;
    g.fillStyle = i % 2 === 0 ? 'rgba(182,16,24,0.72)' : 'rgba(58,4,8,0.62)';
    g.beginPath();
    g.ellipse(x, y, 8 + rand() * 28, 1.5 + rand() * 4.5, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/**
 * Dense interpolated parametric loft — eliminates stacked-cylinder silhouettes by
 * sculpting high-resolution anatomical ridges, twists, spiral muscles & craggy valleys,
 * plus rich multi-tone vertex colors (black, bright arterial red, bruised purple, bone).
 */
function createDenseSculptLoft(
  sections: LoftSection[],
  radialSegs: number,
  ringsPerSpan: number,
  mat: THREE.Material,
  uvRepeatY: number,
  topoOpts: {
    amp: number;
    freq: number;
    seed: number;
    lobeCount?: number;
    lobeAmp?: number;
    spiralTwist?: number;
    pinchY?: number;
    colorize?: boolean;
  },
): THREE.Mesh {
  const dense: LoftSection[] = [];
  const sampleNum = (a: number, b: number, t: number) => a + (b - a) * t;
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    const count = i === sections.length - 2 ? ringsPerSpan + 1 : ringsPerSpan;
    for (let k = 0; k < count; k++) {
      const t = k / ringsPerSpan;
      const st = t * t * (3 - 2 * t);
      const shapeA = a.shape;
      const shapeB = b.shape;
      dense.push({
        y: sampleNum(a.y, b.y, t),
        cx: sampleNum(a.cx ?? 0, b.cx ?? 0, st),
        cz: sampleNum(a.cz ?? 0, b.cz ?? 0, st),
        rx: sampleNum(a.rx, b.rx, st),
        rz: sampleNum(a.rz, b.rz, st),
        shape:
          shapeA || shapeB
            ? (th: number) =>
                sampleNum(shapeA ? shapeA(th) : 1, shapeB ? shapeB(th) : 1, st)
            : undefined,
      });
    }
  }

  const mesh = createSmoothLoft(dense, radialSegs, mat, uvRepeatY, true, true);
  const geo = mesh.geometry;
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const yMin = Math.min(sections[0].y, sections[sections.length - 1].y);
  const yMax = Math.max(sections[0].y, sections[sections.length - 1].y);
  const ySpan = Math.max(0.001, yMax - yMin);

  const lobeCount = topoOpts.lobeCount ?? 5;
  const lobeAmp = topoOpts.lobeAmp ?? 0.014;
  const spiralTwist = topoOpts.spiralTwist ?? 7.5;
  const colors = topoOpts.colorize ? new Float32Array(pos.count * 3) : null;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = (y - yMin) / ySpan; // 0 = bottom/distal, 1 = top/proximal
    const th = Math.atan2(z, x);

    // Spiral twisted anatomical muscle bellies & bony ridge flutes
    const n1 = fbm3(x * topoOpts.freq + topoOpts.seed, y * topoOpts.freq * 0.8 - topoOpts.seed * 0.5, z * topoOpts.freq + topoOpts.seed * 0.3, 4);
    const n2 = fbm3(x * topoOpts.freq * 2.3 - topoOpts.seed * 0.7, y * topoOpts.freq * 1.9, z * topoOpts.freq * 2.3 + topoOpts.seed, 3);
    const ridge = 1 - Math.abs(n1 - 0.5) * 2.15;
    const fineCrest = 1 - Math.abs(n2 - 0.5) * 2.0;

    // Asymmetric flayed lobes spiraling smoothly around the limb (kills all cylinder read!)
    const spiral =
      Math.sin(th * lobeCount + ny * spiralTwist + n1 * 2.4) * 0.62 +
      Math.cos(th * (lobeCount + 2) - ny * spiralTwist * 0.65 + n2 * 1.8) * 0.38;

    // Taper displacement softly at very extreme caps so joints still lock cleanly
    const endFade = topoOpts.pinchY ? smoothstep(0.0, 0.08, ny) * smoothstep(1.0, 0.92, ny) : 1;
    const d = ((ridge - 0.42) * topoOpts.amp + (fineCrest - 0.5) * topoOpts.amp * 0.45 + spiral * lobeAmp) * endFade;

    const nx = nrm.getX(i);
    const nry = nrm.getY(i);
    const nz = nrm.getZ(i);
    pos.setXYZ(i, x + nx * d, y + nry * d * 0.45, z + nz * d);

    if (colors) {
      // Multi-tone horror vertex color tinting (multiplies with armPBR.colorMap!)
      // Neutral-bright balanced base so dark red, sickly yellow & charred black read clearly (no violet).
      const height01 = clamp01(0.5 + d / Math.max(0.015, topoOpts.amp * 1.45 + lobeAmp));
      const yellowRot = smoothstep(0.5, 0.86, fbm3(x * 6.2 - 4.1, y * 6.2 + 2.8, z * 6.2 - 1.5, 2));
      const bonePop = smoothstep(0.76, 0.97, height01) * smoothstep(0.55, 0.85, n2);
      const jointChar = smoothstep(0.24, 0.0, ny) * 0.62 + smoothstep(0.78, 1.0, ny) * 0.38;

      let cr = 0.68 + height01 * 0.36;
      let cg = 0.5 + height01 * 0.36;
      let cb = 0.42 + height01 * 0.3;

      // Sickly yellow-ochre rot highlights
      cr = cr * (1 - yellowRot * 0.52) + 1.0 * (yellowRot * 0.52);
      cg = cg * (1 - yellowRot * 0.42) + 0.88 * (yellowRot * 0.42);
      cb = cb * (1 - yellowRot * 0.72) + 0.2 * (yellowRot * 0.72);

      // Exposed pale decayed bone flecks
      cr = cr * (1 - bonePop * 0.5) + 0.98 * (bonePop * 0.5);
      cg = cg * (1 - bonePop * 0.5) + 0.86 * (bonePop * 0.5);
      cb = cb * (1 - bonePop * 0.5) + 0.62 * (bonePop * 0.5);

      // Charred blackened valleys & joints
      const charK = clamp01(jointChar + smoothstep(0.28, 0.02, height01) * 0.82);
      cr *= 1 - charK * 0.8;
      cg *= 1 - charK * 0.84;
      cb *= 1 - charK * 0.78;

      colors[i * 3] = clamp01(cr);
      colors[i * 3 + 1] = clamp01(cg);
      colors[i * 3 + 2] = clamp01(cb);
    }
  }

  if (colors) {
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return mesh;
}

// ---------------------------------------------------------------------------
// Terrifying Sculpted Hands, Gnarled Knuckles, Crooked Fingers & Blood-Rooted Claws
// ---------------------------------------------------------------------------

function buildDemonHand(
  armSculptMat: THREE.Material,
  armSurfaceMat: THREE.Material,
  veinBlackMat: THREE.Material,
  veinRedMat: THREE.Material,
  necroPlateMat: THREE.Material,
  boneMat: THREE.Material,
  clawMat: THREE.Material,
  side: -1 | 1,
): THREE.Group {
  const hand = new THREE.Group();
  hand.name = side < 0 ? 'wrist_L' : 'wrist_R';

  // Starved, bony, asymmetrically twisted carpal wrist collar (eliminates flat wrist seam!)
  const wristCollar = createDenseSculptLoft(
    [
      { y: 0.075, rx: 0.088, rz: 0.076, shape: (th) => 1 + Math.cos(th * 2) * 0.14 },
      { y: 0.01, rx: 0.098, rz: 0.068, shape: (th) => 1 + Math.cos(th * 3 + side * 0.5) * 0.16 },
      { y: -0.055, rx: 0.125, rz: 0.064, shape: (th) => 1 + Math.sin(th * 4) * 0.1 },
    ],
    26,
    4,
    armSculptMat,
    1.1,
    { amp: 0.022, freq: 14, seed: side * 4.2, lobeCount: 6, lobeAmp: 0.012, spiralTwist: 4.5, colorize: true },
  );
  hand.add(wristCollar);

  // Disproportionately large, skeletal, gnarled predatory palm (flattened concave front, ribbed bony back!)
  const palm = createDenseSculptLoft(
    [
      { y: 0.03, rx: 0.092, rz: 0.066, shape: (th) => 1 + Math.cos(th * 2) * 0.15 },
      {
        y: -0.075,
        cx: 0.008 * side,
        rx: 0.142,
        rz: 0.062,
        shape: (th) => 1 + (Math.sin(th) > 0.2 ? -0.18 : 0.16) + Math.cos(th * 4) * 0.08,
      },
      {
        y: -0.185,
        cx: -0.006 * side,
        rx: 0.182,
        rz: 0.058,
        shape: (th) => 1 + (Math.sin(th) > 0.25 ? -0.22 : 0.2) + Math.cos(th * 5) * 0.09,
      },
      {
        y: -0.275,
        rx: 0.172,
        rz: 0.05,
        shape: (th) => 1 + Math.cos(th * 4) * 0.16,
      },
    ],
    32,
    6,
    armSculptMat,
    1.6,
    { amp: 0.022, freq: 15.5, seed: side * 9.4, lobeCount: 7, lobeAmp: 0.011, spiralTwist: 3.2, colorize: true },
  );
  hand.add(palm);

  // Jagged charred-black osteoderm carpal wrist knobs sticking out laterally
  for (const ws of [-1, 1]) {
    const knobGeo = new THREE.SphereGeometry(0.034, 12, 10);
    knobGeo.scale(1.18, 1.32, 0.88);
    displaceSoftOrganic(knobGeo, 0.012, 22, side * 5 + ws * 8);
    const knob = new THREE.Mesh(knobGeo, ws > 0 ? boneMat : necroPlateMat);
    knob.position.set(ws * 0.098, 0.018, -0.018);
    knob.castShadow = true;
    hand.add(knob);
  }

  // Sculpted twisted inner palm muscle mounds with deep bloody hollow center pit
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), armSurfaceMat);
  mound.scale.set(1.08, 1.48, 0.56);
  displaceSoftOrganic(mound.geometry, 0.014, 18, side * 12.2);
  mound.position.set(-0.07 * side, -0.14, 0.036);
  mound.rotation.z = 0.18 * side;
  hand.add(mound);

  const outerPad = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), necroPlateMat);
  outerPad.scale.set(0.88, 1.62, 0.52);
  displaceSoftOrganic(outerPad.geometry, 0.013, 18, side * 16.4);
  outerPad.position.set(0.098 * side, -0.165, 0.032);
  outerPad.rotation.z = -0.14 * side;
  hand.add(outerPad);

  // Crawling raised dorsal & palmar blood veins across the hand
  const handVeins: Array<{ pts: [number, number, number][]; r0: number; r1: number; mat: THREE.Material }> = [
    { pts: [[0.01 * side, 0.03, -0.068], [-0.04 * side, -0.08, -0.072], [-0.11 * side, -0.19, -0.066], [-0.13 * side, -0.26, -0.052]], r0: 0.013, r1: 0.0055, mat: veinBlackMat },
    { pts: [[-0.02 * side, 0.02, -0.068], [0.03 * side, -0.09, -0.076], [0.06 * side, -0.18, -0.07], [0.05 * side, -0.26, -0.054]], r0: 0.012, r1: 0.005, mat: veinRedMat },
    { pts: [[0.03 * side, -0.05, -0.072], [0.09 * side, -0.14, -0.064], [0.13 * side, -0.25, -0.048]], r0: 0.01, r1: 0.0045, mat: veinBlackMat },
    { pts: [[-0.03 * side, -0.06, -0.07], [-0.08 * side, -0.15, -0.068], [-0.04 * side, -0.25, -0.054]], r0: 0.0095, r1: 0.0042, mat: veinRedMat },
    // Palmar arterial veins curling over inner palm
    { pts: [[0, -0.02, 0.062], [0.028 * side, -0.12, 0.058], [0.01 * side, -0.21, 0.052]], r0: 0.0085, r1: 0.0038, mat: veinRedMat },
    { pts: [[-0.02 * side, -0.04, 0.06], [-0.06 * side, -0.16, 0.062], [-0.11 * side, -0.23, 0.048]], r0: 0.008, r1: 0.0035, mat: veinBlackMat },
  ];
  for (const v of handVeins) {
    hand.add(makeSmoothTube(v.pts, v.r0, v.r1, v.mat, 10, 6, 0.14, 10));
  }

  // Torn bloody flesh webbing & sinew bridges stretching between finger roots
  const fingerDefs = [
    { name: 'index', x: -0.138 * side, fLen: 0.305, clawLen: 0.44, spread: -0.34 * side, crook: 0.14 * side, curl: 0.58 },
    { name: 'middle', x: -0.045 * side, fLen: 0.365, clawLen: 0.49, spread: -0.1 * side, crook: -0.09 * side, curl: 0.64 },
    { name: 'ring', x: 0.052 * side, fLen: 0.33, clawLen: 0.46, spread: 0.16 * side, crook: 0.13 * side, curl: 0.68 },
    { name: 'pinky', x: 0.134 * side, fLen: 0.268, clawLen: 0.38, spread: 0.4 * side, crook: -0.11 * side, curl: 0.72 },
  ];

  for (let i = 0; i < fingerDefs.length - 1; i++) {
    const a = fingerDefs[i];
    const b = fingerDefs[i + 1];
    hand.add(
      makeSmoothTube(
        [
          [a.x * 0.96, -0.265, 0.008],
          [(a.x + b.x) * 0.5, -0.305, -0.004],
          [b.x * 0.96, -0.265, 0.008],
        ],
        0.012,
        0.012,
        veinRedMat,
        8,
        6,
        0.18,
        6,
      ),
    );
  }

  for (const f of fingerDefs) {
    // Exposed jagged bloody dorsal metacarpal bone shaft running up back of hand
    hand.add(
      makeSmoothTube(
        [
          [f.x * 0.32, 0.015, -0.054],
          [f.x * 0.66, -0.13, -0.07],
          [f.x * 0.98, -0.264, -0.05],
        ],
        0.02,
        0.014,
        boneMat,
        10,
        7,
        0.1,
        8,
        1.0,
        0.82,
        1.22,
      ),
    );
    // Bright crimson tendon cord running alongside the metacarpal bone
    hand.add(
      makeSmoothTube(
        [
          [f.x * 0.38 + 0.01 * side, 0.01, -0.06],
          [f.x * 0.74 + 0.008 * side, -0.135, -0.072],
          [f.x * 1.0, -0.262, -0.054],
        ],
        0.0085,
        0.006,
        veinRedMat,
        9,
        5,
      ),
    );

    // Gnarled jagged bloody metacarpal knuckle + charred bone collar
    const knuckleGeo = new THREE.SphereGeometry(0.04, 12, 10);
    knuckleGeo.scale(1.16, 0.96, 1.24);
    displaceSoftOrganic(knuckleGeo, 0.012, 24, f.x * 40 + side * 7);
    const knuckle = new THREE.Mesh(knuckleGeo, boneMat);
    knuckle.position.set(f.x, -0.266, -0.014);
    knuckle.castShadow = true;
    hand.add(knuckle);

    const kCapGeo = new THREE.TorusGeometry(0.032, 0.009, 7, 12);
    displaceSoftOrganic(kCapGeo, 0.005, 28, f.x * 32);
    const kCap = new THREE.Mesh(kCapGeo, necroPlateMat);
    kCap.position.set(f.x, -0.266, -0.01);
    kCap.rotation.x = Math.PI / 2;
    hand.add(kCap);

    const fRoot = new THREE.Group();
    fRoot.name = `${f.name}_${side < 0 ? 'L' : 'R'}`;
    fRoot.position.set(f.x, -0.27, 0.005);
    fRoot.rotation.z = f.spread;
    fRoot.rotation.x = 0.34;

    // Proximal phalanx: gnarled pinched bone-and-sinew hourglass (ZERO cylinder!)
    fRoot.add(
      createDenseSculptLoft(
        [
          { y: 0.01, rx: 0.033, rz: 0.031, shape: (th) => 1 + Math.cos(th * 3) * 0.16 },
          { y: -f.fLen * 0.22, rx: 0.019, rz: 0.024, shape: (th) => 1 + Math.cos(th * 4) * 0.18 },
          { y: -f.fLen * 0.44, rx: 0.032, rz: 0.03, shape: (th) => 1 + Math.cos(th * 3 + 0.5) * 0.15 },
        ],
        14,
        4,
        armSculptMat,
        1.1,
        { amp: 0.0085, freq: 24, seed: f.x * 55 + side * 3, lobeCount: 5, lobeAmp: 0.004, spiralTwist: 5, colorize: true },
      ),
    );
    // Raised flexor tendon under finger & crawling vein on top
    fRoot.add(
      makeSmoothTube(
        [[0.004, 0, 0.024], [-0.003, -f.fLen * 0.22, 0.026], [0, -f.fLen * 0.44, 0.024]],
        0.007,
        0.0055,
        veinRedMat,
        7,
        5,
      ),
    );
    fRoot.add(
      makeSmoothTube(
        [[-0.012, -0.01, -0.026], [0.012, -f.fLen * 0.24, -0.024], [-0.006, -f.fLen * 0.44, -0.026]],
        0.006,
        0.0042,
        veinBlackMat,
        7,
        5,
      ),
    );

    const j1Geo = new THREE.SphereGeometry(0.033, 10, 8);
    displaceSoftOrganic(j1Geo, 0.008, 28, f.x * 61);
    const j1 = new THREE.Mesh(j1Geo, boneMat);
    j1.position.y = -f.fLen * 0.44;
    j1.scale.set(1.16, 0.88, 1.24);
    fRoot.add(j1);

    // Crooked middle phalanx
    const mid = new THREE.Group();
    mid.position.y = -f.fLen * 0.44;
    mid.rotation.x = f.curl;
    mid.rotation.z = f.crook;

    mid.add(
      createDenseSculptLoft(
        [
          { y: 0.008, rx: 0.028, rz: 0.027, shape: (th) => 1 + Math.cos(th * 3) * 0.14 },
          { y: -f.fLen * 0.18, rx: 0.0155, rz: 0.02, shape: (th) => 1 + Math.sin(th * 4) * 0.16 },
          { y: -f.fLen * 0.34, rx: 0.026, rz: 0.025, shape: (th) => 1 + Math.cos(th * 3) * 0.15 },
        ],
        12,
        4,
        armSculptMat,
        0.95,
        { amp: 0.0072, freq: 26, seed: f.x * 71 - side * 5, lobeCount: 5, lobeAmp: 0.0035, spiralTwist: 6, colorize: true },
      ),
    );
    mid.add(
      makeSmoothTube(
        [[0.005, 0, -0.021], [-0.008, -f.fLen * 0.18, -0.022], [0.004, -f.fLen * 0.34, -0.02]],
        0.0055,
        0.004,
        boneMat,
        6,
        5,
      ),
    );

    const j2Geo = new THREE.SphereGeometry(0.026, 9, 7);
    displaceSoftOrganic(j2Geo, 0.006, 30, f.x * 89);
    const j2 = new THREE.Mesh(j2Geo, necroPlateMat);
    j2.position.y = -f.fLen * 0.34;
    j2.scale.set(1.12, 0.88, 1.2);
    mid.add(j2);

    // Narrow crooked distal tip holding blood-rooted scythe-hook claw
    const tip = new THREE.Group();
    tip.position.y = -f.fLen * 0.34;
    tip.rotation.x = 0.52;
    tip.rotation.z = -f.crook * 0.65;

    tip.add(
      createDenseSculptLoft(
        [
          { y: 0.008, rx: 0.023, rz: 0.021 },
          { y: -f.fLen * 0.12, rx: 0.017, rz: 0.018 },
          { y: -f.fLen * 0.22, rx: 0.016, rz: 0.015 },
        ],
        12,
        3,
        armSculptMat,
        0.8,
        { amp: 0.005, freq: 30, seed: f.x * 97, lobeCount: 4, lobeAmp: 0.0025, colorize: true },
      ),
    );

    // Raw torn bloody cuticle collar gripping the claw root
    const cuticleGeo = new THREE.TorusGeometry(0.0185, 0.0065, 8, 14);
    displaceSoftOrganic(cuticleGeo, 0.0038, 36, f.x * 23);
    const cuticle = new THREE.Mesh(cuticleGeo, veinRedMat);
    cuticle.position.y = -f.fLen * 0.2;
    cuticle.rotation.x = Math.PI / 2;
    tip.add(cuticle);

    // Blood-rooted serrated razor obsidian scythe-hook claw
    const claw = makeSmoothTube(
      [
        [0, -f.fLen * 0.17, -0.006],
        [0, -f.fLen * 0.17 - f.clawLen * 0.32, 0.06],
        [0, -f.fLen * 0.17 - f.clawLen * 0.66, 0.195],
        [0, -f.fLen * 0.17 - f.clawLen * 0.96, 0.365],
      ],
      0.026,
      0.001,
      clawMat,
      20,
      9,
      0.045,
      9,
      1.3,
      0.56,
      1.42,
    );
    claw.name = `claw_${f.name}_${side < 0 ? 'L' : 'R'}`;
    tip.add(claw);

    mid.add(tip);
    fRoot.add(mid);
    hand.add(fRoot);
  }

  // Opposable oversized crooked THUMB with gnarled bloody joints, veins & massive blood-rooted scythe claw
  const thumb = new THREE.Group();
  thumb.name = `thumb_${side < 0 ? 'L' : 'R'}`;
  thumb.position.set(-0.144 * side, -0.125, 0.044);
  thumb.rotation.z = -0.84 * side;
  thumb.rotation.x = 0.44;

  const tKnuckGeo = new THREE.SphereGeometry(0.046, 12, 10);
  displaceSoftOrganic(tKnuckGeo, 0.013, 22, side * 19.3);
  const tKnuck = new THREE.Mesh(tKnuckGeo, boneMat);
  tKnuck.scale.set(1.06, 1.2, 1.12);
  thumb.add(tKnuck);

  thumb.add(
    createDenseSculptLoft(
      [
        { y: 0.014, rx: 0.042, rz: 0.038, shape: (th) => 1 + Math.cos(th * 3) * 0.16 },
        { y: -0.08, rx: 0.024, rz: 0.029, shape: (th) => 1 + Math.sin(th * 4) * 0.15 },
        { y: -0.155, rx: 0.036, rz: 0.033, shape: (th) => 1 + Math.cos(th * 3) * 0.14 },
      ],
      14,
      4,
      armSculptMat,
      0.95,
      { amp: 0.009, freq: 22, seed: side * 21.7, lobeCount: 5, lobeAmp: 0.004, spiralTwist: 5, colorize: true },
    ),
  );
  thumb.add(
    makeSmoothTube(
      [[-0.015 * side, -0.01, -0.03], [0.01 * side, -0.08, -0.028], [-0.005 * side, -0.15, -0.028]],
      0.007,
      0.0045,
      veinRedMat,
      7,
      5,
    ),
  );

  const tTip = new THREE.Group();
  tTip.position.y = -0.152;
  tTip.rotation.x = 0.56;
  tTip.rotation.z = 0.5 * side;

  tTip.add(
    createDenseSculptLoft(
      [
        { y: 0.008, rx: 0.029, rz: 0.026 },
        { y: -0.055, rx: 0.021, rz: 0.021 },
        { y: -0.105, rx: 0.019, rz: 0.018 },
      ],
      12,
      3,
      armSculptMat,
      0.75,
      { amp: 0.006, freq: 26, seed: side * 27.1, lobeCount: 4, lobeAmp: 0.003, colorize: true },
    ),
  );

  const tClaw = makeSmoothTube(
    [
      [0, -0.085, -0.005],
      [0.016 * side, -0.2, 0.072],
      [0.028 * side, -0.312, 0.205],
      [0.036 * side, -0.4, 0.34],
    ],
    0.029,
    0.0012,
    clawMat,
    18,
    9,
    0.045,
    9,
    1.28,
    0.6,
    1.38,
  );
  tClaw.name = `claw_thumb_${side < 0 ? 'L' : 'R'}`;
  tTip.add(tClaw);

  thumb.add(tTip);
  hand.add(thumb);

  return hand;
}

function buildDemonFoot(
  skinMat: THREE.Material,
  clawMat: THREE.Material,
  side: -1 | 1,
): THREE.Group {
  const foot = new THREE.Group();
  foot.name = side < 0 ? 'ankle_L' : 'ankle_R';

  foot.add(
    createSmoothLoft(
      [
        { y: 0.0, cz: 0.065, rx: 0.128, rz: 0.185 },
        { y: 0.052, cz: 0.062, rx: 0.118, rz: 0.165 },
        { y: 0.115, cz: 0.03, rx: 0.084, rz: 0.105 },
        { y: 0.165, cz: 0.0, rx: 0.072, rz: 0.076 },
      ],
      16,
      skinMat,
      1.0,
    ),
  );

  foot.add(
    makeSmoothTube(
      [
        [0, 0.048, -0.065],
        [0, 0.028, -0.148],
        [0, 0.008, -0.208],
      ],
      0.032,
      0.004,
      clawMat,
      8,
      7,
    ),
  );

  const toes = [
    { x: -0.088, ang: -0.28, len: 0.135, claw: 0.118 },
    { x: -0.03, ang: -0.08, len: 0.168, claw: 0.142 },
    { x: 0.03, ang: 0.08, len: 0.172, claw: 0.145 },
    { x: 0.088, ang: 0.28, len: 0.13, claw: 0.114 },
  ];

  toes.forEach((t, i) => {
    const toeGrp = new THREE.Group();
    toeGrp.name = `toe_${i + 1}_${side < 0 ? 'L' : 'R'}`;
    toeGrp.position.set(t.x, 0.034, 0.145);
    toeGrp.rotation.y = t.ang;

    toeGrp.add(
      makeSmoothTube(
        [
          [0, 0.008, -0.02],
          [0, -0.004, t.len * 0.62],
          [0, -0.01, t.len],
        ],
        0.028,
        0.019,
        skinMat,
        7,
        8,
      ),
    );

    toeGrp.add(
      makeSmoothTube(
        [
          [0, -0.006, t.len * 0.88],
          [0, 0.008, t.len + t.claw * 0.45],
          [0, -0.024, t.len + t.claw],
        ],
        0.0195,
        0.0014,
        clawMat,
        9,
        8,
        0.015,
        6,
        1.18,
        0.84,
        1.12,
      ),
    );
    foot.add(toeGrp);
  });

  return foot;
}

// ---------------------------------------------------------------------------
// Public 360° Demon Rig Builder
// ---------------------------------------------------------------------------

export function buildUncannyVillain(
  maxAnisotropy: number,
  createSeveredHeadProp: () => THREE.Group,
  createDisposer: (root: THREE.Group, textures: THREE.Texture[]) => () => void,
): RedFaceRig {
  const root = new THREE.Group();
  root.name = 'demon_360_root';

  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.y = 1.11; // Exact flush contact for crouched feet on y = 0
  root.add(hips);

  const skinPBR = buildDemonHidePBR(maxAnisotropy);
  const hornPBR = buildHornBonePBR(maxAnisotropy);

  const skinMat = new THREE.MeshStandardMaterial({
    name: 'demon_hide_pbr',
    map: skinPBR.colorMap,
    normalMap: skinPBR.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughnessMap: skinPBR.roughnessMap,
    roughness: 0.82,
    metalness: 0.05,
  });

  const darkMuscleMat = new THREE.MeshStandardMaterial({
    name: 'demon_dark_tendon',
    color: 0x210907,
    normalMap: skinPBR.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.7,
    metalness: 0.08,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    name: 'demon_hard_plate',
    color: 0x120d0a,
    normalMap: skinPBR.normalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.52,
    metalness: 0.14,
  });

  const hornMat = new THREE.MeshStandardMaterial({
    name: 'demon_horn_bone',
    map: hornPBR.map,
    normalMap: hornPBR.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughness: 0.66,
    metalness: 0.08,
  });

  // Sickly decayed yellowed bone streaked with charred soot/umber rot & fresh blood splatters
  const boneCanvas = document.createElement('canvas');
  boneCanvas.width = 512;
  boneCanvas.height = 256;
  const bCtx = boneCanvas.getContext('2d')!;
  bCtx.fillStyle = '#b59d5e';
  bCtx.fillRect(0, 0, 512, 256);
  const bRand = seededRand(53197);
  for (let i = 0; i < 65; i++) {
    bCtx.fillStyle =
      i % 4 === 0
        ? 'rgba(182,158,64,0.52)'
        : i % 3 === 0
          ? 'rgba(38,26,18,0.52)'
          : 'rgba(28,18,16,0.44)';
    bCtx.fillRect(bRand() * 512, bRand() * 256, 18 + bRand() * 72, 4 + bRand() * 14);
  }
  // Dried clotted & wet bright crimson blood stains splattered heavily across yellowed bone shafts
  for (let i = 0; i < 105; i++) {
    const isFresh = i % 3 === 0;
    const isRot = i % 5 === 0;
    bCtx.fillStyle = isRot
      ? 'rgba(20,12,10,0.72)'
      : isFresh
        ? 'rgba(154,12,20,0.78)'
        : 'rgba(62,5,8,0.72)';
    const bx = bRand() * 512;
    const by = bRand() * 256;
    bCtx.beginPath();
    bCtx.ellipse(bx, by, 6 + bRand() * 34, 4 + bRand() * 16, bRand() * Math.PI, 0, Math.PI * 2);
    bCtx.fill();
  }
  const bloodyBoneTex = new THREE.CanvasTexture(boneCanvas);
  bloodyBoneTex.colorSpace = THREE.SRGBColorSpace;
  bloodyBoneTex.wrapS = THREE.RepeatWrapping;
  bloodyBoneTex.wrapT = THREE.RepeatWrapping;
  bloodyBoneTex.anisotropy = Math.min(8, maxAnisotropy);

  const boneMat = new THREE.MeshStandardMaterial({
    name: 'demon_bloody_bone',
    map: bloodyBoneTex,
    normalMap: hornPBR.normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughness: 0.44,
    metalness: 0.06,
  });

  const wetGoreMat = new THREE.MeshStandardMaterial({
    name: 'demon_wet_gore',
    color: 0x380405,
    normalMap: skinPBR.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughness: 0.16,
    metalness: 0.1,
  });

  const clawMat = new THREE.MeshStandardMaterial({
    name: 'demon_obsidian_claw',
    color: 0x0a0807,
    roughness: 0.16,
    metalness: 0.36,
  });

  // Bloody aged-ivory tooth texture: TubeGeometry U runs 0 (gum root) -> 1 (razor tip)
  const toothCanvas = document.createElement('canvas');
  toothCanvas.width = 128;
  toothCanvas.height = 64;
  const tg = toothCanvas.getContext('2d')!;
  const tGrad = tg.createLinearGradient(0, 0, 128, 0);
  tGrad.addColorStop(0.0, '#620814'); // Dark bloody gum root
  tGrad.addColorStop(0.28, '#ab121d'); // Fresh crimson blood stain
  tGrad.addColorStop(0.52, '#c7a44c'); // Sickly rotting yellow bone transition
  tGrad.addColorStop(0.8, '#dfd09a'); // Decayed yellowed ivory blade
  tGrad.addColorStop(1.0, '#e8dfb8'); // Sharp aged tip
  tg.fillStyle = tGrad;
  tg.fillRect(0, 0, 128, 64);
  const tSplatter = seededRand(8821);
  for (let i = 0; i < 20; i++) {
    tg.fillStyle = i % 2 === 0 ? 'rgba(130,14,22,0.75)' : 'rgba(72,6,12,0.68)';
    const sx = tSplatter() * 88;
    const sy = tSplatter() * 64;
    const rw = 6 + tSplatter() * 20;
    const rh = 2 + tSplatter() * 5;
    tg.beginPath();
    tg.ellipse(sx, sy, rw, rh, 0, 0, Math.PI * 2);
    tg.fill();
  }
  const toothTex = new THREE.CanvasTexture(toothCanvas);
  toothTex.colorSpace = THREE.SRGBColorSpace;

  const teethMat = new THREE.MeshStandardMaterial({
    name: 'demon_teeth_bloody',
    map: toothTex,
    roughness: 0.22,
    metalness: 0.05,
  });

  const mouthInnerMat = new THREE.MeshStandardMaterial({
    name: 'demon_throat_cavity',
    color: 0x160404,
    roughness: 0.85,
    metalness: 0.04,
  });
  const throatWallMat = new THREE.MeshStandardMaterial({
    name: 'demon_throat_flesh',
    color: 0x2c0606,
    normalMap: skinPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.4,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const darkSocketMat = new THREE.MeshStandardMaterial({
    color: 0x0b0504,
    roughness: 0.92,
  });

  // -------------------------------------------------------------------------
  // 1. ALIEN PREDATORY DEMONIC TORSO (Asymmetric, Distorted Ribcage, Twisted Waist!)
  // -------------------------------------------------------------------------
  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.rotation.x = 0.22;
  hips.add(spine);

  // NON-HUMAN ALIEN PREDATORY TORSO: deep concave rib cavities, twisted narrow waist, zero bodybuilder roundness
  const torsoMesh = createSmoothLoft(
    [
      { y: -0.1, cx: -0.012, cz: -0.015, rx: 0.278, rz: 0.195, shape: (th) => 1 + Math.sin(th * 2 - 0.3) * 0.09 }, // Heavy asymmetric hips
      { y: 0.05, cx: -0.016, cz: -0.018, rx: 0.244, rz: 0.172 },
      {
        y: 0.19,
        cx: 0.022,
        cz: -0.008,
        rx: 0.132,
        rz: 0.122,
        shape: (th) => 1 + Math.sin(th * 2 + 0.65) * 0.11 - (Math.sin(th) > 0.2 ? 0.12 : 0), // Unnaturally narrow twisted hollowed waist
      },
      {
        y: 0.33,
        cx: 0.018,
        cz: 0.014,
        rx: 0.205,
        rz: 0.172,
        shape: (th) => 1 + Math.cos(th * 6) * 0.045 - (Math.abs(Math.cos(th)) > 0.5 ? 0.09 : 0), // Recessed costal cavities
      },
      {
        y: 0.49,
        cx: -0.012,
        cz: 0.018,
        rx: 0.312,
        rz: 0.228,
        shape: (th) => 1 + Math.cos(th * 5 - 0.4) * 0.05 + (Math.sin(th) < -0.2 ? 0.14 : -0.04),
      },
      {
        y: 0.65,
        cx: 0.014,
        cz: -0.024,
        rx: 0.398,
        rz: 0.268,
        shape: (th) => 1 + (Math.sin(th) < -0.1 ? 0.22 : -0.06) + (Math.cos(th) > 0.25 ? 0.08 : -0.03),
      },
      {
        y: 0.78,
        cx: -0.018,
        cz: -0.048,
        rx: 0.422,
        rz: 0.278,
        shape: (th) => 1 + (Math.sin(th) < -0.15 ? 0.26 : -0.08) + (Math.cos(th) > 0.1 ? 0.09 : -0.04),
      },
      { y: 0.88, cx: 0.0, cz: -0.042, rx: 0.282, rz: 0.226 },
      { y: 0.95, cx: 0.0, cz: 0.015, rx: 0.175, rz: 0.17 },
    ],
    44,
    skinMat,
    2.6,
  );
  torsoMesh.name = 'torso_core';
  displaceSoftOrganic(torsoMesh.geometry, 0.024, 7.6, 2.3);
  spine.add(torsoMesh);

  // Overlapping asymmetrical diagonal organic fascia straps & chitinous chest plates (NO round bodybuilding pecs!)
  const fasciaStraps: Array<{ pts: [number, number, number][]; r0: number; r1: number; mat: THREE.Material }> = [
    { pts: [[-0.02, 0.8, 0.215], [-0.21, 0.72, 0.235], [-0.42, 0.71, 0.08]], r0: 0.068, r1: 0.052, mat: skinMat },
    { pts: [[0.03, 0.83, 0.22], [0.24, 0.76, 0.245], [0.46, 0.75, 0.06]], r0: 0.076, r1: 0.056, mat: skinMat },
    { pts: [[-0.05, 0.67, 0.232], [-0.24, 0.6, 0.212], [-0.36, 0.64, 0.05]], r0: 0.048, r1: 0.034, mat: darkMuscleMat },
    { pts: [[0.06, 0.7, 0.238], [0.26, 0.62, 0.208], [0.38, 0.67, 0.04]], r0: 0.052, r1: 0.036, mat: darkMuscleMat },
  ];
  for (const fs of fasciaStraps) {
    spine.add(makeSmoothTube(fs.pts, fs.r0, fs.r1, fs.mat, 14, 9, 0.04, 8, 1.0, 1.25, 0.72));
  }
  for (const sx of [-1, 1]) {
    const plateGeo = new THREE.SphereGeometry(0.145, 16, 12);
    plateGeo.scale(1.48, 0.28, 0.52);
    displaceSoftOrganic(plateGeo, 0.016, 12, sx * 14.3);
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(sx * (0.205 + (sx > 0 ? 0.028 : 0)), sx > 0 ? 0.76 : 0.715, 0.215);
    plate.rotation.set(-0.28, sx * -0.32, sx * -0.26);
    plate.castShadow = true;
    spine.add(plate);
  }

  // Gnarled crooked bloody sternum keel anchoring the horrific splayed ribcage
  spine.add(
    makeSmoothTube(
      [
        [0.012, 0.81, 0.228],
        [-0.022, 0.57, 0.246],
        [0.024, 0.34, 0.198],
        [-0.02, 0.13, 0.145],
        [0.004, -0.02, 0.158],
      ],
      0.038,
      0.024,
      boneMat,
      16,
      9,
      0.08,
      11,
      1.0,
      1.18,
      0.86,
    ),
  );

  // Dark visceral thoracic gore core & pulsating fleshy organ mass visible deep INSIDE the open ribcage
  const visceraGeo = new THREE.SphereGeometry(0.18, 22, 16);
  visceraGeo.scale(1.12, 1.48, 0.68);
  displaceSoftOrganic(visceraGeo, 0.028, 9.5, 17.2);
  const viscera = new THREE.Mesh(visceraGeo, wetGoreMat);
  viscera.position.set(0.012, 0.45, 0.095);
  viscera.castShadow = true;
  spine.add(viscera);

  // TERRIFYING REALISTIC EXPOSED BLOODY RIBCAGE: 7 jagged anatomically curved rib pairs, deep wet gore cavities & frayed muscle ribbons!
  for (let i = 0; i < 7; i++) {
    for (const sx of [-1, 1]) {
      const asym = sx < 0 ? 0.024 * (i % 2 === 0 ? 1 : -1) : -0.016;
      const ry = 0.66 - i * 0.07 + asym;
      const w = 0.328 - i * 0.026 + (sx > 0 && i < 2 ? 0.026 : 0);
      const zf = 0.196 - i * 0.015;
      const isBroken = (i === 4 && sx > 0) || (i === 5 && sx < 0);

      // Deep dark glistening gore trough tucked directly beneath each rib
      spine.add(
        makeSmoothTube(
          [
            [sx * 0.044, ry - 0.024, zf - 0.008],
            [sx * (w * 0.56), ry - 0.066, zf - 0.024],
            [sx * (w * 0.88), ry - 0.032, -0.065],
          ],
          0.028,
          0.018,
          mouthInnerMat,
          9,
          6,
        ),
      );

      // Realistic curved flattened bloody bone rib (2 lower ribs cracked/jutting outward!)
      const ribPts: [number, number, number][] = isBroken
        ? [
            [sx * (w * 0.86), ry + 0.048, -0.175],
            [sx * (w * 1.05), ry - 0.006, -0.04],
            [sx * (w * 0.72), ry - 0.04, zf + 0.045],
            [sx * (w * 0.36), ry - 0.014, zf + 0.088],
          ]
        : [
            [sx * 0.024, ry + 0.018, zf + 0.032],
            [sx * (w * 0.62), ry - 0.036, zf + 0.016],
            [sx * (w * 1.06), ry - 0.006, -0.045],
            [sx * (w * 0.85), ry + 0.056, -0.178],
          ];
      spine.add(
        makeSmoothTube(
          ribPts,
          isBroken ? 0.022 : 0.03 - i * 0.0018,
          isBroken ? 0.004 : 0.017,
          boneMat,
          14,
          8,
          0.04,
          9,
          1.0,
          0.74,
          1.34,
        ),
      );

      // Torn frayed wet crimson muscle/fascia ribbons clinging between open ribs
      if (i < 5) {
        spine.add(
          makeSmoothTube(
            [
              [sx * (w * 0.28), ry - 0.008, zf + 0.018],
              [sx * (w * 0.44), ry - 0.052, zf - 0.008],
              [sx * (w * 0.62), ry - 0.072, zf - 0.014],
            ],
            0.012,
            0.006,
            wetGoreMat,
            7,
            5,
          ),
        );
      }

      // Dripping clotted blood/gore tendrils hanging off the lowest floating ribs
      if (i >= 4) {
        spine.add(
          makeSmoothTube(
            [
              [sx * (w * 0.54), ry - 0.032, zf + 0.014],
              [sx * (w * 0.52), ry - 0.11, zf + 0.004],
              [sx * (w * 0.5), ry - 0.185, zf - 0.008],
            ],
            0.0085,
            0.0022,
            wetGoreMat,
            8,
            5,
          ),
        );
      }
    }
  }

  // Irregular sinuous flayed abdominal & oblique gore cords wrapping narrow twisted waist
  const abDefs: Array<{ pts: [number, number, number][]; r: number; mat: THREE.Material }> = [
    { pts: [[-0.02, 0.42, 0.206], [-0.11, 0.29, 0.182], [-0.065, 0.15, 0.138]], r: 0.038, mat: darkMuscleMat },
    { pts: [[0.032, 0.45, 0.214], [0.118, 0.3, 0.176], [0.075, 0.16, 0.132]], r: 0.044, mat: wetGoreMat },
    { pts: [[-0.135, 0.32, 0.145], [-0.148, 0.19, 0.102], [-0.118, 0.06, 0.095]], r: 0.034, mat: darkMuscleMat },
    { pts: [[0.148, 0.3, 0.14], [0.162, 0.17, 0.09], [0.125, 0.04, 0.085]], r: 0.038, mat: wetGoreMat },
    { pts: [[0.012, 0.21, 0.158], [-0.062, 0.09, 0.148], [-0.024, -0.05, 0.155]], r: 0.038, mat: wetGoreMat },
    { pts: [[0.055, 0.17, 0.154], [0.105, 0.05, 0.144], [0.052, -0.06, 0.148]], r: 0.034, mat: darkMuscleMat },
  ];
  for (const { pts, r, mat } of abDefs) {
    spine.add(makeSmoothTube(pts, r, r * 0.62, mat, 10, 8));
  }

  // Heavy asymmetrical hips & flaring bony iliac armor crests
  for (const sx of [-1, 1]) {
    const gGeo = new THREE.SphereGeometry(sx > 0 ? 0.182 : 0.164, 18, 14);
    gGeo.scale(1.12, 1.16, 1.04);
    displaceSoftOrganic(gGeo, 0.02, 10, sx * 8.2);
    const glute = new THREE.Mesh(gGeo, skinMat);
    glute.position.set(sx * 0.138, -0.04, -0.105);
    glute.castShadow = true;
    spine.add(glute);

    const hipSpur = makeBoneCrest(0.165, sx > 0 ? 0.138 : 0.118, 0.036, -0.04, boneMat);
    hipSpur.position.set(sx * 0.26, 0.052, -0.01);
    hipSpur.rotation.z = sx * -1.14;
    hipSpur.rotation.y = sx * 0.28;
    spine.add(hipSpur);
  }

  // UNEVEN, SLOPED, CRAGGY ASYMMETRIC PREDATORY SHOULDERS (NOT round bodybuilder globes!)
  for (const sx of [-1, 1]) {
    const asymH = sx > 0 ? 0.068 : -0.024;
    const asymS = sx > 0 ? 1.1 : 0.94;
    const dGeo = new THREE.SphereGeometry(0.242 * asymS, 24, 18);
    dGeo.scale(1.38, 0.78, 1.08);
    displaceSoftOrganic(dGeo, 0.034, 6.8, sx * 13.7);
    const delt = new THREE.Mesh(dGeo, skinMat);
    delt.name = sx < 0 ? 'shoulder_L' : 'shoulder_R';
    delt.position.set(sx * 0.475, 0.755 + asymH, -0.035);
    delt.rotation.z = sx * -0.34;
    delt.castShadow = true;
    delt.receiveShadow = true;
    spine.add(delt);

    // Craggy dark chitinous shoulder carapace sloping jaggedly outward
    const capGeo = new THREE.SphereGeometry(0.19 * asymS, 16, 12);
    capGeo.scale(1.34, 0.34, 0.95);
    displaceSoftOrganic(capGeo, 0.026, 10.5, sx * 19.4);
    const cap = new THREE.Mesh(capGeo, plateMat);
    cap.position.set(sx * 0.47, 0.87 + asymH, -0.038);
    cap.rotation.z = sx * -0.44;
    cap.castShadow = true;
    spine.add(cap);

    // Asymmetric jagged bony crests erupting out of shoulder ridge
    const shSpurMain = makeBoneCrest(0.19, sx > 0 ? 0.24 : 0.175, 0.04, -0.068, boneMat);
    shSpurMain.position.set(sx * 0.535, 0.835 + asymH, -0.028);
    shSpurMain.rotation.z = sx * -0.78;
    shSpurMain.rotation.x = -0.28;
    spine.add(shSpurMain);

    const shSpurRear = makeBoneCrest(0.145, sx > 0 ? 0.165 : 0.132, 0.03, -0.052, hornMat);
    shSpurRear.position.set(sx * 0.415, 0.87 + asymH, -0.155);
    shSpurRear.rotation.z = sx * -0.5;
    shSpurRear.rotation.x = -0.5;
    spine.add(shSpurRear);

    // Hunched asymmetrical trapezius & flared scapular wing bone crests on upper back
    const trapGeo = new THREE.SphereGeometry(0.205 * asymS, 20, 14);
    trapGeo.scale(1.32, 0.86, 1.08);
    displaceSoftOrganic(trapGeo, 0.022, 8.2, sx * 3.9);
    const trap = new THREE.Mesh(trapGeo, skinMat);
    trap.position.set(sx * 0.2, 0.84 + asymH * 0.45, -0.128);
    trap.rotation.z = sx * -0.5;
    trap.castShadow = true;
    spine.add(trap);

    const scap = makeBoneCrest(0.225, sx > 0 ? 0.215 : 0.175, 0.038, -0.095, boneMat);
    scap.position.set(sx * 0.275, 0.845 + asymH * 0.45, -0.198);
    scap.rotation.x = -0.38;
    scap.rotation.z = sx * -0.38;
    spine.add(scap);

    const scapLow = makeBoneCrest(0.15, 0.128, 0.028, -0.054, hornMat);
    scapLow.position.set(sx * 0.245, 0.645, -0.22);
    scapLow.rotation.x = -0.48;
    scapLow.rotation.z = sx * -0.42;
    spine.add(scapLow);
  }

  // 8 irregular jagged vertebral bone spikes curving down the hunched demonic back
  const spineSpikes = [
    { y: 0.91, z: -0.205, l: 0.11, h: 0.125, tilt: 0.06 },
    { y: 0.81, z: -0.268, l: 0.132, h: 0.168, tilt: -0.05 },
    { y: 0.69, z: -0.302, l: 0.138, h: 0.18, tilt: 0.07 },
    { y: 0.57, z: -0.295, l: 0.124, h: 0.148, tilt: -0.06 },
    { y: 0.44, z: -0.245, l: 0.108, h: 0.118, tilt: 0.04 },
    { y: 0.32, z: -0.192, l: 0.098, h: 0.096, tilt: -0.05 },
    { y: 0.2, z: -0.158, l: 0.088, h: 0.076, tilt: 0.04 },
    { y: 0.08, z: -0.148, l: 0.078, h: 0.064, tilt: -0.04 },
  ];
  for (const sp of spineSpikes) {
    const crest = makeBoneCrest(sp.l, sp.h, 0.03, -0.038, boneMat);
    crest.position.set(sp.tilt * 0.15, sp.y, sp.z);
    crest.rotation.x = -0.34;
    crest.rotation.z = sp.tilt;
    spine.add(crest);
  }

  // -------------------------------------------------------------------------
  // 2. MASSIVE, ANATOMICALLY CONNECTED, MUSCULAR 3D NECK & TENDON BRIDGE
  // Seamless transition from upper chest/clavicles & dorsal traps into skull!
  // -------------------------------------------------------------------------
  const facePBR = buildDemonFacePBR(maxAnisotropy);
  const headSkinMat = new THREE.MeshStandardMaterial({
    name: 'demon_head_hide_pbr',
    map: facePBR.colorMap,
    normalMap: facePBR.normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: facePBR.roughnessMap,
    roughness: 0.82,
    metalness: 0.04,
  });

  const gumMat = new THREE.MeshStandardMaterial({
    name: 'demon_gums_wet',
    color: 0x3d0808,
    normalMap: facePBR.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.34,
    metalness: 0.05,
  });

  const neckMesh = createSmoothLoft(
    [
      { y: 0.74, cz: -0.02, rx: 0.228, rz: 0.218 }, // Deeply anchored inside chest & upper back
      { y: 0.86, cz: 0.042, rx: 0.195, rz: 0.19 },
      { y: 0.99, cz: 0.125, rx: 0.162, rz: 0.164 }, // Sweeps powerfully forward clearing the ribcage!
      { y: 1.11, cz: 0.205, rx: 0.154, rz: 0.16 },
      { y: 1.225, cz: 0.258, rx: 0.158, rz: 0.172 }, // Fuses seamlessly into forward-shifted skull base
    ],
    28,
    skinMat,
    1.35,
  );
  neckMesh.name = 'neck';
  displaceSoftOrganic(neckMesh.geometry, 0.012, 11, 4.7);
  spine.add(neckMesh);

  // Thick paired sternocleidomastoid (SCM) muscle bands curving forward to follow the extended head
  for (const sx of [-1, 1]) {
    spine.add(
      makeSmoothTube(
        [
          [sx * 0.036, 0.78, 0.21],
          [sx * 0.095, 0.96, 0.22],
          [sx * 0.132, 1.12, 0.242],
          [sx * 0.144, 1.23, 0.228],
        ],
        0.042,
        0.03,
        skinMat,
        12,
        8,
      ),
    );
    // Secondary deeper tendon cord riding alongside SCM
    spine.add(
      makeSmoothTube(
        [
          [sx * 0.115, 0.79, 0.155],
          [sx * 0.148, 0.99, 0.172],
          [sx * 0.158, 1.2, 0.2],
        ],
        0.028,
        0.022,
        wetGoreMat,
        10,
        7,
      ),
    );
    // Heavy dorsal trapezius / nuchal pillar anchoring rear skull occiput forward to upper back!
    spine.add(
      makeSmoothTube(
        [
          [sx * 0.115, 0.72, -0.178],
          [sx * 0.112, 0.93, -0.04],
          [sx * 0.095, 1.11, 0.088],
          [sx * 0.082, 1.24, 0.158],
        ],
        0.082,
        0.056,
        skinMat,
        12,
        9,
      ),
    );
    // Lateral scalene bridge smoothly connecting shoulders into extended lower neck
    spine.add(
      makeSmoothTube(
        [
          [sx * 0.285, 0.81, 0.01],
          [sx * 0.195, 0.95, 0.095],
          [sx * 0.142, 1.1, 0.192],
        ],
        0.068,
        0.044,
        skinMat,
        10,
        8,
      ),
    );
    // Sculpted clavicle collarbone ridge tying chest to neck base
    spine.add(
      makeSmoothTube(
        [
          [sx * 0.028, 0.805, 0.21],
          [sx * 0.155, 0.822, 0.185],
          [sx * 0.305, 0.81, 0.105],
        ],
        0.028,
        0.022,
        boneMat,
        10,
        7,
      ),
    );
  }

  // Central posterior spinal tendon column flowing straight into forward skull occiput
  spine.add(
    makeSmoothTube(
      [
        [0, 0.75, -0.195],
        [0, 0.96, -0.04],
        [0, 1.18, 0.132],
      ],
      0.056,
      0.04,
      wetGoreMat,
      10,
      7,
    ),
  );

  // Anterior larynx / thyroid cartilage & trachea rings on extended front throat
  const throat = makeSmoothTube(
    [
      [0, 0.81, 0.198],
      [0, 0.96, 0.268],
      [0, 1.095, 0.325],
    ],
    0.044,
    0.036,
    darkMuscleMat,
    10,
    8,
    0.1,
    10,
  );
  spine.add(throat);

  // -------------------------------------------------------------------------
  // 3. LOCKED APPROVED DEMONIC HEAD, FACE, JAW, TONGUE & HORNS — UNTOUCHED!
  // Shifted slightly forward/up on extended neck so open mouth clears ribcage cleanly.
  // -------------------------------------------------------------------------
  const headPivot = new THREE.Group();
  headPivot.name = 'head';
  headPivot.position.set(0, 1.21, 0.305);

  const skullMesh = new THREE.Mesh(sculptDemonicSkullGeo(), headSkinMat);
  skullMesh.name = 'skull';
  skullMesh.castShadow = true;
  skullMesh.receiveShadow = true;
  headPivot.add(skullMesh);

  // Sculpted 3D cranial sagittal ridge crest & frontal bony plates
  const sagittalPlate = makeSmoothTube(
    [
      [0, 0.145, 0.178],
      [0, 0.238, 0.06],
      [0, 0.225, -0.11],
      [0, 0.105, -0.22],
    ],
    0.026,
    0.034,
    headSkinMat,
    12,
    8,
    0.06,
    10,
    0.95,
    1.15,
    0.65,
  );
  headPivot.add(sagittalPlate);

  const upperLipGrp = new THREE.Group();
  upperLipGrp.name = 'upper_lip_snarl';
  headPivot.add(upperLipGrp);

  // Layered heavy 3D bony brow arches & supraorbital osteoderm plates, cheekbones, masseters & lip folds
  for (const sx of [-1, 1]) {
    // Heavy V-shaped protruding brow shelf arching smoothly into horn root boss
    const browPlate = makeSmoothTube(
      [
        [sx * 0.016, 0.064, 0.214],
        [sx * 0.072, 0.092, 0.218],
        [sx * 0.142, 0.098, 0.158],
        [sx * 0.168, 0.106, 0.068],
      ],
      0.025,
      0.036,
      headSkinMat,
      12,
      8,
      0.07,
      8,
      0.95,
      1.05,
      0.78,
    );
    browPlate.castShadow = true;
    headPivot.add(browPlate);

    // Secondary forehead ridge rising from brow toward horn socket
    const templeRidge = makeSmoothTube(
      [
        [sx * 0.032, 0.095, 0.205],
        [sx * 0.095, 0.138, 0.165],
        [sx * 0.148, 0.152, 0.088],
      ],
      0.018,
      0.026,
      headSkinMat,
      9,
      7,
    );
    headPivot.add(templeRidge);

    // Hardened angular cheekbone / zygomatic arch connecting eye rim to ear mastoid
    const zygoBone = makeSmoothTube(
      [
        [sx * 0.078, -0.022, 0.204],
        [sx * 0.156, -0.008, 0.152],
        [sx * 0.194, 0.004, 0.056],
        [sx * 0.178, 0.012, -0.048],
      ],
      0.026,
      0.024,
      headSkinMat,
      12,
      8,
      0.05,
      6,
      1.0,
      0.95,
      0.72,
    );
    zygoBone.castShadow = true;
    headPivot.add(zygoBone);

    // Thick masseter jaw-closing muscle visibly connecting upper cheekbone to jaw corner
    const masseter = makeSmoothTube(
      [
        [sx * 0.156, -0.018, 0.085],
        [sx * 0.152, -0.092, 0.052],
        [sx * 0.136, -0.162, 0.025],
      ],
      0.042,
      0.034,
      darkMuscleMat,
      9,
      8,
    );
    headPivot.add(masseter);

    // Deep sculpted nasolabial snarl fold sweeping from nostril wing to mouth corner
    const snarlFold = makeSmoothTube(
      [
        [sx * 0.048, -0.008, 0.236],
        [sx * 0.096, -0.042, 0.208],
        [sx * 0.135, -0.084, 0.132],
      ],
      0.016,
      0.02,
      headSkinMat,
      9,
      7,
    );
    headPivot.add(snarlFold);

    // Pulled-back snarling upper lip shelf (animates upward during THREATENING/SNARLING/FULL OPEN!)
    const upperLip = makeSmoothTube(
      [
        [0, -0.068, 0.246],
        [sx * 0.056, -0.058, 0.232],
        [sx * 0.112, -0.068, 0.18],
        [sx * 0.138, -0.092, 0.105],
      ],
      0.016,
      0.014,
      headSkinMat,
      10,
      7,
    );
    upperLipGrp.add(upperLip);

    // Stretched fleshy internal cheek/jaw ligament web (scales vertically as mouth opens impossibly wide!)
    const jawWeb = makeSmoothTube(
      [
        [sx * 0.122, 0, 0],
        [sx * 0.114, -0.035, -0.012],
        [sx * 0.11, -0.072, -0.022],
      ],
      0.014,
      0.011,
      gumMat,
      8,
      7,
    );
    jawWeb.name = sx < 0 ? 'jaw_web_L' : 'jaw_web_R';
    jawWeb.position.set(0, -0.082, 0.115);
    headPivot.add(jawWeb);

    // Secondary deep inner jaw-hinge tendon cord (named so it stretches cleanly during unhinging!)
    const innerWeb = makeSmoothTube(
      [
        [sx * 0.095, 0, 0],
        [sx * 0.088, -0.042, -0.016],
        [sx * 0.084, -0.084, -0.026],
      ],
      0.012,
      0.009,
      gumMat,
      7,
      6,
    );
    innerWeb.name = sx < 0 ? 'inner_web_L' : 'inner_web_R';
    innerWeb.position.set(0, -0.08, 0.078);
    headPivot.add(innerWeb);

    // Sculpted pointed ribbed demonic ear sweeping backward behind horn root
    const ear = buildDemonicEar(sx as -1 | 1, headSkinMat, darkSocketMat);
    ear.position.set(sx * 0.182, 0.026, -0.032);
    headPivot.add(ear);
  }

  // Sculpted 3D projecting demonic nasal bridge & flared nostril wings
  const noseBridge = makeSmoothTube(
    [
      [0, 0.062, 0.226],
      [0, 0.012, 0.256],
      [0, -0.032, 0.264],
      [0, -0.048, 0.244],
    ],
    0.022,
    0.024,
    headSkinMat,
    10,
    8,
    0.06,
    10,
    0.95,
    1.15,
    0.85,
  );
  noseBridge.castShadow = true;
  headPivot.add(noseBridge);

  for (const sx of [-1, 1]) {
    // Thick flared nostril wing arching over hollow dark nostril cavity
    const nostrilWing = makeSmoothTube(
      [
        [sx * 0.016, -0.018, 0.258],
        [sx * 0.048, -0.036, 0.248],
        [sx * 0.042, -0.052, 0.232],
      ],
      0.016,
      0.011,
      headSkinMat,
      8,
      7,
    );
    headPivot.add(nostrilWing);

    // Deep dark hollow nostril slit
    const nostrilHole = new THREE.Mesh(
      new THREE.SphereGeometry(0.013, 10, 8),
      mouthInnerMat,
    );
    nostrilHole.scale.set(0.85, 1.32, 0.72);
    nostrilHole.rotation.z = sx * 0.25;
    nostrilHole.position.set(sx * 0.026, -0.042, 0.246);
    headPivot.add(nostrilHole);
  }

  // Two large thick curved ringed horns — EXACT SAME placement & curvature preserved!
  const hornL = makeSmoothTube(
    [
      [-0.11, 0.092, 0.015],
      [-0.225, 0.19, -0.025],
      [-0.312, 0.33, -0.07],
      [-0.305, 0.49, -0.055],
      [-0.235, 0.615, 0.005],
    ],
    0.068,
    0.005,
    hornMat,
    32,
    16,
    0.115,
    26,
    1.18,
  );
  hornL.name = 'horn_L';
  headPivot.add(hornL);

  const hornR = makeSmoothTube(
    [
      [0.115, 0.088, 0.018],
      [0.24, 0.175, -0.02],
      [0.338, 0.3, -0.058],
      [0.335, 0.448, -0.032],
      [0.268, 0.562, 0.036],
    ],
    0.074,
    0.006,
    hornMat,
    32,
    16,
    0.12,
    24,
    1.15,
  );
  hornR.name = 'horn_R';
  headPivot.add(hornR);

  // Deeply embedded organic cranial bone bosses & flesh root sockets fusing horns straight into skull
  for (const [sx, hx, hy, hz, tx, ty, tz, r] of [
    [-1, -0.124, 0.104, 0.009, -0.225, 0.19, -0.025, 0.074],
    [1, 0.13, 0.099, 0.012, 0.24, 0.175, -0.02, 0.08],
  ] as [number, number, number, number, number, number, number, number][]) {
    const bossGeo = new THREE.SphereGeometry(r * 1.18, 18, 14);
    bossGeo.scale(1.06, 0.88, 1.14);
    displaceSoftOrganic(bossGeo, 0.014, 16, sx * 7.3);
    const boss = new THREE.Mesh(bossGeo, headSkinMat);
    boss.position.set(hx * 0.9, hy * 0.95, hz);
    boss.castShadow = true;
    boss.receiveShadow = true;
    headPivot.add(boss);

    const socketCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.94, r * 1.18, 0.068, 16, 2),
      headSkinMat,
    );
    displaceSoftOrganic(socketCollar.geometry, 0.009, 20, sx * 12.1);
    socketCollar.position.set(hx, hy, hz);
    socketCollar.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(tx - hx, ty - hy, tz - hz).normalize(),
    );
    socketCollar.castShadow = true;
    headPivot.add(socketCollar);
  }

  // Deeply recessed hooded demonic eyes with crimson-ember iris & vertical slit pupil
  const eyeL = buildDemonicEye(-1, headSkinMat, darkSocketMat);
  eyeL.socket.position.set(-0.082, 0.032, 0.16);
  eyeL.socket.rotation.y = -0.2;
  headPivot.add(eyeL.socket);

  const eyeR = buildDemonicEye(1, headSkinMat, darkSocketMat);
  eyeR.socket.position.set(0.082, 0.032, 0.16);
  eyeR.socket.rotation.y = 0.2;
  headPivot.add(eyeR.socket);

  // Recessed dark fleshy mouth backing (pushed FAR BACK at z=0.025 so it NEVER blocks teeth, jaw, or throat rings!)
  const mouthCav = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 18, 14),
    mouthInnerMat,
  );
  mouthCav.scale.set(0.88, 0.92, 0.42);
  mouthCav.position.set(0, -0.145, 0.022);
  headPivot.add(mouthCav);

  // Deep sculpted fleshy crimson throat tunnel clearly visible behind teeth & tongue
  const throatTunnel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.072, 0.26, 18, 1, true),
    throatWallMat,
  );
  throatTunnel.position.set(0, -0.185, 0.032);
  throatTunnel.rotation.x = 0.24;
  headPivot.add(throatTunnel);

  // Visible dark-crimson muscular pharynx rings receding deep down the throat
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.072 - i * 0.008, 0.011, 8, 16),
      throatWallMat,
    );
    ring.position.set(0, -0.135 - i * 0.048, 0.068 - i * 0.016);
    ring.rotation.x = Math.PI * 0.36;
    headPivot.add(ring);
  }

  // Deep dark gullet bottom recess
  const gulletCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0x050001 }),
  );
  gulletCore.scale.set(1.0, 1.4, 0.5);
  gulletCore.position.set(0, -0.22, 0.03);
  headPivot.add(gulletCore);

  // Hanging fleshy dark-crimson uvula right at the back of the upper palate
  const uvula = makeSmoothTube(
    [
      [0, -0.068, 0.11],
      [0, -0.105, 0.098],
      [0.004, -0.138, 0.092],
    ],
    0.016,
    0.007,
    gumMat,
    8,
    7,
  );
  headPivot.add(uvula);

  // Fleshy dark-red upper hard-palate roof ribs visible when jaw drops wide open
  for (let i = 0; i < 4; i++) {
    const rz = 0.19 - i * 0.032;
    headPivot.add(
      makeSmoothTube(
        [
          [-0.088, -0.07, rz - 0.02],
          [0, -0.054, rz],
          [0.088, -0.07, rz - 0.02],
        ],
        0.012,
        0.012,
        gumMat,
        10,
        6,
      ),
    );
  }

  const upperGum = makeSmoothTube(
    [
      [-0.128, -0.084, 0.108],
      [-0.096, -0.068, 0.196],
      [-0.044, -0.064, 0.236],
      [0, -0.068, 0.246],
      [0.044, -0.064, 0.236],
      [0.096, -0.068, 0.196],
      [0.128, -0.084, 0.108],
    ],
    0.025,
    0.025,
    gumMat,
    18,
    9,
  );
  headPivot.add(upperGum);

  // Subtle internal mouth light illuminating bloody teeth, palate ribs, uvula & throat depth
  const mouthLight = new THREE.PointLight(0xd9686e, 0.72, 1.05, 1.8);
  mouthLight.position.set(0, -0.155, 0.25);
  headPivot.add(mouthLight);

  const tRand = seededRand(6617);
  // OUTER PRIMARY ROW: 15 razor-sharp bloody curved upper teeth with TWO ENORMOUS upper fangs (clearly in front!)
  for (let i = -7; i <= 7; i++) {
    const f = i / 7;
    const absI = Math.abs(i);
    const isPrimaryFang = absI === 3;
    const isSecondaryFang = absI === 2;
    const isMolar = absI >= 5;
    const len = isPrimaryFang
      ? 0.145
      : isSecondaryFang
        ? 0.092
        : isMolar
          ? 0.05 + tRand() * 0.016
          : 0.064 + tRand() * 0.02;
    const rad = isPrimaryFang
      ? 0.0185
      : isSecondaryFang
        ? 0.0125
        : 0.0092 + tRand() * 0.0026;
    const tx = f * 0.126;
    const tz = 0.244 - f * f * 0.118;
    const ty = -0.072 + (absI >= 3 ? 0.004 : 0) - f * f * 0.012;
    const fang = makeCurvedTooth(
      rad,
      len,
      -1,
      isPrimaryFang ? 0.026 : 0.01,
      teethMat,
    );
    fang.rotation.z = f * -0.12 + (tRand() - 0.5) * 0.1;
    fang.rotation.x = isPrimaryFang ? 0.1 : 0.05;
    fang.position.set(tx, ty, tz);
    headPivot.add(fang);
  }

  // INNER SECONDARY ROW: 11 irregular needle-sharp bloody teeth receding cleanly behind main upper row
  for (let i = -5; i <= 5; i++) {
    const f = i / 5;
    const len = 0.054 + tRand() * 0.026;
    const rad = 0.0082 + tRand() * 0.0022;
    const innerTooth = makeCurvedTooth(rad, len, -1, 0.014, teethMat);
    innerTooth.position.set(f * 0.096, -0.064, 0.204 - f * f * 0.088);
    innerTooth.rotation.x = 0.22;
    innerTooth.rotation.z = f * -0.12 + (tRand() - 0.5) * 0.16;
    headPivot.add(innerTooth);
  }

  // Reconstructed articulated horseshoe lower jaw / mandible (NO BoxGeometry!)
  const jawPivotZ = 0.025;
  const jawPivot = new THREE.Group();
  jawPivot.name = 'jaw';
  jawPivot.position.set(0, -0.068, jawPivotZ);

  const jawMesh = new THREE.Mesh(createMandibleGeo(jawPivotZ), headSkinMat);
  jawMesh.name = 'mandible';
  jawMesh.castShadow = true;
  jawMesh.receiveShadow = true;
  jawPivot.add(jawMesh);

  // Under-chin submental muscle sling smoothly tying lower jaw back into upper throat
  jawPivot.add(
    makeSmoothTube(
      [
        [0, -0.156, 0.155],
        [0, -0.126, 0.065],
        [0, -0.112, -0.04],
      ],
      0.044,
      0.068,
      headSkinMat,
      10,
      8,
      0,
      0,
      1.0,
      1.45,
      0.62,
    ),
  );

  // Dark fleshy lower alveolar gums following the mandible arch
  jawPivot.add(
    makeSmoothTube(
      [
        [-0.106, -0.088, 0.068],
        [-0.072, -0.102, 0.142],
        [0, -0.11, 0.178],
        [0.072, -0.102, 0.142],
        [0.106, -0.088, 0.068],
      ],
      0.02,
      0.02,
      gumMat,
      16,
      8,
    ),
  );

  // Thick internal muscular jaw pillars flanking tongue deep inside the unhinging maw
  for (const sx of [-1, 1]) {
    jawPivot.add(
      makeSmoothTube(
        [
          [sx * 0.095, -0.06, 0.02],
          [sx * 0.082, -0.098, 0.08],
          [sx * 0.045, -0.112, 0.14],
        ],
        0.022,
        0.015,
        gumMat,
        8,
        7,
      ),
    );
  }

  // Wet glossy crimson muscle material so dangling tongue stands out clearly against dark throat
  const tongueMat = new THREE.MeshStandardMaterial({
    name: 'demon_tongue_wet',
    color: 0x6b0c0d,
    normalMap: facePBR.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.2,
    metalness: 0.06,
  });

  // Thin wet crimson saliva/sinew strands tucked between upper & lower fang corners (never floating over ribs!)
  const mouthStrands = new THREE.Group();
  mouthStrands.name = 'mouth_strands';
  mouthStrands.position.set(0, -0.075, 0.19);
  for (const [sx, sz, r] of [
    [-0.082, -0.032, 0.0032],
    [-0.048, 0.004, 0.0022],
    [0.05, 0.004, 0.0024],
    [0.084, -0.034, 0.0032],
  ]) {
    const strand = makeSmoothTube(
      [
        [sx, 0, sz],
        [sx * 0.92, -0.048, sz * 0.85],
        [sx * 0.96, -0.096, sz * 0.65],
      ],
      r,
      r * 0.6,
      tongueMat,
      7,
      5,
    );
    mouthStrands.add(strand);
  }
  headPivot.add(mouthStrands);

  // LONG, HEAVY, WET, DANGLING FORKED DEMONIC TONGUE (drapes straight down past chin when open!)
  const tongueGrp = new THREE.Group();
  tongueGrp.name = 'tongue';
  tongueGrp.position.set(0, -0.095, 0.015);
  tongueGrp.add(
    makeSmoothTube(
      [
        [0, 0.0, -0.02],
        [0.008, 0.024, 0.065],
        [-0.012, 0.012, 0.155],
        [0.006, -0.048, 0.238],
        [-0.008, -0.145, 0.278],
        [0.005, -0.245, 0.268],
      ],
      0.048,
      0.013,
      tongueMat,
      22,
      10,
      0.08,
      16,
      0.9,
      1.42,
      0.66,
    ),
  );
  // Central longitudinal ridge groove & heavy dangling forked tips
  for (const sx of [-1, 1]) {
    tongueGrp.add(
      makeSmoothTube(
        [
          [0.005, -0.232, 0.268],
          [sx * 0.022, -0.295, 0.276],
          [sx * 0.036, -0.355, 0.258],
        ],
        0.0125,
        0.0022,
        tongueMat,
        9,
        6,
      ),
    );
  }
  // Tucked back inside closed skull initially so closed face silhouette stays 100% exact
  tongueGrp.scale.set(0.88, 0.85, 0.34);
  jawPivot.add(tongueGrp);

  // OUTER PRIMARY LOWER ROW: 13 razor-sharp curved teeth + TWO ENORMOUS lower primary fangs
  for (let i = -6; i <= 6; i++) {
    const f = i / 6;
    const absI = Math.abs(i);
    const isCanine = absI === 2;
    const len = isCanine ? 0.125 : absI >= 4 ? 0.042 + tRand() * 0.016 : 0.052 + tRand() * 0.018;
    const rad = isCanine ? 0.016 : 0.0082 + tRand() * 0.0024;
    const tx = f * 0.102;
    const tz = 0.178 - f * f * 0.102;
    const ty = -0.098 + f * f * 0.018;
    const lFang = makeCurvedTooth(
      rad,
      len,
      1,
      isCanine ? 0.024 : 0.01,
      teethMat,
    );
    lFang.rotation.z = f * 0.14 + (tRand() - 0.5) * 0.1;
    lFang.rotation.x = isCanine ? -0.12 : -0.06;
    lFang.position.set(tx, ty, tz);
    jawPivot.add(lFang);
  }

  // INNER SECONDARY LOWER ROW: 9 irregular dagger teeth behind the main lower row
  for (let i = -4; i <= 4; i++) {
    const f = i / 4;
    const len = 0.04 + tRand() * 0.022;
    const lInner = makeCurvedTooth(0.0068 + tRand() * 0.002, len, 1, 0.014, teethMat);
    lInner.position.set(f * 0.074, -0.098, 0.14 - f * f * 0.07);
    lInner.rotation.x = -0.24;
    lInner.rotation.z = f * 0.12 + (tRand() - 0.5) * 0.14;
    jawPivot.add(lInner);
  }

  const smileL = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), skinMat);
  smileL.visible = false;
  const smileR = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), skinMat);
  smileR.visible = false;
  jawPivot.add(smileL, smileR);

  // Reference cheek/jaw outer & inner webs for dynamic stretch inside updateCharacterAnimation
  const jawWebL = headPivot.getObjectByName('jaw_web_L') as THREE.Object3D | undefined;
  const jawWebR = headPivot.getObjectByName('jaw_web_R') as THREE.Object3D | undefined;
  const innerWebL = headPivot.getObjectByName('inner_web_L') as THREE.Object3D | undefined;
  const innerWebR = headPivot.getObjectByName('inner_web_R') as THREE.Object3D | undefined;

  jawPivot.rotation.x = 0.08;
  headPivot.add(jawPivot);
  spine.add(headPivot);

  const heart = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), skinMat);
  heart.visible = false;
  spine.add(heart);
  const chestGlow = new THREE.PointLight(0x000000, 0, 1, 2);
  spine.add(chestGlow);

  // Neutral-white dim face light nudged slightly forward to match head position
  const faceGlow = new THREE.PointLight(0xf2ecea, 0.72, 4.4, 1.5);
  faceGlow.position.set(0.16, 1.28, 1.02);
  spine.add(faceGlow);

  const severedHead = createSeveredHeadProp();
  severedHead.rotation.set(0.24, -0.18, 0.12);

  // -------------------------------------------------------------------------
  // 4. TERRIFYING SCULPTED NON-CYLINDRICAL ARMS, VEINS, GORE & CLAWED HANDS
  // Multi-tone PBR: necrotic black, bright arterial red, dark burgundy, bruised purple & bone
  // -------------------------------------------------------------------------
  const armPBR = buildDemonArmPBR(maxAnisotropy);
  const clawBloodTex = buildClawBloodTex(maxAnisotropy);

  const armSculptMat = new THREE.MeshPhysicalMaterial({
    name: 'demon_arm_sculpt_pbr',
    map: armPBR.colorMap,
    normalMap: armPBR.normalMap,
    normalScale: new THREE.Vector2(2.35, 2.35),
    roughnessMap: armPBR.roughnessMap,
    roughness: 0.92,
    metalness: 0.08,
    clearcoat: 0.42,
    clearcoatRoughnessMap: armPBR.roughnessMap,
    clearcoatRoughness: 0.55,
    vertexColors: true,
  });

  const armSurfaceMat = new THREE.MeshPhysicalMaterial({
    name: 'demon_arm_surface_pbr',
    map: armPBR.colorMap,
    normalMap: armPBR.normalMap,
    normalScale: new THREE.Vector2(2.2, 2.2),
    roughnessMap: armPBR.roughnessMap,
    roughness: 0.88,
    metalness: 0.08,
    clearcoat: 0.45,
    clearcoatRoughnessMap: armPBR.roughnessMap,
    clearcoatRoughness: 0.5,
  });

  const armVeinBlackMat = new THREE.MeshPhysicalMaterial({
    name: 'demon_arm_vein_black',
    color: 0x120807,
    normalMap: armPBR.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.18,
    metalness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
  });

  const armVeinRedMat = new THREE.MeshPhysicalMaterial({
    name: 'demon_arm_vein_crimson',
    color: 0xb80814,
    normalMap: armPBR.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.14,
    metalness: 0.06,
    clearcoat: 0.95,
    clearcoatRoughness: 0.14,
  });

  const armNecroPlateMat = new THREE.MeshStandardMaterial({
    name: 'demon_arm_necro_plate',
    color: 0x0d0a08,
    normalMap: armPBR.normalMap,
    normalScale: new THREE.Vector2(1.9, 1.9),
    roughness: 0.78,
    metalness: 0.16,
  });

  const armBloodyClawMat = new THREE.MeshPhysicalMaterial({
    name: 'demon_arm_bloody_claw',
    map: clawBloodTex,
    roughness: 0.16,
    metalness: 0.28,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
  });

  const buildArm = (side: -1 | 1) => {
    const sh = new THREE.Group();
    sh.name = side < 0 ? 'upper_arm_L' : 'upper_arm_R';
    sh.position.set(side * 0.54, 0.72 + (side > 0 ? 0.036 : 0), -0.02);
    sh.rotation.z = side * 0.3;
    sh.rotation.x = -0.26;

    // ZERO CYLINDER upper arm: deeply twisted asymmetric deltoid-to-bicep-to-elbow anatomy
    const upper = createDenseSculptLoft(
      [
        {
          y: 0.065,
          rx: 0.172,
          rz: 0.176,
          shape: (th) => 1 + Math.cos(th * 3 + side * 0.6) * 0.14 + (Math.sin(th) < -0.2 ? 0.1 : -0.06),
        },
        {
          y: -0.13,
          cx: side * 0.012,
          cz: 0.014,
          rx: 0.164,
          rz: 0.178,
          shape: (th) =>
            1 +
            (Math.sin(th) > 0.1 ? 0.16 : 0.1) * Math.abs(Math.sin(th)) +
            Math.cos(th * 5 - side * 0.8) * 0.1,
        },
        {
          y: -0.32,
          cx: -side * 0.008,
          cz: -0.006,
          rx: 0.128,
          rz: 0.152,
          shape: (th) => 1 + Math.cos(th * 2) * -0.12 + Math.sin(th * 5 + side) * 0.09,
        },
        {
          y: -0.47,
          cz: -0.01,
          rx: 0.108,
          rz: 0.118,
          shape: (th) => 1 + Math.cos(th * 4) * 0.12,
        },
        {
          y: -0.57,
          rx: 0.118,
          rz: 0.114,
          shape: (th) => 1 + Math.cos(th * 3 + 0.5) * 0.16,
        },
      ],
      36,
      7,
      armSculptMat,
      2.2,
      { amp: 0.032, freq: 10.8, seed: side * 14.2, lobeCount: 6, lobeAmp: 0.018, spiralTwist: 8.5, pinchY: 1, colorize: true },
    );
    sh.add(upper);

    // Jagged charred-black shoulder-to-arm seam carapace collar fusing limb seamlessly into deltoid
    const seamCollarGeo = new THREE.TorusGeometry(0.152, 0.038, 10, 22);
    seamCollarGeo.scale(1.06, 0.84, 1.12);
    displaceSoftOrganic(seamCollarGeo, 0.022, 16, side * 11.1);
    const seamCollar = new THREE.Mesh(seamCollarGeo, armNecroPlateMat);
    seamCollar.position.set(side * 0.01, 0.02, -0.005);
    seamCollar.rotation.set(Math.PI * 0.48, side * 0.22, 0);
    seamCollar.castShadow = true;
    sh.add(seamCollar);

    // 4 thick flayed muscle bellies & torn fascia cords spiraling down upper arm (replaces single flat brown strip!)
    const upperBundles: Array<{ pts: [number, number, number][]; r0: number; r1: number; mat: THREE.Material; sx?: number; sy?: number }> = [
      // Bulging outer arterial bicep belly
      { pts: [[side * 0.038, 0.02, 0.115], [side * 0.072, -0.18, 0.152], [side * 0.044, -0.37, 0.125], [side * 0.018, -0.52, 0.088]], r0: 0.048, r1: 0.022, mat: armSurfaceMat, sx: 1.15, sy: 0.9 },
      // Torn inner bright crimson bicep tendon cord
      { pts: [[-side * 0.045, 0.0, 0.095], [-side * 0.012, -0.22, 0.132], [side * 0.015, -0.42, 0.105], [0, -0.55, 0.075]], r0: 0.024, r1: 0.012, mat: armVeinRedMat },
      // Charred-black posterior tricep horseshoe ridge
      { pts: [[side * 0.05, 0.01, -0.125], [side * 0.082, -0.2, -0.156], [side * 0.034, -0.4, -0.126], [side * 0.01, -0.55, -0.098]], r0: 0.054, r1: 0.024, mat: armNecroPlateMat, sx: 1.2, sy: 0.85 },
      // Flayed lateral brachialis strap biting tightly toward elbow
      { pts: [[side * 0.12, -0.04, 0.025], [side * 0.148, -0.24, -0.028], [side * 0.108, -0.44, -0.035], [side * 0.095, -0.55, 0.005]], r0: 0.036, r1: 0.018, mat: wetGoreMat },
    ];
    for (const b of upperBundles) {
      sh.add(makeSmoothTube(b.pts, b.r0, b.r1, b.mat, 14, 9, 0.09, 10, 1.0, b.sx ?? 1.0, b.sy ?? 1.0));
    }

    // 7 bulging branching 3D veins crawling off the upper arm (black-purple + bright crimson!)
    const upperVeins: Array<{ pts: [number, number, number][]; r0: number; r1: number; mat: THREE.Material }> = [
      { pts: [[side * 0.08, 0.02, 0.12], [side * 0.135, -0.14, 0.105], [side * 0.095, -0.32, 0.138], [side * 0.055, -0.52, 0.102]], r0: 0.018, r1: 0.01, mat: armVeinBlackMat },
      { pts: [[side * 0.11, -0.16, 0.11], [side * 0.165, -0.29, 0.055], [side * 0.128, -0.46, 0.042]], r0: 0.013, r1: 0.007, mat: armVeinRedMat },
      { pts: [[0, -0.04, 0.168], [-side * 0.048, -0.2, 0.172], [-side * 0.015, -0.38, 0.142], [side * 0.025, -0.53, 0.1]], r0: 0.015, r1: 0.0085, mat: armVeinRedMat },
      { pts: [[side * 0.14, -0.06, -0.06], [side * 0.175, -0.24, -0.085], [side * 0.12, -0.43, -0.08], [side * 0.085, -0.55, -0.06]], r0: 0.017, r1: 0.009, mat: armVeinBlackMat },
      { pts: [[-side * 0.09, -0.12, -0.11], [-side * 0.06, -0.29, -0.145], [0, -0.46, -0.12], [side * 0.03, -0.54, -0.09]], r0: 0.014, r1: 0.008, mat: armVeinRedMat },
      { pts: [[side * 0.09, -0.24, 0.135], [side * 0.04, -0.35, 0.148], [-side * 0.03, -0.48, 0.11]], r0: 0.011, r1: 0.006, mat: armVeinBlackMat },
      { pts: [[-side * 0.11, -0.06, 0.075], [-side * 0.135, -0.25, 0.03], [-side * 0.105, -0.44, -0.015]], r0: 0.013, r1: 0.007, mat: armVeinBlackMat },
    ];
    for (const v of upperVeins) {
      sh.add(makeSmoothTube(v.pts, v.r0, v.r1, v.mat, 14, 7, 0.16, 12));
    }

    // Jagged cracked bloody bone shards / osteoderm spikes erupting out of outer upper arm
    const bicepBone1 = makeBoneCrest(0.145, 0.125, 0.028, -0.03, boneMat);
    bicepBone1.position.set(side * 0.138, -0.17, -0.04);
    bicepBone1.rotation.set(-0.35, side * 0.35, side * -0.92);
    sh.add(bicepBone1);

    const bicepBone2 = makeBoneCrest(0.105, 0.088, 0.022, -0.025, armNecroPlateMat);
    bicepBone2.position.set(side * 0.128, -0.33, -0.068);
    bicepBone2.rotation.set(-0.48, side * 0.25, side * -1.12);
    sh.add(bicepBone2);

    // Torn hanging wet blood/gore ribbon off outer bicep
    sh.add(
      makeSmoothTube(
        [[side * 0.145, -0.26, -0.02], [side * 0.155, -0.38, -0.01], [side * 0.142, -0.48, 0.01]],
        0.01,
        0.0025,
        armVeinRedMat,
        8,
        5,
      ),
    );

    const el = new THREE.Group();
    el.name = side < 0 ? 'elbow_L' : 'elbow_R';
    el.position.y = -0.55;
    el.rotation.x = -0.44;

    // GNARLED SCULPTED ELBOW JOINT & CONDYLE KNOBS (completely hides any arm-to-forearm seam!)
    const elbowCoreGeo = new THREE.SphereGeometry(0.124, 20, 14);
    elbowCoreGeo.scale(1.16, 0.96, 1.12);
    displaceSoftOrganic(elbowCoreGeo, 0.024, 15, side * 18.7);
    const elbowCore = new THREE.Mesh(elbowCoreGeo, armNecroPlateMat);
    elbowCore.position.set(0, 0.0, -0.018);
    elbowCore.castShadow = true;
    el.add(elbowCore);

    // Exposed bloody elbow condyles sticking out left & right
    for (const cs of [-1, 1]) {
      const condyleGeo = new THREE.SphereGeometry(0.052, 12, 10);
      condyleGeo.scale(1.22, 0.94, 1.0);
      displaceSoftOrganic(condyleGeo, 0.014, 20, side * 9 + cs * 14);
      const condyle = new THREE.Mesh(condyleGeo, cs * side > 0 ? boneMat : armVeinBlackMat);
      condyle.position.set(cs * 0.112, 0.0, -0.012);
      condyle.castShadow = true;
      el.add(condyle);
    }

    // Raw glistening ruptured flesh fold tucked inside inner elbow crease
    el.add(
      makeSmoothTube(
        [[-side * 0.08, 0.02, 0.08], [0, -0.02, 0.105], [side * 0.08, 0.02, 0.08]],
        0.026,
        0.022,
        armVeinRedMat,
        10,
        7,
        0.14,
        8,
      ),
    );

    // 3 staggered jagged bloody bone spikes erupting from elbow
    const elbowSpike = makeBoneCrest(0.195, 0.215, 0.036, -0.052, boneMat);
    elbowSpike.position.set(side * 0.038, 0.035, -0.088);
    elbowSpike.rotation.x = -0.44;
    elbowSpike.rotation.z = side * -0.26;
    el.add(elbowSpike);

    const elbowSpur2 = makeBoneCrest(0.132, 0.142, 0.028, -0.038, armNecroPlateMat);
    elbowSpur2.position.set(side * 0.068, -0.078, -0.095);
    elbowSpur2.rotation.x = -0.62;
    elbowSpur2.rotation.z = side * -0.36;
    el.add(elbowSpur2);

    const elbowSpur3 = makeBoneCrest(0.095, 0.095, 0.02, -0.025, boneMat);
    elbowSpur3.position.set(-side * 0.035, -0.01, -0.105);
    elbowSpur3.rotation.x = -0.58;
    elbowSpur3.rotation.z = side * 0.42;
    el.add(elbowSpur3);

    // ZERO-CYLINDER ELONGATED FOREARM: flared twisted muscle ridge -> flat bony ulna/radius blade -> starved wrist
    const forearm = createDenseSculptLoft(
      [
        {
          y: 0.03,
          rx: 0.118,
          rz: 0.116,
          shape: (th) => 1 + Math.cos(th * 3) * 0.16,
        },
        {
          y: -0.17,
          cx: side * 0.018,
          cz: 0.012,
          rx: 0.148,
          rz: 0.142,
          shape: (th) => 1 + Math.cos(th * 4 + side * 0.9) * 0.14 + (Math.cos(th) * side > 0 ? 0.14 : -0.05),
        },
        {
          y: -0.36,
          cx: side * 0.01,
          cz: -0.008,
          rx: 0.128,
          rz: 0.118,
          shape: (th) => 1 + Math.cos(th * 2 + 0.3) * 0.16 - (Math.abs(Math.sin(th)) > 0.72 ? 0.14 : 0),
        },
        {
          y: -0.56,
          cx: -side * 0.006,
          rx: 0.104,
          rz: 0.088,
          shape: (th) => 1 + Math.cos(th * 2) * 0.22 + Math.sin(th * 5 - side) * 0.1,
        },
        {
          y: -0.71,
          rx: 0.092,
          rz: 0.074,
          shape: (th) => 1 + Math.cos(th * 2) * 0.24,
        },
        {
          y: -0.78,
          rx: 0.088,
          rz: 0.068,
          shape: (th) => 1 + Math.cos(th * 3) * 0.16,
        },
      ],
      36,
      7,
      armSculptMat,
      2.6,
      { amp: 0.032, freq: 11.4, seed: side * 23.9, lobeCount: 6, lobeAmp: 0.019, spiralTwist: 10.5, pinchY: 1, colorize: true },
    );
    el.add(forearm);

    // 4 serrated charred-black osteoderm bark fins erupting down sharp outer ulna crest + raw bloody bases
    for (let i = 0; i < 4; i++) {
      const fy = -0.15 - i * 0.155;
      const fx = side * (0.128 - i * 0.012);
      const blade = makeBoneCrest(0.115 - i * 0.012, 0.095 - i * 0.01, 0.024, -0.04, i % 2 === 0 ? armNecroPlateMat : boneMat);
      blade.position.set(fx, fy, -0.048);
      blade.rotation.set(-0.34, side * 0.25, side * -1.06);
      el.add(blade);

      // Raw glistening blood rim clinging underneath each ulna fin
      el.add(
        makeSmoothTube(
          [[fx * 0.85, fy + 0.03, -0.045], [fx * 0.98, fy - 0.015, -0.052], [fx * 0.82, fy - 0.06, -0.04]],
          0.016,
          0.01,
          armVeinRedMat,
          7,
          6,
        ),
      );
    }

    // Exposed cracked bloody ulna & radius bone ribs protruding through split lower forearm flesh
    el.add(
      makeSmoothTube(
        [[side * 0.078, -0.24, -0.072], [side * 0.092, -0.46, -0.078], [side * 0.074, -0.7, -0.052]],
        0.02,
        0.014,
        boneMat,
        12,
        7,
        0.1,
        10,
        1.0,
        0.78,
        1.3,
      ),
    );
    el.add(
      makeSmoothTube(
        [[-side * 0.065, -0.32, 0.052], [-side * 0.078, -0.52, 0.054], [-side * 0.062, -0.72, 0.042]],
        0.016,
        0.012,
        boneMat,
        10,
        7,
        0.08,
        9,
      ),
    );

    // 5 heavy taut flexor & extensor muscle/tendon ropes spiraling down forearm directly into the wrist/hand!
    const forearmTendons: Array<{ pts: [number, number, number][]; r0: number; r1: number; mat: THREE.Material }> = [
      { pts: [[side * 0.088, -0.04, 0.04], [side * 0.128, -0.26, 0.06], [side * 0.095, -0.52, 0.04], [side * 0.068, -0.76, 0.015]], r0: 0.028, r1: 0.014, mat: armNecroPlateMat },
      { pts: [[side * 0.01, -0.02, 0.105], [side * 0.032, -0.26, 0.128], [side * 0.012, -0.54, 0.092], [0, -0.76, 0.058]], r0: 0.024, r1: 0.012, mat: armVeinRedMat },
      { pts: [[-side * 0.065, -0.05, 0.07], [-side * 0.098, -0.3, 0.082], [-side * 0.072, -0.56, 0.058], [-side * 0.052, -0.76, 0.036]], r0: 0.022, r1: 0.011, mat: wetGoreMat },
      { pts: [[side * 0.045, -0.04, -0.095], [side * 0.075, -0.3, -0.108], [side * 0.042, -0.56, -0.084], [side * 0.025, -0.76, -0.056]], r0: 0.026, r1: 0.012, mat: armSurfaceMat },
      { pts: [[-side * 0.058, -0.06, -0.075], [-side * 0.088, -0.32, -0.088], [-side * 0.058, -0.58, -0.07], [-side * 0.042, -0.76, -0.052]], r0: 0.02, r1: 0.01, mat: armNecroPlateMat },
    ];
    for (const td of forearmTendons) {
      el.add(makeSmoothTube(td.pts, td.r0, td.r1, td.mat, 14, 7, 0.12, 10));
    }

    // 10 thick, sinuous, branching 3D veins exploding across front, sides & back of forearm!
    const forearmVeins: Array<{ pts: [number, number, number][]; r0: number; r1: number; mat: THREE.Material }> = [
      { pts: [[side * 0.05, 0.0, 0.11], [side * 0.1, -0.18, 0.13], [side * 0.04, -0.4, 0.125], [side * 0.06, -0.62, 0.082], [side * 0.03, -0.76, 0.056]], r0: 0.018, r1: 0.0085, mat: armVeinBlackMat },
      { pts: [[side * 0.09, -0.22, 0.125], [side * 0.142, -0.36, 0.082], [side * 0.115, -0.54, 0.062]], r0: 0.012, r1: 0.006, mat: armVeinRedMat },
      { pts: [[-side * 0.03, -0.04, 0.112], [-side * 0.068, -0.24, 0.132], [-side * 0.022, -0.45, 0.11], [-side * 0.05, -0.68, 0.068]], r0: 0.016, r1: 0.008, mat: armVeinRedMat },
      { pts: [[-side * 0.065, -0.26, 0.125], [-side * 0.112, -0.4, 0.072], [-side * 0.092, -0.58, 0.045]], r0: 0.011, r1: 0.005, mat: armVeinBlackMat },
      { pts: [[side * 0.11, -0.1, -0.02], [side * 0.155, -0.28, -0.042], [side * 0.118, -0.5, -0.055], [side * 0.088, -0.72, -0.04]], r0: 0.017, r1: 0.008, mat: armVeinBlackMat },
      { pts: [[-side * 0.02, -0.06, -0.11], [side * 0.048, -0.26, -0.128], [-side * 0.018, -0.48, -0.105], [side * 0.015, -0.72, -0.066]], r0: 0.016, r1: 0.0085, mat: armVeinRedMat },
      { pts: [[side * 0.04, -0.28, -0.122], [-side * 0.068, -0.42, -0.105], [-side * 0.05, -0.62, -0.078]], r0: 0.012, r1: 0.006, mat: armVeinBlackMat },
      { pts: [[-side * 0.09, -0.14, 0.01], [-side * 0.132, -0.32, -0.02], [-side * 0.1, -0.54, -0.015], [-side * 0.082, -0.72, 0.008]], r0: 0.015, r1: 0.0075, mat: armVeinBlackMat },
      { pts: [[side * 0.02, -0.38, 0.112], [-side * 0.032, -0.52, 0.096], [side * 0.018, -0.68, 0.07]], r0: 0.011, r1: 0.0055, mat: armVeinRedMat },
      { pts: [[-side * 0.05, -0.46, -0.092], [side * 0.028, -0.58, -0.084], [-side * 0.024, -0.73, -0.058]], r0: 0.01, r1: 0.005, mat: armVeinRedMat },
    ];
    for (const v of forearmVeins) {
      el.add(makeSmoothTube(v.pts, v.r0, v.r1, v.mat, 14, 7, 0.18, 13));
    }

    // Dripping clotted wet blood tendrils hanging off the jagged ulna fins
    for (const [dx, dy, dz, len] of [
      [side * 0.138, -0.22, -0.05, 0.16],
      [side * 0.112, -0.42, -0.052, 0.19],
      [-side * 0.082, -0.56, 0.045, 0.14],
    ]) {
      el.add(
        makeSmoothTube(
          [[dx, dy, dz], [dx * 0.98, dy - len * 0.55, dz + 0.008], [dx * 0.95, dy - len, dz - 0.006]],
          0.0085,
          0.002,
          armVeinRedMat,
          8,
          5,
        ),
      );
    }

    const hand = buildDemonHand(
      armSculptMat,
      armSurfaceMat,
      armVeinBlackMat,
      armVeinRedMat,
      armNecroPlateMat,
      boneMat,
      armBloodyClawMat,
      side,
    );
    hand.position.y = -0.76;
    el.add(hand);

    if (side < 0) {
      severedHead.position.set(0.02, -0.98, 0.16);
      el.add(severedHead);
    }

    sh.add(el);
    spine.add(sh);
    return { sh, el, hand };
  };

  const armL = buildArm(-1);
  const armR = buildArm(1);

  // -------------------------------------------------------------------------
  // 5. POWERFUL DISTORTED PREDATORY LEGS, BONY KNEES & CLAWED FEET (Flush y = 0!)
  // -------------------------------------------------------------------------
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'hip_L' : 'hip_R';
    hip.position.set(side * 0.185, -0.02, -0.01);
    hip.rotation.x = -0.3;

    const thigh = createSmoothLoft(
      [
        { y: 0.08, rx: 0.175, rz: 0.172 },
        {
          y: -0.14,
          rx: 0.186,
          rz: 0.19,
          shape: (th) => 1 + (Math.cos(th) * side > 0 ? 0.1 : -0.04),
        },
        { y: -0.34, rx: 0.156, rz: 0.162 },
        { y: -0.5, rx: 0.114, rz: 0.116 },
        { y: -0.58, rx: 0.104, rz: 0.106 },
      ],
      24,
      skinMat,
      1.75,
    );
    displaceSoftOrganic(thigh.geometry, 0.022, 8.2, side * 9.3);
    hip.add(thigh);

    // Outer thigh hardened organic plate & taut quad tendon cord
    const tPlate = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), plateMat);
    tPlate.scale.set(0.62, 1.85, 0.92);
    tPlate.position.set(side * 0.138, -0.22, 0.025);
    tPlate.rotation.z = side * 0.16;
    hip.add(tPlate);

    hip.add(
      makeSmoothTube(
        [
          [side * 0.042, -0.02, 0.125],
          [side * 0.056, -0.26, 0.148],
          [0, -0.52, 0.104],
        ],
        0.04,
        0.022,
        darkMuscleMat,
        10,
        7,
      ),
    );

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'knee_L' : 'knee_R';
    knee.position.y = -0.56;
    knee.rotation.x = 0.52;

    // Jagged bony knee armor spur (replaces smooth round patella!)
    const patellaGeo = new THREE.SphereGeometry(0.114, 18, 14);
    patellaGeo.scale(1.06, 1.24, 0.92);
    displaceSoftOrganic(patellaGeo, 0.018, 13, side * 11.4);
    const patella = new THREE.Mesh(patellaGeo, boneMat);
    patella.position.set(0, 0.018, 0.078);
    patella.castShadow = true;
    knee.add(patella);

    const kneeSpur = makeBoneCrest(0.12, 0.095, 0.028, 0.025, boneMat);
    kneeSpur.position.set(0, 0.06, 0.108);
    kneeSpur.rotation.x = 0.52;
    kneeSpur.rotation.y = Math.PI;
    knee.add(kneeSpur);

    // Thick distorted lower legs with bulging high asymmetric calf
    const shin = createSmoothLoft(
      [
        { y: 0.02, rx: 0.114, rz: 0.122 },
        { y: -0.15, cz: -0.022, rx: 0.132, rz: 0.142 },
        { y: -0.36, cz: -0.012, rx: 0.106, rz: 0.112 },
        { y: -0.56, rx: 0.078, rz: 0.082 },
      ],
      22,
      skinMat,
      1.75,
    );
    displaceSoftOrganic(shin.geometry, 0.02, 8.8, side * 31.8);
    knee.add(shin);

    knee.add(
      makeSmoothTube(
        [
          [0, -0.12, -0.112],
          [0, -0.34, -0.098],
          [0, -0.54, -0.072],
        ],
        0.042,
        0.024,
        darkMuscleMat,
        9,
        7,
      ),
    );

    const foot = buildDemonFoot(skinMat, clawMat, side);
    foot.position.set(0, -0.568, 0.02);
    foot.rotation.x = -0.22;
    knee.add(foot);

    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  };

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  const vfx = createDemonVfx({
    root,
    spine,
    headPivot,
    eyeLSocket: eyeL.socket,
    eyeRSocket: eyeR.socket,
    eyeLMat: eyeL.mat,
    eyeRMat: eyeR.mat,
    handL: armL.hand,
    handR: armR.hand,
  });

  const baseDispose = createDisposer(root, [
    skinPBR.colorMap,
    skinPBR.normalMap,
    skinPBR.roughnessMap,
    facePBR.colorMap,
    facePBR.normalMap,
    facePBR.roughnessMap,
    armPBR.colorMap,
    armPBR.normalMap,
    armPBR.roughnessMap,
    clawBloodTex,
    hornPBR.map,
    hornPBR.normalMap,
    bloodyBoneTex,
    toothTex,
    eyeL.tex,
    eyeR.tex,
  ]);

  return {
    type: 'redface',
    root,
    hips,
    spine,
    head: headPivot,
    torso: torsoMesh,
    jaw: jawPivot,
    mouthCav,
    smileL,
    smileR,
    upperLipGrp,
    tongueGrp,
    mouthStrands,
    jawWebL,
    jawWebR,
    innerWebL,
    innerWebR,
    mouthMode: 'closed',
    eyeL: eyeL.eyeball,
    eyeR: eyeR.eyeball,
    armL,
    armR,
    legL,
    legR,
    faceGlow,
    chestGlow,
    heart,
    coatTails: [],
    severedHead,
    vfx,
    state: 'idle',
    phase: 0,
    talkTimer: 0,
    blinkTimer: 0,
    spasmTimer: 4.8,
    dispose: () => {
      vfx.dispose();
      baseDispose();
    },
  };
}

export async function exportVillainGLB(
  rig: RedFaceRig,
  apose: boolean,
): Promise<void> {
  const prevSeveredVis = rig.severedHead.visible;
  const prevFaceGlowVis = rig.faceGlow.visible;
  const prevChestGlowVis = rig.chestGlow.visible;
  const savedRot = {
    spineX: rig.spine.rotation.x,
    spineZ: rig.spine.rotation.z,
    headX: rig.head.rotation.x,
    headY: rig.head.rotation.y,
    headZ: rig.head.rotation.z,
    jawX: rig.jaw.rotation.x,
    jawY: rig.jaw.position.y,
    jawZ: rig.jaw.position.z,
    armLX: rig.armL.sh.rotation.x,
    armLZ: rig.armL.sh.rotation.z,
    elLX: rig.armL.el.rotation.x,
    armRX: rig.armR.sh.rotation.x,
    armRZ: rig.armR.sh.rotation.z,
    elRX: rig.armR.el.rotation.x,
    hipLX: rig.legL.hip.rotation.x,
    kneeLX: rig.legL.knee.rotation.x,
    hipRX: rig.legR.hip.rotation.x,
    kneeRX: rig.legR.knee.rotation.x,
    hipsY: rig.hips.position.y,
  };

  rig.severedHead.visible = false;
  rig.faceGlow.visible = false;
  rig.chestGlow.visible = false;
  rig.vfx?.setVisible(false);

  if (apose) {
    rig.hips.position.y = 1.148;
    rig.spine.rotation.set(0, 0, 0);
    rig.head.rotation.set(0, 0, 0);
    rig.jaw.rotation.x = 0.08;
    rig.jaw.position.y = -0.068;
    rig.jaw.position.z = 0.025;
    rig.armL.sh.rotation.set(0, 0, -0.68);
    rig.armL.el.rotation.set(0, 0, 0);
    rig.armR.sh.rotation.set(0, 0, 0.68);
    rig.armR.el.rotation.set(0, 0, 0);
    rig.legL.hip.rotation.x = 0;
    rig.legL.knee.rotation.x = 0;
    rig.legR.hip.rotation.x = 0;
    rig.legR.knee.rotation.x = 0;
    rig.root.updateMatrixWorld(true);
  }

  const exporter = new GLTFExporter();
  try {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        rig.root,
        (result) => {
          if (result instanceof ArrayBuffer) resolve(result);
          else reject(new Error('Expected binary GLB output'));
        },
        (err) => reject(err),
        { binary: true },
      );
    });
    const blob = new Blob([buffer], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = apose ? 'demon_360_apose_rigged.glb' : 'demon_360_posed_rigged.glb';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } finally {
    rig.severedHead.visible = prevSeveredVis;
    rig.faceGlow.visible = prevFaceGlowVis;
    rig.chestGlow.visible = prevChestGlowVis;
    rig.vfx?.setVisible(true);
    if (apose) {
      rig.hips.position.y = savedRot.hipsY;
      rig.spine.rotation.x = savedRot.spineX;
      rig.spine.rotation.z = savedRot.spineZ;
      rig.head.rotation.set(savedRot.headX, savedRot.headY, savedRot.headZ);
      rig.jaw.rotation.x = savedRot.jawX;
      rig.jaw.position.y = savedRot.jawY;
      rig.jaw.position.z = savedRot.jawZ;
      rig.armL.sh.rotation.set(savedRot.armLX, 0, savedRot.armLZ);
      rig.armL.el.rotation.x = savedRot.elLX;
      rig.armR.sh.rotation.set(savedRot.armRX, 0, savedRot.armRZ);
      rig.armR.el.rotation.x = savedRot.elRX;
      rig.legL.hip.rotation.x = savedRot.hipLX;
      rig.legL.knee.rotation.x = savedRot.kneeLX;
      rig.legR.hip.rotation.x = savedRot.hipRX;
      rig.legR.knee.rotation.x = savedRot.kneeRX;
      rig.root.updateMatrixWorld(true);
    }
  }
}
