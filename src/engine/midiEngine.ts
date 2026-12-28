import { MidiDeviceInfo } from '../types/music';

export interface MidiMessageCallback {
  onNoteOn: (note: number, velocity: number) => void;
  onNoteOff: (note: number) => void;
  onSustain: (down: boolean) => void;
  onPitchBend: (value: number) => void;
  onModulation: (value: number) => void;
}

class WebMidiManager {
  private access: MIDIAccess | null = null;
  private activeInputId: string = '';
  private callbacks: MidiMessageCallback | null = null;
  private onDevicesChange: ((devices: MidiDeviceInfo[]) => void) | null = null;

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  public async init(onDevicesChange?: (devices: MidiDeviceInfo[]) => void): Promise<MidiDeviceInfo[]> {
    this.onDevicesChange = onDevicesChange ?? null;
    if (!this.isSupported()) return [];
    try {
      this.access = await navigator.requestMIDIAccess();
      this.access.onstatechange = () => {
        const list = this.getInputs();
        this.onDevicesChange?.(list);
      };
      return this.getInputs();
    } catch {
      return [];
    }
  }

  public getInputs(): MidiDeviceInfo[] {
    if (!this.access) return [];
    const list: MidiDeviceInfo[] = [];
    this.access.inputs.forEach((input) => {
      list.push({
        id: input.id,
        name: input.name || 'MIDI Device',
        manufacturer: input.manufacturer || 'Unknown',
        state: input.state,
      });
    });
    return list;
  }

  public bindInput(inputId: string, callbacks: MidiMessageCallback): void {
    this.callbacks = callbacks;
    if (!this.access) return;

    this.access.inputs.forEach((input) => {
      input.onmidimessage = null;
    });

    this.activeInputId = inputId;
    if (!inputId) return;

    const target = this.access.inputs.get(inputId);
    if (target) {
      target.onmidimessage = (event) => this.handleMessage(event);
    }
  }

  public getActiveInputId(): string {
    return this.activeInputId;
  }

  private handleMessage(event: MIDIMessageEvent): void {
    const data = event.data;
    if (!data || data.length < 2 || !this.callbacks) return;
    const status = data[0] & 0xf0;
    const d1 = data[1];
    const d2 = data[2] ?? 0;

    if (status === 0x90) {
      if (d2 > 0) this.callbacks.onNoteOn(d1, d2);
      else this.callbacks.onNoteOff(d1);
    } else if (status === 0x80) {
      this.callbacks.onNoteOff(d1);
    } else if (status === 0xb0) {
      if (d1 === 64) this.callbacks.onSustain(d2 >= 64);
      else if (d1 === 1) this.callbacks.onModulation(d2 / 127);
    } else if (status === 0xe0) {
      const val = ((d2 << 7) | d1) - 8192;
      this.callbacks.onPitchBend(val / 8192);
    }
  }
}

export const midiManager = new WebMidiManager();
