import * as THREE from 'three';

export interface ProceduralTextureSet {
  beigeWall: THREE.CanvasTexture;
  woodFloor: THREE.CanvasTexture;
  kitchenTile: THREE.CanvasTexture;
  blueWallpaper: THREE.CanvasTexture;
  bathTile: THREE.CanvasTexture;
  darkWood: THREE.CanvasTexture;
  fabricSofa: THREE.CanvasTexture;
  rug: THREE.CanvasTexture;
  clockFace: THREE.CanvasTexture;
  childDrawing: THREE.CanvasTexture;
  familyPhotoNormal: THREE.CanvasTexture;
  familyPhotoCursed: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvasTexture(
  w: number,
  h: number,
  drawFn: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  rx = 1,
  ry = 1,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    drawFn(ctx, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createApartmentTextures(maxAnisotropy = 4): ProceduralTextureSet {
  const beigeWall = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#9e9278';
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        g.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
        g.fillRect(x, 0, 8, h);
      }
      const damp = g.createLinearGradient(0, h - 45, 0, h);
      damp.addColorStop(0, 'rgba(60,52,36,0)');
      damp.addColorStop(1, 'rgba(55,46,32,0.28)');
      g.fillStyle = damp;
      g.fillRect(0, h - 45, w, 45);
    },
    3,
    1,
    maxAnisotropy,
  );

  const woodFloor = makeCanvasTexture(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#5c4028';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        const off = ((y / 32) % 2) * 128;
        for (let x = -128; x < w; x += 256) {
          const s = 82 + Math.floor(Math.random() * 18);
          g.fillStyle = `rgb(${s},${Math.floor(s * 0.68)},${Math.floor(s * 0.42)})`;
          g.fillRect(x + off + 1, y + 1, 254, 30);
          g.fillStyle = 'rgba(30,18,8,0.16)';
          for (let k = 0; k < 5; k++) {
            g.fillRect(x + off + 4, y + 4 + k * 5, 246, 1);
          }
        }
        g.fillStyle = '#26180c';
        g.fillRect(0, y, w, 2);
      }
    },
    7,
    10,
    maxAnisotropy,
  );

  const kitchenTile = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#536851';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 64) {
        for (let x = 0; x < w; x += 64) {
          g.fillStyle = (x + y) % 128 === 0 ? '#637a60' : '#576d55';
          g.fillRect(x + 2, y + 2, 60, 60);
        }
      }
    },
    5,
    5,
    maxAnisotropy,
  );

  const blueWallpaper = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#62778a';
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 24) {
        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(x, 0, 4, h);
      }
    },
    3,
    1,
    maxAnisotropy,
  );

  const bathTile = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#9aa096';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        for (let x = 0; x < w; x += 32) {
          g.fillStyle = '#b4b9b0';
          g.fillRect(x + 1, y + 1, 30, 30);
        }
      }
    },
    4,
    4,
    maxAnisotropy,
  );

  const darkWood = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#3d281a';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        g.fillStyle = 'rgba(18,10,4,0.22)';
        g.fillRect(0, y, w, 2);
      }
    },
    1,
    1,
    maxAnisotropy,
  );

  const fabricSofa = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#5a3b28';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) {
        g.fillStyle =
          Math.random() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    1,
    1,
    maxAnisotropy,
  );

  const rug = makeCanvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#5e2929';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#9e8444';
      g.lineWidth = 10;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.strokeStyle = 'rgba(158, 132, 68, 0.35)';
      g.lineWidth = 3;
      g.strokeRect(32, 32, w - 64, h - 64);
    },
    1,
    1,
    maxAnisotropy,
  );

  const clockFace = makeCanvasTexture(
    256,
    256,
    (g) => {
      g.fillStyle = '#e6dec5';
      g.beginPath();
      g.arc(128, 128, 120, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#2b2016';
      g.lineWidth = 10;
      g.stroke();
      g.fillStyle = '#1b1610';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.fillRect(128 + Math.sin(a) * 96 - 3, 128 - Math.cos(a) * 96 - 3, 6, 6);
      }
      g.strokeStyle = '#111';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(128, 128);
      g.lineTo(105, 65);
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(128, 128);
      g.lineTo(68, 150);
      g.stroke();
      g.fillStyle = '#2b2016';
      g.beginPath();
      g.arc(128, 128, 7, 0, Math.PI * 2);
      g.fill();
    },
    1,
    1,
    maxAnisotropy,
  );

  const childDrawing = makeCanvasTexture(
    256,
    256,
    (g) => {
      g.fillStyle = '#e6dec3';
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#252525';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(75, 115, 22, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(75, 137);
      g.lineTo(75, 200);
      g.moveTo(52, 162);
      g.lineTo(98, 162);
      g.moveTo(75, 200);
      g.lineTo(58, 232);
      g.moveTo(75, 200);
      g.lineTo(92, 232);
      g.stroke();
      g.strokeStyle = '#a81c1c';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(178, 62, 26, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(178, 88);
      g.lineTo(178, 220);
      g.moveTo(148, 118);
      g.lineTo(208, 118);
      g.stroke();
      g.strokeStyle = '#1f0707';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(164, 68);
      g.quadraticCurveTo(178, 80, 192, 68);
      g.stroke();
    },
    1,
    1,
    maxAnisotropy,
  );

  const familyPhotoNormal = makeCanvasTexture(
    256,
    192,
    (g) => {
      g.fillStyle = '#85785c';
      g.fillRect(0, 0, 256, 192);
      g.fillStyle = '#473e2c';
      g.fillRect(14, 14, 228, 164);
      [72, 128, 184].forEach((x, i) => {
        g.fillStyle = '#d4bd98';
        g.beginPath();
        g.arc(x, i === 1 ? 94 : 68, i === 1 ? 16 : 20, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = i === 0 ? '#2b3b2c' : i === 1 ? '#782828' : '#322b3b';
        g.fillRect(x - 20, i === 1 ? 112 : 90, 40, 66);
      });
    },
    1,
    1,
    maxAnisotropy,
  );

  const familyPhotoCursed = makeCanvasTexture(
    256,
    192,
    (g) => {
      g.fillStyle = '#381515';
      g.fillRect(0, 0, 256, 192);
      g.fillStyle = '#140808';
      g.fillRect(14, 14, 228, 164);
      g.fillStyle = '#991818';
      g.beginPath();
      g.arc(128, 48, 26, 0, Math.PI * 2);
      g.fill();
      g.fillRect(104, 74, 48, 102);
      g.strokeStyle = '#a81c1c';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(48, 32);
      g.lineTo(96, 160);
      g.moveTo(208, 32);
      g.lineTo(160, 160);
      g.stroke();
    },
    1,
    1,
    maxAnisotropy,
  );

  const all = [
    beigeWall,
    woodFloor,
    kitchenTile,
    blueWallpaper,
    bathTile,
    darkWood,
    fabricSofa,
    rug,
    clockFace,
    childDrawing,
    familyPhotoNormal,
    familyPhotoCursed,
  ];

  return {
    beigeWall,
    woodFloor,
    kitchenTile,
    blueWallpaper,
    bathTile,
    darkWood,
    fabricSofa,
    rug,
    clockFace,
    childDrawing,
    familyPhotoNormal,
    familyPhotoCursed,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}

export function createTVTexture(
  mode: 'off' | 'static' | 'child',
  handRaise = 0,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 120;
  const g = c.getContext('2d');
  if (g) {
    if (mode === 'off') {
      g.fillStyle = '#0e110e';
      g.fillRect(0, 0, 160, 120);
    } else if (mode === 'static') {
      for (let y = 0; y < 120; y += 3) {
        for (let x = 0; x < 160; x += 3) {
          const v = Math.floor(Math.random() * 190);
          g.fillStyle = `rgb(${v},${v},${v})`;
          g.fillRect(x, y, 3, 3);
        }
      }
    } else {
      g.fillStyle = '#181b18';
      g.fillRect(0, 0, 160, 120);
      g.fillStyle = '#c4bdb0';
      g.beginPath();
      g.ellipse(80, 48, 20, 24, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#111';
      g.beginPath();
      g.arc(71, 44, 4, 0, Math.PI * 2);
      g.arc(89, 44, 4, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#782626';
      g.fillRect(56, 72, 48, 48);
      g.fillStyle = '#c4bdb0';
      g.fillRect(106, 95 - handRaise * 42, 12, 30);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeIrisTexture(
  colorHex: string,
  bloodshot = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    // Natural muted off-white sclera (never pure glowing white)
    g.fillStyle = bloodshot ? '#dfcac2' : '#eae4dc';
    g.fillRect(0, 0, 128, 128);
    if (bloodshot) {
      g.strokeStyle = 'rgba(165, 16, 16, 0.78)';
      g.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        g.beginPath();
        g.moveTo(64 + Math.cos(ang) * 64, 64 + Math.sin(ang) * 64);
        g.quadraticCurveTo(
          64 + Math.cos(ang + 0.18) * 44,
          64 + Math.sin(ang + 0.18) * 44,
          64 + Math.cos(ang) * 24,
          64 + Math.sin(ang) * 24,
        );
        g.stroke();
      }
    } else {
      // Very subtle warm vignette around far outer sclera edges only (stays off the visible front)
      const scGrad = g.createRadialGradient(64, 64, 34, 64, 64, 66);
      scGrad.addColorStop(0, 'rgba(234,228,220,0)');
      scGrad.addColorStop(1, 'rgba(165,148,136,0.28)');
      g.fillStyle = scGrad;
      g.fillRect(0, 0, 128, 128);
    }

    // Properly proportioned natural iris with soft darker limbal ring
    const rOuter = bloodshot ? 20 : 25;
    const grad = g.createRadialGradient(64, 64, rOuter * 0.25, 64, 64, rOuter);
    grad.addColorStop(0, '#120d0a');
    grad.addColorStop(0.36, colorHex);
    grad.addColorStop(0.8, colorHex);
    grad.addColorStop(1, '#261a14');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(64, 64, rOuter, 0, Math.PI * 2);
    g.fill();

    // Subtle iris radial fibers
    g.strokeStyle = bloodshot
      ? 'rgba(255,140,140,0.22)'
      : 'rgba(245,220,188,0.28)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * (rOuter * 0.42), 64 + Math.sin(a) * (rOuter * 0.42));
      g.lineTo(64 + Math.cos(a) * (rOuter * 0.86), 64 + Math.sin(a) * (rOuter * 0.86));
      g.stroke();
    }

    // Correctly sized dark pupil (clearly visible, never oversized)
    g.fillStyle = '#0a0808';
    g.beginPath();
    g.arc(64, 64, bloodshot ? 7 : 10, 0, Math.PI * 2);
    g.fill();

    // Soft natural reflection dot
    g.fillStyle = 'rgba(255,252,248,0.82)';
    g.beginPath();
    g.arc(64 + rOuter * 0.3, 64 - rOuter * 0.3, bloodshot ? 2.5 : 3.2, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeCharTexture(
  type:
    | 'redface_skin'
    | 'redface_suit'
    | 'lily_skin'
    | 'ron_skin'
    | 'mother_skin'
    | 'lily_pajamas'
    | 'ron_pajamas'
    | 'mother_dress'
    | 'doll_porcelain'
    | 'doll_dress',
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  if (g) {
    if (type === 'redface_skin') {
      // Raw flayed dark-crimson exposed tissue base
      g.fillStyle = '#470506';
      g.fillRect(0, 0, 512, 512);
      // Exposed striated muscle fibers & necrotic gore mottling
      for (let i = 0; i < 1600; i++) {
        const r = Math.random();
        g.fillStyle =
          r < 0.36
            ? 'rgba(178, 16, 16, 0.24)'
            : r < 0.68
              ? 'rgba(78, 2, 4, 0.36)'
              : 'rgba(10, 0, 2, 0.48)';
        g.beginPath();
        g.ellipse(
          Math.random() * 512,
          Math.random() * 512,
          3 + Math.random() * 20,
          2 + Math.random() * 9,
          (Math.random() - 0.5) * 1.4,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      // Dense blackened branching veins radiating across face
      g.strokeStyle = 'rgba(10, 0, 2, 0.78)';
      for (let v = 0; v < 64; v++) {
        g.lineWidth = 1.1 + Math.random() * 2.6;
        let vx = Math.random() * 512;
        let vy = Math.random() * 512;
        g.beginPath();
        g.moveTo(vx, vy);
        for (let s = 0; s < 5; s++) {
          vx += (Math.random() - 0.5) * 44;
          vy += (Math.random() - 0.5) * 44;
          g.lineTo(vx, vy);
        }
        g.stroke();
      }
      // Cavernous pitch-black orbital hollows with thick weeping gore
      for (const ex of [198, 314]) {
        const sg = g.createRadialGradient(ex, 222, 10, ex, 222, 70);
        sg.addColorStop(0, 'rgba(0,0,0,1)');
        sg.addColorStop(0.55, 'rgba(12,0,0,0.95)');
        sg.addColorStop(0.82, 'rgba(92,2,2,0.52)');
        sg.addColorStop(1, 'rgba(20,0,0,0)');
        g.fillStyle = sg;
        g.beginPath();
        g.ellipse(ex, 222, 62, 74, 0, 0, Math.PI * 2);
        g.fill();

        // Dark blood pouring down from both eyes
        g.fillStyle = 'rgba(54, 1, 2, 0.92)';
        for (let d = -3; d <= 3; d++) {
          const dx = ex + d * 9 + (Math.random() - 0.5) * 4;
          const len = 88 + Math.random() * 145;
          g.fillRect(dx, 244, 3 + Math.random() * 4.5, len);
          g.beginPath();
          g.arc(dx + 2, 244 + len, 4 + Math.random() * 3.5, 0, Math.PI * 2);
          g.fill();
        }
      }
      // Exposed pale skull bone peeking through cracked forehead & left cheek
      g.fillStyle = 'rgba(196, 174, 140, 0.55)';
      g.beginPath();
      g.ellipse(256, 118, 32, 16, -0.18, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(12, 0, 0, 0.95)';
      g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(222, 112);
      g.lineTo(248, 122);
      g.lineTo(260, 148);
      g.lineTo(256, 182);
      g.stroke();
      // Heavy twisted forehead furrows & slash scars
      g.strokeStyle = 'rgba(10, 0, 0, 0.92)';
      g.lineWidth = 4.5;
      for (let wy = 132; wy <= 176; wy += 10) {
        g.beginPath();
        g.moveTo(155, wy);
        g.quadraticCurveTo(256, wy - 12, 357, wy);
        g.stroke();
      }
      // Deep torn maniacal grin scars slicing past cheekbones
      g.strokeStyle = 'rgba(22, 0, 1, 0.98)';
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(132, 248);
      g.quadraticCurveTo(118, 338, 172, 422);
      g.moveTo(380, 248);
      g.quadraticCurveTo(394, 338, 340, 422);
      g.stroke();
      // Fresh arterial wet blood splatters across jaw & chin
      for (let i = 0; i < 95; i++) {
        g.fillStyle =
          Math.random() < 0.48
            ? 'rgba(148, 4, 4, 0.78)'
            : 'rgba(28, 0, 0, 0.88)';
        g.beginPath();
        g.arc(
          118 + Math.random() * 276,
          285 + Math.random() * 220,
          2 + Math.random() * 11,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
    } else if (type === 'redface_suit') {
      // Rotting charcoal-black funeral wool with faint decayed pinstripe weave
      g.fillStyle = '#0e0c0f';
      g.fillRect(0, 0, 512, 512);
      for (let x = 0; x < 512; x += 14) {
        g.fillStyle = 'rgba(130, 118, 108, 0.05)';
        g.fillRect(x, 0, 1, 512);
      }
      for (let y = 0; y < 512; y += 6) {
        g.fillStyle = 'rgba(255,255,255,0.02)';
        g.fillRect(0, y, 512, 2);
      }
      // Moldy damp bruising & soot across coat body
      for (let i = 0; i < 650; i++) {
        const r = Math.random();
        g.fillStyle =
          r < 0.45
            ? 'rgba(38, 10, 10, 0.24)'
            : r < 0.78
              ? 'rgba(6, 5, 7, 0.35)'
              : 'rgba(68, 22, 16, 0.14)';
        g.beginPath();
        g.arc(
          Math.random() * 512,
          Math.random() * 512,
          6 + Math.random() * 28,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      // Filthy torn shirt edges framing central ripped chest cavity
      g.fillStyle = '#6d5e50';
      g.beginPath();
      g.moveTo(192, 512);
      g.lineTo(320, 512);
      g.lineTo(292, 210);
      g.lineTo(220, 210);
      g.closePath();
      g.fill();
      // Raw flayed gaping wound running down center chest UV
      const cavGrad = g.createRadialGradient(256, 330, 18, 256, 330, 105);
      cavGrad.addColorStop(0, 'rgba(18, 0, 1, 0.98)');
      cavGrad.addColorStop(0.45, 'rgba(84, 4, 5, 0.95)');
      cavGrad.addColorStop(0.75, 'rgba(116, 10, 10, 0.68)');
      cavGrad.addColorStop(1, 'rgba(40, 2, 2, 0)');
      g.fillStyle = cavGrad;
      g.beginPath();
      g.ellipse(256, 335, 74, 152, 0, 0, Math.PI * 2);
      g.fill();
      // Torn jagged suit coat lapels with blackened wet edges
      g.strokeStyle = '#040406';
      g.lineWidth = 14;
      g.beginPath();
      g.moveTo(188, 512);
      g.lineTo(212, 340);
      g.lineTo(234, 215);
      g.moveTo(324, 512);
      g.lineTo(300, 340);
      g.lineTo(278, 215);
      g.stroke();
      // Heavy coagulated arterial blood soaking chest, lapels, shoulders & lower hem
      for (let i = 0; i < 85; i++) {
        const bx = 140 + Math.random() * 232;
        const by = 180 + Math.random() * 320;
        g.fillStyle =
          Math.random() < 0.52
            ? 'rgba(122, 6, 8, 0.78)'
            : 'rgba(34, 1, 3, 0.88)';
        g.beginPath();
        g.arc(bx, by, 5 + Math.random() * 22, 0, Math.PI * 2);
        g.fill();
      }
      // Jagged dripping gore streaks falling straight down the coat
      for (let d = 0; d < 32; d++) {
        const dx = 110 + d * 9.5 + (Math.random() - 0.5) * 8;
        const startY = 175 + Math.random() * 140;
        const len = 65 + Math.random() * 230;
        g.fillStyle =
          d % 3 === 0 ? 'rgba(130, 8, 8, 0.82)' : 'rgba(54, 2, 4, 0.9)';
        g.fillRect(dx, startY, 2 + Math.random() * 5, len);
        g.beginPath();
        g.arc(dx + 2, startY + len, 2.5 + Math.random() * 4, 0, Math.PI * 2);
        g.fill();
      }
      // Raw crimson flesh rips peeking through sides & back fabric
      for (let r = 0; r < 14; r++) {
        const rx =
          Math.random() < 0.5
            ? 32 + Math.random() * 115
            : 365 + Math.random() * 115;
        const ry = 70 + Math.random() * 370;
        const rw = 24 + Math.random() * 38;
        const rh = 7 + Math.random() * 14;
        g.fillStyle = 'rgba(72, 4, 5, 0.88)';
        g.beginPath();
        g.ellipse(rx, ry, rw * 0.5, rh * 0.5, (Math.random() - 0.5) * 0.7, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(18, 0, 1, 0.92)';
        g.lineWidth = 2.5;
        g.stroke();
      }
      // Crude bloody stitches across torso seams
      g.strokeStyle = 'rgba(128, 108, 86, 0.55)';
      g.lineWidth = 2;
      for (let sy = 100; sy < 460; sy += 26) {
        g.beginPath();
        g.moveTo(154, sy);
        g.lineTo(170, sy + 6);
        g.moveTo(342, sy + 4);
        g.lineTo(358, sy - 2);
        g.stroke();
      }
      // Torn, frayed blood-drenched crimson tie hanging off center
      g.fillStyle = '#400306';
      g.beginPath();
      g.moveTo(246, 218);
      g.lineTo(266, 218);
      g.lineTo(263, 355);
      g.lineTo(254, 375);
      g.lineTo(248, 350);
      g.closePath();
      g.fill();
    } else if (
      type === 'lily_skin' ||
      type === 'ron_skin' ||
      type === 'mother_skin'
    ) {
      const base =
        type === 'mother_skin'
          ? '#c8bdb0'
          : type === 'ron_skin'
            ? '#c6beb3'
            : '#d5a983';
      g.fillStyle = base;
      g.fillRect(0, 0, 512, 512);
      // Soft matte skin tonal warmth (no harsh spots)
      for (let i = 0; i < 220; i++) {
        g.fillStyle =
          Math.random() < 0.5
            ? 'rgba(255,244,230,0.024)'
            : 'rgba(84,48,32,0.022)';
        g.beginPath();
        g.arc(
          Math.random() * 512,
          Math.random() * 512,
          10 + Math.random() * 24,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      if (type === 'mother_skin') {
        // Very subtle pale facial contour variation (NO dark masks, NO blotches)
        for (const [hx, hy, hr, a] of [
          [176, 286, 40, 0.14],
          [336, 286, 40, 0.14],
          [158, 206, 32, 0.1],
          [354, 206, 32, 0.1],
        ] as [number, number, number, number][]) {
          const hg = g.createRadialGradient(hx, hy, 4, hx, hy, hr);
          hg.addColorStop(0, `rgba(92, 82, 76, ${a})`);
          hg.addColorStop(1, 'rgba(92, 82, 76, 0)');
          g.fillStyle = hg;
          g.beginPath();
          g.arc(hx, hy, hr, 0, Math.PI * 2);
          g.fill();
        }
        // Subtle natural orbital shading (geometry creates real socket depth)
        for (const ex of [224, 288]) {
          const sg = g.createRadialGradient(ex, 228, 3, ex, 228, 24);
          sg.addColorStop(0, 'rgba(86, 76, 70, 0.22)');
          sg.addColorStop(1, 'rgba(86, 76, 70, 0)');
          g.fillStyle = sg;
          g.beginPath();
          g.arc(ex, 228, 24, 0, Math.PI * 2);
          g.fill();
        }
      } else if (type === 'ron_skin') {
        for (const ex of [206, 306]) {
          const sg = g.createRadialGradient(ex, 232, 6, ex, 232, 34);
          sg.addColorStop(0, 'rgba(38,28,44,0.44)');
          sg.addColorStop(1, 'rgba(38,28,44,0)');
          g.fillStyle = sg;
          g.beginPath();
          g.arc(ex, 232, 34, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = 'rgba(82,52,38,0.12)';
        g.fillRect(249, 222, 14, 52);
      } else {
        // Healthy, soft, natural childlike warm brown skin for Lily.
        // ZERO dark eye circles, ZERO artificial socket shadows, ZERO nose stripe.
        for (const cx of [186, 326]) {
          const bl = g.createRadialGradient(cx, 276, 4, cx, 276, 42);
          bl.addColorStop(0, 'rgba(202, 118, 92, 0.16)');
          bl.addColorStop(1, 'rgba(202, 118, 92, 0)');
          g.fillStyle = bl;
          g.beginPath();
          g.arc(cx, 276, 42, 0, Math.PI * 2);
          g.fill();
        }
        // Very faint warm tint on tip of nose
        const ng = g.createRadialGradient(256, 266, 2, 256, 266, 18);
        ng.addColorStop(0, 'rgba(202, 122, 96, 0.12)');
        ng.addColorStop(1, 'rgba(202, 122, 96, 0)');
        g.fillStyle = ng;
        g.beginPath();
        g.arc(256, 266, 18, 0, Math.PI * 2);
        g.fill();
      }
    } else if (type === 'lily_pajamas') {
      // Deep muted teal pajama fabric (#234C4B) with fine weave & natural fold shading
      g.fillStyle = '#234c4b';
      g.fillRect(0, 0, 512, 512);
      // Soft cotton weave
      for (let y = 0; y < 512; y += 4) {
        g.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.025)';
        g.fillRect(0, y, 512, 2);
      }
      // Subtle draped vertical fabric crease shading
      for (let x = 0; x < 512; x += 28) {
        const shade = Math.sin(x * 0.08) * 0.045;
        g.fillStyle =
          shade > 0
            ? `rgba(190, 220, 215, ${shade.toFixed(3)})`
            : `rgba(8, 22, 22, ${(-shade * 1.4).toFixed(3)})`;
        g.fillRect(x, 0, 16, 512);
      }
      // Subtle side seam & lower hem shading
      g.strokeStyle = 'rgba(14, 34, 34, 0.45)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(128, 0);
      g.lineTo(128, 512);
      g.moveTo(384, 0);
      g.lineTo(384, 512);
      g.stroke();
      const hem = g.createLinearGradient(0, 440, 0, 512);
      hem.addColorStop(0, 'rgba(10, 24, 24, 0)');
      hem.addColorStop(1, 'rgba(10, 24, 24, 0.3)');
      g.fillStyle = hem;
      g.fillRect(0, 440, 512, 72);
    } else if (type === 'ron_pajamas') {
      g.fillStyle = '#d1ccbe';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#8e2121';
      for (let x = 0; x < 512; x += 36) {
        g.fillRect(x, 0, 17, 512);
      }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(0, 484, 512, 28);
    } else if (type === 'mother_dress') {
      // Aged faded yellow cotton dress (#9A8650) with soft woven creases & organic hem aging
      g.fillStyle = '#9a8650';
      g.fillRect(0, 0, 512, 512);
      // Fine linen/cotton weave
      for (let y = 0; y < 512; y += 6) {
        g.fillStyle = y % 12 === 0 ? 'rgba(255,246,210,0.025)' : 'rgba(42,32,14,0.03)';
        g.fillRect(0, y, 512, 3);
      }
      // Varied broad & narrow vertical fold shadows
      for (let x = 0; x < 512; x += 18) {
        const wave = Math.sin(x * 0.06) + Math.sin(x * 0.17) * 0.5;
        g.fillStyle =
          wave > 0
            ? `rgba(232, 218, 172, ${(wave * 0.045).toFixed(3)})`
            : `rgba(42, 32, 14, ${(-wave * 0.085).toFixed(3)})`;
        g.fillRect(x, 0, 14, 512);
      }
      // Restrained faded discoloration & soft brown aging smudges (integrated, no harsh spots)
      for (let i = 0; i < 65; i++) {
        const sx = Math.random() * 512;
        const sy = Math.random() * 512;
        const sr = 18 + Math.random() * 48;
        const st = g.createRadialGradient(sx, sy, 2, sx, sy, sr);
        st.addColorStop(
          0,
          i % 3 === 0 ? 'rgba(110, 92, 54, 0.12)' : 'rgba(66, 52, 28, 0.11)',
        );
        st.addColorStop(1, 'rgba(66, 52, 28, 0)');
        g.fillStyle = st;
        g.beginPath();
        g.arc(sx, sy, sr, 0, Math.PI * 2);
        g.fill();
      }
      // Subtle seam lines
      g.strokeStyle = 'rgba(54, 42, 20, 0.34)';
      g.lineWidth = 2;
      for (const sx of [128, 256, 384]) {
        g.beginPath();
        g.moveTo(sx, 0);
        g.lineTo(sx, 512);
        g.stroke();
      }
      // Gradual aged dirt accumulation near the lower hemline
      const dirt = g.createLinearGradient(0, 0, 0, 140);
      dirt.addColorStop(0, 'rgba(42, 32, 18, 0.44)');
      dirt.addColorStop(0.55, 'rgba(64, 50, 26, 0.18)');
      dirt.addColorStop(1, 'rgba(64, 50, 26, 0)');
      g.fillStyle = dirt;
      g.fillRect(0, 0, 512, 140);
    } else if (type === 'doll_porcelain') {
      g.fillStyle = '#d8cfc0';
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = '#14100c';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(165, 130);
      g.lineTo(198, 200);
      g.lineTo(182, 260);
      g.lineTo(212, 310);
      g.stroke();
      g.beginPath();
      g.moveTo(198, 200);
      g.lineTo(235, 226);
      g.stroke();
      g.beginPath();
      g.moveTo(330, 265);
      g.lineTo(295, 325);
      g.lineTo(310, 385);
      g.stroke();
      for (const cx of [178, 334]) {
        const bl = g.createRadialGradient(cx, 282, 4, cx, 282, 30);
        bl.addColorStop(0, 'rgba(175, 52, 52, 0.32)');
        bl.addColorStop(1, 'rgba(175, 52, 52, 0)');
        g.fillStyle = bl;
        g.beginPath();
        g.arc(cx, 282, 30, 0, Math.PI * 2);
        g.fill();
      }
    } else if (type === 'doll_dress') {
      g.fillStyle = '#4e493d';
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = '#26231c';
      g.lineWidth = 4;
      for (let x = 0; x < 512; x += 48) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, 512);
        g.stroke();
      }
      g.fillStyle = 'rgba(92, 12, 12, 0.45)';
      g.fillRect(180, 160, 70, 95);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}
