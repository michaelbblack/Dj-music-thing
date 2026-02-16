/**
 * UI presenter — HUD, toast, debug overlay.
 *
 * Renders to DOM elements. Correctness > polish.
 */

import { InterpreterState, StepPhase } from './interpreter';
import { MixerState } from './mixer';
import { MidiRouter, MidiSignature } from './midi';
import { Timing } from './timing';
import { Transport } from './transport';
import { Lesson } from './lesson';
import { Scoring } from './scoring';

export class UI {
  private calloutEl: HTMLElement;
  private statusEl: HTMLElement;
  private scoreEl: HTMLElement;
  private toastEl: HTMLElement;
  private debugEl: HTMLElement;
  private phaseEl: HTMLElement;

  private debugVisible = true;

  constructor() {
    this.calloutEl = document.getElementById('callout')!;
    this.statusEl = document.getElementById('status')!;
    this.scoreEl = document.getElementById('score')!;
    this.toastEl = document.getElementById('toast')!;
    this.debugEl = document.getElementById('debug')!;
    this.phaseEl = document.getElementById('phase')!;
  }

  /** Toggle debug overlay */
  toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debugEl.style.display = this.debugVisible ? 'block' : 'none';
  }

  /** Update all UI surfaces from current state */
  update(
    interpState: InterpreterState,
    mixerState: MixerState,
    timing: Timing,
    transport: Transport,
    scoring: Scoring,
    midiRouter: MidiRouter,
    lesson: Lesson
  ): void {
    this._updateCallout(interpState, timing);
    this._updateStatus(interpState, timing);
    this._updateScore(scoring);
    this._updateToast(interpState);
    this._updatePhase(interpState);
    if (this.debugVisible) {
      this._updateDebug(interpState, mixerState, timing, transport, scoring, midiRouter, lesson);
    }
  }

  private _updateCallout(state: InterpreterState, timing: Timing): void {
    if (state.finished) {
      this.calloutEl.textContent = 'Lesson Complete!';
      this.calloutEl.className = 'callout finished';
      return;
    }

    switch (state.phase) {
      case 'pre': {
        const barsRemaining = timing.formatBeatsRemaining(state.beatsToGo);
        this.calloutEl.textContent = `Next: ${state.label} in ~${barsRemaining}`;
        this.calloutEl.className = 'callout pre';
        break;
      }
      case 'leadIn':
        this.calloutEl.textContent = `Get ready... ${state.label}`;
        this.calloutEl.className = 'callout lead-in';
        break;
      case 'countdown': {
        const barsRemaining = timing.formatBeatsRemaining(state.beatsToGo);
        this.calloutEl.textContent = `${state.label} — ${barsRemaining}`;
        this.calloutEl.className = 'callout countdown';
        break;
      }
      case 'go':
        this.calloutEl.textContent = 'GO!';
        this.calloutEl.className = 'callout go';
        break;
      case 'evaluated':
        this.calloutEl.textContent = state.label;
        this.calloutEl.className = 'callout evaluated';
        break;
      default:
        this.calloutEl.textContent = '';
        this.calloutEl.className = 'callout';
    }
  }

  private _updateStatus(state: InterpreterState, timing: Timing): void {
    if (state.finished) {
      this.statusEl.textContent = '';
      return;
    }

    if (state.phase === 'countdown' || state.phase === 'leadIn') {
      const { bars, beats } = timing.beatsToBarsBeatDisplay(Math.max(0, state.beatsToGo));
      this.statusEl.textContent = `${bars}:${beats.toFixed(1)} remaining`;
    } else if (state.phase === 'go') {
      this.statusEl.textContent = 'NOW!';
    } else {
      this.statusEl.textContent = `Step ${state.currentStepIndex + 1}`;
    }
  }

  private _updateScore(scoring: Scoring): void {
    this.scoreEl.textContent = `Score: ${scoring.totalScore}`;
  }

  private _updateToast(state: InterpreterState): void {
    if (state.phase === 'evaluated' && state.lastResult) {
      const r = state.lastResult;
      const sign = r.dt >= 0 ? '+' : '';
      this.toastEl.textContent = `${r.grade} | Δt ${sign}${(r.dt * 1000).toFixed(0)}ms | +${r.points}`;
      this.toastEl.className = `toast visible grade-${r.grade.toLowerCase()}`;
    } else {
      this.toastEl.className = 'toast';
    }
  }

  private _updatePhase(state: InterpreterState): void {
    this.phaseEl.textContent = state.phase.toUpperCase();
    this.phaseEl.className = `phase ${state.phase}`;
  }

  private _updateDebug(
    interpState: InterpreterState,
    mixerState: MixerState,
    timing: Timing,
    transport: Transport,
    scoring: Scoring,
    midiRouter: MidiRouter,
    lesson: Lesson
  ): void {
    const posA = transport.getPosition('A');
    const posB = transport.getPosition('B');
    const beatsA = timing.secondsToBeats(posA);
    const beatsB = timing.secondsToBeats(posB);

    const step = interpState.currentStepIndex < lesson.steps.length
      ? lesson.steps[interpState.currentStepIndex]
      : null;

    const phraseASec = step ? timing.beatsToSeconds(step.phraseABeats) : 0;
    const phraseBSec = step ? timing.beatsToSeconds(step.phraseBBeats) : 0;

    const lastMidi = midiRouter.getLastEvents();
    const midiLines = lastMidi.slice(-5).map(e =>
      `  ${e.signature.deviceName} ch${e.signature.channel} ${e.signature.type}` +
      `${e.signature.controlNumber !== undefined ? '#' + e.signature.controlNumber : ''} = ${e.value.toFixed(2)}`
    ).join('\n');

    this.debugEl.textContent =
`--- DEBUG ---
Deck A: ${posA.toFixed(3)}s (${beatsA.toFixed(1)} beats) | playing: ${transport.deckA.playing}
Deck B: ${posB.toFixed(3)}s (${beatsB.toFixed(1)} beats) | playing: ${transport.deckB.playing}
Step ${interpState.currentStepIndex}: "${step?.label || 'n/a'}"
  phraseA: ${step?.phraseABeats ?? '-'} beats (${phraseASec.toFixed(3)}s)
  phraseB: ${step?.phraseBBeats ?? '-'} beats (${phraseBSec.toFixed(3)}s)
  timeToGo: ${interpState.timeToGo.toFixed(3)}s (${interpState.beatsToGo.toFixed(1)} beats)
Phase: ${interpState.phase}
Crossfader: ${mixerState.crossfader.toFixed(2)} | Gains: A=${mixerState.gainA.toFixed(2)} B=${mixerState.gainB.toFixed(2)}
Filters: A=${mixerState.filterA.toFixed(2)} B=${mixerState.filterB.toFixed(2)}
Tempo: A=${mixerState.tempoA.toFixed(2)} B=${mixerState.tempoB.toFixed(2)}
BPM: ${timing.bpm} | SPB: ${timing.spb.toFixed(4)}s | Rate: A=${transport.deckA.playbackRate.toFixed(3)} B=${transport.deckB.playbackRate.toFixed(3)}
Score: ${scoring.totalScore} (${scoring.results.length} steps graded)
MIDI (last 5):
${midiLines || '  (none)'}
Devices: ${midiRouter.getDeviceNames().join(', ') || '(none)'}`;
  }
}
