import type { GameSettings } from './types';

interface SpatialPos {
  x: number;
  y: number;
  z: number;
}

export class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private dialogueGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientNodes: AudioScheduledSourceNode[] = [];
  private ambientMutedForTension = false;
  private getSettings: () => GameSettings;
  private grabAudio: HTMLAudioElement | null = null;
  private transformScreamAudio: HTMLAudioElement | null = null;
  private hellScreamAudio: HTMLAudioElement | null = null;
  private cryingAudio: HTMLAudioElement | null = null;
  private static readonly GRAB_SFX_URL =
    '/assets/aistudio/597b60b28302b_9a1fc78a.mp3';
  private static readonly TRANSFORM_SCREAM_SFX_URL =
    '/assets/aistudio/exe-scream_05018255.mp3';
  private static readonly HELL_SCREAM_SFX_URL =
    '/assets/aistudio/hell-scream_7be5ee03.mp3';
  private static readonly CRYING_SFX_URL =
    '/assets/aistudio/left_4_dead_witch_190cb9a2.mp3';

  constructor(getSettings: () => GameSettings) {
    this.getSettings = getSettings;
  }

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.dialogueGain = this.ctx.createGain();

    this.musicGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.dialogueGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.updateVolumes();

    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    if (!this.grabAudio && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(HorrorAudioEngine.GRAB_SFX_URL);
        audio.preload = 'auto';
        const s = this.getSettings();
        audio.volume = Math.max(0, Math.min(1, s.masterVol * s.sfxVol));
        this.grabAudio = audio;
      } catch {
        this.grabAudio = null;
      }
    }

    if (!this.transformScreamAudio && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(HorrorAudioEngine.TRANSFORM_SCREAM_SFX_URL);
        audio.preload = 'auto';
        audio.loop = true;
        const s = this.getSettings();
        audio.volume = Math.max(0, Math.min(1, s.masterVol * s.sfxVol));
        this.transformScreamAudio = audio;
      } catch {
        this.transformScreamAudio = null;
      }
    }

    if (!this.hellScreamAudio && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(HorrorAudioEngine.HELL_SCREAM_SFX_URL);
        audio.preload = 'auto';
        audio.loop = true;
        const s = this.getSettings();
        audio.volume = Math.max(0, Math.min(1, s.masterVol * s.sfxVol));
        this.hellScreamAudio = audio;
      } catch {
        this.hellScreamAudio = null;
      }
    }

    if (!this.cryingAudio && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(HorrorAudioEngine.CRYING_SFX_URL);
        audio.preload = 'auto';
        audio.loop = true;
        const s = this.getSettings();
        audio.volume = Math.max(0, Math.min(1, s.masterVol * s.sfxVol));
        this.cryingAudio = audio;
      } catch {
        this.cryingAudio = null;
      }
    }
  }

  public updateVolumes(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.musicGain ||
      !this.sfxGain ||
      !this.dialogueGain
    ) {
      return;
    }
    const s = this.getSettings();
    const mult = this.ambientMutedForTension ? 0.15 : 1.0;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(s.masterVol, now, 0.08);
    this.musicGain.gain.setTargetAtTime(s.musicVol * mult, now, 0.3);
    this.sfxGain.gain.setTargetAtTime(s.sfxVol, now, 0.08);
    this.dialogueGain.gain.setTargetAtTime(s.dialogueVol, now, 0.08);
    if (this.grabAudio) {
      this.grabAudio.volume = Math.max(0, Math.min(1, s.masterVol * s.sfxVol));
    }
    if (this.transformScreamAudio) {
      this.transformScreamAudio.volume = Math.max(
        0,
        Math.min(1, s.masterVol * s.sfxVol),
      );
    }
    if (this.hellScreamAudio) {
      this.hellScreamAudio.volume = Math.max(
        0,
        Math.min(1, s.masterVol * s.sfxVol),
      );
    }
    if (this.cryingAudio) {
      this.cryingAudio.volume = Math.max(
        0,
        Math.min(1, s.masterVol * s.sfxVol),
      );
    }
  }

  public setTensionSilence(active: boolean): void {
    if (this.ambientMutedForTension === active) return;
    this.ambientMutedForTension = active;
    this.updateVolumes();
  }

  public updateListener(
    pos: SpatialPos,
    forward: SpatialPos,
    up: SpatialPos,
  ): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    }
  }

  private createPositionalPanner(
    x: number,
    y: number,
    z: number,
    maxDist = 14,
  ): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 1.2;
    p.maxDistance = maxDist;
    p.rolloffFactor = 1.5;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    }
    return p;
  }

  public playClick(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.035);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playStaticBurst(
    dur = 0.25,
    vol = 0.08,
    pos: SpatialPos | null = null,
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600;
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(g);
    if (pos) {
      const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 12);
      g.connect(p);
      p.connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    src.start(now, Math.random(), dur);
  }

  public playFootstep(vol = 0.12, pos: SpatialPos | null = null): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(lp);
    lp.connect(g);
    if (pos) {
      const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 14);
      g.connect(p);
      p.connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    src.start(now, Math.random(), 0.1);
  }

  public playDoorSound(open: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 120 : 185, now);
    osc.frequency.linearRampToValueAtTime(open ? 210 : 95, now + 0.25);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playCreak(pos: SpatialPos | null = null): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160 + Math.random() * 40, now);
    osc.frequency.linearRampToValueAtTime(115, now + 0.32);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(g);
    if (pos) {
      const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 12);
      g.connect(p);
      p.connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playKnock(pos: SpatialPos): void {
    if (!this.ctx || !this.sfxGain) return;
    [0, 0.22, 0.44].forEach((d) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t = this.ctx.currentTime + d;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(95, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.08);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 16);
      osc.connect(g);
      g.connect(p);
      p.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playMetallicClatter(pos: SpatialPos): void {
    if (!this.ctx || !this.sfxGain) return;
    [480, 740, 1120].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t = this.ctx.currentTime + idx * 0.05;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 12);
      osc.connect(g);
      g.connect(p);
      p.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  public playHorrorSting(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [110, 116, 233].forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 1.4);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 1.6);
    });
  }

  public playMonsterRoar(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Deep guttural sub-roar + discordant metallic shriek
    const freqs = [58, 86, 134, 277, 512];
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = i < 2 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f * 0.92, now);
      osc.frequency.linearRampToValueAtTime(f * (i < 2 ? 0.62 : 1.18), now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, f * 0.45), now + 1.75);
      filt.type = i < 2 ? 'lowpass' : 'bandpass';
      filt.frequency.value = i < 2 ? 420 : 1200 + i * 240;
      filt.Q.value = i < 2 ? 2.2 : 4.5;
      const peak = i < 2 ? 0.24 : 0.085;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.12);
      g.gain.setValueAtTime(peak * 0.85, now + 0.95);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 1.9);
    });

    // Harsh distorted breathy rasp layer
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(340, now + 1.7);
      bp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.32, now + 0.09);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.75);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      src.start(now, 0, 1.8);
    }
  }

  public playNeckGrabTerror(): void {
    this.init();

    // Play the user-supplied grab horror audio clip prominently
    if (this.grabAudio) {
      try {
        const s = this.getSettings();
        this.grabAudio.volume = Math.max(0, Math.min(1, s.masterVol * s.sfxVol));
        this.grabAudio.currentTime = 0;
        const p = this.grabAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.playProceduralNeckGrabFallback();
          });
        }
        return;
      } catch {
        // Fall through to procedural fallback below
      }
    }

    this.playProceduralNeckGrabFallback();
  }

  private playProceduralNeckGrabFallback(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Brutal chest-punch sub-drop + screeching metallic sting
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.36, now + 0.015);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;
    sub.connect(lp);
    lp.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.6);

    // Dissonant razor violin screech on grab
    [311, 329, 659, 987, 1396].forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f * 0.88, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.16, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 1.05);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * 1.1;
      bp.Q.value = 3.2;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.095, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 1.15);
    });

    // Gasping choke burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.45);
      bp.Q.value = 2.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.32, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      src.start(now, 0, 0.52);
    }
  }

  public playUnnaturalJawRoar(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Dislocating jaw bone cracks right before the shriek
    [0, 0.11, 0.21].forEach((off, idx) => {
      if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      const t = now + off;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800 + idx * 550;
      bp.Q.value = 4.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.34, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(t, 0, 0.09);
    });

    // Trembling FM-modulated demonic shriek + sub growl
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 34;
    lfoGain.gain.value = 58;
    lfo.connect(lfoGain);
    lfo.start(now + 0.08);
    lfo.stop(now + 1.55);

    [66, 98, 220, 440, 784].forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = i < 2 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f * 0.8, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * (i < 2 ? 0.56 : 1.38), now + 0.38);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f * 0.5), now + 1.45);
      lfoGain.connect(osc.frequency);
      filt.type = i < 2 ? 'lowpass' : 'bandpass';
      filt.frequency.value = i < 2 ? 480 : 1550 + i * 260;
      filt.Q.value = i < 2 ? 2.6 : 3.8;
      const peak = i < 2 ? 0.28 : 0.11;
      g.gain.setValueAtTime(0.001, now + 0.08);
      g.gain.linearRampToValueAtTime(peak, now + 0.2);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + 0.08);
      osc.stop(now + 1.55);
    });
  }

  public playBiteCrunch(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Two wet snapping bone-crunch bursts + visceral meat tear
    [0, 0.065].forEach((off, i) => {
      if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      const t = now + off;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(i === 0 ? 1250 : 2100, t);
      bp.frequency.exponentialRampToValueAtTime(340, t + 0.18);
      bp.Q.value = 1.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.48 : 0.42, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(t, 0, 0.26);
    });

    // Hard jaw-slam bass snap
    const snap = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(160, now);
    snap.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    sg.gain.setValueAtTime(0.48, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    snap.connect(sg);
    sg.connect(this.sfxGain);
    snap.start(now);
    snap.stop(now + 0.24);
  }

  public playHeadHurlScare(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Fast violent air whoosh straight past ears
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(240, now + 0.34);
      bp.Q.value = 1.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.44, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(now, 0, 0.4);
    }

    // Sudden shocking high-pitched jumpscare blast!
    [415, 440, 880, 1244].forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f * 1.12, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 0.65);
      g.gain.setValueAtTime(0.001, now + 0.02);
      g.gain.linearRampToValueAtTime(0.11, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + 0.02);
      osc.stop(now + 0.76);
    });
  }

  public playBodySlam(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.6);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.38, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxGain);
      src.start(now, 0, 0.36);
    }
  }

  public playHeadThud(strength = 1.0): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24 * strength, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playHeartbeat(intensity = 0.28): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [0, 0.2].forEach((offset, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 64 : 52, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.16);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(intensity * (i === 0 ? 1 : 0.72), t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public playLilyPanting(cycles = 3, pos: SpatialPos | null = null): void {
    this.init();
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < cycles; i++) {
      // Rapid frightened inhale + shaky exhale
      const tIn = now + i * 0.56;
      const tOut = tIn + 0.24;

      const sIn = this.ctx.createBufferSource();
      sIn.buffer = this.noiseBuffer;
      const bpIn = this.ctx.createBiquadFilter();
      bpIn.type = 'bandpass';
      bpIn.frequency.setValueAtTime(1450, tIn);
      bpIn.frequency.linearRampToValueAtTime(2150, tIn + 0.18);
      bpIn.Q.value = 2.6;
      const gIn = this.ctx.createGain();
      gIn.gain.setValueAtTime(0.001, tIn);
      gIn.gain.linearRampToValueAtTime(0.11, tIn + 0.06);
      gIn.gain.exponentialRampToValueAtTime(0.001, tIn + 0.21);
      sIn.connect(bpIn);
      bpIn.connect(gIn);

      const sOut = this.ctx.createBufferSource();
      sOut.buffer = this.noiseBuffer;
      const bpOut = this.ctx.createBiquadFilter();
      bpOut.type = 'bandpass';
      bpOut.frequency.setValueAtTime(1180, tOut);
      bpOut.frequency.linearRampToValueAtTime(680, tOut + 0.24);
      bpOut.Q.value = 2.0;
      const gOut = this.ctx.createGain();
      gOut.gain.setValueAtTime(0.001, tOut);
      gOut.gain.linearRampToValueAtTime(0.14, tOut + 0.05);
      gOut.gain.exponentialRampToValueAtTime(0.001, tOut + 0.28);
      sOut.connect(bpOut);
      bpOut.connect(gOut);

      if (pos) {
        const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 10);
        gIn.connect(p);
        gOut.connect(p);
        p.connect(this.sfxGain);
      } else {
        gIn.connect(this.sfxGain);
        gOut.connect(this.sfxGain);
      }
      sIn.start(tIn, Math.random() * 0.5, 0.23);
      sOut.start(tOut, Math.random() * 0.5, 0.3);
    }
  }

  public playPadlockRattle(pos: SpatialPos | null = null): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [0, 0.09, 0.19].forEach((d, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + d;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 1 ? 680 : 490, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.06);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 920;
      bp.Q.value = 3.0;
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(bp);
      bp.connect(g);
      if (pos) {
        const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 10);
        g.connect(p);
        p.connect(this.sfxGain);
      } else {
        g.connect(this.sfxGain);
      }
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  public playUnlockPadlock(pos: SpatialPos | null = null): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [
      { t: 0, f1: 720, f2: 1180, dur: 0.07, vol: 0.14 },
      { t: 0.13, f1: 420, f2: 190, dur: 0.11, vol: 0.18 },
      { t: 0.3, f1: 980, f2: 640, dur: 0.12, vol: 0.09 },
    ].forEach((hit) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + hit.t;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hit.f1, t);
      osc.frequency.exponentialRampToValueAtTime(hit.f2, t + hit.dur);
      g.gain.setValueAtTime(hit.vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + hit.dur + 0.02);
      osc.connect(g);
      if (pos) {
        const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 12);
        g.connect(p);
        p.connect(this.sfxGain);
      } else {
        g.connect(this.sfxGain);
      }
      osc.start(t);
      osc.stop(t + hit.dur + 0.03);
    });
  }

  public playKeyDropClink(pos: SpatialPos | null = null): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Realistic brass key hitting hard bathroom tile: primary strike + 2 rapid diminishing bounces
    const bounces = [
      { t: 0.0, vol: 0.24, pitch: 1.0 },
      { t: 0.16, vol: 0.14, pitch: 1.08 },
      { t: 0.28, vol: 0.075, pitch: 0.96 },
    ];
    bounces.forEach((b) => {
      [2380, 3420, 4860].forEach((freq, idx) => {
        if (!this.ctx || !this.sfxGain) return;
        const t = now + b.t;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq * b.pitch, t);
        osc.frequency.exponentialRampToValueAtTime(freq * b.pitch * 0.94, t + 0.24);
        const peak = b.vol * (idx === 0 ? 0.8 : idx === 1 ? 0.45 : 0.25);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.26 - idx * 0.05);
        osc.connect(g);
        if (pos) {
          const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 12);
          g.connect(p);
          p.connect(this.sfxGain);
        } else {
          g.connect(this.sfxGain);
        }
        osc.start(t);
        osc.stop(t + 0.28);
      });
    });
  }

  public playMotherStruggleGasp(pos: SpatialPos | null = null): void {
    this.init();

    // Play the user-supplied scream audio prominently while the demon chokes the struggling mother
    if (this.hellScreamAudio) {
      try {
        const s = this.getSettings();
        this.hellScreamAudio.volume = Math.max(
          0,
          Math.min(1, s.masterVol * s.sfxVol),
        );
        this.hellScreamAudio.loop = true;
        this.hellScreamAudio.currentTime = 0;
        const p = this.hellScreamAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.playProceduralMotherStruggleFallback(pos);
          });
        }
        return;
      } catch {
        // Fall through to procedural fallback below
      }
    }

    this.playProceduralMotherStruggleFallback(pos);
  }

  private playProceduralMotherStruggleFallback(
    pos: SpatialPos | null = null,
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    [0, 0.72, 1.48].forEach((off, idx) => {
      if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      const t = now + off;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(idx === 1 ? 1150 : 920, t);
      bp.frequency.exponentialRampToValueAtTime(480, t + 0.36);
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      src.connect(bp);
      bp.connect(g);
      if (pos) {
        const p = this.createPositionalPanner(pos.x, pos.y, pos.z, 12);
        g.connect(p);
        p.connect(this.sfxGain);
      } else {
        g.connect(this.sfxGain);
      }
      src.start(t, Math.random() * 0.5, 0.45);
    });
  }

  public playLoudCrying(durationSec = 6.8): void {
    this.init();

    // Play the user-supplied crying audio on loop until the crying phase ends
    if (this.cryingAudio) {
      try {
        const s = this.getSettings();
        this.cryingAudio.volume = Math.max(
          0,
          Math.min(1, s.masterVol * s.sfxVol),
        );
        this.cryingAudio.loop = true;
        this.cryingAudio.currentTime = 0;
        const p = this.cryingAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.playProceduralLoudCryingFallback(durationSec);
          });
        }
        return;
      } catch {
        // Fall through to procedural fallback below
      }
    }

    this.playProceduralLoudCryingFallback(durationSec);
  }

  private playProceduralLoudCryingFallback(durationSec = 6.8): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const cycles = Math.max(6, Math.round(durationSec / 0.92));
    for (let i = 0; i < cycles; i++) {
      const t = now + i * 0.9;
      const intensity = i < 2 ? 0.85 : i < cycles - 1 ? 1.0 : 0.72;

      // Shuddering inhale gasp
      const sIn = this.ctx.createBufferSource();
      sIn.buffer = this.noiseBuffer;
      const bpIn = this.ctx.createBiquadFilter();
      bpIn.type = 'bandpass';
      bpIn.frequency.setValueAtTime(1180, t);
      bpIn.frequency.linearRampToValueAtTime(1920, t + 0.22);
      bpIn.Q.value = 2.4;
      const gIn = this.ctx.createGain();
      gIn.gain.setValueAtTime(0.001, t);
      gIn.gain.linearRampToValueAtTime(0.16 * intensity, t + 0.08);
      gIn.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      sIn.connect(bpIn);
      bpIn.connect(gIn);
      gIn.connect(this.sfxGain);
      sIn.start(t, Math.random() * 0.5, 0.28);

      // Trembling loud vocalized weeping wail
      const wt = t + 0.24;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const baseF = 340 + (i % 3) * 38;
      osc.frequency.setValueAtTime(baseF, wt);
      osc.frequency.linearRampToValueAtTime(baseF * 1.18, wt + 0.16);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.74, wt + 0.56);

      const vib = this.ctx.createOscillator();
      const vibG = this.ctx.createGain();
      vib.frequency.value = 7.5 + (i % 2) * 2.1;
      vibG.gain.value = 18;
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      const bpV = this.ctx.createBiquadFilter();
      bpV.type = 'bandpass';
      bpV.frequency.setValueAtTime(780, wt);
      bpV.frequency.linearRampToValueAtTime(520, wt + 0.54);
      bpV.Q.value = 3.6;

      const gV = this.ctx.createGain();
      gV.gain.setValueAtTime(0.001, wt);
      gV.gain.linearRampToValueAtTime(0.14 * intensity, wt + 0.08);
      gV.gain.setValueAtTime(0.12 * intensity, wt + 0.26);
      gV.gain.exponentialRampToValueAtTime(0.001, wt + 0.62);

      osc.connect(bpV);
      bpV.connect(gV);
      gV.connect(this.sfxGain);
      osc.start(wt);
      vib.start(wt);
      osc.stop(wt + 0.65);
      vib.stop(wt + 0.65);

      // Breathy sobbing layer for realism
      const sOut = this.ctx.createBufferSource();
      sOut.buffer = this.noiseBuffer;
      const bpOut = this.ctx.createBiquadFilter();
      bpOut.type = 'bandpass';
      bpOut.frequency.setValueAtTime(980, wt);
      bpOut.frequency.exponentialRampToValueAtTime(480, wt + 0.55);
      bpOut.Q.value = 1.9;
      const gOut = this.ctx.createGain();
      gOut.gain.setValueAtTime(0.001, wt);
      gOut.gain.linearRampToValueAtTime(0.15 * intensity, wt + 0.06);
      gOut.gain.exponentialRampToValueAtTime(0.001, wt + 0.58);
      sOut.connect(bpOut);
      bpOut.connect(gOut);
      gOut.connect(this.sfxGain);
      sOut.start(wt, Math.random() * 0.5, 0.6);
    }
  }

  public playGlitchTransition(): void {
    this.init();
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Harsh VHS rip static burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.45);
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.setValueAtTime(0.08, now + 0.09);
    g.gain.setValueAtTime(0.36, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 0.56);

    // Digital pitch-tear screech
    [920, 1480, 118].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 2 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * (idx === 0 ? 0.35 : idx === 1 ? 1.85 : 0.42), now + 0.38);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(idx === 2 ? 0.22 : 0.09, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(og);
      og.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  }

  public playFaceSlap(): void {
    this.init();
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Sharp palm-on-cheek crack
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2200, now);
    hp.frequency.exponentialRampToValueAtTime(640, now + 0.12);
    hp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 0.18);

    // Impact punch thud
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.32, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playTransformRoar(): void {
    this.init();

    // Play the user-supplied scream audio prominently during Father -> Demon transformation
    if (this.transformScreamAudio) {
      try {
        const s = this.getSettings();
        this.transformScreamAudio.volume = Math.max(
          0,
          Math.min(1, s.masterVol * s.sfxVol),
        );
        this.transformScreamAudio.loop = true;
        this.transformScreamAudio.currentTime = 0;
        const p = this.transformScreamAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.playProceduralTransformRoarFallback();
          });
        }
        return;
      } catch {
        // Fall through to procedural fallback below
      }
    }

    this.playProceduralTransformRoarFallback();
  }

  private playProceduralTransformRoarFallback(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Swelling sub-bass & demonic vocal tear
    [54, 82, 138].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 1.4, now);
      osc.frequency.linearRampToValueAtTime(f * 0.72, now + 1.85);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(380, now);
      lp.frequency.linearRampToValueAtTime(idx === 2 ? 1650 : 920, now + 1.15);
      lp.frequency.exponentialRampToValueAtTime(240, now + 2.2);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.13, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.35);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 2.4);
    });

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.linearRampToValueAtTime(1450, now + 1.0);
    bp.frequency.exponentialRampToValueAtTime(260, now + 2.1);
    bp.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.28, now + 0.45);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 2.25);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now, 0, 2.35);
  }

  public playDistortedWhisper(text: string): void {
    this.init();
    if (this.ctx && this.dialogueGain && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 3.5;
      const g = this.ctx.createGain();
      const now = this.ctx.currentTime;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.dialogueGain);
      src.start(now, 0, 1.9);
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const s = this.getSettings();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.72;
        u.pitch = 0.35;
        u.volume = Math.max(0, Math.min(1, s.dialogueVol * s.masterVol));
        window.speechSynthesis.speak(u);
      } catch {
        // Speech synthesis unsupported or blocked
      }
    }
  }

  public startApartmentAmbience(): void {
    this.stopAmbience();
    this.init();
    if (!this.ctx || !this.musicGain || !this.sfxGain || !this.noiseBuffer) {
      return;
    }

    const hum = this.ctx.createOscillator();
    const humG = this.ctx.createGain();
    hum.type = 'sine';
    hum.frequency.value = 58;
    humG.gain.value = 0.02;
    hum.connect(humG);
    humG.connect(this.musicGain);
    hum.start();
    this.ambientNodes.push(hum);

    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const windLP = this.ctx.createBiquadFilter();
    windLP.type = 'lowpass';
    windLP.frequency.value = 210;
    const windG = this.ctx.createGain();
    windG.gain.value = 0.05;
    wind.connect(windLP);
    windLP.connect(windG);
    windG.connect(this.musicGain);
    wind.start();
    this.ambientNodes.push(wind);

    const fridge = this.ctx.createOscillator();
    const fridgeG = this.ctx.createGain();
    fridge.type = 'triangle';
    fridge.frequency.value = 92;
    fridgeG.gain.value = 0.06;
    const fridgePan = this.createPositionalPanner(10.2, 1.0, 5.1, 14);
    fridge.connect(fridgeG);
    fridgeG.connect(fridgePan);
    fridgePan.connect(this.sfxGain);
    fridge.start();
    this.ambientNodes.push(fridge);
  }

  public stopGrabAudio(): void {
    if (!this.grabAudio) return;
    try {
      this.grabAudio.pause();
      this.grabAudio.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  public stopTransformScreamAudio(): void {
    if (!this.transformScreamAudio) return;
    try {
      this.transformScreamAudio.pause();
      this.transformScreamAudio.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  public stopHellScreamAudio(): void {
    if (!this.hellScreamAudio) return;
    try {
      this.hellScreamAudio.pause();
      this.hellScreamAudio.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  public stopCryingAudio(): void {
    if (!this.cryingAudio) return;
    try {
      this.cryingAudio.pause();
      this.cryingAudio.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  public stopAmbience(): void {
    this.ambientNodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        // Node may already be stopped
      }
    });
    this.ambientNodes = [];
    this.stopGrabAudio();
    this.stopTransformScreamAudio();
    this.stopHellScreamAudio();
    this.stopCryingAudio();
  }

  public dispose(): void {
    this.stopAmbience();
    this.grabAudio = null;
    this.transformScreamAudio = null;
    this.hellScreamAudio = null;
    this.cryingAudio = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
