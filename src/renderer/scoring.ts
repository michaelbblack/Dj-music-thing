/**
 * Scoring module — evaluates timing and mix position at/after GO.
 */

export type Grade = 'Perfect' | 'Great' | 'Good' | 'Miss';

export interface StepResult {
  grade: Grade;
  /** Signed delta-time in seconds (negative = early, positive = late) */
  dt: number;
  /** Points awarded */
  points: number;
  /** Whether the player committed to the target mix */
  committed: boolean;
}

export interface ScoringConfig {
  /** Threshold for considering crossfader committed to a side */
  commitThreshold: number;
}

const DEFAULT_CONFIG: ScoringConfig = {
  commitThreshold: 0.7,
};

const GRADE_THRESHOLDS: { grade: Grade; maxDt: number; points: number }[] = [
  { grade: 'Perfect', maxDt: 0.05, points: 100 },
  { grade: 'Great', maxDt: 0.10, points: 75 },
  { grade: 'Good', maxDt: 0.20, points: 50 },
];

export class Scoring {
  totalScore = 0;
  results: StepResult[] = [];
  private config: ScoringConfig;

  constructor(config: Partial<ScoringConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Evaluate a step.
   *
   * @param dt Average delta-time = avg(currentA - phraseA, currentB - phraseB) in seconds
   * @param crossfaderValue Current crossfader position [0..1]
   * @param targetMix 'A' or 'B'
   * @param windowSec Evaluation window in seconds
   */
  evaluate(
    dt: number,
    crossfaderValue: number,
    targetMix: 'A' | 'B',
    windowSec: number
  ): StepResult {
    // Check commitment: for target B, crossfader should be >= threshold;
    // for target A, crossfader should be <= (1 - threshold)
    const committed =
      targetMix === 'B'
        ? crossfaderValue >= this.config.commitThreshold
        : crossfaderValue <= 1 - this.config.commitThreshold;

    const absDt = Math.abs(dt);

    // If outside window or not committed: miss
    if (absDt > windowSec || !committed) {
      const result: StepResult = { grade: 'Miss', dt, points: 0, committed };
      this.results.push(result);
      return result;
    }

    // Grade by timing accuracy
    for (const { grade, maxDt, points } of GRADE_THRESHOLDS) {
      if (absDt <= maxDt) {
        const result: StepResult = { grade, dt, points, committed };
        this.totalScore += points;
        this.results.push(result);
        return result;
      }
    }

    // Fallback: within window but worse than "Good" threshold
    const result: StepResult = { grade: 'Miss', dt, points: 0, committed };
    this.results.push(result);
    return result;
  }

  /** Reset scoring for a new lesson */
  reset(): void {
    this.totalScore = 0;
    this.results = [];
  }
}
