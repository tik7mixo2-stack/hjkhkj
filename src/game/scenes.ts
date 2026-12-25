import * as THREE from 'three';
import {
  createLily,
  createMrRedFace,
  createPaleMother,
  createRon,
  createSeveredHeadProp,
  createTheDoll,
  setLilyExpression,
  triggerCharacterTalk,
  updateCharacterAnimation,
  type AnyCharacterRig,
  type DollRig,
  type LilyRig,
  type MotherRig,
  type RedFaceRig,
  type RonRig,
} from './characters';
import {
  buildSlicedMotherCorpse,
  makeOrganicBloodTexture,
  type SlicedMotherCorpseAssembly,
} from './motherCorpse';
import { createFather, type FatherRig } from './father';
import { exportVillainGLB } from './villain';
import {
  createApartmentTextures,
  createTVTexture,
  type ProceduralTextureSet,
} from './textures';
import type { HorrorAudioEngine } from './audio';
import type {
  CharacterAnimState,
  CharacterKey,
  ColliderBox,
  DemonMouthMode,
  DoorEntry,
  GameSettings,
  InspectPayload,
  InteractableEntry,
  LilyExpression,
} from './types';

function disposeSceneResources(scene: THREE.Scene): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      geos.add(m.geometry);
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mats.add(mat));
      } else {
        mats.add(m.material);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

export class MainMenuSceneController {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  private tex: ProceduralTextureSet;
  private ceilingLight: THREE.PointLight;
  private closetDoorPivot: THREE.Group;
  private tvScreenMat: THREE.MeshBasicMaterial;
  private tvOffTex: THREE.CanvasTexture;
  private tvActiveTex: THREE.CanvasTexture | null = null;
  private tvChildStep = -1;
  private toyMesh: THREE.Mesh;
  private silhouette: THREE.Mesh;
  private ronRig: RonRig;
  private redFaceRig: RedFaceRig;
  private audio: HorrorAudioEngine;
  private getSettings: () => GameSettings;
  private onWhisper: (text: string) => void;
  private staticTimeoutId: number | null = null;

  public elapsedOnMenu = 0;
  private nextEventTimer = 3.0;
  private rareEventTriggered = false;
  private rareEventPhase = 0;
  private rareEventTimer = 0;
  private rareChanceRolled = false;

  constructor(
    envMap: THREE.Texture | null,
    maxAnisotropy: number,
    audio: HorrorAudioEngine,
    getSettings: () => GameSettings,
    onWhisper: (text: string) => void,
  ) {
    this.audio = audio;
    this.getSettings = getSettings;
    this.onWhisper = onWhisper;

    this.tex = createApartmentTextures(maxAnisotropy);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060906);
    this.scene.fog = new THREE.Fog(0x060906, 3.5, 13);
    if (envMap) this.scene.environment = envMap;

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 25);
    this.camera.position.set(1.45, 1.32, 3.8);
    this.camera.lookAt(0.55, 0.92, -1.5);

    this.scene.add(new THREE.HemisphereLight(0x3a4838, 0x161410, 0.65));
    this.ceilingLight = new THREE.PointLight(0xffd27d, 2.2, 10);
    this.ceilingLight.position.set(-0.2, 2.4, 0.3);
    this.ceilingLight.castShadow = true;
    this.ceilingLight.shadow.bias = -0.001;
    this.scene.add(this.ceilingLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 10),
      new THREE.MeshStandardMaterial({
        map: this.tex.woodFloor,
        roughness: 0.72,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({
      map: this.tex.beigeWall,
      roughness: 0.88,
    });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.2), wallMat);
    backWall.position.set(-0.8, 1.6, -2.5);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.2), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-2.3, 1.6, 0);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    const hallFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 6),
      new THREE.MeshStandardMaterial({
        map: this.tex.woodFloor,
        roughness: 0.75,
      }),
    );
    hallFloor.rotation.x = -Math.PI / 2;
    hallFloor.position.set(0.4, 0.02, -5.5);
    this.scene.add(hallFloor);

    const woodMat = new THREE.MeshStandardMaterial({
      map: this.tex.darkWood,
      roughness: 0.55,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc2a34f,
      metalness: 0.88,
      roughness: 0.22,
    });

    const closetBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 2.15, 0.72),
      woodMat,
    );
    closetBody.position.set(-1.6, 1.075, -1.4);
    closetBody.castShadow = true;
    this.scene.add(closetBody);

    this.closetDoorPivot = new THREE.Group();
    this.closetDoorPivot.position.set(-1.05, 1.075, -1.04);
    const cDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 2.05, 0.58),
      woodMat,
    );
    cDoor.position.set(0, 0, -0.29);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), brassMat);
    knob.position.set(0.04, 0, -0.48);
    this.closetDoorPivot.add(cDoor, knob);
    this.scene.add(this.closetDoorPivot);

    const tvStand = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.55, 0.55),
      woodMat,
    );
    tvStand.position.set(-0.15, 0.275, -1.7);
    tvStand.castShadow = true;
    this.scene.add(tvStand);

    const tvBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.54, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x202220, roughness: 0.5 }),
    );
    tvBox.position.set(-0.15, 0.82, -1.7);
    tvBox.castShadow = true;
    this.scene.add(tvBox);

    this.tvOffTex = createTVTexture('off');
    this.tvScreenMat = new THREE.MeshBasicMaterial({ map: this.tvOffTex });
    const tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.4),
      this.tvScreenMat,
    );
    tvScreen.position.set(-0.15, 0.83, -1.455);
    this.scene.add(tvScreen);

    const chair = new THREE.Group();
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.04, 0.42),
      woodMat,
    );
    seat.position.y = 0.34;
    chair.add(seat);
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.04),
      woodMat,
    );
    back.position.set(0, 0.55, -0.19);
    chair.add(back);
    for (const [lx, lz] of [
      [-0.17, -0.17],
      [0.17, -0.17],
      [-0.17, 0.17],
      [0.17, 0.17],
    ]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.018, 0.34, 8),
        woodMat,
      );
      leg.position.set(lx, 0.17, lz);
      chair.add(leg);
    }
    chair.position.set(-0.9, 0, 0.5);
    this.scene.add(chair);

    this.toyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xa6382e, roughness: 0.5 }),
    );
    this.toyMesh.position.set(-0.3, 0.08, 0.8);
    this.toyMesh.castShadow = true;
    this.scene.add(this.toyMesh);

    this.ronRig = createRon(maxAnisotropy);
    this.ronRig.root.position.set(-0.35, 0, 1.35);
    this.ronRig.root.rotation.y = Math.PI * 0.82;
    this.scene.add(this.ronRig.root);

    this.redFaceRig = createMrRedFace(maxAnisotropy);
    this.redFaceRig.root.position.set(0.65, 0, -5.8);
    this.redFaceRig.state = 'idle';
    this.scene.add(this.redFaceRig.root);

    this.silhouette = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.16, 1.65, 10),
      new THREE.MeshBasicMaterial({ color: 0x030303 }),
    );
    this.silhouette.position.set(-2.5, 0.82, -4.4);
    this.scene.add(this.silhouette);
  }

  private setTVTexture(next: THREE.CanvasTexture | null): void {
    if (this.tvActiveTex) {
      this.tvActiveTex.dispose();
      this.tvActiveTex = null;
    }
    if (next) {
      this.tvActiveTex = next;
      this.tvScreenMat.map = next;
    } else {
      this.tvScreenMat.map = this.tvOffTex;
    }
    this.tvScreenMat.needsUpdate = true;
  }

  public resetTimer(): void {
    this.elapsedOnMenu = 0;
  }

  public update(dt: number, aspect: number): void {
    this.elapsedOnMenu += dt;
    if (Math.abs(this.camera.aspect - aspect) > 0.001) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    updateCharacterAnimation(this.ronRig, dt, this.camera.position);
    updateCharacterAnimation(this.redFaceRig, dt, this.camera.position);

    if (!this.getSettings().reduceFlashing) {
      this.ceilingLight.intensity =
        Math.random() < 0.03
          ? 1.2
          : 2.1 + Math.sin(this.elapsedOnMenu * 2.5) * 0.08;
    } else {
      this.ceilingLight.intensity = 2.1;
    }

    this.nextEventTimer -= dt;
    if (this.nextEventTimer <= 0 && this.rareEventPhase === 0) {
      this.nextEventTimer = 3.2 + Math.random() * 5.0;
      const pick = Math.random();
      if (pick < 0.3) {
        this.setTVTexture(createTVTexture('static'));
        this.audio.playStaticBurst(0.25, 0.05);
        if (this.staticTimeoutId !== null) {
          window.clearTimeout(this.staticTimeoutId);
        }
        this.staticTimeoutId = window.setTimeout(() => {
          this.staticTimeoutId = null;
          if (this.rareEventPhase === 0) this.setTVTexture(null);
        }, 320);
      } else if (pick < 0.55) {
        this.closetDoorPivot.rotation.y =
          this.closetDoorPivot.rotation.y > 0.05 ? 0.0 : 0.14;
        this.audio.playCreak();
      } else if (pick < 0.8) {
        this.toyMesh.position.x = -0.5 + Math.random() * 0.7;
        this.toyMesh.rotation.y += 0.9;
      } else {
        this.silhouette.position.x = -2.2;
      }
    }

    if (this.silhouette.position.x < 2.8) {
      this.silhouette.position.x += dt * 1.3;
    }

    if (!this.rareChanceRolled && this.elapsedOnMenu >= 58) {
      this.rareChanceRolled = true;
      if (Math.random() < 0.55) {
        this.rareEventPhase = 1;
        this.rareEventTimer = 0;
        this.tvChildStep = -1;
        this.audio.playStaticBurst(0.35, 0.1);
      }
    }

    if (this.rareEventPhase === 1) {
      this.rareEventTimer += dt;
      const handRaise = Math.min(1, this.rareEventTimer / 2.2);
      const step = Math.round(handRaise * 10);
      if (step !== this.tvChildStep) {
        this.tvChildStep = step;
        this.setTVTexture(createTVTexture('child', handRaise));
      }
      if (this.rareEventTimer > 2.3 && !this.rareEventTriggered) {
        this.rareEventTriggered = true;
        this.audio.playDistortedWhisper("You're still awake?");
        this.onWhisper('"ألا تزال مستيقظاً؟"');
      }
      if (this.rareEventTimer > 4.6) {
        this.rareEventPhase = 0;
        this.setTVTexture(null);
        this.audio.playStaticBurst(0.16, 0.06);
      }
    }
  }

  public dispose(): void {
    if (this.staticTimeoutId !== null) {
      window.clearTimeout(this.staticTimeoutId);
      this.staticTimeoutId = null;
    }
    this.tvOffTex.dispose();
    if (this.tvActiveTex) this.tvActiveTex.dispose();
    this.ronRig.dispose();
    this.redFaceRig.dispose();
    this.tex.dispose();
    disposeSceneResources(this.scene);
  }
}

export const CHARACTER_PREVIEW_INFO: Record<
  CharacterKey,
  { name: string; desc: string; dist: number; h: number }
> = {
  redface: {
    name: 'المفترس الشيطاني',
    desc: 'مفترس شيطاني بلون الدم الداكن يحتفظ بنفس الرأس المعتمد بالقرون، مع فك يفتح بشكل غير طبيعي كاشفاً أربعة أنياب عملاقة وصفين من الأسنان الحادة وحلق عميق ولسان متدلٍ طويل، وجسد غير بشري غير متماثل وقفص صدري مكشوف ومخالب معقوفة.',
    dist: 3.65,
    h: 1.32,
  },
  lily: {
    name: 'ليلي (8 سنوات)',
    desc: 'شخصية طفلة ببشرة بنية دافئة وعيون داكنة وجفون ناعمة، شعر بني متوسط الطول، وبيجامة تركوازية داكنة بأزرار وخف منزلي.',
    dist: 1.7,
    h: 0.65,
  },
  ron: {
    name: 'رون',
    desc: 'يرتدي بيجامة مخططة بالأحمر والأبيض مع ياقة، شعر فوضوي، عيون لامعة ترمش، وإيماءات حديث طبيعية.',
    dist: 1.8,
    h: 0.65,
  },
  mother: {
    name: 'الأم الشاحبة',
    desc: 'شخصية نحيلة وطويلة (~202 سم) ببشرة عاجية شاحبة وعيون غائرة لا ترمش وشعر أسود كثيف وفستان قديم أصفر باهت.',
    dist: 2.7,
    h: 1.02,
  },
  doll: {
    name: 'الدمية الخزفية',
    desc: 'وجه خزفي متشقق، شعر مجعد مع فيونكة، عين زجاجية تراقب الحركة، فك مخيّط، وجرس نحاسي.',
    dist: 0.9,
    h: 0.28,
  },
};

export class CharacterPreviewController {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public currentRig: AnyCharacterRig | null = null;
  public currentKey: CharacterKey = 'redface';
  public currentAnim: CharacterAnimState = 'horror';
  public currentExpr: LilyExpression = 'neutral';
  public currentMouth: DemonMouthMode = 'closed';
  public yaw = 0.35;
  public pitch = 0.12;
  public dist = 2.7;
  private maxAnisotropy: number;

  constructor(envMap: THREE.Texture | null, maxAnisotropy: number) {
    this.maxAnisotropy = maxAnisotropy;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x141a14);
    this.scene.fog = new THREE.Fog(0x141a14, 6, 16);
    if (envMap) this.scene.environment = envMap;

    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 20);

    const keyLight = new THREE.DirectionalLight(0xfff8eb, 1.35);
    keyLight.position.set(2.5, 4, 3.5);
    keyLight.castShadow = true;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc2d4e8, 0.65);
    fillLight.position.set(-3, 2, 2);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffe0b5, 0.7);
    rimLight.position.set(0, 3, -3.5);
    this.scene.add(rimLight);

    const hemiLight = new THREE.HemisphereLight(0xd8e0d8, 0x353530, 0.85);
    this.scene.add(hemiLight);

    // Subtle low front kicker enabled only for the demon to reveal face, jaws, claws & legs
    const frontKickerLight = new THREE.PointLight(0x9ba6b2, 0, 7.0, 1.35);
    frontKickerLight.position.set(0.28, 1.15, 2.75);
    this.scene.add(frontKickerLight);

    // Extremely subtle dark-burgundy accent ONLY for selected jaw/crack reflections (never washes body red)
    const accentRedLight = new THREE.PointLight(0x611c1e, 0, 3.2, 1.6);
    accentRedLight.position.set(-1.15, 1.55, 1.35);
    this.scene.add(accentRedLight);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.25, 0.06, 36),
      new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.78 }),
    );
    floor.position.y = -0.03;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.scene.userData.previewLights = {
      keyLight,
      fillLight,
      rimLight,
      hemiLight,
      frontKickerLight,
      accentRedLight,
      floor,
    };
  }

  public select(key: CharacterKey): void {
    this.currentKey = key;
    if (this.currentRig) {
      this.scene.remove(this.currentRig.root);
      this.currentRig.dispose();
      this.currentRig = null;
    }

    if (key === 'redface') {
      this.currentRig = createMrRedFace(this.maxAnisotropy);
    } else if (key === 'lily') {
      const rig = createLily(this.maxAnisotropy);
      setLilyExpression(rig, this.currentExpr);
      this.currentRig = rig;
    } else if (key === 'ron') {
      this.currentRig = createRon(this.maxAnisotropy);
    } else if (key === 'mother') {
      this.currentRig = createPaleMother(this.maxAnisotropy);
    } else {
      this.currentRig = createTheDoll(this.maxAnisotropy);
    }

    const lights = this.scene.userData.previewLights as
      | {
          keyLight: THREE.DirectionalLight;
          fillLight: THREE.DirectionalLight;
          rimLight: THREE.DirectionalLight;
          hemiLight: THREE.HemisphereLight;
          frontKickerLight: THREE.PointLight;
          accentRedLight: THREE.PointLight;
          floor: THREE.Mesh;
        }
      | undefined;

    if (key === 'redface') {
      // Neutral cinematic lighting: reveals true deep bloody crimson hide with restrained dark shadows and subtle red rim highlights (no brown or gray-blue wash)
      this.scene.background = new THREE.Color(0x080708);
      this.scene.fog = new THREE.Fog(0x080708, 8.5, 20.0);
      if (lights) {
        lights.hemiLight.color.setHex(0xe8e4e4);
        lights.hemiLight.groundColor.setHex(0x281214);
        lights.hemiLight.intensity = 1.18;
        lights.keyLight.color.setHex(0xf8f4f2);
        lights.keyLight.intensity = 2.75;
        lights.keyLight.position.set(2.4, 3.8, 3.6);
        lights.fillLight.color.setHex(0xd8d2d2);
        lights.fillLight.intensity = 1.22;
        lights.rimLight.color.setHex(0xc8464a);
        lights.rimLight.intensity = 1.65;
        lights.frontKickerLight.color.setHex(0xf0eaea);
        lights.frontKickerLight.intensity = 0.88;
        lights.accentRedLight.color.setHex(0x8a1820);
        lights.accentRedLight.intensity = 0.28;
        lights.floor.visible = true;
      }
      this.yaw = 0.34;
      this.pitch = 0.04;
    } else {
      this.scene.background = new THREE.Color(0x141a14);
      this.scene.fog = new THREE.Fog(0x141a14, 6, 16);
      if (lights) {
        lights.hemiLight.color.setHex(0xd8e0d8);
        lights.hemiLight.groundColor.setHex(0x353530);
        lights.hemiLight.intensity = 0.85;
        lights.keyLight.color.setHex(0xfff8eb);
        lights.keyLight.intensity = 1.35;
        lights.keyLight.position.set(2.5, 4, 3.5);
        lights.fillLight.color.setHex(0xc2d4e8);
        lights.fillLight.intensity = 0.65;
        lights.rimLight.color.setHex(0xffe0b5);
        lights.rimLight.intensity = 0.7;
        lights.frontKickerLight.intensity = 0;
        lights.accentRedLight.intensity = 0;
        lights.floor.visible = true;
      }
      this.yaw = 0.35;
      this.pitch = 0.12;
    }

    this.scene.add(this.currentRig.root);
    this.dist = CHARACTER_PREVIEW_INFO[key].dist;
    this.setAnim('idle');
    if (key === 'redface') {
      this.setMouthMode('full_open');
    }
  }

  public setAnim(state: CharacterAnimState): void {
    this.currentAnim = state;
    if (this.currentRig) {
      this.currentRig.state = state;
      if (this.currentRig.type === 'redface') {
        this.currentRig.severedHead.visible = state === 'horror';
        const autoMouth: DemonMouthMode =
          state === 'horror'
            ? 'full_open'
            : state === 'walk' || state === 'interact'
              ? 'partial'
              : 'closed';
        this.currentMouth = autoMouth;
        this.currentRig.mouthMode = autoMouth;
      }
      if (state === 'interact') {
        triggerCharacterTalk(this.currentRig, 4.0);
      } else {
        this.currentRig.talkTimer = 0;
      }
    }
  }

  public setMouthMode(mode: DemonMouthMode): void {
    this.currentMouth = mode;
    if (this.currentRig && this.currentRig.type === 'redface') {
      this.currentRig.mouthMode = mode;
    }
  }

  public async exportGLB(apose: boolean): Promise<void> {
    if (this.currentRig && this.currentRig.type === 'redface') {
      await exportVillainGLB(this.currentRig, apose);
    }
  }

  public setExpression(expr: LilyExpression): void {
    this.currentExpr = expr;
    if (this.currentRig && this.currentRig.type === 'lily') {
      setLilyExpression(this.currentRig, expr);
    }
  }

  public update(dt: number, aspect: number): void {
    if (Math.abs(this.camera.aspect - aspect) > 0.001) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    const targetY = CHARACTER_PREVIEW_INFO[this.currentKey].h;
    this.camera.position.set(
      Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist,
      targetY + Math.sin(this.pitch) * this.dist,
      Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist,
    );
    this.camera.lookAt(0, targetY, 0);
    updateCharacterAnimation(this.currentRig, dt, this.camera.position);
  }

  public dispose(): void {
    if (this.currentRig) {
      this.currentRig.dispose();
      this.currentRig = null;
    }
    disposeSceneResources(this.scene);
  }
}

export interface ApartmentCallbacks {
  onSubtitle: (text: string, ms?: number) => void;
  onInspect: (payload: InspectPayload) => void;
  onPickupFlashlight: () => void;
  onGiveItem: (item: { id: string; name: string; desc: string }) => void;
  onMainBedroomDoorOpen?: () => boolean;
  onClosetInteract?: () => void;
  onPickupYellowKey?: () => void;
  onTalkToLily?: () => boolean;
}

const _lookDir = new THREE.Vector3();
const _toTV = new THREE.Vector3();

export class ApartmentSceneController {
  public scene: THREE.Scene;
  public colliders: ColliderBox[] = [];
  public doors: DoorEntry[] = [];
  public interactables: InteractableEntry[] = [];
  public lights: Record<string, THREE.PointLight> = {};
  public lightFixtures: Record<string, THREE.MeshStandardMaterial> = {};
  public hemiLight!: THREE.HemisphereLight;
  public hallwayRedEyes!: THREE.Group;
  public faceScareLight!: THREE.PointLight;
  public faceScareRimLight!: THREE.PointLight;
  public tvMat!: THREE.MeshBasicMaterial;
  public tvActive = false;
  public photoMat!: THREE.MeshStandardMaterial;
  public photoCursed = false;
  public teddyGroup!: THREE.Group;
  public teddyMoved = false;
  public redFaceRig!: RedFaceRig;
  public lilyRig!: LilyRig;
  public motherRig!: MotherRig;
  public fatherRig!: FatherRig;
  public dollRig!: DollRig;
  public ronMirrorRig!: RonRig;
  public mainBedroomDoor: DoorEntry | null = null;
  public thrownHead!: THREE.Group;
  public headBloodPool!: THREE.Mesh;
  public mirrorRT!: THREE.WebGLRenderTarget;
  public mirrorCam!: THREE.PerspectiveCamera;
  public mirrorFreezeTimer = 0;
  private mirrorUpdateTimer = 0;
  public tex!: ProceduralTextureSet;

  // Interactive Lily closet + padlock + corpse reveal + bathroom yellow key
  public closetDoorLeftPivot: THREE.Group | null = null;
  public closetDoorRightPivot: THREE.Group | null = null;
  public closetDoorLeftTarget = 0;
  public closetDoorRightTarget = 0;
  public closetPadlockGroup: THREE.Group | null = null;
  public closetRevealLight: THREE.PointLight | null = null;
  public closetBloodFloorLight: THREE.PointLight | null = null;
  public closetBloodGroup: THREE.Group | null = null;
  public closetDoorSeep: THREE.Mesh | null = null;
  public slicedMother: SlicedMotherCorpseAssembly | null = null;
  public closetSpillProgress = 0;
  public closetInteractMesh: THREE.Object3D | null = null;
  public yellowKeyGroup: THREE.Group | null = null;
  public yellowKeyLight: THREE.PointLight | null = null;
  public yellowKeyInteractMesh: THREE.Object3D | null = null;
  public dollStareCloset = false;
  public motherDeadInCloset = false;
  public motherInVision = false;
  public lilyInCinematic = false;
  public closetPadlockLocked = false;
  public closetDoorsOpen = false;
  public padlockShakeTimer = 0;

  private tvOffTex!: THREE.CanvasTexture;
  private tvDynamicTex: THREE.CanvasTexture | null = null;
  private redEyeTex: THREE.CanvasTexture | null = null;
  private closetDoorSeepTex: THREE.CanvasTexture | null = null;
  private headBloodPoolTex: THREE.CanvasTexture | null = null;
  private envMap: THREE.Texture | null;
  private maxAnisotropy: number;
  private audio: HorrorAudioEngine;
  private callbacks: ApartmentCallbacks;
  private tvFlickerTimeoutId: number | null = null;

  constructor(
    envMap: THREE.Texture | null,
    maxAnisotropy: number,
    audio: HorrorAudioEngine,
    callbacks: ApartmentCallbacks,
  ) {
    this.envMap = envMap;
    this.maxAnisotropy = maxAnisotropy;
    this.audio = audio;
    this.callbacks = callbacks;
    this.scene = new THREE.Scene();
    this.build();
  }

  public setTVScreen(mode: 'off' | 'static' | 'child', handRaise = 0): void {
    if (this.tvDynamicTex) {
      this.tvDynamicTex.dispose();
      this.tvDynamicTex = null;
    }
    if (mode === 'off') {
      this.tvMat.map = this.tvOffTex;
    } else {
      this.tvDynamicTex = createTVTexture(mode, handRaise);
      this.tvMat.map = this.tvDynamicTex;
    }
    this.tvMat.needsUpdate = true;
  }

  public build(): void {
    this.cleanupCurrent();

    this.colliders = [];
    this.doors = [];
    this.interactables = [];
    this.lights = {};
    this.lightFixtures = {};
    this.tvActive = false;
    this.photoCursed = false;
    this.teddyMoved = false;
    this.mirrorFreezeTimer = 0;
    this.dollStareCloset = false;
    this.motherDeadInCloset = false;
    this.motherInVision = false;
    this.lilyInCinematic = false;
    this.closetPadlockLocked = false;
    this.closetDoorsOpen = false;
    this.closetDoorLeftTarget = 0;
    this.closetDoorRightTarget = 0;
    this.padlockShakeTimer = 0;
    this.closetDoorLeftPivot = null;
    this.closetDoorRightPivot = null;
    this.closetPadlockGroup = null;
    this.closetRevealLight = null;
    this.closetBloodFloorLight = null;
    this.closetBloodGroup = null;
    this.closetDoorSeep = null;
    this.slicedMother = null;
    this.closetSpillProgress = 0;
    this.closetInteractMesh = null;
    this.yellowKeyGroup = null;
    this.yellowKeyLight = null;
    this.yellowKeyInteractMesh = null;

    this.tex = createApartmentTextures(this.maxAnisotropy);
    this.tvOffTex = createTVTexture('off');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060806);
    this.scene.fog = new THREE.Fog(0x060806, 8.0, 29.0);
    if (this.envMap) this.scene.environment = this.envMap;
    this.hemiLight = new THREE.HemisphereLight(0x4a5244, 0x1d1a14, 0.78);
    this.scene.add(this.hemiLight);

    // Build terrifying fog-piercing glowing crimson eyes at the far end of the dark hallway
    const eyeCanvas = document.createElement('canvas');
    eyeCanvas.width = 128;
    eyeCanvas.height = 128;
    const eg = eyeCanvas.getContext('2d')!;
    const eGrad = eg.createRadialGradient(64, 64, 2, 64, 64, 60);
    eGrad.addColorStop(0, 'rgba(255, 220, 175, 1.0)');
    eGrad.addColorStop(0.14, 'rgba(255, 42, 22, 0.98)');
    eGrad.addColorStop(0.36, 'rgba(205, 12, 10, 0.56)');
    eGrad.addColorStop(0.7, 'rgba(110, 4, 4, 0.16)');
    eGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eg.fillStyle = eGrad;
    eg.fillRect(0, 0, 128, 128);
    // Razor predatory slit pupil etched darkly in center
    eg.fillStyle = 'rgba(18, 0, 0, 0.92)';
    eg.beginPath();
    eg.ellipse(64, 64, 3.6, 15, 0, 0, Math.PI * 2);
    eg.fill();
    this.redEyeTex = new THREE.CanvasTexture(eyeCanvas);
    this.redEyeTex.colorSpace = THREE.SRGBColorSpace;

    this.hallwayRedEyes = new THREE.Group();
    this.hallwayRedEyes.position.set(0, 1.82, -22.2);
    this.hallwayRedEyes.visible = false;
    const farEyeMat = new THREE.SpriteMaterial({
      map: this.redEyeTex,
      color: 0xff2618,
      transparent: true,
      opacity: 1.0,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const farEyeL = new THREE.Sprite(farEyeMat);
    farEyeL.position.set(-0.18, 0, 0);
    farEyeL.scale.set(0.58, 0.34, 1);
    const farEyeR = new THREE.Sprite(farEyeMat);
    farEyeR.position.set(0.18, 0, 0);
    farEyeR.scale.set(0.58, 0.34, 1);
    const farEyeBackLight = new THREE.PointLight(0xd9100a, 2.2, 5.2, 1.6);
    farEyeBackLight.position.set(0, 0, 0.55);
    this.hallwayRedEyes.add(farEyeL, farEyeR, farEyeBackLight);
    this.scene.add(this.hallwayRedEyes);

    // Dedicated close-range lighting used ONLY during the face-only jumpscare
    this.faceScareLight = new THREE.PointLight(0xffe2da, 0, 3.2, 1.35);
    this.scene.add(this.faceScareLight);
    this.faceScareRimLight = new THREE.PointLight(0xff1a12, 0, 2.6, 1.5);
    this.scene.add(this.faceScareRimLight);

    const wallH = 3.3;
    const matBeige = new THREE.MeshStandardMaterial({
      map: this.tex.beigeWall,
      roughness: 0.9,
    });
    const matKitchen = new THREE.MeshStandardMaterial({
      map: this.tex.kitchenTile,
      roughness: 0.55,
    });
    const matBlue = new THREE.MeshStandardMaterial({
      map: this.tex.blueWallpaper,
      roughness: 0.88,
    });
    const matBath = new THREE.MeshStandardMaterial({
      map: this.tex.bathTile,
      roughness: 0.35,
    });
    const matWood = new THREE.MeshStandardMaterial({
      map: this.tex.woodFloor,
      roughness: 0.65,
    });
    const matDarkWood = new THREE.MeshStandardMaterial({
      map: this.tex.darkWood,
      roughness: 0.52,
    });
    const matSofa = new THREE.MeshStandardMaterial({
      map: this.tex.fabricSofa,
      roughness: 0.92,
    });
    const matChrome = new THREE.MeshStandardMaterial({
      color: 0xd0d4d8,
      metalness: 0.88,
      roughness: 0.2,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xc9a84c,
      metalness: 0.85,
      roughness: 0.25,
    });
    const matCeil = new THREE.MeshStandardMaterial({
      color: 0x454237,
      roughness: 0.95,
    });

    const addBox = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      collide = true,
      shadow = true,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (shadow) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      this.scene.add(m);
      if (collide) {
        this.colliders.push({
          minX: x - w / 2,
          maxX: x + w / 2,
          minZ: z - d / 2,
          maxZ: z + d / 2,
        });
      }
      return m;
    };

    // Full apartment footprint: X [-12.5 .. +11.0] (23.5m), Z [-24.0 .. +13.0] (37.0m)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24.5, 38.0), matWood);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-0.75, 0, -5.5);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(24.5, 38.0), matCeil);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(-0.75, wallH, -5.5);
    this.scene.add(ceil);

    // Kitchen floor (X: 1.8 .. 11.0, Z: 4.0 .. 13.0)
    const kFloor = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 9.0), matKitchen);
    kFloor.rotation.x = -Math.PI / 2;
    kFloor.position.set(6.4, 0.02, 8.5);
    kFloor.receiveShadow = true;
    this.scene.add(kFloor);

    // Bathroom floor (X: 1.8 .. 8.0, Z: -10.0 .. -4.0)
    const bFloor = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.0), matBath);
    bFloor.rotation.x = -Math.PI / 2;
    bFloor.position.set(4.9, 0.02, -7.0);
    bFloor.receiveShadow = true;
    this.scene.add(bFloor);

    // --- Outer & interior walls ---
    // South outer wall across Living Room + Kitchen (Z = +13.0)
    addBox(23.5, wallH, 0.25, matBeige, -0.75, wallH / 2, 13.0);
    // Living Room West outer wall (X = -12.5, Z: 4.0 .. 13.0)
    addBox(0.25, wallH, 9.0, matBeige, -12.5, wallH / 2, 8.5);
    // Living Room North stub connecting West wall to Lily's Bedroom (Z = 4.0, X: -12.5 .. -10.0)
    addBox(2.5, wallH, 0.25, matBeige, -11.25, wallH / 2, 4.0);

    // Kitchen outer & north walls (X: 1.8 .. 11.0, Z: 4.0 .. 13.0)
    addBox(0.25, wallH, 9.0, matKitchen, 11.0, wallH / 2, 8.5);
    addBox(9.2, wallH, 0.25, matKitchen, 6.4, wallH / 2, 4.0);
    // Living Room <-> Kitchen dividing wall (X = +1.8) with wide 2.6m archway (Z: 6.8 .. 9.4)
    addBox(0.25, wallH, 2.8, matBeige, 1.8, wallH / 2, 5.4);
    addBox(0.25, wallH, 3.6, matBeige, 1.8, wallH / 2, 11.2);
    // Archway header above Kitchen entrance
    addBox(0.28, wallH - 2.45, 2.6, matBeige, 1.8, 2.45 + (wallH - 2.45) / 2, 8.1, false);

    // --- Spacious Central Hallway (X: -1.8 .. +1.8 = 3.6m wide, Z: -24.0 .. +4.0 = 28.0m long) ---
    // West hallway wall (X = -1.8):
    //   - South of Lily's Door (Z = -1.0, gap -1.6 .. -0.4): Z: -0.4 .. +4.0
    addBox(0.25, wallH, 4.4, matBeige, -1.8, wallH / 2, 1.8);
    //   - Between Lily's Door and Main Bedroom Door (Z = -13.5, gap -14.1 .. -12.9): Z: -12.9 .. -1.6
    addBox(0.25, wallH, 11.3, matBeige, -1.8, wallH / 2, -7.25);
    //   - North of Main Bedroom Door to hallway end (Z: -24.0 .. -14.1)
    addBox(0.25, wallH, 9.9, matBeige, -1.8, wallH / 2, -19.05);

    // East hallway wall (X = +1.8):
    //   - South of Bathroom Door (Z = -7.0, gap -7.6 .. -6.4): Z: -6.4 .. +4.0
    addBox(0.25, wallH, 10.4, matBeige, 1.8, wallH / 2, -1.2);
    //   - Between Bathroom Door and Locked Storage Door (Z = -19.5, gap -20.1 .. -18.9): Z: -18.9 .. -7.6
    addBox(0.25, wallH, 11.3, matBeige, 1.8, wallH / 2, -13.25);
    //   - North of Locked Storage Door to hallway end (Z: -24.0 .. -20.1)
    addBox(0.25, wallH, 3.9, matBeige, 1.8, wallH / 2, -22.05);

    // Hallway far back wall (Z = -24.0, X: -1.8 .. +1.8)
    addBox(3.6, wallH, 0.25, matBeige, 0, wallH / 2, -24.0);

    // Lily's Bedroom walls (X: -10.0 .. -1.8, Z: -5.2 .. +4.0)
    addBox(0.25, wallH, 9.2, matBlue, -10.0, wallH / 2, -0.6);
    addBox(8.2, wallH, 0.25, matBlue, -5.9, wallH / 2, 4.0);
    addBox(8.2, wallH, 0.25, matBlue, -5.9, wallH / 2, -5.2);

    // Main Bedroom walls (X: -11.0 .. -1.8, Z: -18.0 .. -9.0)
    addBox(0.25, wallH, 9.0, matBeige, -11.0, wallH / 2, -13.5);
    addBox(9.2, wallH, 0.25, matBeige, -6.4, wallH / 2, -9.0);
    addBox(9.2, wallH, 0.25, matBeige, -6.4, wallH / 2, -18.0);

    // Bathroom walls (X: +1.8 .. +8.0, Z: -10.0 .. -4.0)
    addBox(0.25, wallH, 6.0, matBath, 8.0, wallH / 2, -7.0);
    addBox(6.2, wallH, 0.25, matBath, 4.9, wallH / 2, -4.0);
    addBox(6.2, wallH, 0.25, matBath, 4.9, wallH / 2, -10.0);

    // Door lintels/headers closing space between door top (2.38m) and ceiling (3.3m)
    const addDoorLintel = (x: number, z: number, rotY = 0) => {
      const lintelH = wallH - 2.38;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, lintelH, 1.32),
        matBeige,
      );
      m.position.set(x, 2.38 + lintelH / 2, z);
      m.rotation.y = rotY;
      this.scene.add(m);
    };

    // Well-spaced hallway doors (6.0m - 6.5m staggered spacing, zero opposing doors!)
    this.createDoor(
      -1.8,
      -1.0,
      0,
      'باب غرفة ليلي',
      false,
      matDarkWood,
      matBrass,
    );
    addDoorLintel(-1.8, -1.0, 0);

    this.createDoor(
      1.8,
      -7.0,
      Math.PI,
      'باب الحمام',
      false,
      matDarkWood,
      matBrass,
    );
    addDoorLintel(1.8, -7.0, 0);

    this.mainBedroomDoor = this.createDoor(
      -1.8,
      -13.5,
      0,
      'باب غرفة النوم الرئيسية',
      false,
      matDarkWood,
      matBrass,
      () =>
        this.callbacks.onMainBedroomDoorOpen
          ? this.callbacks.onMainBedroomDoorOpen()
          : false,
    );
    addDoorLintel(-1.8, -13.5, 0);

    this.createDoor(
      1.8,
      -19.5,
      Math.PI,
      'باب المخزن المقفل',
      true,
      matDarkWood,
      matBrass,
    );
    addDoorLintel(1.8, -19.5, 0);

    this.createDoor(
      0,
      -23.85,
      Math.PI / 2,
      'باب خزانة الممر',
      true,
      matDarkWood,
      matBrass,
    );
    addDoorLintel(0, -23.85, Math.PI / 2);

    const addRoomLight = (
      name: string,
      x: number,
      y: number,
      z: number,
      color: number,
      intensity: number,
      dist: number,
      cast = false,
    ) => {
      const l = new THREE.PointLight(color, intensity, dist);
      l.position.set(x, y, z);
      if (cast) {
        l.castShadow = true;
        l.shadow.mapSize.set(256, 256);
        l.shadow.bias = -0.002;
      }
      this.scene.add(l);
      const fixtureMat = new THREE.MeshStandardMaterial({
        color: 0xd9d2bc,
        emissive: color,
        emissiveIntensity: 0.7,
      });
      const fixture = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.27, 0.09, 12),
        fixtureMat,
      );
      fixture.position.set(x, wallH - 0.06, z);
      this.scene.add(fixture);
      this.lights[name] = l;
      this.lightFixtures[name] = fixtureMat;
    };

    addRoomLight('living', -6.2, 2.95, 8.6, 0xffd78a, 2.35, 19, true);
    addRoomLight('kitchen', 6.4, 2.95, 8.5, 0xd9e8c8, 2.2, 16, false);
    addRoomLight('hall1', 0, 2.95, 0.5, 0xffe099, 1.55, 14, false);
    addRoomLight('hall2', 0, 2.95, -9.5, 0xf2c977, 1.4, 15, false);
    addRoomLight('hall3', 0, 2.95, -19.2, 0xe8b86a, 1.25, 14, false);
    addRoomLight('lily', -5.8, 2.95, -0.6, 0xbfd4eb, 1.95, 15, false);
    addRoomLight('lilyLamp', -6.9, 0.96, -4.45, 0xffd478, 1.25, 6.5, false);
    addRoomLight('mainBed', -6.0, 2.95, -13.5, 0xd9cba3, 1.45, 15, false);
    addRoomLight('bath', 4.9, 2.95, -7.0, 0xe4edde, 1.95, 12, false);

    // --- Living Room (X: -12.5 .. 1.8, Z: 4.0 .. 13.0) ---
    addBox(
      4.8,
      0.02,
      3.4,
      new THREE.MeshStandardMaterial({ map: this.tex.rug, roughness: 0.95 }),
      -6.2,
      0.025,
      8.8,
      false,
      false,
    );
    addBox(2.9, 0.25, 1.05, matDarkWood, -6.2, 0.14, 5.7);
    addBox(2.7, 0.24, 0.92, matSofa, -6.2, 0.36, 5.75);
    addBox(2.9, 0.55, 0.24, matSofa, -6.2, 0.65, 5.3);
    addBox(0.24, 0.42, 1.05, matSofa, -7.56, 0.52, 5.7);
    addBox(0.24, 0.42, 1.05, matSofa, -4.84, 0.52, 5.7);
    const pil = addBox(
      0.46,
      0.34,
      0.15,
      new THREE.MeshStandardMaterial({ color: 0x82362c, roughness: 0.85 }),
      -7.1,
      0.58,
      5.62,
      false,
    );
    pil.rotation.z = 0.2;
    pil.rotation.x = -0.2;

    addBox(1.8, 0.06, 1.0, matDarkWood, -6.2, 0.4, 7.9);
    for (const [lx, lz] of [
      [-0.78, -0.4],
      [0.78, -0.4],
      [-0.78, 0.4],
      [0.78, 0.4],
    ]) {
      addBox(0.08, 0.38, 0.08, matDarkWood, -6.2 + lx, 0.19, 7.9 + lz, false);
    }

    const remote = addBox(
      0.18,
      0.04,
      0.07,
      new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 }),
      -6.65,
      0.45,
      7.9,
      false,
    );
    this.addInteractable(remote, 'فحص جهاز التحكم عن بُعد', () =>
      this.callbacks.onInspect({
        type: 'remote',
        desc: 'جهاز تحكم تلفاز قديم بأزرار مهترئة. غطاء البطارية مغلق بشريط لاصق.',
      }),
    );

    const mag = addBox(
      0.32,
      0.02,
      0.42,
      new THREE.MeshStandardMaterial({ color: 0x9e8c64, roughness: 0.7 }),
      -5.95,
      0.44,
      7.85,
      false,
    );
    this.addInteractable(mag, 'فحص المجلة القديمة', () =>
      this.callbacks.onInspect({
        type: 'magazine',
        desc: 'مجلة عن التربية من عام 1999. أحدهم وضع دائرة بالحبر الأحمر حول مقال بعنوان «التأديب بلا خوف».',
      }),
    );

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.045, 0.15, 14),
      new THREE.MeshStandardMaterial({
        color: 0xaec2b6,
        transparent: true,
        opacity: 0.65,
        roughness: 0.1,
      }),
    );
    glass.position.set(-5.6, 0.5, 8.05);
    this.scene.add(glass);

    addBox(1.8, 0.62, 0.72, matDarkWood, -6.2, 0.31, 12.25);
    addBox(
      0.98,
      0.74,
      0.58,
      new THREE.MeshStandardMaterial({ color: 0x202220, roughness: 0.45 }),
      -6.2,
      0.99,
      12.25,
    );
    this.tvMat = new THREE.MeshBasicMaterial({ map: this.tvOffTex });
    const tvMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.54),
      this.tvMat,
    );
    tvMesh.rotation.y = Math.PI;
    tvMesh.position.set(-6.2, 1.0, 11.95);
    this.scene.add(tvMesh);
    this.addInteractable(tvMesh, 'فحص التلفاز', () =>
      this.callbacks.onSubtitle('شاشة الزجاج لا تزال دافئة عند لمسها.'),
    );

    // Shelf & Family Photo on Living Room West wall
    addBox(1.5, 0.07, 0.38, matDarkWood, -11.95, 1.38, 8.8);
    this.photoMat = new THREE.MeshStandardMaterial({
      map: this.tex.familyPhotoNormal,
      roughness: 0.3,
    });
    const photoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.52), [
      matDarkWood,
      this.photoMat,
      matDarkWood,
      matDarkWood,
      matDarkWood,
      matDarkWood,
    ]);
    photoFrame.position.set(-12.22, 1.63, 8.8);
    this.scene.add(photoFrame);
    this.addInteractable(photoFrame, 'فحص الصورة العائلية', () => {
      if (!this.photoCursed) {
        this.callbacks.onInspect({
          type: 'photoNormal',
          desc: 'صورة عائلية التُقطت قبل صيفين. الجميع يحاولون الابتسام.',
          imageSource: this.tex.familyPhotoNormal.image as HTMLCanvasElement,
        });
      } else {
        this.callbacks.onInspect({
          type: 'photoCursed',
          desc: 'تم خدش الوجوه بعنف... وهناك شيء أحمر يقف خلفهم.',
          imageSource: this.tex.familyPhotoCursed.image as HTMLCanvasElement,
        });
      }
    });

    // Flashlight pickup on side table near TV & hallway entrance
    addBox(0.6, 0.56, 0.6, matDarkWood, -3.1, 0.28, 12.1);
    const flashPickup = new THREE.Group();
    const fBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.22, 12),
      new THREE.MeshStandardMaterial({
        color: 0xc2aa3a,
        metalness: 0.5,
        roughness: 0.4,
      }),
    );
    fBody.rotation.z = Math.PI / 2;
    const fHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.034, 0.07, 12),
      matChrome,
    );
    fHead.rotation.z = Math.PI / 2;
    fHead.position.x = 0.12;
    flashPickup.add(fBody, fHead);
    flashPickup.position.set(-3.1, 0.6, 12.1);
    this.scene.add(flashPickup);
    this.addInteractable(fBody, 'التقاط المصباح اليدوي', () => {
      flashPickup.visible = false;
      this.removeInteractable(fBody);
      this.callbacks.onPickupFlashlight();
      this.callbacks.onGiveItem({
        id: 'flashlight',
        name: 'مصباح يدوي قديم',
        desc: 'مصباح ثقيل بضوء أصفر. اضغط [F] للتشغيل والإطفاء.',
      });
      this.callbacks.onSubtitle(
        'التقطت المصباح اليدوي القديم. اضغط [F] لتشغيله.',
      );
      this.audio.playClick();
    });

    // Living Room curtains along West wall
    for (let cz = 5.4; cz <= 7.0; cz += 0.24) {
      const fold = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.1, 2.35, 8),
        new THREE.MeshStandardMaterial({ color: 0x525c42, roughness: 0.9 }),
      );
      fold.position.set(-12.3, 1.68, cz);
      this.scene.add(fold);
    }

    // --- Kitchen (X: 1.8 .. 11.0, Z: 4.0 .. 13.0) ---
    addBox(0.82, 0.86, 5.2, matDarkWood, 10.45, 0.43, 8.9);
    addBox(
      0.86,
      0.05,
      5.24,
      new THREE.MeshStandardMaterial({ color: 0xbab6a6, roughness: 0.4 }),
      10.45,
      0.88,
      8.9,
      false,
    );
    const faucet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.26, 8),
      matChrome,
    );
    faucet.position.set(10.68, 1.02, 9.4);
    this.scene.add(faucet);

    addBox(0.54, 0.96, 5.2, matDarkWood, 10.6, 2.1, 8.9);
    const cupInteractive = addBox(
      0.56,
      0.92,
      1.2,
      new THREE.MeshStandardMaterial({ color: 0x453120, roughness: 0.5 }),
      10.56,
      2.1,
      7.4,
      false,
    );
    this.addInteractable(cupInteractive, 'فحص الخزانة', () => {
      this.audio.playMetallicClatter({ x: 10.2, y: 1.9, z: 7.4 });
      this.callbacks.onSubtitle(
        'علب صدئة فارغة تقرقع في الداخل عندما تلمس الباب.',
      );
    });

    const fridge = addBox(
      0.92,
      2.05,
      0.92,
      new THREE.MeshStandardMaterial({
        color: 0x9aa191,
        roughness: 0.35,
        metalness: 0.25,
      }),
      10.35,
      1.025,
      5.1,
    );
    addBox(0.04, 0.48, 0.04, matChrome, 9.86, 1.62, 4.78, false);
    addBox(0.04, 0.58, 0.04, matChrome, 9.86, 0.98, 4.78, false);
    this.addInteractable(fridge, 'فحص الثلاجة', () =>
      this.callbacks.onSubtitle(
        'تُصدر طنيناً عالياً. المغناطيسات على الباب لا تشكّل أي كلمات مفهومة.',
      ),
    );

    addBox(1.75, 0.06, 1.15, matDarkWood, 5.8, 0.72, 8.6);
    for (const [lx, lz] of [
      [-0.78, -0.48],
      [0.78, -0.48],
      [-0.78, 0.48],
      [0.78, 0.48],
    ]) {
      addBox(0.06, 0.7, 0.06, matDarkWood, 5.8 + lx, 0.35, 8.6 + lz, false);
    }
    addBox(0.48, 0.45, 0.48, matDarkWood, 5.4, 0.225, 7.6);
    addBox(0.48, 0.45, 0.48, matDarkWood, 6.2, 0.225, 7.6);
    addBox(0.48, 0.45, 0.48, matDarkWood, 5.4, 0.225, 9.6);
    addBox(0.48, 0.45, 0.48, matDarkWood, 6.2, 0.225, 9.6);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.13, 0.03, 16),
      new THREE.MeshStandardMaterial({ color: 0xc9c5b2, roughness: 0.25 }),
    );
    plate.position.set(5.6, 0.76, 8.45);
    this.scene.add(plate);
    this.addInteractable(plate, 'فحص الأطباق المتسخة', () =>
      this.callbacks.onSubtitle(
        'عشاء بارد لم يُؤكل نصفه من الليلة الماضية. لم ينظّف أحد الطاولة.',
      ),
    );

    // --- Lily's Bedroom (X: -10.0 .. -1.8, Z: -5.2 .. +4.0) ---
    addBox(1.38, 0.38, 2.2, matDarkWood, -8.5, 0.19, -3.55);
    addBox(1.38, 0.9, 0.09, matDarkWood, -8.5, 0.56, -4.65);
    addBox(
      1.26,
      0.16,
      2.06,
      new THREE.MeshStandardMaterial({ color: 0x7b98b3, roughness: 0.85 }),
      -8.5,
      0.44,
      -3.55,
      false,
    );
    addBox(
      0.66,
      0.1,
      0.42,
      new THREE.MeshStandardMaterial({ color: 0xd9d6c8, roughness: 0.9 }),
      -8.5,
      0.55,
      -4.32,
      false,
    );
    // Hollow double-door wooden closet in Lily's bedroom (X: -9.86..-8.94, Z: 1.45..2.95)
    this.buildLilyCloset(matDarkWood, matChrome);

    const dollBox = addBox(
      0.58,
      0.34,
      0.58,
      new THREE.MeshStandardMaterial({ color: 0x91744e, roughness: 0.85 }),
      -7.6,
      0.17,
      2.95,
    );
    this.dollRig = createTheDoll(this.maxAnisotropy);
    // Starts resting on top of the bed before the wake-up mystery shift
    this.dollRig.root.position.set(-8.15, 0.52, -3.15);
    this.dollRig.root.rotation.y = Math.PI * 0.45;
    this.scene.add(this.dollRig.root);
    this.addInteractable(this.dollRig.root, 'فحص الدمية الخزفية', () => {
      if (!this.dollStareCloset) {
        this.dollRig.state = 'horror';
        triggerCharacterTalk(this.dollRig, 3.6);
      }
      this.callbacks.onInspect({
        type: 'dollBox',
        desc: this.dollStareCloset
          ? 'تحدّق الدمية مباشرة في باب الخزانة دون أن تتحرك... ألم تكن فوق السرير منذ لحظة؟'
          : 'الدمية الخزفية المصنوعة يدوياً تحدق فيك بعينها الزجاجية الواحدة. جرس نحاسي صغير يتدلى من عنقها المنحني.',
      });
    });
    this.addInteractable(dollBox, 'فحص الصندوق الكرتوني', () => {
      this.callbacks.onSubtitle('صندوق كرتوني فارغ... غطاؤه مفتوح وممزق.');
    });

    this.lilyRig = createLily(this.maxAnisotropy);
    this.lilyRig.root.position.set(-6.3, 0, -2.5);
    this.lilyRig.root.rotation.y = Math.PI * 0.42;
    this.lilyRig.root.visible = false;
    setLilyExpression(this.lilyRig, 'curious');
    this.scene.add(this.lilyRig.root);
    this.lilyInCinematic = true;

    addBox(0.54, 0.52, 0.54, matDarkWood, -6.9, 0.26, -4.45);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.19, 0.25, 14),
      new THREE.MeshStandardMaterial({
        color: 0xd6bf7e,
        emissive: 0x5c471b,
        roughness: 0.6,
      }),
    );
    lampShade.position.set(-6.9, 0.76, -4.45);
    this.scene.add(lampShade);
    this.addInteractable(lampShade, 'تشغيل/إطفاء مصباح السرير', () => {
      this.lights.lilyLamp.intensity =
        this.lights.lilyLamp.intensity > 0.1 ? 0 : 1.25;
      this.audio.playClick();
    });

    const drawing = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.62),
      new THREE.MeshStandardMaterial({
        map: this.tex.childDrawing,
        roughness: 0.8,
      }),
    );
    drawing.position.set(-4.8, 1.55, -5.06);
    this.scene.add(drawing);
    this.addInteractable(drawing, 'فحص رسمة ليلي', () =>
      this.callbacks.onInspect({
        type: 'drawing',
        desc: 'رسمت ليلي نفسها... وشخصية حمراء طويلة تقف بجانب سريرها.',
        imageSource: this.tex.childDrawing.image as HTMLCanvasElement,
      }),
    );

    this.teddyGroup = this.buildTeddyBear();
    this.teddyGroup.position.set(-8.5, 0.52, -3.95);
    this.scene.add(this.teddyGroup);
    this.addInteractable(this.teddyGroup, 'فحص الدبدوب', () =>
      this.callbacks.onSubtitle(
        this.teddyMoved
          ? 'لماذا يجلس هنا وهو يحدق في الباب...؟'
          : 'دبدوب ليلي القديم. أحد أزرار عينيه مفكوك.',
      ),
    );

    // --- Main Bedroom (X: -11.0 .. -1.8, Z: -18.0 .. -9.0) ---
    addBox(2.05, 0.45, 2.35, matDarkWood, -9.2, 0.225, -16.1);
    addBox(
      1.92,
      0.16,
      2.2,
      new THREE.MeshStandardMaterial({ color: 0x453530, roughness: 0.9 }),
      -9.2,
      0.5,
      -16.1,
      false,
    );
    addBox(0.95, 2.25, 1.75, matDarkWood, -10.35, 1.125, -10.7);
    const noteMesh = addBox(
      0.3,
      0.015,
      0.36,
      new THREE.MeshStandardMaterial({ color: 0xe3dac0, roughness: 0.8 }),
      -6.2,
      0.54,
      -17.25,
      false,
    );
    addBox(1.4, 0.52, 0.6, matDarkWood, -6.2, 0.26, -17.35);
    this.addInteractable(noteMesh, 'قراءة الورقة الممزقة', () => {
      this.callbacks.onGiveItem({
        id: 'note',
        name: 'ورقة ممزقة',
        desc: '«أبقِ ضوء الممر مضاءً بعد الساعة 11 مساءً. لا تجب على الطرق عند الخزانة.»',
      });
      this.callbacks.onInspect({
        type: 'note',
        desc: '«أبقِ ضوء الممر مضاءً بعد الساعة 11 مساءً. إذا سمعت خطوات في الخارج، ابقَ في سريرك وتظاهر بالنوم.»',
      });
    });

    this.motherRig = createPaleMother(this.maxAnisotropy);
    this.motherRig.root.position.set(-7.9, 0, -11.6);
    this.motherRig.root.rotation.y = Math.PI * 0.35;
    this.motherRig.root.visible = false;
    this.scene.add(this.motherRig.root);

    // --- Bathroom (X: +1.8 .. +8.0, Z: -10.0 .. -4.0) ---
    addBox(
      2.15,
      0.58,
      0.96,
      new THREE.MeshStandardMaterial({ color: 0xd8dcd4, roughness: 0.2 }),
      6.6,
      0.29,
      -9.3,
    );
    addBox(
      0.72,
      0.8,
      0.58,
      new THREE.MeshStandardMaterial({ color: 0xd8dcd4, roughness: 0.2 }),
      7.42,
      0.4,
      -6.4,
    );
    addBox(0.06, 0.16, 0.06, matChrome, 7.66, 0.88, -6.4, false);

    // Bright yellow key placed flush on the bathroom sink counter
    this.buildBathroomYellowKey();

    this.mirrorRT = new THREE.WebGLRenderTarget(128, 128);
    this.mirrorCam = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
    this.mirrorCam.position.set(7.78, 1.2, -6.4);
    this.mirrorCam.lookAt(4.9, 1.2, -6.4);
    const mirrorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 1.04),
      new THREE.MeshBasicMaterial({
        map: this.mirrorRT.texture,
        color: 0xc2cbc0,
      }),
    );
    mirrorMesh.rotation.y = -Math.PI / 2;
    mirrorMesh.position.set(7.86, 1.4, -6.4);
    this.scene.add(mirrorMesh);
    this.addInteractable(mirrorMesh, 'النظر في المرآة', () =>
      this.callbacks.onSubtitle(
        'زجاج المرآة ضبابي... للحظة بدا انعكاسك غريباً.',
      ),
    );

    this.ronMirrorRig = createRon(this.maxAnisotropy);
    this.ronMirrorRig.root.visible = false;
    this.scene.add(this.ronMirrorRig.root);

    // --- Hallway Clock stuck at 11:47 PM (mounted midway between Lily's & Main Bedroom doors) ---
    const clockBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.07, 20),
      matDarkWood,
    );
    clockBody.rotation.z = Math.PI / 2;
    clockBody.position.set(-1.65, 1.88, -7.0);
    this.scene.add(clockBody);

    const clockFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 20),
      new THREE.MeshStandardMaterial({
        map: this.tex.clockFace,
        roughness: 0.4,
      }),
    );
    clockFace.rotation.y = Math.PI / 2;
    clockFace.position.set(-1.61, 1.88, -7.0);
    this.scene.add(clockFace);
    this.addInteractable(clockFace, 'فحص ساعة الحائط', () =>
      this.callbacks.onSubtitle(
        'توقفت عند 11:47 مساءً، ومع ذلك لا تزال تسمع دقاتها.',
      ),
    );

    // Mr. Red Face lurking inside the Main Bedroom doorway (revealed when door opens)
    this.redFaceRig = createMrRedFace(this.maxAnisotropy);
    this.redFaceRig.root.position.set(-3.05, 0, -13.5);
    this.redFaceRig.root.rotation.y = Math.PI / 2;
    this.redFaceRig.root.visible = false;
    this.redFaceRig.state = 'horror';
    this.scene.add(this.redFaceRig.root);

    // Human Father rig used during Lily's living-room flashback POV
    this.fatherRig = createFather();
    this.fatherRig.root.visible = false;
    this.scene.add(this.fatherRig.root);

    // Standalone severed head & expanding floor blood pool for the ambush toss
    this.thrownHead = createSeveredHeadProp();
    this.thrownHead.visible = false;
    this.scene.add(this.thrownHead);

    this.headBloodPoolTex = makeOrganicBloodTexture(55913, 256, 'pool');
    this.headBloodPool = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.92),
      new THREE.MeshStandardMaterial({
        map: this.headBloodPoolTex,
        roughness: 0.09,
        metalness: 0.16,
        transparent: true,
        alphaTest: 0.02,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.headBloodPool.rotation.x = -Math.PI / 2;
    this.headBloodPool.position.set(-4.26, 0.009, -13.22);
    this.headBloodPool.scale.setScalar(0.01);
    this.headBloodPool.visible = false;
    this.scene.add(this.headBloodPool);
  }

  private buildTeddyBear(): THREE.Group {
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({
      color: 0x734e30,
      roughness: 0.9,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), fur);
    body.scale.set(1, 1.15, 0.9);
    body.position.y = 0.14;
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 12), fur);
    head.position.y = 0.32;
    g.add(head);
    for (const ex of [-0.075, 0.075]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), fur);
      ear.position.set(ex, 0.41, 0);
      g.add(ear);
      const arm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), fur);
      arm.scale.set(0.8, 1.6, 0.8);
      arm.position.set(ex * 1.6, 0.18, 0.04);
      g.add(arm);
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), fur);
      leg.scale.set(0.9, 1.5, 0.9);
      leg.position.set(ex * 1.1, 0.05, 0.09);
      leg.rotation.x = Math.PI / 2;
      g.add(leg);
    }
    const snout = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xa37c58 }),
    );
    snout.position.set(0, 0.3, 0.09);
    g.add(snout);
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x050505,
      roughness: 0.2,
    });
    const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
    e1.position.set(-0.04, 0.34, 0.095);
    g.add(e1);
    const e2 = e1.clone();
    e2.position.x = 0.04;
    g.add(e2);
    return g;
  }

  private createDoor(
    x: number,
    z: number,
    rotY: number,
    label: string,
    locked: boolean,
    matWood: THREE.Material,
    matBrass: THREE.Material,
    onOpenIntercept?: () => boolean,
  ): DoorEntry {
    const isEndWall = Math.abs(rotY - Math.PI / 2) < 0.01;
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x291c12,
      roughness: 0.6,
    });
    const halfSpan = 0.6;
    const doorH = 2.38;

    const frameGroup = new THREE.Group();
    frameGroup.position.set(x, 0, z);
    if (isEndWall) {
      frameGroup.rotation.y = Math.PI / 2;
    }
    const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, doorH + 0.04, 0.08), frameMat);
    f1.position.set(0, (doorH + 0.04) / 2, -(halfSpan + 0.04));
    const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, doorH + 0.04, 0.08), frameMat);
    f2.position.set(0, (doorH + 0.04) / 2, halfSpan + 0.04);
    frameGroup.add(f1, f2);
    this.scene.add(frameGroup);

    const pivot = new THREE.Group();
    if (isEndWall) {
      pivot.position.set(x - halfSpan, 0, z);
      pivot.rotation.y = Math.PI / 2;
    } else {
      pivot.position.set(x, 0, z - halfSpan);
      pivot.rotation.y = rotY;
    }
    const doorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, doorH, halfSpan * 2),
      matWood,
    );
    doorMesh.position.set(0, doorH / 2, halfSpan);
    doorMesh.castShadow = true;
    doorMesh.receiveShadow = true;

    const knob1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 10, 10),
      matBrass,
    );
    knob1.position.set(0.06, 1.04, halfSpan * 1.76);
    const knob2 = knob1.clone();
    knob2.position.x = -0.06;
    pivot.add(doorMesh, knob1, knob2);
    this.scene.add(pivot);

    const col: ColliderBox = isEndWall
      ? {
          minX: x - halfSpan,
          maxX: x + halfSpan,
          minZ: z - 0.15,
          maxZ: z + 0.15,
        }
      : {
          minX: x - 0.15,
          maxX: x + 0.15,
          minZ: z - halfSpan,
          maxZ: z + halfSpan,
        };
    this.colliders.push(col);

    const doorObj: DoorEntry = {
      pivot,
      mesh: doorMesh,
      isOpen: false,
      locked,
      targetRot: isEndWall ? Math.PI / 2 : rotY,
      baseRot: isEndWall ? Math.PI / 2 : rotY,
      col,
    };
    this.doors.push(doorObj);

    this.addInteractable(
      doorMesh,
      locked ? `تجربة ${label}` : `فتح ${label}`,
      () => {
        if (doorObj.locked) {
          this.audio.playClick();
          this.callbacks.onSubtitle('إنه مقفل بإحكام من الجهة الأخرى.');
          return;
        }
        const opening = !doorObj.isOpen;
        doorObj.isOpen = opening;
        doorObj.targetRot = doorObj.baseRot + (opening ? Math.PI * 0.48 : 0);
        if (opening) {
          col.minX = col.maxX = col.minZ = col.maxZ = 9999;
        } else if (isEndWall) {
          col.minX = x - halfSpan;
          col.maxX = x + halfSpan;
          col.minZ = z - 0.15;
          col.maxZ = z + 0.15;
        } else {
          col.minX = x - 0.15;
          col.maxX = x + 0.15;
          col.minZ = z - halfSpan;
          col.maxZ = z + halfSpan;
        }
        this.audio.playDoorSound(opening);
        if (opening && onOpenIntercept) {
          onOpenIntercept();
        }
      },
    );
    return doorObj;
  }

  private addInteractable(
    mesh: THREE.Object3D,
    label: string,
    onUse: () => void,
  ): void {
    this.interactables.push({ mesh, label, onUse });
  }

  private removeInteractable(mesh: THREE.Object3D): void {
    this.interactables = this.interactables.filter((i) => i.mesh !== mesh);
  }

  private buildLilyCloset(
    matDarkWood: THREE.Material,
    matChrome: THREE.Material,
  ): void {
    const matInside = new THREE.MeshStandardMaterial({
      color: 0x1a120d,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xb89644,
      metalness: 0.82,
      roughness: 0.3,
    });
    const matIron = new THREE.MeshStandardMaterial({
      color: 0x3b3e42,
      metalness: 0.85,
      roughness: 0.38,
    });
    const matPadlockBody = new THREE.MeshStandardMaterial({
      color: 0x52565c,
      metalness: 0.88,
      roughness: 0.28,
    });

    const closetGroup = new THREE.Group();
    // Back, sides, bottom floor, top crown
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.24, 1.56), matInside);
    back.position.set(-9.84, 1.12, 2.2);
    back.receiveShadow = true;
    const sideN = new THREE.Mesh(new THREE.BoxGeometry(0.94, 2.24, 0.08), matDarkWood);
    sideN.position.set(-9.4, 1.12, 1.46);
    sideN.castShadow = true;
    sideN.receiveShadow = true;
    const sideS = new THREE.Mesh(new THREE.BoxGeometry(0.94, 2.24, 0.08), matDarkWood);
    sideS.position.set(-9.4, 1.12, 2.94);
    sideS.castShadow = true;
    sideS.receiveShadow = true;
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 1.44), matInside);
    bottom.position.set(-9.4, 0.04, 2.2);
    bottom.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.09, 1.62), matDarkWood);
    top.position.set(-9.39, 2.24, 2.2);
    top.castShadow = true;
    // Hanging rod inside top of wardrobe
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1.42, 10),
      matChrome,
    );
    rod.rotation.x = Math.PI / 2;
    rod.position.set(-9.4, 1.96, 2.2);
    closetGroup.add(back, sideN, sideS, bottom, top, rod);
    this.scene.add(closetGroup);

    // Solid collider keeps player outside the closet box while clearly seeing inside
    this.colliders.push({
      minX: -9.9,
      maxX: -8.9,
      minZ: 1.42,
      maxZ: 2.98,
    });

    // Double hinged doors at front X = -8.94
    const doorGeo = new THREE.BoxGeometry(0.055, 2.12, 0.695);
    const leftPivot = new THREE.Group();
    leftPivot.position.set(-8.94, 0, 1.505);
    const doorL = new THREE.Mesh(doorGeo, matDarkWood);
    doorL.position.set(0, 1.14, 0.348);
    doorL.castShadow = true;
    doorL.receiveShadow = true;
    const panelL = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 1.72, 0.48),
      matInside,
    );
    panelL.position.set(0.026, 1.14, 0.35);
    const knobL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), matBrass);
    knobL.position.set(0.06, 1.06, 0.62);
    leftPivot.add(doorL, panelL, knobL);
    this.scene.add(leftPivot);
    this.closetDoorLeftPivot = leftPivot;

    const rightPivot = new THREE.Group();
    rightPivot.position.set(-8.94, 0, 2.895);
    const doorR = new THREE.Mesh(doorGeo, matDarkWood);
    doorR.position.set(0, 1.14, -0.348);
    doorR.castShadow = true;
    doorR.receiveShadow = true;
    const panelR = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 1.72, 0.48),
      matInside,
    );
    panelR.position.set(0.026, 1.14, -0.35);
    const knobR = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), matBrass);
    knobR.position.set(0.06, 1.06, -0.62);
    rightPivot.add(doorR, panelR, knobR);
    this.scene.add(rightPivot);
    this.closetDoorRightPivot = rightPivot;

    // Heavy iron hasp, chain loops & padlock across both doors (appears after Lily pushes player)
    const lockGrp = new THREE.Group();
    lockGrp.position.set(-8.86, 1.06, 2.2);
    const chainBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.045, 0.28),
      matIron,
    );
    chainBar.position.set(-0.01, 0.035, 0);
    const chainRingL = new THREE.Mesh(
      new THREE.TorusGeometry(0.038, 0.008, 8, 14),
      matIron,
    );
    chainRingL.position.set(-0.01, 0.02, -0.09);
    chainRingL.rotation.y = Math.PI / 2;
    const chainRingR = chainRingL.clone();
    chainRingR.position.z = 0.09;
    const shackle = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.011, 10, 18, Math.PI),
      matChrome,
    );
    shackle.position.set(0.022, 0.005, 0);
    shackle.rotation.y = Math.PI / 2;
    const lockBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.135, 0.115),
      matPadlockBody,
    );
    lockBody.position.set(0.024, -0.06, 0);
    const lockPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12),
      matBrass,
    );
    lockPlate.rotation.z = Math.PI / 2;
    lockPlate.position.set(0.049, -0.065, 0);
    const keyhole = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.024, 0.007),
      new THREE.MeshBasicMaterial({ color: 0x050505 }),
    );
    keyhole.position.set(0.055, -0.065, 0);
    lockGrp.add(chainBar, chainRingL, chainRingR, shackle, lockBody, lockPlate, keyhole);
    lockGrp.visible = false;
    this.scene.add(lockGrp);
    this.closetPadlockGroup = lockGrp;

    // Gruesome sliced REAL Pale Mother corpse + organic blood pools & wall/door splatters
    const sliced = buildSlicedMotherCorpse(this.maxAnisotropy);
    this.slicedMother = sliced;
    this.scene.add(sliced.corpseGroup);
    this.scene.add(sliced.bloodGroup);
    leftPivot.add(sliced.doorBloodL);
    rightPivot.add(sliced.doorBloodR);
    this.closetBloodGroup = sliced.bloodGroup;

    // Organic dark crimson blood seep oozing beneath the locked closet crack before reveal
    this.closetDoorSeepTex = makeOrganicBloodTexture(88123, 256, 'seep');
    const seep = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 1.38),
      new THREE.MeshStandardMaterial({
        map: this.closetDoorSeepTex,
        roughness: 0.08,
        metalness: 0.16,
        transparent: true,
        alphaTest: 0.02,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    seep.rotation.x = -Math.PI / 2;
    seep.position.set(-8.66, 0.009, 2.22);
    seep.visible = false;
    this.scene.add(seep);
    this.closetDoorSeep = seep;

    // Dual eerie reveal lighting: cool-pale overhead + warm-crimson bounce off the blood pool
    const revLight = new THREE.PointLight(0xead6cf, 0, 5.2, 1.6);
    revLight.position.set(-8.25, 1.72, 2.15);
    this.scene.add(revLight);
    this.closetRevealLight = revLight;

    const bloodBounce = new THREE.PointLight(0xb81a18, 0, 3.8, 1.8);
    bloodBounce.position.set(-8.12, 0.42, 2.2);
    this.scene.add(bloodBounce);
    this.closetBloodFloorLight = bloodBounce;

    // Invisible slightly forward raycast proxy so pressing E on the closed closet is effortless
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.15, 1.48),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    proxy.position.set(-8.86, 1.12, 2.2);
    this.scene.add(proxy);
    this.closetInteractMesh = proxy;
    this.addInteractable(proxy, 'فتح الخزانة', () => {
      if (this.callbacks.onClosetInteract) {
        this.callbacks.onClosetInteract();
      }
    });
  }

  private buildBathroomYellowKey(): void {
    const keyGrp = new THREE.Group();
    const keyMat = new THREE.MeshStandardMaterial({
      color: 0xffd024,
      emissive: 0x7a5700,
      emissiveIntensity: 0.68,
      roughness: 0.22,
      metalness: 0.72,
    });
    const bowOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.013, 10, 20),
      keyMat,
    );
    bowOuter.rotation.x = Math.PI / 2;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 0.022, 12),
      keyMat,
    );
    collar.rotation.z = Math.PI / 2;
    collar.position.set(0.06, 0, 0);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.165, 10),
      keyMat,
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.14, 0, 0);
    const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.044), keyMat);
    tooth1.position.set(0.195, 0, 0.024);
    const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.032), keyMat);
    tooth2.position.set(0.16, 0, 0.019);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.018), keyMat);
    tip.position.set(0.222, 0, 0.004);
    keyGrp.add(bowOuter, collar, shaft, tooth1, tooth2, tip);

    // Starts hidden until the Demon drops it onto the bathroom floor during the key vision
    keyGrp.position.set(5.15, 0.032, -7.45);
    keyGrp.rotation.y = Math.PI * 0.24;
    keyGrp.visible = false;
    this.scene.add(keyGrp);
    this.yellowKeyGroup = keyGrp;

    const keyLight = new THREE.PointLight(0xffdd4a, 0, 3.0, 1.7);
    keyLight.position.set(5.15, 0.24, -7.45);
    this.scene.add(keyLight);
    this.yellowKeyLight = keyLight;

    const hitProxy = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.28, 0.54),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitProxy.position.set(5.15, 0.08, -7.45);
    this.scene.add(hitProxy);
    this.yellowKeyInteractMesh = hitProxy;
  }

  public setClosetPromptLabel(label: string): void {
    const entry = this.interactables.find(
      (i) => i.mesh === this.closetInteractMesh,
    );
    if (entry) entry.label = label;
  }

  public setDollStaringAtCloset(enabled: boolean): void {
    this.dollStareCloset = enabled;
    if (!this.dollRig) return;
    if (enabled) {
      // Positioned visibly beside the closet front, leaving the center clear for Lily's confrontation
      this.dollRig.root.position.set(-7.62, 0.0, 1.25);
      const dx = -9.05 - this.dollRig.root.position.x;
      const dz = 2.2 - this.dollRig.root.position.z;
      this.dollRig.root.rotation.set(0, Math.atan2(dx, dz), 0);
      this.dollRig.state = 'idle';
      this.dollRig.head.rotation.set(0.08, 0, -0.06);
      this.dollRig.glassEyePivot.rotation.set(0, 0, 0);
      this.dollRig.spine.rotation.set(0.04, 0, 0);
      this.dollRig.armL.sh.rotation.set(-0.08, 0, -0.14);
      this.dollRig.armR.sh.rotation.set(-0.08, 0, 0.14);
    }
  }

  public setClosetPadlocked(locked: boolean): void {
    this.closetPadlockLocked = locked;
    if (this.closetPadlockGroup) {
      this.closetPadlockGroup.visible = locked;
    }
    if (locked) {
      this.setClosetPromptLabel('فتح قفل الخزانة');
    } else if (!this.closetDoorsOpen) {
      this.setClosetPromptLabel('فتح الخزانة');
    }
  }

  public hideYellowKey(): void {
    if (this.yellowKeyGroup) this.yellowKeyGroup.visible = false;
    if (this.yellowKeyLight) this.yellowKeyLight.intensity = 0;
    if (this.yellowKeyInteractMesh) {
      this.removeInteractable(this.yellowKeyInteractMesh);
    }
  }

  public setYellowKeyTransform(
    x: number,
    y: number,
    z: number,
    rotX: number,
    rotY: number,
    rotZ: number,
    visible: boolean,
  ): void {
    if (this.yellowKeyGroup) {
      this.yellowKeyGroup.position.set(x, y, z);
      this.yellowKeyGroup.rotation.set(rotX, rotY, rotZ);
      this.yellowKeyGroup.visible = visible;
    }
    if (this.yellowKeyLight) {
      this.yellowKeyLight.position.set(x, y + 0.24, z);
      this.yellowKeyLight.intensity = visible ? 1.15 : 0;
    }
  }

  public enableYellowKeyAtFloor(x: number, y: number, z: number): void {
    this.setYellowKeyTransform(x, y, z, 0, Math.PI * 0.24, 0, true);
    if (this.yellowKeyInteractMesh) {
      this.yellowKeyInteractMesh.position.set(x + 0.08, y + 0.08, z);
      this.removeInteractable(this.yellowKeyInteractMesh);
      this.addInteractable(this.yellowKeyInteractMesh, 'أخذ المفتاح الأصفر', () => {
        if (this.callbacks.onPickupYellowKey) {
          this.callbacks.onPickupYellowKey();
        }
      });
    }
  }

  public setMotherCorpseInCloset(enabled: boolean): void {
    this.motherDeadInCloset = enabled;
    if (!this.motherRig) return;
    if (enabled) {
      // Hide intact standing mother in main bedroom & remove her interaction
      this.removeInteractable(this.motherRig.root);
      this.motherRig.root.visible = false;
      // Show subtle dark blood seep under the locked closet crack until doors swing open
      if (this.closetDoorSeep && !this.closetDoorsOpen) {
        this.closetDoorSeep.visible = true;
      }
      if (this.closetDoorsOpen && this.slicedMother) {
        this.slicedMother.corpseGroup.visible = true;
        this.slicedMother.bloodGroup.visible = true;
        this.slicedMother.doorBloodL.visible = true;
        this.slicedMother.doorBloodR.visible = true;
      }
    }
  }

  public openClosetReveal(instant = false): void {
    this.closetDoorsOpen = true;
    this.closetPadlockLocked = false;
    if (this.closetPadlockGroup) this.closetPadlockGroup.visible = false;
    if (this.closetDoorSeep) this.closetDoorSeep.visible = false;
    // Swing both double doors wide outward toward the room (+X)
    this.closetDoorLeftTarget = 1.92;
    this.closetDoorRightTarget = -1.92;
    if (this.slicedMother) {
      this.slicedMother.corpseGroup.visible = true;
      this.slicedMother.bloodGroup.visible = true;
      this.slicedMother.doorBloodL.visible = true;
      this.slicedMother.doorBloodR.visible = true;
      if (instant) {
        this.closetSpillProgress = 1;
        this.slicedMother.spillOutGroup.position.set(0.24, 0, 0);
        this.slicedMother.spillOutGroup.rotation.set(0, 0.04, -0.02);
      } else {
        this.closetSpillProgress = 0;
        this.slicedMother.spillOutGroup.position.set(-0.35, 0, 0);
        this.slicedMother.spillOutGroup.rotation.set(0, 0, 0);
      }
      this.slicedMother.updateClippingPlanes();
    }
    if (instant) {
      if (this.closetDoorLeftPivot) {
        this.closetDoorLeftPivot.rotation.y = this.closetDoorLeftTarget;
      }
      if (this.closetDoorRightPivot) {
        this.closetDoorRightPivot.rotation.y = this.closetDoorRightTarget;
      }
    }
    if (this.closetRevealLight) this.closetRevealLight.intensity = 3.2;
    if (this.closetBloodFloorLight) this.closetBloodFloorLight.intensity = 1.6;
    if (this.closetInteractMesh) {
      this.removeInteractable(this.closetInteractMesh);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
  ): void {
    for (const d of this.doors) {
      d.pivot.rotation.y += (d.targetRot - d.pivot.rotation.y) * Math.min(1, dt * 8);
    }
    if (this.closetDoorLeftPivot) {
      this.closetDoorLeftPivot.rotation.y +=
        (this.closetDoorLeftTarget - this.closetDoorLeftPivot.rotation.y) *
        Math.min(1, dt * 5.2);
    }
    if (this.closetDoorRightPivot) {
      this.closetDoorRightPivot.rotation.y +=
        (this.closetDoorRightTarget - this.closetDoorRightPivot.rotation.y) *
        Math.min(1, dt * 5.2);
    }
    // Eerie gravity spill-out: upper sliced torso, reaching arm & severed head slide outward past doors
    if (
      this.closetDoorsOpen &&
      this.slicedMother &&
      this.closetSpillProgress < 1
    ) {
      this.closetSpillProgress = Math.min(1, this.closetSpillProgress + dt * 0.92);
      const ease = 1 - Math.pow(1 - this.closetSpillProgress, 3);
      this.slicedMother.spillOutGroup.position.x = -0.35 + ease * 0.59;
      this.slicedMother.spillOutGroup.rotation.y = ease * 0.04;
      this.slicedMother.spillOutGroup.rotation.z = -ease * 0.02;
      this.slicedMother.updateClippingPlanes();
    }
    if (this.padlockShakeTimer > 0 && this.closetPadlockGroup) {
      this.padlockShakeTimer = Math.max(0, this.padlockShakeTimer - dt);
      this.closetPadlockGroup.rotation.z =
        Math.sin(this.padlockShakeTimer * 55) * 0.14 * (this.padlockShakeTimer / 0.35);
      if (this.padlockShakeTimer === 0) this.closetPadlockGroup.rotation.z = 0;
    }

    if (!this.lilyInCinematic && this.lilyRig.root.visible) {
      updateCharacterAnimation(this.lilyRig, dt, camera.position);
    }
    if (!this.dollStareCloset) {
      updateCharacterAnimation(this.dollRig, dt, camera.position);
    } else {
      // Unnerving rigid stare locked directly on the closet doors
      this.dollRig.head.rotation.x = 0.08 + Math.sin(performance.now() * 0.0012) * 0.015;
    }
    if (!this.motherDeadInCloset && !this.motherInVision && this.motherRig.root.visible) {
      updateCharacterAnimation(this.motherRig, dt, camera.position);
    }
    if (this.redFaceRig.root.visible) {
      updateCharacterAnimation(this.redFaceRig, dt, camera.position);
    }

    if (!this.tvActive && Math.random() < 0.006) {
      camera.getWorldDirection(_lookDir);
      _toTV.set(-6.2 - playerPos.x, 0, 11.95 - playerPos.z).normalize();
      if (_lookDir.dot(_toTV) < 0.5) {
        this.setTVScreen('static');
        this.audio.playStaticBurst(0.2, 0.04, { x: -6.2, y: 1.0, z: 11.95 });
        if (this.tvFlickerTimeoutId !== null) {
          window.clearTimeout(this.tvFlickerTimeoutId);
        }
        this.tvFlickerTimeoutId = window.setTimeout(() => {
          this.tvFlickerTimeoutId = null;
          if (!this.tvActive) this.setTVScreen('off');
        }, 350);
      }
    }

    if (
      playerPos.x > 1.8 &&
      playerPos.z < -4.0 &&
      playerPos.z > -10.0 &&
      !this.motherInVision &&
      !this.redFaceRig.root.visible
    ) {
      if (this.mirrorFreezeTimer > 0) {
        this.mirrorFreezeTimer -= dt;
      } else {
        this.mirrorUpdateTimer -= dt;
        if (this.mirrorUpdateTimer <= 0) {
          this.mirrorUpdateTimer = 0.14;
          this.ronMirrorRig.root.position.set(playerPos.x, 0, playerPos.z);
          this.ronMirrorRig.root.rotation.y = playerYaw + Math.PI;
          if (Math.random() < 0.02) this.mirrorFreezeTimer = 0.45;
          this.ronMirrorRig.root.visible = true;
          const prevTarget = renderer.getRenderTarget();
          renderer.setRenderTarget(this.mirrorRT);
          renderer.render(this.scene, this.mirrorCam);
          renderer.setRenderTarget(prevTarget);
          this.ronMirrorRig.root.visible = false;
        }
      }
    }
  }

  private cleanupCurrent(): void {
    if (this.tvFlickerTimeoutId !== null) {
      window.clearTimeout(this.tvFlickerTimeoutId);
      this.tvFlickerTimeoutId = null;
    }
    if (this.mirrorRT) {
      this.mirrorRT.dispose();
    }
    if (this.tvOffTex) this.tvOffTex.dispose();
    if (this.tvDynamicTex) {
      this.tvDynamicTex.dispose();
      this.tvDynamicTex = null;
    }
    if (this.redEyeTex) {
      this.redEyeTex.dispose();
      this.redEyeTex = null;
    }
    if (this.closetDoorSeepTex) {
      this.closetDoorSeepTex.dispose();
      this.closetDoorSeepTex = null;
    }
    if (this.headBloodPoolTex) {
      this.headBloodPoolTex.dispose();
      this.headBloodPoolTex = null;
    }
    if (this.redFaceRig) this.redFaceRig.dispose();
    if (this.lilyRig) this.lilyRig.dispose();
    if (this.motherRig) this.motherRig.dispose();
    if (this.fatherRig) this.fatherRig.dispose();
    if (this.slicedMother) {
      this.slicedMother.dispose();
      this.slicedMother = null;
    }
    if (this.dollRig) this.dollRig.dispose();
    if (this.ronMirrorRig) this.ronMirrorRig.dispose();
    if (this.tex) this.tex.dispose();
    disposeSceneResources(this.scene);
  }

  public dispose(): void {
    this.cleanupCurrent();
  }
}
