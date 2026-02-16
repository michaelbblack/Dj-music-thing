/**
 * Lesson data model — defines tracks, steps, and validation.
 *
 * Beats-first authoring: primary fields are in beats.
 */

export interface Step {
  /** Player-facing instruction label */
  label: string;
  /** Phrase point in Track A (beats) */
  phraseABeats: number;
  /** Phrase point in Track B (beats) */
  phraseBBeats: number;
  /** Evaluation window size (beats) */
  windowBeats: number;
  /** Guidance ramp size (beats) — when "Get ready" appears */
  rampBeats: number;
  /** Target mix: which deck should be active at GO */
  targetMix: 'A' | 'B';
}

export interface Lesson {
  name: string;
  trackA: string; // audio asset path/URL
  trackB: string;
  bpm: number;
  beatsPerBar: number;
  leadInBeats: number;
  steps: Step[];
}

export function validateLesson(lesson: Lesson): string[] {
  const errors: string[] = [];

  if (lesson.bpm <= 0) errors.push('BPM must be positive');
  if (lesson.beatsPerBar <= 0) errors.push('beatsPerBar must be positive');
  if (lesson.leadInBeats < 0) errors.push('leadInBeats must be non-negative');
  if (!lesson.steps.length) errors.push('Lesson must have at least one step');

  const spb = 60 / lesson.bpm;
  let prevGoSec = -Infinity;

  for (let i = 0; i < lesson.steps.length; i++) {
    const s = lesson.steps[i];
    if (s.phraseABeats < 0) errors.push(`Step ${i}: phraseABeats must be non-negative`);
    if (s.phraseBBeats < 0) errors.push(`Step ${i}: phraseBBeats must be non-negative`);
    if (s.windowBeats <= 0) errors.push(`Step ${i}: windowBeats must be > 0`);
    if (s.rampBeats <= 0) errors.push(`Step ${i}: rampBeats must be > 0`);

    // Check chronological order by GO time (using phraseA as reference)
    const goSec = s.phraseABeats * spb;
    if (goSec < prevGoSec) {
      errors.push(`Step ${i}: GO time (${goSec.toFixed(2)}s) is before previous step (${prevGoSec.toFixed(2)}s). Steps must be chronological.`);
    }
    prevGoSec = goSec;
  }

  return errors;
}

/** Compute GO time in seconds for a step */
export function stepGoTimeSec(step: Step, spb: number): number {
  // GO is when both decks reach phrase points simultaneously.
  // We use phraseA as the reference point relative to playback start.
  return step.phraseABeats * spb;
}
