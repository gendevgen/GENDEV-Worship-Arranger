import {
  AccompStep,
  ArrangerSectionId,
  AudioSettings,
  BassStep,
  DrumStep,
  MelodyVariation,
  SongRecord,
  StyleSectionPattern,
  WorshipStyle,
} from '../types/music';
import { parseSmartLyricsAndChords } from '../engine/songParser';
import { generateMelodyVariation } from '../engine/melodyEngine';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.82,
  drumVolume: 0.72,
  bassVolume: 0.78,
  accompVolume: 0.76,
  melodyVolume: 0.84,
  reverbSend: 0.36,
  chorusSend: 0.22,
  outputDeviceId: '',
  midiInputId: '',
  velocityCurve: 'normal',
  splitPointMidi: 60, // C4
  activeSoundFontId: '',
  autoResumeBars: 4,
};

function emptyPattern(bars = 1): StyleSectionPattern {
  return { bars, drums: [], bass: [], piano: [], guitar: [], pad: [] };
}

function makeBalladSections(stepsPerBar: number, energy: 'soft' | 'grand' | 'acoustic' | 'pop' | 'gospel' | 'waltz68'): Record<ArrangerSectionId, StyleSectionPattern> {
  const is68 = energy === 'waltz68';
  const kickSteps = is68 ? [0, 6] : energy === 'gospel' ? [0, 6, 10] : [0, 8];
  const snareSteps = is68 ? [6] : [4, 12];

  const softDrums: DrumStep[] = [
    ...kickSteps.map((step) => ({ step, inst: 'kick' as const, vel: step === 0 ? 0.85 : 0.65 })),
    { step: is68 ? 6 : 4, inst: 'rim', vel: 0.52 },
    ...(is68 ? [] : [{ step: 12, inst: 'rim' as const, vel: 0.58 }]),
    ...Array.from({ length: is68 ? 6 : 8 }, (_, i) => ({
      step: i * 2,
      inst: 'hat_c' as const,
      vel: i % 2 === 0 ? 0.42 : 0.26,
    })),
  ];

  const mainADrums: DrumStep[] = energy === 'soft' ? [] : softDrums;
  const mainBDrums: DrumStep[] = [
    ...kickSteps.map((step) => ({ step, inst: 'kick' as const, vel: step === 0 ? 0.92 : 0.72 })),
    ...snareSteps.map((step) => ({ step, inst: 'snare' as const, vel: 0.72 })),
    ...Array.from({ length: is68 ? 6 : 8 }, (_, i) => ({
      step: i * 2,
      inst: 'hat_c' as const,
      vel: i % 2 === 0 ? 0.54 : 0.34,
    })),
  ];

  const mainCDrums: DrumStep[] = [
    { step: 0, inst: 'crash', vel: 0.75 },
    ...kickSteps.map((step) => ({ step, inst: 'kick' as const, vel: step === 0 ? 0.96 : 0.82 })),
    ...(is68 ? [] : [{ step: 10, inst: 'kick' as const, vel: 0.64 }]),
    ...snareSteps.map((step) => ({ step, inst: 'snare' as const, vel: 0.86 })),
    ...Array.from({ length: is68 ? 6 : 8 }, (_, i) => ({
      step: i * 2,
      inst: 'ride' as const,
      vel: i % 2 === 0 ? 0.58 : 0.38,
    })),
  ];

  const mainDDrums: DrumStep[] = [
    { step: 0, inst: 'crash', vel: 0.9 },
    ...kickSteps.map((step) => ({ step, inst: 'kick' as const, vel: 1.0 })),
    ...(is68 ? [9] : [6, 10, 14]).map((step) => ({ step, inst: 'kick' as const, vel: 0.7 })),
    ...snareSteps.map((step) => ({ step, inst: 'snare' as const, vel: 0.95 })),
    ...Array.from({ length: stepsPerBar }, (_, i) => ({
      step: i,
      inst: (i % 4 === 2 ? 'hat_o' : 'hat_c') as DrumStep['inst'],
      vel: i % 2 === 0 ? 0.56 : 0.28,
    })),
  ];

  const fillDrums: DrumStep[] = is68
    ? [
        { step: 0, inst: 'kick', vel: 0.88 },
        { step: 2, inst: 'snare', vel: 0.62 },
        { step: 4, inst: 'tom_h', vel: 0.78 },
        { step: 6, inst: 'tom_h', vel: 0.84 },
        { step: 8, inst: 'tom_l', vel: 0.9 },
        { step: 10, inst: 'snare', vel: 0.92 },
      ]
    : [
        { step: 0, inst: 'kick', vel: 0.9 },
        { step: 4, inst: 'snare', vel: 0.75 },
        { step: 8, inst: 'tom_h', vel: 0.8 },
        { step: 10, inst: 'tom_h', vel: 0.84 },
        { step: 12, inst: 'tom_l', vel: 0.9 },
        { step: 14, inst: 'snare', vel: 0.95 },
        { step: 15, inst: 'snare', vel: 0.8 },
      ];

  const breakDrums: DrumStep[] = [
    { step: 0, inst: 'crash', vel: 0.85 },
    { step: 0, inst: 'kick', vel: 0.95 },
  ];

  const bassSoft: BassStep[] = [
    { step: 0, len: is68 ? 10 : 14, degree: 'bass', vel: 0.78 },
  ];

  const bassMain: BassStep[] = is68
    ? [
        { step: 0, len: 5, degree: 'bass', vel: 0.86 },
        { step: 6, len: 3, degree: 'fifth', vel: 0.68 },
        { step: 10, len: 2, degree: 'octave', vel: 0.72 },
      ]
    : [
        { step: 0, len: 6, degree: 'bass', vel: 0.9 },
        { step: 6, len: 2, degree: 'fifth', vel: 0.66 },
        { step: 8, len: 6, degree: 'root', vel: 0.82 },
        { step: 14, len: 2, degree: 'fifth', vel: 0.68 },
      ];

  const bassGospel: BassStep[] = [
    { step: 0, len: 3, degree: 'bass', vel: 0.95 },
    { step: 4, len: 2, degree: 'octave', vel: 0.76 },
    { step: 6, len: 2, degree: 'fifth', vel: 0.8 },
    { step: 8, len: 3, degree: 'root', vel: 0.92 },
    { step: 12, len: 2, degree: 'third', vel: 0.78 },
    { step: 14, len: 2, degree: 'approach', vel: 0.75 },
  ];

  const pianoArp: AccompStep[] = is68
    ? [
        { step: 0, len: 5, pattern: 'block', vel: 0.7 },
        { step: 2, len: 2, pattern: 'arpeggio', vel: 0.56 },
        { step: 4, len: 2, pattern: 'top_pair', vel: 0.52 },
        { step: 6, len: 5, pattern: 'block', vel: 0.66 },
        { step: 8, len: 2, pattern: 'arpeggio', vel: 0.56 },
        { step: 10, len: 2, pattern: 'top_pair', vel: 0.5 },
      ]
    : [
        { step: 0, len: 4, pattern: 'block', vel: 0.74 },
        { step: 4, len: 4, pattern: 'top_pair', vel: 0.62 },
        { step: 8, len: 4, pattern: 'block', vel: 0.7 },
        { step: 12, len: 4, pattern: 'arpeggio', vel: 0.6 },
      ];

  const pianoDriving: AccompStep[] = is68
    ? pianoArp
    : [
        { step: 0, len: 2, pattern: 'block', vel: 0.85 },
        { step: 2, len: 2, pattern: 'pulse', vel: 0.58 },
        { step: 4, len: 2, pattern: 'block', vel: 0.8 },
        { step: 6, len: 2, pattern: 'pulse', vel: 0.6 },
        { step: 8, len: 2, pattern: 'block', vel: 0.84 },
        { step: 10, len: 2, pattern: 'pulse', vel: 0.58 },
        { step: 12, len: 2, pattern: 'block', vel: 0.8 },
        { step: 14, len: 2, pattern: 'top_pair', vel: 0.64 },
      ];

  const guitarStrum: AccompStep[] = is68
    ? [
        { step: 0, len: 4, pattern: 'strum_down', vel: 0.72 },
        { step: 4, len: 2, pattern: 'strum_up', vel: 0.5 },
        { step: 6, len: 4, pattern: 'strum_down', vel: 0.68 },
        { step: 10, len: 2, pattern: 'strum_up', vel: 0.52 },
      ]
    : [
        { step: 0, len: 4, pattern: 'strum_down', vel: 0.78 },
        { step: 6, len: 2, pattern: 'strum_up', vel: 0.52 },
        { step: 8, len: 4, pattern: 'strum_down', vel: 0.72 },
        { step: 12, len: 2, pattern: 'strum_down', vel: 0.65 },
        { step: 14, len: 2, pattern: 'strum_up', vel: 0.58 },
      ];

  const padHold: AccompStep[] = [{ step: 0, len: stepsPerBar, pattern: 'pad', vel: 0.76 }];
  const padBright: AccompStep[] = [{ step: 0, len: stepsPerBar, pattern: 'pad', vel: 0.92 }];

  return {
    intro1: {
      bars: 2,
      drums: [{ step: 0, inst: 'crash', vel: 0.45 }],
      bass: bassSoft,
      piano: pianoArp,
      guitar: [],
      pad: padHold,
    },
    intro2: {
      bars: 4,
      drums: softDrums,
      bass: bassMain,
      piano: pianoArp,
      guitar: energy === 'acoustic' ? guitarStrum : [],
      pad: padHold,
    },
    intro3: {
      bars: 4,
      drums: mainBDrums,
      bass: energy === 'gospel' ? bassGospel : bassMain,
      piano: pianoDriving,
      guitar: guitarStrum,
      pad: padBright,
    },
    mainA: {
      bars: 1,
      drums: mainADrums,
      bass: bassSoft,
      piano: pianoArp,
      guitar: energy === 'acoustic' ? guitarStrum : [],
      pad: padHold,
    },
    mainB: {
      bars: 1,
      drums: mainBDrums,
      bass: energy === 'gospel' ? bassGospel : bassMain,
      piano: pianoArp,
      guitar: guitarStrum,
      pad: padHold,
    },
    mainC: {
      bars: 1,
      drums: mainCDrums,
      bass: energy === 'gospel' ? bassGospel : bassMain,
      piano: pianoDriving,
      guitar: guitarStrum,
      pad: padBright,
    },
    mainD: {
      bars: 1,
      drums: mainDDrums,
      bass: energy === 'gospel' ? bassGospel : bassMain,
      piano: pianoDriving,
      guitar: guitarStrum,
      pad: padBright,
    },
    fill: {
      bars: 1,
      drums: fillDrums,
      bass: bassMain,
      piano: pianoDriving,
      guitar: guitarStrum,
      pad: padBright,
    },
    break: {
      bars: 1,
      drums: breakDrums,
      bass: [{ step: 0, len: 4, degree: 'bass', vel: 0.85 }],
      piano: [{ step: 0, len: 8, pattern: 'block', vel: 0.8 }],
      guitar: [],
      pad: padHold,
    },
    ending1: {
      bars: 1,
      drums: [{ step: 0, inst: 'crash', vel: 0.7 }, { step: 0, inst: 'kick', vel: 0.85 }],
      bass: [{ step: 0, len: stepsPerBar, degree: 'bass', vel: 0.85 }],
      piano: [{ step: 0, len: stepsPerBar, pattern: 'block', vel: 0.82 }],
      guitar: [{ step: 0, len: stepsPerBar, pattern: 'strum_down', vel: 0.7 }],
      pad: padHold,
    },
    ending2: {
      bars: 2,
      drums: softDrums,
      bass: bassSoft,
      piano: pianoArp,
      guitar: [],
      pad: padHold,
    },
    ending3: {
      bars: 2,
      drums: [{ step: 0, inst: 'crash', vel: 0.9 }, { step: 0, inst: 'kick', vel: 0.95 }],
      bass: [{ step: 0, len: stepsPerBar, degree: 'bass', vel: 0.9 }],
      piano: [{ step: 0, len: stepsPerBar, pattern: 'block', vel: 0.9 }],
      guitar: [{ step: 0, len: stepsPerBar, pattern: 'strum_down', vel: 0.82 }],
      pad: padBright,
    },
  };
}

export const BUILTIN_STYLES: WorshipStyle[] = [
  {
    id: 'sty_worship_ballad',
    name: 'Worship Ballad 4/4',
    category: 'Worship Ballad',
    tempo: 68,
    timeSignature: '4/4',
    stepsPerBar: 16,
    source: 'builtin',
    description: 'Warm piano arpeggio with spacious ambient pad, soft rimshot verse, and soaring chorus ride.',
    sections: makeBalladSections(16, 'soft'),
  },
  {
    id: 'sty_grand_worship',
    name: 'Grand Worship Anthem',
    category: 'Grand Worship',
    tempo: 74,
    timeSignature: '4/4',
    stepsPerBar: 16,
    source: 'builtin',
    description: 'Full church band dynamics inspired by PSR-S670 anthemic worship arrangements.',
    sections: makeBalladSections(16, 'grand'),
  },
  {
    id: 'sty_waltz_68',
    name: 'Soaking 6/8 Ballad',
    category: 'Worship Ballad',
    tempo: 56,
    timeSignature: '6/8',
    stepsPerBar: 12,
    source: 'builtin',
    description: 'Flowing 6/8 compound meter ideal for reflective hymns and prayer ministry.',
    sections: makeBalladSections(12, 'waltz68'),
  },
  {
    id: 'sty_acoustic_praise',
    name: 'Acoustic Praise',
    category: 'Acoustic',
    tempo: 112,
    timeSignature: '4/4',
    stepsPerBar: 16,
    source: 'builtin',
    description: 'Bright strummed acoustic guitar groove with tight kick, shaker feel, and supportive piano.',
    sections: makeBalladSections(16, 'acoustic'),
  },
  {
    id: 'sty_contemporary_pop',
    name: 'Contemporary Pop Worship',
    category: 'Contemporary',
    tempo: 122,
    timeSignature: '4/4',
    stepsPerBar: 16,
    source: 'builtin',
    description: 'Driving eighth-note piano chords and punchy bass designed for upbeat praise sets.',
    sections: makeBalladSections(16, 'pop'),
  },
  {
    id: 'sty_gospel_groove',
    name: 'Sunday Gospel Groove',
    category: 'Gospel',
    tempo: 92,
    timeSignature: '4/4',
    stepsPerBar: 16,
    source: 'builtin',
    description: 'Syncopated gospel bass movement with lively snare pocket and full chord hits.',
    sections: makeBalladSections(16, 'gospel'),
  },
];

function buildSong(
  id: string,
  title: string,
  artist: string,
  key: string,
  tempo: number,
  timeSignature: string,
  category: string,
  styleId: string,
  favorite: boolean,
  rawText: string,
  progressionChords: string[]
): SongRecord {
  const parsed = parseSmartLyricsAndChords(rawText);
  return {
    id,
    title,
    artist,
    key,
    tempo,
    timeSignature,
    category,
    favorite,
    styleId,
    introMode: 'original',
    defaultIntroSection: 'intro1',
    sections: parsed.sections,
    progression: progressionChords.map((chord, idx) => ({
      id: `${id}_p_${idx}`,
      bar: idx + 1,
      beat: 1,
      chord,
      durationBeats: timeSignature === '6/8' ? 3 : 4,
    })),
    originalText: rawText,
    updatedAt: new Date().toISOString(),
  };
}

export const INITIAL_SONGS: SongRecord[] = [
  buildSong(
    'song_amazing_grace',
    'Amazing Grace',
    'John Newton (Hymn)',
    'G',
    68,
    '4/4',
    'Hymn',
    'sty_worship_ballad',
    true,
    `[Intro]
[G]   [G/B]   [C]   [D]

[Verse 1]
A[G]mazing grace, how [C]sweet the [G]sound
That [G]saved a wretch like [D]me
I [G]once was lost, but [C]now am [G]found
Was [Em]blind, but [D]now I [G]see

[Verse 2]
'Twas [G]grace that taught my [C]heart to [G]fear
And [G]grace my fears re[D]lieved
How [G]precious did that [C]grace ap[G]pear
The [Em]hour I [D]first be[G]lieved

[Chorus]
My [G]chains are gone, I've [C]been set [G]free
My [G]God, my Savior has [D]ransomed me
And [G]like a flood His [C]mercy [G]reigns
Un[Em]ending [D]love, a[G]mazing grace`,
    ['G', 'C', 'G', 'D', 'Em', 'D', 'G', 'G']
  ),
  buildSong(
    'song_kubawa_hatiku',
    'Kubawa Hatiku',
    'Indonesian Worship',
    'C',
    72,
    '4/4',
    'Slow Worship',
    'sty_grand_worship',
    true,
    `[Intro]
[C]   [G/B]   [Am7]   [Fmaj7]

[Bait 1]
[C]Ku ingin [G/B]menyembah-[Am7]Mu
[F]Dengan segenap [Dm7]jiwa-[G]ku
[C]Kau Allah [G/B]yang se[Am7]tia
[F]Sumber ke[G]kuatan[C]ku

[Reff]
Ku[F]bawa ha[G]tiku di ha[Em]dapan-[Am7]Mu
Me[Dm7]nyerah[G]kan semua [C]hidupku
[F]Hanya Eng[G]kau yang ku[Em]sembah se[Am7]lamanya
[Dm7]Yesus Ra[G]jaku mu[C]lia`,
    ['C', 'G/B', 'Am7', 'Fmaj7', 'Dm7', 'G', 'C', 'C']
  ),
  buildSong(
    'song_holy_spirit_move',
    'Be Thou My Vision',
    'Traditional Irish Hymn',
    'D',
    62,
    '6/8',
    'Soaking',
    'sty_waltz_68',
    false,
    `[Intro]
[D]   [Bm7]   [G]   [Asus4]

[Verse 1]
[D]Be Thou my [Bm7]Vision, O [G]Lord of my [D]heart
[A]Naught be all [Em7]else to me, [G]save that Thou [A]art
[Bm]Thou my best [G]Thought, by [D]day or by [Bm]night
[D]Waking or [G]sleeping, Thy [A]presence my [D]light

[Verse 2]
[D]Be Thou my [Bm7]Wisdom, and [G]Thou my true [D]Word
[A]I ever [Em7]with Thee and [G]Thou with me, [A]Lord
[Bm]Thou my great [G]Father, I [D]Thy true [Bm]son
[D]Thou in me [G]dwelling, and [A]I with Thee [D]one`,
    ['D', 'Bm7', 'G', 'A', 'Bm', 'G', 'A', 'D']
  ),
  buildSong(
    'song_praise_him',
    'Sing Out Your Praise',
    'Congregational Praise',
    'A',
    118,
    '4/4',
    'Upbeat Praise',
    'sty_acoustic_praise',
    false,
    `[Intro]
[A]   [E]   [F#m7]   [D]

[Verse 1]
[A]Morning light breaks through the [E]quiet sky
[F#m7]Every heart lifts up a [D]song on high
[A]Faithful through the seasons, [E]strong and true
[D]All our hope is anchored, [E]Lord, in You

[Chorus]
We [A]sing out Your praise with [E]everything we have
[F#m7]Glory to the King who [D]holds us in His hands
[A]Great is Your mercy, [E]endless is Your grace
[D]Forever we will [E]lift Your [A]name`,
    ['A', 'E', 'F#m7', 'D', 'A', 'E', 'D', 'A']
  ),
];

export function createStarterVariations(): MelodyVariation[] {
  return [
    generateMelodyVariation({
      name: 'Soft Worship Opening (G)',
      key: 'G',
      tempo: 68,
      timeSignature: '4/4',
      bars: 4,
      character: 'Soft Worship',
      instrument: 'Piano',
      purpose: 'Intro',
      progression: ['G', 'D/F#', 'Em7', 'Cmaj7'],
      seed: 101,
    }),
    generateMelodyVariation({
      name: 'Grand Strings Anthem (C)',
      key: 'C',
      tempo: 72,
      timeSignature: '4/4',
      bars: 4,
      character: 'Grand Worship',
      instrument: 'Strings',
      purpose: 'Intro',
      progression: ['C', 'G/B', 'Am7', 'Fmaj7'],
      seed: 202,
    }),
    generateMelodyVariation({
      name: 'Acoustic Prayer Fill (D)',
      key: 'D',
      tempo: 62,
      timeSignature: '6/8',
      bars: 4,
      character: 'Acoustic',
      instrument: 'Acoustic Guitar',
      purpose: 'Interlude',
      progression: ['D', 'Bm7', 'G', 'Asus4'],
      seed: 303,
    }),
  ];
}

export { emptyPattern };
