import * as THREE from 'three';
import { createPaleMother, type MotherRig } from './characters';

export interface SlicedMotherCorpseAssembly {
  corpseGroup: THREE.Group;
  bloodGroup: THREE.Group;
  doorBloodL: THREE.Group;
  doorBloodR: THREE.Group;
  spillOutGroup: THREE.Group;
  updateClippingPlanes: () => void;
  dispose: () => void;
}

interface SliceEntry {
  rig: MotherRig;
  minY?: number;
  maxY?: number;
  minPlane?: THREE.Plane;
  maxPlane?: THREE.Plane;
  mats: THREE.Material[];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates high-resolution organic alpha-blended blood splatter / drip CanvasTextures
 * (ZERO plain circles — irregular harmonic-noise lobes, branching fluid arms, fine spray & clotted dark core).
 */
export function makeOrganicBloodTexture(
  seed: number,
  size: number,
  mode: 'pool' | 'wall' | 'door' | 'seep',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(seed);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = mode === 'wall' || mode === 'door' ? size * 0.34 : size * 0.5;

  const drawOrganicBlob = (
    ox: number,
    oy: number,
    rx: number,
    ry: number,
    pts: number,
    jagged: number,
    fillStyle: string | CanvasGradient,
  ) => {
    ctx.beginPath();
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    const p3 = rand() * Math.PI * 2;
    const verts: Array<[number, number]> = [];
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const n =
        1 +
        Math.sin(a * 3 + p1) * jagged * 0.55 +
        Math.sin(a * 7 + p2) * jagged * 0.3 +
        Math.cos(a * 11 + p3) * jagged * 0.22 +
        (rand() - 0.5) * jagged * 0.38;
      verts.push([ox + Math.cos(a) * rx * n, oy + Math.sin(a) * ry * n]);
    }
    ctx.moveTo(
      (verts[verts.length - 1][0] + verts[0][0]) * 0.5,
      (verts[verts.length - 1][1] + verts[0][1]) * 0.5,
    );
    for (let i = 0; i < verts.length; i++) {
      const next = verts[(i + 1) % verts.length];
      ctx.quadraticCurveTo(
        verts[i][0],
        verts[i][1],
        (verts[i][0] + next[0]) * 0.5,
        (verts[i][1] + next[1]) * 0.5,
      );
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  };

  if (mode === 'pool' || mode === 'seep') {
    const scale = mode === 'seep' ? 0.58 : 0.85;
    // Outer translucent dried crimson bleed halo
    for (let i = 0; i < 6; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = rand() * size * 0.14 * scale;
      const ox = cx + Math.cos(ang) * dist;
      const oy = cy + Math.sin(ang) * dist;
      const r = size * (0.2 + rand() * 0.16) * scale;
      const grad = ctx.createRadialGradient(ox, oy, r * 0.15, ox, oy, r);
      grad.addColorStop(0, 'rgba(92, 4, 5, 0.92)');
      grad.addColorStop(0.68, 'rgba(116, 8, 9, 0.78)');
      grad.addColorStop(1, 'rgba(72, 3, 4, 0)');
      drawOrganicBlob(ox, oy, r, r * (0.65 + rand() * 0.45), 24, 0.34, grad);
    }

    // Thick clotted dark arterial core
    for (let i = 0; i < 4; i++) {
      const ox = cx + (rand() - 0.5) * size * 0.14 * scale;
      const oy = cy + (rand() - 0.5) * size * 0.12 * scale;
      drawOrganicBlob(
        ox,
        oy,
        size * (0.14 + rand() * 0.08) * scale,
        size * (0.1 + rand() * 0.07) * scale,
        22,
        0.38,
        i % 2 === 0 ? 'rgba(42, 2, 3, 0.96)' : 'rgba(66, 3, 4, 0.94)',
      );
    }

    // Irregular branching arterial runners creeping outward across tiles
    const arms = mode === 'seep' ? 8 : 18;
    for (let i = 0; i < arms; i++) {
      const ang = rand() * Math.PI * 2;
      const len = size * (0.22 + rand() * 0.25) * scale;
      let px = cx + Math.cos(ang) * size * 0.08 * scale;
      let py = cy + Math.sin(ang) * size * 0.08 * scale;
      const segs = 5 + Math.floor(rand() * 5);
      for (let s = 0; s < segs; s++) {
        const w = (1 - s / segs) * size * (0.036 + rand() * 0.025) * scale + 2;
        const step = len / segs;
        const a2 = ang + (rand() - 0.5) * 0.6;
        const nx = px + Math.cos(a2) * step;
        const ny = py + Math.sin(a2) * step;
        ctx.strokeStyle =
          s < segs * 0.5 ? 'rgba(62, 2, 3, 0.92)' : 'rgba(104, 6, 7, 0.8)';
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        px = nx;
        py = ny;
      }
      drawOrganicBlob(px, py, 5 + rand() * 8, 5 + rand() * 8, 12, 0.3, 'rgba(84, 4, 5, 0.86)');
    }

    // Fine scattered velocity spray droplets around the perimeter
    const droplets = mode === 'seep' ? 28 : 95;
    for (let i = 0; i < droplets; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = size * (0.18 + rand() * 0.3) * scale;
      const dx = cx + Math.cos(ang) * dist;
      const dy = cy + Math.sin(ang) * dist;
      const dr = 1.5 + Math.pow(rand(), 2) * (size * 0.018);
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(ang);
      ctx.fillStyle =
        rand() < 0.4 ? 'rgba(48, 2, 3, 0.92)' : 'rgba(118, 7, 8, 0.82)';
      ctx.beginPath();
      ctx.ellipse(0, 0, dr * (1.1 + rand() * 1.4), dr * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Wall & inner door vertical splatter with thick gravity drips running downward
    for (let i = 0; i < 5; i++) {
      const ox = cx + (rand() - 0.5) * size * 0.28;
      const oy = cy + (rand() - 0.5) * size * 0.22;
      const r = size * (0.1 + rand() * 0.14);
      drawOrganicBlob(
        ox,
        oy,
        r * 1.1,
        r * 0.9,
        20,
        0.44,
        i < 2 ? 'rgba(48, 2, 3, 0.94)' : 'rgba(98, 5, 6, 0.86)',
      );
    }

    // Long vertical gravity blood drips with natural teardrop tips
    const dripCount = mode === 'wall' ? 28 : 16;
    for (let i = 0; i < dripCount; i++) {
      const dx = size * (0.12 + rand() * 0.76);
      const startY = size * (0.14 + rand() * 0.34);
      const len = size * (0.18 + rand() * 0.48);
      const w = 2.5 + rand() * 9;
      const grad = ctx.createLinearGradient(dx, startY, dx, startY + len);
      grad.addColorStop(0, 'rgba(54, 2, 3, 0.94)');
      grad.addColorStop(0.7, 'rgba(104, 6, 6, 0.86)');
      grad.addColorStop(1, 'rgba(128, 10, 10, 0.76)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dx, startY);
      ctx.bezierCurveTo(
        dx + (rand() - 0.5) * 8,
        startY + len * 0.33,
        dx + (rand() - 0.5) * 8,
        startY + len * 0.66,
        dx + (rand() - 0.5) * 5,
        startY + len,
      );
      ctx.stroke();
      ctx.fillStyle = 'rgba(72, 3, 4, 0.94)';
      ctx.beginPath();
      ctx.arc(dx, startY + len + 1, w * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arterial spray flecks
    for (let i = 0; i < 65; i++) {
      const dx = size * (0.06 + rand() * 0.88);
      const dy = size * (0.06 + rand() * 0.75);
      const r = 1.5 + Math.pow(rand(), 2) * 8;
      ctx.fillStyle = rand() < 0.5 ? 'rgba(60, 2, 3, 0.9)' : 'rgba(116, 8, 9, 0.78)';
      ctx.beginPath();
      ctx.ellipse(dx, dy, r, r * (1.2 + rand() * 1.1), (rand() - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural fibrous gore cross-section disc texture for real sliced body caps */
function makeGoreCapTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(99173);
  const cx = size * 0.5;
  const cy = size * 0.5;

  const baseGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 124);
  baseGrad.addColorStop(0, '#2a0203');
  baseGrad.addColorStop(0.45, '#640506');
  baseGrad.addColorStop(0.82, '#8b241d');
  baseGrad.addColorStop(0.93, '#b58d72');
  baseGrad.addColorStop(1, '#581210');
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Fibrous muscle striations & dark veins
  for (let i = 0; i < 65; i++) {
    const a = rand() * Math.PI * 2;
    const r1 = 16 + rand() * 35;
    const r2 = r1 + 25 + rand() * 48;
    ctx.strokeStyle =
      i % 3 === 0
        ? 'rgba(138, 18, 16, 0.45)'
        : i % 3 === 1
          ? 'rgba(34, 2, 3, 0.65)'
          : 'rgba(176, 132, 110, 0.35)';
    ctx.lineWidth = 1.5 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a + 0.14) * r2, cy + Math.sin(a + 0.14) * r2);
    ctx.stroke();
  }

  // Pale bone vertebra cross-section near back edge
  ctx.fillStyle = '#d4c6ab';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 42, 18, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#400707';
  ctx.beginPath();
  ctx.arc(cx, cy - 42, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Slices the ACTUAL createPaleMother() character model cleanly with local-space WebGL clipping planes
 * so every pixel of her face, eyes, hair, pleated dress, arms, hands & shoes matches the real game model 100%!
 */
function buildClippedMotherSlice(
  maxAnisotropy: number,
  minY?: number,
  maxY?: number,
  excludeSubtrees?: (rig: MotherRig) => THREE.Object3D[],
): SliceEntry {
  const rig = createPaleMother(maxAnisotropy);
  const minPlane = minY !== undefined ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -minY) : undefined;
  const maxPlane = maxY !== undefined ? new THREE.Plane(new THREE.Vector3(0, -1, 0), maxY) : undefined;
  const activePlanes: THREE.Plane[] = [];
  if (minPlane) activePlanes.push(minPlane);
  if (maxPlane) activePlanes.push(maxPlane);

  const excluded = new Set<THREE.Object3D>();
  if (excludeSubtrees) {
    for (const root of excludeSubtrees(rig)) {
      root.traverse((o) => excluded.add(o));
    }
  }

  const mats: THREE.Material[] = [];
  const matCache = new Map<THREE.Material, THREE.Material>();

  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Disabled shadow casting & clipShadows on corpse slices to avoid expensive 6-face clipped shadow passes
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (excluded.has(mesh)) return;
    const cloneOne = (m: THREE.Material) => {
      if (matCache.has(m)) return matCache.get(m)!;
      const cloned = m.clone();
      cloned.clippingPlanes = activePlanes;
      cloned.clipShadows = false;
      // Double-sided rendering ensures clean solid thickness across cut cross-sections
      cloned.side = THREE.DoubleSide;
      matCache.set(m, cloned);
      mats.push(cloned);
      return cloned;
    };
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(cloneOne);
    } else if (mesh.material) {
      mesh.material = cloneOne(mesh.material);
    }
  });

  // Neutral dead pose on each slice before placing/rotating its rig
  rig.eyeL.lid.rotation.x = 0.28;
  rig.eyeR.lid.rotation.x = 0.28;
  rig.jaw.rotation.x = 0.18;

  return { rig, minY, maxY, minPlane, maxPlane, mats };
}

export function buildSlicedMotherCorpse(
  maxAnisotropy = 4,
): SlicedMotherCorpseAssembly {
  const corpseGroup = new THREE.Group();
  const bloodGroup = new THREE.Group();
  const spillOutGroup = new THREE.Group();
  const slices: SliceEntry[] = [];

  const poolTex = makeOrganicBloodTexture(104729, 256, 'pool');
  const innerPoolTex = makeOrganicBloodTexture(224737, 256, 'pool');
  const wallBloodTex = makeOrganicBloodTexture(350377, 256, 'wall');
  const sideBloodTex = makeOrganicBloodTexture(479909, 256, 'wall');
  const doorBloodTexL = makeOrganicBloodTexture(611953, 256, 'door');
  const doorBloodTexR = makeOrganicBloodTexture(746773, 256, 'door');
  const goreCapTex = makeGoreCapTexture();

  const poolMat = new THREE.MeshStandardMaterial({
    map: poolTex,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.07,
    metalness: 0.16,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const innerPoolMat = new THREE.MeshStandardMaterial({
    map: innerPoolTex,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.08,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const wallBloodMat = new THREE.MeshStandardMaterial({
    map: wallBloodTex,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.14,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const sideBloodMat = new THREE.MeshStandardMaterial({
    map: sideBloodTex,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.14,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const doorMatL = new THREE.MeshStandardMaterial({
    map: doorBloodTexL,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.12,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const doorMatR = new THREE.MeshStandardMaterial({
    map: doorBloodTexR,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.12,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const goreCapMat = new THREE.MeshStandardMaterial({
    map: goreCapTex,
    roughness: 0.16,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // REALISTIC ORGANIC BLOOD DECALS (ZERO plain CircleGeometry puddles!)
  // =========================================================================
  const innerFloorDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.55), innerPoolMat);
  innerFloorDecal.rotation.x = -Math.PI / 2;
  innerFloorDecal.position.set(-9.35, 0.088, 2.2);
  bloodGroup.add(innerFloorDecal);

  // Huge sprawling organic crimson pool flowing far out from the closet onto Lily's bedroom floor
  const outerFloorDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 2.35), poolMat);
  outerFloorDecal.rotation.x = -Math.PI / 2;
  outerFloorDecal.rotation.z = 0.25;
  outerFloorDecal.position.set(-8.12, 0.011, 2.2);
  bloodGroup.add(outerFloorDecal);

  // Secondary overlapping irregular puddle extending toward center of room
  const farSpillDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.45), innerPoolMat);
  farSpillDecal.rotation.x = -Math.PI / 2;
  farSpillDecal.rotation.z = -1.1;
  farSpillDecal.position.set(-7.58, 0.013, 2.08);
  bloodGroup.add(farSpillDecal);

  // Organic back-wall splatter & vertical gravity drips inside closet
  const backWallDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.95), wallBloodMat);
  backWallDecal.rotation.y = Math.PI / 2;
  backWallDecal.position.set(-9.79, 0.96, 2.2);
  bloodGroup.add(backWallDecal);

  // Side walls blood spray decals inside closet
  const sideDecalN = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.58), sideBloodMat);
  sideDecalN.position.set(-9.38, 0.82, 1.515);
  const sideDecalS = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.58), sideBloodMat);
  sideDecalS.rotation.y = Math.PI;
  sideDecalS.position.set(-9.38, 0.82, 2.885);
  bloodGroup.add(sideDecalN, sideDecalS);

  // =========================================================================
  // 4 REAL SLICED SEGMENTS OF THE ACTUAL createPaleMother() MODEL!
  // Zero cylinder torsos, zero fake spheres — 100% the real character rig!
  // =========================================================================
  // Remember createPaleMother local heights:
  // hips.position.y = 1.08 | skirt bottom ~0.04 | waist ~1.11 | chest ~1.38 | shoulders ~1.64 | neck ~1.66..1.79 | head ~1.79..2.06

  // Helper to attach flat textured gore cap inside a sliced rig at local Y
  const addGoreCap = (rig: MotherRig, localY: number, rx: number, rz: number) => {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(1, 20), goreCapMat);
    cap.rotation.x = -Math.PI / 2;
    cap.scale.set(rx, rz, 1);
    cap.position.set(0, localY, 0);
    rig.root.add(cap);
  };

  // --- SLICE 1: REAL Lower Dress Skirt, Legs & Shoes (feet jutting weirdly out of closet lip!) ---
  const slice1 = buildClippedMotherSlice(maxAnisotropy, undefined, 1.06);
  // rotation.z = +Math.PI/2 sends local +Y (waist cut) into -X (closet interior) and local Y=0 (shoes) to +X (sticking OUT!)
  slice1.rig.root.position.set(-8.46, 0.16, 2.52);
  slice1.rig.root.rotation.set(0.06, 0.22, Math.PI / 2 - 0.11);
  slice1.rig.legR.hip.rotation.set(0.08, 0.14, 0.22);
  slice1.rig.legL.hip.rotation.set(-0.06, -0.08, -0.14);
  addGoreCap(slice1.rig, 1.055, 0.16, 0.12);
  corpseGroup.add(slice1.rig.root);
  slices.push(slice1);

  // --- SLICE 2: REAL Waist / Lower Bodice (twisted right on the closet floor lip) ---
  const slice2 = buildClippedMotherSlice(maxAnisotropy, 1.08, 1.38);
  const waistWrap = new THREE.Group();
  waistWrap.position.set(-9.18, 0.165, 2.02);
  waistWrap.rotation.set(0.24, -0.24, -Math.PI / 2 + 0.16);
  slice2.rig.root.position.set(0, -1.23, 0);
  addGoreCap(slice2.rig, 1.085, 0.145, 0.1);
  addGoreCap(slice2.rig, 1.375, 0.14, 0.095);
  waistWrap.add(slice2.rig.root);
  corpseGroup.add(waistWrap);
  slices.push(slice2);

  // --- SLICE 3: REAL Upper Chest, Shoulders & FULL UNCLIPPED Arms (spilled OUT onto bedroom floor!) ---
  const slice3 = buildClippedMotherSlice(
    maxAnisotropy,
    1.39,
    1.69,
    (rig) => [rig.armL.sh, rig.armR.sh],
  );
  const chestWrap = new THREE.Group();
  chestWrap.position.set(-8.92, 0.155, 2.2);
  chestWrap.rotation.set(-0.18, 0.18, -Math.PI / 2 + 0.08);
  slice3.rig.root.position.set(0, -1.54, 0);
  // Real outstretched Pale Mother arms reaching strangely out onto the floor
  slice3.rig.armL.sh.rotation.set(-0.32, 0.12, -0.36);
  slice3.rig.armL.el.rotation.set(-0.28, 0, 0);
  slice3.rig.armR.sh.rotation.set(0.22, -0.14, 0.42);
  slice3.rig.armR.el.rotation.set(-0.48, 0, 0);
  addGoreCap(slice3.rig, 1.395, 0.145, 0.095);
  addGoreCap(slice3.rig, 1.685, 0.068, 0.062);
  chestWrap.add(slice3.rig.root);
  spillOutGroup.add(chestWrap);
  slices.push(slice3);

  // --- SLICE 4: REAL Pale Mother Head & Hair (spilled right out front staring weirdly!) ---
  const slice4 = buildClippedMotherSlice(maxAnisotropy, 1.69, undefined);
  const headWrap = new THREE.Group();
  headWrap.position.set(-8.12, 0.115, 2.02);
  headWrap.rotation.set(-0.32, 0.45, -1.18);
  slice4.rig.root.position.set(0, -1.84, 0);
  addGoreCap(slice4.rig, 1.694, 0.056, 0.052);
  headWrap.add(slice4.rig.root);
  spillOutGroup.add(headWrap);
  slices.push(slice4);

  corpseGroup.add(spillOutGroup);

  // Inner door organic blood splatters mounted on the inside faces (x = -0.032)
  const doorBloodL = new THREE.Group();
  const dbL = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 1.52), doorMatL);
  dbL.rotation.y = -Math.PI / 2;
  dbL.position.set(-0.032, 0.94, 0.35);
  doorBloodL.add(dbL);
  doorBloodL.visible = false;

  const doorBloodR = new THREE.Group();
  const dbR = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 1.52), doorMatR);
  dbR.rotation.y = -Math.PI / 2;
  dbR.position.set(-0.032, 0.94, -0.35);
  doorBloodR.add(dbR);
  doorBloodR.visible = false;

  bloodGroup.visible = false;
  corpseGroup.visible = false;

  const _localUp = new THREE.Vector3(0, 1, 0);
  const _localDown = new THREE.Vector3(0, -1, 0);
  const _pt = new THREE.Vector3();
  const _normalMat = new THREE.Matrix3();

  // Transforms each slice's local-space horizontal cut plane into exact world space
  const updateClippingPlanes = () => {
    corpseGroup.updateMatrixWorld(true);
    for (const s of slices) {
      const m = s.rig.root.matrixWorld;
      _normalMat.getNormalMatrix(m);
      if (s.minPlane && s.minY !== undefined) {
        s.minPlane.normal.copy(_localUp).applyMatrix3(_normalMat).normalize();
        _pt.set(0, s.minY, 0).applyMatrix4(m);
        s.minPlane.constant = -s.minPlane.normal.dot(_pt);
      }
      if (s.maxPlane && s.maxY !== undefined) {
        s.maxPlane.normal.copy(_localDown).applyMatrix3(_normalMat).normalize();
        _pt.set(0, s.maxY, 0).applyMatrix4(m);
        s.maxPlane.constant = -s.maxPlane.normal.dot(_pt);
      }
    }
  };
  updateClippingPlanes();

  const dispose = () => {
    for (const s of slices) {
      s.mats.forEach((m) => m.dispose());
      s.rig.dispose();
    }
    poolTex.dispose();
    innerPoolTex.dispose();
    wallBloodTex.dispose();
    sideBloodTex.dispose();
    doorBloodTexL.dispose();
    doorBloodTexR.dispose();
    goreCapTex.dispose();
    poolMat.dispose();
    innerPoolMat.dispose();
    wallBloodMat.dispose();
    sideBloodMat.dispose();
    doorMatL.dispose();
    doorMatR.dispose();
    goreCapMat.dispose();
  };

  return {
    corpseGroup,
    bloodGroup,
    doorBloodL,
    doorBloodR,
    spillOutGroup,
    updateClippingPlanes,
    dispose,
  };
}
