import { ArrangerSectionId, YamahaParseReport } from '../types/music';

export type StyleBrandFormat = 'yamaha_sff1' | 'yamaha_sff2' | 'roland_stl' | 'korg_sty' | 'builtin';

export type NtrRule = 'root_transposed' | 'root_fixed' | 'guitar';

export type NttRule =
  | 'bypass'
  | 'melody'
  | 'chord'
  | 'melodic_minor'
  | 'harmonic_minor'
  | 'dorian';

export type RtrRule =
  | 'stop'
  | 'pitch_shift'
  | 'pitch_shift_root'
  | 'retrigger'
  | 'retrigger_root';

export type StyleTrackRole =
  | 'rhythm_sub'
  | 'rhythm_main'
  | 'bass'
  | 'chord1'
  | 'chord2'
  | 'pad'
  | 'phrase1'
  | 'phrase2';

export interface CasmChannelRule {
  sourceChannel: number; // 0..15 (MIDI channel inside .STY)
  destChannel: number; // 0..15 (mapped Yamaha channel 8..15)
  name: string;
  role: StyleTrackRole;
  editable: boolean;
  noteMuteBits: number;
  chordMuteBits: number;
  sourceRootPc: number; // 0=C .. 11=B
  sourceRootName: string;
  sourceChordType: number; // 0=Maj, 1=Maj6, 2=Maj7, ...
  sourceChordName: string;
  ntr: NtrRule;
  ntt: NttRule;
  bassOn: boolean;
  highKeyPc: number; // 0..11
  highKeyName: string;
  noteLimitLow: number; // 0..127
  noteLimitHigh: number; // 0..127
  rtr: RtrRule;
  rawTableType: 'Ctab' | 'Ctb2' | 'default';
}

export interface StyleNoteEvent {
  tick: number; // tick relative to start of section
  durationTicks: number;
  channel: number; // 0..15
  midiNote: number; // 0..127
  velocity: number; // 1..127
}

export interface StyleControlEvent {
  tick: number;
  channel: number;
  controller: number;
  value: number;
}

export interface StyleTrackMeta {
  channel: number; // 0..15
  name: string;
  role: StyleTrackRole;
  program: number; // GM 0..127
  bankMsb: number;
  bankLsb: number;
  volume: number; // CC7 (0..127)
  pan: number; // CC10 (0..127)
  reverb: number; // CC91 (0..127)
  chorus: number; // CC93 (0..127)
  isDrum: boolean;
  noteCount: number;
}

export interface ParsedStyleSection {
  id: ArrangerSectionId;
  originalName: string;
  startTick: number;
  endTick: number;
  lengthTicks: number;
  bars: number;
  notes: StyleNoteEvent[];
  controls: StyleControlEvent[];
  channelRules: Record<number, CasmChannelRule>;
}

/**
 * Universal brand-agnostic internal representation of an arranger style.
 * Yamaha, Roland, and future Korg adapters all compile into this model.
 */
export interface ParsedStyleModel {
  id: string;
  name: string;
  format: StyleBrandFormat;
  ticksPerQuarter: number;
  tempoBpm: number;
  timeSignature: '4/4' | '6/8';
  beatsPerBar: number;
  tracks: StyleTrackMeta[];
  sections: Partial<Record<ArrangerSectionId, ParsedStyleSection>>;
  defaultRules: Record<number, CasmChannelRule>;
  sysexCount: number;
  totalNotes: number;
  yamahaReport?: YamahaParseReport;
}

/**
 * Multi-brand adapter interface modeled after modular workstation arrangers.
 */
export interface StyleFormatAdapter {
  readonly brandId: string;
  readonly supportedExtensions: string[];
  canParse(fileName: string, buffer: ArrayBuffer): boolean;
  parse(fileName: string, buffer: ArrayBuffer): ParsedStyleModel;
}

export function inferTrackRoleFromChannel(ch: number): StyleTrackRole {
  switch (ch) {
    case 8: return 'rhythm_sub';
    case 9: return 'rhythm_main';
    case 10: return 'bass';
    case 11: return 'chord1';
    case 12: return 'chord2';
    case 13: return 'pad';
    case 14: return 'phrase1';
    case 15: return 'phrase2';
    default: return ch === 9 ? 'rhythm_main' : 'chord1';
  }
}

export function defaultLabelForRole(role: StyleTrackRole): string {
  const map: Record<StyleTrackRole, string> = {
    rhythm_sub: 'Rhythm 1',
    rhythm_main: 'Rhythm 2',
    bass: 'Bass',
    chord1: 'Chord 1',
    chord2: 'Chord 2',
    pad: 'Pad',
    phrase1: 'Phrase 1',
    phrase2: 'Phrase 2',
  };
  return map[role];
}

export function createDefaultCasmRule(ch: number): CasmChannelRule {
  const role = inferTrackRoleFromChannel(ch);
  const isDrum = ch === 8 || ch === 9;
  const isBass = ch === 10;
  return {
    sourceChannel: ch,
    destChannel: ch,
    name: defaultLabelForRole(role),
    role,
    editable: true,
    noteMuteBits: 0x0fff,
    chordMuteBits: 0xffffffff,
    sourceRootPc: 0,
    sourceRootName: 'C',
    sourceChordType: 1,
    sourceChordName: 'Maj7',
    ntr: isDrum ? 'root_fixed' : 'root_transposed',
    ntt: isDrum ? 'bypass' : isBass ? 'melody' : role === 'pad' ? 'chord' : 'melody',
    bassOn: isBass,
    highKeyPc: 5, // F
    highKeyName: 'F',
    noteLimitLow: isDrum ? 0 : isBass ? 28 : 48,
    noteLimitHigh: isDrum ? 127 : isBass ? 55 : 84,
    rtr: isDrum ? 'retrigger' : isBass ? 'retrigger_root' : 'pitch_shift',
    rawTableType: 'default',
  };
}
