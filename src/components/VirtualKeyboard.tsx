import { useEffect, useMemo, useState } from 'react';
import { Piano, RotateCcw } from 'lucide-react';
import { ChordRecognitionMode } from '../types/music';
import {
  getDiatonicChordsForKey,
  midiToNoteName,
  recognizeChordFromMidi,
  shouldUseFlats,
} from '../engine/chordEngine';
import { TranslationStrings } from '../i18n/translations';

interface VirtualKeyboardProps {
  t: TranslationStrings;
  songKey: string;
  chordMode: ChordRecognitionMode;
  onChangeChordMode: (mode: ChordRecognitionMode) => void;
  splitPointMidi: number;
  activeNotes: Set<number>;
  detectedChord: string | null;
  sustainDown: boolean;
  onNoteOn: (midi: number, velocity?: number) => void;
  onNoteOff: (midi: number) => void;
  onSelectQuickChord: (symbol: string) => void;
  onClearHold: () => void;
}

const WHITE_KEY_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_KEY_OFFSET: Record<number, number> = {
  1: 0, // C# after C
  3: 1, // D# after D
  6: 3, // F# after F
  8: 4, // G# after G
  10: 5, // A# after A
};

// Computer keyboard bindings starting at C3 (48) through E4 (64)
const KEY_BINDINGS: Record<string, number> = {
  a: 48, w: 49, s: 50, e: 51, d: 52, f: 53, t: 54, g: 55, y: 56, h: 57, u: 58, j: 59,
  k: 60, o: 61, l: 62, p: 63, ';': 64,
};

export function VirtualKeyboard({
  t,
  songKey,
  chordMode,
  onChangeChordMode,
  splitPointMidi,
  activeNotes,
  detectedChord,
  sustainDown,
  onNoteOn,
  onNoteOff,
  onSelectQuickChord,
  onClearHold,
}: VirtualKeyboardProps) {
  const [pointerDown, setPointerDown] = useState(false);

  // Build C3 (48) to C5 (72) — 2 full octaves + top C (25 keys)
  const keys = useMemo(() => {
    const whites: Array<{ midi: number; label: string }> = [];
    const blacks: Array<{ midi: number; leftPct: number }> = [];
    for (let m = 48; m <= 72; m += 1) {
      const pc = m % 12;
      if (WHITE_KEY_PCS.includes(pc)) {
        whites.push({ midi: m, label: midiToNoteName(m) });
      }
    }
    const whiteWidth = 100 / whites.length;
    for (let m = 48; m <= 72; m += 1) {
      const pc = m % 12;
      if (pc in BLACK_KEY_OFFSET) {
        const octOffset = Math.floor((m - 48) / 12) * 7;
        const idx = octOffset + BLACK_KEY_OFFSET[pc];
        blacks.push({ midi: m, leftPct: (idx + 0.68) * whiteWidth });
      }
    }
    return { whites, blacks, whiteWidth };
  }, []);

  const diatonicChords = useMemo(() => getDiatonicChordsForKey(songKey), [songKey]);

  const localPreviewChord = useMemo(() => {
    const leftNotes = Array.from(activeNotes).filter((n) => n < splitPointMidi);
    if (leftNotes.length === 0) return detectedChord;
    return recognizeChordFromMidi(leftNotes, chordMode, shouldUseFlats(songKey)) ?? detectedChord;
  }, [activeNotes, splitPointMidi, chordMode, songKey, detectedChord]);

  useEffect(() => {
    const downKeys = new Set<string>();
    const onKeyDown = (ev: KeyboardEvent) => {
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLTextAreaElement ||
        ev.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const k = ev.key.toLowerCase();
      if (!(k in KEY_BINDINGS) || ev.repeat || ev.metaKey || ev.ctrlKey) return;
      downKeys.add(k);
      onNoteOn(KEY_BINDINGS[k], 0.85);
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      if (!(k in KEY_BINDINGS) || !downKeys.has(k)) return;
      downKeys.delete(k);
      onNoteOff(KEY_BINDINGS[k]);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onNoteOn, onNoteOff]);

  return (
    <div
      className="bg-[#111319] border-t border-[#262a36] px-4 py-3 select-none"
      onPointerUp={() => setPointerDown(false)}
      onPointerLeave={() => setPointerDown(false)}
    >
      {/* Controls & quick diatonic chords */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#c9cee0]">
            <Piano className="w-3.5 h-3.5 text-[#a491ff]" />
            <span>{t.keyboard.title}</span>
          </div>
          <span className="text-[#2f3547]">|</span>
          <div className="flex items-center gap-1 bg-[#181b24] p-0.5 rounded-md border border-[#262a36]">
            {([
              ['single', t.keyboard.singleFinger],
              ['fingered', t.keyboard.fingered],
              ['fingered_bass', t.keyboard.fingeredBass],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeChordMode(id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  chordMode === id
                    ? 'bg-[#7c5cff] text-white'
                    : 'text-[#9aa1b4] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#7f879e] font-mono-num whitespace-nowrap">
            {t.keyboard.splitNote}: {midiToNoteName(splitPointMidi)}
          </span>
          {sustainDown && (
            <span className="text-[11px] font-medium text-amber-400">
              {t.keyboard.sustainOn}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#7f879e]">{t.keyboard.quickChords}:</span>
          <div className="flex flex-wrap items-center gap-1">
            {diatonicChords.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => onSelectQuickChord(ch)}
                className={`px-2.5 py-1 text-xs font-mono-num font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                  localPreviewChord === ch
                    ? 'bg-[#7c5cff]/25 border-[#7c5cff] text-[#c7bcff]'
                    : 'bg-[#181b24] border-[#262a36] text-[#d5d9e6] hover:border-[#47506a] hover:bg-[#1f2330]'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClearHold}
            className="flex items-center gap-1 px-2 py-1 text-[11px] text-[#9aa1b4] hover:text-white border border-[#262a36] rounded bg-[#181b24] hover:bg-[#212531] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t.keyboard.clearHold}</span>
          </button>
        </div>
      </div>

      {/* Interactive 2-octave Piano Bed */}
      <div className="relative h-24 w-full rounded-md overflow-hidden border border-[#262a36] bg-[#0a0b0e]">
        <div className="flex h-full w-full">
          {keys.whites.map((k) => {
            const isActive = activeNotes.has(k.midi);
            const isAcmpZone = k.midi < splitPointMidi;
            return (
              <button
                key={k.midi}
                type="button"
                aria-label={k.label}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setPointerDown(true);
                  onNoteOn(k.midi, 0.88);
                }}
                onPointerEnter={() => {
                  if (pointerDown) onNoteOn(k.midi, 0.82);
                }}
                onPointerUp={() => onNoteOff(k.midi)}
                onPointerLeave={() => onNoteOff(k.midi)}
                className={`relative flex-1 h-full border-r border-[#232733] last:border-r-0 flex flex-col justify-end items-center pb-1.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#7c5cff] text-white'
                    : isAcmpZone
                    ? 'bg-[#dadde8] hover:bg-[#eceef5] text-[#454b5e]'
                    : 'bg-[#e6e8f0] hover:bg-white text-[#4f566b]'
                }`}
              >
                {isAcmpZone && k.midi === 48 && (
                  <span className="text-[9px] font-mono-num uppercase tracking-wider text-[#7c5cff] font-semibold mb-auto mt-1">
                    ACMP
                  </span>
                )}
                <span className="text-[10px] font-mono-num font-medium opacity-80">
                  {k.midi % 12 === 0 ? k.label : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* Black keys overlay */}
        {keys.blacks.map((b) => {
          const isActive = activeNotes.has(b.midi);
          return (
            <button
              key={b.midi}
              type="button"
              aria-label={midiToNoteName(b.midi)}
              style={{
                left: `${b.leftPct}%`,
                width: `${keys.whiteWidth * 0.64}%`,
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPointerDown(true);
                onNoteOn(b.midi, 0.9);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onNoteOff(b.midi);
              }}
              onPointerLeave={() => onNoteOff(b.midi)}
              className={`absolute top-0 h-[60%] rounded-b-[4px] border border-[#0a0b0e] shadow-md transition-colors cursor-pointer z-10 ${
                isActive ? 'bg-[#7c5cff]' : 'bg-[#171922] hover:bg-[#232735]'
              }`}
            />
          );
        })}
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#757d93]">
        <span>{t.keyboard.midiHint}</span>
        <span className="hidden sm:inline font-mono-num">{t.keyboard.computerKeysHint}</span>
      </div>
    </div>
  );
}
