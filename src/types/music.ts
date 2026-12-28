export type NavTab = 'play' | 'songs' | 'styles' | 'melody';
import type { ParsedStyleModel } from '../engine/styleAdapter';

export type ChordRecognitionMode = 'single' | 'fingered' | 'fingered_bass';
export type AcmpMode = 'manual' | 'smart_hold' | 'auto_progression' | 'hybrid';
export type ChordTransitionTiming = 'instant' | 'next_beat' | 'next_bar';
export type IntroMode = 'original' | 'generated' | 'hybrid';

export type ArrangerSectionId =
  | 'intro1'
  | 'intro2'
  | 'intro3'
  | 'mainA'
  | 'mainB'
  | 'mainC'
  | 'mainD'
  | 'fill'
  | 'break'
  | 'ending1'
  | 'ending2'
  | 'ending3';

export interface ChordAnchor {
  id: string;
  /** Character offset into the line text (stable anchor, not whitespace-only) */
  offset: number;
  /** Normalized chord symbol, e.g. "G", "Em7", "C/E", "Dsus4" */
  symbol: string;
  /** Optional musical cue in bars from start of section */
  bar?: number;
  /** Optional beat offset (1-indexed) inside the bar */
  beat?: number;
}

export interface LyricLine {
  id: string;
  text: string;
  chords: ChordAnchor[];
  barStart?: number;
}

export interface SongSection {
  id: string;
  label: string;
  type: 'intro' | 'verse' | 'pre_chorus' | 'chorus' | 'bridge' | 'interlude' | 'tag' | 'ending' | 'other';
  lines: LyricLine[];
  /** Optional chord bar progression for Auto/Hybrid ACMP */
  bars?: ProgressionSlot[];
}

export interface ProgressionSlot {
  id: string;
  bar: number;
  beat: number;
  chord: string;
  durationBeats: number;
}

export interface SongRecord {
  id: string;
  title: string;
  artist?: string;
  key: string;
  tempo: number;
  timeSignature: string; // e.g. "4/4" or "6/8"
  category: string;
  favorite: boolean;
  styleId: string;
  introMode: IntroMode;
  introVariationId?: string;
  defaultIntroSection: 'intro1' | 'intro2' | 'intro3';
  sections: SongSection[];
  progression: ProgressionSlot[];
  originalText: string;
  notes?: string;
  updatedAt: string;
}

export type DrumInstrument = 'kick' | 'snare' | 'rim' | 'hat_c' | 'hat_o' | 'tom_l' | 'tom_h' | 'crash' | 'ride';

export interface DrumStep {
  step: number; // 0..15 in 16th notes (or 0..11 in 6/8)
  inst: DrumInstrument;
  vel: number; // 0..1
}

export interface BassStep {
  step: number;
  len: number; // steps
  degree: 'root' | 'fifth' | 'third' | 'octave' | 'bass' | 'approach';
  octaveOffset?: number;
  vel: number;
}

export interface AccompStep {
  step: number;
  len: number;
  pattern: 'block' | 'arpeggio' | 'pad' | 'strum_down' | 'strum_up' | 'top_pair' | 'pulse';
  vel: number;
  voicingOffset?: number;
}

export interface StyleSectionPattern {
  bars: number;
  drums: DrumStep[];
  bass: BassStep[];
  piano: AccompStep[];
  guitar: AccompStep[];
  pad: AccompStep[];
}

export interface WorshipStyle {
  id: string;
  name: string;
  category: 'Worship Ballad' | 'Grand Worship' | 'Acoustic' | 'Contemporary' | 'Gospel' | 'Imported STY';
  tempo: number;
  timeSignature: '4/4' | '6/8';
  stepsPerBar: number;
  source: 'builtin' | 'yamaha_sty';
  description: string;
  sections: Record<ArrangerSectionId, StyleSectionPattern>;
  /** Present when imported from a real Yamaha .STY file */
  yamahaReport?: YamahaParseReport;
  /** Full extracted MIDI events and decoded CASM rules for live NTR/NTT/RTR playback */
  parsedModel?: ParsedStyleModel;
}

export interface YamahaSectionInfo {
  name: string;
  mappedTo: ArrangerSectionId | 'unknown';
  tick: number;
  barEstimate: number;
}

export interface YamahaParseReport {
  fileName: string;
  fileSizeBytes: number;
  isValidMidiHeader: boolean;
  smfFormat: number;
  trackCount: number;
  ticksPerQuarter: number;
  detectedSffVersion: 'SFF2' | 'SFF1' | 'Unknown';
  hasCasmChunk: boolean;
  casmSizeBytes: number;
  csegCount: number;
  ctabCount: number;
  tempoBpm: number | null;
  timeSignature: string | null;
  sections: YamahaSectionInfo[];
  channelsUsed: number[];
  compatibilityLevel: 'high' | 'partial' | 'unsupported';
  warnings: string[];
  errors: string[];
}

export type MelodyCharacter =
  | 'Soft Worship'
  | 'Grand Worship'
  | 'Pop Ballad'
  | 'Piano Arpeggio'
  | 'Acoustic'
  | 'Cinematic'
  | 'Christmas'
  | 'Gospel';

export type MelodyInstrument =
  | 'Piano'
  | 'Strings'
  | 'Pad'
  | 'Acoustic Guitar'
  | 'Electric Piano'
  | 'Flute'
  | 'Bells';

export type MelodyPurpose =
  | 'Intro'
  | 'Interlude'
  | 'Melody Fill'
  | 'Bridge Transition'
  | 'Ending Melody';

export interface MelodyNoteEvent {
  id: string;
  midiNote: number;
  /** Start time in beats (0-indexed, fractional allowed) */
  startBeat: number;
  /** Duration in beats */
  durationBeats: number;
  /** Velocity 1..127 */
  velocity: number;
  track: 'melody' | 'harmony' | 'bass';
}

export interface MelodyVariation {
  id: string;
  name: string;
  purpose: MelodyPurpose;
  character: MelodyCharacter;
  instrument: MelodyInstrument;
  key: string;
  tempo: number;
  timeSignature: '4/4' | '6/8';
  bars: number;
  progression: string[];
  notes: MelodyNoteEvent[];
  assignedSongId?: string;
  assignedStyleId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SoundFontMeta {
  id: string;
  name: string;
  bankName?: string;
  presetCount?: number;
  sizeBytes: number;
  presetSummary: string;
  loadedAt: string;
  status: 'loaded_pcm' | 'metadata_only';
}

export interface AudioSettings {
  masterVolume: number; // 0..1
  drumVolume: number;
  bassVolume: number;
  accompVolume: number;
  melodyVolume: number;
  reverbSend: number; // 0..1
  chorusSend: number; // 0..1
  outputDeviceId: string;
  midiInputId: string;
  velocityCurve: 'soft' | 'normal' | 'hard';
  splitPointMidi: number; // default 60 (C4)
  activeSoundFontId: string;
  autoResumeBars: number;
}

export interface ParsedChord {
  symbol: string;
  root: string;
  rootPc: number; // 0..11
  quality: string;
  intervals: number[];
  bass?: string;
  bassPc: number;
}

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface ArrangerRuntimeState {
  isPlaying: boolean;
  syncStartArmed: boolean;
  syncStopArmed: boolean;
  acmpOn: boolean;
  autoFill: boolean;
  acmpMode: AcmpMode;
  transitionTiming: ChordTransitionTiming;
  chordMode: ChordRecognitionMode;
  chordHold: boolean;
  emergencyHold: boolean;
  transpose: number; // -12..+12
  tempo: number;
  activeSection: ArrangerSectionId;
  queuedSection: ArrangerSectionId | null;
  currentChord: string;
  queuedChord: string | null;
  bassOverride: boolean;
  manualOverrideActive: boolean;
  currentBar: number;
  currentBeat: number;
  beatsPerBar: number;
  introMode: IntroMode;
  isHybridIntroActive: boolean;
}
