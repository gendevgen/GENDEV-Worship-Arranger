import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileAudio,
  FileMusic,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AudioSettings,
  MidiDeviceInfo,
  SoundFontMeta,
  WorshipStyle,
  YamahaParseReport,
} from '../types/music';
import { parseYamahaStyBuffer, yamahaStyleAdapter } from '../engine/yamahaParser';
import { buildTestYamahaStyFixture } from '../engine/styFixture';
import { LoadedSf2Bank, parseSf2Buffer } from '../engine/sf2Engine';
import { StyleDiagnosticsModal } from './StyleDiagnosticsModal';
import { AppLocale, TranslationStrings } from '../i18n/translations';
import { emptyPattern } from '../data/defaults';

interface StyleSoundProps {
  t: TranslationStrings;
  locale: AppLocale;
  onChangeLocale: (loc: AppLocale) => void;
  styles: WorshipStyle[];
  activeStyleId: string;
  previewingStyleId: string | null;
  onSelectStyle: (id: string) => void;
  onPreviewStyle: (id: string) => void;
  onAddImportedStyle: (style: WorshipStyle) => void;
  onDeleteStyle: (id: string) => void;
  settings: AudioSettings;
  onChangeSettings: (patch: Partial<AudioSettings>) => void;
  midiDevices: MidiDeviceInfo[];
  midiSupported: boolean;
  onTestAudio: () => void;
  soundFonts: SoundFontMeta[];
  onAddSoundFont: (sf: SoundFontMeta) => void;
  onDeleteSoundFont: (id: string) => void;
  loadedSf2Banks: LoadedSf2Bank[];
  activeSf2Selection: { bankId: string; presetIndex: number } | null;
  onLoadSf2Bank: (bank: LoadedSf2Bank) => void;
  onSelectSf2Preset: (sel: { bankId: string; presetIndex: number } | null) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onResetFactory: () => void;
}

interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

export function StyleSound({
  t,
  locale,
  onChangeLocale,
  styles,
  activeStyleId,
  previewingStyleId,
  onSelectStyle,
  onPreviewStyle,
  onAddImportedStyle,
  onDeleteStyle,
  settings,
  onChangeSettings,
  midiDevices,
  midiSupported,
  onTestAudio,
  soundFonts,
  onAddSoundFont,
  onDeleteSoundFont,
  loadedSf2Banks,
  activeSf2Selection,
  onLoadSf2Bank,
  onSelectSf2Preset,
  onExportBackup,
  onImportBackup,
  onResetFactory,
}: StyleSoundProps) {
  const [selectedReport, setSelectedReport] = useState<YamahaParseReport | null>(null);
  const [diagnosticsStyle, setDiagnosticsStyle] = useState<WorshipStyle | null>(null);
  const [outputs, setOutputs] = useState<AudioOutputDevice[]>([]);
  const [sf2Error, setSf2Error] = useState<string | null>(null);
  const styInputRef = useRef<HTMLInputElement | null>(null);
  const sf2InputRef = useRef<HTMLInputElement | null>(null);
  const backupRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const audioOuts = devices
          .filter((d) => d.kind === 'audiooutput')
          .map((d, i) => ({
            deviceId: d.deviceId,
            label: d.label || `Audio Output ${i + 1}`,
          }));
        setOutputs(audioOuts);
      })
      .catch(() => setOutputs([]));
  }, []);

  const builtinStyles = styles.filter((s) => s.source === 'builtin');
  const importedStyles = styles.filter((s) => s.source === 'yamaha_sty');

  const importStyFromBuffer = (fileName: string, buffer: ArrayBuffer) => {
    const parsedModel = yamahaStyleAdapter.parse(fileName, buffer);
    const report = parsedModel.yamahaReport ?? parseYamahaStyBuffer(fileName, buffer);
    setSelectedReport(report);

    const newStyle: WorshipStyle = {
      id: parsedModel.id,
      name: parsedModel.name,
      category: 'Imported STY',
      tempo: parsedModel.tempoBpm,
      timeSignature: parsedModel.timeSignature,
      stepsPerBar: parsedModel.timeSignature === '6/8' ? 12 : 16,
      source: 'yamaha_sty',
      description: `${report.detectedSffVersion} · ${Object.keys(parsedModel.sections).length} sections · ${parsedModel.totalNotes} MIDI notes · ${report.hasCasmChunk ? 'CASM decoded' : 'Default rules'}.`,
      yamahaReport: report,
      parsedModel,
      sections: {
        intro1: emptyPattern(parsedModel.sections.intro1?.bars ?? 2),
        intro2: emptyPattern(parsedModel.sections.intro2?.bars ?? 2),
        intro3: emptyPattern(parsedModel.sections.intro3?.bars ?? 2),
        mainA: emptyPattern(parsedModel.sections.mainA?.bars ?? 1),
        mainB: emptyPattern(parsedModel.sections.mainB?.bars ?? 1),
        mainC: emptyPattern(parsedModel.sections.mainC?.bars ?? 1),
        mainD: emptyPattern(parsedModel.sections.mainD?.bars ?? 1),
        fill: emptyPattern(parsedModel.sections.fill?.bars ?? 1),
        break: emptyPattern(parsedModel.sections.break?.bars ?? 1),
        ending1: emptyPattern(parsedModel.sections.ending1?.bars ?? 1),
        ending2: emptyPattern(parsedModel.sections.ending2?.bars ?? 1),
        ending3: emptyPattern(parsedModel.sections.ending3?.bars ?? 1),
      },
    };
    onAddImportedStyle(newStyle);
    setDiagnosticsStyle(newStyle);
  };

  const handleStyFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    importStyFromBuffer(file.name, buffer);
    e.target.value = '';
  };

  const handleLoadSampleFixture = () => {
    const buffer = buildTestYamahaStyFixture();
    importStyFromBuffer('GENDEV_Test_Worship_SFF1.sty', buffer);
  };

  const handleSf2File = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSf2Error(null);
    try {
      const buffer = await file.arrayBuffer();
      const bank = parseSf2Buffer(file.name, buffer);
      onLoadSf2Bank(bank);
      const meta: SoundFontMeta = {
        id: bank.id,
        name: file.name,
        bankName: bank.bankName,
        presetCount: bank.presets.length,
        sizeBytes: file.size,
        presetSummary: `${bank.presets.length} presets · ${bank.samples.length} PCM samples`,
        loadedAt: new Date().toISOString(),
        status: 'loaded_pcm',
      };
      onAddSoundFont(meta);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setSf2Error(`${t.styles.sf2InvalidError} ${message}`);
    }
    e.target.value = '';
  };

  const handleBackupImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onImportBackup(reader.result);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0c0d11] px-6 py-7">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-white tracking-tight">
              {t.styles.title}
            </h1>
            <p className="text-sm text-[#9aa1b4] mt-1 max-w-2xl">{t.styles.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSampleFixture}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181b24] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileMusic className="w-3.5 h-3.5 text-[#a491ff]" />
              <span>Load SFF1 Test Fixture</span>
            </button>
            <input
              ref={styInputRef}
              type="file"
              accept=".sty,.prs,.sst,.bcs,.mid"
              onChange={handleStyFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => styInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t.styles.importSty}</span>
            </button>
          </div>
        </div>

        {/* Built-in Worship Styles Grid */}
        <section className="space-y-4">
          <h2 className="font-display text-base font-semibold text-white">
            {t.styles.builtinLibrary}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {builtinStyles.map((sty) => {
              const isSelected = sty.id === activeStyleId;
              const isPreview = sty.id === previewingStyleId;
              return (
                <div
                  key={sty.id}
                  className={`p-4 rounded-lg border transition-colors flex flex-col justify-between gap-4 bg-[#13151c] ${
                    isSelected ? 'border-[#7c5cff]' : 'border-[#262a36]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-white">{sty.name}</h3>
                      <span className="font-mono-num text-[11px] text-[#9aa1b4] whitespace-nowrap">
                        {sty.tempo} BPM · {sty.timeSignature}
                      </span>
                    </div>
                    <p className="text-xs text-[#8e96ad] mt-1.5 leading-relaxed">
                      {sty.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#202430]">
                    <button
                      type="button"
                      onClick={() => onPreviewStyle(sty.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                        isPreview
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-[#1a1d26] border-[#2a2f3e] text-[#d5d9e6] hover:bg-[#232735]'
                      }`}
                    >
                      {isPreview ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                      <span>{isPreview ? t.common.stop : t.common.preview}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectStyle(sty.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                        isSelected
                          ? 'bg-[#7c5cff]/20 text-[#c7bcff]'
                          : 'text-[#9aa1b4] hover:text-white hover:bg-[#1e222e]'
                      }`}
                    >
                      {isSelected ? t.common.assigned : 'Use Style'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Imported Yamaha .STY Files & Compatibility Report */}
        <section className="space-y-4 pt-2 border-t border-[#1e222e]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                {t.styles.importedLibrary}
              </h2>
              <p className="text-xs text-[#8e96ad] mt-0.5">{t.styles.importStyHint}</p>
            </div>
          </div>

          {importedStyles.length > 0 && (
            <div className="border border-[#262a36] rounded-lg divide-y divide-[#1f2330] bg-[#13151c]">
              {importedStyles.map((sty) => {
                const rep = sty.yamahaReport;
                return (
                  <div
                    key={sty.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileMusic className="w-4 h-4 text-[#a491ff] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{sty.name}</div>
                        <div className="text-xs text-[#8e96ad] font-mono-num">
                          {rep?.detectedSffVersion ?? 'Unknown'} · {rep?.trackCount ?? 0} tracks ·{' '}
                          {rep?.hasCasmChunk ? `CASM ${formatBytes(rep.casmSizeBytes)}` : 'No CASM'} ·{' '}
                          {rep?.compatibilityLevel ?? 'partial'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {sty.parsedModel && sty.parsedModel.totalNotes > 0 && (
                        <button
                          type="button"
                          onClick={() => onPreviewStyle(sty.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
                            previewingStyleId === sty.id
                              ? 'bg-emerald-600 border-emerald-500 text-white'
                              : 'bg-[#7c5cff] border-[#7c5cff] hover:bg-[#6d4cf5] text-white'
                          }`}
                        >
                          {previewingStyleId === sty.id ? (
                            <Square className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current" />
                          )}
                          <span>{previewingStyleId === sty.id ? t.common.stop : t.common.play}</span>
                        </button>
                      )}
                      {sty.parsedModel && (
                        <button
                          type="button"
                          onClick={() => onSelectStyle(sty.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                            activeStyleId === sty.id
                              ? 'bg-[#7c5cff]/20 border-[#7c5cff] text-[#c7bcff]'
                              : 'bg-[#1a1d26] border-[#2a2f3e] text-[#d5d9e6] hover:bg-[#232735]'
                          }`}
                        >
                          {activeStyleId === sty.id ? t.common.assigned : 'Use Style'}
                        </button>
                      )}
                      {rep && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedReport(rep);
                            if (sty.parsedModel) setDiagnosticsStyle(sty);
                          }}
                          className="px-3 py-1.5 text-xs bg-[#1a1d26] hover:bg-[#232735] border border-[#2a2f3e] text-[#d5d9e6] rounded"
                        >
                          CASM / Diagnostics
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteStyle(sty.id)}
                        className="p-1.5 text-[#8e96ad] hover:text-rose-300"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedReport && (
            <div className="bg-[#111319] border border-[#2a2f3e] rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {selectedReport.compatibilityLevel === 'unsupported' ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <h3 className="font-display text-sm font-semibold text-white">
                    {selectedReport.fileName} — {selectedReport.compatibilityLevel.toUpperCase()}
                  </h3>
                </div>
                <span className="font-mono-num text-xs text-[#9aa1b4]">
                  {formatBytes(selectedReport.fileSizeBytes)} · SMF Format {selectedReport.smfFormat} ·{' '}
                  {selectedReport.ticksPerQuarter} TPQ
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border-y border-[#1f2330] py-3">
                <div>
                  <span className="block text-[#7f879e]">SFF Format</span>
                  <span className="font-mono-num font-semibold text-white">
                    {selectedReport.detectedSffVersion}
                  </span>
                </div>
                <div>
                  <span className="block text-[#7f879e]">CASM / CSEG / CTAB</span>
                  <span className="font-mono-num font-semibold text-white">
                    {selectedReport.hasCasmChunk
                      ? `Yes (${selectedReport.csegCount} / ${selectedReport.ctabCount})`
                      : 'None'}
                  </span>
                </div>
                <div>
                  <span className="block text-[#7f879e]">Tempo / Meter</span>
                  <span className="font-mono-num font-semibold text-white">
                    {selectedReport.tempoBpm ? `${selectedReport.tempoBpm} BPM` : '—'} ·{' '}
                    {selectedReport.timeSignature ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[#7f879e]">MIDI Channels</span>
                  <span className="font-mono-num font-semibold text-white">
                    {selectedReport.channelsUsed.length > 0
                      ? selectedReport.channelsUsed.join(', ')
                      : '—'}
                  </span>
                </div>
              </div>

              {selectedReport.sections.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[#c8cde0]">Detected Section Markers</span>
                  <div className="flex flex-wrap gap-2 text-xs font-mono-num">
                    {selectedReport.sections.map((sec, i) => (
                      <span
                        key={`${sec.name}-${i}`}
                        className="px-2 py-1 rounded bg-[#181b24] border border-[#262a36] text-[#c5baff]"
                      >
                        {sec.name} (Bar {sec.barEstimate})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedReport.errors.length > 0 && (
                <div className="space-y-1 text-xs text-rose-300">
                  {selectedReport.errors.map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              )}

              {selectedReport.warnings.length > 0 && (
                <div className="space-y-1 text-xs text-amber-200/90">
                  {selectedReport.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Audio Output, MIDI Devices & FX */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#1e222e]">
          {/* Audio & MIDI Device Routing */}
          <div className="bg-[#13151c] border border-[#262a36] rounded-lg p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">
                {t.styles.audioMidiTitle}
              </h2>
              <button
                type="button"
                onClick={onTestAudio}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{t.styles.testAudioBtn}</span>
              </button>
            </div>

            <label className="block space-y-1.5 text-xs text-[#9aa1b4]">
              <span>{t.styles.audioOutput}</span>
              <select
                value={settings.outputDeviceId}
                onChange={(e) => onChangeSettings({ outputDeviceId: e.target.value })}
                className="w-full bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
              >
                <option value="">{t.styles.defaultOutput}</option>
                {outputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1.5 text-xs text-[#9aa1b4]">
              <span>{t.styles.midiInput}</span>
              {!midiSupported ? (
                <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded px-3 py-2">
                  {t.styles.midiUnavailable}
                </p>
              ) : midiDevices.length === 0 ? (
                <p className="text-xs text-[#8d95ac] bg-[#181b24] border border-[#262a36] rounded px-3 py-2">
                  {t.styles.noMidiDevices}
                </p>
              ) : (
                <select
                  value={settings.midiInputId}
                  onChange={(e) => onChangeSettings({ midiInputId: e.target.value })}
                  className="w-full bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
                >
                  <option value="">{t.common.none}</option>
                  {midiDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.manufacturer})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <label className="space-y-1.5 text-xs text-[#9aa1b4]">
                <span>{t.styles.velocityCurve}</span>
                <select
                  value={settings.velocityCurve}
                  onChange={(e) =>
                    onChangeSettings({
                      velocityCurve: e.target.value as AudioSettings['velocityCurve'],
                    })
                  }
                  className="w-full bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="soft">Soft</option>
                  <option value="normal">Normal</option>
                  <option value="hard">Hard</option>
                </select>
              </label>
              <label className="space-y-1.5 text-xs text-[#9aa1b4]">
                <span>{t.styles.autoResumeBars}</span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={settings.autoResumeBars}
                  onChange={(e) =>
                    onChangeSettings({ autoResumeBars: Math.max(1, parseInt(e.target.value, 10) || 4) })
                  }
                  className="w-full bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs font-mono-num text-white outline-none"
                />
              </label>
            </div>

            {/* FX Controls */}
            <div className="space-y-3 pt-2 border-t border-[#202430]">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9aa1b4]">{t.styles.reverb}</span>
                  <span className="font-mono-num text-white">{Math.round(settings.reverbSend * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.reverbSend}
                  onChange={(e) => onChangeSettings({ reverbSend: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9aa1b4]">{t.styles.chorus}</span>
                  <span className="font-mono-num text-white">{Math.round(settings.chorusSend * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.chorusSend}
                  onChange={(e) => onChangeSettings({ chorusSend: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>

          {/* Right: SoundFont Manager + Language + Offline Backup */}
          <div className="space-y-6">
            <div className="bg-[#13151c] border border-[#262a36] rounded-lg p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    {t.styles.soundfontTitle}
                  </h2>
                  <p className="text-xs text-[#8e96ad] mt-1 leading-relaxed">
                    {t.styles.soundfontSubtitle}
                  </p>
                </div>
                <input
                  ref={sf2InputRef}
                  type="file"
                  accept=".sf2,.sf3"
                  onChange={handleSf2File}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => sf2InputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1a1d26] hover:bg-[#242836] border border-[#2a2f3e] text-white rounded whitespace-nowrap shrink-0"
                >
                  <FileAudio className="w-3.5 h-3.5" />
                  <span>{t.styles.loadSf2}</span>
                </button>
              </div>

              {sf2Error && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-3 py-2">
                  {sf2Error}
                </div>
              )}

              {/* Live SF2 Preset Bank Selector */}
              {loadedSf2Banks.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#d5d9e6]">{t.styles.sf2ActivePreset}</span>
                    {activeSf2Selection && (
                      <button
                        type="button"
                        onClick={() => onSelectSf2Preset(null)}
                        className="text-[11px] text-[#a491ff] hover:text-white cursor-pointer"
                      >
                        {t.styles.sf2UseBuiltIn}
                      </button>
                    )}
                  </div>
                  <select
                    value={
                      activeSf2Selection
                        ? `${activeSf2Selection.bankId}::${activeSf2Selection.presetIndex}`
                        : ''
                    }
                    onChange={(e) => {
                      if (!e.target.value) {
                        onSelectSf2Preset(null);
                        return;
                      }
                      const [bankId, pIdxStr] = e.target.value.split('::');
                      onSelectSf2Preset({ bankId, presetIndex: parseInt(pIdxStr, 10) });
                    }}
                    className="w-full bg-[#1a1d26] border border-[#2a2f3e] rounded px-3 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
                  >
                    <option value="">{t.styles.sf2UseBuiltIn}</option>
                    {loadedSf2Banks.map((bank) => (
                      <optgroup key={bank.id} label={`${bank.bankName} (${bank.presets.length})`}>
                        {bank.presets.slice(0, 128).map((p) => (
                          <option key={`${bank.id}::${p.index}`} value={`${bank.id}::${p.index}`}>
                            {String(p.bank).padStart(3, '0')}:{String(p.program).padStart(3, '0')} — {p.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              )}

              {soundFonts.length > 0 && (
                <div className="divide-y divide-[#1f2330] border border-[#222633] rounded-md bg-[#0f1116]">
                  {soundFonts.map((sf) => (
                    <div key={sf.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">
                          {sf.bankName || sf.name}
                        </div>
                        <div className="text-[11px] text-[#8890a7] font-mono-num">
                          {formatBytes(sf.sizeBytes)} · {sf.presetSummary}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteSoundFont(sf.id)}
                        className="p-1 text-[#7f879e] hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#13151c] border border-[#262a36] rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    {t.common.language}
                  </h2>
                  <p className="text-xs text-[#8e96ad]">English & Bahasa Indonesia</p>
                </div>
                <div className="flex items-center gap-1 bg-[#1a1d26] border border-[#262a36] p-0.5 rounded-md">
                  <button
                    type="button"
                    onClick={() => onChangeLocale('en')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                      locale === 'en' ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4] hover:text-white'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLocale('id')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                      locale === 'id' ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4] hover:text-white'
                    }`}
                  >
                    Indonesia
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-[#202430] space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-[#d5d9e6]">{t.styles.backupTitle}</h3>
                  <p className="text-[11px] text-[#8e96ad] mt-0.5">{t.styles.backupSubtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={backupRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleBackupImport}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1a1d26] hover:bg-[#242836] border border-[#2a2f3e] text-[#d5d9e6] rounded"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.songs.exportBackup}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => backupRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1a1d26] hover:bg-[#242836] border border-[#2a2f3e] text-[#d5d9e6] rounded"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.songs.importBackup}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetFactory}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 hover:text-rose-200 border border-rose-500/30 rounded ml-auto"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.common.reset}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {diagnosticsStyle && (
        <StyleDiagnosticsModal
          style={diagnosticsStyle}
          isPlaying={previewingStyleId === diagnosticsStyle.id}
          onTogglePlay={() => onPreviewStyle(diagnosticsStyle.id)}
          onClose={() => setDiagnosticsStyle(null)}
        />
      )}
    </div>
  );
}
