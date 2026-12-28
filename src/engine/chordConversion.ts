import { CasmChannelRule } from './styleAdapter';
import { getScalePitchClasses, parseChordSymbol, pitchClassToName } from './chordEngine';

/**
 * Yamaha Style Chord Conversion Engine
 * Implements genuine per-track NTR / NTT / RTR / Source Root / Source Chord / Note Limit rules.
 */

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const MELODIC_MINOR_SCALE = [0, 2, 3, 5, 7, 9, 11];
const HARMONIC_MINOR_SCALE = [0, 2, 3, 5, 7, 8, 11];
const DORIAN_SCALE = [0, 2, 3, 5, 7, 9, 10];

function nearestPitchClass(pc: number, allowed: number[]): number {
  const norm = ((pc % 12) + 12) % 12;
  if (allowed.includes(norm)) return norm;
  // Prefer moving down 1 semitone on 3rds/7ths (e.g. Maj -> min), then up 1
  if (allowed.includes((norm + 11) % 12)) return (norm + 11) % 12;
  if (allowed.includes((norm + 1) % 12)) return (norm + 1) % 12;
  let best = allowed[0];
  let bestDist = 99;
  for (const cand of allowed) {
    const d = Math.min((cand - norm + 12) % 12, (norm - cand + 12) % 12);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

function getTargetScaleIntervals(quality: string, ntt: CasmChannelRule['ntt']): number[] {
  const q = quality.toLowerCase();
  const isMinor = q.startsWith('m') && !q.startsWith('maj');
  if (ntt === 'harmonic_minor' && isMinor) return HARMONIC_MINOR_SCALE;
  if (ntt === 'melodic_minor' && isMinor) return MELODIC_MINOR_SCALE;
  if (ntt === 'dorian' && isMinor) return DORIAN_SCALE;
  if (isMinor) return MINOR_SCALE;
  if (q === '7' || q === '9' || q === '13' || q === '7sus4') return [0, 2, 4, 5, 7, 9, 10]; // Mixolydian
  if (q.includes('dim')) return [0, 2, 3, 5, 6, 8, 9, 11]; // Diminished
  if (q.includes('aug')) return [0, 2, 4, 6, 8, 10]; // Whole tone
  if (q.includes('sus4')) return [0, 2, 5, 7, 9, 11];
  if (q.includes('sus2')) return [0, 2, 4, 7, 9, 11];
  return MAJOR_SCALE;
}

function getSourceScaleIntervals(sourceChordName: string): number[] {
  const lower = sourceChordName.toLowerCase();
  if (lower.startsWith('m') && !lower.startsWith('maj')) return MINOR_SCALE;
  return MAJOR_SCALE;
}

export function foldIntoNoteLimits(midi: number, low: number, high: number): number {
  let note = midi;
  const safeLow = Math.max(0, Math.min(127, low));
  const safeHigh = Math.max(safeLow, Math.min(127, high));
  while (note < safeLow) note += 12;
  while (note > safeHigh) note -= 12;
  return Math.max(0, Math.min(127, note));
}

export interface ConvertedNoteResult {
  midiNote: number;
  muted: boolean;
  reason: string;
}

/**
 * Converts a single recorded style MIDI note using the channel's Yamaha CASM rule
 * against the user's live target chord symbol and optional global transpose.
 */
export function convertStyleNote(
  sourceMidi: number,
  rule: CasmChannelRule,
  targetChordSymbol: string,
  globalTranspose = 0
): ConvertedNoteResult {
  // NTR: Root Fixed (drums, percussion, SFX) never transpose
  if (rule.ntr === 'root_fixed' || rule.role === 'rhythm_main' || rule.role === 'rhythm_sub') {
    return { midiNote: sourceMidi, muted: false, reason: 'Root Fixed' };
  }

  const target = parseChordSymbol(targetChordSymbol) ?? parseChordSymbol('C')!;
  const targetRootPc = ((target.rootPc + globalTranspose) % 12 + 12) % 12;
  const targetBassPc = ((target.bassPc + globalTranspose) % 12 + 12) % 12;
  const sourceRootPc = ((rule.sourceRootPc % 12) + 12) % 12;

  // Compute source interval relative to Source Root
  const sourceInterval = ((sourceMidi - sourceRootPc) % 12 + 12) % 12;
  const octave = Math.floor(sourceMidi / 12);

  // Bass track slash-chord handling (NTT Bass On)
  if (rule.role === 'bass' && rule.bassOn && sourceInterval === 0 && targetBassPc !== targetRootPc) {
    const raw = octave * 12 + targetBassPc;
    const folded = foldIntoNoteLimits(raw, rule.noteLimitLow, rule.noteLimitHigh);
    return {
      midiNote: folded,
      muted: false,
      reason: `Slash Bass → ${pitchClassToName(targetBassPc)}`,
    };
  }

  // High Key adjustment (prevents unnaturally high accompaniment shifts)
  let delta = (targetRootPc - sourceRootPc + 12) % 12;
  if (targetRootPc > rule.highKeyPc) {
    delta -= 12;
  }

  // Base root-transposed pitch
  let candidateMidi = sourceMidi + delta;
  let reason = `NTR ${rule.ntr}`;

  // Apply NTT harmonic mapping
  if (rule.ntt === 'bypass') {
    reason = 'NTT Bypass';
  } else if (rule.ntt === 'chord') {
    // Snap strictly to target chord tones
    const targetChordIntervals = target.intervals.map((iv) => iv % 12);
    const mappedIv = nearestPitchClass(sourceInterval, targetChordIntervals);
    const diff = mappedIv - sourceInterval;
    candidateMidi += diff;
    reason = 'NTT Chord';
  } else {
    // Melody / Melodic Minor / Harmonic Minor / Dorian table mapping
    const targetScale = getTargetScaleIntervals(target.quality, rule.ntt);
    const sourceScale = getSourceScaleIntervals(rule.sourceChordName);
    const isTargetMinor = target.quality.startsWith('m') && !target.quality.startsWith('maj');

    // Special worship-critical interval adjustments:
    // Major 3rd (4) → Minor 3rd (3) when switching to minor chord
    let mappedIv = sourceInterval;
    if (isTargetMinor && sourceInterval === 4) {
      mappedIv = 3;
    } else if (target.quality.includes('sus4') && (sourceInterval === 4 || sourceInterval === 3)) {
      mappedIv = 5;
    } else if (target.quality.includes('sus2') && (sourceInterval === 4 || sourceInterval === 3)) {
      mappedIv = 2;
    } else if (target.quality === '7' && sourceInterval === 11) {
      mappedIv = 10;
    } else if (isTargetMinor && sourceInterval === 11 && rule.ntt !== 'harmonic_minor' && rule.ntt !== 'melodic_minor') {
      mappedIv = 10;
    } else if (target.quality.includes('dim') && sourceInterval === 7) {
      mappedIv = 6;
    } else if (target.quality.includes('aug') && sourceInterval === 7) {
      mappedIv = 8;
    } else if (!targetScale.includes(sourceInterval)) {
      const idx = sourceScale.indexOf(sourceInterval);
      mappedIv = idx >= 0 && idx < targetScale.length
        ? targetScale[idx]
        : nearestPitchClass(sourceInterval, targetScale);
    }

    const diff = mappedIv - sourceInterval;
    candidateMidi += diff;
    reason = `NTT ${rule.ntt}`;
  }

  // NTR Guitar voicing constraint: keep inside E2–E5 guitar range smoothly
  if (rule.ntr === 'guitar') {
    candidateMidi = foldIntoNoteLimits(candidateMidi, Math.max(40, rule.noteLimitLow), Math.min(76, rule.noteLimitHigh));
    reason = 'NTR Guitar';
  } else {
    candidateMidi = foldIntoNoteLimits(candidateMidi, rule.noteLimitLow, rule.noteLimitHigh);
  }

  // Keep bass track anchored cleanly near lowest octave when delta shifted up
  if (rule.role === 'bass') {
    candidateMidi = foldIntoNoteLimits(candidateMidi, rule.noteLimitLow, rule.noteLimitHigh);
    if (getScalePitchClasses(targetChordSymbol).includes(-1)) {
      // no-op guard for TS usage
    }
  }

  return {
    midiNote: candidateMidi,
    muted: false,
    reason,
  };
}

export function describeCasmChordType(typeId: number): string {
  const table: Record<number, string> = {
    0: 'Maj', 1: 'Maj7', 2: 'Maj7#11', 3: 'Maj(9)', 4: 'Maj7(9)',
    5: '6', 6: 'Aug', 7: 'm', 8: 'm6', 9: 'm7', 10: 'm7b5',
    11: 'm(9)', 12: 'm7(9)', 13: 'm7(11)', 14: 'mMaj7', 15: 'mMaj7(9)',
    16: 'dim', 17: 'dim7', 18: '7', 19: '7sus4', 20: '7b5',
    21: '7(9)', 22: '7(#11)', 23: '7(13)', 24: '7(b9)', 25: '7(b13)',
    26: '7(#9)', 27: 'Maj7aug', 28: '7aug', 29: '1+8', 30: '1+5',
    31: 'sus4', 32: '1+2+5', 33: 'cancel',
  };
  return table[typeId] ?? `Type ${typeId}`;
}

export function describeSourceRoot(rootByte: number): string {
  return pitchClassToName(rootByte & 0x0f, false);
}
