import {
  MelodyCharacter,
  MelodyInstrument,
  MelodyNoteEvent,
  MelodyPurpose,
  MelodyVariation,
} from '../types/music';
import { chordToMidiNotes, getScalePitchClasses, noteToPitchClass } from './chordEngine';

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export interface GenerateMelodyParams {
  name?: string;
  key: string;
  tempo: number;
  timeSignature: '4/4' | '6/8';
  bars: number;
  character: MelodyCharacter;
  instrument: MelodyInstrument;
  purpose: MelodyPurpose;
  progression: string[];
  seed?: number;
}

/** Deterministic PRNG for reproducible yet musical variations */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CHARACTER_VELOCITY: Record<MelodyCharacter, number> = {
  'Soft Worship': 72,
  'Grand Worship': 102,
  'Pop Ballad': 88,
  'Piano Arpeggio': 82,
  Acoustic: 84,
  Cinematic: 95,
  Christmas: 86,
  Gospel: 104,
};

function snapToScale(midi: number, scalePcs: number[]): number {
  const pc = ((midi % 12) + 12) % 12;
  if (scalePcs.includes(pc)) return midi;
  for (const offset of [1, -1, 2, -2]) {
    const candidate = ((midi + offset) % 12 + 12) % 12;
    if (scalePcs.includes(candidate)) return midi + offset;
  }
  return midi;
}

/**
 * Generates harmonically coherent, playable MIDI note sequences following the key,
 * chord progression, meter, character, and arrangement purpose.
 */
export function generateMelodyVariation(params: GenerateMelodyParams): MelodyVariation {
  const rng = mulberry32(params.seed ?? Date.now());
  const beatsPerBar = params.timeSignature === '6/8' ? 3 : 4;
  const chords = params.progression.length > 0 ? params.progression : [params.key, 'G', 'Am', 'F'];
  const scalePcs = getScalePitchClasses(params.key);
  const rootPc = noteToPitchClass(params.key.replace(/m$/, '')) ?? 0;
  const baseVel = CHARACTER_VELOCITY[params.character];
  const notes: MelodyNoteEvent[] = [];

  for (let bar = 0; bar < params.bars; bar += 1) {
    const barStart = bar * beatsPerBar;
    const chordSym = chords[bar % chords.length];
    const { bassMidi, voicingMidi } = chordToMidiNotes(chordSym, 0, 4);
    const isFinalBar = bar === params.bars - 1;

    // 1. Bass foundation
    notes.push({
      id: makeId('mn'),
      midiNote: bassMidi,
      startBeat: barStart,
      durationBeats: beatsPerBar - 0.15,
      velocity: Math.min(120, Math.round(baseVel * 0.92)),
      track: 'bass',
    });

    // 2. Harmony voicings based on character
    if (params.character === 'Piano Arpeggio' || params.character === 'Soft Worship' || params.character === 'Acoustic') {
      const steps = params.timeSignature === '6/8' ? 6 : 8;
      const stepDur = beatsPerBar / steps;
      const arpOrder = [...voicingMidi, voicingMidi[0] + 12];
      for (let s = 0; s < steps; s += 1) {
        if (isFinalBar && s >= steps - 2) continue;
        const note = arpOrder[s % arpOrder.length];
        notes.push({
          id: makeId('mn'),
          midiNote: note,
          startBeat: barStart + s * stepDur,
          durationBeats: stepDur * 1.4,
          velocity: Math.max(40, Math.round(baseVel * (s % 2 === 0 ? 0.8 : 0.65))),
          track: 'harmony',
        });
      }
    } else if (params.character === 'Gospel') {
      const hits = [0, 1.5, 2.5, 3.25].filter((h) => h < beatsPerBar);
      for (const h of hits) {
        for (const n of voicingMidi) {
          notes.push({
            id: makeId('mn'),
            midiNote: n,
            startBeat: barStart + h,
            durationBeats: 0.45,
            velocity: Math.min(118, Math.round(baseVel * (h === 0 ? 0.95 : 0.78))),
            track: 'harmony',
          });
        }
      }
    } else {
      // Sustained lush chord pad / grand block
      for (const n of voicingMidi) {
        notes.push({
          id: makeId('mn'),
          midiNote: n,
          startBeat: barStart,
          durationBeats: beatsPerBar - 0.1,
          velocity: Math.max(46, Math.round(baseVel * 0.72)),
          track: 'harmony',
        });
      }
    }

    // 3. Lead melody line respecting chord tones & melodic arc
    const chordPcs = voicingMidi.map((n) => ((n % 12) + 12) % 12);
    const registerTop = params.instrument === 'Flute' || params.instrument === 'Bells' ? 76 : 72;

    const toLeadRegister = (pc: number): number => {
      let m = 60 + pc;
      while (m < registerTop - 10) m += 12;
      while (m > registerTop + 5) m -= 12;
      return m;
    };

    if (isFinalBar && params.purpose === 'Ending Melody') {
      // Calm tonic resolution
      notes.push({
        id: makeId('mn'),
        midiNote: toLeadRegister(rootPc),
        startBeat: barStart,
        durationBeats: beatsPerBar,
        velocity: Math.round(baseVel * 0.9),
        track: 'melody',
      });
      continue;
    }

    const rhythmicMotif =
      params.purpose === 'Melody Fill'
        ? [0, 0.5, 1, 1.5, 2, 3].filter((t) => t < beatsPerBar)
        : params.character === 'Cinematic'
        ? [0, 2].filter((t) => t < beatsPerBar)
        : params.timeSignature === '6/8'
        ? [0, 1, 1.5, 2, 2.5]
        : [0, 1, 2, 2.5, 3];

    rhythmicMotif.forEach((beatOffset, idx) => {
      if (isFinalBar && beatOffset >= beatsPerBar - 1) return;
      const isStrong = beatOffset % 1 === 0;
      let midiNote: number;

      if (isStrong || rng() < 0.65) {
        // Chord tone on strong beats
        const pc = chordPcs[(idx + Math.floor(rng() * chordPcs.length)) % chordPcs.length];
        midiNote = toLeadRegister(pc);
      } else {
        // Diatonic passing note
        const step = rng() < 0.5 ? 2 : -2;
        const basePc = chordPcs[0];
        midiNote = snapToScale(toLeadRegister(basePc) + step, scalePcs);
      }

      const nextBeat = idx + 1 < rhythmicMotif.length ? rhythmicMotif[idx + 1] : beatsPerBar;
      const dur = Math.max(0.45, Math.min(2.2, nextBeat - beatOffset - 0.08));

      notes.push({
        id: makeId('mn'),
        midiNote,
        startBeat: barStart + beatOffset,
        durationBeats: dur,
        velocity: Math.min(122, Math.round(baseVel * (isStrong ? 1.0 : 0.82))),
        track: 'melody',
      });
    });
  }

  const now = new Date().toISOString();
  return {
    id: makeId('var'),
    name: params.name?.trim() || `${params.character} ${params.purpose} (${params.key})`,
    purpose: params.purpose,
    character: params.character,
    instrument: params.instrument,
    key: params.key,
    tempo: params.tempo,
    timeSignature: params.timeSignature,
    bars: params.bars,
    progression: chords,
    notes: notes.sort((a, b) => a.startBeat - b.startBeat),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Exports a MelodyVariation as a real binary Standard MIDI File (SMF Format 0) ready to download.
 */
export function exportVariationToMidiBytes(variation: MelodyVariation): Uint8Array {
  const tpq = 480;
  const tempoUs = Math.round(60_000_000 / Math.max(40, variation.tempo));

  const writeVarLen = (val: number): number[] => {
    const out: number[] = [val & 0x7f];
    let v = val >> 7;
    while (v > 0) {
      out.unshift((v & 0x7f) | 0x80);
      v >>= 7;
    }
    return out;
  };

  interface RawEvt { tick: number; bytes: number[]; }
  const events: RawEvt[] = [
    // Set Tempo meta event
    { tick: 0, bytes: [0xff, 0x51, 0x03, (tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff] },
  ];

  // Map instrument to GM program number
  const gmProgramMap: Record<MelodyInstrument, number> = {
    Piano: 0,
    'Electric Piano': 4,
    'Acoustic Guitar': 24,
    Strings: 48,
    Pad: 89,
    Flute: 73,
    Bells: 14,
  };

  events.push({ tick: 0, bytes: [0xc0, gmProgramMap[variation.instrument] ?? 0] });

  for (const n of variation.notes) {
    const startTick = Math.max(0, Math.round(n.startBeat * tpq));
    const endTick = Math.max(startTick + 60, Math.round((n.startBeat + n.durationBeats) * tpq));
    const ch = n.track === 'bass' ? 1 : n.track === 'harmony' ? 2 : 0;
    events.push({ tick: startTick, bytes: [0x90 | ch, n.midiNote & 0x7f, Math.max(1, Math.min(127, n.velocity))] });
    events.push({ tick: endTick, bytes: [0x80 | ch, n.midiNote & 0x7f, 0] });
  }

  events.sort((a, b) => a.tick - b.tick);

  const trackData: number[] = [];
  let lastTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - lastTick);
    lastTick = ev.tick;
    trackData.push(...writeVarLen(delta), ...ev.bytes);
  }
  // End of track
  trackData.push(0x00, 0xff, 0x2f, 0x00);

  const len = trackData.length;
  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    (tpq >> 8) & 0xff, tpq & 0xff,
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff,
  ];

  return new Uint8Array([...header, ...trackData]);
}
