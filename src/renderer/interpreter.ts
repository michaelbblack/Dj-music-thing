/**
 * Lesson interpreter — drives step progression, countdown, GO, and evaluation.
 *
 * All timing is derived from audio playback positions, not wall-clock.
 */

import { Lesson, Step } from './lesson';
import { Timing } from './timing';
import { Transport } from './transport';
import { Scoring, StepResult } from './scoring';

export type StepPhase = 'idle' | 'pre' | 'leadIn' | 'countdown' | 'go' | 'evaluated';

export interface InterpreterState {
  currentStepIndex: number;
  phase: StepPhase;
  /** Time-to-GO in seconds (from audio) */
  timeToGo: number;
  /** Beats to GO */
  beatsToGo: number;
  /** Current step label */
  label: string;
  /** Last evaluation result (if phase === 'evaluated') */
  lastResult: StepResult | null;
  /** Whether all steps are complete */
  finished: boolean;
}

export class LessonInterpreter {
  private lesson: Lesson;
  private timing: Timing;
  private transport: Transport;
  private scoring: Scoring;

  private stepIndex = 0;
  private phase: StepPhase = 'idle';
  private lastResult: StepResult | null = null;
  private stepEvaluated = false;
  private goMomentLogged = false;

  /** Toast display timeout tracking */
  private toastClearTime = 0;

  constructor(lesson: Lesson, timing: Timing, transport: Transport, scoring: Scoring) {
    this.lesson = lesson;
    this.timing = timing;
    this.transport = transport;
    this.scoring = scoring;
  }

  /** Get current step */
  get currentStep(): Step | null {
    if (this.stepIndex >= this.lesson.steps.length) return null;
    return this.lesson.steps[this.stepIndex];
  }

  /** Compute start offsets for the lesson (step 0 alignment) */
  computeStartOffsets(): { startA: number; startB: number } {
    const step0 = this.lesson.steps[0];
    if (!step0) return { startA: 0, startB: 0 };

    const phraseASec = this.timing.beatsToSeconds(step0.phraseABeats);
    const phraseBSec = this.timing.beatsToSeconds(step0.phraseBBeats);
    const goAt = Math.min(phraseASec, phraseBSec);

    return {
      startA: phraseASec - goAt,
      startB: phraseBSec - goAt,
    };
  }

  /** Start the lesson: seek decks and begin playback */
  start(): void {
    const { startA, startB } = this.computeStartOffsets();
    this.transport.startAligned(startA, startB);
    this.stepIndex = 0;
    this.phase = 'pre';
    this.stepEvaluated = false;
    this.goMomentLogged = false;
    this.lastResult = null;
  }

  /**
   * Tick — call every animation frame.
   * Reads audio positions and drives state machine.
   */
  tick(crossfaderValue: number): InterpreterState {
    const step = this.currentStep;

    if (!step || this.stepIndex >= this.lesson.steps.length) {
      return {
        currentStepIndex: this.stepIndex,
        phase: 'idle',
        timeToGo: 0,
        beatsToGo: 0,
        label: 'Lesson complete!',
        lastResult: this.lastResult,
        finished: true,
      };
    }

    // Compute time-to-GO from audio heads
    const posA = this.transport.getPosition('A');
    const posB = this.transport.getPosition('B');
    const phraseASec = this.timing.beatsToSeconds(step.phraseABeats);
    const phraseBSec = this.timing.beatsToSeconds(step.phraseBBeats);

    const tA = phraseASec - posA;
    const tB = phraseBSec - posB;
    const timeToGo = (tA + tB) / 2;
    const beatsToGo = this.timing.secondsToBeats(timeToGo);

    const leadInSec = this.timing.beatsToSeconds(this.lesson.leadInBeats);
    const windowSec = this.timing.beatsToSeconds(step.windowBeats);
    const rampSec = this.timing.beatsToSeconds(step.rampBeats);

    // State machine
    if (!this.stepEvaluated) {
      if (timeToGo > rampSec) {
        this.phase = 'pre';
      } else if (timeToGo > leadInSec) {
        this.phase = 'leadIn';
      } else if (timeToGo > 0) {
        this.phase = 'countdown';
      } else if (timeToGo <= 0 && timeToGo > -windowSec) {
        this.phase = 'go';

        // Log GO moment for acceptance test verification
        if (!this.goMomentLogged) {
          console.log(
            `[GO] Step ${this.stepIndex} "${step.label}" | ` +
            `DeckA pos=${posA.toFixed(3)}s target=${phraseASec.toFixed(3)}s Δ=${(posA - phraseASec).toFixed(3)}s | ` +
            `DeckB pos=${posB.toFixed(3)}s target=${phraseBSec.toFixed(3)}s Δ=${(posB - phraseBSec).toFixed(3)}s`
          );
          this.goMomentLogged = true;
        }
      } else {
        // Window expired without explicit evaluation — auto-miss
        this._evaluateStep(posA, posB, phraseASec, phraseBSec, crossfaderValue, step, windowSec);
      }

      // Check for early/on-time commitment during GO window
      if (this.phase === 'go' && !this.stepEvaluated) {
        const dt = ((posA - phraseASec) + (posB - phraseBSec)) / 2;
        const committed = step.targetMix === 'B'
          ? crossfaderValue >= 0.7
          : crossfaderValue <= 0.3;

        if (committed) {
          this._evaluateStep(posA, posB, phraseASec, phraseBSec, crossfaderValue, step, windowSec);
        }
      }
    } else {
      this.phase = 'evaluated';

      // Auto-advance after toast display (2 seconds)
      if (performance.now() > this.toastClearTime) {
        this._advanceStep();
      }
    }

    return {
      currentStepIndex: this.stepIndex,
      phase: this.phase,
      timeToGo,
      beatsToGo,
      label: step.label,
      lastResult: this.lastResult,
      finished: false,
    };
  }

  private _evaluateStep(
    posA: number,
    posB: number,
    phraseASec: number,
    phraseBSec: number,
    crossfaderValue: number,
    step: Step,
    windowSec: number
  ): void {
    const dt = ((posA - phraseASec) + (posB - phraseBSec)) / 2;
    this.lastResult = this.scoring.evaluate(dt, crossfaderValue, step.targetMix, windowSec);
    this.stepEvaluated = true;
    this.toastClearTime = performance.now() + 2000;

    console.log(
      `[SCORE] Step ${this.stepIndex}: ${this.lastResult.grade} ` +
      `Δt=${this.lastResult.dt.toFixed(3)}s +${this.lastResult.points}pts ` +
      `(total: ${this.scoring.totalScore})`
    );
  }

  private _advanceStep(): void {
    this.stepIndex++;
    this.stepEvaluated = false;
    this.goMomentLogged = false;
    this.phase = 'pre';
  }

  /** Reset interpreter to beginning */
  reset(): void {
    this.stepIndex = 0;
    this.phase = 'idle';
    this.lastResult = null;
    this.stepEvaluated = false;
    this.goMomentLogged = false;
    this.scoring.reset();
  }
}
