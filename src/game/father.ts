import * as THREE from 'three';

export interface FatherRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  browL: THREE.Mesh;
  browR: THREE.Mesh;
  palmR: THREE.Object3D;
  armL: { sh: THREE.Group; el: THREE.Group };
  armR: { sh: THREE.Group; el: THREE.Group };
  legL: { hip: THREE.Group; knee: THREE.Group };
  legR: { hip: THREE.Group; knee: THREE.Group };
  setRage: (amount: number) => void;
  dispose: () => void;
}

const _baseSkin = new THREE.Color(0xc99c7c);
const _rageSkin = new THREE.Color(0x6e1012);
const _baseShirt = new THREE.Color(0xffffff);
const _rageShirt = new THREE.Color(0x3a1012);
const _tmpCol = new THREE.Color();

function makeFatherSkinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Weathered warm-olive base skin
  ctx.fillStyle = '#c99c7c';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle blotchy complexion / drinker's cheek redness
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
  grad.addColorStop(0, 'rgba(182, 108, 86, 0.25)');
  grad.addColorStop(0.6, 'rgba(165, 112, 84, 0.08)');
  grad.addColorStop(1, 'rgba(92, 62, 48, 0.32)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Fine skin pores & grit
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 650; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.6 + rand() * 1.8;
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(90, 56, 40, 0.14)' : 'rgba(235, 198, 170, 0.1)';
    ctx.fillRect(x, y, r, r);
  }

  // Heavy tired dark circles under eyes
  ctx.fillStyle = 'rgba(72, 42, 38, 0.42)';
  ctx.beginPath();
  ctx.ellipse(98, 112, 22, 10, 0.1, 0, Math.PI * 2);
  ctx.ellipse(158, 112, 22, 10, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Deep angry forehead creases
  ctx.strokeStyle = 'rgba(84, 48, 36, 0.48)';
  ctx.lineWidth = 2;
  for (const fy of [62, 72, 82]) {
    ctx.beginPath();
    ctx.moveTo(88, fy);
    ctx.quadraticCurveTo(128, fy + (fy === 82 ? 5 : 2), 168, fy);
    ctx.stroke();
  }
  // Vertical frown lines between brows
  ctx.beginPath();
  ctx.moveTo(122, 86);
  ctx.lineTo(124, 102);
  ctx.moveTo(134, 86);
  ctx.lineTo(132, 102);
  ctx.stroke();

  // Heavy stubble beard shading across lower jaw & chin
  const stubbleGrad = ctx.createLinearGradient(0, 146, 0, 232);
  stubbleGrad.addColorStop(0, 'rgba(34, 24, 20, 0.0)');
  stubbleGrad.addColorStop(0.28, 'rgba(34, 24, 20, 0.36)');
  stubbleGrad.addColorStop(1, 'rgba(24, 18, 15, 0.56)');
  ctx.fillStyle = stubbleGrad;
  ctx.fillRect(48, 144, 160, 96);

  // Coarse stubble whiskers
  for (let i = 0; i < 950; i++) {
    const x = 62 + rand() * 132;
    const y = 152 + rand() * 78;
    ctx.fillStyle = rand() > 0.25 ? 'rgba(22, 16, 13, 0.55)' : 'rgba(95, 86, 80, 0.35)';
    ctx.fillRect(x, y, 1.3, 2.2);
  }

  // Slight bruised redness on cheeks / nose bridge
  ctx.fillStyle = 'rgba(155, 58, 48, 0.16)';
  ctx.beginPath();
  ctx.ellipse(90, 136, 20, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(166, 136, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlaidShirtTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Dark faded olive-charcoal flannel
  ctx.fillStyle = '#2d3531';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle dark plaid stripes
  ctx.fillStyle = 'rgba(16, 20, 18, 0.52)';
  for (let i = 0; i < 256; i += 32) {
    ctx.fillRect(i, 0, 10, 256);
    ctx.fillRect(0, i, 256, 10);
  }
  ctx.fillStyle = 'rgba(72, 42, 34, 0.28)';
  for (let i = 16; i < 256; i += 32) {
    ctx.fillRect(i, 0, 3, 256);
    ctx.fillRect(0, i, 256, 3);
  }
  ctx.fillStyle = 'rgba(130, 126, 106, 0.14)';
  for (let i = 6; i < 256; i += 64) {
    ctx.fillRect(i, 0, 2, 256);
    ctx.fillRect(0, i, 256, 2);
  }

  // Worn fabric wrinkles / creases
  ctx.strokeStyle = 'rgba(8, 10, 9, 0.28)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 22 + 8);
    ctx.bezierCurveTo(85, i * 22 + (i % 2 === 0 ? 16 : 2), 170, i * 22 + 12, 256, i * 22 + 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeTrousersTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b1e23';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, 128, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sculptFatherHeadGeo(): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(0.126, 24, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x *= 0.9;
    y *= 1.18;
    z *= 0.98;
    // Strong squared masculine jawline
    if (y < -0.02) {
      const j = Math.min(1, (-y - 0.02) / 0.12);
      x *= 1 - j * 0.18;
      if (z > 0) z += j * 0.018 * Math.exp(-x * x * 120);
    }
    // Slight brow ridge protrusion
    if (z > 0.05 && y > 0.025 && y < 0.07 && Math.abs(x) < 0.085) {
      z += 0.014 * Math.cos((Math.abs(x) / 0.085) * Math.PI * 0.5);
    }
    // Subtle recessed eye sockets
    if (z > 0.05 && y > -0.008 && y < 0.036 && Math.abs(x) > 0.016 && Math.abs(x) < 0.072) {
      z -= 0.014;
    }
    // Slightly gaunt hollowed cheeks
    if (z > 0.01 && y > -0.075 && y < -0.004 && Math.abs(x) > 0.055) {
      x *= 0.91;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createFather(): FatherRig {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    texs.push(t);
    return t;
  };

  const skinTex = trackTex(makeFatherSkinTexture());
  const shirtTex = trackTex(makePlaidShirtTexture());
  const pantsTex = trackTex(makeTrousersTexture());

  const faceSkinMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: skinTex,
      color: _baseSkin.clone(),
      roughness: 0.62,
      metalness: 0.04,
    }),
  );
  const skinSolidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: _baseSkin.clone(),
      roughness: 0.64,
      metalness: 0.03,
    }),
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16110e,
      roughness: 0.84,
      metalness: 0.06,
    }),
  );
  const beardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d1613,
      roughness: 0.9,
    }),
  );
  const shirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: shirtTex,
      color: _baseShirt.clone(),
      roughness: 0.84,
    }),
  );
  const undershirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2bdae,
      roughness: 0.9,
    }),
  );
  const pantsMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: pantsTex,
      roughness: 0.88,
    }),
  );
  const beltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a120d,
      roughness: 0.45,
      metalness: 0.14,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb09446,
      roughness: 0.32,
      metalness: 0.82,
    }),
  );
  const shoeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x13100e,
      roughness: 0.38,
      metalness: 0.2,
    }),
  );
  const eyeWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6dcd2,
      roughness: 0.22,
    }),
  );
  const irisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2a1e,
      roughness: 0.2,
    }),
  );
  const pupilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0c0806,
      roughness: 0.18,
    }),
  );
  const mouthInMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x260808,
      roughness: 0.65,
    }),
  );
  const teethMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6ccb4,
      roughness: 0.48,
    }),
  );
  const buttonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191614,
      roughness: 0.45,
    }),
  );

  // Hips / pelvis — tall intimidating adult male (~2.04m matching Mother's ~1.92m)
  const hips = new THREE.Group();
  hips.position.y = 1.09;
  root.add(hips);

  const pelvis = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.19, 0.185, 0.18, 16)),
    pantsMat,
  );
  pelvis.scale.set(1.12, 1, 0.66);
  hips.add(pelvis);

  const belt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.198, 0.198, 0.048, 16)),
    beltMat,
  );
  belt.scale.set(1.12, 1, 0.68);
  belt.position.y = 0.068;
  hips.add(belt);

  const buckle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.068, 0.056, 0.022)),
    brassMat,
  );
  buckle.position.set(0, 0.068, 0.136);
  hips.add(buckle);

  // Broad muscular torso with sculpted chest & slight heavy waist
  const spine = new THREE.Group();
  spine.position.y = 0.08;
  hips.add(spine);

  const torsoPts = [
    new THREE.Vector2(0.182, 0.0),
    new THREE.Vector2(0.195, 0.12),
    new THREE.Vector2(0.205, 0.24),
    new THREE.Vector2(0.238, 0.40),
    new THREE.Vector2(0.256, 0.50),
    new THREE.Vector2(0.195, 0.57),
    new THREE.Vector2(0.092, 0.59),
  ];
  const torsoGeo = trackGeo(new THREE.LatheGeometry(torsoPts, 20));
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.scale.set(1.06, 1, 0.68);
  spine.add(torso);

  // Front placket & dark buttons
  const placket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.52, 0.018)),
    shirtMat,
  );
  placket.position.set(0, 0.27, 0.155);
  spine.add(placket);
  for (let b = 0; b < 5; b++) {
    const btn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.009, 8)),
      buttonMat,
    );
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, 0.08 + b * 0.098, 0.165);
    spine.add(btn);
  }

  // Chest pockets
  for (const s of [-1, 1]) {
    const pocket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.09, 0.105, 0.018)),
      shirtMat,
    );
    pocket.position.set(s * 0.115, 0.37, 0.158);
    spine.add(pocket);
    const flap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.094, 0.026, 0.022)),
      beltMat,
    );
    flap.position.set(s * 0.115, 0.415, 0.162);
    spine.add(flap);
  }

  // Open flannel collar showing worn white undershirt
  const undershirt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.09, 14)),
    undershirtMat,
  );
  undershirt.position.set(0, 0.545, 0.022);
  spine.add(undershirt);

  for (const s of [-1, 1]) {
    const lapel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.072, 0.062, 0.024)),
      shirtMat,
    );
    lapel.position.set(s * 0.065, 0.562, 0.068);
    lapel.rotation.set(0.32, s * -0.45, s * 0.36);
    spine.add(lapel);
  }

  // Thick anatomical neck
  const neck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.072, 0.145, 14)),
    skinSolidMat,
  );
  neck.position.set(0, 0.642, 0.008);
  spine.add(neck);

  // Sculpted expressive head
  const head = new THREE.Group();
  head.position.set(0, 0.80, 0.015);
  spine.add(head);

  const skull = new THREE.Mesh(trackGeo(sculptFatherHeadGeo()), faceSkinMat);
  head.add(skull);

  // Messy swept-back dark hair crown + volume + back + sideburns + fringe strands
  const hairTopGeo = trackGeo(new THREE.SphereGeometry(0.132, 18, 12));
  hairTopGeo.scale(0.95, 0.68, 1.04);
  const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
  hairTop.position.set(0, 0.064, -0.01);
  head.add(hairTop);

  const hairBack = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.118, 0.098, 0.155, 14)),
    hairMat,
  );
  hairBack.scale.set(0.96, 1, 0.68);
  hairBack.position.set(0, 0.012, -0.068);
  head.add(hairBack);

  for (const s of [-1, 1]) {
    const sideburn = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.088, 0.044)),
      hairMat,
    );
    sideburn.position.set(s * 0.108, -0.008, 0.015);
    head.add(sideburn);
  }
  for (let f = -2; f <= 2; f++) {
    const strand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.026, 0.06, 0.026)),
      hairMat,
    );
    strand.position.set(f * 0.032, 0.095, 0.092 - Math.abs(f) * 0.012);
    strand.rotation.set(0.32, 0, f * -0.18);
    head.add(strand);
  }

  // Prominent nose bridge & tip
  const noseBridge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.058, 0.046)),
    skinSolidMat,
  );
  noseBridge.position.set(0, -0.005, 0.118);
  noseBridge.rotation.x = 0.14;
  head.add(noseBridge);
  const noseTip = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.018, 10, 8)),
    skinSolidMat,
  );
  noseTip.scale.set(1.18, 0.78, 1.0);
  noseTip.position.set(0, -0.029, 0.132);
  head.add(noseTip);

  // Thick dark mustache & chin stubble framing jaw
  const mustache = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.082, 0.02, 0.034)),
    beardMat,
  );
  mustache.position.set(0, -0.048, 0.112);
  head.add(mustache);

  for (const s of [-1, 1]) {
    // Detailed ears
    const ear = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.024, 10, 8)),
      skinSolidMat,
    );
    ear.scale.set(0.45, 1.15, 0.72);
    ear.position.set(s * 0.114, 0.002, -0.012);
    head.add(ear);

    // Eyes with sclera, dark brown iris, black pupil & heavy upper eyelid
    const eye = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.019, 12, 10)),
      eyeWhiteMat,
    );
    eye.position.set(s * 0.043, 0.026, 0.1);
    head.add(eye);

    const iris = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.011, 10, 8)),
      irisMat,
    );
    iris.position.set(s * 0.043, 0.026, 0.112);
    head.add(iris);

    const pupil = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.006, 8, 8)),
      pupilMat,
    );
    pupil.position.set(s * 0.043, 0.026, 0.118);
    head.add(pupil);

    const lid = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.042, 0.012, 0.026)),
      skinSolidMat,
    );
    lid.position.set(s * 0.043, 0.039, 0.106);
    lid.rotation.z = s * 0.08;
    head.add(lid);
  }

  // Thick stern furrowed eyebrows
  const browGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.015, 0.024));
  const browL = new THREE.Mesh(browGeo, hairMat);
  browL.position.set(-0.045, 0.056, 0.11);
  browL.rotation.z = -0.2;
  const browR = new THREE.Mesh(browGeo, hairMat);
  browR.position.set(0.045, 0.056, 0.11);
  browR.rotation.z = 0.2;
  head.add(browL, browR);

  // Articulated yelling jaw with dark mouth cavity & upper teeth strip
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.062, 0.09);
  const mouthCav = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.072, 0.024, 0.036)),
    mouthInMat,
  );
  mouthCav.position.set(0, -0.006, 0.008);
  const upperTeeth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.058, 0.008, 0.012)),
    teethMat,
  );
  upperTeeth.position.set(0, 0.003, 0.022);
  const chinBeard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.094, 0.036, 0.042)),
    beardMat,
  );
  chinBeard.position.set(0, -0.032, 0.004);
  jaw.add(mouthCav, upperTeeth, chinBeard);
  head.add(jaw);

  // Broad muscular arms with rolled flannel cuffs, detailed palm + 4 fingers + thumb
  const buildArm = (side: -1 | 1) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.285, 0.52, 0);

    // Rounded deltoid shoulder cap
    const shoulderCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.078, 12, 10)),
      shirtMat,
    );
    sh.add(shoulderCap);

    const upper = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.059, 0.33, 12)),
      shirtMat,
    );
    upper.position.y = -0.165;
    sh.add(upper);

    // Rolled flannel sleeve cuff
    const cuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.062, 0.06, 0.042, 12)),
      shirtMat,
    );
    cuff.position.y = -0.31;
    sh.add(cuff);

    const el = new THREE.Group();
    el.position.y = -0.33;

    const fore = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.052, 0.042, 0.31, 12)),
      skinSolidMat,
    );
    fore.position.y = -0.155;
    el.add(fore);

    // Wristwatch on father's left wrist
    if (side === -1) {
      const watch = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.022, 12)),
        brassMat,
      );
      watch.position.y = -0.285;
      el.add(watch);
    }

    // Articulated open slapping hand (palm + 4 fingers + thumb)
    const handGrp = new THREE.Group();
    handGrp.position.y = -0.325;
    const palm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.036, 0.088, 0.082)),
      skinSolidMat,
    );
    palm.position.y = -0.042;
    handGrp.add(palm);

    for (let f = 0; f < 4; f++) {
      const fLen = f === 1 || f === 2 ? 0.072 : 0.058;
      const finger = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0085, 0.007, fLen, 6)),
        skinSolidMat,
      );
      finger.position.set(0, -0.086 - fLen * 0.45, -0.028 + f * 0.019);
      finger.rotation.x = 0.08;
      handGrp.add(finger);
    }
    const thumb = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.01, 0.008, 0.056, 6)),
      skinSolidMat,
    );
    thumb.position.set(0, -0.058, 0.05);
    thumb.rotation.x = -0.65;
    handGrp.add(thumb);

    el.add(handGrp);
    sh.add(el);
    spine.add(sh);
    return { sh, el, handGrp };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Palm reference marker right inside right palm center for slap target alignment
  const palmR = new THREE.Object3D();
  palmR.position.set(0, -0.07, 0);
  armR.handGrp.add(palmR);

  // Sculpted legs & heavy leather shoes grounded flush at y = 0
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.118, -0.07, 0);

    const thigh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.094, 0.076, 0.49, 12)),
      pantsMat,
    );
    thigh.position.y = -0.245;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.49;

    const calf = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.072, 0.056, 0.46, 12)),
      pantsMat,
    );
    calf.position.y = -0.23;
    knee.add(calf);

    const shoe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.118, 0.082, 0.27)),
      shoeMat,
    );
    shoe.position.set(0, -0.49, 0.06);
    knee.add(shoe);

    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  const setRage = (amount: number) => {
    const k = Math.max(0, Math.min(1, amount));
    _tmpCol.copy(_baseSkin).lerp(_rageSkin, k);
    faceSkinMat.color.copy(_tmpCol);
    skinSolidMat.color.copy(_tmpCol);
    faceSkinMat.emissive.setHex(0x4a0406);
    faceSkinMat.emissiveIntensity = k * 0.72;
    skinSolidMat.emissive.setHex(0x4a0406);
    skinSolidMat.emissiveIntensity = k * 0.65;
    _tmpCol.copy(_baseShirt).lerp(_rageShirt, k);
    shirtMat.color.copy(_tmpCol);
    browL.rotation.z = -0.2 - k * 0.36;
    browR.rotation.z = 0.2 + k * 0.36;
    browL.position.y = 0.056 - k * 0.014;
    browR.position.y = 0.056 - k * 0.014;
    eyeWhiteMat.emissive.setHex(0xd41a18);
    eyeWhiteMat.emissiveIntensity = k * 0.92;
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    root,
    hips,
    spine,
    head,
    jaw,
    browL,
    browR,
    palmR,
    armL: { sh: armL.sh, el: armL.el },
    armR: { sh: armR.sh, el: armR.el },
    legL,
    legR,
    setRage,
    dispose,
  };
}
