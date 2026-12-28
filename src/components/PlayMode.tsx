import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Keyboard,
  Lock,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import {
  AcmpMode,
  ArrangerRuntimeState,
  ArrangerSectionId,
  AudioSettings,
  ChordRecognitionMode,
  ChordTransitionTiming,
  IntroMode,
  MelodyVariation,
  SongRecord,
  WorshipStyle,
} from '../types/music';
import { transposeChordSymbol } from '../engine/chordEngine';
import { audioEngine } from '../engine/audioEngine';
import { TranslationStrings } from '../i18n/translations';
import { VirtualKeyboard } from './VirtualKeyboard';

export const OTS_PRESETS: Array<{
  id: 1 | 2 | 3 | 4;
  label: string;
  voiceLabel: string;
}> = [
  { id: 1, label: 'OTS 1', voiceLabel: 'Grand Piano' },
  { id: 2, label: 'OTS 2', voiceLabel: 'Warm EP' },
  { id: 3, label: 'OTS 3', voiceLabel: 'Strings' },
  { id: 4, label: 'OTS 4', voiceLabel: 'Bells' },
];

interface PlayModeProps {
  t: TranslationStrings;
  song: SongRecord | null;
  style: WorshipStyle;
  allStyles: WorshipStyle[];
  variations: MelodyVariation[];
  runtime: ArrangerRuntimeState;
  settings: AudioSettings;
  activeNotes: Set<number>;
  chordHistory: string[];
  sustainDown: boolean;
  onStartStop: () => void;
  onToggleSyncStart: () => void;
  onToggleSyncStop: () => void;
  onToggleAcmp: () => void;
  onToggleAutoFill: () => void;
  onToggleHold: () => void;
  onToggleEmergencyHold: () => void;
  onSelectSection: (section: ArrangerSectionId) => void;
  onChangeAcmpMode: (mode: AcmpMode) => void;
  onChangeTransition: (timing: ChordTransitionTiming) => void;
  onChangeIntroMode: (mode: IntroMode) => void;
  onChangeIntroVariation: (id: string) => void;
  onChangeStyle: (id: string) => void;
  onChangeTempo: (bpm: number) => void;
  onChangeTranspose: (semi: number) => void;
  onTapTempo: () => void;
  onChangeSettings: (patch: Partial<AudioSettings>) => void;
  onChangeChordMode: (mode: ChordRecognitionMode) => void;
  onLiveNoteOn: (midi: number, velocity?: number) => void;
  onLiveNoteOff: (midi: number) => void;
  onTriggerChord: (symbol: string) => void;
  onClearHold: () => void;
  onOpenEditor: () => void;
  activeOts: 1 | 2 | 3 | 4;
  onSelectOts: (id: 1 | 2 | 3 | 4) => void;
  activeSf2Label: string | null;
}

const INTRO_BUTTONS: Array<{ id: ArrangerSectionId; label: string }> = [
  { id: 'intro1', label: 'Intro 1' },
  { id: 'intro2', label: 'Intro 2' },
  { id: 'intro3', label: 'Intro 3' },
];

const MAIN_BUTTONS: Array<{ id: ArrangerSectionId; label: string }> = [
  { id: 'mainA', label: 'Main A' },
  { id: 'mainB', label: 'Main B' },
  { id: 'mainC', label: 'Main C' },
  { id: 'mainD', label: 'Main D' },
];

const ENDING_BUTTONS: Array<{ id: ArrangerSectionId; label: string }> = [
  { id: 'ending1', label: 'End 1' },
  { id: 'ending2', label: 'End 2' },
  { id: 'ending3', label: 'End 3' },
];

export function PlayMode({
  t,
  song,
  style,
  allStyles,
  variations,
  runtime,
  settings,
  activeNotes,
  chordHistory,
  sustainDown,
  onStartStop,
  onToggleSyncStart,
  onToggleSyncStop,
  onToggleAcmp,
  onToggleAutoFill,
  onToggleHold,
  onToggleEmergencyHold,
  onSelectSection,
  onChangeAcmpMode,
  onChangeTransition,
  onChangeIntroMode,
  onChangeIntroVariation,
  onChangeStyle,
  onChangeTempo,
  onChangeTranspose,
  onTapTempo,
  onChangeSettings,
  onChangeChordMode,
  onLiveNoteOn,
  onLiveNoteOff,
  onTriggerChord,
  onClearHold,
  onOpenEditor,
  activeOts,
  onSelectOts,
  activeSf2Label,
}: PlayModeProps) {
  const [showKeyboard, setShowKeyboard] = useState(true);
  const [showMixer, setShowMixer] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [fontSize, setFontSize] = useState<'md' | 'lg' | 'xl'>('lg');
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [cueIndex, setCueIndex] = useState(0);
  const [levels, setLevels] = useState<{ left: number; right: number; peak: number }>({
    left: 0,
    right: 0,
    peak: 0,
  });

  const sectionRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let rafId = 0;
    const poll = () => {
      const next = audioEngine.getOutputLevels();
      setLevels((prev) => {
        if (Math.abs(prev.left - next.left) < 0.008 && Math.abs(prev.right - next.right) < 0.008) {
          return prev;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(poll);
    };
    rafId = window.requestAnimationFrame(poll);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Flatten chord cues for manual operator advancement
  const allCues = useMemo(() => {
    if (!song) return [];
    const list: Array<{ symbol: string; sectionIdx: number; lineId: string; chordId: string }> = [];
    song.sections.forEach((sec, sIdx) => {
      sec.lines.forEach((ln) => {
        [...ln.chords]
          .sort((a, b) => a.offset - b.offset)
          .forEach((ch) => {
            list.push({
              symbol: transposeChordSymbol(ch.symbol, runtime.transpose, song.key),
              sectionIdx: sIdx,
              lineId: ln.id,
              chordId: ch.id,
            });
          });
      });
    });
    return list;
  }, [song, runtime.transpose]);

  useEffect(() => {
    setActiveSectionIdx(0);
    setCueIndex(0);
  }, [song?.id]);

  const displayedKey = useMemo(() => {
    if (!song) return 'C';
    return transposeChordSymbol(song.key, runtime.transpose, song.key);
  }, [song, runtime.transpose]);

  const handleJumpSection = (idx: number) => {
    setActiveSectionIdx(idx);
    const el = sectionRefs.current[idx];
    if (el && autoScroll) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const sec = song?.sections[idx];
    const firstChord = sec?.lines.find((l) => l.chords.length > 0)?.chords[0];
    if (firstChord && song) {
      onTriggerChord(firstChord.symbol);
    }
  };

  const handleCueStep = (delta: number) => {
    if (allCues.length === 0) return;
    const next = Math.max(0, Math.min(allCues.length - 1, cueIndex + delta));
    setCueIndex(next);
    const cue = allCues[next];
    if (cue) {
      setActiveSectionIdx(cue.sectionIdx);
      if (autoScroll) {
        sectionRefs.current[cue.sectionIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      onTriggerChord(cue.symbol);
    }
  };

  const textClass =
    fontSize === 'xl'
      ? 'text-[26px] leading-[1.7]'
      : fontSize === 'lg'
      ? 'text-[21px] leading-[1.65]'
      : 'text-[17px] leading-[1.6]';

  const chordTextClass =
    fontSize === 'xl'
      ? 'text-[17px]'
      : fontSize === 'lg'
      ? 'text-[15px]'
      : 'text-[13px]';

  const activeCue = allCues[cueIndex];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0c0d11]">
      {/* Live Performance Header Strip */}
      <div className="shrink-0 bg-[#13151c] border-b border-[#262a36] px-5 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Song Meta & Quick Style Selector */}
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold text-white truncate max-w-[300px]">
              {song?.title ?? t.play.noLyricsTitle}
            </h1>
            <div className="flex items-center gap-2 text-xs text-[#9aa1b4]">
              <span>{song?.artist || song?.category || 'Worship'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {t.common.key} <strong className="text-[#e8eaf2]">{displayedKey}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{song?.timeSignature ?? style.timeSignature}</span>
            </div>
          </div>

          <div className="hidden xl:block h-8 w-px bg-[#262a36]" />

          {/* Style dropdown */}
          <label className="flex flex-col gap-0.5 text-[11px] text-[#7f879e]">
            <span>{t.common.style}</span>
            <select
              value={style.id}
              onChange={(e) => onChangeStyle(e.target.value)}
              className="bg-[#1a1d26] border border-[#2a2f3e] text-xs font-medium text-[#e8eaf2] rounded px-2.5 py-1.5 outline-none focus:border-[#7c5cff]"
            >
              {allStyles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.timeSignature})
                </option>
              ))}
            </select>
          </label>

          {/* Intro source mode */}
          <label className="flex flex-col gap-0.5 text-[11px] text-[#7f879e]">
            <span>{t.play.introSource}</span>
            <select
              value={runtime.introMode}
              onChange={(e) => onChangeIntroMode(e.target.value as IntroMode)}
              className="bg-[#1a1d26] border border-[#2a2f3e] text-xs font-medium text-[#e8eaf2] rounded px-2.5 py-1.5 outline-none focus:border-[#7c5cff]"
            >
              <option value="original">{t.play.introModes.original}</option>
              <option value="generated">{t.play.introModes.generated}</option>
              <option value="hybrid">{t.play.introModes.hybrid}</option>
            </select>
          </label>

          {(runtime.introMode === 'generated' || runtime.introMode === 'hybrid') && variations.length > 0 && (
            <label className="flex flex-col gap-0.5 text-[11px] text-[#7f879e]">
              <span>Intro Preset</span>
              <select
                value={song?.introVariationId || variations[0]?.id || ''}
                onChange={(e) => onChangeIntroVariation(e.target.value)}
                className="bg-[#1a1d26] border border-[#2a2f3e] text-xs font-medium text-[#c8beff] rounded px-2.5 py-1.5 outline-none focus:border-[#7c5cff] max-w-[190px]"
              >
                {variations.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Live Chord Readout + Bar/Beat Counter */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="flex items-center gap-3 bg-[#0e1015] border border-[#262a36] rounded-lg px-4 py-1.5">
            <div className="flex flex-col">
              <span className="text-[10px] text-[#7f879e] uppercase tracking-wider">
                {t.play.activeChord}
              </span>
              <span className="font-mono-num text-2xl font-semibold text-[#a491ff] leading-tight min-w-[68px]">
                {transposeChordSymbol(runtime.currentChord, runtime.transpose, song?.key)}
              </span>
            </div>
            {runtime.queuedChord && (
              <div className="flex flex-col pl-3 border-l border-[#262a36]">
                <span className="text-[10px] text-[#7f879e] uppercase tracking-wider">
                  {t.play.nextChord}
                </span>
                <span className="font-mono-num text-sm font-medium text-amber-300">
                  {transposeChordSymbol(runtime.queuedChord, runtime.transpose, song?.key)}
                </span>
              </div>
            )}
          </div>

          {/* Bar / Beat LED readout */}
          <div className="flex flex-col items-end">
            <div className="font-mono-num text-sm text-[#e8eaf2] font-semibold">
              {t.common.bar} {runtime.currentBar} · {t.common.beat} {runtime.currentBeat}
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              {Array.from({ length: runtime.beatsPerBar }).map((_, i) => {
                const isLit = runtime.isPlaying && runtime.currentBeat === i + 1;
                const isDownbeat = i === 0;
                return (
                  <span
                    key={i}
                    className={`h-1.5 w-4 rounded-sm transition-colors ${
                      isLit
                        ? isDownbeat
                          ? 'bg-emerald-400'
                          : 'bg-[#7c5cff]'
                        : 'bg-[#262a36]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenEditor}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#d5d9e6] bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{t.play.openEditor}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Lyrics Stage + Side Console */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Lyrics & Anchored Chords Stage */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Section Jump Bar & Display Controls */}
          {song && (
            <div className="shrink-0 px-6 py-2.5 border-b border-[#1d202b] flex flex-wrap items-center justify-between gap-3 bg-[#0f1116]">
              <div className="flex flex-wrap items-center gap-1.5">
                {song.sections.map((sec, idx) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => handleJumpSection(idx)}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      activeSectionIdx === idx
                        ? 'bg-[#7c5cff] text-white'
                        : 'bg-[#171a23] text-[#9aa1b4] hover:text-white hover:bg-[#202430]'
                    }`}
                  >
                    {sec.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCueStep(-1)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#171a23] hover:bg-[#212531] text-[#c8cde0] border border-[#262a36] rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{t.play.cuePrev}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCueStep(1)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#171a23] hover:bg-[#212531] text-[#c8cde0] border border-[#262a36] rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t.play.cueNext}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-0.5 bg-[#171a23] border border-[#262a36] rounded p-0.5">
                  {(['md', 'lg', 'xl'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setFontSize(sz)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded uppercase ${
                        fontSize === sz ? 'bg-[#2a2f40] text-white' : 'text-[#8189a0] hover:text-white'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setAutoScroll((v) => !v)}
                  className={`px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
                    autoScroll
                      ? 'bg-[#7c5cff]/20 border-[#7c5cff]/60 text-[#c5baff]'
                      : 'bg-[#171a23] border-[#262a36] text-[#8d95ac]'
                  }`}
                >
                  {t.play.autoScroll}
                </button>
              </div>
            </div>
          )}

          {/* Scrollable Lyrics Sheet */}
          <div className="flex-1 overflow-y-auto px-6 md:px-10 py-8 space-y-10">
            {runtime.manualOverrideActive && (
              <div className="max-w-3xl text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-md px-3.5 py-2">
                {t.play.manualOverrideNote}
              </div>
            )}

            {!song || song.sections.length === 0 ? (
              <div className="max-w-lg py-16">
                <h2 className="font-display text-xl font-semibold text-white mb-2">
                  {t.play.noLyricsTitle}
                </h2>
                <p className="text-sm text-[#9aa1b4] mb-5">{t.play.noLyricsBody}</p>
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="px-4 py-2 text-xs font-medium bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md transition-colors"
                >
                  {t.play.openEditor}
                </button>
              </div>
            ) : (
              song.sections.map((sec, sIdx) => (
                <div
                  key={sec.id}
                  ref={(el) => {
                    sectionRefs.current[sIdx] = el;
                  }}
                  className={`max-w-4xl transition-opacity ${
                    activeSectionIdx === sIdx ? 'opacity-100' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-4 pb-2 border-b border-[#1f2330]">
                    <button
                      type="button"
                      onClick={() => handleJumpSection(sIdx)}
                      className="text-sm font-display font-semibold text-[#c5baff] hover:text-white tracking-wide"
                    >
                      {sec.label}
                    </button>
                  </div>

                  <div className="space-y-5">
                    {sec.lines.map((ln) => {
                      const sortedChords = [...ln.chords].sort((a, b) => a.offset - b.offset);
                      const hasLyric = ln.text.trim().length > 0;
                      return (
                        <div key={ln.id} className="relative">
                          {sortedChords.length > 0 && (
                            <div className="flex flex-wrap items-end gap-x-1 min-h-[24px] mb-0.5">
                              {hasLyric ? (
                                // Render accurately anchored chords above text segments using monospaced ch width
                                <div className="relative w-full overflow-x-auto pb-1">
                                  <div className="inline-block min-w-full">
                                    <div className="relative h-6 whitespace-pre font-mono">
                                      {sortedChords.map((ch) => {
                                        const transposed = transposeChordSymbol(ch.symbol, runtime.transpose, song.key);
                                        const isCueActive = activeCue?.chordId === ch.id;
                                        return (
                                          <button
                                            key={ch.id}
                                            type="button"
                                            onClick={() => {
                                              const idx = allCues.findIndex((c) => c.chordId === ch.id);
                                              if (idx >= 0) setCueIndex(idx);
                                              setActiveSectionIdx(sIdx);
                                              onTriggerChord(transposed);
                                            }}
                                            style={{ left: `${ch.offset}ch` }}
                                            className={`absolute top-0 font-mono-num ${chordTextClass} font-semibold transition-colors cursor-pointer whitespace-nowrap px-1 -ml-1 rounded ${
                                              isCueActive || runtime.currentChord === transposed
                                                ? 'text-white bg-[#7c5cff]'
                                                : 'text-[#a491ff] hover:bg-[#7c5cff]/25'
                                            }`}
                                          >
                                            {transposed}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <div className={`font-mono whitespace-pre ${textClass} text-[#eef0f7] tracking-normal`}>
                                      {ln.text}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-3 py-1">
                                  {sortedChords.map((ch) => {
                                    const transposed = transposeChordSymbol(ch.symbol, runtime.transpose, song.key);
                                    const isCueActive = activeCue?.chordId === ch.id;
                                    return (
                                      <button
                                        key={ch.id}
                                        type="button"
                                        onClick={() => onTriggerChord(transposed)}
                                        className={`font-mono-num ${chordTextClass} font-semibold px-3 py-1.5 rounded border transition-colors cursor-pointer ${
                                          isCueActive || runtime.currentChord === transposed
                                            ? 'bg-[#7c5cff] border-[#7c5cff] text-white'
                                            : 'bg-[#171a23] border-[#262a36] text-[#b4a4ff] hover:border-[#7c5cff]'
                                        }`}
                                      >
                                        {transposed}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {sortedChords.length === 0 && (
                            <div className={`${textClass} text-[#e2e5ef]`}>{ln.text}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Arranger Hardware Console */}
        <aside className="w-full lg:w-[320px] xl:w-[348px] shrink-0 bg-[#13151c] border-t lg:border-t-0 lg:border-l border-[#262a36] flex flex-col overflow-y-auto p-4 gap-5">
          {/* Transport & Tempo Block */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onStartStop}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-md font-display text-sm font-semibold transition-colors cursor-pointer ${
                  runtime.isPlaying
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-[#7c5cff] hover:bg-[#6d4cf5] text-white'
                }`}
              >
                {runtime.isPlaying ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{runtime.isPlaying ? t.play.stop : t.play.start}</span>
              </button>
              <button
                type="button"
                onClick={onToggleAcmp}
                className={`px-3.5 py-3 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  runtime.acmpOn
                    ? 'bg-[#7c5cff]/20 border-[#7c5cff] text-[#c7bcff]'
                    : 'bg-[#1a1d26] border-[#2a2f3e] text-[#8d95ac]'
                }`}
              >
                {runtime.acmpOn ? t.play.acmpOn : t.play.acmpOff}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleSyncStart}
                className={`py-2 text-xs font-medium rounded border transition-colors ${
                  runtime.syncStartArmed
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
                }`}
              >
                {t.play.syncStart}
              </button>
              <button
                type="button"
                onClick={onToggleSyncStop}
                className={`py-2 text-xs font-medium rounded border transition-colors ${
                  runtime.syncStopArmed
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
                }`}
              >
                {t.play.syncStop}
              </button>
            </div>

            {/* Tempo & Transpose controls */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex items-center justify-between text-[11px] text-[#8d95ac] mb-1">
                  <span>{t.common.tempo}</span>
                  <button
                    type="button"
                    onClick={onTapTempo}
                    className="text-[#a491ff] hover:text-white font-medium cursor-pointer"
                  >
                    {t.play.tapTempo}
                  </button>
                </div>
                <div className="flex items-center justify-between bg-[#0e1015] border border-[#262a36] rounded px-1 py-1">
                  <button
                    type="button"
                    onClick={() => onChangeTempo(runtime.tempo - 1)}
                    className="p-1 text-[#9aa1b4] hover:text-white"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-num text-sm font-semibold text-white">
                    {runtime.tempo}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeTempo(runtime.tempo + 1)}
                    className="p-1 text-[#9aa1b4] hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] text-[#8d95ac] mb-1">
                  <span>{t.play.transpose}</span>
                  <span className="font-mono-num text-[#c5baff]">{displayedKey}</span>
                </div>
                <div className="flex items-center justify-between bg-[#0e1015] border border-[#262a36] rounded px-1 py-1">
                  <button
                    type="button"
                    onClick={() => onChangeTranspose(runtime.transpose - 1)}
                    className="p-1 text-[#9aa1b4] hover:text-white"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-num text-sm font-semibold text-white">
                    {runtime.transpose > 0 ? `+${runtime.transpose}` : runtime.transpose}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeTranspose(runtime.transpose + 1)}
                    className="p-1 text-[#9aa1b4] hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="h-px bg-[#222633]" />

          {/* Yamaha Arranger Sections: Intro 1-3 / Main A-D / Fill / Break / Ending 1-3 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#c8cde0]">{t.play.sections}</span>
              <button
                type="button"
                onClick={onToggleAutoFill}
                className={`text-[11px] font-medium px-2 py-0.5 rounded border transition-colors ${
                  runtime.autoFill
                    ? 'bg-[#7c5cff]/20 border-[#7c5cff]/70 text-[#c5baff]'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#7f879e]'
                }`}
              >
                {t.play.autoFill}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {INTRO_BUTTONS.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onSelectSection(btn.id)}
                  className={`py-2 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    runtime.activeSection === btn.id
                      ? 'bg-[#7c5cff] border-[#7c5cff] text-white'
                      : runtime.queuedSection === btn.id
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#1a1d26] border-[#262a36] text-[#c8cde0] hover:bg-[#222633]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {MAIN_BUTTONS.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onSelectSection(btn.id)}
                  className={`py-2.5 text-xs font-semibold rounded border transition-colors cursor-pointer ${
                    runtime.activeSection === btn.id
                      ? 'bg-[#7c5cff] border-[#7c5cff] text-white'
                      : runtime.queuedSection === btn.id
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#1a1d26] border-[#262a36] text-[#d5d9e6] hover:bg-[#222633]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSelectSection('fill')}
                className={`py-2 text-xs font-medium rounded border transition-colors cursor-pointer ${
                  runtime.activeSection === 'fill'
                    ? 'bg-amber-500 border-amber-400 text-[#0c0d11]'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#c8cde0] hover:bg-[#222633]'
                }`}
              >
                Fill In
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('break')}
                className={`py-2 text-xs font-medium rounded border transition-colors cursor-pointer ${
                  runtime.activeSection === 'break'
                    ? 'bg-amber-500 border-amber-400 text-[#0c0d11]'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#c8cde0] hover:bg-[#222633]'
                }`}
              >
                Break
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {ENDING_BUTTONS.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onSelectSection(btn.id)}
                  className={`py-2 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    runtime.activeSection === btn.id
                      ? 'bg-rose-600 border-rose-500 text-white'
                      : runtime.queuedSection === btn.id
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-[#1a1d26] border-[#262a36] text-[#c8cde0] hover:bg-[#222633]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-[#222633]" />

          {/* Smart ACMP Mode & Transition Boundary */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#c8cde0]">{t.play.acmpMode}</span>
              <span className="text-[11px] text-[#7f879e]">{t.play.transition}</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(['manual', 'smart_hold', 'auto_progression', 'hybrid'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeAcmpMode(m)}
                  className={`py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    runtime.acmpMode === m
                      ? 'bg-[#7c5cff]/25 border-[#7c5cff] text-[#d6ceff]'
                      : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
                  }`}
                >
                  {t.play.modes[m]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['instant', 'next_beat', 'next_bar'] as const).map((tm) => (
                <button
                  key={tm}
                  type="button"
                  onClick={() => onChangeTransition(tm)}
                  className={`py-1.5 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    runtime.transitionTiming === tm
                      ? 'bg-[#2a2f40] border-[#4b5370] text-white'
                      : 'bg-[#161821] border-[#232733] text-[#8b93aa] hover:text-white'
                  }`}
                >
                  {t.play.timings[tm]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={onToggleHold}
                className={`py-1.5 text-xs font-medium rounded border transition-colors ${
                  runtime.chordHold
                    ? 'bg-[#7c5cff]/20 border-[#7c5cff] text-[#c7bcff]'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4]'
                }`}
              >
                {t.play.hold}
              </button>
              <button
                type="button"
                onClick={onToggleEmergencyHold}
                className={`flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded border transition-colors ${
                  runtime.emergencyHold
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4]'
                }`}
              >
                <Lock className="w-3 h-3" />
                <span>{t.play.emergencyHold}</span>
              </button>
            </div>
          </div>

          <div className="h-px bg-[#222633]" />

          {/* One Touch Setting (OTS 1-4) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#c8cde0]">{t.play.otsTitle}</span>
              {activeSf2Label && (
                <span className="text-[10px] font-mono-num text-emerald-300 truncate max-w-[130px]" title={activeSf2Label}>
                  SF2: {activeSf2Label}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {OTS_PRESETS.map((ots) => (
                <button
                  key={ots.id}
                  type="button"
                  onClick={() => onSelectOts(ots.id)}
                  className={`py-1.5 px-1 rounded border text-center transition-colors cursor-pointer ${
                    activeOts === ots.id && !activeSf2Label
                      ? 'bg-[#7c5cff] border-[#7c5cff] text-white'
                      : 'bg-[#1a1d26] border-[#262a36] text-[#c8cde0] hover:bg-[#222633]'
                  }`}
                >
                  <div className="text-[11px] font-semibold leading-tight">{ots.label}</div>
                  <div className="text-[9px] opacity-80 truncate">{ots.voiceLabel}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Real Stereo Output Level Meter (AnalyserNode) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8d95ac]">{t.play.outputMeter}</span>
              <span className="font-mono-num text-[#9aa1b4]">
                {levels.peak > 0.005 ? `${Math.round(20 * Math.log10(levels.peak))} dB` : '-∞ dB'}
              </span>
            </div>
            <div className="space-y-1 bg-[#0e1015] border border-[#222633] rounded p-1.5">
              {([
                ['L', levels.left],
                ['R', levels.right],
              ] as const).map(([ch, val]) => (
                <div key={ch} className="flex items-center gap-1.5">
                  <span className="text-[9px] font-mono-num text-[#6e768d] w-2">{ch}</span>
                  <div className="flex-1 h-1.5 bg-[#1b1f2b] rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        val > 0.88
                          ? 'bg-rose-500'
                          : val > 0.65
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                      style={{ width: `${Math.round(val * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Chord History */}
          {chordHistory.length > 0 && (
            <div className="pt-1">
              <span className="block text-[11px] text-[#7f879e] mb-1.5">{t.play.chordHistory}</span>
              <div className="flex flex-wrap gap-1.5 text-xs font-mono-num text-[#b7bdd0]">
                {chordHistory.slice(0, 6).map((ch, idx) => (
                  <button
                    key={`${ch}-${idx}`}
                    type="button"
                    onClick={() => onTriggerChord(ch)}
                    className="px-2 py-0.5 rounded bg-[#1a1d26] hover:bg-[#232735] border border-[#262a36] transition-colors"
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Console Toggles */}
          <div className="mt-auto pt-3 border-t border-[#222633] grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowMixer((v) => !v)}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded border transition-colors ${
                showMixer
                  ? 'bg-[#2a2f40] border-[#4b5370] text-white'
                  : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t.play.mixerTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowKeyboard((v) => !v)}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded border transition-colors ${
                showKeyboard
                  ? 'bg-[#2a2f40] border-[#4b5370] text-white'
                  : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>{t.play.keyboardToggle}</span>
            </button>
          </div>

          {/* Inline Console Mixer */}
          {showMixer && (
            <div className="space-y-2.5 pt-2 border-t border-[#222633]">
              {([
                ['masterVolume', t.play.master],
                ['drumVolume', t.play.drums],
                ['bassVolume', t.play.bass],
                ['accompVolume', t.play.accomp],
                ['melodyVolume', t.play.melody],
              ] as const).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9aa1b4]">{label}</span>
                    <span className="font-mono-num text-[#d5d9e6]">
                      {Math.round(settings[key] * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={settings[key]}
                    onChange={(e) => onChangeSettings({ [key]: parseFloat(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Collapsible Virtual Keyboard */}
      {showKeyboard && (
        <VirtualKeyboard
          t={t}
          songKey={displayedKey}
          chordMode={runtime.chordMode}
          onChangeChordMode={onChangeChordMode}
          splitPointMidi={settings.splitPointMidi}
          activeNotes={activeNotes}
          detectedChord={runtime.currentChord}
          sustainDown={sustainDown}
          onNoteOn={onLiveNoteOn}
          onNoteOff={onLiveNoteOff}
          onSelectQuickChord={onTriggerChord}
          onClearHold={onClearHold}
        />
      )}
    </div>
  );
}
