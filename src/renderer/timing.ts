/**
 * Beat math and timing module.
 *
 * All training timing is driven by audio playback position, not wall-clock.
 * Conversions: samples ↔ seconds ↔ beats.
 */

export interface TimingConfig {
  bpm: number;
  beatsPerBar: number;
  sampleRate: number;
}

export class Timing {
  bpm: number;
  beatsPerBar: number;
  sampleRate: number;

  constructor(config: TimingConfig) {
    this.bpm = config.bpm;
    this.beatsPerBar = config.beatsPerBar;
    this.sampleRate = config.sampleRate;
  }

  /** Seconds per beat */
  get spb(): number {
    return 60 / this.bpm;
  }

  /** Seconds per bar */
  get secondsPerBar(): number {
    return this.spb * this.beatsPerBar;
  }

  /** Beats → seconds */
  beatsToSeconds(beats: number): number {
    return beats * this.spb;
  }

  /** Seconds → beats */
  secondsToBeats(seconds: number): number {
    return seconds / this.spb;
  }

  /** Samples → seconds */
  samplesToSeconds(samples: number): number {
    return samples / this.sampleRate;
  }

  /** Seconds → samples */
  secondsToSamples(seconds: number): number {
    return Math.round(seconds * this.sampleRate);
  }

  /** Samples → beats */
  samplesToBeats(samples: number): number {
    return this.secondsToBeats(this.samplesToSeconds(samples));
  }

  /** Beats → samples */
  beatsToSamples(beats: number): number {
    return this.secondsToSamples(this.beatsToSeconds(beats));
  }

  /** Beats → { bars, beats } display */
  beatsToBarsBeatDisplay(totalBeats: number): { bars: number; beats: number } {
    const bars = Math.floor(totalBeats / this.beatsPerBar);
    const beats = totalBeats - bars * this.beatsPerBar;
    return { bars, beats };
  }

  /** Format beats remaining as "X bars Y beats" */
  formatBeatsRemaining(beatsRemaining: number): string {
    const { bars, beats } = this.beatsToBarsBeatDisplay(Math.max(0, beatsRemaining));
    if (bars > 0) {
      return `${bars} bar${bars !== 1 ? 's' : ''} ${Math.round(beats)} beat${Math.round(beats) !== 1 ? 's' : ''}`;
    }
    return `${beats.toFixed(1)} beats`;
  }
}
