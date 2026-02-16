# How to Map a New DJ Controller

This guide explains how to capture MIDI signatures from your DJ controller and
map them to controls in the DJ Training Game.

## Overview

The app uses **stable device identifiers** (device name, MIDI channel, message
type, control number) rather than port indices. This means mappings survive
device re-enumeration and hot-plugging.

Mappings are stored in the browser's `localStorage` under the key
`dj-trainer-midi-mappings` and persist across sessions.

## Controls you can map

| Control ID   | Description                          |
|-------------|--------------------------------------|
| `crossfader` | Global crossfader (0 = Deck A, 1 = Deck B) |
| `gainA`      | Deck A pre-gain / volume fader       |
| `gainB`      | Deck B pre-gain / volume fader       |
| `filterA`    | Deck A DJ filter knob (center = flat) |
| `filterB`    | Deck B DJ filter knob                |
| `tempoA`     | Deck A tempo/pitch slider            |
| `tempoB`     | Deck B tempo/pitch slider            |
| `playA`      | Deck A play/pause toggle             |
| `playB`      | Deck B play/pause toggle             |

## Step-by-step mapping

### 1. Connect your controller

Plug in your DJ controller via USB. The app uses Web MIDI, so no drivers are
needed beyond what the OS provides. The device should appear in the debug
overlay under "Devices:".

### 2. Open the MIDI Mapping panel

The mapping table is in the bottom-right of the app window. Each control shows
its current mapping (or "(unmapped)").

### 3. Use Learn mode

1. Click the **Learn** button next to the control you want to map.
2. The status bar will show: `Move the control for "crossfader"...`
3. Move the physical knob/fader/button on your controller.
4. The app captures the MIDI signature (device name, channel, CC/note number).
5. The mapping is saved automatically.

### 4. Verify

After mapping, move the control again. The debug overlay shows incoming MIDI
events with their signatures. Verify that:
- The correct control ID responds
- Deck A controls don't affect Deck B
- Values range from 0.00 to 1.00

### 5. Repeat for all controls

Map each control in the table. At minimum, map the crossfader and play buttons.

## How mappings are stored

Mappings are saved as JSON in `localStorage`. The format is:

```json
[
  {
    "controlId": "crossfader",
    "signature": {
      "deviceName": "DDJ-400",
      "channel": 6,
      "type": "cc",
      "controlNumber": 31
    }
  }
]
```

To export/import mappings, you can copy this JSON from the browser console:

```js
// Export
console.log(localStorage.getItem('dj-trainer-midi-mappings'));

// Import
localStorage.setItem('dj-trainer-midi-mappings', '<paste JSON here>');
```

## Troubleshooting

### Controller not detected
- Check the debug overlay for "Devices:" — is your controller listed?
- Try unplugging and re-plugging the controller.
- Ensure no other application has exclusive access to the MIDI device.

### Mapping stops working mid-session
- The app re-binds inputs on device state change (hot-plug events).
- Mappings use device **name**, not port index, so they should survive
  re-enumeration.
- If the device name changes (rare), you'll need to re-learn the mapping.

### Deck A controls affecting Deck B
- Verify you're mapping the correct physical controls.
- Check that your controller sends different channels or CC numbers for each
  deck.
- Open the debug overlay to see raw MIDI events as you move controls.

## Keyboard fallback

If no MIDI controller is available, use keyboard shortcuts:

| Key | Action |
|-----|--------|
| `←` / `→` | Move crossfader left/right |
| `Q` | Play/Pause Deck A |
| `W` | Play/Pause Deck B |
| `D` | Toggle debug overlay |

## Creating custom lessons

Save a JSON file with this structure:

```json
{
  "name": "My Lesson",
  "trackA": "track-a.mp3",
  "trackB": "track-b.mp3",
  "bpm": 128,
  "beatsPerBar": 4,
  "leadInBeats": 4,
  "steps": [
    {
      "label": "Fade to B",
      "phraseABeats": 32,
      "phraseBBeats": 32,
      "windowBeats": 4,
      "rampBeats": 16,
      "targetMix": "B"
    }
  ]
}
```

Then use "Load Custom" in the top bar to select your audio files and lesson JSON.

### Key fields

- **phraseABeats / phraseBBeats**: The beat positions in each track where the
  transition should happen. These define the "GO" moment.
- **windowBeats**: How many beats the player has to complete the transition.
- **rampBeats**: How far ahead the "Next:" callout appears.
- **targetMix**: Which deck should be audible after the transition (`"A"` or `"B"`).
