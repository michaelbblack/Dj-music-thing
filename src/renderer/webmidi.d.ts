/**
 * Web MIDI API type declarations.
 */

declare namespace WebMidi {
  interface MIDIOptions {
    sysex?: boolean;
  }

  interface MIDIAccess {
    inputs: Map<string, MIDIInput>;
    outputs: Map<string, MIDIOutput>;
    onstatechange: ((event: MIDIConnectionEvent) => void) | null;
  }

  interface MIDIConnectionEvent extends Event {
    port: MIDIPort;
  }

  interface MIDIPort {
    id: string;
    name: string | null;
    manufacturer: string | null;
    type: 'input' | 'output';
    state: 'connected' | 'disconnected';
    connection: 'open' | 'closed' | 'pending';
  }

  interface MIDIInput extends MIDIPort {
    onmidimessage: ((event: MIDIMessageEvent) => void) | null;
  }

  interface MIDIOutput extends MIDIPort {
    send(data: number[] | Uint8Array, timestamp?: number): void;
  }

  interface MIDIMessageEvent extends Event {
    data: Uint8Array;
    receivedTime: number;
  }
}

interface Navigator {
  requestMIDIAccess(options?: WebMidi.MIDIOptions): Promise<WebMidi.MIDIAccess>;
}
