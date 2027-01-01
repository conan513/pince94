import { PropMaterialSound } from './types';
import { AdaptiveMusicMixer, AdaptiveMusicStatus } from './adaptiveMusic';

export class BunkerAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private genGain: GainNode | null = null;
  private genOsc: OscillatorNode | null = null;
  private genSubOsc: OscillatorNode | null = null;
  private ventGain: GainNode | null = null;
  private dripTimer = 0;
  private enabled = true;
  private volume = 0.55;
  private musicEnabled = true;
  private musicVolume = 0.65;
  private started = false;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly music = new AdaptiveMusicMixer();

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.ctx.destination);

      // Shared white noise buffer for footsteps, impacts, and ventilation air
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Continuous low diesel generator hum
      this.genOsc = this.ctx.createOscillator();
      this.genOsc.type = 'sawtooth';
      this.genOsc.frequency.value = 51;
      this.genSubOsc = this.ctx.createOscillator();
      this.genSubOsc.type = 'triangle';
      this.genSubOsc.frequency.value = 25.5;
      const genFilter = this.ctx.createBiquadFilter();
      genFilter.type = 'lowpass';
      genFilter.frequency.value = 115;
      this.genGain = this.ctx.createGain();
      this.genGain.gain.value = 0.045;
      this.genOsc.connect(genFilter);
      this.genSubOsc.connect(genFilter);
      genFilter.connect(this.genGain);
      this.genGain.connect(this.masterGain);
      this.genOsc.start();
      this.genSubOsc.start();

      // Continuous ventilation airflow drone
      const ventSrc = this.ctx.createBufferSource();
      ventSrc.buffer = this.noiseBuffer;
      ventSrc.loop = true;
      const ventFilter = this.ctx.createBiquadFilter();
      ventFilter.type = 'bandpass';
      ventFilter.frequency.value = 140;
      ventFilter.Q.value = 1.4;
      this.ventGain = this.ctx.createGain();
      this.ventGain.gain.value = 0.05;
      ventSrc.connect(ventFilter);
      ventFilter.connect(this.ventGain);
      this.ventGain.connect(this.masterGain);
      ventSrc.start();

      this.music.setSettings(this.enabled, this.musicEnabled, this.musicVolume);
      this.music.attach(this.ctx, this.masterGain);
      this.started = true;
    } catch {
      // Audio blocked or unsupported
    }
  }

  public setSettings(
    enabled: boolean,
    volume: number,
    musicEnabled = this.musicEnabled,
    musicVolume = this.musicVolume,
  ): void {
    this.enabled = enabled;
    this.volume = volume;
    this.musicEnabled = musicEnabled;
    this.musicVolume = musicVolume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? volume : 0, this.ctx.currentTime, 0.06);
    }
    this.music.setSettings(enabled, musicEnabled, musicVolume);
  }

  public updateMusic(dt: number, pulseNorm: number, bpm: number): void {
    this.music.update(dt, pulseNorm, bpm);
  }

  public getMusicStatus(): AdaptiveMusicStatus {
    return this.music.getStatus();
  }

  public updateAmbience(dt: number, generatorLevel: number, ventilationLevel: number, genDist: number): void {
    if (!this.ctx || !this.genGain || !this.ventGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const proximity = Math.max(0.18, 1 - genDist / 18);
    // Higher-level generator runs smoother & slightly quieter at distance
    const baseHum = generatorLevel === 1 ? 0.075 : generatorLevel === 2 ? 0.052 : 0.036;
    this.genGain.gain.setTargetAtTime(baseHum * proximity, now, 0.25);
    if (this.genOsc) {
      this.genOsc.frequency.setTargetAtTime(generatorLevel === 1 ? 49 : generatorLevel === 2 ? 52 : 55, now, 0.3);
    }
    this.ventGain.gain.setTargetAtTime(0.03 + ventilationLevel * 0.018, now, 0.3);

    // Subtle occasional cellar water drip
    this.dripTimer -= dt;
    if (this.dripTimer <= 0) {
      this.dripTimer = 3.2 + Math.random() * 5.2;
      this.playDrip();
    }
  }

  private playDrip(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = 900 + Math.random() * 450;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.9, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.025, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playFootstep(sprint: boolean, crouch: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340 + Math.random() * 140;
    filter.Q.value = 1.1;
    const g = this.ctx.createGain();
    const amp = crouch ? 0.05 : sprint ? 0.18 : 0.11;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.12);
  }

  public playJumpLand(impact: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.12);
    const amp = Math.min(0.28, 0.08 + impact * 0.14);
    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playImpact(material: PropMaterialSound, speed: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    if (speed < 0.7) return;
    const intensity = Math.min(1, (speed - 0.5) / 5.5);
    const now = this.ctx.currentTime;

    if (material === 'metal') {
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc2.type = 'square';
      const f = 190 + Math.random() * 90;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.18);
      osc2.frequency.setValueAtTime(f * 2.43, now);
      osc2.frequency.exponentialRampToValueAtTime(f * 1.9, now + 0.14);
      g.gain.setValueAtTime(0.14 * intensity, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 650;
      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.24);
      osc2.stop(now + 0.24);
    } else if (material === 'glass') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1750 + Math.random() * 650, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.1);
      g.gain.setValueAtTime(0.09 * intensity, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      // wood / plastic / rubber thud
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = material === 'wood' ? 420 : material === 'rubber' ? 190 : 560;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18 * intensity, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      src.start(now, Math.random() * 0.4, 0.12);
    }
  }

  public playClick(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playUpgrade(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Ratchet clank + heavy mechanical thud
    [0, 0.11, 0.22].forEach((offset, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const freq = 220 + i * 75;
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.4, now + offset + 0.08);
      g.gain.setValueAtTime(0.09, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
  }

  public playGunshot(weaponId: 'makarov' | 'ak74m' | 'toz34' | 'ksvk'): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;

    // 1. Punchy gunpowder noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const g = this.ctx.createGain();

    if (weaponId === 'makarov') {
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.value = 0.7;
      g.gain.setValueAtTime(0.42, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else if (weaponId === 'ak74m') {
      filter.frequency.setValueAtTime(980, now);
      filter.Q.value = 0.55;
      g.gain.setValueAtTime(0.58, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    } else if (weaponId === 'ksvk') {
      filter.frequency.setValueAtTime(420, now);
      filter.Q.value = 0.38;
      g.gain.setValueAtTime(0.95, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    } else {
      filter.frequency.setValueAtTime(520, now);
      filter.Q.value = 0.45;
      g.gain.setValueAtTime(0.75, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    }

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, weaponId === 'ksvk' ? 0.54 : weaponId === 'toz34' ? 0.38 : 0.22);

    // 2. Chest-punch low thump oscillator
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    const f0 = weaponId === 'ksvk' ? 115 : weaponId === 'toz34' ? 140 : weaponId === 'ak74m' ? 185 : 230;
    const thumpDur = weaponId === 'ksvk' ? 0.34 : weaponId === 'toz34' ? 0.18 : 0.085;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(weaponId === 'ksvk' ? 28 : 42, now + thumpDur);
    og.gain.setValueAtTime(weaponId === 'ksvk' ? 0.78 : weaponId === 'toz34' ? 0.55 : 0.36, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + thumpDur + 0.05);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + thumpDur + 0.08);

    // 2b. Supersonic sharp crack for 12.7mm anti-materiel rifle
    if (weaponId === 'ksvk') {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.55, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      crack.connect(hp);
      hp.connect(cg);
      cg.connect(this.masterGain);
      crack.start(now, Math.random() * 0.4, 0.11);
    }

    // 3. Basement concrete echo slapback
    const echo = this.ctx.createBufferSource();
    echo.buffer = this.noiseBuffer;
    const ef = this.ctx.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = weaponId === 'ksvk' ? 480 : 620;
    const eg = this.ctx.createGain();
    eg.gain.setValueAtTime(0.0001, now);
    eg.gain.linearRampToValueAtTime(weaponId === 'ksvk' ? 0.36 : weaponId === 'toz34' ? 0.22 : 0.13, now + 0.065);
    eg.gain.exponentialRampToValueAtTime(0.001, now + (weaponId === 'ksvk' ? 0.95 : 0.48));
    echo.connect(ef);
    ef.connect(eg);
    eg.connect(this.masterGain);
    echo.start(now + 0.04, Math.random() * 0.6, weaponId === 'ksvk' ? 0.92 : 0.46);
  }

  public playBipodToggle(deployed: boolean): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(deployed ? 520 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(deployed ? 260 : 410, now + 0.06);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);

    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(deployed ? 980 : 640, now + 0.055);
    osc2.frequency.exponentialRampToValueAtTime(deployed ? 440 : 280, now + 0.12);
    g2.gain.setValueAtTime(0.11, now + 0.055);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc2.connect(g2);
    g2.connect(this.masterGain);
    osc2.start(now + 0.055);
    osc2.stop(now + 0.15);
  }

  public playSlip(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.18);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.24);
  }

  public playBodyFall(intensity = 1.0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const amp = Math.min(0.65, 0.25 + intensity * 0.35);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.24);
    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);

    // Gear/canvas slap against concrete
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(amp * 0.72, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.24);
  }

  public playGetUp(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.linearRampToValueAtTime(720, now + 0.28);
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, 0.38);
  }

  public playVault(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Crisp palm slap on steel/timber + cloth whoosh
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.08);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now + 0.03);
    bp.frequency.exponentialRampToValueAtTime(1250, now + 0.18);
    bp.Q.value = 1.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.14, now + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, 0.26);
  }

  public playMantle(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Double grab thump + gear heave up onto ledge
    [0, 0.14].forEach((offset, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 140 : 112, now + offset);
      osc.frequency.exponentialRampToValueAtTime(48, now + offset + 0.1);
      g.gain.setValueAtTime(i === 0 ? 0.18 : 0.24, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.13);
    });
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(480, now);
    bp.frequency.linearRampToValueAtTime(920, now + 0.3);
    bp.Q.value = 1.0;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.15, now + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, 0.38);
  }

  public playSlideStart(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1180, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.52);
    bp.Q.value = 0.85;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, 0.62);
  }

  public playLandingRoll(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.27);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.exponentialRampToValueAtTime(240, now + 0.42);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, 0.48);
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.setValueAtTime(980, now + 0.06);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playCourseFinish(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.075;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  public playReload(): void {
    this.playReloadEvent('mag_out');
  }

  public playReloadEvent(
    event:
      | 'mag_out'
      | 'pouch_rustle'
      | 'fumble_scrape'
      | 'mag_in'
      | 'rack_pull'
      | 'rack_release'
      | 'breech_open'
      | 'breech_close'
      | 'shell_drop',
  ): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;

    const clickTone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      dur: number,
      amp: number,
      cutoff = 1600,
    ) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + dur);
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.015);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };

    const noiseBurst = (freq: number, q: number, dur: number, amp: number) => {
      if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now, Math.random() * 0.6, dur + 0.02);
    };

    switch (event) {
      case 'mag_out':
        clickTone('square', 640, 290, 0.055, 0.09, 1800);
        noiseBurst(900, 1.8, 0.085, 0.08);
        break;
      case 'pouch_rustle':
        noiseBurst(620, 0.9, 0.14, 0.075);
        break;
      case 'fumble_scrape':
        // Distinct metallic rim clink / slip
        clickTone('sawtooth', 1240, 780, 0.045, 0.1, 2400);
        noiseBurst(1650, 2.5, 0.075, 0.09);
        break;
      case 'mag_in':
        clickTone('triangle', 320, 145, 0.065, 0.16, 1200);
        clickTone('square', 920, 520, 0.032, 0.08, 1900);
        break;
      case 'rack_pull':
        clickTone('sawtooth', 540, 420, 0.09, 0.085, 1900);
        noiseBurst(1400, 1.9, 0.11, 0.09);
        break;
      case 'rack_release':
        clickTone('square', 820, 240, 0.06, 0.14, 2200);
        noiseBurst(1200, 1.4, 0.055, 0.1);
        break;
      case 'breech_open':
        clickTone('triangle', 460, 180, 0.11, 0.14, 1300);
        noiseBurst(1100, 2.0, 0.1, 0.08);
        break;
      case 'breech_close':
        clickTone('triangle', 260, 92, 0.09, 0.22, 950);
        clickTone('square', 780, 340, 0.038, 0.1, 1800);
        break;
      case 'shell_drop':
        clickTone('sine', 1350 + Math.random() * 250, 880, 0.05, 0.06, 2800);
        break;
    }
  }

  public playHeartbeat(intensity: number): void {
    if (!this.ctx || !this.masterGain || !this.enabled || intensity <= 0.05) return;
    const now = this.ctx.currentTime;
    const amp = Math.min(0.24, intensity * 0.22);

    // Classic muffled lub-dub pulse
    [
      { offset: 0, f0: 66, f1: 38, dur: 0.11, scale: 1.0 },
      { offset: 0.16, f0: 54, f1: 34, dur: 0.095, scale: 0.72 },
    ].forEach((beat) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(beat.f0, now + beat.offset);
      osc.frequency.exponentialRampToValueAtTime(beat.f1, now + beat.offset + beat.dur);
      g.gain.setValueAtTime(0.0001, now + beat.offset);
      g.gain.linearRampToValueAtTime(amp * beat.scale, now + beat.offset + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + beat.offset + beat.dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + beat.offset);
      osc.stop(now + beat.offset + beat.dur + 0.02);
    });
  }

  public playDryFire(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1600, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.025);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playSteelHit(isGong: boolean): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const freqs = isGong ? [310, 628, 945] : [880, 1790];
    const dur = isGong ? 0.95 : 0.34;
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f + Math.random() * 24, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.985, now + dur);
      g.gain.setValueAtTime(isGong ? 0.22 / (idx + 1) : 0.16 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    });
  }

  public playPaperHit(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1150;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.055);
  }

  public dispose(): void {
    this.music.dispose();
    try {
      this.genOsc?.stop();
      this.genSubOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
