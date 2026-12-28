import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { WorshipStyle } from '../types/music';
import { midiToNoteName } from '../engine/chordEngine';
import { convertStyleNote } from '../engine/chordConversion';
import { createDefaultCasmRule } from '../engine/styleAdapter';
import { audioEngine } from '../engine/audioEngine';

interface StyleDiagnosticsModalProps {
  style: WorshipStyle;
  isPlaying: boolean;
  onTogglePlay: (chord: string) => void;
  onClose: () => void;
}

const SIM_CHORDS = ['C', 'G', 'Am', 'F', 'G/B', 'Dm7', 'Em7', 'Asus4', 'E7'];

export function StyleDiagnosticsModal({
  style,
  isPlaying,
  onTogglePlay,
  onClose,
}: StyleDiagnosticsModalProps) {
  const model = style.parsedModel;
  const report = style.yamahaReport;

  const [simChord, setSimChord] = useState('Am');
  const [mutedSet, setMutedSet] = useState<Set<number>>(new Set());
  const [soloCh, setSoloCh] = useState<number | null>(null);
  const [activeSecTab, setActiveSecTab] = useState<string>(
    model ? Object.keys(model.sections)[0] ?? 'mainA' : 'mainA'
  );

  const activeSection = useMemo(() => {
    if (!model) return null;
    const keys = Object.keys(model.sections) as Array<keyof typeof model.sections>;
    return model.sections[activeSecTab as keyof typeof model.sections] ?? model.sections[keys[0]];
  }, [model, activeSecTab]);

  const toggleMute = (ch: number) => {
    const next = new Set(mutedSet);
    if (next.has(ch)) next.delete(ch);
    else next.add(ch);
    setMutedSet(next);
    audioEngine.setChannelMuteState(next, soloCh);
  };

  const toggleSolo = (ch: number) => {
    const nextSolo = soloCh === ch ? null : ch;
    setSoloCh(nextSolo);
    audioEngine.setChannelMuteState(mutedSet, nextSolo);
  };

  const handleExportReport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      styleName: style.name,
      format: model?.format ?? style.source,
      ticksPerQuarter: model?.ticksPerQuarter,
      tempoBpm: model?.tempoBpm,
      timeSignature: model?.timeSignature,
      totalNotes: model?.totalNotes,
      sysexCount: model?.sysexCount,
      report,
      tracks: model?.tracks,
      casmRules: model?.defaultRules,
      sectionsSummary: model
        ? Object.entries(model.sections).map(([k, v]) => ({
            id: k,
            originalName: v?.originalName,
            bars: v?.bars,
            noteCount: v?.notes.length ?? 0,
            controlCount: v?.controls.length ?? 0,
          }))
        : [],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${style.name.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}-diagnostics.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!model || !report) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#13151c] border border-[#2a2f3e] rounded-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#262a36] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {report.compatibilityLevel === 'unsupported' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white truncate">
                {style.name} — Style Analyzer & CASM Diagnostics
              </h2>
              <p className="text-xs text-[#9aa1b4] font-mono-num">
                {report.detectedSffVersion} · {report.ticksPerQuarter} TPQ · {model.tempoBpm} BPM ·{' '}
                {model.timeSignature} · {model.totalNotes} MIDI notes · {report.hasCasmChunk ? `${report.csegCount} CSEG / ${report.ctabCount} Ctab` : 'No CASM'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTogglePlay(simChord)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                isPlaying ? 'bg-emerald-600 text-white' : 'bg-[#7c5cff] hover:bg-[#6d4cf5] text-white'
              }`}
            >
              {isPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              <span>{isPlaying ? 'Stop' : `Audition (${simChord})`}</span>
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioEngine.setChannelMuteState(new Set(), null);
                onClose();
              }}
              aria-label="Close"
              className="p-1.5 text-[#8d95ac] hover:text-white hover:bg-[#202430] rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Section tabs */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#d5d9e6]">Parsed Sections</span>
              <span className="text-[11px] font-mono-num text-[#8d95ac]">
                {Object.keys(model.sections).length} active sections · {model.sysexCount} SysEx msgs
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(model.sections).map(([secKey, sec]) => (
                <button
                  key={secKey}
                  type="button"
                  onClick={() => setActiveSecTab(secKey)}
                  className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                    activeSecTab === secKey
                      ? 'bg-[#7c5cff] border-[#7c5cff] text-white'
                      : 'bg-[#181b24] border-[#262a36] text-[#c8cde0] hover:bg-[#212531]'
                  }`}
                >
                  {sec?.originalName ?? secKey} ({sec?.bars ?? 0}b · {sec?.notes.length ?? 0}n)
                </button>
              ))}
            </div>
          </div>

          {/* Per-Track CASM Rules & Solo/Mute Mixer Table */}
          <div className="border border-[#262a36] rounded-lg overflow-hidden bg-[#101218]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#262a36] text-[11px] text-[#8d95ac] bg-[#141720]">
                    <th className="py-2.5 px-3">Ch</th>
                    <th className="py-2.5 px-3">Track / Role</th>
                    <th className="py-2.5 px-3 text-right">Notes</th>
                    <th className="py-2.5 px-3">Prog</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3">NTR</th>
                    <th className="py-2.5 px-3">NTT</th>
                    <th className="py-2.5 px-3">RTR</th>
                    <th className="py-2.5 px-3">Note Limits</th>
                    <th className="py-2.5 px-3 text-right">Audition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1d212d] font-mono-num">
                  {model.tracks.map((tr) => {
                    const rule =
                      activeSection?.channelRules[tr.channel] ??
                      model.defaultRules[tr.channel] ??
                      createDefaultCasmRule(tr.channel);
                    const isMuted = mutedSet.has(tr.channel);
                    const isSolo = soloCh === tr.channel;
                    return (
                      <tr key={tr.channel} className="hover:bg-[#181b25]">
                        <td className="py-2.5 px-3 text-[#9aa1b4]">{tr.channel + 1}</td>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="text-white font-medium">{rule.name}</div>
                          <div className="text-[11px] text-[#7f879e]">
                            {rule.role} · {rule.rawTableType}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#d5d9e6]">{tr.noteCount}</td>
                        <td className="py-2.5 px-3 text-[#9aa1b4]">#{tr.program}</td>
                        <td className="py-2.5 px-3 text-[#c5baff]">
                          {rule.sourceRootName} {rule.sourceChordName}
                        </td>
                        <td className="py-2.5 px-3 text-[#e2e5ef]">{rule.ntr}</td>
                        <td className="py-2.5 px-3 text-[#e2e5ef]">
                          {rule.ntt}
                          {rule.bassOn ? ' (+Bass)' : ''}
                        </td>
                        <td className="py-2.5 px-3 text-[#9aa1b4]">{rule.rtr}</td>
                        <td className="py-2.5 px-3 text-[#9aa1b4]">
                          {midiToNoteName(rule.noteLimitLow)}–{midiToNoteName(rule.noteLimitHigh)} (HK {rule.highKeyName})
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => toggleMute(tr.channel)}
                              className={`p-1 rounded border text-[10px] ${
                                isMuted
                                  ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                                  : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
                              }`}
                              title="Mute track"
                            >
                              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleSolo(tr.channel)}
                              className={`px-2 py-0.5 rounded border text-[10px] font-sans font-semibold ${
                                isSolo
                                  ? 'bg-amber-500 border-amber-400 text-[#0c0d11]'
                                  : 'bg-[#1a1d26] border-[#262a36] text-[#9aa1b4] hover:text-white'
                              }`}
                              title="Solo track"
                            >
                              S
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live NTR / NTT / RTR Chord Conversion Simulator */}
          <div className="bg-[#101218] border border-[#262a36] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  Chord Conversion Simulator (NTR / NTT / Note Limit)
                </h3>
                <p className="text-xs text-[#8d95ac]">
                  Select a target chord to inspect how recorded source notes convert per channel in real time.
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {SIM_CHORDS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => {
                      setSimChord(ch);
                      audioEngine.setChordImmediate(ch);
                    }}
                    className={`px-2.5 py-1 text-xs font-mono-num rounded border transition-colors ${
                      simChord === ch
                        ? 'bg-[#7c5cff] border-[#7c5cff] text-white'
                        : 'bg-[#181b24] border-[#262a36] text-[#c8cde0] hover:bg-[#232735]'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>

            {activeSection && activeSection.notes.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {model.tracks.map((tr) => {
                  const rule =
                    activeSection.channelRules[tr.channel] ??
                    model.defaultRules[tr.channel] ??
                    createDefaultCasmRule(tr.channel);
                  const sampleNotes = Array.from(
                    new Set(
                      activeSection.notes
                        .filter((n) => n.channel === tr.channel)
                        .slice(0, 6)
                        .map((n) => n.midiNote)
                    )
                  ).slice(0, 4);

                  if (sampleNotes.length === 0) return null;

                  return (
                    <div key={tr.channel} className="bg-[#151821] border border-[#232734] rounded p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          Ch {tr.channel + 1} · {rule.name}
                        </span>
                        <span className="text-[10px] font-mono-num text-[#9aa1b4]">{rule.ntr}</span>
                      </div>
                      <div className="space-y-1 text-[11px] font-mono-num">
                        {sampleNotes.map((src) => {
                          const conv = convertStyleNote(src, rule, simChord, 0);
                          return (
                            <div key={src} className="flex items-center justify-between text-[#c8cde0]">
                              <span>
                                {midiToNoteName(src)} →{' '}
                                <strong className="text-[#b4a4ff]">{midiToNoteName(conv.midiNote)}</strong>
                              </span>
                              <span className="text-[10px] text-[#7f879e]">{conv.reason}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Warnings & Errors */}
          {(report.errors.length > 0 || report.warnings.length > 0) && (
            <div className="space-y-2 text-xs">
              {report.errors.map((e, i) => (
                <div key={`e-${i}`} className="text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-3 py-2">
                  {e}
                </div>
              ))}
              {report.warnings.map((w, i) => (
                <div key={`w-${i}`} className="text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded px-3 py-2">
                  {w}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
