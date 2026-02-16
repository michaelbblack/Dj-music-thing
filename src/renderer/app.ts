/**
 * Main application — orchestrates all modules.
 *
 * This is the entry point for the renderer process.
 * It wires up: Transport, Timing, Lesson, Interpreter, MIDI, Mixer, Scoring, UI.
 */

import { Transport } from './transport';
import { Timing } from './timing';
import { Lesson, validateLesson } from './lesson';
import { LessonInterpreter } from './interpreter';
import { MidiRouter, ControlId, MidiSignature, ControlMapping } from './midi';
import { Mixer } from './mixer';
import { Scoring } from './scoring';
import { UI } from './ui';
import { DEMO_LESSON, generateTrackA, generateTrackB } from './demo-lesson';

// ─── State ────────────────────────────────────────────────────────
let audioCtx: AudioContext;
let transport: Transport;
let timing: Timing;
let interpreter: LessonInterpreter;
let midiRouter: MidiRouter;
let mixer: Mixer;
let scoring: Scoring;
let ui: UI;
let lesson: Lesson;
let running = false;
let animFrameId = 0;

// ─── MIDI mapping storage key ─────────────────────────────────────
const MAPPING_STORAGE_KEY = 'dj-trainer-midi-mappings';

function saveMappings(mappings: ControlMapping[]): void {
  try {
    localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(mappings));
  } catch (_) { /* ignore */ }
}

function loadMappings(): ControlMapping[] | null {
  try {
    const raw = localStorage.getItem(MAPPING_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) { /* ignore */ }
  return null;
}

// ─── Learn mode UI ─────────────────────────────────────────────────
let learnTarget: ControlId | null = null;

function startLearnFor(controlId: ControlId): void {
  learnTarget = controlId;
  const statusEl = document.getElementById('learn-status')!;
  statusEl.textContent = `Move the control for "${controlId}"...`;
  statusEl.className = 'learn-status active';

  midiRouter.startLearn((sig: MidiSignature, _value: number) => {
    midiRouter.stopLearn();
    midiRouter.setMapping(controlId, sig);
    saveMappings(midiRouter.getMappings());

    statusEl.textContent =
      `Mapped "${controlId}" → ${sig.deviceName} ch${sig.channel} ${sig.type}` +
      (sig.controlNumber !== undefined ? `#${sig.controlNumber}` : '');
    statusEl.className = 'learn-status mapped';
    learnTarget = null;

    // Refresh mapping display
    renderMappingTable();
  });
}

function renderMappingTable(): void {
  const tbody = document.getElementById('mapping-tbody')!;
  const allControls: ControlId[] = [
    'crossfader', 'gainA', 'gainB', 'filterA', 'filterB',
    'tempoA', 'tempoB', 'playA', 'playB',
  ];
  const mappings = midiRouter.getMappings();

  tbody.innerHTML = '';
  for (const cid of allControls) {
    const mapping = mappings.find(m => m.controlId === cid);
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    tdName.textContent = cid;

    const tdMapping = document.createElement('td');
    if (mapping) {
      const s = mapping.signature;
      tdMapping.textContent = `${s.deviceName} ch${s.channel} ${s.type}${s.controlNumber !== undefined ? '#' + s.controlNumber : ''}`;
    } else {
      tdMapping.textContent = '(unmapped)';
      tdMapping.className = 'unmapped';
    }

    const tdAction = document.createElement('td');
    const btn = document.createElement('button');
    btn.textContent = 'Learn';
    btn.onclick = () => startLearnFor(cid);
    tdAction.appendChild(btn);

    tr.appendChild(tdName);
    tr.appendChild(tdMapping);
    tr.appendChild(tdAction);
    tbody.appendChild(tr);
  }
}

// ─── Lesson loading (files or generated) ──────────────────────────
async function loadAudioFile(file: File): Promise<AudioBuffer> {
  const arrayBuf = await file.arrayBuffer();
  return audioCtx.decodeAudioData(arrayBuf);
}

async function initWithLesson(lessonData: Lesson, trackABuffer: AudioBuffer, trackBBuffer: AudioBuffer): Promise<void> {
  lesson = lessonData;

  // Validate
  const errors = validateLesson(lesson);
  if (errors.length > 0) {
    console.error('Lesson validation errors:', errors);
    alert('Lesson validation errors:\n' + errors.join('\n'));
    return;
  }

  // Set up timing
  timing = new Timing({
    bpm: lesson.bpm,
    beatsPerBar: lesson.beatsPerBar,
    sampleRate: audioCtx.sampleRate,
  });

  // Set up transport
  transport = new Transport(audioCtx);
  transport.loadBuffer('A', trackABuffer);
  transport.loadBuffer('B', trackBBuffer);

  // Set up mixer
  mixer = new Mixer(transport);

  // Wire MIDI → mixer
  midiRouter.setControlCallback((controlId: ControlId, value: number) => {
    mixer.handleControl(controlId, value);
  });

  // Set up scoring
  scoring = new Scoring();

  // Set up interpreter
  interpreter = new LessonInterpreter(lesson, timing, transport, scoring);

  console.log('[APP] Lesson loaded:', lesson.name);
  console.log('[APP] BPM:', lesson.bpm, '| Steps:', lesson.steps.length);

  // Enable start button
  const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
  startBtn.disabled = false;
  startBtn.textContent = `Start: ${lesson.name}`;
}

// ─── Animation loop ───────────────────────────────────────────────
function tick(): void {
  if (!running) return;

  const state = interpreter.tick(mixer.state.crossfader);
  ui.update(state, mixer.state, timing, transport, scoring, midiRouter, lesson);

  if (state.finished) {
    running = false;
    const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
    startBtn.disabled = false;
    startBtn.textContent = 'Restart';
  } else {
    animFrameId = requestAnimationFrame(tick);
  }
}

// ─── UI fallback controls (keyboard + sliders) ───────────────────
function setupFallbackControls(): void {
  // Crossfader slider
  const crossfaderSlider = document.getElementById('crossfader-slider') as HTMLInputElement;
  crossfaderSlider.addEventListener('input', () => {
    const val = parseFloat(crossfaderSlider.value);
    mixer.handleControl('crossfader', val);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!mixer) return;

    switch (e.key) {
      case 'ArrowLeft':
        crossfaderSlider.value = String(Math.max(0, parseFloat(crossfaderSlider.value) - 0.1));
        mixer.handleControl('crossfader', parseFloat(crossfaderSlider.value));
        break;
      case 'ArrowRight':
        crossfaderSlider.value = String(Math.min(1, parseFloat(crossfaderSlider.value) + 0.1));
        mixer.handleControl('crossfader', parseFloat(crossfaderSlider.value));
        break;
      case 'q':
        transport.toggleDeck('A');
        break;
      case 'w':
        transport.toggleDeck('B');
        break;
      case 'd':
        ui.toggleDebug();
        break;
    }
  });
}

// ─── Init ─────────────────────────────────────────────────────────
async function init(): Promise<void> {
  // AudioContext (created on user gesture)
  audioCtx = new AudioContext();

  // UI
  ui = new UI();

  // MIDI
  midiRouter = new MidiRouter();
  const midiOk = await midiRouter.init();
  console.log('[APP] MIDI available:', midiOk);

  // Restore saved mappings
  const saved = loadMappings();
  if (saved) {
    midiRouter.loadMappings(saved);
    console.log('[APP] Restored', saved.length, 'MIDI mappings');
  }

  renderMappingTable();
  setupFallbackControls();

  // Load demo lesson button
  const btnDemo = document.getElementById('btn-demo') as HTMLButtonElement;
  btnDemo.addEventListener('click', async () => {
    btnDemo.disabled = true;
    btnDemo.textContent = 'Generating audio...';

    // Resume AudioContext if suspended (browser autoplay policy)
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const durationSec = 120; // 2 minutes of audio
    const bufA = generateTrackA(audioCtx, durationSec, DEMO_LESSON.bpm);
    const bufB = generateTrackB(audioCtx, durationSec, DEMO_LESSON.bpm);

    await initWithLesson(DEMO_LESSON, bufA, bufB);
    btnDemo.textContent = 'Demo loaded';
  });

  // Load custom lesson (files)
  const btnLoad = document.getElementById('btn-load') as HTMLButtonElement;
  const fileA = document.getElementById('file-a') as HTMLInputElement;
  const fileB = document.getElementById('file-b') as HTMLInputElement;
  const lessonFile = document.getElementById('file-lesson') as HTMLInputElement;

  btnLoad.addEventListener('click', async () => {
    if (!fileA.files?.length || !fileB.files?.length || !lessonFile.files?.length) {
      alert('Select Track A, Track B, and a lesson JSON file.');
      return;
    }

    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    try {
      const [bufA, bufB] = await Promise.all([
        loadAudioFile(fileA.files[0]),
        loadAudioFile(fileB.files[0]),
      ]);

      const lessonText = await lessonFile.files[0].text();
      const lessonData: Lesson = JSON.parse(lessonText);

      await initWithLesson(lessonData, bufA, bufB);
    } catch (err) {
      console.error('Failed to load lesson:', err);
      alert('Failed to load: ' + (err as Error).message);
    }
  });

  // Start button
  const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  btnStart.addEventListener('click', () => {
    if (!interpreter) return;

    // Reset if restarting
    interpreter.reset();

    // Start
    interpreter.start();
    running = true;
    btnStart.disabled = true;
    btnStart.textContent = 'Running...';

    animFrameId = requestAnimationFrame(tick);
  });
}

// Boot on DOM ready
document.addEventListener('DOMContentLoaded', init);
