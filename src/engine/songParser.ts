import { ChordAnchor, LyricLine, ProgressionSlot, SongSection } from '../types/music';
import { isLikelyChordToken, parseChordSymbol, transposeChordSymbol } from './chordEngine';

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const SECTION_REGEX = /^[\[{]?\s*(intro|verse|bait|pre[- ]?chorus|chorus|reff|refrain|bridge|jembatan|interlude|instrumental|tag|coda|outro|ending|penutup)(\s*\d*|[a-zA-Z0-9\s-]{0,10})?[\]}:]?\s*$/i;

function classifySection(label: string): SongSection['type'] {
  const lower = label.toLowerCase();
  if (lower.includes('intro')) return 'intro';
  if (lower.includes('pre')) return 'pre_chorus';
  if (lower.includes('chorus') || lower.includes('reff') || lower.includes('refrain')) return 'chorus';
  if (lower.includes('bridge') || lower.includes('jembatan')) return 'bridge';
  if (lower.includes('interlude') || lower.includes('instrumental')) return 'interlude';
  if (lower.includes('ending') || lower.includes('outro') || lower.includes('penutup') || lower.includes('coda')) return 'ending';
  if (lower.includes('tag')) return 'tag';
  return 'verse';
}

function isSectionHeaderLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // ChordPro directives {soc} / {start_of_chorus: Chorus}
  const cp = trimmed.match(/^\{(start_of_(\w+)|so[cvb])(?:\s*:\s*([^}]+))?\}$/i);
  if (cp) {
    if (cp[3]) return cp[3].trim();
    const map: Record<string, string> = {
      soc: 'Chorus',
      sov: 'Verse',
      sob: 'Bridge',
    };
    return map[cp[1].toLowerCase()] ?? cp[2] ?? 'Section';
  }
  if (/^\{(end_of_\w+|eo[cvb])\}$/i.test(trimmed)) return '__END__';

  // Bracketed [Verse 1] / Chorus:
  if (trimmed.length <= 28) {
    const clean = trimmed.replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
    if (SECTION_REGEX.test(clean)) {
      return clean.charAt(0).toUpperCase() + clean.slice(1);
    }
  }
  return null;
}

function isChordOnlyLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let chordHits = 0;
  for (const tok of tokens) {
    const stripped = tok.replace(/[|\-\/().,]/g, '');
    if (!stripped) continue;
    if (isLikelyChordToken(tok)) {
      chordHits += 1;
    } else if (/^x\d+$/i.test(tok)) {
      // repeat marker like x2
      continue;
    } else {
      return false;
    }
  }
  return chordHits > 0;
}

function parseInlineChordLine(rawLine: string): LyricLine {
  const chords: ChordAnchor[] = [];
  let text = '';
  const regex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(rawLine)) !== null) {
    text += rawLine.slice(lastIndex, match.index);
    const token = match[1].trim();
    const parsed = parseChordSymbol(token);
    if (parsed) {
      chords.push({
        id: makeId('ch'),
        offset: text.length,
        symbol: parsed.symbol,
      });
    } else {
      // Keep non-chord brackets as literal text
      text += match[0];
    }
    lastIndex = match.index + match[0].length;
  }
  text += rawLine.slice(lastIndex);

  return { id: makeId('ln'), text, chords };
}

function parseChordAboveLyricPair(chordLine: string, lyricLine: string): LyricLine {
  const chords: ChordAnchor[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(chordLine)) !== null) {
    const tok = match[0].trim();
    const parsed = parseChordSymbol(tok);
    if (parsed) {
      // Anchor to character column index within lyric line (stable offset)
      const offset = Math.min(match.index, Math.max(lyricLine.length, match.index));
      chords.push({
        id: makeId('ch'),
        offset,
        symbol: parsed.symbol,
      });
    }
  }
  return {
    id: makeId('ln'),
    text: lyricLine,
    chords,
  };
}

export interface SmartParseResult {
  title?: string;
  key?: string;
  tempo?: number;
  sections: SongSection[];
  detectedFormat: 'inline' | 'chords_above' | 'chordpro' | 'plain';
  chordCount: number;
  progression: ProgressionSlot[];
}

const CHORD_TOKEN_SRC = '[A-G][#b]?(?:maj7|maj9|maj|min7|min|m7|m9|m6|m11|m|dim7|dim|aug|sus4|sus2|sus|add9|add2|6|7|9|11|13)?(?:/[A-G][#b]?)?';

/**
 * Reconstructs line breaks when chords-above-lyrics text was collapsed onto a single line
 * (e.g. copied from WhatsApp / web pages where `<br>` was stripped):
 *   "C            CMalam kudus, sunyi senyapG     CDunia terlelap"
 * becomes alternating chord and lyric lines with exact original column spacing preserved.
 */
function normalizeCollapsedChordText(rawInput: string): string {
  const normalized = rawInput.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const out: string[] = [];

  for (const line of lines) {
    // Skip bracketed inline/ChordPro lines or short normal lines
    if (line.includes('[') || line.includes('{') || line.length < 30 || !/\s{2,}/.test(line)) {
      out.push(line);
      continue;
    }

    // Check if the line really has glued chord->Lyric transitions (e.g. "CMalam", "D7Anak")
    // AND lowercase->Chord transitions (e.g. "senyapG     CDunia").
    const gluedStartRe = new RegExp(`(^|\\s{2,})(${CHORD_TOKEN_SRC})([A-Z][a-z])`, 'g');
    const gluedEndRe = new RegExp(`([a-z'’.,!?])(${CHORD_TOKEN_SRC})(\\s{2,}|$)`, 'g');
    const startHits = line.match(gluedStartRe)?.length ?? 0;
    const endHits = line.match(gluedEndRe)?.length ?? 0;

    if (startHits >= 1 && (endHits >= 1 || startHits >= 2)) {
      let split = line;
      // 1. Break BEFORE a chord glued to the end of a lyric word (e.g. "senyapG     C" -> "senyap\nG     C")
      split = split.replace(
        new RegExp(`([a-z'’.,!?])(${CHORD_TOKEN_SRC})(?=\\s{2,}|$)`, 'g'),
        (full, prevChar: string, chordCand: string) => {
          return parseChordSymbol(chordCand) ? `${prevChar}\n${chordCand}` : full;
        }
      );
      // 2. Break BETWEEN a chord at the end of a chord run and a capitalized lyric word (e.g. "CMalam" -> "C\nMalam", "D7Anak" -> "D7\nAnak")
      split = split.replace(
        new RegExp(`(${CHORD_TOKEN_SRC})([A-Z][a-z])`, 'g'),
        (full, chordCand: string, lyricStart: string, offset: number, src: string) => {
          // Only split when preceded by start-of-line, newline, or whitespace (so normal words like "Ambil" stay intact)
          const before = offset === 0 ? '' : src[offset - 1];
          const okBefore = offset === 0 || before === '\n' || before === ' ' || before === '\t';
          return okBefore && parseChordSymbol(chordCand) ? `${chordCand}\n${lyricStart}` : full;
        }
      );
      out.push(...split.split('\n'));
    } else {
      out.push(line);
    }
  }

  return out.join('\n');
}

export function parseSmartLyricsAndChords(rawInput: string): SmartParseResult {
  const rawLines = normalizeCollapsedChordText(rawInput).split('\n');
  let title: string | undefined;
  let key: string | undefined;
  let tempo: number | undefined;
  let hasChordPro = false;
  let hasInline = false;
  let hasAbove = false;

  const sections: SongSection[] = [];
  let current: SongSection = {
    id: makeId('sec'),
    label: 'Verse 1',
    type: 'verse',
    lines: [],
  };

  const commitCurrent = () => {
    if (current.lines.length > 0) {
      sections.push(current);
    }
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) continue;

    // ChordPro metadata directives
    const meta = trimmed.match(/^\{(title|t|key|tempo|bpm|artist|subtitle|st)\s*:\s*([^}]+)\}$/i);
    if (meta) {
      hasChordPro = true;
      const k = meta[1].toLowerCase();
      const v = meta[2].trim();
      if (k === 'title' || k === 't') title = v;
      if (k === 'key') key = v;
      if (k === 'tempo' || k === 'bpm') {
        const n = parseInt(v, 10);
        if (!Number.isNaN(n) && n >= 30 && n <= 240) tempo = n;
      }
      continue;
    }

    const header = isSectionHeaderLine(trimmed);
    if (header) {
      if (header === '__END__') {
        hasChordPro = true;
        continue;
      }
      commitCurrent();
      current = {
        id: makeId('sec'),
        label: header,
        type: classifySection(header),
        lines: [],
      };
      continue;
    }

    // Inline bracketed chords: [C]Ku ingin [G]menyembah-Mu
    if (/\[[A-G][#b]?[^\]]*\]/.test(line)) {
      hasInline = true;
      current.lines.push(parseInlineChordLine(line));
      continue;
    }

    // Chords-above-lyrics
    if (isChordOnlyLine(line)) {
      const nextLine = i + 1 < rawLines.length ? rawLines[i + 1] : '';
      if (nextLine && nextLine.trim() && !isChordOnlyLine(nextLine) && !isSectionHeaderLine(nextLine)) {
        hasAbove = true;
        current.lines.push(parseChordAboveLyricPair(line, nextLine));
        i += 1;
      } else {
        // Standalone chord line (e.g. Intro: | C | G | Am | F |)
        hasAbove = true;
        current.lines.push(parseChordAboveLyricPair(line, ''));
      }
      continue;
    }

    // Plain lyric line
    current.lines.push({
      id: makeId('ln'),
      text: line,
      chords: [],
    });
  }

  commitCurrent();

  // Flatten chord progression for Auto / Hybrid ACMP
  const progression: ProgressionSlot[] = [];
  let barCursor = 1;
  let chordCount = 0;

  for (const sec of sections) {
    for (const ln of sec.lines) {
      for (const ch of ln.chords) {
        chordCount += 1;
        progression.push({
          id: makeId('prg'),
          bar: barCursor,
          beat: 1,
          chord: ch.symbol,
          durationBeats: 4,
        });
        barCursor += 1;
      }
    }
  }

  const detectedFormat: SmartParseResult['detectedFormat'] = hasChordPro
    ? 'chordpro'
    : hasInline
    ? 'inline'
    : hasAbove
    ? 'chords_above'
    : 'plain';

  return {
    title,
    key,
    tempo,
    sections,
    detectedFormat,
    chordCount,
    progression: progression.slice(0, 64),
  };
}

export function transposeSections(sections: SongSection[], semitones: number, targetKey?: string): SongSection[] {
  if (semitones === 0) return sections;
  return sections.map((sec) => ({
    ...sec,
    lines: sec.lines.map((ln) => ({
      ...ln,
      chords: ln.chords.map((c) => ({
        ...c,
        symbol: transposeChordSymbol(c.symbol, semitones, targetKey),
      })),
    })),
  }));
}

export function exportSectionsToChordPro(title: string, key: string, tempo: number, sections: SongSection[]): string {
  const out: string[] = [`{title: ${title}}`, `{key: ${key}}`, `{tempo: ${tempo}}`, ''];
  for (const sec of sections) {
    out.push(`[${sec.label}]`);
    for (const ln of sec.lines) {
      const sorted = [...ln.chords].sort((a, b) => b.offset - a.offset);
      let built = ln.text;
      for (const ch of sorted) {
        const pos = Math.min(Math.max(0, ch.offset), built.length);
        if (pos === built.length && ch.offset > built.length) {
          built += ' '.repeat(ch.offset - built.length);
        }
        built = built.slice(0, pos) + `[${ch.symbol}]` + built.slice(pos);
      }
      out.push(built);
    }
    out.push('');
  }
  return out.join('\n').trim();
}
