/**
 * Two-deck audio transport using Web Audio API.
 *
 * Each deck has:
 *  - An AudioBufferSourceNode for playback
 *  - A GainNode for per-deck gain
 *  - A BiquadFilterNode for DJ filter
 *  - Precise position tracking via AudioContext.currentTime
 *
 * Scheduling uses AudioContext.currentTime for deterministic alignment.
 */

export interface DeckState {
  /** Audio buffer loaded for this deck */
  buffer: AudioBuffer | null;
  /** The AudioBufferSourceNode currently playing (null if stopped) */
  source: AudioBufferSourceNode | null;
  /** GainNode for pre-gain */
  gainNode: GainNode;
  /** BiquadFilterNode for LP/HP sweep */
  filterLP: BiquadFilterNode;
  filterHP: BiquadFilterNode;
  /** Whether filter is active (not bypassed) */
  filterActive: boolean;
  /** The AudioContext time at which playback started */
  startContextTime: number;
  /** The buffer offset (seconds) at which playback started */
  startOffset: number;
  /** Whether this deck is currently playing */
  playing: boolean;
  /** Playback rate (for tempo/pitch) */
  playbackRate: number;
}

export class Transport {
  ctx: AudioContext;
  deckA: DeckState;
  deckB: DeckState;

  /** Master output for Deck A (after gain+filter) */
  outputA: GainNode;
  /** Master output for Deck B (after gain+filter) */
  outputB: GainNode;
  /** Crossfader gain nodes */
  crossfadeA: GainNode;
  crossfadeB: GainNode;
  /** Master output */
  master: GainNode;

  private _crossfaderValue = 0.5;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;

    // Build audio graph: source → gainNode → filterLP → filterHP → outputGain → crossfadeGain → master
    this.outputA = ctx.createGain();
    this.outputB = ctx.createGain();
    this.crossfadeA = ctx.createGain();
    this.crossfadeB = ctx.createGain();
    this.master = ctx.createGain();

    this.outputA.connect(this.crossfadeA);
    this.outputB.connect(this.crossfadeB);
    this.crossfadeA.connect(this.master);
    this.crossfadeB.connect(this.master);
    this.master.connect(ctx.destination);

    this.deckA = this._createDeck(this.outputA);
    this.deckB = this._createDeck(this.outputB);

    this.setCrossfader(0.5);
  }

  private _createDeck(output: GainNode): DeckState {
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = 1.0;

    const filterLP = this.ctx.createBiquadFilter();
    filterLP.type = 'lowpass';
    filterLP.frequency.value = 20000; // fully open
    filterLP.Q.value = 0.707;

    const filterHP = this.ctx.createBiquadFilter();
    filterHP.type = 'highpass';
    filterHP.frequency.value = 20; // fully open
    filterHP.Q.value = 0.707;

    // Chain: gainNode → filterLP → filterHP → output
    gainNode.connect(filterLP);
    filterLP.connect(filterHP);
    filterHP.connect(output);

    return {
      buffer: null,
      source: null,
      gainNode,
      filterLP,
      filterHP,
      filterActive: false,
      startContextTime: 0,
      startOffset: 0,
      playing: false,
      playbackRate: 1.0,
    };
  }

  /** Load an AudioBuffer into a deck */
  loadBuffer(deck: 'A' | 'B', buffer: AudioBuffer): void {
    const d = deck === 'A' ? this.deckA : this.deckB;
    d.buffer = buffer;
  }

  /** Get current playback position in seconds for a deck */
  getPosition(deck: 'A' | 'B'): number {
    const d = deck === 'A' ? this.deckA : this.deckB;
    if (!d.playing) return d.startOffset;
    const elapsed = (this.ctx.currentTime - d.startContextTime) * d.playbackRate;
    return d.startOffset + elapsed;
  }

  /** Start both decks with computed offsets for phrase alignment */
  startAligned(startOffsetA: number, startOffsetB: number): void {
    this.stopDeck('A');
    this.stopDeck('B');

    const now = this.ctx.currentTime;
    // Small scheduling delay for deterministic start
    const scheduleTime = now + 0.05;

    this._startDeckAt(this.deckA, startOffsetA, scheduleTime);
    this._startDeckAt(this.deckB, startOffsetB, scheduleTime);
  }

  private _startDeckAt(deck: DeckState, offset: number, when: number): void {
    if (!deck.buffer) return;

    const source = this.ctx.createBufferSource();
    source.buffer = deck.buffer;
    source.playbackRate.value = deck.playbackRate;
    source.connect(deck.gainNode);
    source.start(when, offset);

    deck.source = source;
    deck.startContextTime = when;
    deck.startOffset = offset;
    deck.playing = true;
  }

  /** Start a single deck from a given offset */
  startDeck(deckId: 'A' | 'B', offset: number = 0): void {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    this.stopDeck(deckId);

    if (!deck.buffer) return;

    const now = this.ctx.currentTime;
    this._startDeckAt(deck, offset, now);
  }

  /** Stop a deck */
  stopDeck(deckId: 'A' | 'B'): void {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (deck.source && deck.playing) {
      try {
        deck.source.stop();
      } catch (_) {
        // Already stopped
      }
      deck.source.disconnect();
    }
    deck.source = null;
    deck.playing = false;
  }

  /** Toggle play/pause for a deck */
  toggleDeck(deckId: 'A' | 'B'): void {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (deck.playing) {
      const pos = this.getPosition(deckId);
      this.stopDeck(deckId);
      deck.startOffset = pos; // remember position for resume
    } else {
      this.startDeck(deckId, deck.startOffset);
    }
  }

  /** Set pre-gain for a deck [0..1] */
  setGain(deckId: 'A' | 'B', value: number): void {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    deck.gainNode.gain.setTargetAtTime(value, this.ctx.currentTime, 0.01);
  }

  /**
   * Set crossfader position [0..1].
   * 0 = full A, 1 = full B.
   * Uses equal-power (sqrt) curve.
   */
  setCrossfader(value: number): void {
    this._crossfaderValue = value;
    // Equal-power crossfade
    const gainA = Math.sqrt(1 - value);
    const gainB = Math.sqrt(value);
    this.crossfadeA.gain.setTargetAtTime(gainA, this.ctx.currentTime, 0.005);
    this.crossfadeB.gain.setTargetAtTime(gainB, this.ctx.currentTime, 0.005);
  }

  get crossfaderValue(): number {
    return this._crossfaderValue;
  }

  /**
   * Set DJ filter for a deck.
   * knobValue in [0..1]: 0.5 = bypass, <0.5 = low-pass, >0.5 = high-pass.
   */
  setFilter(deckId: 'A' | 'B', knobValue: number): void {
    const deck = deckId === 'A' ? this.deckA : this.deckB;

    if (Math.abs(knobValue - 0.5) < 0.02) {
      // Center = bypass
      deck.filterLP.frequency.setTargetAtTime(20000, this.ctx.currentTime, 0.02);
      deck.filterHP.frequency.setTargetAtTime(20, this.ctx.currentTime, 0.02);
      deck.filterLP.Q.setTargetAtTime(0.707, this.ctx.currentTime, 0.02);
      deck.filterHP.Q.setTargetAtTime(0.707, this.ctx.currentTime, 0.02);
      deck.filterActive = false;
      return;
    }

    deck.filterActive = true;

    if (knobValue < 0.5) {
      // Low-pass: sweep from 20kHz down to ~100Hz
      const t = knobValue / 0.5; // 0..1 where 1=fully open
      const freq = 100 * Math.pow(200, t); // 100Hz..20kHz log sweep
      const q = 0.707 + (1 - t) * 4; // resonance increases at extremes
      deck.filterLP.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.02);
      deck.filterHP.frequency.setTargetAtTime(20, this.ctx.currentTime, 0.02);
      deck.filterLP.Q.setTargetAtTime(q, this.ctx.currentTime, 0.02);
      deck.filterHP.Q.setTargetAtTime(0.707, this.ctx.currentTime, 0.02);
    } else {
      // High-pass: sweep from 20Hz up to ~5kHz
      const t = (knobValue - 0.5) / 0.5; // 0..1 where 1=max high-pass
      const freq = 20 * Math.pow(250, t); // 20Hz..5kHz log sweep
      const q = 0.707 + t * 4;
      deck.filterHP.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.02);
      deck.filterLP.frequency.setTargetAtTime(20000, this.ctx.currentTime, 0.02);
      deck.filterHP.Q.setTargetAtTime(q, this.ctx.currentTime, 0.02);
      deck.filterLP.Q.setTargetAtTime(0.707, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Set tempo/pitch for a deck.
   * normalized [0..1], center 0.5 = normal speed.
   * pitchRangeSemitones controls max deviation.
   */
  setTempo(deckId: 'A' | 'B', normalizedValue: number, pitchRangeSemitones: number = 8): void {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    const semis = (normalizedValue - 0.5) * 2 * pitchRangeSemitones;
    const rate = Math.pow(2, semis / 12);
    deck.playbackRate = rate;
    if (deck.source) {
      deck.source.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.05);
    }
  }
}
