const BGM_SRC = '/assets/aistudio/Floral_Fury_77863864.mp3';
const CRASH_SONG_SRC =
  '/assets/aistudio/Roblox_Car_Crash_Studio_POV_Unlocked_song_name_mirrors_demo__roblox__carcrashstudio__robl_ad76ff13.mp3';

class CrashAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastImpactTime: number = 0;
  private bgm: HTMLAudioElement | null = null;
  private crashSong: HTMLAudioElement | null = null;
  private crashMusicActive: boolean = false;
  private bgmStarted: boolean = false;
  private unlockBound: boolean = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startBackgroundMusic() {
    if (typeof window === 'undefined') return;
    this.bgmStarted = true;
    if (!this.bgm) {
      const audio = new Audio(BGM_SRC);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 0.38;
      audio.muted = this.muted;
      audio.addEventListener('ended', () => {
        audio.currentTime = 0;
        if (!this.muted && !this.crashMusicActive) {
          audio.play().catch(() => {});
        }
      });
      this.bgm = audio;
    }

    if (this.crashMusicActive) return;

    if (!this.muted && this.bgm.paused) {
      this.bgm.play().catch(() => {
        // Browser blocked un-interacted autoplay; unlock on first user gesture
        this.bindAutoplayUnlock();
      });
    }
  }

  public startCrashMusic() {
    if (typeof window === 'undefined') return;
    this.crashMusicActive = true;
    if (this.bgm && !this.bgm.paused) {
      this.bgm.pause();
    }
    if (!this.crashSong) {
      const audio = new Audio(CRASH_SONG_SRC);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 0.56;
      audio.muted = this.muted;
      audio.addEventListener('ended', () => {
        if (this.crashMusicActive && !this.muted) {
          audio.currentTime = 0;
          audio.play().catch(() => {});
        }
      });
      this.crashSong = audio;
    }
    this.crashSong.muted = this.muted;
    this.crashSong.currentTime = 0;
    if (!this.muted) {
      this.crashSong.play().catch(() => {
        this.bindAutoplayUnlock();
      });
    }
  }

  public stopCrashMusic() {
    this.crashMusicActive = false;
    if (this.crashSong) {
      this.crashSong.pause();
      try {
        this.crashSong.currentTime = 0;
      } catch {
        // Ignore seek error before metadata loads
      }
    }
    if (!this.muted && this.bgmStarted && this.bgm && this.bgm.paused) {
      this.bgm.play().catch(() => {});
    }
  }

  public isCrashMusicActive(): boolean {
    return this.crashMusicActive;
  }

  private bindAutoplayUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    const unlock = () => {
      const activeTrack = this.crashMusicActive ? this.crashSong : this.bgm;
      if (activeTrack && !this.muted && activeTrack.paused) {
        activeTrack.play().then(() => {
          cleanup();
        }).catch(() => {});
      } else if (activeTrack && !activeTrack.paused) {
        cleanup();
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
      this.unlockBound = false;
    };

    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('touchstart', unlock, true);
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.bgm) {
      this.bgm.muted = muted;
      if (muted || this.crashMusicActive) {
        if (!this.bgm.paused && this.crashMusicActive) this.bgm.pause();
      } else if (this.bgmStarted && this.bgm.paused) {
        this.bgm.play().catch(() => {});
      }
    }
    if (this.crashSong) {
      this.crashSong.muted = muted;
      if (!muted && this.crashMusicActive && this.crashSong.paused) {
        this.crashSong.play().catch(() => {});
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playLaunch() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.22);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playImpact(
    intensity: number,
    kind: 'body' | 'metal' | 'glass' | 'wood' | 'bone' | 'explosion' | 'water' = 'body',
    slowMo = false
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (kind !== 'explosion' && kind !== 'water' && now - this.lastImpactTime < 0.045) return;
    this.lastImpactTime = now;

    const clamped = Math.min(1, Math.max(0.08, intensity));
    const rateScale = slowMo ? 0.55 : 1;

    // Low thud / boom oscillator
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = kind === 'metal' ? 'triangle' : kind === 'bone' ? 'square' : 'sine';
    const baseFreq =
      (kind === 'explosion'
        ? 68
        : kind === 'water'
        ? 82
        : kind === 'bone'
        ? 210
        : kind === 'metal'
        ? 140
        : 95) * rateScale;
    const endFreq = kind === 'explosion' ? 18 : kind === 'water' ? 28 : 24;
    const durOsc = kind === 'explosion' ? 0.55 : kind === 'water' ? 0.28 : kind === 'bone' ? 0.12 : 0.18;

    osc.frequency.setValueAtTime(baseFreq + clamped * 55, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq * rateScale, now + durOsc / rateScale);

    oscGain.gain.setValueAtTime(
      (kind === 'explosion' ? 0.36 : kind === 'water' ? 0.28 : 0.24) * clamped,
      now
    );
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (durOsc + 0.06) / rateScale);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (durOsc + 0.08) / rateScale);

    // Filtered noise burst for crunch/shatter/explosion/water splash
    const duration =
      (kind === 'explosion'
        ? 0.65
        : kind === 'water'
        ? 0.58
        : kind === 'glass'
        ? 0.35
        : kind === 'bone'
        ? 0.1
        : 0.16) / rateScale;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = kind === 'water' ? Math.exp(-i / (bufferSize * 0.44)) : Math.exp(-i / (bufferSize * 0.32));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type =
      kind === 'glass'
        ? 'highpass'
        : kind === 'explosion'
        ? 'lowpass'
        : kind === 'water'
        ? 'bandpass'
        : 'bandpass';
    if (kind === 'water') {
      filter.Q.setValueAtTime(0.85, now);
      filter.frequency.setValueAtTime(950 * rateScale, now);
      filter.frequency.exponentialRampToValueAtTime(320 * rateScale, now + duration);
    } else {
      filter.frequency.setValueAtTime(
        (kind === 'glass'
          ? 2800
          : kind === 'bone'
          ? 1650
          : kind === 'explosion'
          ? 380
          : kind === 'metal'
          ? 1100
          : 480) * rateScale,
        now
      );
    }

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(
      (kind === 'explosion' ? 0.34 : kind === 'water' ? 0.3 : 0.22) * clamped,
      now
    );
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // Extra crisp crystalline overtone chime + secondary fizz for glass shatter & water spray
    if (kind === 'glass' || kind === 'water') {
      const topDur = (kind === 'glass' ? 0.24 : 0.42) / rateScale;
      const topBufSize = Math.floor(ctx.sampleRate * topDur);
      const topBuf = ctx.createBuffer(1, topBufSize, ctx.sampleRate);
      const topData = topBuf.getChannelData(0);
      for (let i = 0; i < topBufSize; i++) {
        topData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (topBufSize * 0.28));
      }
      const topSrc = ctx.createBufferSource();
      topSrc.buffer = topBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime((kind === 'glass' ? 4200 : 2100) * rateScale, now);
      const topGain = ctx.createGain();
      topGain.gain.setValueAtTime(0.2 * clamped, now);
      topGain.gain.exponentialRampToValueAtTime(0.001, now + topDur);
      topSrc.connect(hp);
      hp.connect(topGain);
      topGain.connect(ctx.destination);
      topSrc.start(now);
    }
  }
}

export const crashAudio = new CrashAudioEngine();
