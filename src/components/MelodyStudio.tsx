import { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  MelodyCharacter,
  MelodyInstrument,
  MelodyPurpose,
  MelodyVariation,
  SongRecord,
  WorshipStyle,
} from '../types/music';
import { ALL_KEYS, midiToNoteName } from '../engine/chordEngine';
import { exportVariationToMidiBytes, generateMelodyVariation } from '../engine/melodyEngine';
import { audioEngine } from '../engine/audioEngine';
import { TranslationStrings } from '../i18n/translations';

interface MelodyStudioProps {
  t: TranslationStrings;
  variations: MelodyVariation[];
  activeSong: SongRecord | null;
  activeStyle: WorshipStyle;
  onAddVariation: (v: MelodyVariation) => void;
  onUpdateVariation: (v: MelodyVariation) => void;
  onDeleteVariation: (id: string) => void;
  onAssignToSong: (variationId: string) => void;
  onPreviewHybrid: (variation: MelodyVariation) => void;
  isHybridPlaying: boolean;
  onStopHybrid: () => void;
}

const CHARACTERS: MelodyCharacter[] = [
  'Soft Worship',
  'Grand Worship',
  'Pop Ballad',
  'Piano Arpeggio',
  'Acoustic',
  'Cinematic',
  'Christmas',
  'Gospel',
];

const INSTRUMENTS: MelodyInstrument[] = [
  'Piano',
  'Strings',
  'Pad',
  'Acoustic Guitar',
  'Electric Piano',
  'Flute',
  'Bells',
];

const PURPOSES: MelodyPurpose[] = [
  'Intro',
  'Interlude',
  'Melody Fill',
  'Bridge Transition',
  'Ending Melody',
];

// Piano roll display pitches (C4 up to C6)
const ROLL_NOTES = Array.from({ length: 18 }, (_, i) => 79 - i); // G5 down to D4

export function MelodyStudio({
  t,
  variations,
  activeSong,
  activeStyle,
  onAddVariation,
  onUpdateVariation,
  onDeleteVariation,
  onAssignToSong,
  onPreviewHybrid,
  isHybridPlaying,
  onStopHybrid,
}: MelodyStudioProps) {
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState<MelodyPurpose>('Intro');
  const [character, setCharacter] = useState<MelodyCharacter>('Soft Worship');
  const [instrument, setInstrument] = useState<MelodyInstrument>('Piano');
  const [key, setKey] = useState(activeSong?.key ?? 'G');
  const [tempo, setTempo] = useState(activeSong?.tempo ?? activeStyle.tempo);
  const [timeSignature, setTimeSignature] = useState<'4/4' | '6/8'>(
    activeSong?.timeSignature === '6/8' ? '6/8' : '4/4'
  );
  const [bars, setBars] = useState(4);
  const [progInput, setProgInput] = useState(
    activeSong?.progression.slice(0, 4).map((p) => p.chord).join(' - ') || 'G - D/F# - Em7 - C'
  );

  const [selectedId, setSelectedId] = useState<string>(variations[0]?.id ?? '');
  const [isPlayingSolo, setIsPlayingSolo] = useState(false);

  const selected = useMemo(
    () => variations.find((v) => v.id === selectedId) ?? variations[0] ?? null,
    [variations, selectedId]
  );

  const parseProgression = (): string[] => {
    const tokens = progInput
      .split(/[\s,\-|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return tokens.length > 0 ? tokens : [key];
  };

  const handleGenerate = () => {
    const created = generateMelodyVariation({
      name: name.trim() || undefined,
      key,
      tempo,
      timeSignature,
      bars,
      character,
      instrument,
      purpose,
      progression: parseProgression(),
    });
    onAddVariation(created);
    setSelectedId(created.id);
    setName('');
  };

  const handleRegenerateSelected = () => {
    if (!selected) return;
    const regenerated = generateMelodyVariation({
      name: selected.name,
      key: selected.key,
      tempo: selected.tempo,
      timeSignature: selected.timeSignature,
      bars: selected.bars,
      character: selected.character,
      instrument: selected.instrument,
      purpose: selected.purpose,
      progression: selected.progression,
      seed: Math.floor(Math.random() * 999999),
    });
    onUpdateVariation({
      ...selected,
      notes: regenerated.notes,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDuplicate = (v: MelodyVariation) => {
    const now = new Date().toISOString();
    const copy: MelodyVariation = {
      ...v,
      id: `var_${Date.now()}`,
      name: `${v.name} (Copy)`,
      notes: v.notes.map((n, i) => ({ ...n, id: `mn_${Date.now()}_${i}` })),
      createdAt: now,
      updatedAt: now,
    };
    onAddVariation(copy);
    setSelectedId(copy.id);
  };

  const handlePreviewSolo = async (v: MelodyVariation) => {
    if (isPlayingSolo) {
      audioEngine.stopPreview();
      setIsPlayingSolo(false);
      return;
    }
    setIsPlayingSolo(true);
    await audioEngine.previewVariation(v, () => setIsPlayingSolo(false));
  };

  const handleToggleRollNote = async (midiNote: number, beatStep: number) => {
    if (!selected) return;
    const beatStart = beatStep * 0.5;
    const existing = selected.notes.find(
      (n) => n.track === 'melody' && n.midiNote === midiNote && Math.abs(n.startBeat - beatStart) < 0.25
    );
    if (existing) {
      onUpdateVariation({
        ...selected,
        notes: selected.notes.filter((n) => n.id !== existing.id),
        updatedAt: new Date().toISOString(),
      });
    } else {
      await audioEngine.playLiveNoteOn(midiNote, 0.72, selected.instrument);
      window.setTimeout(() => audioEngine.playLiveNoteOff(midiNote), 240);
      onUpdateVariation({
        ...selected,
        notes: [
          ...selected.notes,
          {
            id: `mn_${Math.random().toString(36).slice(2, 9)}`,
            midiNote,
            startBeat: beatStart,
            durationBeats: 0.48,
            velocity: 92,
            track: 'melody',
          },
        ],
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleExportMidi = (v: MelodyVariation) => {
    const bytes = exportVariationToMidiBytes(v);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${v.name.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}.mid`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalHalfBeats = selected
    ? Math.min(32, selected.bars * (selected.timeSignature === '6/8' ? 6 : 8))
    : 16;

  return (
    <div className="h-full overflow-y-auto bg-[#0c0d11] px-6 py-7">
      <div className="max-w-6xl mx-auto space-y-7">
        {/* Header */}
        <div>
          <h1 className="font-display text-2xl font-semibold text-white tracking-tight">
            {t.melody.title}
          </h1>
          <p className="text-sm text-[#9aa1b4] mt-1 max-w-2xl">{t.melody.subtitle}</p>
        </div>

        {/* Generator Form */}
        <section className="bg-[#13151c] border border-[#262a36] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-white">
              {t.melody.generatorTitle}
            </h2>
            <span className="text-[11px] text-[#7f879e]">{t.melody.unlimitedNote}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.melody.variationName}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Grand Opening in G"
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.melody.purpose}</span>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value as MelodyPurpose)}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
              >
                {PURPOSES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.melody.character}</span>
              <select
                value={character}
                onChange={(e) => setCharacter(e.target.value as MelodyCharacter)}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
              >
                {CHARACTERS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.melody.instrument}</span>
              <select
                value={instrument}
                onChange={(e) => setInstrument(e.target.value as MelodyInstrument)}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
              >
                {INSTRUMENTS.map((ins) => (
                  <option key={ins} value={ins}>{ins}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.common.key}</span>
              <select
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs font-mono-num text-white"
              >
                {ALL_KEYS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.common.tempo}</span>
              <input
                type="number"
                min={45}
                max={200}
                value={tempo}
                onChange={(e) => setTempo(parseInt(e.target.value, 10) || 72)}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs font-mono-num text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>Meter</span>
              <select
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value as '4/4' | '6/8')}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs font-mono-num text-white"
              >
                <option value="4/4">4/4</option>
                <option value="6/8">6/8</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.common.bars}</span>
              <input
                type="number"
                min={1}
                max={8}
                value={bars}
                onChange={(e) => setBars(Math.max(1, Math.min(8, parseInt(e.target.value, 10) || 4)))}
                className="bg-[#1a1d26] border border-[#2a2f3e] rounded px-2.5 py-2 text-xs font-mono-num text-white"
              />
            </label>
            <label className="col-span-2 flex flex-col gap-1 text-[11px] text-[#8d95ac]">
              <span>{t.melody.progressionInput}</span>
              <div className="flex gap-2">
                <input
                  value={progInput}
                  onChange={(e) => setProgInput(e.target.value)}
                  className="flex-1 bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs font-mono-num text-white outline-none focus:border-[#7c5cff]"
                />
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{t.melody.generateBtn}</span>
                </button>
              </div>
            </label>
          </div>
        </section>

        {/* Split: Unlimited Library + Interactive Piano Roll */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Library List */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">
                {t.melody.libraryTitle}
              </h2>
              <span className="font-mono-num text-xs text-[#8d95ac]">{variations.length}</span>
            </div>

            {variations.length === 0 ? (
              <div className="p-6 text-xs text-[#8e96ad] bg-[#13151c] border border-[#262a36] rounded-lg">
                {t.melody.emptyLibrary}
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {variations.map((v) => {
                  const isSel = v.id === selected?.id;
                  const isAssigned = activeSong?.introVariationId === v.id;
                  return (
                    <div
                      key={v.id}
                      onClick={() => setSelectedId(v.id)}
                      className={`p-3.5 rounded-lg border cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-[#1a1d2a] border-[#7c5cff]'
                          : 'bg-[#13151c] border-[#262a36] hover:border-[#3c435a]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{v.name}</div>
                          <div className="text-[11px] text-[#8e96ad] mt-0.5 font-mono-num">
                            {v.purpose} · {v.character} · {v.instrument}
                          </div>
                          <div className="text-[11px] text-[#7f879e] mt-0.5 font-mono-num">
                            {v.key} · {v.tempo} BPM · {v.bars} {t.common.bars} · {v.notes.length} {t.melody.notesCount}
                          </div>
                        </div>
                        {isAssigned && (
                          <span className="text-[10px] font-medium text-emerald-300 shrink-0">
                            {t.common.assigned}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Interactive Piano Roll Editor */}
          <div className="lg:col-span-8 bg-[#13151c] border border-[#262a36] rounded-lg p-5 space-y-4">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <input
                      value={selected.name}
                      onChange={(e) =>
                        onUpdateVariation({
                          ...selected,
                          name: e.target.value,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="font-display text-base font-semibold text-white bg-transparent border-b border-transparent focus:border-[#7c5cff] outline-none w-full max-w-md"
                    />
                    <p className="text-xs text-[#8d95ac] mt-0.5">{t.melody.pianoRollHint}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePreviewSolo(selected)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                        isPlayingSolo
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#7c5cff] hover:bg-[#6d4cf5] text-white'
                      }`}
                    >
                      {isPlayingSolo ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                      <span>{isPlayingSolo ? t.common.stop : t.melody.previewSolo}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => (isHybridPlaying ? onStopHybrid() : onPreviewHybrid(selected))}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                        isHybridPlaying
                          ? 'bg-amber-500 border-amber-400 text-[#0c0d11]'
                          : 'bg-[#1a1d26] border-[#2a2f3e] text-[#d5d9e6] hover:bg-[#232735]'
                      }`}
                    >
                      <span>{isHybridPlaying ? t.common.stop : t.melody.previewHybrid}</span>
                    </button>
                  </div>
                </div>

                {/* Piano Roll Grid */}
                <div className="overflow-x-auto border border-[#232734] rounded-md bg-[#0c0d11]">
                  <div className="min-w-[600px]">
                    {ROLL_NOTES.map((midi) => {
                      const isBlack = [1, 3, 6, 8, 10].includes(midi % 12);
                      return (
                        <div key={midi} className="flex border-b border-[#171a24] last:border-b-0 h-5">
                          <div
                            className={`w-12 shrink-0 px-1.5 flex items-center justify-end font-mono-num text-[10px] border-r border-[#232734] ${
                              isBlack ? 'bg-[#13151d] text-[#7f879e]' : 'bg-[#191c26] text-[#c8cde0]'
                            }`}
                          >
                            {midiToNoteName(midi)}
                          </div>
                          <div className="flex-1 flex">
                            {Array.from({ length: totalHalfBeats }).map((_, step) => {
                              const beatPos = step * 0.5;
                              const isBarLine = step % (selected.timeSignature === '6/8' ? 6 : 8) === 0;
                              const activeNote = selected.notes.find(
                                (n) =>
                                  n.track === 'melody' &&
                                  n.midiNote === midi &&
                                  Math.abs(n.startBeat - beatPos) < 0.25
                              );
                              const harmonyNote = selected.notes.find(
                                (n) =>
                                  n.track === 'harmony' &&
                                  n.midiNote === midi &&
                                  beatPos >= n.startBeat &&
                                  beatPos < n.startBeat + n.durationBeats
                              );
                              return (
                                <button
                                  key={step}
                                  type="button"
                                  onClick={() => handleToggleRollNote(midi, step)}
                                  className={`flex-1 h-full border-r transition-colors cursor-pointer ${
                                    isBarLine ? 'border-r-[#2d3345]' : 'border-r-[#141720]'
                                  } ${
                                    activeNote
                                      ? 'bg-[#7c5cff] hover:bg-[#937aff]'
                                      : harmonyNote
                                      ? 'bg-[#7c5cff]/25 hover:bg-[#7c5cff]/45'
                                      : isBlack
                                      ? 'bg-[#0e1016] hover:bg-[#1a1d28]'
                                      : 'bg-[#101219] hover:bg-[#1c202d]'
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Action strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#202430]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRegenerateSelected}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t.melody.regenerateBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(selected)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.common.duplicate}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteVariation(selected.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15 border border-rose-500/30 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.common.delete}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeSong && (
                      <button
                        type="button"
                        onClick={() => onAssignToSong(selected.id)}
                        className="px-3 py-1.5 text-xs font-medium bg-[#1f2433] hover:bg-[#2a3145] border border-[#3a425e] text-[#d6ceff] rounded"
                      >
                        {t.melody.assignToSong}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExportMidi(selected)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.melody.exportMidi}</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-sm text-[#8e96ad]">
                {t.melody.emptyLibrary}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
