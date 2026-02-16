/**
 * MIDI input router with learn mode.
 *
 * Routes controller inputs to Deck A / Deck B / Global controls using
 * stable device identifiers (name, manufacturer) rather than port indices.
 */

export interface MidiSignature {
  /** Stable device identifier: display name */
  deviceName: string;
  /** MIDI channel (0-15) */
  channel: number;
  /** Message type */
  type: 'cc' | 'note' | 'pitchbend';
  /** CC number or note number (undefined for pitchbend) */
  controlNumber?: number;
}

export type ControlId =
  | 'crossfader'
  | 'gainA'
  | 'gainB'
  | 'filterA'
  | 'filterB'
  | 'tempoA'
  | 'tempoB'
  | 'playA'
  | 'playB';

export interface ControlMapping {
  controlId: ControlId;
  signature: MidiSignature;
}

export type MidiEventCallback = (controlId: ControlId, value: number) => void;
export type LearnCallback = (signature: MidiSignature, rawValue: number) => void;

function signaturesMatch(a: MidiSignature, b: MidiSignature): boolean {
  return (
    a.deviceName === b.deviceName &&
    a.channel === b.channel &&
    a.type === b.type &&
    a.controlNumber === b.controlNumber
  );
}

export class MidiRouter {
  private mappings: ControlMapping[] = [];
  private access: WebMidi.MIDIAccess | null = null;
  private onControl: MidiEventCallback | null = null;
  private learnCallback: LearnCallback | null = null;
  private _lastEvents: Array<{ signature: MidiSignature; value: number; time: number }> = [];

  /** Initialize Web MIDI and start listening */
  async init(): Promise<boolean> {
    if (!navigator.requestMIDIAccess) {
      console.warn('Web MIDI not available');
      return false;
    }

    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this._bindInputs();
      // Re-bind when devices change (hot-plug)
      this.access.onstatechange = () => this._bindInputs();
      return true;
    } catch (err) {
      console.error('MIDI init failed:', err);
      return false;
    }
  }

  /** Set the callback for routed control events */
  setControlCallback(cb: MidiEventCallback): void {
    this.onControl = cb;
  }

  /** Enter learn mode: next physical control moved calls cb with its signature */
  startLearn(cb: LearnCallback): void {
    this.learnCallback = cb;
  }

  /** Exit learn mode */
  stopLearn(): void {
    this.learnCallback = null;
  }

  get isLearning(): boolean {
    return this.learnCallback !== null;
  }

  /** Load mappings from a JSON-serializable array */
  loadMappings(mappings: ControlMapping[]): void {
    this.mappings = [...mappings];
  }

  /** Get current mappings (for saving) */
  getMappings(): ControlMapping[] {
    return [...this.mappings];
  }

  /** Set a single mapping (replaces existing for that controlId) */
  setMapping(controlId: ControlId, signature: MidiSignature): void {
    this.mappings = this.mappings.filter(m => m.controlId !== controlId);
    this.mappings.push({ controlId, signature });
  }

  /** Get recent MIDI events for debug display */
  getLastEvents(): Array<{ signature: MidiSignature; value: number; time: number }> {
    return this._lastEvents.slice(-10);
  }

  /** Get list of connected MIDI input device names */
  getDeviceNames(): string[] {
    if (!this.access) return [];
    const names: string[] = [];
    this.access.inputs.forEach(input => {
      names.push(input.name || 'Unknown Device');
    });
    return names;
  }

  private _bindInputs(): void {
    if (!this.access) return;
    this.access.inputs.forEach(input => {
      // Remove old handler to avoid duplicates
      input.onmidimessage = null;
      input.onmidimessage = (event: WebMidi.MIDIMessageEvent) => {
        this._handleMessage(input, event);
      };
    });
  }

  private _handleMessage(input: WebMidi.MIDIInput, event: WebMidi.MIDIMessageEvent): void {
    const data = event.data;
    if (!data || data.length < 2) return;

    const statusByte = data[0];
    const channel = statusByte & 0x0f;
    const msgType = statusByte & 0xf0;

    let signature: MidiSignature | null = null;
    let normalizedValue = 0;

    if (msgType === 0xb0) {
      // CC
      const cc = data[1];
      const value = data[2];
      signature = {
        deviceName: input.name || 'Unknown',
        channel,
        type: 'cc',
        controlNumber: cc,
      };
      normalizedValue = value / 127;
    } else if (msgType === 0x90 || msgType === 0x80) {
      // Note on/off
      const note = data[1];
      const velocity = msgType === 0x90 ? data[2] : 0;
      signature = {
        deviceName: input.name || 'Unknown',
        channel,
        type: 'note',
        controlNumber: note,
      };
      normalizedValue = velocity / 127;
    } else if (msgType === 0xe0) {
      // Pitch bend
      const lsb = data[1];
      const msb = data[2];
      const bendValue = (msb << 7) | lsb; // 0..16383
      signature = {
        deviceName: input.name || 'Unknown',
        channel,
        type: 'pitchbend',
      };
      normalizedValue = bendValue / 16383;
    }

    if (!signature) return;

    // Record for debug
    this._lastEvents.push({ signature, value: normalizedValue, time: performance.now() });
    if (this._lastEvents.length > 50) this._lastEvents.shift();

    // Learn mode
    if (this.learnCallback) {
      this.learnCallback(signature, normalizedValue);
      return;
    }

    // Route to mapped control
    for (const mapping of this.mappings) {
      if (signaturesMatch(mapping.signature, signature)) {
        if (this.onControl) {
          this.onControl(mapping.controlId, normalizedValue);
        }
        return;
      }
    }
  }
}
