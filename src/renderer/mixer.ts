/**
 * Mixer controller — binds MIDI control events to the audio transport.
 *
 * Handles: crossfader, per-deck gain, filter, tempo, play toggle.
 */

import { Transport } from './transport';
import { ControlId } from './midi';

export interface MixerState {
  crossfader: number;
  gainA: number;
  gainB: number;
  filterA: number;
  filterB: number;
  tempoA: number;
  tempoB: number;
}

export class Mixer {
  private transport: Transport;
  state: MixerState;
  private pitchRangeSemitones = 8;

  constructor(transport: Transport) {
    this.transport = transport;
    this.state = {
      crossfader: 0.5,
      gainA: 1.0,
      gainB: 1.0,
      filterA: 0.5,
      filterB: 0.5,
      tempoA: 0.5,
      tempoB: 0.5,
    };
  }

  /** Handle a routed MIDI control event */
  handleControl(controlId: ControlId, value: number): void {
    switch (controlId) {
      case 'crossfader':
        this.state.crossfader = value;
        this.transport.setCrossfader(value);
        break;
      case 'gainA':
        this.state.gainA = value;
        this.transport.setGain('A', value);
        break;
      case 'gainB':
        this.state.gainB = value;
        this.transport.setGain('B', value);
        break;
      case 'filterA':
        this.state.filterA = value;
        this.transport.setFilter('A', value);
        break;
      case 'filterB':
        this.state.filterB = value;
        this.transport.setFilter('B', value);
        break;
      case 'tempoA':
        this.state.tempoA = value;
        this.transport.setTempo('A', value, this.pitchRangeSemitones);
        break;
      case 'tempoB':
        this.state.tempoB = value;
        this.transport.setTempo('B', value, this.pitchRangeSemitones);
        break;
      case 'playA':
        if (value > 0.5) this.transport.toggleDeck('A');
        break;
      case 'playB':
        if (value > 0.5) this.transport.toggleDeck('B');
        break;
    }
  }

  /** Programmatically set crossfader (e.g., from UI slider) */
  setCrossfader(value: number): void {
    this.handleControl('crossfader', value);
  }
}
