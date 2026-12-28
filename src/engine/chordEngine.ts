import { ChordRecognitionMode, ParsedChord } from '../types/music';

export const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

const NOTE_TO_PC: Record<string, number> = {
  C: 0, 'B#': 0,
  'C#': 1, Db: 1,
  D: 2,
  'D#': 3, Eb: 3,
  E: 4, Fb: 4,
  F: 5, 'E#': 5,
  'F#': 6, Gb: 6,
  G: 7,
  'G#': 8, Ab: 8,
  A: 9,
  'A#': 10, Bb: 10,
  B: 11, Cb: 11,
};

/** Ordered most-specific first for accurate regex/symbol matching and MIDI recognition */
export const CHORD_QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  maj13: [0, 4, 7, 11, 14, 21],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  m11: [0, 3, 7, 10, 14, 17],
  m13: [0, 3, 7, 10, 14, 17, 21],
  m6: [0, 3, 7, 9],
  mMaj7: [0, 3, 7, 11],
  'm7b5': [0, 3, 6, 10],
  '7': [0, 4, 7, 10],
  '9': [0, 4, 7, 10, 14],
  '11': [0, 4, 7, 10, 14, 17],
  '13': [0, 4, 7, 10, 14, 17, 21],
  '7sus4': [0, 5, 7, 10],
  '7b5': [0, 4, 6, 10],
  '7#5': [0, 4, 8, 10],
  '7b9': [0, 4, 7, 10, 13],
  '7#9': [0, 4, 7, 10, 15],
  '7b13': [0, 4, 7, 10, 20],
  '6': [0, 4, 7, 9],
  '6/9': [0, 4, 7, 9, 14],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  aug: [0, 4, 8],
  'aug7': [0, 4, 8, 10],
  '5': [0, 7],
};

const QUALITY_ALIASES: Record<string, string> = {
  M: '',
  maj: '',
  min: 'm',
  '-': 'm',
  '-7': 'm7',
  '-9': 'm9',
  'M7': 'maj7',
  'Δ': 'maj7',
  'Δ7': 'maj7',
  '°': 'dim',
  '°7': 'dim7',
  'ø': 'm7b5',
  'ø7': 'm7b5',
  '+': 'aug',
  sus: 'sus4',
  '2': 'sus2',
  '4': 'sus4',
  'add2': 'add9',
};

/** Recognition templates sorted for best musical match */
const RECOGNITION_TEMPLATES: Array<{ quality: string; pcs: number[]; priority: number }> = [
  { quality: '', pcs: [0, 4, 7], priority: 100 },
  { quality: 'm', pcs: [0, 3, 7], priority: 99 },
  { quality: 'sus4', pcs: [0, 5, 7], priority: 92 },
  { quality: 'sus2', pcs: [0, 2, 7], priority: 91 },
  { quality: 'dim', pcs: [0, 3, 6], priority: 90 },
  { quality: 'aug', pcs: [0, 4, 8], priority: 89 },
  { quality: '7', pcs: [0, 4, 7, 10], priority: 96 },
  { quality: 'maj7', pcs: [0, 4, 7, 11], priority: 95 },
  { quality: 'm7', pcs: [0, 3, 7, 10], priority: 95 },
  { quality: '6', pcs: [0, 4, 7, 9], priority: 86 },
  { quality: 'm6', pcs: [0, 3, 7, 9], priority: 86 },
  { quality: 'dim7', pcs: [0, 3, 6, 9], priority: 88 },
  { quality: 'm7b5', pcs: [0, 3, 6, 10], priority: 88 },
  { quality: 'mMaj7', pcs: [0, 3, 7, 11], priority: 82 },
  { quality: '7sus4', pcs: [0, 5, 7, 10], priority: 87 },
  { quality: '7b5', pcs: [0, 4, 6, 10], priority: 78 },
  { quality: '7#5', pcs: [0, 4, 8, 10], priority: 78 },
  { quality: 'add9', pcs: [0, 2, 4, 7], priority: 93 },
  { quality: 'madd9', pcs: [0, 2, 3, 7], priority: 92 },
  { quality: '9', pcs: [0, 2, 4, 7, 10], priority: 89 },
  { quality: 'maj9', pcs: [0, 2, 4, 7, 11], priority: 89 },
  { quality: 'm9', pcs: [0, 2, 3, 7, 10], priority: 89 },
  { quality: '7b9', pcs: [0, 1, 4, 7, 10], priority: 80 },
  { quality: '7#9', pcs: [0, 3, 4, 7, 10], priority: 80 },
  { quality: '7b13', pcs: [0, 4, 7, 8, 10], priority: 77 },
  { quality: '11', pcs: [0, 2, 4, 5, 7, 10], priority: 76 },
  { quality: 'm11', pcs: [0, 2, 3, 5, 7, 10], priority: 76 },
  { quality: '13', pcs: [0, 2, 4, 7, 9, 10], priority: 75 },
  { quality: 'm13', pcs: [0, 2, 3, 7, 9, 10], priority: 75 },
  { quality: '5', pcs: [0, 7], priority: 60 },
];

export function noteToPitchClass(note: string): number | null {
  const cleaned = note.trim();
  if (cleaned in NOTE_TO_PC) return NOTE_TO_PC[cleaned];
  const normalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return normalized in NOTE_TO_PC ? NOTE_TO_PC[normalized] : null;
}

export function pitchClassToName(pc: number, preferFlats = false): string {
  const norm = ((pc % 12) + 12) % 12;
  return preferFlats ? NOTE_NAMES_FLAT[norm] : NOTE_NAMES_SHARP[norm];
}

export function midiToNoteName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES_SHARP[pc]}${octave}`;
}

export function shouldUseFlats(key: string): boolean {
  const k = key.trim();
  return FLAT_KEYS.has(k) || k.includes('b');
}

export function parseChordSymbol(raw: string): ParsedChord | null {
  const s = raw.trim().replace(/[\[\]()]/g, '');
  if (!s) return null;

  const match = s.match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!match) return null;

  const [, rootStr, rawQual, bassStr] = match;
  const rootPc = noteToPitchClass(rootStr);
  if (rootPc === null) return null;

  let quality = rawQual;
  if (quality in QUALITY_ALIASES) {
    quality = QUALITY_ALIASES[quality];
  } else if (quality.startsWith('min')) {
    quality = 'm' + quality.slice(3);
  } else if (quality.startsWith('maj') && !CHORD_QUALITIES[quality]) {
    quality = quality === 'maj' ? '' : quality;
  }

  const intervals = CHORD_QUALITIES[quality] ?? (quality === '' ? [0, 4, 7] : null);
  if (!intervals) return null;

  let bassPc = rootPc;
  let bass: string | undefined;
  if (bassStr) {
    const parsedBass = noteToPitchClass(bassStr);
    if (parsedBass === null) return null;
    bassPc = parsedBass;
    bass = bassStr;
  }

  return {
    symbol: `${rootStr}${quality}${bass ? `/${bass}` : ''}`,
    root: rootStr,
    rootPc,
    quality,
    intervals,
    bass,
    bassPc,
  };
}

export function isLikelyChordToken(token: string): boolean {
  const clean = token.trim().replace(/^[\[(]+|[\]).,;:!]+$/g, '');
  if (!clean || clean.length > 14) return false;
  if (!/^[A-G][#b]?/.test(clean)) return false;
  return parseChordSymbol(clean) !== null;
}

export function transposeNoteName(note: string, semitones: number, preferFlats = false): string {
  const pc = noteToPitchClass(note);
  if (pc === null) return note;
  return pitchClassToName(pc + semitones, preferFlats);
}

export function transposeChordSymbol(symbol: string, semitones: number, targetKey?: string): string {
  if (semitones === 0) return symbol;
  const parsed = parseChordSymbol(symbol);
  if (!parsed) return symbol;
  const preferFlats = targetKey ? shouldUseFlats(targetKey) : symbol.includes('b');
  const nextRoot = pitchClassToName(parsed.rootPc + semitones, preferFlats);
  const nextBass = parsed.bass ? pitchClassToName(parsed.bassPc + semitones, preferFlats) : undefined;
  return `${nextRoot}${parsed.quality}${nextBass ? `/${nextBass}` : ''}`;
}

export function getScalePitchClasses(key: string): number[] {
  const isMinor = key.endsWith('m') && !key.endsWith('dim');
  const rootName = isMinor ? key.slice(0, -1) : key;
  const rootPc = noteToPitchClass(rootName) ?? 0;
  const pattern = isMinor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  return pattern.map((i) => (rootPc + i) % 12);
}

export function getDiatonicChordsForKey(key: string): string[] {
  const isMinor = key.endsWith('m') && !key.endsWith('dim');
  const rootName = isMinor ? key.slice(0, -1) : key;
  const rootPc = noteToPitchClass(rootName) ?? 0;
  const flats = shouldUseFlats(key);
  if (isMinor) {
    const degs = [
      [0, 'm'], [2, 'dim'], [3, ''], [5, 'm'], [7, 'm'], [8, ''], [10, ''],
    ] as const;
    return degs.map(([st, q]) => `${pitchClassToName(rootPc + st, flats)}${q}`);
  }
  const degs = [
    [0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'dim'],
  ] as const;
  return degs.map(([st, q]) => `${pitchClassToName(rootPc + st, flats)}${q}`);
}

/**
 * Generates smooth MIDI voicing for accompaniment playback around target octave.
 */
export function chordToMidiNotes(
  symbol: string,
  transposeSemitones = 0,
  baseOctave = 4
): { bassMidi: number; voicingMidi: number[]; rootPc: number; bassPc: number } {
  const parsed = parseChordSymbol(symbol) ?? parseChordSymbol('C')!;
  const rootPc = ((parsed.rootPc + transposeSemitones) % 12 + 12) % 12;
  const bassPc = ((parsed.bassPc + transposeSemitones) % 12 + 12) % 12;

  // Keep bass comfortably between E2 (40) and Eb3 (51)
  let bassMidi = 36 + bassPc;
  if (bassMidi < 40) bassMidi += 12;

  // Place voicing in worship mid-register (C4–G5)
  const anchor = baseOctave * 12;
  const rawNotes = parsed.intervals.map((iv) => anchor + rootPc + iv);
  const voicingMidi = rawNotes.map((n) => {
    let v = n;
    while (v > 76) v -= 12;
    while (v < 55) v += 12;
    return v;
  });

  // Sort unique pitches for clean sound
  const uniqueSorted = Array.from(new Set(voicingMidi)).sort((a, b) => a - b);
  return { bassMidi, voicingMidi: uniqueSorted, rootPc, bassPc };
}

/**
 * Recognizes chord symbols from currently held MIDI notes using Yamaha arranger modes:
 * - Single Finger: 1 note = major, +nearest black left = minor, +white left = 7th, both = m7
 * - Fingered: root-smart chord match
 * - Fingered On Bass: strictly uses lowest played note for slash inversion
 */
export function recognizeChordFromMidi(
  midiNotes: number[],
  mode: ChordRecognitionMode,
  preferFlats = false
): string | null {
  if (midiNotes.length === 0) return null;
  const sorted = Array.from(new Set(midiNotes)).sort((a, b) => a - b);
  const lowestNote = sorted[0];
  const lowestPc = ((lowestNote % 12) + 12) % 12;

  if (mode === 'single') {
    if (sorted.length === 1) {
      return pitchClassToName(lowestPc, preferFlats);
    }
    const highestNote = sorted[sorted.length - 1];
    const highestPc = ((highestNote % 12) + 12) % 12;
    const intervals = sorted.slice(0, -1).map((n) => ((highestNote - n) % 12 + 12) % 12);
    const hasWhite7 = intervals.includes(2);
    const hasMinorKey = intervals.includes(1);
    const rootName = pitchClassToName(highestPc, preferFlats);
    if (hasMinorKey && hasWhite7) return `${rootName}m7`;
    if (hasMinorKey) return `${rootName}m`;
    if (hasWhite7) return `${rootName}7`;
    // If 3+ notes pressed, fall through to full fingered recognition
    if (sorted.length < 3) return pitchClassToName(lowestPc, preferFlats);
  }

  const uniquePcs = Array.from(new Set(sorted.map((n) => ((n % 12) + 12) % 12)));
  if (uniquePcs.length === 1) {
    return pitchClassToName(uniquePcs[0], preferFlats);
  }

  let best: { rootPc: number; quality: string; score: number } | null = null;

  for (const candidateRoot of uniquePcs) {
    const normalized = uniquePcs.map((pc) => (pc - candidateRoot + 12) % 12);
    const normSet = new Set(normalized);

    for (const tpl of RECOGNITION_TEMPLATES) {
      const tplSet = new Set(tpl.pcs);
      let matches = 0;
      for (const iv of tpl.pcs) {
        if (normSet.has(iv)) matches += 1;
      }
      const missing = tpl.pcs.length - matches;
      const extra = normalized.filter((iv) => !tplSet.has(iv)).length;

      // Require at least 2 matching tones, penalize missing essential tones heavily
      if (matches < 2) continue;
      if (uniquePcs.length === 2 && tpl.pcs.length > 2 && extra > 0) continue;

      let score = tpl.priority + matches * 18 - missing * 28 - extra * 14;
      // Favor root position slightly when ambiguous
      if (candidateRoot === lowestPc) score += 16;

      if (!best || score > best.score) {
        best = { rootPc: candidateRoot, quality: tpl.quality, score };
      }
    }
  }

  if (!best) return null;
  const rootName = pitchClassToName(best.rootPc, preferFlats);
  const baseSymbol = `${rootName}${best.quality}`;

  if (mode === 'fingered_bass' && lowestPc !== best.rootPc) {
    return `${baseSymbol}/${pitchClassToName(lowestPc, preferFlats)}`;
  }
  if (mode === 'fingered' && lowestPc !== best.rootPc && uniquePcs.length >= 3) {
    // Include slash bass when it's clearly a distinct inversion of a triad/7th
    return `${baseSymbol}/${pitchClassToName(lowestPc, preferFlats)}`;
  }

  return baseSymbol;
}

export const ALL_KEYS = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
  'Am', 'Bm', 'Cm', 'Dm', 'Em', 'Fm', 'Gm',
];
