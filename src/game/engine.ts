import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HorrorAudioEngine } from './audio';
import { setLilyExpression, triggerCharacterTalk } from './characters';
import {
  ApartmentSceneController,
  CharacterPreviewController,
  MainMenuSceneController,
} from './scenes';
import {
  createDefaultSettings,
  loadSaveState,
  loadSettings,
  persistSaveState,
  saveSettings,
} from './settings';
import type {
  CharacterAnimState,
  CharacterKey,
  DemonMouthMode,
  GameMode,
  GameSettings,
  HorrorEventsState,
  InspectPayload,
  InteractableEntry,
  InventoryItem,
  LilyExpression,
  SaveState,
  UISnapshot,
} from './types';

// Pre-allocated vectors for zero-GC updates
const _desired = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _ndcCenter = new THREE.Vector2(0, 0);

function isSoftwareGlContext(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createSafeRenderer(container: HTMLElement): {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer | null;
} {
  const baseAttrs: WebGLContextAttributes = {
    alpha: false,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: false,
    failIfMajorPerformanceCaveat: false,
    powerPreference: 'default',
  };

  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.style.width = '100%';
    c.style.height = '100%';
    c.style.display = 'block';
    c.setAttribute('aria-label', '3D Game Viewport');
    return c;
  };

  // Pre-acquire a valid context *before* constructing THREE.WebGLRenderer so
  // Three.js skips its internal getContext() call and never logs
  // webglcontextcreationerror console errors on legacy GPUs (e.g. Intel D3D9Ex).
  const attempts: ReadonlyArray<{
    id: 'webgl2' | 'webgl' | 'experimental-webgl';
    antialias: boolean;
  }> = [
    { id: 'webgl2', antialias: true },
    { id: 'webgl2', antialias: false },
    { id: 'webgl', antialias: false },
    { id: 'experimental-webgl', antialias: false },
  ];

  const suppressCreationError = (e: Event) => {
    e.preventDefault();
  };

  for (const attempt of attempts) {
    const canvas = makeCanvas();
    let ctx: WebGLRenderingContext | WebGL2RenderingContext | null = null;

    canvas.addEventListener('webglcontextcreationerror', suppressCreationError);
    try {
      ctx = canvas.getContext(attempt.id, {
        ...baseAttrs,
        antialias: attempt.antialias,
      }) as WebGLRenderingContext | WebGL2RenderingContext | null;
    } catch {
      ctx = null;
    } finally {
      canvas.removeEventListener(
        'webglcontextcreationerror',
        suppressCreationError,
      );
    }

    if (!ctx || ctx.isContextLost()) {
      continue;
    }

    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        context: ctx,
        antialias: attempt.antialias,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      });
      container.appendChild(canvas);
      return { canvas, renderer };
    } catch {
      // Try next fallback candidate
    }
  }

  return { canvas: makeCanvas(), renderer: null };
}

export class GameEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private isSoftwareGl = false;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private audio: HorrorAudioEngine;
  private menuScene: MainMenuSceneController | null = null;
  private previewScene: CharacterPreviewController | null = null;
  private apartmentScene: ApartmentSceneController | null = null;

  private playerCamera: THREE.PerspectiveCamera | null = null;
  private flashlight: THREE.SpotLight | null = null;
  private playerHand: THREE.Group | null = null;
  private playerHandWound: THREE.Mesh | null = null;
  private playerPos = new THREE.Vector3(-4.8, 1.15, 8.8);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI * 0.22;
  private playerPitch = 0;
  private hasFlashlight = false;
  private flashlightOn = false;
  private crouching = false;
  private bobPhase = 0;
  private stepTimer = 0;
  private inventory: InventoryItem[] = [];
  private activeTarget: InteractableEntry | null = null;
  private raycaster = new THREE.Raycaster();

  private eventsDone: HorrorEventsState = {
    tv: false,
    kitchenSteps: false,
    hallRed: false,
    teddyMoved: false,
    mainBedAmbush: false,
    closetQuestStage: 'none',
    bathroomVisionDone: false,
  };
  private clockTickTimer = 0;
  private ambientEventTimer = 7;

  // Main Bedroom Door ambush cinematic state
  private ambushActive = false;
  private ambushTime = 0;
  private ambushFlags = {
    grabSfx: false,
    roarSfx: false,
    biteSfx: false,
    biteSub: false,
    slamSfx: false,
    hurlSfx: false,
    headThrown: false,
    headBounce1: false,
    headBounce2: false,
    headTwitch: false,
    headSub: false,
    hb1: false,
    hb2: false,
    wakeReset: false,
    wakeSub1: false,
    wakeSub2: false,
  };
  private ambushStartPos = new THREE.Vector3();
  // Hallway bathroom blackout -> red eyes -> vanish -> blackness -> face-only swallow -> dream wake-up
  private hallNightmareActive = false;
  private hallNightmareTime = 0;
  private hallNightmareFlags = {
    off1Sfx: false,
    on1Sfx: false,
    off2Sfx: false,
    faceRevealSfx: false,
    biteSfx: false,
    hb1: false,
    hb2: false,
    wakeReset: false,
    wakeSub1: false,
    wakeSub2: false,
  };
  private hallStartPos = new THREE.Vector3();
  private hallStartYaw = 0;
  private hallStartPitch = 0;
  private savedFlashlightOn = false;
  private savedLightIntensities: Record<string, number> = {};
  private savedFixtureEmissive: Record<string, number> = {};
  private savedHemiIntensity = 0.78;
  private savedDemonVisibility: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  private faceWorldTmp = new THREE.Vector3();
  private blackout = 0;
  private chokeVignette = 0;
  private horrorFlash = 0;
  private glitchAmount = 0;
  private povLabel: string | null = null;
  private lastOverlayEmit = 0;

  // Lily closet confrontation, panting, push-down blackout & padlock quest cinematic
  private lilyClosetActive = false;
  private lilyClosetTime = 0;
  private lilyClosetFlags = {
    step1: false,
    step2: false,
    step3: false,
    lilyLine1: false,
    pant1: false,
    playerQ1: false,
    lilyLine2: false,
    pant2: false,
    playerQ2: false,
    pushSfx: false,
    hb1: false,
    wakeSetup: false,
    wakeSub1: false,
    wakeSub2: false,
  };
  private lilyStartPos = new THREE.Vector3();
  private lilyTargetPos = new THREE.Vector3();
  private closetPlayerStartPos = new THREE.Vector3();
  private closetPushEndPos = new THREE.Vector3();

  // Bathroom key-retrieval vision: Demon lifts struggling mother -> stares at player -> vanishes -> drops key
  private bathroomVisionActive = false;
  private bathroomVisionTime = 0;
  private bathroomVisionFlags = {
    gaspSfx: false,
    turnSfx: false,
    vanishDone: false,
    keyClinkSfx: false,
    keySub: false,
  };
  private bathPlayerStartPos = new THREE.Vector3();
  private bathPlayerStartYaw = 0;
  private bathPlayerStartPitch = 0;
  private bathDemonPos = new THREE.Vector3(5.45, 0, -7.65);
  private bathDemonBaseYaw = -0.58;

  // Closet corpse reveal -> kneeling & loud crying (6.9s) -> Lily behind doorway -> glitch to Lily's POV flashback
  private closetFlashbackActive = false;
  private closetFlashbackTime = 0;
  private closetFlashbackFlags = {
    cryStarted: false,
    crySub2: false,
    lilyShow: false,
    lilyLine1: false,
    playerQ1: false,
    lilyLine2: false,
    playerQ2: false,
    glitchIn: false,
    povReady: false,
    fatherStep1: false,
    fatherStep2: false,
    fatherStep3: false,
    fatherLine1: false,
    motherLine1: false,
    slapSfx: false,
    fatherLine2: false,
    motherLine2: false,
    roarSfx: false,
    hbTransform: false,
    glitchOut: false,
    returned: false,
    endSub: false,
  };
  private fbPlayerPos = new THREE.Vector3();
  private fbSavedLivingColor = 0xffd78a;
  private fbSavedLivingIntensity = 2.35;
  private fbSavedHemi = 0.78;
  private fbDemonBasePos = new THREE.Vector3(-6.66, 0, 9.14);
  private slapRecoilTime = -1;
  private lilyTurnTime = -1;
  private bathKeyDropPos = new THREE.Vector3(5.15, 2.2, -7.45);
  private bathKeyStartY = 2.2;
  private bathHandWorldTmp = new THREE.Vector3();
  private bathNeckTmp = new THREE.Vector3();
  private savedLeftHandPose: Array<{
    obj: THREE.Object3D;
    rx: number;
    ry: number;
    rz: number;
  }> = [];

  private mode: GameMode = 'menu';
  private settings: GameSettings;
  private keys: Record<string, boolean> = {};
  private pointerLocked = false;
  private wasPointerLocked = false;
  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private currentRoom = 'غرفة المعيشة';
  private subtitle: string | null = null;
  private subtitleTimer: number | null = null;
  private awaitingSpace = false;
  private spaceAdvanceCallback: (() => void) | null = null;
  private menuWhisper = '';
  private whisperTimer: number | null = null;
  private inspectPayload: InspectPayload | null = null;
  private webglLost = false;
  private inventoryOpen = false;
  private rebindingActive = false;

  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;
  private timers: number[] = [];
  private flickIntervalId: number | null = null;
  private onSnapshot: (snap: UISnapshot) => void;
  private lastHudEmit = 0;

  constructor(container: HTMLElement, onSnapshot: (snap: UISnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.settings = loadSettings();
    this.audio = new HorrorAudioEngine(() => this.settings);

    const { canvas, renderer } = createSafeRenderer(this.container);
    this.canvas = canvas;
    this.renderer = renderer;

    if (!this.renderer) {
      this.webglLost = true;
      this.emitSnapshot();
      return;
    }

    const gl = this.renderer.getContext();
    this.isSoftwareGl = isSoftwareGlContext(gl);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.settings.brightness;
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && this.settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Render static shadow maps once per scene build instead of 6 full passes every frame
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    // Required so WebGL clipping planes cleanly slice the real Pale Mother corpse meshes
    this.renderer.localClippingEnabled = true;

    const maxAnisotropy = Math.min(
      8,
      this.renderer.capabilities.getMaxAnisotropy() || 1,
    );

    let envTexture: THREE.Texture | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      envTexture = this.envRT.texture;
      pmrem.dispose();
    } catch {
      this.envRT = null;
      envTexture = null;
    }

    this.menuScene = new MainMenuSceneController(
      envTexture,
      maxAnisotropy,
      this.audio,
      () => this.settings,
      (text) => this.showMenuWhisper(text),
    );

    this.previewScene = new CharacterPreviewController(
      envTexture,
      maxAnisotropy,
    );

    this.apartmentScene = new ApartmentSceneController(
      envTexture,
      maxAnisotropy,
      this.audio,
      {
        onSubtitle: (text, ms) => this.showSubtitle(text, ms),
        onInspect: (payload) => this.openInspect(payload),
        onPickupFlashlight: () => {
          this.hasFlashlight = true;
          this.emitSnapshot();
        },
        onGiveItem: (item) => this.giveItem(item),
        onMainBedroomDoorOpen: () => this.triggerMainBedroomAmbush(),
        onClosetInteract: () => this.handleClosetInteract(),
        onPickupYellowKey: () => this.handlePickupYellowKey(),
        onTalkToLily: () => this.handleTalkToLily(),
      },
    );

    this.playerCamera = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 55);
    this.playerCamera.rotation.order = 'YXZ';
    this.flashlight = new THREE.SpotLight(0xffe9a8, 0, 19, Math.PI / 5, 0.45, 1.4);
    this.flashlight.position.set(0.12, -0.1, 0);
    this.flashlight.target.position.set(0, -0.05, -5);
    this.playerCamera.add(this.flashlight);
    this.playerCamera.add(this.flashlight.target);

    // First-person defensive hand raised during Mr. Red Face's grab & bite
    const handGroup = new THREE.Group();
    const handSkin = new THREE.MeshStandardMaterial({
      color: 0xd0a888,
      roughness: 0.56,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x26323a,
      roughness: 0.85,
    });
    const armSeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, 0.34, 10),
      sleeveMat,
    );
    armSeg.rotation.x = Math.PI * 0.48;
    armSeg.position.set(0, -0.02, 0.22);
    handGroup.add(armSeg);
    const palm = new THREE.Mesh(
      new THREE.BoxGeometry(0.088, 0.032, 0.095),
      handSkin,
    );
    palm.position.set(0, 0, 0.02);
    handGroup.add(palm);
    for (let fi = -1.5; fi <= 1.5; fi += 1) {
      const f = new THREE.Mesh(
        new THREE.BoxGeometry(0.017, 0.018, 0.072),
        handSkin,
      );
      f.position.set(fi * 0.021, 0.01, -0.052);
      f.rotation.x = -0.35;
      handGroup.add(f);
    }
    const thumb = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.019, 0.055),
      handSkin,
    );
    thumb.position.set(-0.052, 0.008, 0.012);
    thumb.rotation.set(-0.2, 0.55, 0);
    handGroup.add(thumb);

    const wound = new THREE.Mesh(
      new THREE.SphereGeometry(0.046, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0x7c0406,
        emissive: 0x2c0102,
        roughness: 0.14,
        metalness: 0.14,
      }),
    );
    wound.scale.set(1.22, 0.48, 1.05);
    wound.position.set(0, 0.016, 0.018);
    wound.visible = false;
    handGroup.add(wound);

    handGroup.visible = false;
    this.playerHand = handGroup;
    this.playerHandWound = wound;
    this.playerCamera.add(handGroup);

    this.apartmentScene.scene.add(this.playerCamera);

    this.applyRendererSettings();
    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.menuScene.scene, this.menuScene.camera);
      } catch {
        // Ignore shader pre-compile issues on legacy drivers
      }
    }

    this.bindEvents();
    this.emitSnapshot();
    this.startLoop();
  }

  private scheduleTimeout(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers = this.timers.filter((t) => t !== id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.push(id);
  }

  private clearHorrorTimers(): void {
    this.timers.forEach((id) => window.clearTimeout(id));
    this.timers = [];
    if (this.flickIntervalId !== null) {
      window.clearInterval(this.flickIntervalId);
      this.flickIntervalId = null;
    }
    this.awaitingSpace = false;
    this.spaceAdvanceCallback = null;
  }

  public getSnapshot(): UISnapshot {
    return {
      mode: this.mode,
      room: this.currentRoom,
      flashlightLabel: this.hasFlashlight
        ? this.flashlightOn
          ? 'تشغيل [F]'
          : 'إيقاف [F]'
        : 'غير متوفر',
      objective: this.getCurrentObjective(),
      interactPrompt:
        this.mode === 'playing' &&
        !this.ambushActive &&
        !this.hallNightmareActive &&
        !this.lilyClosetActive &&
        !this.bathroomVisionActive &&
        !this.closetFlashbackActive &&
        this.activeTarget
          ? `[ ${this.settings.binds.interact.replace('Key', '')} ] ${this.activeTarget.label}`
          : null,
      pointerLocked: this.pointerLocked,
      subtitle: this.subtitle,
      menuWhisper: this.menuWhisper,
      inventory: this.inventory,
      inspect: this.inspectPayload,
      previewChar: this.previewScene?.currentKey ?? 'redface',
      previewAnim: this.previewScene?.currentAnim ?? 'horror',
      previewExpr: this.previewScene?.currentExpr ?? 'neutral',
      previewMouth: this.previewScene?.currentMouth ?? 'closed',
      webglLost: this.webglLost,
      hasSave: loadSaveState() !== null,
      blackout: this.blackout,
      chokeVignette: this.chokeVignette,
      horrorFlash: this.horrorFlash,
      glitchAmount: this.glitchAmount,
      povLabel: this.povLabel,
      awaitingSpace: this.awaitingSpace,
      settings: this.settings,
    };
  }

  private emitSnapshot(): void {
    if (this.disposed) return;
    this.onSnapshot(this.getSnapshot());
  }

  public playClick(): void {
    this.audio.playClick();
  }

  public setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    if (open) {
      this.exitLockSafe();
    } else if (this.mode === 'playing') {
      this.requestLockSafe();
    }
  }

  public setRebindingActive(active: boolean): void {
    this.rebindingActive = active;
  }

  public updateSettings(next: GameSettings): void {
    this.settings = {
      ...next,
      binds: { ...next.binds },
    };
    saveSettings(this.settings);
    this.applyRendererSettings();
    this.audio.updateVolumes();
    this.emitSnapshot();
  }

  public resetBinds(): void {
    this.updateSettings({
      ...this.settings,
      binds: createDefaultSettings().binds,
    });
  }

  private applyRendererSettings(): void {
    if (!this.renderer) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const scale =
      this.settings.resolution === 'medium'
        ? 0.75
        : this.settings.resolution === 'low'
          ? 0.55
          : 1.0;
    const maxPR = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(Math.max(0.5, maxPR * scale));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && this.settings.shadowQuality !== 'off';
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMappingExposure = this.settings.brightness;
  }

  public showSubtitle(text: string, ms = 3600): void {
    this.awaitingSpace = false;
    this.spaceAdvanceCallback = null;
    this.subtitle = text;
    if (this.subtitleTimer !== null) window.clearTimeout(this.subtitleTimer);
    this.subtitleTimer = window.setTimeout(() => {
      if (!this.awaitingSpace) {
        this.subtitle = null;
        this.emitSnapshot();
      }
    }, ms);
    this.emitSnapshot();
  }

  private showDialogueWait(text: string, onContinue: () => void): void {
    if (this.subtitleTimer !== null) {
      window.clearTimeout(this.subtitleTimer);
      this.subtitleTimer = null;
    }
    this.subtitle = text;
    this.awaitingSpace = true;
    this.spaceAdvanceCallback = onContinue;
    this.emitSnapshot();
  }

  public showMenuWhisper(text: string): void {
    this.menuWhisper = text;
    if (this.whisperTimer !== null) window.clearTimeout(this.whisperTimer);
    this.whisperTimer = window.setTimeout(() => {
      if (this.menuWhisper === text) {
        this.menuWhisper = '';
        this.emitSnapshot();
      }
    }, 3200);
    this.emitSnapshot();
  }

  public openInspect(payload: InspectPayload): void {
    this.exitLockSafe();
    this.inspectPayload = payload;
    this.mode = 'inspect';
    this.emitSnapshot();
  }

  public closeInspect(): void {
    this.inspectPayload = null;
    this.mode = 'playing';
    this.emitSnapshot();
    this.requestLockSafe();
  }

  public requestLockSafe(): void {
    try {
      const r = this.canvas.requestPointerLock() as unknown as
        | Promise<void>
        | undefined;
      if (r && typeof r.catch === 'function') {
        r.catch(() => {});
      }
    } catch {
      // Ignore pointer lock rejection in restricted sandboxes
    }
  }

  private exitLockSafe(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {
      // Ignore exit failure
    }
  }

  private giveItem(item: InventoryItem): void {
    if (!this.inventory.some((i) => i.id === item.id)) {
      this.inventory = [...this.inventory, item];
      this.saveProgress();
      this.emitSnapshot();
    }
  }

  private saveProgress(): void {
    persistSaveState({
      pos: { x: this.playerPos.x, z: this.playerPos.z },
      yaw: this.playerYaw,
      inventory: this.inventory,
      eventsDone: this.eventsDone,
    });
  }

  public startNewGame(skipCinematic = false): void {
    this.audio.playClick();
    if (skipCinematic) {
      this.enterApartment(null);
      return;
    }
    this.mode = 'cinematic';
    this.emitSnapshot();
  }

  public continueGame(): boolean {
    const save = loadSaveState();
    if (!save) {
      this.showMenuWhisper('NO SAVED PROGRESS FOUND.');
      return false;
    }
    this.enterApartment(save);
    return true;
  }

  public enterApartment(savedState: SaveState | null): void {
    if (!this.apartmentScene || !this.playerCamera || !this.flashlight) return;
    this.clearHorrorTimers();
    this.apartmentScene.build();
    this.apartmentScene.scene.add(this.playerCamera);
    if (this.renderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.eventsDone = {
      tv: false,
      kitchenSteps: false,
      hallRed: false,
      teddyMoved: false,
      mainBedAmbush: false,
      closetQuestStage: 'none',
      bathroomVisionDone: false,
      closetFlashbackDone: false,
    };
    this.ambushActive = false;
    this.ambushTime = 0;
    this.hallNightmareActive = false;
    this.hallNightmareTime = 0;
    this.lilyClosetActive = false;
    this.lilyClosetTime = 0;
    this.bathroomVisionActive = false;
    this.bathroomVisionTime = 0;
    this.closetFlashbackActive = false;
    this.closetFlashbackTime = 0;
    this.slapRecoilTime = -1;
    this.lilyTurnTime = -1;
    this.savedLeftHandPose = [];
    this.savedDemonVisibility = [];
    this.blackout = 0;
    this.chokeVignette = 0;
    this.horrorFlash = 0;
    this.glitchAmount = 0;
    this.povLabel = null;
    this.awaitingSpace = false;
    this.spaceAdvanceCallback = null;
    if (this.playerHand) this.playerHand.visible = false;
    if (this.playerHandWound) this.playerHandWound.visible = false;
    this.clockTickTimer = 0;
    this.ambientEventTimer = 7;

    this.inventory = savedState ? savedState.inventory || [] : [];
    this.hasFlashlight = this.inventory.some((i) => i.id === 'flashlight');
    this.flashlightOn = false;
    this.flashlight.intensity = 0;
    this.activeTarget = null;
    this.inventoryOpen = false;
    this.inspectPayload = null;

    if (savedState && savedState.pos) {
      const savedX = savedState.pos.x;
      const savedZ = savedState.pos.z;
      const inBounds =
        savedX > -12.0 && savedX < 10.5 && savedZ > -23.5 && savedZ < 12.5;
      if (inBounds && this.canMoveTo(savedX, savedZ)) {
        this.playerPos.set(savedX, 1.15, savedZ);
        this.playerYaw = savedState.yaw || 0;
      } else {
        this.playerPos.set(-4.8, 1.15, 8.8);
        this.playerYaw = Math.PI * 0.22;
      }
      this.playerPitch = 0;
      if (savedState.eventsDone) {
        this.eventsDone = { ...savedState.eventsDone };
      }
      if (this.eventsDone.hallRed) {
        this.apartmentScene.photoCursed = true;
        this.apartmentScene.photoMat.map =
          this.apartmentScene.tex.familyPhotoCursed;
        this.apartmentScene.photoMat.needsUpdate = true;
      }
      if (this.eventsDone.teddyMoved) {
        this.apartmentScene.teddyMoved = true;
        this.apartmentScene.teddyGroup.position.set(-5.8, 0.0, 1.5);
      }
      const stage = this.eventsDone.closetQuestStage ?? 'none';
      if (stage !== 'none') {
        this.apartmentScene.setDollStaringAtCloset(true);
      }
      if (stage === 'open_closet' || stage === 'find_key' || stage === 'unlock_closet' || stage === 'revealed') {
        this.apartmentScene.lilyRig.root.visible = false;
        this.apartmentScene.lilyInCinematic = true;
        this.apartmentScene.interactables = this.apartmentScene.interactables.filter(
          (i) => i.mesh !== this.apartmentScene!.lilyRig.root,
        );
      }
      if (stage === 'find_key' || stage === 'unlock_closet' || stage === 'revealed') {
        this.apartmentScene.setMotherCorpseInCloset(true);
      }
      if (stage === 'find_key' || stage === 'unlock_closet') {
        this.apartmentScene.setClosetPadlocked(true);
      }
      if (this.inventory.some((i) => i.id === 'closet_key')) {
        this.apartmentScene.hideYellowKey();
      } else if (this.eventsDone.bathroomVisionDone) {
        this.apartmentScene.enableYellowKeyAtFloor(5.15, 0.032, -7.45);
      }
      if (stage === 'revealed') {
        this.apartmentScene.openClosetReveal(true);
      }
    } else {
      this.playerPos.set(-4.8, 1.15, 8.8);
      this.playerYaw = Math.PI * 0.22;
      this.playerPitch = 0;
    }
    this.playerVel.set(0, 0, 0);
    this.currentRoom = this.detectRoom();
    this.saveProgress();

    this.mode = 'playing';
    this.wasPointerLocked = false;
    this.audio.startApartmentAmbience();
    this.emitSnapshot();
    this.requestLockSafe();
    this.showSubtitle(
      'انقر على الشاشة لقفل المؤشر أو اسحب للنظر. تحرك بمفاتيح WASD أو الأسهم.',
      5000,
    );
  }

  public pauseGame(): void {
    this.exitLockSafe();
    this.mode = 'pause';
    this.emitSnapshot();
  }

  public resumeGame(): void {
    this.mode = 'playing';
    this.emitSnapshot();
    this.requestLockSafe();
  }

  public restartCheckpoint(): void {
    this.enterApartment(loadSaveState());
  }

  public returnToMainMenu(): void {
    this.clearHorrorTimers();
    this.saveProgress();
    this.audio.stopAmbience();
    this.audio.setTensionSilence(false);
    this.exitLockSafe();
    this.subtitle = null;
    this.activeTarget = null;
    this.inspectPayload = null;
    this.closetFlashbackActive = false;
    this.closetFlashbackTime = 0;
    this.slapRecoilTime = -1;
    this.lilyTurnTime = -1;
    this.glitchAmount = 0;
    this.povLabel = null;
    this.awaitingSpace = false;
    this.spaceAdvanceCallback = null;
    this.mode = 'menu';
    this.menuScene?.resetTimer();
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
    this.emitSnapshot();
  }

  public exitSession(): void {
    this.clearHorrorTimers();
    this.audio.stopAmbience();
    this.exitLockSafe();
    this.mode = 'exited';
    this.emitSnapshot();
  }

  public enterPreview(): void {
    if (!this.previewScene) return;
    this.audio.playClick();
    this.mode = 'preview';
    this.previewScene.select('redface');
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
    this.emitSnapshot();
  }

  public exitPreview(): void {
    this.audio.playClick();
    this.mode = 'menu';
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
    this.emitSnapshot();
  }

  public selectPreviewChar(key: CharacterKey): void {
    if (!this.previewScene) return;
    this.audio.playClick();
    this.previewScene.select(key);
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
    this.emitSnapshot();
  }

  public setPreviewAnim(anim: CharacterAnimState): void {
    if (!this.previewScene) return;
    this.audio.playClick();
    this.previewScene.setAnim(anim);
    this.emitSnapshot();
  }

  public setPreviewExpr(expr: LilyExpression): void {
    if (!this.previewScene) return;
    this.previewScene.setExpression(expr);
    this.emitSnapshot();
  }

  public setPreviewMouthMode(mode: DemonMouthMode): void {
    if (!this.previewScene) return;
    this.audio.playClick();
    this.previewScene.setMouthMode(mode);
    this.emitSnapshot();
  }

  public async exportPreviewGLB(apose: boolean): Promise<void> {
    if (!this.previewScene) return;
    this.audio.playClick();
    await this.previewScene.exportGLB(apose);
  }

  private detectRoom(): string {
    const { x, z } = this.playerPos;
    if (x > 1.8 && z > 4.0) return 'المطبخ';
    if (x <= 1.8 && z > 4.0) return 'غرفة المعيشة';
    if (x > 1.8 && z <= -4.0 && z >= -10.0) return 'الحمام';
    if (x < -1.8 && z > -5.2) return 'غرفة ليلي';
    if (x < -1.8 && z <= -9.0) return 'غرفة النوم الرئيسية';
    return 'الممر';
  }

  private canMoveTo(nx: number, nz: number): boolean {
    if (!this.apartmentScene) return false;
    const r = 0.28;
    for (const c of this.apartmentScene.colliders) {
      if (nx + r > c.minX && nx - r < c.maxX && nz + r > c.minZ && nz - r < c.maxZ) {
        return false;
      }
    }
    return true;
  }

  private updatePlayer(dt: number): void {
    if (!this.apartmentScene || !this.playerCamera) return;
    const b = this.settings.binds;
    let fwd = 0;
    let strafe = 0;
    if (this.keys[b.forward] || this.keys.ArrowUp) fwd += 1;
    if (this.keys[b.backward] || this.keys.ArrowDown) fwd -= 1;
    if (this.keys[b.left] || this.keys.ArrowLeft) strafe -= 1;
    if (this.keys[b.right] || this.keys.ArrowRight) strafe += 1;

    this.crouching = Boolean(this.keys[b.crouch] || this.keys.ControlRight);
    const running =
      !this.crouching &&
      Boolean(this.keys[b.run] || this.keys.ShiftRight) &&
      (fwd !== 0 || strafe !== 0);
    const maxSpeed = this.crouching ? 1.65 : running ? 4.25 : 2.75;

    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    _desired.set(-sinY * fwd + cosY * strafe, 0, -cosY * fwd - sinY * strafe);
    if (_desired.lengthSq() > 0) _desired.normalize().multiplyScalar(maxSpeed);
    const accel = _desired.lengthSq() > 0 ? 12.0 : 15.0;
    this.playerVel.x += (_desired.x - this.playerVel.x) * Math.min(1, dt * accel);
    this.playerVel.z += (_desired.z - this.playerVel.z) * Math.min(1, dt * accel);

    const nextX = this.playerPos.x + this.playerVel.x * dt;
    const nextZ = this.playerPos.z + this.playerVel.z * dt;
    if (this.canMoveTo(nextX, this.playerPos.z)) this.playerPos.x = nextX;
    if (this.canMoveTo(this.playerPos.x, nextZ)) this.playerPos.z = nextZ;

    const targetY = this.crouching ? 0.68 : 1.15;
    this.playerPos.y += (targetY - this.playerPos.y) * Math.min(1, dt * 10);

    const moveSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    let bobY = 0;
    if (moveSpeed > 0.25) {
      this.bobPhase += dt * (running ? 10 : 7);
      const bobAmp = this.settings.reduceShake ? 0 : running ? 0.022 : 0.012;
      bobY = Math.sin(this.bobPhase) * bobAmp;
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.audio.playFootstep(this.crouching ? 0.035 : running ? 0.16 : 0.09);
        if (Math.random() < 0.15) this.audio.playCreak(this.playerPos);
        this.stepTimer = this.crouching ? 0.62 : running ? 0.34 : 0.48;
      }
    }

    const w = this.container.clientWidth || 16;
    const h = this.container.clientHeight || 9;
    this.playerCamera.position.set(
      this.playerPos.x,
      this.playerPos.y + bobY,
      this.playerPos.z,
    );
    this.playerCamera.rotation.y = this.playerYaw;
    this.playerCamera.rotation.x = this.playerPitch;
    if (Math.abs(this.playerCamera.aspect - w / h) > 0.001) {
      this.playerCamera.aspect = w / h;
      this.playerCamera.updateProjectionMatrix();
    }

    this.playerCamera.getWorldDirection(_lookDir);
    this.audio.updateListener(this.playerCamera.position, _lookDir, _up);

    const room = this.detectRoom();
    const prevTarget = this.activeTarget;

    const stageNow = this.eventsDone.closetQuestStage ?? 'none';
    const rayTargets = this.apartmentScene.interactables
      .filter((i) =>
        stageNow === 'none'
          ? i.mesh !== this.apartmentScene!.closetInteractMesh
          : true,
      )
      .map((i) => i.mesh);

    this.raycaster.setFromCamera(_ndcCenter, this.playerCamera);
    this.raycaster.far = 2.6;
    const hits = this.raycaster.intersectObjects(rayTargets, true);

    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      let found: InteractableEntry | undefined;
      while (obj && !found) {
        found = this.apartmentScene.interactables.find((i) => i.mesh === obj);
        obj = obj.parent;
      }
      this.activeTarget = found ?? null;
    } else {
      this.activeTarget = null;
    }

    if (room !== this.currentRoom || prevTarget !== this.activeTarget) {
      this.currentRoom = room;
      this.lastHudEmit = performance.now();
      this.emitSnapshot();
    }
  }

  private updateHorrorDirector(dt: number): void {
    const apartment = this.apartmentScene;
    if (!apartment) return;
    const pos = this.playerPos;
    this.clockTickTimer -= dt;
    if (this.clockTickTimer <= 0) {
      this.clockTickTimer = 1.0;
      this.audio.playFootstep(0.05, { x: -1.65, y: 1.88, z: -7.0 });
    }

    this.ambientEventTimer -= dt;
    if (this.ambientEventTimer <= 0) {
      this.ambientEventTimer = 12 + Math.random() * 14;
      const r = Math.random();
      if (r < 0.4) this.audio.playKnock({ x: 1.8, y: 1.2, z: -19.5 });
      else if (r < 0.75) this.audio.playFootstep(0.08, { x: 0, y: 0.2, z: -23.0 });
      else this.audio.playCreak(pos);
    }

    if (
      !this.eventsDone.tv &&
      pos.x < 0.5 &&
      pos.z > 6.5 &&
      Math.hypot(pos.x - -6.2, pos.z - 11.95) < 4.5
    ) {
      this.eventsDone.tv = true;
      apartment.tvActive = true;
      apartment.setTVScreen('child', 0.4);
      this.audio.playStaticBurst(0.5, 0.12, { x: -6.2, y: 1.0, z: 11.95 });
      this.showSubtitle('التلفاز اشتغل من تلقاء نفسه...');
      this.scheduleTimeout(() => {
        apartment.tvActive = false;
        apartment.setTVScreen('off');
        this.audio.playStaticBurst(0.18, 0.06, { x: -6.2, y: 1.0, z: 11.95 });
      }, 4500);
    }

    if (!this.eventsDone.kitchenSteps && pos.x > 3.2 && pos.z > 5.0) {
      this.eventsDone.kitchenSteps = true;
      this.audio.setTensionSilence(true);
      this.scheduleTimeout(() => {
        const behind = { x: pos.x - 1.5, y: 0.2, z: pos.z };
        this.audio.playFootstep(0.2, behind);
        this.scheduleTimeout(() => this.audio.playFootstep(0.22, behind), 350);
        this.scheduleTimeout(() => this.audio.playFootstep(0.24, behind), 700);
        this.showSubtitle('هل مشى أحد خلفك للتو؟');
        this.scheduleTimeout(() => this.audio.setTensionSilence(false), 4500);
      }, 1200);
    }

    // Hallway Bathroom Nightmare Trigger: lights cut out -> red eyes -> vanish -> pitch black -> FACE ONLY swallow -> wake up in bed!
    if (
      !this.eventsDone.hallRed &&
      !this.hallNightmareActive &&
      !this.ambushActive &&
      !this.lilyClosetActive &&
      pos.x > -1.75 &&
      pos.x < 1.75 &&
      pos.z <= -5.2 &&
      pos.z >= -9.2
    ) {
      this.triggerHallwayNightmare();
      return;
    }

    if (
      !this.eventsDone.teddyMoved &&
      this.eventsDone.hallRed &&
      pos.x < -2.2 &&
      pos.z > -5.0 &&
      pos.z < 3.6
    ) {
      this.eventsDone.teddyMoved = true;
      apartment.teddyMoved = true;
      apartment.teddyGroup.position.set(-5.8, 0.0, 1.5);
      apartment.teddyGroup.rotation.y = Math.PI * 0.4;
      this.audio.playCreak({ x: -5.8, y: 0.2, z: 1.5 });
    }

    // Bathroom Key-Retrieval Vision: Demon lifts struggling mother one-handed -> stares -> vanishes -> drops yellow key!
    if (
      this.eventsDone.closetQuestStage === 'find_key' &&
      !this.eventsDone.bathroomVisionDone &&
      !this.bathroomVisionActive &&
      !this.hallNightmareActive &&
      !this.ambushActive &&
      !this.lilyClosetActive &&
      pos.x > 2.25 &&
      pos.x < 7.2 &&
      pos.z <= -4.4 &&
      pos.z >= -9.4
    ) {
      this.triggerBathroomVision();
      return;
    }

    if (pos.x < -2.0 && pos.z < -9.2) {
      this.audio.setTensionSilence(true);
    } else if (
      !this.ambushActive &&
      !this.hallNightmareActive &&
      !this.bathroomVisionActive &&
      !this.closetFlashbackActive &&
      !apartment.redFaceRig.root.visible
    ) {
      this.audio.setTensionSilence(false);
    }
  }

  private setApartmentPower(on: boolean, dimFactor = 1.0): void {
    const apartment = this.apartmentScene;
    if (!apartment) return;
    if (!on) {
      for (const [k, l] of Object.entries(apartment.lights)) {
        l.intensity = 0;
        const fix = apartment.lightFixtures[k];
        if (fix) fix.emissiveIntensity = 0;
      }
      if (apartment.hemiLight) apartment.hemiLight.intensity = 0;
      if (this.flashlight) this.flashlight.intensity = 0;
    } else {
      for (const [k, l] of Object.entries(apartment.lights)) {
        const base = this.savedLightIntensities[k] ?? 1.4;
        l.intensity = base * dimFactor;
        const fix = apartment.lightFixtures[k];
        if (fix) {
          fix.emissiveIntensity = (this.savedFixtureEmissive[k] ?? 0.7) * dimFactor;
        }
      }
      if (apartment.hemiLight) {
        apartment.hemiLight.intensity = this.savedHemiIntensity * dimFactor;
      }
      if (this.flashlight) {
        this.flashlight.intensity =
          this.savedFlashlightOn && dimFactor > 0.5 ? 2.4 : 0;
      }
    }
  }

  private setDemonFaceOnly(
    rf: ApartmentSceneController['redFaceRig'],
    faceOnly: boolean,
  ): void {
    if (faceOnly) {
      if (this.savedDemonVisibility.length > 0) return;
      const saveAndHide = (obj: THREE.Object3D) => {
        this.savedDemonVisibility.push({ obj, vis: obj.visible });
        obj.visible = false;
      };
      // Hide root-level VFX (ground aura, shadow smoke, embers, blood drips)
      for (const child of rf.root.children) {
        if (child !== rf.hips) saveAndHide(child);
      }
      // Hide legs under hips
      for (const child of rf.hips.children) {
        if (child !== rf.spine) saveAndHide(child);
      }
      // Hide torso, ribs, neck, shoulders, arms, halo, rib core & arcs under spine (keep ONLY headPivot + faceGlow!)
      for (const child of rf.spine.children) {
        if (child !== rf.head && child !== rf.faceGlow) saveAndHide(child);
      }
    } else {
      for (const entry of this.savedDemonVisibility) {
        entry.obj.visible = entry.vis;
      }
      this.savedDemonVisibility = [];
    }
  }

  private triggerHallwayNightmare(): void {
    const apartment = this.apartmentScene;
    if (!apartment || this.hallNightmareActive || this.ambushActive) return;

    // Prevent the old bedroom-door ambush from double-firing after waking up from this dream
    this.eventsDone.hallRed = true;
    this.eventsDone.mainBedAmbush = true;
    this.hallNightmareActive = true;
    this.hallNightmareTime = 0;
    this.hallNightmareFlags = {
      off1Sfx: false,
      on1Sfx: false,
      off2Sfx: false,
      faceRevealSfx: false,
      biteSfx: false,
      hb1: false,
      hb2: false,
      wakeReset: false,
      wakeSub1: false,
      wakeSub2: false,
    };

    // Snapshot light intensities & player state for clean restoration after dream
    this.savedLightIntensities = {};
    this.savedFixtureEmissive = {};
    for (const [k, l] of Object.entries(apartment.lights)) {
      this.savedLightIntensities[k] = l.intensity;
      const fix = apartment.lightFixtures[k];
      if (fix) this.savedFixtureEmissive[k] = fix.emissiveIntensity;
    }
    this.savedHemiIntensity = apartment.hemiLight
      ? apartment.hemiLight.intensity
      : 0.78;
    this.savedFlashlightOn = this.flashlightOn;
    this.hallStartPos.copy(this.playerPos);
    this.hallStartYaw = this.playerYaw;
    this.hallStartPitch = this.playerPitch;
    this.activeTarget = null;
    this.playerVel.set(0, 0, 0);
    this.blackout = 0;
    this.chokeVignette = 0.18;
    this.horrorFlash = 0;

    // Curse the living-room family photo silently
    apartment.photoCursed = true;
    apartment.photoMat.map = apartment.tex.familyPhotoCursed;
    apartment.photoMat.needsUpdate = true;

    // Hide monster & eyes completely during the first blackout (pure darkness only)
    apartment.redFaceRig.root.visible = false;
    apartment.hallwayRedEyes.visible = false;
    apartment.faceScareLight.intensity = 0;
    apartment.faceScareRimLight.intensity = 0;

    this.setApartmentPower(false);
    this.blackout = 0.99;
    this.audio.setTensionSilence(true);
    this.audio.playStaticBurst(0.28, 0.22);
    this.hallNightmareFlags.off1Sfx = true;
    this.emitSnapshot();
  }

  private updateHallwayNightmare(dt: number): void {
    const apartment = this.apartmentScene;
    const cam = this.playerCamera;
    if (!apartment || !cam) return;

    const easeOut = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const easeInOut = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
    };
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

    this.hallNightmareTime += dt;
    const t = this.hallNightmareTime;
    const shakeScale = this.settings.reduceShake ? 0 : 1;
    const rf = apartment.redFaceRig;

    this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.4);

    if (t < 1.55) {
      // Phase 1: Lights snap OFF — pure total darkness ONLY (no red eyes!)
      const k = easeOut(Math.min(1, t / 0.4));
      this.setApartmentPower(false);
      apartment.hallwayRedEyes.visible = false;
      rf.root.visible = false;
      apartment.faceScareLight.intensity = 0;
      apartment.faceScareRimLight.intensity = 0;

      const targetYaw = Math.atan2(-(0 - this.hallStartPos.x), -(-22.2 - this.hallStartPos.z));
      const yawDiff = Math.atan2(
        Math.sin(targetYaw - this.hallStartYaw),
        Math.cos(targetYaw - this.hallStartYaw),
      );
      cam.position.set(this.hallStartPos.x, 1.15, this.hallStartPos.z);
      cam.rotation.y = this.hallStartYaw + yawDiff * k;
      cam.rotation.x = lerp(this.hallStartPitch, 0.02, k);
      cam.rotation.z = 0;
      this.blackout = 0.99;
      this.chokeVignette = lerp(0.18, 0.58, k);
    } else if (t < 2.45) {
      // Phase 2: Lights snap back ON — empty quiet hallway
      const pt = t - 1.55;
      if (!this.hallNightmareFlags.on1Sfx) {
        this.hallNightmareFlags.on1Sfx = true;
        this.audio.playStaticBurst(0.16, 0.12);
        this.showSubtitle('...لحظة. هل انطفأت الأضواء للتو؟', 1500);
      }
      const flicker = pt < 0.14 ? (Math.sin(pt * 95) > 0 ? 1.0 : 0.18) : 1.0;
      this.setApartmentPower(true, flicker);
      apartment.hallwayRedEyes.visible = false;
      rf.root.visible = false;
      apartment.faceScareLight.intensity = 0;
      apartment.faceScareRimLight.intensity = 0;

      const breathBob = Math.sin(pt * 6.0) * 0.012;
      cam.position.set(this.hallStartPos.x, 1.15 + breathBob, this.hallStartPos.z);
      const targetYaw = Math.atan2(-(0 - this.hallStartPos.x), -(-22.2 - this.hallStartPos.z));
      cam.rotation.y = targetYaw;
      cam.rotation.x = 0.02;
      cam.rotation.z = 0;
      this.blackout = 0;
      this.chokeVignette = lerp(0.52, 0.12, Math.min(1, pt / 0.4));
    } else if (t < 3.55) {
      // Phase 3: Lights cut OFF again — total pitch blackness
      if (!this.hallNightmareFlags.off2Sfx) {
        this.hallNightmareFlags.off2Sfx = true;
        this.audio.playStaticBurst(0.24, 0.18);
        this.audio.playHeartbeat(0.38);
      }
      this.setApartmentPower(false);
      apartment.hallwayRedEyes.visible = false;
      rf.root.visible = false;
      apartment.faceScareLight.intensity = 0;
      apartment.faceScareRimLight.intensity = 0;
      this.blackout = 0.99;
      this.chokeVignette = 0.65;
    } else if (t < 3.76) {
      // Phase 4: Light snaps back ON — ultra-brief shock flash (0.21s) right into immediate swallow!
      const ft = t - 3.55;
      if (!this.hallNightmareFlags.faceRevealSfx) {
        this.hallNightmareFlags.faceRevealSfx = true;
        this.setDemonFaceOnly(rf, true);
        rf.root.visible = true;
        rf.state = 'horror';
        rf.mouthMode = 'full_open';
        rf.spine.rotation.set(0, 0, 0);
        rf.head.rotation.set(0, 0, 0);
        rf.jaw.rotation.x = 0.64;
        rf.jaw.position.y = -0.19;
        rf.jaw.position.z = 0.05;
        rf.mouthCav.scale.y = 1.32;
        rf.mouthCav.position.y = -0.19;
        if (rf.tongueGrp) {
          rf.tongueGrp.visible = true;
          rf.tongueGrp.rotation.x = -0.22;
          rf.tongueGrp.position.y = -0.072;
          rf.tongueGrp.position.z = 0.095;
          rf.tongueGrp.scale.set(1.12, 1.14, 1.34);
        }
        if (rf.mouthStrands) {
          rf.mouthStrands.visible = true;
          rf.mouthStrands.scale.y = 2.2;
        }
        triggerCharacterTalk(rf, 4.0);
        this.audio.playNeckGrabTerror();
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.78;
      }

      this.setApartmentPower(true, 0.16);
      apartment.hallwayRedEyes.visible = false;
      this.blackout = 0;
      this.chokeVignette = lerp(0.55, 0.34, Math.min(1, ft / 0.15));

      const shakeX = (Math.sin(t * 68) * 0.015 + Math.cos(t * 51) * 0.008) * shakeScale;
      const shakeY = (Math.cos(t * 62) * 0.014 + Math.sin(t * 44) * 0.007) * shakeScale;
      const cx = this.hallStartPos.x;
      const cy = 1.15;
      const cz = this.hallStartPos.z;
      cam.position.set(cx + shakeX, cy + shakeY, cz);
      cam.rotation.set(0.04 + shakeY * 0.3, 0, Math.sin(t * 28) * 0.025 * shakeScale);

      const faceDist = lerp(0.95, 0.68, easeOut(Math.min(1, ft / 0.21)));
      rf.root.rotation.set(0, 0, 0);
      rf.spine.rotation.set(0, 0, 0);
      rf.head.rotation.set(0.08, 0, Math.sin(t * 18) * 0.045);
      rf.mouthMode = 'full_open';
      if (rf.tongueGrp) {
        rf.tongueGrp.visible = true;
        rf.tongueGrp.rotation.x = -0.18 + Math.sin(t * 14) * 0.08;
        rf.tongueGrp.rotation.y = Math.sin(t * 12) * 0.24;
        rf.tongueGrp.scale.set(1.12, 1.14, 1.38);
      }
      rf.root.updateMatrixWorld(true);
      rf.head.getWorldPosition(this.faceWorldTmp);
      rf.root.position.x += cx - this.faceWorldTmp.x;
      rf.root.position.y += cy + 0.13 - this.faceWorldTmp.y;
      rf.root.position.z += cz - faceDist - this.faceWorldTmp.z;
      rf.root.updateMatrixWorld(true);

      apartment.faceScareLight.position.set(cx + 0.22, cy + 0.22, cz - 0.3);
      apartment.faceScareLight.intensity = 4.2 + Math.sin(t * 36) * 0.32;
      apartment.faceScareRimLight.color.setHex(0xffd2cc);
      apartment.faceScareRimLight.position.set(cx - 0.06, cy - 0.24, cz - faceDist + 0.42);
      apartment.faceScareRimLight.intensity = 3.4;
    } else if (t < 4.08) {
      // Phase 5: INSTANT VIOLENT SWALLOW — devours player directly in 0.32s!
      const st = t - 3.76;
      const cx = this.hallStartPos.x;
      const cy = 1.15;
      const cz = this.hallStartPos.z;
      const openK = easeOut(Math.min(1, st / 0.12));
      const snapK = easeInOut(Math.max(0, Math.min(1, (st - 0.09) / 0.23)));

      if (st > 0.08 && !this.hallNightmareFlags.biteSfx) {
        this.hallNightmareFlags.biteSfx = true;
        this.audio.playBiteCrunch();
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.95;
      }

      const shakeAmp = st < 0.1 ? 0.022 : 0.044 * (1 - snapK * 0.3);
      const shakeX = Math.sin(t * 92) * shakeAmp * shakeScale;
      const shakeY = Math.cos(t * 84) * shakeAmp * shakeScale;
      cam.position.set(cx + shakeX, cy + shakeY, cz);
      cam.rotation.set(
        lerp(0.04, 0.16, openK) - snapK * 0.26,
        0,
        Math.sin(t * 38) * (0.04 + snapK * 0.09) * shakeScale,
      );

      // Immediate lunge right into the camera showing tongue & teeth snapping shut!
      const faceDist = st < 0.09 ? lerp(0.68, 0.34, openK) : lerp(0.34, 0.06, snapK);
      const faceY = st < 0.09 ? lerp(0.13, 0.19, openK) : lerp(0.19, 0.24, snapK);

      rf.mouthMode = 'full_open';
      rf.root.rotation.set(0, 0, 0);
      rf.spine.rotation.set(0, 0, 0);
      rf.head.rotation.set(lerp(0.08, 0.16, openK) + snapK * 0.12, 0, Math.sin(t * 22) * 0.04);

      if (st < 0.09) {
        rf.jaw.rotation.x = lerp(0.64, 0.78, openK);
        rf.jaw.position.y = lerp(-0.19, -0.23, openK);
      } else {
        rf.jaw.rotation.x = lerp(0.78, 0.1, easeInOut(Math.min(1, snapK * 1.6)));
        rf.jaw.position.y = lerp(-0.23, -0.068, easeInOut(Math.min(1, snapK * 1.6)));
      }
      if (rf.tongueGrp) {
        rf.tongueGrp.visible = true;
        rf.tongueGrp.rotation.x = lerp(-0.18, -0.02, openK) - snapK * 0.28;
        rf.tongueGrp.rotation.y = Math.sin(t * 26) * 0.34 * (1 - snapK * 0.5);
        rf.tongueGrp.position.z = lerp(0.095, 0.155, openK);
        rf.tongueGrp.scale.set(
          lerp(1.12, 1.24, openK),
          lerp(1.14, 1.28, openK),
          lerp(1.38, 1.6, openK) * (1 - snapK * 0.55),
        );
      }

      rf.root.updateMatrixWorld(true);
      rf.head.getWorldPosition(this.faceWorldTmp);
      rf.root.position.x += cx - this.faceWorldTmp.x;
      rf.root.position.y += cy + faceY - this.faceWorldTmp.y;
      rf.root.position.z += cz - faceDist - this.faceWorldTmp.z;
      rf.root.updateMatrixWorld(true);

      const lightFade = st < 0.1 ? 1.0 : Math.max(0, 1.0 - snapK * 1.35);
      apartment.faceScareLight.position.set(cx + 0.18, cy + 0.14, cz - 0.16);
      apartment.faceScareLight.intensity = 4.2 * lightFade;
      apartment.faceScareRimLight.position.set(cx - 0.04, cy - 0.2, cz - faceDist + 0.32);
      apartment.faceScareRimLight.intensity = 3.6 * lightFade;
      this.chokeVignette = lerp(0.36, 1.0, Math.min(1, st / 0.22));
      this.blackout = easeInOut(Math.max(0, (st - 0.12) / 0.18));
    } else if (t < 5.4) {
      // Phase 6: Complete darkness & muffled heartbeat inside the nightmare
      const bt = t - 4.08;
      if (!this.hallNightmareFlags.hb1) {
        this.hallNightmareFlags.hb1 = true;
        this.audio.playHeartbeat(0.32);
      }
      if (bt > 0.72 && !this.hallNightmareFlags.hb2) {
        this.hallNightmareFlags.hb2 = true;
        this.audio.playHeartbeat(0.2);
      }
      this.blackout = 1.0;
      this.chokeVignette = 0;
      apartment.faceScareLight.intensity = 0;
      apartment.faceScareRimLight.intensity = 0;
    } else if (t < 10.2) {
      // Phase 7: WAKE UP IN BED — everything was just a terrifying dream!
      if (!this.hallNightmareFlags.wakeReset) {
        this.hallNightmareFlags.wakeReset = true;
        this.setDemonFaceOnly(rf, false);
        rf.root.visible = false;
        rf.mouthMode = 'closed';
        rf.state = 'idle';
        rf.jaw.rotation.x = 0.08;
        rf.jaw.position.y = -0.068;
        rf.jaw.position.z = 0.025;
        rf.jaw.scale.set(1, 1, 1);
        rf.mouthCav.scale.set(1, 1, 1);
        rf.smileL.scale.set(1, 1, 1);
        rf.smileR.scale.set(1, 1, 1);
        apartment.hallwayRedEyes.visible = false;
        apartment.faceScareLight.intensity = 0;
        apartment.faceScareRimLight.intensity = 0;
        apartment.faceScareRimLight.color.setHex(0xff1a12);
        this.setApartmentPower(true, 1.0);
        this.audio.stopGrabAudio();
        this.audio.setTensionSilence(false);
        this.audio.playCreak({ x: -8.3, y: 0.5, z: -3.55 });
        this.currentRoom = 'غرفة ليلي';
        // Hide Lily so the player wakes up alone in an eerie room with ONLY the doll staring at the closet
        apartment.lilyRig.root.visible = false;
        apartment.lilyInCinematic = true;
        apartment.interactables = apartment.interactables.filter(
          (i) => i.mesh !== apartment.lilyRig.root,
        );
        apartment.setDollStaringAtCloset(true);
        this.eventsDone.closetQuestStage = 'open_closet';
        this.emitSnapshot();
      }

      const wt = t - 5.4;
      if (wt > 0.35 && !this.hallNightmareFlags.wakeSub1) {
        this.hallNightmareFlags.wakeSub1 = true;
        this.showSubtitle('لحظة... سريري؟ ماذا حدث للتو...؟', 2200);
      }
      if (wt > 2.65 && !this.hallNightmareFlags.wakeSub2) {
        this.hallNightmareFlags.wakeSub2 = true;
        this.showSubtitle('هل كان كل ذلك... مجرد حلم؟', 2200);
      }

      // Eyelids fluttering open slowly from nightmare darkness
      let b = 1;
      if (wt < 0.7) b = 1;
      else if (wt < 1.5) b = lerp(1, 0.26, (wt - 0.7) / 0.8);
      else if (wt < 2.0) b = lerp(0.26, 0.72, (wt - 1.5) / 0.5);
      else if (wt < 3.0) b = lerp(0.72, 0.0, (wt - 2.0) / 1.0);
      else b = 0;
      this.blackout = Math.max(0, Math.min(1, b));
      this.chokeVignette = 0;

      // Rise from bed turning directly toward the doll staring at the closet
      const riseK = easeInOut(Math.max(0, (wt - 2.1) / 2.7));
      const cx = lerp(-8.2, -6.5, riseK);
      const cy = lerp(0.88, 1.15, riseK);
      const cz = lerp(-3.5, -0.8, riseK);
      const tx = lerp(-6.2, -8.35, riseK);
      const ty = lerp(2.2, 0.78, riseK);
      const tz = lerp(-2.4, 2.05, riseK);
      this.lookCameraToward(cx, cy, cz, tx, ty, tz, lerp(0.14, 0, riseK));
    } else {
      // Finished waking up — restore full player movement looking at doll & closet
      this.hallNightmareActive = false;
      this.blackout = 0;
      this.chokeVignette = 0;
      this.horrorFlash = 0;
      this.setDemonFaceOnly(rf, false);
      rf.root.visible = false;
      apartment.hallwayRedEyes.visible = false;
      apartment.faceScareLight.intensity = 0;
      apartment.faceScareRimLight.intensity = 0;
      this.setApartmentPower(true, 1.0);
      this.playerPos.set(-6.5, 1.15, -0.8);
      this.playerYaw = Math.atan2(-(-8.35 - -6.5), -(2.05 - -0.8));
      this.playerPitch = -0.11;
      cam.rotation.z = 0;
      this.currentRoom = this.detectRoom();
      this.eventsDone.closetQuestStage = 'open_closet';
      apartment.setDollStaringAtCloset(true);
      this.saveProgress();
      this.showSubtitle(
        'ألم تكن الدمية على السرير؟ لماذا هي الآن تقابل باب الخزانة؟',
        2000,
      );
      this.emitSnapshot();
    }

    cam.getWorldDirection(_lookDir);
    this.audio.updateListener(cam.position, _lookDir, _up);
    const now = performance.now();
    if (now - this.lastOverlayEmit > 100) {
      this.lastOverlayEmit = now;
      this.emitSnapshot();
    }
  }

  private triggerMainBedroomAmbush(): boolean {
    const apartment = this.apartmentScene;
    if (!apartment || this.ambushActive || this.eventsDone.mainBedAmbush) {
      return false;
    }

    this.eventsDone.mainBedAmbush = true;
    this.eventsDone.hallRed = true;
    this.ambushActive = true;
    this.ambushTime = 0;
    this.ambushFlags = {
      grabSfx: false,
      roarSfx: false,
      biteSfx: false,
      biteSub: false,
      slamSfx: false,
      hurlSfx: false,
      headThrown: false,
      headBounce1: false,
      headBounce2: false,
      headTwitch: false,
      headSub: false,
      hb1: false,
      hb2: false,
      wakeReset: false,
      wakeSub1: false,
      wakeSub2: false,
    };
    this.ambushStartPos.copy(this.playerPos);
    this.activeTarget = null;
    this.playerVel.set(0, 0, 0);
    this.blackout = 0;
    this.chokeVignette = 0.25;
    this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.72;
    if (this.playerHand) this.playerHand.visible = false;
    if (this.playerHandWound) this.playerHandWound.visible = false;

    // Reveal monster directly inside the newly opened Main Bedroom doorway (-1.8, -13.5)
    apartment.redFaceRig.root.position.set(-3.05, 0, -13.5);
    apartment.redFaceRig.root.rotation.y = Math.PI / 2;
    apartment.redFaceRig.root.visible = true;
    apartment.redFaceRig.severedHead.visible = true;
    apartment.redFaceRig.jaw.scale.set(1, 1, 1);
    apartment.redFaceRig.mouthCav.scale.set(1, 1, 1);
    apartment.redFaceRig.state = 'horror';
    triggerCharacterTalk(apartment.redFaceRig, 5.2);

    apartment.thrownHead.visible = false;
    apartment.headBloodPool.visible = false;
    apartment.headBloodPool.scale.setScalar(0.01);

    apartment.photoCursed = true;
    apartment.photoMat.map = apartment.tex.familyPhotoCursed;
    apartment.photoMat.needsUpdate = true;

    if (apartment.lights.mainBed) {
      apartment.lights.mainBed.color.setHex(0xb81616);
      apartment.lights.mainBed.intensity = 2.4;
    }
    if (apartment.lights.hall2) {
      apartment.lights.hall2.intensity = 0.22;
    }
    if (apartment.lights.hall3) {
      apartment.lights.hall3.intensity = 0.18;
    }

    this.audio.setTensionSilence(true);
    this.audio.playHorrorSting();
    this.showSubtitle('...!', 1200);
    this.emitSnapshot();
    return true;
  }

  private lookCameraToward(
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    ty: number,
    tz: number,
    roll = 0,
  ): void {
    if (!this.playerCamera) return;
    const dx = tx - cx;
    const dy = ty - cy;
    const dz = tz - cz;
    const distXZ = Math.hypot(dx, dz) || 0.0001;
    this.playerCamera.position.set(cx, cy, cz);
    this.playerCamera.rotation.y = Math.atan2(-dx, -dz);
    this.playerCamera.rotation.x = Math.atan2(dy, distXZ);
    this.playerCamera.rotation.z = roll;
  }

  private updateAmbushCinematic(dt: number): void {
    const apartment = this.apartmentScene;
    const cam = this.playerCamera;
    if (!apartment || !cam) return;

    const easeOut = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const easeInOut = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
    };
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

    this.ambushTime += dt;
    const t = this.ambushTime;
    const shakeScale = this.settings.reduceShake ? 0 : 1;
    const rf = apartment.redFaceRig;

    // Fade initial door flash smoothly
    this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.2);

    // Ensure aspect stays synced
    const w = this.container.clientWidth || 16;
    const h = this.container.clientHeight || 9;
    if (Math.abs(cam.aspect - w / h) > 0.001) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }

    if (t < 0.6) {
      // Phase 1: Door bursts open — monster lunges forward from right inside the doorway
      const k = easeOut(t / 0.6);
      const cx = lerp(this.ambushStartPos.x, -1.72, k);
      const cy = lerp(this.ambushStartPos.y, 1.18, k);
      const cz = lerp(this.ambushStartPos.z, -13.5, k);
      rf.root.position.set(lerp(-3.05, -2.8, k), 0, -13.5);
      rf.armR.sh.rotation.x = lerp(rf.armR.sh.rotation.x, -1.42, Math.min(1, dt * 16));
      rf.armR.el.rotation.x = lerp(rf.armR.el.rotation.x, -0.2, Math.min(1, dt * 16));
      this.lookCameraToward(cx, cy, cz, -2.6, 2.2, -13.5, Math.sin(t * 28) * 0.035 * shakeScale);
      this.chokeVignette = lerp(0.15, 0.5, k);
      if (this.playerHand) this.playerHand.visible = false;
    } else if (t < 1.85) {
      // Phase 2: Brutal one-handed throat grab & lift straight into his face (with terrifying sound!)
      if (!this.ambushFlags.grabSfx) {
        this.ambushFlags.grabSfx = true;
        this.audio.playNeckGrabTerror();
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.62;
      }
      const k = easeOut((t - 0.6) / 1.0);
      const cx = lerp(-1.72, -2.02, k);
      const cy = lerp(1.18, 2.22, k) + Math.sin(t * 19) * 0.025 * shakeScale;
      const cz = -13.5 + Math.sin(t * 23) * 0.02 * shakeScale;
      rf.armR.sh.rotation.x = -1.48;
      rf.armR.sh.rotation.z = 0.08;
      rf.armR.el.rotation.x = -0.14;
      // Lift left arm holding severed bloody head visibly off to the side
      rf.armL.sh.rotation.x = lerp(rf.armL.sh.rotation.x, -1.16, Math.min(1, dt * 10));
      rf.armL.el.rotation.x = -0.35;
      rf.jaw.rotation.x = lerp(rf.jaw.rotation.x, 0.62, Math.min(1, dt * 9));
      rf.head.rotation.z = Math.sin(t * 16) * 0.14;
      // Raise defensive player hand trembling weakly in front of camera
      if (this.playerHand) {
        this.playerHand.visible = true;
        this.playerHand.position.set(
          lerp(-0.18, -0.06, k) + Math.sin(t * 26) * 0.008,
          lerp(-0.34, -0.12, k) + Math.cos(t * 22) * 0.008,
          lerp(-0.22, -0.34, k),
        );
        this.playerHand.rotation.set(-0.28, -0.18, 0.25);
      }
      this.lookCameraToward(cx, cy, cz, -2.58, 2.28, -13.5, Math.sin(t * 14) * 0.06 * shakeScale);
      this.chokeVignette = lerp(0.5, 0.88, k);
    } else if (t < 3.15) {
      // Phase 3: Unnatural grotesque jaw dislocation & ear-splitting trembling demonic shriek!
      if (!this.ambushFlags.roarSfx) {
        this.ambushFlags.roarSfx = true;
        this.audio.playUnnaturalJawRoar();
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.62;
        this.showSubtitle('...!', 1400);
      }
      const k = easeOut((t - 1.85) / 0.55);
      const jx = Math.sin(t * 58) * 0.036 * shakeScale;
      const jy = Math.cos(t * 64) * 0.038 * shakeScale;
      const jz = Math.sin(t * 49) * 0.028 * shakeScale;
      const cx = lerp(-2.02, -1.98, k) + jx;
      const cy = 2.23 + jy;
      const cz = -13.5 + jz;
      rf.armR.sh.rotation.x = -1.5;
      rf.armR.el.rotation.x = -0.12;
      // Jaw unhinges past human limits & stretches grotesquely wide/long!
      rf.jaw.rotation.x = lerp(0.62, 1.24, k) + Math.sin(t * 32) * 0.09;
      rf.jaw.scale.set(
        lerp(1, 1.24, k),
        lerp(1, 1.56, k),
        lerp(1, 1.18, k),
      );
      rf.mouthCav.scale.set(lerp(1, 1.38, k), lerp(1.3, 2.85, k), lerp(1, 1.3, k));
      rf.smileL.scale.x = lerp(1.2, 1.85, k);
      rf.smileR.scale.x = lerp(1.2, 1.85, k);
      rf.head.rotation.z = 0.24 + Math.sin(t * 38) * 0.14;
      rf.head.rotation.x = -0.1 + Math.cos(t * 42) * 0.06;
      rf.faceGlow.intensity = 0.95 + Math.sin(t * 28) * 0.12;
      rf.chestGlow.intensity = 0;
      // Trembling raised hand right in front of his gaping unhinged mouth
      if (this.playerHand) {
        this.playerHand.visible = true;
        this.playerHand.position.set(
          -0.05 + Math.sin(t * 42) * 0.014,
          -0.11 + Math.cos(t * 36) * 0.012,
          -0.36,
        );
        this.playerHand.rotation.set(-0.34, -0.12, 0.22 + Math.sin(t * 34) * 0.08);
      }
      this.lookCameraToward(cx, cy, cz, -2.54, 2.24, -13.5, Math.sin(t * 44) * 0.095 * shakeScale);
      this.chokeVignette = 0.86 + Math.sin(t * 18) * 0.12;
    } else if (t < 4.1) {
      // Phase 4: Monster lunges forward & CHOMPS down onto our raised hand with a sickening crunch!
      const bt = t - 3.15;
      if (bt < 0.22) {
        // Snap head straight into hand & SLAM jaws shut!
        const u = easeOut(bt / 0.22);
        rf.root.position.set(lerp(-2.8, -2.42, u), 0, -13.5);
        rf.head.rotation.x = lerp(-0.1, 0.26, u);
        rf.head.rotation.z = lerp(0.24, -0.06, u);
        rf.jaw.rotation.x = lerp(1.24, 0.12, u);
        rf.jaw.scale.set(lerp(1.24, 1.08, u), lerp(1.56, 1.18, u), lerp(1.18, 1.08, u));
        rf.mouthCav.scale.set(1.1, lerp(2.85, 0.7, u), 1.0);
        if (this.playerHand) {
          this.playerHand.position.set(-0.02, -0.08, lerp(-0.36, -0.26, u));
          this.playerHand.rotation.set(-0.16, -0.08, 0.12);
        }
        this.lookCameraToward(-1.98, 2.21, -13.5, -2.45, 2.18, -13.5, Math.sin(t * 60) * 0.08 * shakeScale);
      } else {
        if (!this.ambushFlags.biteSfx) {
          this.ambushFlags.biteSfx = true;
          this.audio.playBiteCrunch();
          this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.92;
          if (this.playerHandWound) this.playerHandWound.visible = true;
          this.showSubtitle('آآه! يدي!', 1400);
        }
        // Gnash & tear hand violently before ripping free
        const u = (bt - 0.22) / 0.73;
        const shakeX = Math.sin(t * 66) * 0.055 * shakeScale * (1 - u * 0.45);
        const shakeY = Math.cos(t * 58) * 0.055 * shakeScale * (1 - u * 0.45);
        const ripBack = easeInOut(Math.max(0, (u - 0.42) / 0.58));
        rf.root.position.set(lerp(-2.42, -2.76, ripBack), 0, -13.5);
        rf.jaw.rotation.x = 0.14 + Math.abs(Math.sin(t * 28)) * 0.28 * (1 - ripBack);
        rf.head.rotation.z = Math.sin(t * 42) * 0.28;
        rf.head.rotation.x = lerp(0.24, -0.08, ripBack);
        if (this.playerHand) {
          this.playerHand.position.set(
            lerp(-0.02, -0.14, ripBack) + shakeX * 0.4,
            lerp(-0.08, -0.26, ripBack) + shakeY * 0.4,
            lerp(-0.26, -0.22, ripBack),
          );
          this.playerHand.rotation.set(-0.22, -0.15, 0.36 * ripBack);
        }
        this.lookCameraToward(
          -1.98 + shakeX,
          2.2 + shakeY,
          -13.5 + Math.sin(t * 52) * 0.03 * shakeScale,
          -2.5,
          2.18,
          -13.5,
          Math.sin(t * 48) * 0.12 * shakeScale,
        );
        this.chokeVignette = 0.94;
      }
    } else if (t < 4.95) {
      // Phase 5: Brutally slammed & hurled backward onto the Main Bedroom floorboards!
      const k = easeInOut((t - 4.1) / 0.85);
      const cx = lerp(-1.98, -3.66, k);
      const cy = lerp(2.2, 0.24, Math.min(1, k * 1.08)) + Math.sin(k * Math.PI) * 0.28;
      const cz = lerp(-13.5, -12.72, k);
      if (this.playerHand) {
        this.playerHand.position.set(lerp(-0.14, -0.28, k), lerp(-0.26, -0.58, k), -0.22);
        if (k > 0.72) this.playerHand.visible = false;
      }
      // Restore jaw slightly while glaring down after the bite
      rf.jaw.scale.set(lerp(1.08, 1.0, k), lerp(1.18, 1.0, k), lerp(1.08, 1.0, k));
      rf.mouthCav.scale.set(1, lerp(1.4, 1.2, k), 1);
      rf.armR.sh.rotation.x = lerp(-1.5, -0.35, k);
      rf.armL.sh.rotation.x = lerp(-1.16, -0.65, k);
      if (t > 4.78 && !this.ambushFlags.slamSfx) {
        this.ambushFlags.slamSfx = true;
        this.audio.playBodySlam();
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.78;
        this.showSubtitle('لقد... لقد رماني على الأرض...!', 1800);
      }
      this.lookCameraToward(cx, cy, cz, lerp(-2.5, -3.45, k), lerp(2.18, 1.35, k), lerp(-13.5, -13.4, k), lerp(0, 0.54, k));
      this.chokeVignette = lerp(0.92, 0.52, k);
    } else if (t < 5.85) {
      // Phase 6: Stalks right OVER our fallen body & hoists the severed head HIGH overhead!
      const st = (t - 4.95) / 0.9;
      const easeS = easeOut(st);
      if (this.playerHand) this.playerHand.visible = false;
      // Monster steps menacingly close above our fallen body & stares straight down
      rf.root.position.set(lerp(-2.76, -3.35, easeS), 0, lerp(-13.5, -13.38, easeS));
      rf.spine.rotation.x = lerp(0.28, 0.42, easeS);
      rf.head.rotation.x = 0.28;
      rf.head.rotation.z = Math.sin(t * 24) * 0.16;
      rf.jaw.rotation.x = 0.68 + Math.sin(t * 26) * 0.12;
      rf.jaw.scale.set(1.12, 1.24, 1.08);
      // Hoist left arm & severed head HIGH above the camera in a horrifying wind-up!
      rf.armL.sh.rotation.x = lerp(-0.65, -2.55, easeS);
      rf.armL.sh.rotation.z = lerp(-0.18, -0.35, easeS);
      rf.armL.el.rotation.x = lerp(-0.4, -0.22, easeS);
      rf.armR.sh.rotation.x = -0.32;
      rf.severedHead.rotation.z = Math.sin(t * 34) * 0.35;
      rf.faceGlow.intensity = 0.78;
      this.lookCameraToward(
        -3.66,
        0.23,
        -12.72,
        lerp(-3.45, -3.36, easeS),
        lerp(1.35, 2.08, easeS),
        -13.38,
        lerp(0.54, 0.42, easeS),
      );
      this.chokeVignette = lerp(0.52, 0.68, easeS);
    } else if (t < 9.35) {
      // Phase 7: VIOLENT JUMPSCARE HURL straight at our face -> slams & twitches right beside us!
      if (!this.ambushFlags.hurlSfx) {
        this.ambushFlags.hurlSfx = true;
        this.audio.playHeadHurlScare();
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.85;
      }
      if (!this.ambushFlags.headThrown) {
        this.ambushFlags.headThrown = true;
        rf.severedHead.visible = false;
        apartment.thrownHead.visible = true;
      }

      const ht = t - 5.85;
      // Monster whips left arm violently downward at us!
      rf.armL.sh.rotation.x = lerp(-2.55, -0.25, easeOut(Math.min(1, ht / 0.24)));

      const hx0 = -3.32;
      const hy0 = 2.38;
      const hz0 = -13.32;
      const hxPass = -3.74; // whips frighteningly close right past camera at (-3.66, 0.23, -12.72)!
      const hyPass = 0.42;
      const hzPass = -12.98;
      const hxEnd = -4.22;
      const hzEnd = -13.16;

      if (ht < 0.34) {
        // Hurtle straight toward the lens at jumpscare speed!
        const u = ht / 0.34;
        apartment.thrownHead.position.set(
          lerp(hx0, hxPass, u),
          lerp(hy0, hyPass, u * u),
          lerp(hz0, hzPass, u),
        );
        apartment.thrownHead.rotation.set(u * 9.5, u * 7.2, u * 8.4);
      } else if (ht < 0.68) {
        // Brutal floor impact slam & first violent bounce!
        if (!this.ambushFlags.headBounce1) {
          this.ambushFlags.headBounce1 = true;
          this.audio.playHeadThud(1.5);
          this.audio.playBodySlam();
          apartment.headBloodPool.visible = true;
          this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.58;
        }
        const u = (ht - 0.34) / 0.34;
        apartment.thrownHead.position.set(
          lerp(hxPass, hxEnd + 0.08, u),
          0.14 + Math.sin(u * Math.PI) * 0.22,
          lerp(hzPass, hzEnd + 0.04, u),
        );
        apartment.thrownHead.rotation.set(9.5 + u * 3.2, 7.2 + u * 2.1, 8.4 + u * 1.9);
      } else if (ht < 0.96) {
        if (!this.ambushFlags.headBounce2) {
          this.ambushFlags.headBounce2 = true;
          this.audio.playHeadThud(0.75);
        }
        const u = (ht - 0.68) / 0.28;
        apartment.thrownHead.position.set(
          lerp(hxEnd + 0.08, hxEnd, u),
          0.135 + Math.sin(u * Math.PI) * 0.065,
          lerp(hzEnd + 0.04, hzEnd, u),
        );
        apartment.thrownHead.rotation.set(
          lerp(12.7, 0.22, u),
          lerp(9.3, Math.PI * 0.38, u),
          lerp(10.3, Math.PI * 0.44, u),
        );
      } else {
        // Eerie last twitch turning its dead milky eyes straight into the lens!
        const twitch =
          ht > 1.3 && ht < 1.55
            ? Math.sin((ht - 1.3) * 48) * 0.16
            : 0;
        if (ht > 1.32 && !this.ambushFlags.headTwitch) {
          this.ambushFlags.headTwitch = true;
          this.audio.playHeadThud(0.32);
        }
        apartment.thrownHead.position.set(hxEnd, 0.135, hzEnd);
        apartment.thrownHead.rotation.set(
          0.22 + twitch * 0.4,
          Math.PI * 0.38 + twitch,
          Math.PI * 0.44,
        );
        apartment.headBloodPool.visible = true;
        const poolK = Math.min(1, (ht - 0.34) / 2.2);
        apartment.headBloodPool.scale.setScalar(lerp(0.24, 1.3, poolK));
      }

      if (ht > 1.05 && !this.ambushFlags.headSub) {
        this.ambushFlags.headSub = true;
        this.showSubtitle('ما... ما هذا الذي بجانبي...؟!', 3000);
      }

      // Monster slowly straightens & melts backward into the dark shadows
      const retreatK = easeInOut(Math.max(0, (ht - 1.1) / 2.2));
      rf.root.position.set(lerp(-3.35, -5.25, retreatK), 0, lerp(-13.38, -15.2, retreatK));
      rf.jaw.scale.set(1, 1, 1);
      rf.mouthCav.scale.set(1, 1.2, 1);
      if (ht > 3.15) {
        rf.root.visible = false;
      }

      // Camera recoils violently right as head rockets past, then snaps down to stare at it!
      const recoil = ht < 0.42 ? Math.sin((ht / 0.42) * Math.PI) * 0.14 * shakeScale : 0;
      const lookK = easeOut(Math.min(1, Math.max(0, (ht - 0.18) / 0.65)));
      const cx = -3.66 + recoil * 0.6;
      const cy = 0.23 + recoil * 0.4;
      const cz = -12.72 + recoil * 0.8;
      const tx = lerp(-3.36, hxEnd, lookK);
      const ty = lerp(2.08, 0.15, lookK);
      const tz = lerp(-13.38, hzEnd, lookK);
      this.lookCameraToward(cx, cy, cz, tx, ty, tz, lerp(0.42, 0.64, lookK) + recoil);
      this.chokeVignette = lerp(0.68, 0.36, Math.min(1, ht / 2.4));
      if (apartment.lights.mainBed) {
        apartment.lights.mainBed.intensity = lerp(2.4, 0.72, retreatK);
      }
    } else if (t < 11.9) {
      // Phase 8: Losing consciousness — slow heavy heartbeat & eyelids closing to blackness
      const bt = t - 9.35;
      if (!this.ambushFlags.hb1) {
        this.ambushFlags.hb1 = true;
        this.audio.playHeartbeat(0.32);
      }
      if (bt > 1.25 && !this.ambushFlags.hb2) {
        this.ambushFlags.hb2 = true;
        this.audio.playHeartbeat(0.22);
      }
      let b = 0;
      if (bt < 0.7) b = easeInOut(bt / 0.7) * 0.82;
      else if (bt < 1.15) b = lerp(0.82, 0.32, (bt - 0.7) / 0.45);
      else b = easeInOut((bt - 1.15) / 1.05);
      this.blackout = Math.max(0, Math.min(1, b));
      this.chokeVignette = lerp(0.36, 0, Math.min(1, bt / 1.8));
      this.lookCameraToward(-3.66, 0.22, -12.72, -4.22, 0.15, -13.16, 0.64 + bt * 0.04);
    } else if (t < 16.9) {
      // Phase 9: Wake up in bed wondering what happened — was it all just a dream?
      if (!this.ambushFlags.wakeReset) {
        this.ambushFlags.wakeReset = true;
        apartment.thrownHead.visible = false;
        apartment.headBloodPool.visible = false;
        if (this.playerHand) this.playerHand.visible = false;
        if (this.playerHandWound) this.playerHandWound.visible = false;
        rf.root.visible = false;
        rf.severedHead.visible = true;
        rf.jaw.scale.set(1, 1, 1);
        rf.mouthCav.scale.set(1, 1, 1);
        rf.smileL.scale.set(1, 1, 1);
        rf.smileR.scale.set(1, 1, 1);
        rf.root.position.set(-3.05, 0, -13.5);
        rf.root.rotation.y = Math.PI / 2;

        // Close Main Bedroom Door silently so the waking feels uncannily like a dream
        if (apartment.mainBedroomDoor) {
          const d = apartment.mainBedroomDoor;
          d.isOpen = false;
          d.targetRot = d.baseRot;
          d.pivot.rotation.y = d.baseRot;
          d.col.minX = -1.95;
          d.col.maxX = -1.65;
          d.col.minZ = -14.1;
          d.col.maxZ = -12.9;
        }
        if (apartment.lights.mainBed) {
          apartment.lights.mainBed.color.setHex(0xd9cba3);
          apartment.lights.mainBed.intensity = 1.45;
        }
        if (apartment.lights.hall2) {
          apartment.lights.hall2.intensity = 1.4;
        }
        if (apartment.lights.hall3) {
          apartment.lights.hall3.intensity = 1.25;
        }
        this.audio.stopGrabAudio();
        this.audio.setTensionSilence(false);
        this.audio.playCreak({ x: -8.3, y: 0.5, z: -3.55 });
        this.currentRoom = 'غرفة ليلي';
        this.emitSnapshot();
      }

      const wt = t - 11.9;
      if (wt > 0.4 && !this.ambushFlags.wakeSub1) {
        this.ambushFlags.wakeSub1 = true;
        this.showSubtitle('لحظة... سريري؟ ماذا حدث للتو...؟', 2800);
      }
      if (wt > 3.1 && !this.ambushFlags.wakeSub2) {
        this.ambushFlags.wakeSub2 = true;
        this.showSubtitle('هل كان كل ذلك... مجرد حلم؟', 3600);
      }

      let b = 1;
      if (wt < 0.7) b = 1;
      else if (wt < 1.5) b = lerp(1, 0.28, (wt - 0.7) / 0.8);
      else if (wt < 2.0) b = lerp(0.28, 0.72, (wt - 1.5) / 0.5);
      else if (wt < 3.0) b = lerp(0.72, 0.0, (wt - 2.0) / 1.0);
      else b = 0;
      this.blackout = Math.max(0, Math.min(1, b));
      this.chokeVignette = 0;

      const riseK = easeInOut(Math.max(0, (wt - 2.1) / 2.7));
      const cx = lerp(-8.2, -6.5, riseK);
      const cy = lerp(0.88, 1.15, riseK);
      const cz = lerp(-3.5, -0.8, riseK);
      const tx = lerp(-6.2, -1.8, riseK);
      const ty = lerp(2.35, 1.15, riseK);
      const tz = lerp(-2.4, -1.0, riseK);
      this.lookCameraToward(cx, cy, cz, tx, ty, tz, lerp(0.14, 0, riseK));
    } else {
      // Ambush finished — restore full free movement right beside the bed
      this.ambushActive = false;
      this.blackout = 0;
      this.chokeVignette = 0;
      this.horrorFlash = 0;
      if (this.playerHand) this.playerHand.visible = false;
      if (this.playerHandWound) this.playerHandWound.visible = false;
      rf.jaw.scale.set(1, 1, 1);
      rf.mouthCav.scale.set(1, 1, 1);
      rf.smileL.scale.set(1, 1, 1);
      rf.smileR.scale.set(1, 1, 1);
      this.playerPos.set(-6.5, 1.15, -0.8);
      this.playerYaw = Math.atan2(-(-1.8 - -6.5), -(-1.0 - -0.8));
      this.playerPitch = 0;
      cam.rotation.z = 0;
      this.currentRoom = this.detectRoom();
      this.saveProgress();
      this.emitSnapshot();
    }

    // Update listener orientation & emit throttled overlay updates
    cam.getWorldDirection(_lookDir);
    this.audio.updateListener(cam.position, _lookDir, _up);
    const now = performance.now();
    if (now - this.lastOverlayEmit > 100) {
      this.lastOverlayEmit = now;
      this.emitSnapshot();
    }
  }

  private getCurrentObjective(): string | null {
    switch (this.eventsDone.closetQuestStage) {
      case 'open_closet':
        return 'المهمة: افتح الخزانة';
      case 'find_key':
        return 'المهمة: ابحث عن مفتاح الخزانة';
      case 'unlock_closet':
        return 'المهمة: افتح قفل الخزانة';
      case 'revealed':
        return 'تم العثور على جثة الأم داخل الخزانة';
      default:
        return null;
    }
  }

  private handleTalkToLily(): boolean {
    const stage = this.eventsDone.closetQuestStage ?? 'none';
    if (stage === 'open_closet') {
      this.apartmentScene?.lilyRig &&
        setLilyExpression(this.apartmentScene.lilyRig, 'fear');
      this.audio.playLilyPanting(2, this.apartmentScene?.lilyRig.root.position ?? null);
      this.showSubtitle(
        'ليلي: «أرجوك... ابتعد عن الخزانة ولا تفتحها!»',
        4200,
      );
      return true;
    }
    return false;
  }

  private handleClosetInteract(): void {
    const apartment = this.apartmentScene;
    if (
      !apartment ||
      this.lilyClosetActive ||
      this.hallNightmareActive ||
      this.ambushActive ||
      this.bathroomVisionActive ||
      this.closetFlashbackActive
    ) {
      return;
    }
    const stage = this.eventsDone.closetQuestStage ?? 'none';
    const hasKey = this.inventory.some((i) => i.id === 'closet_key');

    if (stage === 'none') {
      return;
    }

    if (stage === 'open_closet') {
      this.triggerLilyClosetEvent();
      return;
    }

    if ((stage === 'find_key' || stage === 'unlock_closet') && !hasKey) {
      this.audio.playPadlockRattle({ x: -8.86, y: 1.06, z: 2.2 });
      apartment.padlockShakeTimer = 0.35;
      this.showSubtitle('إنها مقفلة بقفل ثقيل... أحتاج إلى المفتاح.', 3800);
      return;
    }

    if (hasKey && stage !== 'revealed') {
      this.eventsDone.closetQuestStage = 'revealed';
      this.audio.playUnlockPadlock({ x: -8.86, y: 1.06, z: 2.2 });
      this.scheduleTimeout(() => this.audio.playDoorSound(true), 180);
      this.scheduleTimeout(() => this.audio.playHorrorSting(), 380);
      apartment.setMotherCorpseInCloset(true);
      apartment.openClosetReveal(false);
      this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.48;
      this.showSubtitle('يا إلهي... أمي...؟! ما الذي حدث هنا...؟', 2800);
      this.triggerClosetFlashback();
      this.saveProgress();
      this.emitSnapshot();
    }
  }

  private handlePickupYellowKey(): void {
    const apartment = this.apartmentScene;
    if (!apartment) return;
    const keyPos = apartment.yellowKeyGroup?.position ?? { x: 5.15, y: 0.05, z: -7.45 };
    apartment.hideYellowKey();
    this.audio.playUnlockPadlock({ x: keyPos.x, y: keyPos.y + 0.1, z: keyPos.z });
    this.giveItem({
      id: 'closet_key',
      name: 'مفتاح الخزانة الأصفر',
      desc: 'مفتاح معدني أصفر أسقطه الكيان داخل الحمام. قد يفتح قفل خزانة غرفة ليلي.',
    });
    if (this.eventsDone.closetQuestStage !== 'revealed') {
      this.eventsDone.closetQuestStage = 'unlock_closet';
      apartment.setClosetPromptLabel('فتح قفل الخزانة');
    }
    this.showSubtitle('وجدت مفتاحاً أصفر! ربما يفتح قفل الخزانة.', 4600);
    this.saveProgress();
    this.emitSnapshot();
  }

  private setDemonLeftFistClosed(
    rf: ApartmentSceneController['redFaceRig'],
    closed: boolean,
  ): void {
    const hand = rf.armL.hand;
    if (closed) {
      if (this.savedLeftHandPose.length === 0) {
        const fingerNames = new Set([
          'index_L',
          'middle_L',
          'ring_L',
          'pinky_L',
          'thumb_L',
        ]);
        const saveObj = (obj: THREE.Object3D) => {
          this.savedLeftHandPose.push({
            obj,
            rx: obj.rotation.x,
            ry: obj.rotation.y,
            rz: obj.rotation.z,
          });
        };
        saveObj(hand);
        for (const child of hand.children) {
          if (!fingerNames.has(child.name)) continue;
          saveObj(child);
          for (const sub of child.children) {
            if ((sub as THREE.Group).isGroup) {
              saveObj(sub);
            }
          }
        }
      }

      // Curl all 4 clawed fingers + opposable thumb tightly into a choking fist
      for (const child of hand.children) {
        if (
          child.name === 'index_L' ||
          child.name === 'middle_L' ||
          child.name === 'ring_L' ||
          child.name === 'pinky_L'
        ) {
          child.rotation.x = 1.24;
          child.rotation.z =
            child.name === 'index_L'
              ? 0.08
              : child.name === 'pinky_L'
                ? -0.08
                : 0;
          for (const sub of child.children) {
            if ((sub as THREE.Group).isGroup) {
              sub.rotation.x = 1.24;
              sub.rotation.z = 0;
            }
          }
        } else if (child.name === 'thumb_L') {
          child.rotation.x = 0.94;
          child.rotation.z = 0.24;
          for (const sub of child.children) {
            if ((sub as THREE.Group).isGroup) {
              sub.rotation.x = 1.04;
              sub.rotation.z = -0.16;
            }
          }
        }
      }
      // Orient palm upright & sideways so fingers wrap horizontally around her throat
      hand.rotation.set(1.94, 0, Math.PI / 2);
    } else if (this.savedLeftHandPose.length > 0) {
      for (const entry of this.savedLeftHandPose) {
        entry.obj.rotation.set(entry.rx, entry.ry, entry.rz);
      }
      this.savedLeftHandPose = [];
    } else {
      hand.rotation.set(0, 0, 0);
    }
  }

  private lockMotherNeckToDemonFist(
    rf: ApartmentSceneController['redFaceRig'],
    mother: ApartmentSceneController['motherRig'],
  ): void {
    rf.root.updateMatrixWorld(true);
    // Exact hollow center inside the curled 5-claw fist in wrist_L local coordinates
    this.bathHandWorldTmp.set(0, -0.25, 0.14);
    rf.armL.hand.localToWorld(this.bathHandWorldTmp);

    mother.root.updateMatrixWorld(true);
    // Exact anatomical midpoint of Pale Mother's throat inside mother.spine local space
    this.bathNeckTmp.set(0, 0.645, 0.002);
    mother.spine.localToWorld(this.bathNeckTmp);

    mother.root.position.x += this.bathHandWorldTmp.x - this.bathNeckTmp.x;
    mother.root.position.y += this.bathHandWorldTmp.y - this.bathNeckTmp.y;
    mother.root.position.z += this.bathHandWorldTmp.z - this.bathNeckTmp.z;
    mother.root.updateMatrixWorld(true);
  }

  private triggerBathroomVision(): void {
    const apartment = this.apartmentScene;
    if (!apartment || this.bathroomVisionActive) return;

    this.bathroomVisionActive = true;
    this.bathroomVisionTime = 0;
    this.bathroomVisionFlags = {
      gaspSfx: false,
      turnSfx: false,
      vanishDone: false,
      keyClinkSfx: false,
      keySub: false,
    };
    this.activeTarget = null;
    this.playerVel.set(0, 0, 0);

    // Anchor player smoothly inside the bathroom doorway so both Demon & lifted Mother frame cleanly
    const safeX = Math.max(2.65, Math.min(3.85, this.playerPos.x));
    const safeZ = Math.max(-7.55, Math.min(-6.35, this.playerPos.z));
    this.bathPlayerStartPos.set(safeX, 1.15, safeZ);
    this.bathPlayerStartYaw = this.playerYaw;
    this.bathPlayerStartPitch = this.playerPitch;

    this.bathDemonPos.set(5.45, 0, -7.65);
    this.bathDemonBaseYaw = -0.58;

    const rf = apartment.redFaceRig;
    const mother = apartment.motherRig;

    // Show full Demon body + approved VFX (never purple, never mouth smoke) without the extra severed head prop
    this.setDemonFaceOnly(rf, false);
    rf.root.visible = true;
    rf.severedHead.visible = false;
    rf.state = 'horror';
    rf.mouthMode = 'partial';
    rf.root.position.copy(this.bathDemonPos);
    rf.root.rotation.set(0, this.bathDemonBaseYaw, 0);
    rf.spine.rotation.set(0.06, 0, 0);
    rf.head.rotation.set(0.04, 0, 0);
    rf.armL.sh.rotation.set(-1.92, 0.16, -0.18);
    rf.armL.el.rotation.set(-0.14, 0, 0);
    rf.armR.sh.rotation.set(-0.28, 0, 0.24);
    rf.armR.el.rotation.set(-0.45, 0, 0);
    this.setDemonLeftFistClosed(rf, true);

    // Bring out the REAL Pale Mother rig clamped tightly by her throat inside his closed fist!
    apartment.motherInVision = true;
    mother.root.visible = true;
    mother.root.rotation.set(0, this.bathDemonBaseYaw + Math.PI, 0);
    mother.jaw.rotation.x = 0.36;
    mother.eyeL.lid.rotation.x = -0.18;
    mother.eyeR.lid.rotation.x = -0.18;
    this.lockMotherNeckToDemonFist(rf, mother);

    // Keep the yellow key hidden until the Demon vanishes and drops it
    apartment.setYellowKeyTransform(5.15, 2.2, -7.45, 0, 0, 0, false);

    // Tense cold-dim eerie bathroom atmosphere
    if (apartment.lights.bath) {
      apartment.lights.bath.color.setHex(0xc2c8c2);
      apartment.lights.bath.intensity = 1.05;
    }
    this.audio.setTensionSilence(true);
    this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.48;
    this.chokeVignette = 0.24;
    this.emitSnapshot();
  }

  private updateBathroomVision(dt: number): void {
    const apartment = this.apartmentScene;
    const cam = this.playerCamera;
    if (!apartment || !cam) return;

    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const easeOut = (k: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
    const easeInOut = (k: number) => {
      const c = Math.max(0, Math.min(1, k));
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    };

    this.bathroomVisionTime += dt;
    const t = this.bathroomVisionTime;
    const rf = apartment.redFaceRig;
    const mother = apartment.motherRig;
    const shakeScale = this.settings.reduceShake ? 0 : 1;

    this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.4);

    if (t < 4.15) {
      const isTurning = t >= 2.75;
      const turnK = isTurning ? easeInOut(Math.min(1, (t - 2.75) / 0.45)) : 0;

      if (t >= 0.22 && !this.bathroomVisionFlags.gaspSfx) {
        this.bathroomVisionFlags.gaspSfx = true;
        this.audio.playMotherStruggleGasp(mother.root.position);
      }

      if (isTurning && !this.bathroomVisionFlags.turnSfx) {
        this.bathroomVisionFlags.turnSfx = true;
        this.audio.playHorrorSting();
        this.audio.playHeartbeat(0.36);
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.56;
        if (apartment.lights.bath) {
          apartment.lights.bath.color.setHex(0xe8a8a4);
          apartment.lights.bath.intensity = 1.45;
        }
      }

      // Compute exact yaw toward the player so the Demon turns and locks dead onto us!
      const playerYawFromDemon = Math.atan2(
        this.bathPlayerStartPos.x - this.bathDemonPos.x,
        this.bathPlayerStartPos.z - this.bathDemonPos.z,
      );
      const dYaw = Math.atan2(
        Math.sin(playerYawFromDemon - this.bathDemonBaseYaw),
        Math.cos(playerYawFromDemon - this.bathDemonBaseYaw),
      );
      const curDemonYaw = this.bathDemonBaseYaw + dYaw * turnK;

      rf.root.position.copy(this.bathDemonPos);
      rf.root.rotation.set(0, curDemonYaw, 0);
      rf.mouthMode = isTurning ? 'full_open' : 'partial';
      rf.spine.rotation.set(0.06 + Math.sin(t * 6) * 0.02, 0, Math.sin(t * 5) * 0.015);
      rf.head.rotation.set(
        isTurning ? 0.08 : 0.04,
        isTurning ? 0 : -0.18,
        isTurning ? Math.sin(t * 14) * 0.06 : -0.08,
      );
      // One arm thrust out & upward with CLOSED CLAWED FIST clamped tightly around her throat!
      rf.armL.sh.rotation.set(-1.92 + Math.sin(t * 7) * 0.035, 0.16, -0.18);
      rf.armL.el.rotation.set(-0.14, 0, 0);
      rf.armR.sh.rotation.set(-0.28, 0, 0.24);
      rf.armR.el.rotation.set(-0.45, 0, 0);
      this.setDemonLeftFistClosed(rf, true);

      const struggleAmp = isTurning ? 0.55 : 1.0;
      mother.root.rotation.set(
        Math.sin(t * 10.5) * 0.07 * struggleAmp,
        curDemonYaw + Math.PI + Math.sin(t * 6.8) * 0.2 * struggleAmp,
        Math.cos(t * 9.3) * 0.05 * struggleAmp,
      );
      // Desperate kicking legs dangling high in mid-air
      mother.legL.hip.rotation.set(-0.34 + Math.sin(t * 15.5) * 0.56 * struggleAmp, 0, 0.08);
      mother.legL.knee.rotation.set(0.46 + Math.max(0, Math.cos(t * 15.5)) * 0.65 * struggleAmp, 0, 0);
      mother.legR.hip.rotation.set(-0.34 - Math.sin(t * 15.5) * 0.56 * struggleAmp, 0, -0.08);
      mother.legR.knee.rotation.set(0.46 + Math.max(0, -Math.cos(t * 15.5)) * 0.65 * struggleAmp, 0, 0);
      // Arms clawing desperately up at the Demon's wrist wrapped around her neck
      mother.armL.sh.rotation.set(-1.95 + Math.sin(t * 13.2) * 0.26 * struggleAmp, 0.28, -0.16);
      mother.armL.el.rotation.set(-1.05 + Math.cos(t * 12.1) * 0.24 * struggleAmp, 0, 0);
      mother.armR.sh.rotation.set(-1.92 - Math.sin(t * 12.4) * 0.28 * struggleAmp, -0.28, 0.16);
      mother.armR.el.rotation.set(-1.02 - Math.cos(t * 11.4) * 0.22 * struggleAmp, 0, 0);
      mother.spine.rotation.set(
        0.16 + Math.sin(t * 11) * 0.09 * struggleAmp,
        Math.sin(t * 8.5) * 0.14 * struggleAmp,
        Math.sin(t * 13) * 0.06 * struggleAmp,
      );
      mother.head.rotation.set(
        -0.28 + Math.sin(t * 11.5) * 0.1 * struggleAmp,
        Math.sin(t * 7.8) * 0.12 * struggleAmp,
        Math.cos(t * 9.6) * 0.08 * struggleAmp,
      );
      mother.jaw.rotation.x = 0.32 + Math.abs(Math.sin(t * 10)) * 0.14 * struggleAmp;

      // Exact frame-locked snap keeping Mother's neck buried inside the Demon's closed fist!
      this.lockMotherNeckToDemonFist(rf, mother);

      // Subtle eerie flicker on bathroom ceiling bulb
      if (apartment.lights.bath && !this.settings.reduceFlashing) {
        const flick = Math.sin(t * 36) > 0.88 ? 0.32 : 1.0;
        apartment.lights.bath.intensity = (isTurning ? 1.45 : 1.05) * flick;
      }

      // Gently frame the terrifying scene straight from the doorway
      const camK = easeOut(Math.min(1, t / 0.65));
      const shake = (isTurning ? 0.012 : 0.004) * shakeScale;
      const sx = Math.sin(t * 48) * shake;
      const sy = Math.cos(t * 42) * shake;
      const lookX = lerp(this.bathDemonPos.x, (this.bathDemonPos.x + this.bathHandWorldTmp.x) * 0.5, turnK);
      const lookY = lerp(1.52, 1.82, turnK);
      const lookZ = lerp(this.bathDemonPos.z, (this.bathDemonPos.z + this.bathHandWorldTmp.z) * 0.5, turnK);
      if (camK < 1) {
        const targetYaw = Math.atan2(-(lookX - this.bathPlayerStartPos.x), -(lookZ - this.bathPlayerStartPos.z));
        const yawDiff = Math.atan2(
          Math.sin(targetYaw - this.bathPlayerStartYaw),
          Math.cos(targetYaw - this.bathPlayerStartYaw),
        );
        cam.position.set(this.bathPlayerStartPos.x + sx, 1.15 + sy, this.bathPlayerStartPos.z);
        cam.rotation.y = this.bathPlayerStartYaw + yawDiff * camK;
        cam.rotation.x = lerp(this.bathPlayerStartPitch, 0.18, camK);
        cam.rotation.z = sx * 0.4;
      } else {
        this.lookCameraToward(
          this.bathPlayerStartPos.x + sx,
          1.15 + sy,
          this.bathPlayerStartPos.z,
          lookX,
          lookY,
          lookZ,
          sx * 0.5,
        );
      }
      this.chokeVignette = lerp(0.24, isTurning ? 0.62 : 0.36, Math.min(1, t / 0.8));
    } else if (t < 5.65) {
      // Phase 2: Sudden vanish blink -> YELLOW KEY drops straight down & clinks loudly on bathroom tile floor!
      if (!this.bathroomVisionFlags.vanishDone) {
        this.bathroomVisionFlags.vanishDone = true;
        // Record safe bathroom floor drop coords directly underneath where his fist hovered
        const dropX = Math.max(3.9, Math.min(6.0, this.bathHandWorldTmp.x || 5.15));
        const dropZ = Math.max(-8.1, Math.min(-5.9, this.bathHandWorldTmp.z || -7.45));
        this.bathKeyStartY = Math.max(1.85, Math.min(2.45, this.bathHandWorldTmp.y || 2.18));
        this.bathKeyDropPos.set(dropX, this.bathKeyStartY, dropZ);

        // Instant vanish of BOTH Demon & Mother! Restore Demon's left hand pose cleanly.
        this.setDemonLeftFistClosed(rf, false);
        rf.root.visible = false;
        rf.severedHead.visible = true;
        rf.mouthMode = 'closed';
        rf.state = 'idle';
        mother.root.visible = false;
        apartment.motherInVision = false;

        if (apartment.lights.bath) {
          apartment.lights.bath.color.setHex(0xe4edde);
          apartment.lights.bath.intensity = 1.95;
        }
        this.audio.stopHellScreamAudio();
        this.audio.playStaticBurst(0.2, 0.12);
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.64;
        this.chokeVignette = 0.28;
      }

      const kt = t - 4.15;
      const floorY = 0.032;
      let keyY = floorY;
      let rotX = 0;
      let rotZ = 0;

      if (kt < 0.56) {
        // Accelerating vertical fall under gravity
        const u = kt / 0.56;
        keyY = this.bathKeyStartY - (this.bathKeyStartY - floorY) * (u * u);
        rotX = u * 7.8;
        rotZ = u * 5.2;
      } else if (kt < 0.86) {
        // Loud primary tile strike + first brass bounce!
        if (!this.bathroomVisionFlags.keyClinkSfx) {
          this.bathroomVisionFlags.keyClinkSfx = true;
          this.audio.playKeyDropClink({
            x: this.bathKeyDropPos.x,
            y: 0.05,
            z: this.bathKeyDropPos.z,
          });
        }
        const u = (kt - 0.56) / 0.3;
        keyY = floorY + Math.sin(u * Math.PI) * 0.2;
        rotX = 7.8 + u * 2.4;
        rotZ = 5.2 + u * 1.6;
      } else if (kt < 1.08) {
        // Second smaller metallic bounce
        const u = (kt - 0.86) / 0.22;
        keyY = floorY + Math.sin(u * Math.PI) * 0.075;
        rotX = lerp(10.2, 0, u);
        rotZ = lerp(6.8, 0, u);
      } else {
        keyY = floorY;
        rotX = 0;
        rotZ = 0;
        if (!this.bathroomVisionFlags.keySub) {
          this.bathroomVisionFlags.keySub = true;
          this.showSubtitle('ما... ما الذي رأيته للتو...؟ ذلك المفتاح...!', 4600);
        }
      }

      apartment.setYellowKeyTransform(
        this.bathKeyDropPos.x,
        keyY,
        this.bathKeyDropPos.z,
        rotX,
        Math.PI * 0.24,
        rotZ,
        true,
      );

      // Smoothly tilt player gaze downward following the falling yellow key onto the tiles
      const lookK = easeOut(Math.min(1, kt / 0.65));
      this.lookCameraToward(
        this.bathPlayerStartPos.x,
        1.15,
        this.bathPlayerStartPos.z,
        this.bathKeyDropPos.x,
        lerp(1.45, Math.max(0.08, keyY), lookK),
        this.bathKeyDropPos.z,
        0,
      );
      this.chokeVignette = lerp(0.28, 0, Math.min(1, kt / 0.8));
    } else {
      // Complete vision & restore full free player control with pickable yellow key glowing on the floor
      this.bathroomVisionActive = false;
      this.eventsDone.bathroomVisionDone = true;
      this.blackout = 0;
      this.chokeVignette = 0;
      this.horrorFlash = 0;
      this.audio.setTensionSilence(false);

      apartment.enableYellowKeyAtFloor(
        this.bathKeyDropPos.x,
        0.032,
        this.bathKeyDropPos.z,
      );
      this.playerPos.copy(this.bathPlayerStartPos);
      const dx = this.bathKeyDropPos.x - this.playerPos.x;
      const dy = 0.05 - this.playerPos.y;
      const dz = this.bathKeyDropPos.z - this.playerPos.z;
      this.playerYaw = Math.atan2(-dx, -dz);
      this.playerPitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
      cam.rotation.z = 0;
      this.currentRoom = this.detectRoom();
      this.saveProgress();
      this.emitSnapshot();
    }

    cam.getWorldDirection(_lookDir);
    this.audio.updateListener(cam.position, _lookDir, _up);
    const now = performance.now();
    if (now - this.lastOverlayEmit > 100) {
      this.lastOverlayEmit = now;
      this.emitSnapshot();
    }
  }

  private triggerLilyClosetEvent(): void {
    const apartment = this.apartmentScene;
    if (!apartment || this.lilyClosetActive) return;

    this.lilyClosetActive = true;
    this.lilyClosetTime = 0;
    this.activeTarget = null;
    this.lilyClosetFlags = {
      step1: false,
      step2: false,
      step3: false,
      lilyLine1: false,
      pant1: false,
      playerQ1: false,
      lilyLine2: false,
      pant2: false,
      playerQ2: false,
      pushSfx: false,
      hb1: false,
      wakeSetup: false,
      wakeSub1: false,
      wakeSub2: false,
    };

    const lily = apartment.lilyRig;
    apartment.lilyInCinematic = true;
    lily.root.visible = true;
    setLilyExpression(lily, 'fear');
    // Reset all joints cleanly & spawn Lily bursting in from the bedroom doorway off-camera
    lily.root.position.set(-2.45, 0, -1.0);
    lily.hips.position.y = 0.56;
    lily.armL.sh.rotation.set(0, 0, 0);
    lily.armL.el.rotation.set(0, 0, 0);
    lily.armR.sh.rotation.set(0, 0, 0);
    lily.armR.el.rotation.set(0, 0, 0);
    lily.legL.hip.rotation.set(0, 0, 0);
    lily.legL.knee.rotation.set(0, 0, 0);
    lily.legR.hip.rotation.set(0, 0, 0);
    lily.legR.knee.rotation.set(0, 0, 0);
    lily.mouthJaw.rotation.set(0, 0, 0);
    this.lilyStartPos.copy(lily.root.position);

    // Ensure player stands far enough from the wardrobe so Lily always fits directly between them
    const safePX = Math.max(-7.45, Math.min(-5.8, this.playerPos.x));
    const safePZ = Math.max(0.7, Math.min(3.15, this.playerPos.z));
    this.closetPlayerStartPos.set(safePX, 1.15, safePZ);
    // Position Lily right between the player and the closet facing the player
    const tx = Math.max(-8.42, safePX - 0.92);
    const tz = Math.max(1.25, Math.min(2.85, (safePZ + 2.2) * 0.5));
    this.lilyTargetPos.set(tx, 0, tz);

    // Where the player flies backward when Lily shoves them hard to the floor
    let dx = safePX - tx;
    let dz = safePZ - tz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const px = Math.max(-7.4, Math.min(-3.0, safePX + dx * 1.25));
    const pz = Math.max(-3.0, Math.min(3.1, safePZ + dz * 1.25));
    this.closetPushEndPos.set(px, 0.25, pz);

    this.audio.setTensionSilence(true);
    this.emitSnapshot();
  }

  private updateLilyClosetCinematic(dt: number): void {
    const apartment = this.apartmentScene;
    const cam = this.playerCamera;
    if (!apartment || !cam) return;

    if (!this.awaitingSpace) {
      this.lilyClosetTime += dt;
    }
    const t = this.lilyClosetTime;
    const animT = performance.now() * 0.001;
    const lily = apartment.lilyRig;
    const shakeScale = this.settings.reduceShake ? 0 : 1;
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const easeInOut = (k: number) =>
      k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);

    this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.5);

    if (t < 1.15) {
      // Phase 1: Realistic child sprint from the doorway straight in front of the player!
      const k = easeOut(t / 1.15);
      lily.root.position.lerpVectors(this.lilyStartPos, this.lilyTargetPos, k);
      const runPhase = t * 14.5;
      const moveYaw = Math.atan2(
        this.lilyTargetPos.x - this.lilyStartPos.x,
        this.lilyTargetPos.z - this.lilyStartPos.z,
      );
      const endYaw = Math.atan2(
        this.closetPlayerStartPos.x - this.lilyTargetPos.x,
        this.closetPlayerStartPos.z - this.lilyTargetPos.z,
      );
      const turnBlend = easeInOut(Math.max(0, (k - 0.72) / 0.28));
      const dYaw = Math.atan2(Math.sin(endYaw - moveYaw), Math.cos(endYaw - moveYaw));
      lily.root.rotation.y = moveYaw + dYaw * turnBlend;

      const strideFade = 1 - Math.max(0, (k - 0.84) / 0.16) * 0.65;
      const legSin = Math.sin(runPhase);
      const legCos = Math.cos(runPhase);
      lily.hips.position.y = 0.56 + Math.abs(legSin) * 0.032 * strideFade;
      lily.hips.rotation.y = -legSin * 0.08 * strideFade;
      lily.spine.rotation.set(
        0.22 * strideFade + 0.06,
        legSin * 0.13 * strideFade,
        legSin * 0.03 * strideFade,
      );
      // Proper human legs: hip swings forward (-), knee strictly bends BACKWARD (+)
      lily.legL.hip.rotation.x = -legSin * 0.76 * strideFade;
      lily.legL.knee.rotation.x = (0.14 + Math.max(0, legCos) * 0.96) * strideFade;
      lily.legR.hip.rotation.x = legSin * 0.76 * strideFade;
      lily.legR.knee.rotation.x = (0.14 + Math.max(0, -legCos) * 0.96) * strideFade;
      // Opposite athletic arm pumping with natural bent elbows (~90°)
      lily.armL.sh.rotation.set(legSin * 0.72 * strideFade, 0, -0.09);
      lily.armL.el.rotation.set((-1.16 - Math.max(0, -legSin) * 0.22) * strideFade - 0.25, 0, 0);
      lily.armR.sh.rotation.set(-legSin * 0.72 * strideFade, 0, 0.09);
      lily.armR.el.rotation.set((-1.16 - Math.max(0, legSin) * 0.22) * strideFade - 0.25, 0, 0);
      lily.head.rotation.set(-0.18, -legSin * 0.06 * strideFade, 0);

      if (t > 0.18 && !this.lilyClosetFlags.step1) {
        this.lilyClosetFlags.step1 = true;
        this.audio.playFootstep(0.18, lily.root.position);
      }
      if (t > 0.48 && !this.lilyClosetFlags.step2) {
        this.lilyClosetFlags.step2 = true;
        this.audio.playFootstep(0.22, lily.root.position);
      }
      if (t > 0.8 && !this.lilyClosetFlags.step3) {
        this.lilyClosetFlags.step3 = true;
        this.audio.playFootstep(0.24, lily.root.position);
      }

      const lookY = lerp(1.06, 0.96, k);
      this.lookCameraToward(
        this.closetPlayerStartPos.x,
        1.15,
        this.closetPlayerStartPos.z,
        lily.root.position.x,
        lookY,
        lily.root.position.z,
      );
    } else if (t < 12.0) {
      // Phases 2–4: Natural frightened panting & pleading hands close to chest/sides (NOT stiff forward!)
      const faceYaw = Math.atan2(
        this.closetPlayerStartPos.x - this.lilyTargetPos.x,
        this.closetPlayerStartPos.z - this.lilyTargetPos.z,
      );
      lily.root.position.copy(this.lilyTargetPos);
      lily.root.position.x += Math.sin(t * 32) * 0.004;
      lily.root.rotation.y = faceYaw;

      const pantCycle = Math.sin(animT * 9.8);
      const isLilySpeaking = (t >= 1.15 && t < 3.75) || (t >= 5.8 && t < 9.15);
      const talkEnv = isLilySpeaking
        ? Math.max(0, Math.sin(animT * 14.5) * 0.65 + Math.sin(animT * 22) * 0.35)
        : Math.max(0, pantCycle) * 0.38;
      const pleadGesture = isLilySpeaking ? Math.sin(animT * 5.2) * 0.08 + 0.08 : 0;

      lily.hips.position.y = 0.555 + pantCycle * 0.008;
      lily.hips.rotation.y = 0;
      lily.spine.rotation.set(
        0.09 + pantCycle * 0.032,
        Math.sin(animT * 2.2) * 0.025,
        Math.sin(animT * 18) * 0.008,
      );
      // Planted feet slightly staggered for natural scared balance
      lily.legL.hip.rotation.x = 0.06;
      lily.legL.knee.rotation.x = 0.08;
      lily.legR.hip.rotation.x = -0.09;
      lily.legR.knee.rotation.x = 0.14;
      // Relaxed upper arms near torso with naturally bent elbows holding hands near chest/waist
      lily.armL.sh.rotation.set(
        -0.16 - pleadGesture * 0.6 + pantCycle * 0.03,
        0.08,
        -0.12 - pleadGesture * 0.18,
      );
      lily.armL.el.rotation.set(-0.92 - pleadGesture * 0.8 + pantCycle * 0.04, 0, 0);
      lily.armR.sh.rotation.set(
        -0.22 - pleadGesture * 0.9 + pantCycle * 0.035,
        -0.1,
        0.13 + pleadGesture * 0.22,
      );
      lily.armR.el.rotation.set(-1.02 - pleadGesture * 0.7 - pantCycle * 0.04, 0, 0);

      // Authentic Lily lip-sync matching characters.ts (position.y & mouthCav.scale.y, NOT rotation.x)
      const round = Math.sin(animT * 9.5) * 0.09;
      lily.upperLip.position.y = -0.047 + talkEnv * 0.004;
      lily.upperLip.scale.x = 1.32 - round;
      lily.mouthJaw.position.y = -0.0525 - talkEnv * 0.014;
      lily.mouth.scale.x = 1.26 - round;
      lily.mouth.scale.y = 0.22 + talkEnv * 0.34;
      lily.mouthCav.scale.y = 0.18 + talkEnv * 1.4;
      lily.tongue.visible = talkEnv > 0.28;

      lily.head.rotation.set(
        -0.1 + pantCycle * 0.028,
        t >= 5.8 && t < 9.15 ? Math.sin(animT * 8.5) * 0.15 : Math.sin(animT * 2.8) * 0.04,
        Math.sin(animT * 16) * 0.015,
      );

      if (t >= 1.15 && !this.lilyClosetFlags.lilyLine1) {
        this.lilyClosetFlags.lilyLine1 = true;
        setLilyExpression(lily, 'fear');
        triggerCharacterTalk(lily, 2.5);
        this.showDialogueWait('ليلي: «توقف! أرجوك لا تفتح الخزانة!»', () => {
          this.lilyClosetTime = 3.74;
        });
      }
      if (t >= 1.25 && !this.lilyClosetFlags.pant1) {
        this.lilyClosetFlags.pant1 = true;
        this.audio.playLilyPanting(4, lily.root.position);
      }
      if (t >= 3.75 && !this.lilyClosetFlags.playerQ1) {
        this.lilyClosetFlags.playerQ1 = true;
        this.showDialogueWait('«ما الأمر يا ليلي؟»', () => {
          this.lilyClosetTime = 5.79;
        });
      }
      if (t >= 5.8 && !this.lilyClosetFlags.lilyLine2) {
        this.lilyClosetFlags.lilyLine2 = true;
        setLilyExpression(lily, 'crying');
        triggerCharacterTalk(lily, 3.1);
        this.showDialogueWait('ليلي: «أرجوك... لا تفتحها! أرجوك لا تفتحها!»', () => {
          this.lilyClosetTime = 9.14;
        });
      }
      if (t >= 5.9 && !this.lilyClosetFlags.pant2) {
        this.lilyClosetFlags.pant2 = true;
        this.audio.playLilyPanting(5, lily.root.position);
      }
      if (t >= 9.15 && !this.lilyClosetFlags.playerQ2) {
        this.lilyClosetFlags.playerQ2 = true;
        setLilyExpression(lily, 'shock');
        this.showDialogueWait(
          '«إنكِ تتصرفين بغرابة هذه الأيام... ماذا تخفين؟»',
          () => {
            this.lilyClosetTime = 12.0;
          },
        );
      }

      const camJitter = Math.sin(animT * 14) * 0.004 * shakeScale;
      this.lookCameraToward(
        this.closetPlayerStartPos.x,
        1.15 + camJitter,
        this.closetPlayerStartPos.z,
        lily.root.position.x,
        0.96,
        lily.root.position.z,
      );
    } else if (t < 12.95) {
      // Phase 5: Realistic 3-stage human shove (wind-up -> explosive step push -> follow-through)
      const pt = t - 12.0;
      const windK = easeOut(Math.min(1, pt / 0.2));
      const shoveK = easeOut(Math.max(0, Math.min(1, (pt - 0.18) / 0.2)));
      const recovK = easeInOut(Math.max(0, Math.min(1, (pt - 0.42) / 0.46)));
      const fallK = easeInOut(Math.max(0, Math.min(1, (pt - 0.24) / 0.62)));

      if (pt > 0.24 && !this.lilyClosetFlags.pushSfx) {
        this.lilyClosetFlags.pushSfx = true;
        this.audio.playBodySlam();
        this.audio.playHeadThud(1.1);
        this.horrorFlash = this.settings.reduceFlashing ? 0 : 0.68;
      }

      // Close mouth during effort grunt
      lily.mouthJaw.position.y = -0.0525;
      lily.mouthCav.scale.y = 0.25;
      lily.tongue.visible = false;

      // Step weight forward onto front leg while driving palms straight at chest height
      lily.root.position.set(
        lerp(
          this.lilyTargetPos.x,
          lerp(this.lilyTargetPos.x, this.closetPlayerStartPos.x, 0.36),
          shoveK,
        ),
        0,
        lerp(
          this.lilyTargetPos.z,
          lerp(this.lilyTargetPos.z, this.closetPlayerStartPos.z, 0.36),
          shoveK,
        ),
      );
      lily.hips.position.y = 0.555 - windK * 0.03 + shoveK * 0.015;
      lily.legL.hip.rotation.x = lerp(0.06, -0.44, shoveK);
      lily.legL.knee.rotation.x = lerp(0.18, 0.32, shoveK);
      lily.legR.hip.rotation.x = lerp(-0.09, 0.38, shoveK);
      lily.legR.knee.rotation.x = lerp(0.16, 0.14, shoveK);

      const armShX = pt < 0.18
        ? lerp(-0.18, 0.18, windK)
        : pt < 0.42
          ? lerp(0.18, -1.04, shoveK)
          : lerp(-1.04, -0.26, recovK);
      const armElX = pt < 0.18
        ? lerp(-0.96, -1.36, windK)
        : pt < 0.42
          ? lerp(-1.36, -0.08, shoveK)
          : lerp(-0.08, -0.58, recovK);
      const spineX = pt < 0.18
        ? lerp(0.09, -0.08, windK)
        : pt < 0.42
          ? lerp(-0.08, 0.32, shoveK)
          : lerp(0.32, 0.14, recovK);

      lily.spine.rotation.set(spineX, 0, 0);
      lily.armL.sh.rotation.set(armShX, 0, -0.1);
      lily.armL.el.rotation.set(armElX, 0, 0);
      lily.armR.sh.rotation.set(armShX, 0, 0.1);
      lily.armR.el.rotation.set(armElX, 0, 0);

      const cx = lerp(this.closetPlayerStartPos.x, this.closetPushEndPos.x, fallK);
      const cy = lerp(1.15, 0.24, fallK * fallK);
      const cz = lerp(this.closetPlayerStartPos.z, this.closetPushEndPos.z, fallK);
      this.lookCameraToward(
        cx,
        cy,
        cz,
        lily.root.position.x,
        lerp(0.96, 1.48, fallK),
        lily.root.position.z,
        fallK * 0.56 * shakeScale,
      );

      this.chokeVignette = Math.min(0.85, Math.max(0, pt - 0.16) * 1.4);
      this.blackout = easeInOut(Math.max(0, (pt - 0.42) / 0.48));
    } else if (t < 14.35) {
      // Phase 6: Unconscious blackout — Lily vanishes, padlock locks the closet, mother corpse placed inside
      if (!this.lilyClosetFlags.wakeSetup) {
        this.lilyClosetFlags.wakeSetup = true;
        lily.root.visible = false;
        apartment.lilyInCinematic = false;
        apartment.interactables = apartment.interactables.filter(
          (i) => i.mesh !== lily.root,
        );
        apartment.setClosetPadlocked(true);
        apartment.setMotherCorpseInCloset(true);
        this.eventsDone.closetQuestStage = 'find_key';
        this.saveProgress();
        this.emitSnapshot();
      }
      if (t > 13.0 && !this.lilyClosetFlags.hb1) {
        this.lilyClosetFlags.hb1 = true;
        this.audio.playHeartbeat(0.28);
      }
      this.blackout = 1.0;
      this.chokeVignette = 0;
    } else if (t < 17.9) {
      // Phase 7: Wake up alone on the floor looking at the padlocked closet
      const wt = t - 14.35;
      if (wt > 0.35 && !this.lilyClosetFlags.wakeSub1) {
        this.lilyClosetFlags.wakeSub1 = true;
        this.showSubtitle('ليلي...؟ أين ذهبت؟', 2100);
      }
      if (wt > 2.05 && !this.lilyClosetFlags.wakeSub2) {
        this.lilyClosetFlags.wakeSub2 = true;
        this.showSubtitle(
          'لقد أقفلت الخزانة بقفل ثقيل... عليّ البحث عن المفتاح.',
          3600,
        );
      }

      let b = 1;
      if (wt < 0.65) b = 1;
      else if (wt < 1.35) b = lerp(1, 0.24, (wt - 0.65) / 0.7);
      else if (wt < 1.8) b = lerp(0.24, 0.66, (wt - 1.35) / 0.45);
      else if (wt < 2.65) b = lerp(0.66, 0, (wt - 1.8) / 0.85);
      else b = 0;
      this.blackout = Math.max(0, Math.min(1, b));

      const riseK = easeInOut(Math.max(0, (wt - 1.3) / 2.2));
      const cx = lerp(this.closetPushEndPos.x, this.closetPushEndPos.x + 0.15, riseK);
      const cy = lerp(0.28, 1.15, riseK);
      const cz = this.closetPushEndPos.z;
      this.lookCameraToward(cx, cy, cz, -8.86, 1.06, 2.2, lerp(0.46, 0, riseK));
    } else {
      // Restore full player control facing the padlocked closet
      this.lilyClosetActive = false;
      this.blackout = 0;
      this.chokeVignette = 0;
      this.horrorFlash = 0;
      this.audio.setTensionSilence(false);
      this.playerPos.set(this.closetPushEndPos.x + 0.15, 1.15, this.closetPushEndPos.z);
      this.playerYaw = Math.atan2(-(-8.86 - this.playerPos.x), -(2.2 - this.playerPos.z));
      this.playerPitch = -0.05;
      cam.rotation.z = 0;
      this.currentRoom = this.detectRoom();
      this.saveProgress();
      this.emitSnapshot();
    }

    cam.getWorldDirection(_lookDir);
    this.audio.updateListener(cam.position, _lookDir, _up);
    const now = performance.now();
    if (now - this.lastOverlayEmit > 100) {
      this.lastOverlayEmit = now;
      this.emitSnapshot();
    }
  }

  private resetLilyJoints(lily: ApartmentSceneController['lilyRig']): void {
    lily.hips.position.y = 0.56;
    lily.spine.rotation.set(0, 0, 0);
    lily.head.rotation.set(0, 0, 0);
    lily.armL.sh.rotation.set(0, 0, 0.08);
    lily.armL.el.rotation.set(-0.22, 0, 0);
    lily.armR.sh.rotation.set(0, 0, -0.08);
    lily.armR.el.rotation.set(-0.22, 0, 0);
    lily.legL.hip.rotation.set(0, 0, 0);
    lily.legL.knee.rotation.set(0, 0, 0);
    lily.legR.hip.rotation.set(0, 0, 0);
    lily.legR.knee.rotation.set(0, 0, 0);
    lily.mouthJaw.rotation.set(0, 0, 0);
    lily.mouthJaw.position.y = -0.0525;
    lily.mouthCav.scale.y = 1;
  }

  private resetFatherJoints(father: ApartmentSceneController['fatherRig']): void {
    father.hips.position.y = 1.09;
    father.spine.rotation.set(0, 0, 0);
    father.head.rotation.set(0, 0, 0);
    father.jaw.rotation.set(0, 0, 0);
    father.armL.sh.rotation.order = 'XYZ';
    father.armL.sh.rotation.set(0, 0, 0.06);
    father.armL.el.rotation.set(-0.18, 0, 0);
    father.armR.sh.rotation.order = 'XYZ';
    father.armR.sh.rotation.set(0, 0, -0.06);
    father.armR.el.rotation.set(-0.18, 0, 0);
    father.legL.hip.rotation.set(0, 0, 0);
    father.legL.knee.rotation.set(0, 0, 0);
    father.legR.hip.rotation.set(0, 0, 0);
    father.legR.knee.rotation.set(0, 0, 0);
    father.setRage(0);
  }

  private resetMotherFlashbackJoints(mother: ApartmentSceneController['motherRig']): void {
    mother.hips.position.y = 1.08;
    mother.spine.rotation.set(0, 0, 0);
    mother.head.rotation.set(0, 0, 0);
    mother.jaw.rotation.set(0, 0, 0);
    mother.eyeL.lid.rotation.x = 0;
    mother.eyeR.lid.rotation.x = 0;
    mother.armL.sh.rotation.set(0, 0, 0.06);
    mother.armL.el.rotation.set(-0.16, 0, 0);
    mother.armR.sh.rotation.set(0, 0, -0.06);
    mother.armR.el.rotation.set(-0.16, 0, 0);
    mother.legL.hip.rotation.set(0, 0, 0);
    mother.legL.knee.rotation.set(0, 0, 0);
    mother.legR.hip.rotation.set(0, 0, 0);
    mother.legR.knee.rotation.set(0, 0, 0);
  }

  private triggerClosetFlashback(): void {
    const apartment = this.apartmentScene;
    if (!apartment || this.closetFlashbackActive) return;

    this.closetFlashbackActive = true;
    this.closetFlashbackTime = 0;
    this.slapRecoilTime = -1;
    this.lilyTurnTime = -1;
    this.activeTarget = null;
    this.playerVel.set(0, 0, 0);
    this.closetFlashbackFlags = {
      cryStarted: false,
      crySub2: false,
      lilyShow: false,
      lilyLine1: false,
      playerQ1: false,
      lilyLine2: false,
      playerQ2: false,
      glitchIn: false,
      povReady: false,
      fatherStep1: false,
      fatherStep2: false,
      fatherStep3: false,
      fatherLine1: false,
      motherLine1: false,
      slapSfx: false,
      fatherLine2: false,
      motherLine2: false,
      roarSfx: false,
      hbTransform: false,
      glitchOut: false,
      returned: false,
      endSub: false,
    };

    // Place kneeling camera safely facing the open closet with clear sightline back to the bedroom doorway
    const safeX = Math.max(-7.3, Math.min(-5.6, this.playerPos.x));
    const safeZ = Math.max(1.25, Math.min(2.95, this.playerPos.z));
    this.fbPlayerPos.set(safeX, 1.15, safeZ);

    // Ensure Lily's bedroom door is open so she is clearly visible behind the doorway frame
    const lilyDoor = apartment.doors[0];
    if (lilyDoor) {
      lilyDoor.isOpen = true;
      lilyDoor.targetRot = lilyDoor.baseRot + Math.PI * 0.56;
    }

    // Save living-room lighting so we can restore it cleanly after the flashback ends
    const livingLight = apartment.lights.living;
    if (livingLight) {
      this.fbSavedLivingColor = livingLight.color.getHex();
      this.fbSavedLivingIntensity = livingLight.intensity;
    }
    if (apartment.hemiLight) {
      this.fbSavedHemi = apartment.hemiLight.intensity;
    }

    this.audio.setTensionSilence(true);
    this.glitchAmount = 0;
    this.povLabel = null;
    this.chokeVignette = 0.25;
    this.emitSnapshot();
  }

  private updateClosetFlashback(dt: number): void {
    const apartment = this.apartmentScene;
    const cam = this.playerCamera;
    if (!apartment || !cam) return;

    if (!this.awaitingSpace) {
      this.closetFlashbackTime += dt;
    }
    const t = this.closetFlashbackTime;
    const animT = performance.now() * 0.001;
    const shakeScale = this.settings.reduceShake ? 0.22 : 1.0;
    const flashScale = this.settings.reduceFlashing ? 0 : 1.0;
    const lily = apartment.lilyRig;
    const father = apartment.fatherRig;
    const mother = apartment.motherRig;
    const rf = apartment.redFaceRig;
    const livingLight = apartment.lights.living;
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const easeIn = (k: number) => {
      const x = Math.max(0, Math.min(1, k));
      return x * x * x;
    };
    const easeOut = (k: number) =>
      1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
    const easeInOut = (k: number) => {
      const x = Math.max(0, Math.min(1, k));
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    };

    const closetLookX = -8.85;
    const closetLookY = 0.72;
    const closetLookZ = 2.2;
    const lilyDoorX = -2.18;
    const lilyDoorZ = -0.96;

    // Lily's low unobstructed first-person vantage framing Father & Mother face-to-face clearly
    const lilyPovX = -6.02;
    const lilyPovY = 0.96;
    const lilyPovZ = 10.95;

    const fatherStartX = -2.2;
    const fatherStartZ = 4.9;
    const fatherStopX = -6.66;
    const fatherStopZ = 9.14;
    const motherX = -7.3;
    const motherZ = 9.2;
    const fatherFaceMotherYaw = Math.atan2(motherX - fatherStopX, motherZ - fatherStopZ);
    const motherFaceFatherYaw = Math.atan2(fatherStopX - motherX, fatherStopZ - motherZ);

    if (t < 1.1) {
      // Phase 1: Stunned shock as closet doors swing wide revealing sliced Mother corpse
      const k = easeOut(t / 1.1);
      const tremor = Math.sin(t * 24) * 0.006 * shakeScale;
      this.lookCameraToward(
        this.fbPlayerPos.x + tremor,
        lerp(1.15, 1.02, k),
        this.fbPlayerPos.z,
        closetLookX,
        lerp(1.05, closetLookY, k),
        closetLookZ,
        Math.sin(t * 14) * 0.015 * shakeScale,
      );
      this.horrorFlash = Math.max(0, this.horrorFlash - dt * 1.4);
      this.chokeVignette = lerp(0.25, 0.42, k);
    } else if (t < 8.0) {
      // Phase 2: Player drops heavily to knees and cries loudly for 6.9 seconds (>= 6s required)
      const ct = t - 1.1;
      if (!this.closetFlashbackFlags.cryStarted) {
        this.closetFlashbackFlags.cryStarted = true;
        this.audio.playBodySlam();
        this.audio.playLoudCrying(6.9);
        this.showSubtitle('«لا... لا... أمي...!»', 2800);
      }
      if (ct > 2.6 && !this.closetFlashbackFlags.crySub2) {
        this.closetFlashbackFlags.crySub2 = true;
        this.showSubtitle('(بكاء شديد ونحيب متواصل...)', 4100);
      }

      const dropK = easeInOut(Math.min(1, ct / 0.58));
      const sobWave = Math.sin(ct * 6.8);
      const sobBob = Math.abs(sobWave) * 0.032 * shakeScale;
      const headDrop = (0.08 + Math.sin(ct * 3.4) * 0.05) * shakeScale;
      const eyeY = lerp(1.02, 0.56, dropK) - sobBob;
      const tilt = (0.05 + Math.sin(ct * 4.5) * 0.045) * shakeScale;

      this.lookCameraToward(
        this.fbPlayerPos.x + Math.sin(ct * 9.2) * 0.008 * shakeScale,
        eyeY,
        this.fbPlayerPos.z,
        closetLookX,
        lerp(closetLookY, 0.42, dropK) - headDrop,
        closetLookZ,
        tilt,
      );
      this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.0);
      this.chokeVignette = 0.44 + Math.abs(sobWave) * 0.14;
    } else if (t < 17.5) {
      // Phase 3: Sister Lily appears behind the bedroom doorway confessing in tears
      const lt = t - 8.0;
      if (!this.closetFlashbackFlags.lilyShow) {
        this.closetFlashbackFlags.lilyShow = true;
        this.audio.stopCryingAudio();
        this.lilyTurnTime = 0;
        apartment.lilyInCinematic = true;
        lily.root.visible = true;
        lily.root.position.set(lilyDoorX, 0, lilyDoorZ);
        lily.root.rotation.y = Math.atan2(
          this.fbPlayerPos.x - lilyDoorX,
          this.fbPlayerPos.z - lilyDoorZ,
        );
        this.resetLilyJoints(lily);
        setLilyExpression(lily, 'crying');
      }

      // Advance automatic camera turn timer unconditionally (even while awaiting Space!)
      if (this.lilyTurnTime >= 0) {
        this.lilyTurnTime += dt;
      }
      const lTurn = Math.max(0, this.lilyTurnTime);

      // Dialogue timeline behind the doorway — waits for Space after each line
      if (lt >= 0.3 && !this.closetFlashbackFlags.lilyLine1) {
        this.closetFlashbackFlags.lilyLine1 = true;
        this.showDialogueWait(
          'ليلي: «آسفة على إخفاء الأمر عنك... لكنه هدد بقتلي إن حاولت إخبار أحد.»',
          () => {
            this.closetFlashbackTime = 12.19;
          },
        );
      }
      if (lt >= 4.2 && !this.closetFlashbackFlags.playerQ1) {
        this.closetFlashbackFlags.playerQ1 = true;
        this.showDialogueWait('«من هذا الذي هددكِ؟»', () => {
          this.closetFlashbackTime = 14.09;
        });
      }
      if (lt >= 6.1 && !this.closetFlashbackFlags.lilyLine2) {
        this.closetFlashbackFlags.lilyLine2 = true;
        setLilyExpression(lily, 'fear');
        this.audio.playLilyPanting(2, lily.root.position);
        this.showDialogueWait('ليلي: «إنه... هو!»', () => {
          this.closetFlashbackTime = 15.99;
        });
      }
      if (lt >= 8.0 && !this.closetFlashbackFlags.playerQ2) {
        this.closetFlashbackFlags.playerQ2 = true;
        this.showDialogueWait('«من هو؟!»', () => {
          this.closetFlashbackTime = 17.5;
        });
      }

      // Keep Lily trembling naturally behind the doorway with live lip-sync while waiting for Space
      const breath = Math.sin(animT * 5.2);
      const isLilyTalking = (lt >= 0.3 && lt < 4.2) || (lt >= 6.1 && lt < 8.0);
      const talkEnv = isLilyTalking
        ? Math.max(0, Math.sin(animT * 17.5) * 0.65 + 0.35)
        : 0;
      lily.spine.rotation.x = 0.06 + breath * 0.025;
      lily.head.rotation.x = 0.08 + Math.sin(animT * 3.1) * 0.03;
      lily.head.rotation.y = Math.sin(animT * 2.1) * 0.05;
      lily.armL.sh.rotation.set(-0.42, 0, 0.14);
      lily.armL.el.rotation.set(-1.15, 0, 0.1);
      lily.armR.sh.rotation.set(-0.42, 0, -0.14);
      lily.armR.el.rotation.set(-1.15, 0, -0.1);
      lily.mouthJaw.position.y = -0.0525 - talkEnv * 0.014;
      lily.mouthCav.scale.y = 1 + talkEnv * 0.85;

      // Smooth automatic angular turn from the closet corpse straight onto Lily (NEVER freezes on Space!)
      const turnK = easeInOut(Math.min(1, lTurn / 0.85));
      const camY = 0.58 + breath * 0.01 * shakeScale;
      const fromYaw = Math.atan2(-(closetLookX - this.fbPlayerPos.x), -(closetLookZ - this.fbPlayerPos.z));
      const toYaw = Math.atan2(-(lilyDoorX - this.fbPlayerPos.x), -(lilyDoorZ - this.fbPlayerPos.z));
      const dYaw = Math.atan2(Math.sin(toYaw - fromYaw), Math.cos(toYaw - fromYaw));
      const fromPitch = Math.atan2(0.42 - camY, Math.hypot(closetLookX - this.fbPlayerPos.x, closetLookZ - this.fbPlayerPos.z) || 1);
      const toPitch = Math.atan2(0.94 - camY, Math.hypot(lilyDoorX - this.fbPlayerPos.x, lilyDoorZ - this.fbPlayerPos.z) || 1);
      cam.position.set(this.fbPlayerPos.x, camY, this.fbPlayerPos.z);
      cam.rotation.order = 'YXZ';
      cam.rotation.y = fromYaw + dYaw * turnK;
      cam.rotation.x = lerp(fromPitch, toPitch, turnK);
      cam.rotation.z = Math.sin(animT * 3.4) * 0.012 * shakeScale;
      this.chokeVignette = lerp(0.48, 0.24, turnK);
    } else if (t < 18.4) {
      // Phase 4: Camera Glitch Transition into Lily's first-person POV in the Living Room
      const gt = t - 17.5;
      if (!this.closetFlashbackFlags.glitchIn) {
        this.closetFlashbackFlags.glitchIn = true;
        this.audio.playGlitchTransition();
        this.povLabel = 'من منظور ليلي';
        this.subtitle = null;
        this.emitSnapshot();
      }

      if (gt >= 0.42 && !this.closetFlashbackFlags.povReady) {
        this.closetFlashbackFlags.povReady = true;
        // Hide bedroom Lily & set up the intact living-room flashback cast
        lily.root.visible = false;
        apartment.lilyInCinematic = false;

        father.root.visible = true;
        this.resetFatherJoints(father);
        father.root.position.set(fatherStartX, 0, fatherStartZ);
        father.root.rotation.y = Math.atan2(
          fatherStopX - fatherStartX,
          fatherStopZ - fatherStartZ,
        );

        apartment.motherInVision = true;
        mother.root.visible = true;
        mother.state = 'idle';
        this.resetMotherFlashbackJoints(mother);
        mother.root.position.set(motherX, 0, motherZ);
        mother.root.rotation.y = motherFaceFatherYaw;

        this.setDemonFaceOnly(rf, false);
        rf.root.visible = false;
        rf.severedHead.visible = false;
        rf.state = 'horror';
        rf.mouthMode = 'full_open';

        if (livingLight) {
          livingLight.color.setHex(0xffd78a);
          livingLight.intensity = 2.65;
        }
        if (apartment.hemiLight) {
          apartment.hemiLight.intensity = Math.max(0.85, this.fbSavedHemi);
        }
      }

      // Peak glitch intensity at the midpoint cut
      const gCurve = gt < 0.45 ? gt / 0.45 : 1 - (gt - 0.45) / 0.45;
      this.glitchAmount = Math.max(0, Math.min(1, gCurve * 1.15));
      this.horrorFlash = this.glitchAmount * 0.35 * flashScale;
      this.blackout = gt > 0.34 && gt < 0.54 ? 0.65 : 0;

      if (this.closetFlashbackFlags.povReady) {
        this.lookCameraToward(
          lilyPovX,
          lilyPovY,
          lilyPovZ,
          fatherStartX,
          1.28,
          fatherStartZ,
          (Math.random() - 0.5) * 0.08 * this.glitchAmount * shakeScale,
        );
      } else {
        this.lookCameraToward(
          this.fbPlayerPos.x,
          0.58,
          this.fbPlayerPos.z,
          lilyDoorX,
          0.94,
          lilyDoorZ,
          (Math.random() - 0.5) * 0.08 * this.glitchAmount * shakeScale,
        );
      }
    } else if (t < 21.3) {
      // Phase 5: Father walks heavily into the living room straight up to Mother
      const wt = t - 18.4;
      const walkK = easeInOut(Math.min(1, wt / 2.65));
      this.glitchAmount = Math.max(0, 0.25 - wt * 0.4);
      this.horrorFlash = 0;
      this.blackout = 0;

      const fx = lerp(fatherStartX, fatherStopX, walkK);
      const fz = lerp(fatherStartZ, fatherStopZ, walkK);
      father.root.position.set(fx, 0, fz);
      const walkYaw = Math.atan2(fatherStopX - fatherStartX, fatherStopZ - fatherStartZ);
      father.root.rotation.y =
        walkK < 0.85 ? walkYaw : lerp(walkYaw, fatherFaceMotherYaw, (walkK - 0.85) / 0.15);

      // Heavy angry stride cycle
      const stride = Math.sin(wt * 6.4) * (1 - Math.max(0, (walkK - 0.85) / 0.15));
      father.hips.position.y = 1.09 + Math.abs(stride) * 0.028;
      father.legL.hip.rotation.x = stride * 0.42;
      father.legL.knee.rotation.x = Math.max(0, -stride * 0.35);
      father.legR.hip.rotation.x = -stride * 0.42;
      father.legR.knee.rotation.x = Math.max(0, stride * 0.35);
      father.armL.sh.rotation.x = -stride * 0.3;
      father.armR.sh.rotation.x = stride * 0.3;
      father.spine.rotation.x = 0.08;

      if (wt > 0.35 && !this.closetFlashbackFlags.fatherStep1) {
        this.closetFlashbackFlags.fatherStep1 = true;
        this.audio.playFootstep(0.45, father.root.position);
      }
      if (wt > 1.05 && !this.closetFlashbackFlags.fatherStep2) {
        this.closetFlashbackFlags.fatherStep2 = true;
        this.audio.playFootstep(0.48, father.root.position);
      }
      if (wt > 1.75 && !this.closetFlashbackFlags.fatherStep3) {
        this.closetFlashbackFlags.fatherStep3 = true;
        this.audio.playFootstep(0.52, father.root.position);
      }

      // Mother turns nervously toward him as he approaches
      mother.head.rotation.y = lerp(0.18, 0, walkK);
      mother.spine.rotation.x = lerp(0, 0.04, walkK);
      mother.armL.sh.rotation.set(-0.22 * walkK, 0, 0.08);
      mother.armR.sh.rotation.set(-0.22 * walkK, 0, -0.08);

      // Lily's child-height POV tracks Father walking right up close to Mother
      this.lookCameraToward(
        lilyPovX,
        lilyPovY + Math.sin(animT * 2.1) * 0.008 * shakeScale,
        lilyPovZ,
        lerp(fx, -6.96, walkK * 0.65),
        1.56,
        lerp(fz, 9.16, walkK * 0.65),
        0,
      );
      this.chokeVignette = 0.14;
    } else if (t < 30.8) {
      // Phase 6: Close face-to-face argument, direct palm-to-cheek slap & Space-to-continue dialogues
      const at = t - 21.3;
      this.glitchAmount = 0;
      this.blackout = 0;
      father.root.rotation.y = fatherFaceMotherYaw;
      father.legL.hip.rotation.x = 0;
      father.legL.knee.rotation.x = 0;
      father.legR.hip.rotation.x = 0;
      father.legR.knee.rotation.x = 0;
      father.hips.position.y = 1.09;

      if (at >= 0.1 && !this.closetFlashbackFlags.fatherLine1) {
        this.closetFlashbackFlags.fatherLine1 = true;
        this.showDialogueWait('الأب: «أين النقود؟»', () => {
          this.closetFlashbackTime = 23.49;
        });
      }
      if (at >= 2.2 && !this.closetFlashbackFlags.motherLine1) {
        this.closetFlashbackFlags.motherLine1 = true;
        this.showDialogueWait('الأم: «لقد أنفقتها على أبنائك.»', () => {
          this.closetFlashbackTime = 25.44;
        });
      }
      if (at >= 4.5 && !this.closetFlashbackFlags.slapSfx) {
        this.closetFlashbackFlags.slapSfx = true;
        this.slapRecoilTime = 0;
        this.audio.playFaceSlap();
        this.horrorFlash = 0.45 * flashScale;
      }
      // Advance real-time slap recovery unconditionally (even while awaiting Space!)
      if (this.slapRecoilTime >= 0) {
        this.slapRecoilTime += dt;
      }
      const sr = this.slapRecoilTime;
      if (at >= 5.0 && !this.closetFlashbackFlags.fatherLine2) {
        this.closetFlashbackFlags.fatherLine2 = true;
        this.showDialogueWait('الأب: «دائماً نفس العذر السخيف!»', () => {
          this.closetFlashbackTime = 28.19;
        });
      }
      if (at >= 6.9 && !this.closetFlashbackFlags.motherLine2) {
        this.closetFlashbackFlags.motherLine2 = true;
        this.showDialogueWait(
          'الأم: «تسألني عن النقود وأنت دائماً تنفق المال على شرب الخمر؟!»',
          () => {
            this.closetFlashbackTime = 30.8;
          },
        );
      }

      this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.5);

      // Shared organic conversational phrasing signals
      const breathF = Math.sin(animT * 2.4);
      const phraseF1 = Math.sin(animT * 3.9);
      const phraseF2 = Math.sin(animT * 6.8 + 0.7);
      const breathM = Math.sin(animT * 3.1 + 0.4);
      const phraseM1 = Math.sin(animT * 4.1 + 0.3);
      const phraseM2 = Math.sin(animT * 6.3 + 1.1);

      // Father animation: natural weighted conversational gestures -> pure horizontal YXZ slap -> real-time recovery!
      if (at < 4.15) {
        father.root.position.set(fatherStopX, 0, fatherStopZ);
        father.armR.sh.rotation.order = 'XYZ';
        const isTalkF1 = at >= 0.1 && at < 2.2;
        const talkF = isTalkF1
          ? Math.max(0, Math.sin(animT * 13.5) * 0.65 + Math.sin(animT * 8.2) * 0.35)
          : 0;
        const gestF = isTalkF1 ? 1.0 : 0.22;

        father.jaw.rotation.x = talkF * 0.24;
        father.spine.rotation.set(
          0.11 + breathF * 0.018 + gestF * 0.03 * phraseF1,
          phraseF1 * 0.06 * gestF,
          phraseF2 * 0.018 * gestF,
        );
        father.head.rotation.set(
          -0.02 + phraseF2 * 0.05 * gestF,
          phraseF1 * 0.05 * gestF,
          phraseF1 * 0.035 * gestF,
        );
        // Right arm: natural bent-elbow expressive gesture (NOT a stiff straight stick!)
        father.armR.sh.rotation.set(
          -0.36 - (0.22 + phraseF1 * 0.14) * gestF + breathF * 0.02,
          -0.14 + phraseF2 * 0.12 * gestF,
          -0.12 - (0.08 + phraseF1 * 0.06) * gestF,
        );
        father.armR.el.rotation.set(
          -0.96 - (0.26 + phraseF2 * 0.18) * gestF,
          0,
          0,
        );
        // Left arm: relaxed counterweight near belt/hip with natural bent elbow
        father.armL.sh.rotation.set(
          -0.16 - 0.08 * phraseF1 * gestF + breathF * 0.015,
          0.12,
          0.14 + 0.04 * gestF,
        );
        father.armL.el.rotation.set(-0.74 - 0.16 * gestF + phraseF1 * 0.08 * gestF, 0, 0);
        father.setRage(at > 2.2 ? 0.3 : 0.14);
      } else if (at < 4.44) {
        // Slap windup: armR raised straight up to cheek height & pulled wide back on camera side
        const wk = easeOut((at - 4.15) / 0.29);
        father.root.position.set(fatherStopX + 0.04 * wk, 0, fatherStopZ);
        father.spine.rotation.set(0.06, 0.44 * wk, 0);
        father.head.rotation.set(0, -0.18 * wk, 0);
        father.armR.sh.rotation.order = 'YXZ';
        father.armR.sh.rotation.set(-1.84 * wk, 1.02 * wk, 0.15 * wk);
        father.armR.el.rotation.set(-0.28 * wk, 0, 0);
        father.armL.sh.rotation.set(-0.24 - 0.18 * wk, 0.16, 0.22 * wk);
        father.armL.el.rotation.set(-0.88, 0, 0);
        father.setRage(0.48);
      } else if (sr >= 0 && sr < 0.28) {
        // Direct high-speed palm whip connecting squarely across Mother's cheek (y ≈ 1.88m)!
        const sk = easeOut(sr / 0.28);
        father.root.position.set(lerp(fatherStopX + 0.04, fatherStopX - 0.12, sk), 0, fatherStopZ);
        father.spine.rotation.set(0.16, lerp(0.44, -0.34, sk), 0);
        father.head.rotation.set(0.04, lerp(-0.18, 0.14, sk), 0);
        father.armR.sh.rotation.order = 'YXZ';
        father.armR.sh.rotation.set(-1.84, lerp(1.02, -0.32, sk), 0);
        father.armR.el.rotation.set(lerp(-0.28, -0.06, sk), 0, 0);
        father.armL.sh.rotation.set(-0.36, 0.12, 0.2);
        father.armL.el.rotation.set(-0.96, 0, 0);
        father.jaw.rotation.x = 0.28;
        father.setRage(0.68);
      } else {
        // Real-time natural arm recovery even while awaiting Space on Father's line!
        const rT = Math.max(0, sr - 0.28);
        const recoverK = easeInOut(Math.min(1, rT / 0.65));
        const isTalkF2 = at >= 5.0 && at < 6.9;
        const talkF2 = isTalkF2
          ? Math.max(0, Math.sin(animT * 15) * 0.65 + Math.sin(animT * 9.5) * 0.35)
          : 0;
        const gestF2 = isTalkF2 ? 1.0 : 0.28;

        father.root.position.set(lerp(fatherStopX - 0.12, fatherStopX, recoverK), 0, fatherStopZ);
        father.spine.rotation.set(
          0.12 + breathF * 0.025,
          lerp(-0.34, phraseF1 * 0.07 * gestF2, recoverK),
          phraseF2 * 0.02 * gestF2 * recoverK,
        );
        father.head.rotation.set(
          -0.02 + phraseF2 * 0.06 * gestF2 * recoverK,
          lerp(0.14, phraseF1 * 0.05 * gestF2, recoverK),
          phraseF1 * 0.03 * gestF2 * recoverK,
        );
        father.armR.sh.rotation.order = 'YXZ';
        father.armR.sh.rotation.set(
          lerp(-1.84, -0.46 - (0.14 + phraseF1 * 0.12) * gestF2, recoverK),
          lerp(-0.32, -0.1 + phraseF2 * 0.12 * gestF2, recoverK),
          lerp(0, -0.12, recoverK),
        );
        father.armR.el.rotation.set(
          lerp(-0.06, -1.04 - (0.2 + phraseF2 * 0.18) * gestF2, recoverK),
          0,
          0,
        );
        father.armL.sh.rotation.set(-0.2 + breathF * 0.02, 0.14, 0.16);
        father.armL.el.rotation.set(-0.88 - 0.14 * gestF2 + phraseF1 * 0.06, 0, 0);
        father.jaw.rotation.x = talkF2 * 0.3;
        father.setRage(at >= 6.9 ? Math.min(0.88, 0.56 + Math.sin(animT * 6) * 0.06 + 0.2) : 0.54);
      }

      // Mother animation: organic asymmetric pleading -> slap whip -> REAL-TIME involuntary head recovery -> expressive angry retort!
      if (sr < 0) {
        const isTalkM1 = at >= 2.2 && at < 4.15;
        const talkM = isTalkM1
          ? Math.max(0, Math.sin(animT * 12.8) * 0.65 + Math.sin(animT * 7.8) * 0.35)
          : 0;
        const gestM = isTalkM1 ? 1.0 : 0.2;

        mother.root.position.set(motherX, 0, motherZ);
        mother.jaw.rotation.x = talkM * 0.22;
        mother.eyeL.lid.rotation.x = 0;
        mother.eyeR.lid.rotation.x = 0;
        mother.spine.rotation.set(
          0.05 + breathM * 0.02,
          phraseM1 * 0.045 * gestM,
          phraseM2 * 0.015 * gestM,
        );
        mother.head.rotation.set(
          0.02 + phraseM2 * 0.045 * gestM,
          phraseM1 * 0.05 * gestM,
          -0.04 * gestM + phraseM1 * 0.03 * gestM,
        );
        // Asymmetric soft bent-elbow pleading hands close to torso (never stiff parallel sticks!)
        mother.armR.sh.rotation.set(
          -0.34 - (0.18 + phraseM1 * 0.11) * gestM + breathM * 0.018,
          -0.14 - phraseM2 * 0.08 * gestM,
          -0.11 - 0.06 * gestM,
        );
        mother.armR.el.rotation.set(
          -0.98 - (0.22 + phraseM2 * 0.16) * gestM,
          0,
          0,
        );
        mother.armL.sh.rotation.set(
          -0.28 - (0.15 - phraseM1 * 0.09) * gestM + breathM * 0.018,
          0.14 + phraseM2 * 0.07 * gestM,
          0.1 + 0.05 * gestM,
        );
        mother.armL.el.rotation.set(
          -1.08 - (0.2 - phraseM2 * 0.14) * gestM,
          0,
          0,
        );
      } else if (at < 6.9) {
        // Real-time slap whip & AUTOMATIC involuntary head straightening (independent of Space!)
        const whipIn = easeOut(Math.min(1, sr / 0.13));
        const headRecov = easeInOut(Math.max(0, Math.min(1, (sr - 0.42) / 0.88)));
        const bodyRecov = easeInOut(Math.max(0, Math.min(1, (sr - 0.52) / 1.0)));
        const headAmp = whipIn * (1 - headRecov);
        const bodyAmp = whipIn * (1 - bodyRecov);

        // Step back slightly on impact, then regain balance
        mother.root.position.set(
          motherX - lerp(0.28 * whipIn, 0.12, bodyRecov),
          0,
          motherZ + 0.04 * bodyAmp,
        );
        // Spine twists violently then straightens naturally into stunned upright breath
        mother.spine.rotation.set(
          lerp(-0.14 * whipIn, 0.04, bodyRecov) + breathM * 0.028,
          -0.46 * headAmp,
          0.25 * headAmp,
        );
        // Head involuntarily returns straight back to facing Father — NEVER hangs stuck in mid-air!
        mother.head.rotation.set(
          -0.14 * headAmp + lerp(0.06 * whipIn, 0.02, headRecov),
          -0.86 * headAmp,
          0.38 * headAmp,
        );
        // Eyes briefly wince shut on impact, then reopen glaring hurt
        const wince = whipIn * (1 - easeOut(Math.max(0, Math.min(1, (sr - 0.28) / 0.42))));
        mother.eyeL.lid.rotation.x = wince * 0.42;
        mother.eyeR.lid.rotation.x = wince * 0.42;
        mother.jaw.rotation.x = 0.26 * headAmp;

        // Left hand instinctively flies up to cradle her stinging cheek!
        const touchCheek = easeOut(Math.max(0, Math.min(1, (sr - 0.08) / 0.34)));
        mother.armL.sh.rotation.set(
          lerp(-0.34, -0.78, touchCheek) + breathM * 0.02,
          lerp(0.14, 0.28, touchCheek),
          lerp(0.1, 0.18, touchCheek),
        );
        mother.armL.el.rotation.set(lerp(-1.05, -1.52, touchCheek), 0, 0);
        // Right arm drops softly bent for balance
        mother.armR.sh.rotation.set(
          lerp(-0.38, -0.18, bodyRecov) + breathM * 0.02,
          -0.12,
          -0.18 + 0.06 * bodyRecov,
        );
        mother.armR.el.rotation.set(lerp(-0.52, -0.82, bodyRecov), 0, 0);
      } else {
        // Mother's furious retort: left hand cradles cheek/chest, right arm gestures organically with bent-elbow phrasing!
        const angerK = easeOut(Math.min(1, (at - 6.9) / 0.45));
        const talkM2 = Math.max(0, Math.sin(animT * 15.8) * 0.65 + Math.sin(animT * 9.2) * 0.35);

        mother.root.position.set(lerp(motherX - 0.12, motherX - 0.02, angerK), 0, motherZ);
        mother.eyeL.lid.rotation.x = 0;
        mother.eyeR.lid.rotation.x = 0;
        mother.spine.rotation.set(
          0.1 * angerK + breathM * 0.025,
          phraseM1 * 0.075 * angerK,
          phraseM2 * 0.022 * angerK,
        );
        mother.head.rotation.set(
          -0.03 + phraseM2 * 0.065,
          phraseM1 * 0.06,
          phraseM1 * 0.04,
        );
        mother.jaw.rotation.x = talkM2 * 0.3;

        // Expressive angry right hand (bends & thrusts naturally on emphasis instead of straight stick!)
        mother.armR.sh.rotation.set(
          lerp(-0.2, -0.68 - phraseM1 * 0.18, angerK),
          -0.1 + phraseM2 * 0.16,
          -0.12 - Math.abs(phraseM1) * 0.06,
        );
        mother.armR.el.rotation.set(
          lerp(-0.82, -0.78 - phraseM2 * 0.28, angerK),
          0,
          0,
        );
        // Left hand stays close to stinging cheek/collarbone trembling slightly
        mother.armL.sh.rotation.set(-0.66 + breathM * 0.025, 0.24, 0.14);
        mother.armL.el.rotation.set(-1.46 + breathM * 0.04, 0, 0);
      }

      // Camera subtle flinch right on the slap impact framing both faces at true height (~1.62m)
      const flinch = at >= 4.5 && at < 4.9 ? Math.sin(((at - 4.5) / 0.4) * Math.PI) : 0;
      this.lookCameraToward(
        lilyPovX + flinch * 0.08 * shakeScale,
        lilyPovY - flinch * 0.04 * shakeScale,
        lilyPovZ,
        -6.98,
        1.62,
        9.16,
        flinch * 0.06 * shakeScale,
      );
      this.chokeVignette = 0.16 + flinch * 0.28 + (at >= 6.9 ? 0.18 : 0);
    } else if (t < 34.4) {
      // Phase 7: Horrifying Father -> full Demon transformation (strobe swap + crimson lighting + roar)
      const tt = t - 30.8;
      const k = Math.min(1, tt / 3.6);
      if (!this.closetFlashbackFlags.roarSfx) {
        this.closetFlashbackFlags.roarSfx = true;
        this.audio.playTransformRoar();
        this.subtitle = null;
      }
      if (tt > 1.3 && !this.closetFlashbackFlags.hbTransform) {
        this.closetFlashbackFlags.hbTransform = true;
        this.audio.playHeartbeat(0.42);
      }

      // Living-room lights bleed to pulsing crimson red and violently flicker
      if (livingLight) {
        livingLight.color.setHex(0xd41a18);
        livingLight.intensity =
          (1.2 + Math.sin(tt * 28) * 0.85) * (Math.random() > 0.2 ? 1 : 0.25);
      }
      if (apartment.hemiLight) {
        apartment.hemiLight.intensity = 0.22 + (1 - k) * 0.35;
      }

      // Father convulses violently clutching his face/head, then strobe-swaps into the Demon
      const tremor = (0.04 + k * 0.14) * shakeScale;
      father.setRage(Math.min(1, 0.82 + k * 0.18));
      father.root.position.set(
        fatherStopX + Math.sin(tt * 47) * 0.035,
        0,
        fatherStopZ + Math.cos(tt * 53) * 0.035,
      );
      father.spine.rotation.set(
        0.22 + Math.sin(tt * 31) * 0.18,
        Math.cos(tt * 24) * 0.12,
        Math.sin(tt * 39) * 0.14,
      );
      father.head.rotation.set(-0.28 + Math.sin(tt * 43) * 0.25, Math.cos(tt * 37) * 0.28, 0);
      father.jaw.rotation.x = 0.48 + Math.abs(Math.sin(tt * 22)) * 0.25;
      father.armL.sh.rotation.set(-1.65, 0.45, 0.2);
      father.armL.el.rotation.set(-1.4, 0, 0);
      father.armR.sh.rotation.order = 'XYZ';
      father.armR.sh.rotation.set(-1.65, -0.45, -0.2);
      father.armR.el.rotation.set(-1.4, 0, 0);

      // Keep Demon positioned exactly over Father with full approved body + VFX
      rf.root.position.copy(this.fbDemonBasePos);
      rf.root.rotation.set(0, fatherFaceMotherYaw, 0);
      rf.severedHead.visible = false;
      rf.mouthMode = 'full_open';
      rf.spine.rotation.set(0.24 + Math.sin(tt * 29) * 0.12, 0, 0);
      rf.armL.sh.rotation.set(-0.65, 0.15, 0.36);
      rf.armR.sh.rotation.set(-0.78, -0.15, -0.36);

      // Rapid strobe swap from Father to Demon (pure Demon after tt >= 2.6)
      let showDemon = false;
      if (tt < 0.7) {
        showDemon = false;
      } else if (tt < 2.6) {
        const freq = lerp(7, 22, (tt - 0.7) / 1.9);
        const duty = lerp(0.2, 0.72, (tt - 0.7) / 1.9);
        showDemon = ((tt * freq) % 1) < duty;
      } else {
        showDemon = true;
      }
      father.root.visible = !showDemon;
      rf.root.visible = showDemon;

      // Terrified Mother shrinks back raising her forearms in self-defense
      const shrinkK = easeOut(k);
      mother.root.position.set(motherX - shrinkK * 0.34, 0, motherZ);
      mother.spine.rotation.set(-0.22 * shrinkK, 0, 0);
      mother.head.rotation.set(-0.14 * shrinkK, 0, 0);
      mother.jaw.rotation.x = 0.42 * shrinkK;
      mother.armL.sh.rotation.set(-1.25 * shrinkK, 0.25, 0.35);
      mother.armL.el.rotation.set(-1.35 * shrinkK, 0, 0);
      mother.armR.sh.rotation.set(-1.25 * shrinkK, -0.25, -0.35);
      mother.armR.el.rotation.set(-1.35 * shrinkK, 0, 0);

      this.glitchAmount = Math.min(0.65, (0.1 + k * 0.5) * (showDemon ? 1.25 : 0.65));
      this.horrorFlash = showDemon && tt < 2.6 ? 0.28 * flashScale : 0;
      this.chokeVignette = lerp(0.32, 0.62, k);
      this.lookCameraToward(
        lilyPovX + Math.sin(tt * 38) * 0.025 * shakeScale,
        lilyPovY,
        lilyPovZ,
        -6.85,
        lerp(1.58, 1.72, k),
        9.12,
        Math.sin(tt * 27) * tremor * 0.3,
      );
    } else if (t < 35.02) {
      // Phase 8: Demon lunges violently toward Mother — CUT a split-second BEFORE impact!
      const lt = t - 34.4;
      const lk = easeIn(Math.min(1, lt / 0.62));
      father.root.visible = false;
      rf.root.visible = true;
      rf.severedHead.visible = false;
      rf.mouthMode = 'full_open';
      rf.root.position.set(
        lerp(fatherStopX, motherX + 0.06, lk),
        0,
        lerp(fatherStopZ, motherZ - 0.04, lk),
      );
      rf.root.rotation.set(0, fatherFaceMotherYaw, 0);
      rf.spine.rotation.set(lerp(0.18, 0.55, lk), lerp(0.35, -0.3, lk), 0);
      // Right clawed arm raised overhead lunging down toward Mother
      rf.armR.sh.rotation.set(lerp(-2.5, -1.65, lk), lerp(0.25, -0.25, lk), -0.32);
      rf.armR.el.rotation.set(lerp(-0.45, -0.08, lk), 0, 0);
      rf.armL.sh.rotation.set(-0.95, 0.22, 0.35);

      mother.jaw.rotation.x = 0.54;
      mother.spine.rotation.set(-0.34, 0, 0);

      this.glitchAmount = Math.min(1, lk * 0.85);
      this.chokeVignette = lerp(0.62, 0.82, lk);
      this.lookCameraToward(
        lilyPovX,
        lilyPovY,
        lilyPovZ,
        lerp(-6.88, -7.25, lk),
        1.64,
        9.1,
        Math.sin(lt * 45) * 0.05 * shakeScale,
      );
    } else if (t < 36.05) {
      // Phase 9: Hard glitch cut right before the blow lands -> return to main character's POV
      const rt = t - 35.02;
      if (!this.closetFlashbackFlags.glitchOut) {
        this.closetFlashbackFlags.glitchOut = true;
        this.audio.stopTransformScreamAudio();
        this.audio.playGlitchTransition();
        this.horrorFlash = 0.65 * flashScale;
        this.glitchAmount = 1.0;
        this.blackout = 0.85;
        this.povLabel = null;
        this.emitSnapshot();
      }

      if (rt >= 0.34 && !this.closetFlashbackFlags.returned) {
        this.closetFlashbackFlags.returned = true;
        // Restore apartment cast & lights cleanly back to present-day bedroom
        father.root.visible = false;
        this.resetFatherJoints(father);
        mother.root.visible = false;
        apartment.motherInVision = false;
        this.resetMotherFlashbackJoints(mother);
        rf.root.visible = false;
        rf.severedHead.visible = true;
        rf.mouthMode = 'closed';
        rf.state = 'idle';
        lily.root.visible = false;
        apartment.lilyInCinematic = false;

        if (livingLight) {
          livingLight.color.setHex(this.fbSavedLivingColor);
          livingLight.intensity = this.fbSavedLivingIntensity;
        }
        if (apartment.hemiLight) {
          apartment.hemiLight.intensity = this.fbSavedHemi;
        }
      }

      if (rt >= 0.45 && !this.closetFlashbackFlags.endSub) {
        this.closetFlashbackFlags.endSub = true;
        this.showSubtitle(
          '«ما... ما الذي رأيته للتو...؟ هل كان هذا... ما حدث حقاً؟!»',
          5200,
        );
      }

      const rk = easeOut(Math.max(0, (rt - 0.34) / 0.68));
      this.glitchAmount = Math.max(0, 1 - rk);
      this.blackout = rt < 0.34 ? 0.85 : lerp(0.85, 0, rk);
      this.horrorFlash = Math.max(0, this.horrorFlash - dt * 2.2);
      this.chokeVignette = lerp(0.6, 0, rk);

      // Stand back up cleanly facing the open closet and sliced Mother corpse
      const eyeY = lerp(0.58, 1.15, rk);
      this.lookCameraToward(
        this.fbPlayerPos.x,
        eyeY,
        this.fbPlayerPos.z,
        closetLookX,
        lerp(0.52, 0.9, rk),
        closetLookZ,
        0,
      );
    } else {
      // Restore full player control inside Lily's bedroom
      this.closetFlashbackActive = false;
      this.eventsDone.closetFlashbackDone = true;
      this.povLabel = null;
      this.glitchAmount = 0;
      this.blackout = 0;
      this.chokeVignette = 0;
      this.horrorFlash = 0;
      this.audio.setTensionSilence(false);

      this.playerPos.set(this.fbPlayerPos.x, 1.15, this.fbPlayerPos.z);
      const dx = closetLookX - this.playerPos.x;
      const dy = 0.9 - this.playerPos.y;
      const dz = closetLookZ - this.playerPos.z;
      this.playerYaw = Math.atan2(-dx, -dz);
      this.playerPitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
      cam.rotation.z = 0;
      this.currentRoom = this.detectRoom();
      this.saveProgress();
      this.emitSnapshot();
    }

    cam.getWorldDirection(_lookDir);
    this.audio.updateListener(cam.position, _lookDir, _up);
    const now = performance.now();
    if (now - this.lastOverlayEmit > 100) {
      this.lastOverlayEmit = now;
      this.emitSnapshot();
    }
  }

  private onResize = (): void => {
    this.applyRendererSettings();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.mode === 'preview') {
      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      return;
    }
    if (this.mode !== 'playing' || this.inventoryOpen) return;
    this.isDragging = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    if (document.pointerLockElement !== this.canvas) {
      this.requestLockSafe();
    }
  };

  private onMouseUp = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode === 'preview' && this.previewScene) {
      e.preventDefault();
      this.previewScene.dist = Math.max(
        0.55,
        Math.min(4.2, this.previewScene.dist + e.deltaY * 0.002),
      );
    }
  };

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    this.pointerLocked = locked;
    const inCinematic =
      this.bathroomVisionActive ||
      this.hallNightmareActive ||
      this.ambushActive ||
      this.lilyClosetActive ||
      this.closetFlashbackActive;
    if (
      this.wasPointerLocked &&
      !locked &&
      this.mode === 'playing' &&
      !this.inventoryOpen &&
      !inCinematic
    ) {
      this.pauseGame();
    }
    this.wasPointerLocked = locked;
    this.emitSnapshot();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.mode === 'preview' && this.isDragging && this.previewScene) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.previewScene.yaw -= dx * 0.008;
      this.previewScene.pitch = Math.max(
        -0.5,
        Math.min(0.8, this.previewScene.pitch + dy * 0.006),
      );
      return;
    }
    if (
      this.mode !== 'playing' ||
      this.inventoryOpen ||
      this.bathroomVisionActive ||
      this.hallNightmareActive ||
      this.ambushActive ||
      this.lilyClosetActive ||
      this.closetFlashbackActive
    ) {
      return;
    }
    const locked = document.pointerLockElement === this.canvas;
    if (locked) {
      this.playerYaw -= e.movementX * 0.0022;
      this.playerPitch -= e.movementY * 0.0022;
    } else if (this.isDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.playerYaw -= dx * 0.004;
      this.playerPitch -= dy * 0.004;
    } else {
      return;
    }
    this.playerPitch = Math.max(
      -Math.PI / 2.2,
      Math.min(Math.PI / 2.2, this.playerPitch),
    );
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.rebindingActive) return;

    if (
      this.mode === 'playing' &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(
        e.code,
      )
    ) {
      e.preventDefault();
    }
    this.keys[e.code] = true;
    const b = this.settings.binds;

    if (this.mode === 'inspect' && (e.code === b.interact || e.code === 'Escape')) {
      this.closeInspect();
      return;
    }
    if (
      e.code === 'Escape' &&
      this.mode === 'playing' &&
      document.pointerLockElement !== this.canvas
    ) {
      if (this.inventoryOpen) {
        this.inventoryOpen = false;
        window.dispatchEvent(new CustomEvent('bp2-close-inventory'));
      } else {
        this.pauseGame();
      }
      return;
    }
    if (this.mode === 'playing') {
      if (e.code === 'Space' && !e.repeat && this.awaitingSpace && !this.inventoryOpen) {
        const cb = this.spaceAdvanceCallback;
        this.awaitingSpace = false;
        this.spaceAdvanceCallback = null;
        this.subtitle = null;
        if (cb) cb();
        this.emitSnapshot();
        return;
      }
      if (
        e.code === b.interact &&
        this.activeTarget &&
        !this.inventoryOpen &&
        !this.lilyClosetActive &&
        !this.hallNightmareActive &&
        !this.ambushActive &&
        !this.bathroomVisionActive &&
        !this.closetFlashbackActive
      ) {
        this.activeTarget.onUse();
      }
      if (
        e.code === b.flashlight &&
        this.hasFlashlight &&
        this.flashlight &&
        !this.inventoryOpen
      ) {
        this.flashlightOn = !this.flashlightOn;
        this.flashlight.intensity = this.flashlightOn ? 2.4 : 0;
        this.audio.playClick();
        this.emitSnapshot();
      }
      if (e.code === b.inventory) {
        window.dispatchEvent(new CustomEvent('bp2-toggle-inventory'));
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglLost = true;
    this.emitSnapshot();
  };

  private onContextRestored = (): void => {
    this.webglLost = false;
    this.emitSnapshot();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer?.getContext() as
      | WebGL2RenderingContext
      | null
      | undefined;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = () => {
      if (this.disposed || !this.renderer) return;
      const now = performance.now();
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      const w = this.container.clientWidth || 16;
      const h = this.container.clientHeight || 9;
      const aspect = w / h;

      if (!this.webglLost) {
        if (this.mode === 'menu' && this.menuScene) {
          this.menuScene.update(dt, aspect);
          this.renderer.render(this.menuScene.scene, this.menuScene.camera);
        } else if (this.mode === 'preview' && this.previewScene) {
          this.previewScene.update(dt, aspect);
          this.renderer.render(
            this.previewScene.scene,
            this.previewScene.camera,
          );
        } else if (
          (this.mode === 'playing' ||
            this.mode === 'pause' ||
            this.mode === 'inspect') &&
          this.apartmentScene &&
          this.playerCamera
        ) {
          if (this.mode === 'playing' && !this.inventoryOpen) {
            if (this.hallNightmareActive) {
              this.apartmentScene.update(
                dt,
                this.playerCamera.position,
                this.playerCamera.rotation.y,
                this.playerCamera,
                this.renderer,
              );
              this.updateHallwayNightmare(dt);
            } else if (this.ambushActive) {
              this.apartmentScene.update(
                dt,
                this.playerCamera.position,
                this.playerCamera.rotation.y,
                this.playerCamera,
                this.renderer,
              );
              this.updateAmbushCinematic(dt);
            } else if (this.lilyClosetActive) {
              this.apartmentScene.update(
                dt,
                this.playerCamera.position,
                this.playerCamera.rotation.y,
                this.playerCamera,
                this.renderer,
              );
              this.updateLilyClosetCinematic(dt);
            } else if (this.bathroomVisionActive) {
              this.apartmentScene.update(
                dt,
                this.playerCamera.position,
                this.playerCamera.rotation.y,
                this.playerCamera,
                this.renderer,
              );
              this.updateBathroomVision(dt);
            } else if (this.closetFlashbackActive) {
              this.apartmentScene.update(
                dt,
                this.playerCamera.position,
                this.playerCamera.rotation.y,
                this.playerCamera,
                this.renderer,
              );
              this.updateClosetFlashback(dt);
            } else {
              this.updatePlayer(dt);
              this.apartmentScene.update(
                dt,
                this.playerPos,
                this.playerYaw,
                this.playerCamera,
                this.renderer,
              );
              this.updateHorrorDirector(dt);
            }
          }
          this.renderer.render(this.apartmentScene.scene, this.playerCamera);
        }
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.clearHorrorTimers();
    if (this.subtitleTimer !== null) window.clearTimeout(this.subtitleTimer);
    if (this.whisperTimer !== null) window.clearTimeout(this.whisperTimer);

    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener(
      'webglcontextrestored',
      this.onContextRestored,
    );

    this.menuScene?.dispose();
    this.previewScene?.dispose();
    this.apartmentScene?.dispose();
    this.envRT?.dispose();
    this.audio.dispose();
    this.renderer?.dispose();
    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}
