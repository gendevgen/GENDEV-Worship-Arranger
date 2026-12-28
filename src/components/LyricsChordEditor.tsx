import { useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { ProgressionSlot, SongRecord, SongSection, WorshipStyle } from '../types/music';
import { ALL_KEYS, parseChordSymbol, transposeChordSymbol } from '../engine/chordEngine';
import {
  exportSectionsToChordPro,
  parseSmartLyricsAndChords,
  transposeSections,
} from '../engine/songParser';
import { TranslationStrings } from '../i18n/translations';

interface LyricsChordEditorProps {
  t: TranslationStrings;
  initialSong: SongRecord | null;
  styles: WorshipStyle[];
  onSave: (song: SongRecord) => void;
  onCancel: () => void;
}

const SAMPLE_PASTE = `[Verse 1]
G              D/F#     Em7
Here I am to worship, Lord
C              G        D
Bowing down before Your throne

[Chorus]
G        C        D      G
Worthy is the Lamb of God
Em7      C        D      G
Forever we will sing Your praise`;

export function LyricsChordEditor({
  t,
  initialSong,
  styles,
  onSave,
  onCancel,
}: LyricsChordEditorProps) {
  const [title, setTitle] = useState(initialSong?.title ?? '');
  const [artist, setArtist] = useState(initialSong?.artist ?? '');
  const [key, setKey] = useState(initialSong?.key ?? 'G');
  const [tempo, setTempo] = useState(initialSong?.tempo ?? 72);
  const [timeSignature, setTimeSignature] = useState(initialSong?.timeSignature ?? '4/4');
  const [category, setCategory] = useState(initialSong?.category ?? 'Slow Worship');
  const [styleId, setStyleId] = useState(initialSong?.styleId ?? styles[0]?.id ?? 'sty_worship_ballad');
  const [rawText, setRawText] = useState(initialSong?.originalText ?? SAMPLE_PASTE);
  const [sections, setSections] = useState<SongSection[]>(
    initialSong?.sections ?? parseSmartLyricsAndChords(SAMPLE_PASTE).sections
  );
  const [progression, setProgression] = useState<ProgressionSlot[]>(
    initialSong?.progression ?? [
      { id: 'p1', bar: 1, beat: 1, chord: 'G', durationBeats: 4 },
      { id: 'p2', bar: 2, beat: 1, chord: 'D/F#', durationBeats: 4 },
      { id: 'p3', bar: 3, beat: 1, chord: 'Em7', durationBeats: 4 },
      { id: 'p4', bar: 4, beat: 1, chord: 'C', durationBeats: 4 },
    ]
  );
  const [detectedFormat, setDetectedFormat] = useState<string>('inline');
  const [activeTab, setActiveTab] = useState<'anchors' | 'raw'>('anchors');
  const [editingChord, setEditingChord] = useState<{
    secId: string;
    lineId: string;
    chordId: string;
    symbol: string;
    offset: number;
  } | null>(null);
  const [insertTarget, setInsertTarget] = useState<{
    secId: string;
    lineId: string;
    offset: number;
    symbol: string;
  } | null>(null);
  const [newBarChord, setNewBarChord] = useState(key);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const chordCount = sections.reduce(
    (sum, s) => sum + s.lines.reduce((ls, l) => ls + l.chords.length, 0),
    0
  );

  const handleParse = () => {
    const parsed = parseSmartLyricsAndChords(rawText);
    if (parsed.title && !title.trim()) setTitle(parsed.title);
    if (parsed.key) setKey(parsed.key);
    if (parsed.tempo) setTempo(parsed.tempo);
    setSections(parsed.sections);
    setDetectedFormat(parsed.detectedFormat);
    if (parsed.progression.length > 0) {
      setProgression(parsed.progression.slice(0, 16));
    }
    setActiveTab('anchors');
  };

  const handleTranspose = (semi: number) => {
    const nextKey = transposeChordSymbol(key, semi);
    setKey(nextKey);
    setSections((prev) => transposeSections(prev, semi, nextKey));
    setProgression((prev) =>
      prev.map((slot) => ({ ...slot, chord: transposeChordSymbol(slot.chord, semi, nextKey) }))
    );
  };

  const handleUpdateChord = () => {
    if (!editingChord) return;
    const parsed = parseChordSymbol(editingChord.symbol);
    if (!parsed) return;
    setSections((prev) =>
      prev.map((sec) =>
        sec.id !== editingChord.secId
          ? sec
          : {
              ...sec,
              lines: sec.lines.map((ln) =>
                ln.id !== editingChord.lineId
                  ? ln
                  : {
                      ...ln,
                      chords: ln.chords.map((c) =>
                        c.id === editingChord.chordId
                          ? { ...c, symbol: parsed.symbol, offset: Math.max(0, editingChord.offset) }
                          : c
                      ),
                    }
              ),
            }
      )
    );
    setEditingChord(null);
  };

  const handleDeleteChord = (secId: string, lineId: string, chordId: string) => {
    setSections((prev) =>
      prev.map((sec) =>
        sec.id !== secId
          ? sec
          : {
              ...sec,
              lines: sec.lines.map((ln) =>
                ln.id !== lineId
                  ? ln
                  : { ...ln, chords: ln.chords.filter((c) => c.id !== chordId) }
              ),
            }
      )
    );
    setEditingChord(null);
  };

  const handleInsertChord = () => {
    if (!insertTarget) return;
    const parsed = parseChordSymbol(insertTarget.symbol);
    if (!parsed) return;
    setSections((prev) =>
      prev.map((sec) =>
        sec.id !== insertTarget.secId
          ? sec
          : {
              ...sec,
              lines: sec.lines.map((ln) =>
                ln.id !== insertTarget.lineId
                  ? ln
                  : {
                      ...ln,
                      chords: [
                        ...ln.chords,
                        {
                          id: `ch_${Math.random().toString(36).slice(2, 9)}`,
                          offset: insertTarget.offset,
                          symbol: parsed.symbol,
                        },
                      ].sort((a, b) => a.offset - b.offset),
                    }
              ),
            }
      )
    );
    setInsertTarget(null);
  };

  const handleAddBarChord = () => {
    const parsed = parseChordSymbol(newBarChord);
    if (!parsed) return;
    setProgression((prev) => [
      ...prev,
      {
        id: `prg_${Math.random().toString(36).slice(2, 9)}`,
        bar: prev.length + 1,
        beat: 1,
        chord: parsed.symbol,
        durationBeats: timeSignature === '6/8' ? 3 : 4,
      },
    ]);
  };

  const handleCopyChordPro = async () => {
    const text = exportSectionsToChordPro(title || 'Untitled Worship Song', key, tempo, sections);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // Fallback: put inside raw text box
      setRawText(text);
      setActiveTab('raw');
    }
  };

  const handleSave = () => {
    const song: SongRecord = {
      id: initialSong?.id ?? `song_${Date.now()}`,
      title: title.trim() || 'Untitled Worship Song',
      artist: artist.trim(),
      key,
      tempo: Math.max(40, Math.min(220, tempo)),
      timeSignature,
      category: category.trim() || 'Worship',
      favorite: initialSong?.favorite ?? false,
      styleId,
      introMode: initialSong?.introMode ?? 'original',
      introVariationId: initialSong?.introVariationId,
      defaultIntroSection: initialSong?.defaultIntroSection ?? 'intro1',
      sections,
      progression,
      originalText: rawText,
      updatedAt: new Date().toISOString(),
    };
    onSave(song);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#13151c] border border-[#2a2f3e] rounded-xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#262a36] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {initialSong ? t.editor.titleEdit : t.editor.titleNew}
            </h2>
            <p className="text-xs text-[#9aa1b4]">
              {t.editor.formatDetected}: <span className="text-[#c5baff]">{detectedFormat}</span> ·{' '}
              <span className="font-mono-num">{chordCount}</span> {t.editor.chordsFound}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyChordPro}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#d5d9e6] bg-[#1a1d26] hover:bg-[#242836] border border-[#2a2f3e] rounded-md"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedNotice ? 'Copied' : t.editor.exportChordPro}</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md"
            >
              {t.editor.saveSong}
            </button>
            <button
              type="button"
              onClick={onCancel}
              aria-label={t.common.close}
              className="p-1.5 text-[#8d95ac] hover:text-white rounded-md hover:bg-[#202430]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Metadata row */}
        <div className="px-6 py-3 bg-[#0f1116] border-b border-[#222633] grid grid-cols-2 md:grid-cols-6 gap-3 shrink-0">
          <label className="col-span-2 flex flex-col gap-1 text-[11px] text-[#8d95ac]">
            <span>{t.editor.songTitle}</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Great Is Thy Faithfulness"
              className="bg-[#181b24] border border-[#262a36] rounded px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#7c5cff]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
            <span>{t.editor.artist}</span>
            <input
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="Composer / Team"
              className="bg-[#181b24] border border-[#262a36] rounded px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#7c5cff]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
            <span>{t.common.key}</span>
            <select
              value={key}
              onChange={(e) => setKey(e.target.value)}
              className="bg-[#181b24] border border-[#262a36] rounded px-2 py-1.5 text-xs text-white font-mono-num outline-none focus:border-[#7c5cff]"
            >
              {ALL_KEYS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
            <span>{t.common.tempo} (BPM)</span>
            <input
              type="number"
              min={40}
              max={220}
              value={tempo}
              onChange={(e) => setTempo(parseInt(e.target.value, 10) || 72)}
              className="bg-[#181b24] border border-[#262a36] rounded px-2.5 py-1.5 text-xs text-white font-mono-num outline-none focus:border-[#7c5cff]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#8d95ac]">
            <span>{t.editor.assignedStyle}</span>
            <select
              value={styleId}
              onChange={(e) => setStyleId(e.target.value)}
              className="bg-[#181b24] border border-[#262a36] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-[#7c5cff]"
            >
              {styles.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        </div>

        {/* Body split */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left: Smart Paste Importer */}
          <div className="w-full lg:w-[40%] border-b lg:border-b-0 lg:border-r border-[#262a36] flex flex-col p-4 gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#d5d9e6]">{t.editor.pasteLabel}</span>
              <div className="flex items-center gap-1.5">
                <select
                  value={timeSignature}
                  onChange={(e) => setTimeSignature(e.target.value)}
                  className="bg-[#181b24] border border-[#262a36] rounded px-2 py-1 text-[11px] text-[#d5d9e6] font-mono-num"
                >
                  <option value="4/4">4/4</option>
                  <option value="6/8">6/8</option>
                </select>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label={t.common.category}
                  placeholder={t.common.category}
                  className="w-28 bg-[#181b24] border border-[#262a36] rounded px-2 py-1 text-[11px] text-[#d5d9e6]"
                />
              </div>
            </div>
            <p className="text-[11px] text-[#8d95ac] leading-relaxed">{t.editor.pasteHint}</p>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              className="flex-1 min-h-[200px] w-full bg-[#0c0d11] border border-[#262a36] rounded-md p-3 font-mono text-xs text-[#e2e5ef] leading-relaxed outline-none focus:border-[#7c5cff] resize-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleParse}
                className="flex-1 py-2 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md transition-colors"
              >
                {t.editor.parseBtn}
              </button>
              <button
                type="button"
                onClick={() => handleTranspose(-1)}
                className="px-3 py-2 text-xs font-mono-num bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded-md"
              >
                {t.editor.transposeDown}
              </button>
              <button
                type="button"
                onClick={() => handleTranspose(1)}
                className="px-3 py-2 text-xs font-mono-num bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded-md"
              >
                {t.editor.transposeUp}
              </button>
            </div>
          </div>

          {/* Right: Live Anchor Editor & Progression */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="px-5 py-2.5 border-b border-[#222633] flex items-center justify-between gap-3 bg-[#101218]">
              <div className="flex items-center gap-1 bg-[#181b24] p-0.5 rounded-md border border-[#262a36]">
                <button
                  type="button"
                  onClick={() => setActiveTab('anchors')}
                  className={`px-3 py-1 text-xs font-medium rounded ${
                    activeTab === 'anchors' ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4]'
                  }`}
                >
                  {t.editor.anchorEditorTab}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('raw')}
                  className={`px-3 py-1 text-xs font-medium rounded ${
                    activeTab === 'raw' ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4]'
                  }`}
                >
                  {t.editor.originalTextTab}
                </button>
              </div>
              <span className="text-[11px] text-[#7f879e] hidden sm:inline">
                {t.editor.clickChordHint}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {activeTab === 'raw' ? (
                <pre className="font-mono text-xs text-[#c8cde0] whitespace-pre-wrap bg-[#0c0d11] p-4 rounded-md border border-[#262a36]">
                  {rawText}
                </pre>
              ) : (
                <>
                  {/* Inline chord edit popover */}
                  {editingChord && (
                    <div className="bg-[#1b1f2b] border border-[#7c5cff] rounded-md p-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[#c5baff] font-medium">Edit Chord:</span>
                      <input
                        value={editingChord.symbol}
                        onChange={(e) =>
                          setEditingChord({ ...editingChord, symbol: e.target.value })
                        }
                        className="w-24 bg-[#0f1116] border border-[#2f3548] rounded px-2 py-1 text-xs font-mono-num text-white"
                      />
                      <span className="text-[11px] text-[#8d95ac]">Char offset:</span>
                      <input
                        type="number"
                        min={0}
                        value={editingChord.offset}
                        onChange={(e) =>
                          setEditingChord({
                            ...editingChord,
                            offset: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                        className="w-16 bg-[#0f1116] border border-[#2f3548] rounded px-2 py-1 text-xs font-mono-num text-white"
                      />
                      <button
                        type="button"
                        onClick={handleUpdateChord}
                        className="px-3 py-1 text-xs font-medium bg-[#7c5cff] text-white rounded"
                      >
                        {t.common.save}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteChord(editingChord.secId, editingChord.lineId, editingChord.chordId)
                        }
                        className="px-2.5 py-1 text-xs text-rose-300 hover:text-rose-200 border border-rose-500/40 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingChord(null)}
                        className="px-2 py-1 text-xs text-[#9aa1b4]"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  )}

                  {insertTarget && (
                    <div className="bg-[#1b1f2b] border border-emerald-500/60 rounded-md p-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-emerald-300">
                        {t.editor.addChordAtOffset} {insertTarget.offset}:
                      </span>
                      <input
                        value={insertTarget.symbol}
                        onChange={(e) =>
                          setInsertTarget({ ...insertTarget, symbol: e.target.value })
                        }
                        placeholder={t.editor.addChordSymbol}
                        className="w-28 bg-[#0f1116] border border-[#2f3548] rounded px-2 py-1 text-xs font-mono-num text-white"
                      />
                      <button
                        type="button"
                        onClick={handleInsertChord}
                        className="px-3 py-1 text-xs font-medium bg-emerald-600 text-white rounded"
                      >
                        Insert
                      </button>
                      <button
                        type="button"
                        onClick={() => setInsertTarget(null)}
                        className="px-2 py-1 text-xs text-[#9aa1b4]"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  )}

                  {sections.map((sec) => (
                    <div key={sec.id} className="space-y-3">
                      <h4 className="text-xs font-semibold text-[#c5baff] uppercase tracking-wider border-b border-[#222633] pb-1">
                        {sec.label}
                      </h4>
                      {sec.lines.map((ln) => {
                        const sorted = [...ln.chords].sort((a, b) => a.offset - b.offset);
                        return (
                          <div key={ln.id} className="font-mono text-sm">
                            <div className="relative h-6 whitespace-pre">
                              {sorted.map((ch) => (
                                <button
                                  key={ch.id}
                                  type="button"
                                  onClick={() =>
                                    setEditingChord({
                                      secId: sec.id,
                                      lineId: ln.id,
                                      chordId: ch.id,
                                      symbol: ch.symbol,
                                      offset: ch.offset,
                                    })
                                  }
                                  style={{ left: `${ch.offset}ch` }}
                                  className="absolute top-0 text-xs font-semibold text-[#a491ff] hover:text-white hover:bg-[#7c5cff] px-1 -ml-1 rounded cursor-pointer transition-colors"
                                >
                                  {ch.symbol}
                                </button>
                              ))}
                            </div>
                            <div className="flex flex-wrap whitespace-pre text-[#e6e8f0]">
                              {ln.text.length === 0 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInsertTarget({
                                      secId: sec.id,
                                      lineId: ln.id,
                                      offset: sorted.length * 4,
                                      symbol: key,
                                    })
                                  }
                                  className="text-[11px] text-[#7f879e] hover:text-[#c5baff] underline"
                                >
                                  + Add chord on bar line
                                </button>
                              ) : (
                                ln.text.split('').map((char, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() =>
                                      setInsertTarget({
                                        secId: sec.id,
                                        lineId: ln.id,
                                        offset: idx,
                                        symbol: key,
                                      })
                                    }
                                    className="hover:bg-[#7c5cff]/35 cursor-pointer rounded-sm"
                                  >
                                    {char}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </>
              )}

              {/* Progression Builder for Auto / Hybrid ACMP */}
              <div className="pt-5 border-t border-[#222633] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#d5d9e6]">
                    {t.editor.progressionTitle}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      value={newBarChord}
                      onChange={(e) => setNewBarChord(e.target.value)}
                      placeholder="G/B"
                      className="w-20 bg-[#181b24] border border-[#262a36] rounded px-2 py-1 text-xs font-mono-num text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddBarChord}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#1f2433] hover:bg-[#2a3044] border border-[#32394f] text-[#e8eaf2] rounded"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t.editor.addBarChord}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {progression.map((slot, i) => (
                    <div
                      key={slot.id}
                      className="flex items-center gap-1.5 bg-[#181b24] border border-[#262a36] rounded px-2.5 py-1.5"
                    >
                      <span className="text-[10px] font-mono-num text-[#7f879e]">B{i + 1}</span>
                      <span className="text-xs font-mono-num font-semibold text-[#c5baff]">
                        {slot.chord}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setProgression((prev) => prev.filter((p) => p.id !== slot.id))
                        }
                        className="text-[#7f879e] hover:text-rose-300 ml-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
