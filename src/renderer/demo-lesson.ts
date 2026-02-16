/**
 * Demo lesson with procedurally generated audio.
 *
 * Generates two simple rhythmic loops so the prototype is runnable
 * without external audio files.
 */

import { Lesson } from './lesson';

export const DEMO_LESSON: Lesson = {
  name: 'Basic Crossfade Training',
  trackA: '__generated__',
  trackB: '__generated__',
  bpm: 128,
  beatsPerBar: 4,
  leadInBeats: 4, // 1 bar lead-in
  steps: [
    {
      label: 'Crossfade A → B',
      phraseABeats: 32,  // bar 8
      phraseBBeats: 32,
      windowBeats: 4,
      rampBeats: 16,     // "Next" callout 4 bars before
      targetMix: 'B',
    },
    {
      label: 'Crossfade B → A',
      phraseABeats: 64,  // bar 16
      phraseBBeats: 64,
      windowBeats: 4,
      rampBeats: 16,
      targetMix: 'A',
    },
    {
      label: 'Quick crossfade to B',
      phraseABeats: 96,  // bar 24
      phraseBBeats: 96,
      windowBeats: 2,
      rampBeats: 8,
      targetMix: 'B',
    },
    {
      label: 'Final blend to A',
      phraseABeats: 128, // bar 32
      phraseBBeats: 128,
      windowBeats: 4,
      rampBeats: 16,
      targetMix: 'A',
    },
  ],
};

/**
 * Generate a kick-heavy loop for Deck A (lower, punchier).
 */
export function generateTrackA(ctx: AudioContext, durationSec: number, bpm: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.ceil(durationSec * sr);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);

  const spb = 60 / bpm;
  const beatSamples = Math.round(spb * sr);

  for (let i = 0; i < length; i++) {
    const beatIndex = Math.floor(i / beatSamples);
    const posInBeat = (i % beatSamples) / sr;

    // Kick on every beat (exponential sine sweep)
    const kickEnv = Math.exp(-posInBeat * 20);
    const kickFreq = 150 * Math.exp(-posInBeat * 15) + 50;
    const kick = Math.sin(2 * Math.PI * kickFreq * posInBeat) * kickEnv * 0.6;

    // Hi-hat on off-beats
    let hihat = 0;
    if (beatIndex % 2 === 1) {
      const hhEnv = Math.exp(-posInBeat * 40);
      hihat = (Math.random() * 2 - 1) * hhEnv * 0.15;
    }

    // Sub bass tone (every 4 beats)
    let sub = 0;
    if (beatIndex % 4 === 0) {
      const subEnv = Math.exp(-posInBeat * 3);
      sub = Math.sin(2 * Math.PI * 55 * posInBeat) * subEnv * 0.3;
    }

    data[i] = kick + hihat + sub;
  }

  return buffer;
}

/**
 * Generate a hi-hat/synth-heavy loop for Deck B (brighter, more melodic).
 */
export function generateTrackB(ctx: AudioContext, durationSec: number, bpm: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.ceil(durationSec * sr);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);

  const spb = 60 / bpm;
  const beatSamples = Math.round(spb * sr);

  // Simple melody notes (semitone offsets from A3=220Hz)
  const melody = [0, 3, 5, 7, 5, 3, 0, -2];

  for (let i = 0; i < length; i++) {
    const beatIndex = Math.floor(i / beatSamples);
    const posInBeat = (i % beatSamples) / sr;

    // Lighter kick (every other beat)
    let kick = 0;
    if (beatIndex % 2 === 0) {
      const kickEnv = Math.exp(-posInBeat * 25);
      kick = Math.sin(2 * Math.PI * 100 * posInBeat) * kickEnv * 0.3;
    }

    // Hi-hat on every 8th note
    const eighthPos = (i % Math.round(beatSamples / 2)) / sr;
    const hhEnv = Math.exp(-eighthPos * 50);
    const hihat = (Math.random() * 2 - 1) * hhEnv * 0.12;

    // Synth melody (changes every beat)
    const noteIndex = beatIndex % melody.length;
    const freq = 220 * Math.pow(2, melody[noteIndex] / 12);
    const synthEnv = Math.exp(-posInBeat * 4);
    const synth = Math.sin(2 * Math.PI * freq * posInBeat) * synthEnv * 0.2;

    // Clap on beats 2 and 4 (within a 4-beat bar)
    let clap = 0;
    if (beatIndex % 4 === 1 || beatIndex % 4 === 3) {
      const clapEnv = Math.exp(-posInBeat * 30);
      clap = (Math.random() * 2 - 1) * clapEnv * 0.2;
    }

    data[i] = kick + hihat + synth + clap;
  }

  return buffer;
}
