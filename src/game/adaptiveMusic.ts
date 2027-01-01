export type MusicTier = 'slow' | 'mid' | 'fast';

export interface MusicSegment {
  start: number;
  end: number;
}

export interface AdaptiveTrackDef {
  id: string;
  title: string;
  url: string;
  segments: Record<MusicTier, MusicSegment[]>;
}

/**
 * Curated segment maps derived directly from the three uploaded tracks.
 * Each track naturally contains calm ambient drones (slow), rising arpeggio
 * tension builds (mid), and heavy aggressive combat peaks (fast).
 */
export const ADAPTIVE_TRACKS: AdaptiveTrackDef[] = [
  {
    id: 'tactical_drones_1',
    title: 'Tactical Drones I',
    url: '/assets/aistudio/Tactical-Drones_1__cb7b9437.mp3',
    segments: {
      slow: [
        { start: 0.5, end: 26.5 },
        { start: 203.0, end: 220.5 },
      ],
      mid: [{ start: 27.0, end: 53.5 }],
      fast: [
        { start: 54.0, end: 107.5 },
        { start: 108.0, end: 149.5 },
        { start: 150.0, end: 202.0 },
      ],
    },
  },
  {
    id: 'tactical_drones_2',
    title: 'Tactical Drones II',
    url: '/assets/aistudio/Tactical-Drones_28df81a3.mp3',
    segments: {
      slow: [
        { start: 0.5, end: 28.5 },
        { start: 164.0, end: 179.5 },
      ],
      mid: [{ start: 29.0, end: 56.5 }],
      fast: [
        { start: 57.0, end: 110.5 },
        { start: 111.0, end: 163.5 },
        { start: 180.0, end: 207.5 },
      ],
    },
  },
  {
    id: 'urban_recon',
    title: 'Urban Recon',
    url: '/assets/aistudio/Urban-Recon_1c7abc6b.mp3',
    segments: {
      slow: [
        { start: 0.5, end: 14.5 },
        { start: 165.0, end: 179.5 },
        { start: 198.0, end: 216.5 },
      ],
      mid: [{ start: 15.0, end: 41.5 }],
      fast: [
        { start: 42.0, end: 97.5 },
        { start: 98.0, end: 164.5 },
        { start: 180.0, end: 197.5 },
      ],
    },
  },
];

interface PlayingDeck {
  source: AudioBufferSourceNode;
  gain: GainNode;
  trackIdx: number;
  tier: MusicTier;
  segIdx: number;
  segStart: number;
  segEnd: number;
  startedAtCtx: number;
  /** Offset in seconds inside the track buffer when playback started */
  bufferOffset: number;
  stopping: boolean;
  /** Current linear gain level (0..1) tracked cleanly without AudioParam curves */
  level: number;
  fadeMode: 'in' | 'out' | 'steady';
  fadeStartCtx: number;
  fadeDur: number;
  fadeFrom: number;
}

export interface AdaptiveMusicStatus {
  tier: MusicTier;
  trackTitle: string;
  loadedCount: number;
  totalCount: number;
  bpm: number;
  playing: boolean;
}

const FADE_IN_FIRST_SEC = 1.1;
const CROSSFADE_UP_SEC = 0.75;
const CROSSFADE_DOWN_SEC = 1.25;
const CROSSFADE_LOOP_SEC = 2.0;
const PRE_END_LEAD_SEC = 2.15;
/** Max base gain under masterGain so gunshots, footsteps & callouts stay clear */
const BASE_MUSIC_BUS_LEVEL = 0.5;

export class AdaptiveMusicMixer {
  private ctx: AudioContext | null = null;
  private busGain: GainNode | null = null;
  private busFilter: BiquadFilterNode | null = null;
  private buffers: (AudioBuffer | null)[] = ADAPTIVE_TRACKS.map(() => null);
  private loadStarted = false;
  private disposed = false;

  private activeDeck: PlayingDeck | null = null;
  private fadingDecks: { deck: PlayingDeck; endCtxTime: number }[] = [];

  private currentTier: MusicTier = 'slow';
  private pendingTier: MusicTier | null = null;
  private pendingTierElapsed = 0;
  private timeInCurrentTier = 0;
  private lastTrackIdx = -1;
  private lastSegKey = '';
  private currentTrackTitle = '';
  private currentBpm = 72;

  private sfxEnabled = true;
  private musicEnabled = true;
  private musicVolume = 0.65;
  private smoothedPulse = 0;

  public attach(ctx: AudioContext, masterGain: GainNode): void {
    if (this.disposed) return;
    if (this.ctx === ctx && this.busGain) return;

    this.ctx = ctx;
    this.busFilter = ctx.createBiquadFilter();
    this.busFilter.type = 'lowpass';
    this.busFilter.frequency.value = 3200;
    this.busFilter.Q.value = 0.65;

    this.busGain = ctx.createGain();
    this.busGain.gain.value = this.getTargetBusGain();

    this.busFilter.connect(this.busGain);
    this.busGain.connect(masterGain);

    if (!this.loadStarted) {
      this.loadStarted = true;
      void this.preloadAll();
    }
  }

  public setSettings(sfxEnabled: boolean, musicEnabled: boolean, musicVolume: number): void {
    this.sfxEnabled = sfxEnabled;
    this.musicEnabled = musicEnabled;
    this.musicVolume = Math.max(0, Math.min(1, musicVolume));
    if (this.ctx && this.busGain) {
      this.busGain.gain.setTargetAtTime(this.getTargetBusGain(), this.ctx.currentTime, 0.14);
    }
  }

  private getTargetBusGain(): number {
    if (!this.sfxEnabled || !this.musicEnabled) return 0;
    return this.musicVolume * BASE_MUSIC_BUS_LEVEL;
  }

  private async preloadAll(): Promise<void> {
    // Load Urban Recon / Tactical Drones concurrently; start playback on the first decoded track.
    const tasks = ADAPTIVE_TRACKS.map(async (track, idx) => {
      try {
        const res = await fetch(track.url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        if (this.disposed || !this.ctx) return;
        const decoded = await this.ctx.decodeAudioData(arr);
        if (this.disposed) return;
        this.buffers[idx] = decoded;
        // Start immediately once the first buffer arrives so the soundtrack fades in promptly
        if (!this.activeDeck && this.ctx.state !== 'closed') {
          this.startSegment(this.currentTier, FADE_IN_FIRST_SEC);
        }
      } catch {
        // Silently ignore failed/aborted decode so gameplay is never disrupted
      }
    });
    await Promise.allSettled(tasks);
  }

  public update(dt: number, pulseNorm: number, bpm: number): void {
    if (this.disposed || !this.ctx || !this.busGain || !this.busFilter) return;

    const safeDt = Math.min(0.1, Math.max(0, dt));
    const targetPulse = Math.max(0, Math.min(1, pulseNorm));
    this.currentBpm = bpm;

    // Track pulse closely so music never lags behind the visible stress bar
    const smoothRate = targetPulse > this.smoothedPulse ? 6.0 : 3.8;
    this.smoothedPulse += (targetPulse - this.smoothedPulse) * (1 - Math.exp(-smoothRate * safeDt));

    const now = this.ctx.currentTime;

    // Dynamic low-pass sweep: warm muffled recon drone when calm -> bright open mix at high BPM
    const cutoff =
      this.currentTier === 'slow'
        ? 2600 + this.smoothedPulse * 3800
        : this.currentTier === 'mid'
          ? 6200 + this.smoothedPulse * 6800
          : 13500 + this.smoothedPulse * 5500;
    this.busFilter.frequency.setTargetAtTime(Math.min(19500, cutoff), now, 0.25);

    // Keep bus gain synced cleanly (handles mute/unmute & volume sliders)
    this.busGain.gain.setTargetAtTime(this.getTargetBusGain(), now, 0.16);

    // Update equal-power fade-in envelope on active deck (no setValueCurveAtTime collisions)
    if (this.activeDeck && this.activeDeck.fadeMode === 'in') {
      const p = Math.min(1, Math.max(0, (now - this.activeDeck.fadeStartCtx) / Math.max(0.05, this.activeDeck.fadeDur)));
      const level = Math.sin(p * Math.PI * 0.5);
      this.activeDeck.level = level;
      this.activeDeck.gain.gain.setTargetAtTime(level, now, 0.015);
      if (p >= 1) {
        this.activeDeck.fadeMode = 'steady';
      }
    }

    // Update equal-power fade-out envelopes and clean up finished outgoing decks
    for (let i = this.fadingDecks.length - 1; i >= 0; i--) {
      const f = this.fadingDecks[i];
      const p = Math.min(1, Math.max(0, (now - f.deck.fadeStartCtx) / Math.max(0.05, f.deck.fadeDur)));
      const level = Math.max(0.0001, f.deck.fadeFrom * Math.cos(p * Math.PI * 0.5));
      f.deck.level = level;
      f.deck.gain.gain.setTargetAtTime(level, now, 0.015);
      if (now >= f.endCtxTime + 0.08) {
        try {
          f.deck.source.stop();
          f.deck.source.disconnect();
          f.deck.gain.disconnect();
        } catch {
          // ignore
        }
        this.fadingDecks.splice(i, 1);
      }
    }

    if (this.ctx.state !== 'running') return;

    // If no deck is playing yet and at least one buffer is decoded, kick off playback
    if (!this.activeDeck) {
      if (this.hasAnyBuffer()) {
        this.startSegment(this.currentTier, FADE_IN_FIRST_SEC);
      }
      return;
    }

    this.timeInCurrentTier += safeDt;

    // Compute desired intensity tier with hysteresis so music never thrashes at boundaries
    const desiredTier = this.resolveDesiredTier(this.smoothedPulse, this.currentTier);

    if (desiredTier !== this.currentTier) {
      if (this.pendingTier !== desiredTier) {
        this.pendingTier = desiredTier;
        this.pendingTierElapsed = 0;
      }
      this.pendingTierElapsed += safeDt;

      const steppingUp = this.tierRank(desiredTier) > this.tierRank(this.currentTier);
      // Responsive upward & downward transitions so slow theme returns right as stress falls
      const requiredHold = steppingUp ? 0.22 : 0.65;
      const minStay = steppingUp ? 0.35 : 1.05;

      if (this.pendingTierElapsed >= requiredHold && this.timeInCurrentTier >= minStay) {
        const fadeDur = steppingUp ? CROSSFADE_UP_SEC : CROSSFADE_DOWN_SEC;
        this.currentTier = desiredTier;
        this.pendingTier = null;
        this.pendingTierElapsed = 0;
        this.timeInCurrentTier = 0;
        this.startSegment(desiredTier, fadeDur);
        return;
      }
    } else {
      this.pendingTier = null;
      this.pendingTierElapsed = 0;
    }

    // Check if active segment is approaching its curated end -> seamless crossfade to next segment
    const deck = this.activeDeck;
    const elapsedInSeg = now - deck.startedAtCtx;
    const segDur = deck.segEnd - deck.segStart;
    if (elapsedInSeg >= Math.max(2.0, segDur - PRE_END_LEAD_SEC)) {
      this.startSegment(this.currentTier, CROSSFADE_LOOP_SEC);
    }
  }

  private tierRank(tier: MusicTier): number {
    return tier === 'slow' ? 0 : tier === 'mid' ? 1 : 2;
  }

  private resolveDesiredTier(p: number, current: MusicTier): MusicTier {
    if (current === 'slow') {
      if (p >= 0.58) return 'fast';
      if (p >= 0.26) return 'mid';
      return 'slow';
    }
    if (current === 'mid') {
      if (p >= 0.58) return 'fast';
      if (p <= 0.22) return 'slow';
      return 'mid';
    }
    // current === 'fast' — can drop straight to 'slow' if stress plummeted quickly!
    if (p <= 0.24) return 'slow';
    if (p <= 0.50) return 'mid';
    return 'fast';
  }

  private hasAnyBuffer(): boolean {
    for (const b of this.buffers) if (b) return true;
    return false;
  }

  private pickNextSegment(tier: MusicTier): {
    trackIdx: number;
    segIdx: number;
    seg: MusicSegment;
    buffer: AudioBuffer;
  } | null {
    const candidates: {
      trackIdx: number;
      segIdx: number;
      seg: MusicSegment;
      buffer: AudioBuffer;
      key: string;
    }[] = [];

    for (let t = 0; t < ADAPTIVE_TRACKS.length; t++) {
      const buf = this.buffers[t];
      if (!buf) continue;
      const segs = ADAPTIVE_TRACKS[t].segments[tier];
      for (let s = 0; s < segs.length; s++) {
        const raw = segs[s];
        const safeStart = Math.max(0, Math.min(raw.start, Math.max(0, buf.duration - 4)));
        const safeEnd = Math.min(buf.duration - 0.25, raw.end);
        if (safeEnd - safeStart >= 4.0) {
          candidates.push({
            trackIdx: t,
            segIdx: s,
            seg: { start: safeStart, end: safeEnd },
            buffer: buf,
            key: `${t}:${tier}:${s}`,
          });
        }
      }
    }

    if (candidates.length === 0) return null;

    // Prefer rotating to a different track first so all 3 uploaded songs blend together organically
    let pool = candidates.filter((c) => c.trackIdx !== this.lastTrackIdx);
    if (pool.length === 0) {
      pool = candidates.filter((c) => c.key !== this.lastSegKey);
    }
    if (pool.length === 0) {
      pool = candidates;
    }

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return {
      trackIdx: chosen.trackIdx,
      segIdx: chosen.segIdx,
      seg: chosen.seg,
      buffer: chosen.buffer,
    };
  }

  private startSegment(tier: MusicTier, crossfadeSec: number): void {
    if (!this.ctx || !this.busFilter || this.disposed) return;

    const pick = this.pickNextSegment(tier);
    if (!pick) return;

    const now = this.ctx.currentTime;
    const prevDeck = this.activeDeck;

    // Build incoming deck with equal-power fade-in curve
    const source = this.ctx.createBufferSource();
    source.buffer = pick.buffer;
    const gain = this.ctx.createGain();
    source.connect(gain);
    gain.connect(this.busFilter);

    gain.gain.setValueAtTime(0.0001, now);

    const playDur = Math.max(2, pick.seg.end - pick.seg.start + 0.5);
    source.start(now, pick.seg.start, playDur);

    const safeFade = Math.max(0.15, crossfadeSec);
    const newDeck: PlayingDeck = {
      source,
      gain,
      trackIdx: pick.trackIdx,
      tier,
      segIdx: pick.segIdx,
      segStart: pick.seg.start,
      segEnd: pick.seg.end,
      startedAtCtx: now,
      bufferOffset: pick.seg.start,
      stopping: false,
      level: 0.0001,
      fadeMode: 'in',
      fadeStartCtx: now,
      fadeDur: safeFade,
      fadeFrom: 0.0001,
    };

    // Equal-power fade-out for outgoing deck (driven in update() so rapid transitions never throw)
    if (prevDeck && !prevDeck.stopping) {
      prevDeck.stopping = true;
      prevDeck.fadeMode = 'out';
      prevDeck.fadeStartCtx = now;
      prevDeck.fadeDur = safeFade;
      prevDeck.fadeFrom = Math.max(0.0001, prevDeck.level);
      this.fadingDecks.push({ deck: prevDeck, endCtxTime: now + safeFade });
    }

    this.activeDeck = newDeck;
    this.lastTrackIdx = pick.trackIdx;
    this.lastSegKey = `${pick.trackIdx}:${tier}:${pick.segIdx}`;
    this.currentTrackTitle = ADAPTIVE_TRACKS[pick.trackIdx].title;
  }

  public getStatus(): AdaptiveMusicStatus {
    let loadedCount = 0;
    for (const b of this.buffers) if (b) loadedCount++;
    return {
      tier: this.currentTier,
      trackTitle: this.currentTrackTitle,
      loadedCount,
      totalCount: ADAPTIVE_TRACKS.length,
      bpm: Math.round(this.currentBpm),
      playing: Boolean(this.activeDeck),
    };
  }

  public dispose(): void {
    this.disposed = true;
    const stopDeck = (deck: PlayingDeck | null) => {
      if (!deck) return;
      try {
        deck.source.stop();
        deck.source.disconnect();
        deck.gain.disconnect();
      } catch {
        // ignore
      }
    };
    stopDeck(this.activeDeck);
    this.activeDeck = null;
    for (const f of this.fadingDecks) stopDeck(f.deck);
    this.fadingDecks.length = 0;
    try {
      this.busFilter?.disconnect();
      this.busGain?.disconnect();
    } catch {
      // ignore
    }
    this.busFilter = null;
    this.busGain = null;
    this.ctx = null;
    this.buffers = ADAPTIVE_TRACKS.map(() => null);
  }
}
