import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import {
  AcmpMode,
  ArrangerRuntimeState,
  ArrangerSectionId,
  AudioSettings,
  ChordRecognitionMode,
  ChordTransitionTiming,
  IntroMode,
  MelodyInstrument,
  MelodyVariation,
  MidiDeviceInfo,
  NavTab,
  SongRecord,
  SoundFontMeta,
  WorshipStyle,
} from './types/music';
import { BUILTIN_STYLES, DEFAULT_AUDIO_SETTINGS, INITIAL_SONGS, createStarterVariations } from './data/defaults';
import {
  buildBackupPayload,
  loadAllStyles,
  loadAudioSettings,
  loadSongs,
  loadSoundFonts,
  loadVariations,
  saveAudioSettings,
  saveCustomStyles,
  saveSongs,
  saveSoundFonts,
  saveVariations,
} from './engine/storage';
import { audioEngine } from './engine/audioEngine';
import { clearSf2BankCache, LoadedSf2Bank } from './engine/sf2Engine';
import { midiManager } from './engine/midiEngine';
import { recognizeChordFromMidi, shouldUseFlats } from './engine/chordEngine';
import { AppLocale, loadLocale, saveLocale, TRANSLATIONS } from './i18n/translations';
import { PlayMode } from './components/PlayMode';
import { SongLibrary } from './components/SongLibrary';
import { StyleSound } from './components/StyleSound';
import { MelodyStudio } from './components/MelodyStudio';
import { LyricsChordEditor } from './components/LyricsChordEditor';

export default function App() {
  const [locale, setLocale] = useState<AppLocale>(() => loadLocale());
  const t = TRANSLATIONS[locale];

  const [activeTab, setActiveTab] = useState<NavTab>('play');
  const [songs, setSongs] = useState<SongRecord[]>(() => loadSongs());
  const [styles, setStyles] = useState<WorshipStyle[]>(() => loadAllStyles());
  const [variations, setVariations] = useState<MelodyVariation[]>(() => loadVariations());
  const [settings, setSettings] = useState<AudioSettings>(() => loadAudioSettings());
  const [soundFonts, setSoundFonts] = useState<SoundFontMeta[]>(() => loadSoundFonts());

  const [activeSongId, setActiveSongId] = useState<string | null>(() => loadSongs()[0]?.id ?? null);
  const [activeStyleId, setActiveStyleId] = useState<string>(() => {
    const firstSong = loadSongs()[0];
    return firstSong?.styleId ?? BUILTIN_STYLES[0].id;
  });

  const [audioReady, setAudioReady] = useState(false);
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [midiSupported] = useState(() => midiManager.isSupported());
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [sustainDown, setSustainDown] = useState(false);
  const [chordHistory, setChordHistory] = useState<string[]>([]);
  const [previewingStyleId, setPreviewingStyleId] = useState<string | null>(null);
  const [isHybridPlaying, setIsHybridPlaying] = useState(false);
  const [loadedSf2Banks, setLoadedSf2Banks] = useState<LoadedSf2Bank[]>([]);
  const [activeSf2Selection, setActiveSf2Selection] = useState<{ bankId: string; presetIndex: number } | null>(null);
  const [activeOts, setActiveOts] = useState<1 | 2 | 3 | 4>(1);

  const [editorState, setEditorState] = useState<{ open: boolean; song: SongRecord | null }>({
    open: false,
    song: null,
  });
  const [toast, setToast] = useState<string | null>(null);

  const [runtime, setRuntime] = useState<ArrangerRuntimeState>(() => {
    const firstSong = loadSongs()[0];
    return {
      isPlaying: false,
      syncStartArmed: false,
      syncStopArmed: false,
      acmpOn: true,
      autoFill: true,
      acmpMode: 'hybrid',
      transitionTiming: 'next_bar',
      chordMode: 'fingered',
      chordHold: true,
      emergencyHold: false,
      transpose: 0,
      tempo: firstSong?.tempo ?? 68,
      activeSection: 'mainA',
      queuedSection: null,
      currentChord: firstSong?.progression[0]?.chord ?? firstSong?.key ?? 'G',
      queuedChord: null,
      bassOverride: false,
      manualOverrideActive: false,
      currentBar: 1,
      currentBeat: 1,
      beatsPerBar: firstSong?.timeSignature === '6/8' ? 6 : 4,
      introMode: firstSong?.introMode ?? 'original',
      isHybridIntroActive: false,
    };
  });

  const activeSong = useMemo(
    () => songs.find((s) => s.id === activeSongId) ?? songs[0] ?? null,
    [songs, activeSongId]
  );

  const activeStyle = useMemo(
    () => styles.find((s) => s.id === activeStyleId) ?? BUILTIN_STYLES[0],
    [styles, activeStyleId]
  );

  const activeSf2Label = useMemo(() => {
    if (!activeSf2Selection) return null;
    const bank = loadedSf2Banks.find((b) => b.id === activeSf2Selection.bankId);
    const preset = bank?.presets.find((p) => p.index === activeSf2Selection.presetIndex);
    return preset ? preset.name : null;
  }, [loadedSf2Banks, activeSf2Selection]);

  // Refs for real-time callbacks (avoid stale closures in audio scheduler)
  const runtimeRef = useRef(runtime);
  const songRef = useRef(activeSong);
  const settingsRef = useRef(settings);
  const styleRef = useRef(activeStyle);
  const overrideBarsRef = useRef(0);
  const progIdxRef = useRef(0);
  const heldNotesRef = useRef<Set<number>>(new Set());
  const tapTimesRef = useRef<number[]>([]);

  runtimeRef.current = runtime;
  songRef.current = activeSong;
  settingsRef.current = settings;
  styleRef.current = activeStyle;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  // Persist offline data
  useEffect(() => { saveSongs(songs); }, [songs]);
  useEffect(() => { saveCustomStyles(styles); }, [styles]);
  useEffect(() => { saveVariations(variations); }, [variations]);
  useEffect(() => { saveAudioSettings(settings); audioEngine.applySettings(settings); }, [settings]);
  useEffect(() => { saveSoundFonts(soundFonts); }, [soundFonts]);
  useEffect(() => { saveLocale(locale); }, [locale]);

  // Keep engine synced with selected style/tempo/transpose/flags
  useEffect(() => {
    audioEngine.setStyle(activeStyle);
    audioEngine.setTempo(runtime.tempo);
    audioEngine.setTranspose(runtime.transpose);
    audioEngine.setAcmpOn(runtime.acmpOn);
    audioEngine.setAutoFill(runtime.autoFill);
  }, [activeStyle, runtime.tempo, runtime.transpose, runtime.acmpOn, runtime.autoFill]);

  // Wire Web Audio scheduler callbacks once
  useEffect(() => {
    audioEngine.bindCallbacks({
      onTick: (snap) => {
        setRuntime((prev) => ({
          ...prev,
          isPlaying: snap.isPlaying,
          activeSection: snap.section,
          queuedSection: snap.queuedSection,
          currentBar: snap.bar,
          currentBeat: snap.beat,
          beatsPerBar: snap.beatsPerBar,
          currentChord: snap.activeChord,
          queuedChord: snap.queuedChord,
        }));
      },
      onSectionComplete: (section) => {
        if (section === 'intro1' || section === 'intro2' || section === 'intro3') {
          setIsHybridPlaying(false);
          return 'mainA';
        }
        if (section === 'fill' || section === 'break') {
          return runtimeRef.current.queuedSection ?? 'mainA';
        }
        if (section === 'ending1' || section === 'ending2' || section === 'ending3') {
          setPreviewingStyleId(null);
          return 'stop';
        }
        return section;
      },
      onChordBoundary: (type) => {
        if (type !== 'bar') return;
        const rt = runtimeRef.current;
        const song = songRef.current;
        if (rt.emergencyHold) return;

        // Handle Auto Progression or Hybrid mode
        if ((rt.acmpMode === 'auto_progression' || rt.acmpMode === 'hybrid') && song && song.progression.length > 0) {
          if (rt.acmpMode === 'hybrid' && rt.manualOverrideActive) {
            overrideBarsRef.current += 1;
            if (overrideBarsRef.current >= settingsRef.current.autoResumeBars) {
              overrideBarsRef.current = 0;
              setRuntime((prev) => ({ ...prev, manualOverrideActive: false }));
            } else {
              return;
            }
          }
          const idx = progIdxRef.current % song.progression.length;
          const nextChord = song.progression[idx].chord;
          progIdxRef.current = (idx + 1) % song.progression.length;
          audioEngine.setChordImmediate(nextChord);
        }
      },
    });
  }, []);

  const ensureAudioReady = useCallback(async () => {
    await audioEngine.ensureContext();
    audioEngine.applySettings(settingsRef.current);
    setAudioReady(true);
  }, []);

  const applyChordChange = useCallback((symbol: string, isManual: boolean) => {
    const rt = runtimeRef.current;
    if (rt.emergencyHold && isManual) return;

    setChordHistory((prev) => {
      if (prev[0] === symbol) return prev;
      return [symbol, ...prev].slice(0, 8);
    });

    if (isManual && rt.acmpMode === 'hybrid') {
      overrideBarsRef.current = 0;
      setRuntime((prev) => ({ ...prev, manualOverrideActive: true }));
    }

    if (!rt.isPlaying || rt.transitionTiming === 'instant') {
      audioEngine.setChordImmediate(symbol);
      setRuntime((prev) => ({ ...prev, currentChord: symbol, queuedChord: null }));
    } else {
      audioEngine.queueChord(symbol);
      setRuntime((prev) => ({ ...prev, queuedChord: symbol }));
      if (rt.transitionTiming === 'next_beat') {
        // Apply promptly on next beat (~short delay aligned to tempo)
        const beatMs = Math.max(120, (60 / rt.tempo) * 1000 * 0.5);
        window.setTimeout(() => {
          audioEngine.setChordImmediate(symbol);
          setRuntime((prev) => ({ ...prev, currentChord: symbol, queuedChord: null }));
        }, beatMs);
      }
    }
  }, []);

  const handleStartStop = useCallback(async (overrideIntro?: ArrangerSectionId) => {
    await ensureAudioReady();
    if (runtimeRef.current.isPlaying && !overrideIntro) {
      audioEngine.stop();
      setPreviewingStyleId(null);
      setIsHybridPlaying(false);
      setRuntime((prev) => ({
        ...prev,
        isPlaying: false,
        queuedSection: null,
        isHybridIntroActive: false,
      }));
      return;
    }

    const startSection: ArrangerSectionId =
      overrideIntro ??
      (runtimeRef.current.introMode === 'original' || runtimeRef.current.introMode === 'hybrid'
        ? runtimeRef.current.activeSection
        : 'mainA');

    let hybridVar: MelodyVariation | null = null;
    if (
      startSection.startsWith('intro') &&
      (runtimeRef.current.introMode === 'hybrid' || runtimeRef.current.introMode === 'generated')
    ) {
      const targetId = songRef.current?.introVariationId;
      hybridVar = variations.find((v) => v.id === targetId) ?? variations[0] ?? null;
    }

    progIdxRef.current = 0;
    audioEngine.setStyle(styleRef.current);
    audioEngine.setTempo(runtimeRef.current.tempo);
    audioEngine.setChordImmediate(runtimeRef.current.currentChord);
    await audioEngine.start(startSection, hybridVar);
    setRuntime((prev) => ({
      ...prev,
      isPlaying: true,
      activeSection: startSection,
      syncStartArmed: false,
      isHybridIntroActive: hybridVar !== null,
    }));
  }, [ensureAudioReady, variations]);

  const handleLiveNoteOn = useCallback(async (midi: number, velocity = 0.85) => {
    await ensureAudioReady();
    const curve = settingsRef.current.velocityCurve;
    const adjustedVel = curve === 'soft' ? Math.pow(velocity, 0.7) : curve === 'hard' ? Math.pow(velocity, 1.45) : velocity;

    heldNotesRef.current.add(midi);
    setActiveNotes(new Set(heldNotesRef.current));

    const isAcmpZone = runtimeRef.current.acmpOn && midi < settingsRef.current.splitPointMidi;
    if (!isAcmpZone) {
      void audioEngine.playLiveNoteOn(midi, adjustedVel);
    }

    const leftHand = Array.from(heldNotesRef.current).filter(
      (n) => !runtimeRef.current.acmpOn || n < settingsRef.current.splitPointMidi
    );
    if (leftHand.length > 0) {
      const detected = recognizeChordFromMidi(
        leftHand,
        runtimeRef.current.chordMode,
        shouldUseFlats(songRef.current?.key ?? 'C')
      );
      if (detected) {
        applyChordChange(detected, true);
        if (runtimeRef.current.syncStartArmed && !runtimeRef.current.isPlaying) {
          void handleStartStop();
        }
      }
    }
  }, [ensureAudioReady, applyChordChange, handleStartStop]);

  const handleLiveNoteOff = useCallback((midi: number) => {
    heldNotesRef.current.delete(midi);
    setActiveNotes(new Set(heldNotesRef.current));
    audioEngine.playLiveNoteOff(midi);

    if (runtimeRef.current.syncStopArmed && runtimeRef.current.isPlaying && heldNotesRef.current.size === 0) {
      audioEngine.stop();
      setRuntime((prev) => ({ ...prev, isPlaying: false }));
    }
  }, []);

  // Web MIDI setup
  useEffect(() => {
    if (!midiSupported) return;
    void midiManager.init((devices) => setMidiDevices(devices)).then((devices) => {
      setMidiDevices(devices);
    });
  }, [midiSupported]);

  useEffect(() => {
    if (!settings.midiInputId) return;
    midiManager.bindInput(settings.midiInputId, {
      onNoteOn: (note, vel) => { void handleLiveNoteOn(note, vel / 127); },
      onNoteOff: (note) => handleLiveNoteOff(note),
      onSustain: (down) => setSustainDown(down),
      onPitchBend: () => {},
      onModulation: () => {},
    });
  }, [settings.midiInputId, handleLiveNoteOn, handleLiveNoteOff]);

  const handleTriggerChord = useCallback(async (symbol: string) => {
    await ensureAudioReady();
    applyChordChange(symbol, true);
    if (!runtimeRef.current.isPlaying) {
      await audioEngine.auditionChord(symbol, runtimeRef.current.transpose);
      if (runtimeRef.current.syncStartArmed) {
        await handleStartStop();
      }
    }
  }, [ensureAudioReady, applyChordChange, handleStartStop]);

  const handleSelectSongToPlay = useCallback((songId: string) => {
    const target = songs.find((s) => s.id === songId);
    if (!target) return;
    setActiveSongId(target.id);
    setActiveStyleId(target.styleId);
    progIdxRef.current = 0;
    const startChord = target.progression[0]?.chord ?? target.key;
    audioEngine.setChordImmediate(startChord);
    setRuntime((prev) => ({
      ...prev,
      tempo: target.tempo,
      transpose: 0,
      currentChord: startChord,
      queuedChord: null,
      introMode: target.introMode,
      beatsPerBar: target.timeSignature === '6/8' ? 6 : 4,
      manualOverrideActive: false,
    }));
    setActiveTab('play');
  }, [songs]);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const history = tapTimesRef.current.filter((t) => now - t < 2400);
    history.push(now);
    tapTimesRef.current = history;
    if (history.length >= 2) {
      const diffs = [];
      for (let i = 1; i < history.length; i += 1) {
        diffs.push(history[i] - history[i - 1]);
      }
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const bpm = Math.round(60000 / avg);
      if (bpm >= 40 && bpm <= 220) {
        setRuntime((prev) => ({ ...prev, tempo: bpm }));
      }
    }
  }, []);

  const handleChangeSettings = useCallback((patch: Partial<AudioSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.outputDeviceId !== undefined) {
        void audioEngine.setOutputDevice(patch.outputDeviceId);
      }
      return next;
    });
  }, []);

  const handleSelectOts = useCallback(async (id: 1 | 2 | 3 | 4) => {
    await ensureAudioReady();
    const map: Record<1 | 2 | 3 | 4, { voice: MelodyInstrument; reverb: number; chorus: number; melody: number; label: string }> = {
      1: { voice: 'Piano', reverb: 0.34, chorus: 0.16, melody: 0.9, label: 'OTS 1 · Grand Piano' },
      2: { voice: 'Electric Piano', reverb: 0.42, chorus: 0.32, melody: 0.92, label: 'OTS 2 · Warm EP' },
      3: { voice: 'Strings', reverb: 0.56, chorus: 0.44, melody: 0.85, label: 'OTS 3 · Strings' },
      4: { voice: 'Bells', reverb: 0.62, chorus: 0.38, melody: 0.88, label: 'OTS 4 · Worship Bells' },
    };
    const preset = map[id];
    setActiveOts(id);
    setActiveSf2Selection(null);
    audioEngine.setActiveSf2Preset(null, null);
    audioEngine.setLiveVoice(preset.voice);
    handleChangeSettings({
      reverbSend: preset.reverb,
      chorusSend: preset.chorus,
      melodyVolume: preset.melody,
    });
    showToast(preset.label);
  }, [ensureAudioReady, handleChangeSettings, showToast]);

  const handleLoadSf2Bank = useCallback((bank: LoadedSf2Bank) => {
    setLoadedSf2Banks((prev) => [bank, ...prev.filter((b) => b.id !== bank.id)]);
    if (bank.presets.length > 0) {
      const first = bank.presets[0];
      setActiveSf2Selection({ bankId: bank.id, presetIndex: first.index });
      audioEngine.setActiveSf2Preset(bank, first.index);
      showToast(
        locale === 'id'
          ? `SoundFont "${bank.bankName}" aktif (${bank.presets.length} preset)`
          : `Loaded SoundFont "${bank.bankName}" (${bank.presets.length} presets)`
      );
    }
  }, [locale, showToast]);

  const handleSelectSf2Preset = useCallback((sel: { bankId: string; presetIndex: number } | null) => {
    setActiveSf2Selection(sel);
    if (!sel) {
      audioEngine.setActiveSf2Preset(null, null);
      showToast(locale === 'id' ? 'Kembali ke synth worship bawaan' : 'Switched back to built-in synth');
      return;
    }
    const bank = loadedSf2Banks.find((b) => b.id === sel.bankId);
    if (bank) {
      audioEngine.setActiveSf2Preset(bank, sel.presetIndex);
      const preset = bank.presets.find((p) => p.index === sel.presetIndex);
      if (preset) showToast(`SF2: ${preset.name}`);
    }
  }, [loadedSf2Banks, locale, showToast]);

  const handleExportBackup = useCallback(() => {
    const payload = buildBackupPayload(songs, styles, variations, settings, soundFonts);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gendev-worship-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(locale === 'id' ? 'Cadangan JSON berhasil diunduh' : 'Backup JSON exported');
  }, [songs, styles, variations, settings, soundFonts, showToast, locale]);

  const handleImportBackup = useCallback((jsonText: string) => {
    try {
      const data = JSON.parse(jsonText);
      if (Array.isArray(data.songs)) setSongs(data.songs);
      if (Array.isArray(data.customStyles)) {
        setStyles([...BUILTIN_STYLES, ...data.customStyles]);
      }
      if (Array.isArray(data.variations)) setVariations(data.variations);
      if (data.settings) setSettings({ ...DEFAULT_AUDIO_SETTINGS, ...data.settings });
      if (Array.isArray(data.soundFonts)) setSoundFonts(data.soundFonts);
      showToast(locale === 'id' ? 'Data berhasil dipulihkan' : 'Backup restored successfully');
    } catch {
      showToast(locale === 'id' ? 'Format file JSON tidak valid' : 'Invalid JSON backup file');
    }
  }, [showToast, locale]);

  const handlePreviewStyle = useCallback(async (id: string) => {
    if (previewingStyleId === id && runtime.isPlaying) {
      audioEngine.stop();
      setPreviewingStyleId(null);
      setRuntime((prev) => ({ ...prev, isPlaying: false }));
      return;
    }
    const target = styles.find((s) => s.id === id);
    if (!target) return;
    if (target.source !== 'builtin' && (!target.parsedModel || target.parsedModel.totalNotes === 0)) {
      return;
    }
    await ensureAudioReady();
    setActiveStyleId(id);
    setPreviewingStyleId(id);
    audioEngine.setStyle(target);
    audioEngine.setTempo(target.tempo);
    audioEngine.setChordImmediate(runtimeRef.current.currentChord || 'C');
    const startSec: ArrangerSectionId = target.parsedModel
      ? (target.parsedModel.sections.mainB ? 'mainB' : target.parsedModel.sections.mainA ? 'mainA' : (Object.keys(target.parsedModel.sections)[0] as ArrangerSectionId) || 'mainA')
      : 'mainB';
    await audioEngine.start(startSec);
    setRuntime((prev) => ({ ...prev, isPlaying: true, tempo: target.tempo, activeSection: startSec }));
  }, [previewingStyleId, runtime.isPlaying, styles, ensureAudioReady]);

  const handlePreviewHybrid = useCallback(async (variation: MelodyVariation) => {
    await ensureAudioReady();
    setIsHybridPlaying(true);
    audioEngine.setStyle(activeStyle);
    audioEngine.setTempo(variation.tempo);
    audioEngine.setChordImmediate(variation.progression[0] ?? variation.key);
    await audioEngine.start('intro1', variation);
    setRuntime((prev) => ({ ...prev, isPlaying: true, activeSection: 'intro1', tempo: variation.tempo }));
  }, [ensureAudioReady, activeStyle]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0c0d11] text-[#e8eaf2]">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 px-5 border-b border-[#222633] bg-[#0f1116] flex items-center justify-between gap-8">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('play')}
          className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          GENDEV Worship Arranger
        </button>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {([
            ['play', t.nav.play],
            ['songs', t.nav.songs],
            ['styles', t.nav.styles],
            ['melody', t.nav.melody],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === id
                  ? 'text-white'
                  : 'text-[#8e96ad] hover:text-[#dce0ed]'
              }`}
            >
              {label}
              {activeTab === id && (
                <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#7c5cff]" />
              )}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => {
              void ensureAudioReady().then(() => {
                void audioEngine.auditionAudioTest();
                showToast(locale === 'id' ? 'Mesin audio aktif' : 'Audio engine ready');
              });
            }}
            className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              audioReady
                ? 'bg-[#1b1f2c] text-[#d6ceff] border border-[#3a3f57] hover:bg-[#232838]'
                : 'bg-[#7c5cff] hover:bg-[#6d4cf5] text-white'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{audioReady ? t.nav.audioReady : t.nav.enableAudio}</span>
          </button>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'play' && (
          <PlayMode
            t={t}
            song={activeSong}
            style={activeStyle}
            allStyles={styles}
            variations={variations}
            runtime={runtime}
            settings={settings}
            activeNotes={activeNotes}
            chordHistory={chordHistory}
            sustainDown={sustainDown}
            onStartStop={() => { void handleStartStop(); }}
            onToggleSyncStart={() =>
              setRuntime((prev) => ({ ...prev, syncStartArmed: !prev.syncStartArmed }))
            }
            onToggleSyncStop={() =>
              setRuntime((prev) => ({ ...prev, syncStopArmed: !prev.syncStopArmed }))
            }
            onToggleAcmp={() =>
              setRuntime((prev) => ({ ...prev, acmpOn: !prev.acmpOn }))
            }
            onToggleAutoFill={() =>
              setRuntime((prev) => ({ ...prev, autoFill: !prev.autoFill }))
            }
            onToggleHold={() =>
              setRuntime((prev) => ({ ...prev, chordHold: !prev.chordHold }))
            }
            onToggleEmergencyHold={() =>
              setRuntime((prev) => ({ ...prev, emergencyHold: !prev.emergencyHold }))
            }
            onSelectSection={(sec) => {
              if (!runtime.isPlaying && sec.startsWith('intro')) {
                void handleStartStop(sec);
                return;
              }
              audioEngine.queueSection(sec);
              setRuntime((prev) => ({
                ...prev,
                activeSection: !prev.isPlaying || sec === 'fill' || sec === 'break' ? sec : prev.activeSection,
                queuedSection: prev.isPlaying && sec !== 'fill' && sec !== 'break' ? sec : null,
              }));
            }}
            onChangeAcmpMode={(acmpMode: AcmpMode) =>
              setRuntime((prev) => ({ ...prev, acmpMode, manualOverrideActive: false }))
            }
            onChangeTransition={(transitionTiming: ChordTransitionTiming) =>
              setRuntime((prev) => ({ ...prev, transitionTiming }))
            }
            onChangeIntroMode={(introMode: IntroMode) => {
              setRuntime((prev) => ({ ...prev, introMode }));
              if (activeSong) {
                setSongs((prev) =>
                  prev.map((s) => (s.id === activeSong.id ? { ...s, introMode } : s))
                );
              }
            }}
            onChangeIntroVariation={(variationId) => {
              if (!activeSong) return;
              setSongs((prev) =>
                prev.map((s) => (s.id === activeSong.id ? { ...s, introVariationId: variationId } : s))
              );
            }}
            onChangeStyle={(styleId) => {
              setActiveStyleId(styleId);
              const found = styles.find((s) => s.id === styleId);
              if (found && activeSong) {
                setSongs((prev) =>
                  prev.map((s) => (s.id === activeSong.id ? { ...s, styleId } : s))
                );
              }
            }}
            onChangeTempo={(bpm) =>
              setRuntime((prev) => ({ ...prev, tempo: Math.max(40, Math.min(220, bpm)) }))
            }
            onChangeTranspose={(semi) =>
              setRuntime((prev) => ({ ...prev, transpose: Math.max(-12, Math.min(12, semi)) }))
            }
            onTapTempo={handleTapTempo}
            onChangeSettings={handleChangeSettings}
            onChangeChordMode={(chordMode: ChordRecognitionMode) =>
              setRuntime((prev) => ({ ...prev, chordMode }))
            }
            onLiveNoteOn={(m, v) => { void handleLiveNoteOn(m, v); }}
            onLiveNoteOff={handleLiveNoteOff}
            onTriggerChord={(sym) => { void handleTriggerChord(sym); }}
            onClearHold={() => {
              heldNotesRef.current.clear();
              setActiveNotes(new Set());
              setRuntime((prev) => ({ ...prev, emergencyHold: false, manualOverrideActive: false }));
            }}
            onOpenEditor={() => setEditorState({ open: true, song: activeSong })}
            activeOts={activeOts}
            onSelectOts={(id) => { void handleSelectOts(id); }}
            activeSf2Label={activeSf2Label}
          />
        )}

        {activeTab === 'songs' && (
          <SongLibrary
            t={t}
            songs={songs}
            styles={styles}
            activeSongId={activeSongId}
            onSelectPlay={handleSelectSongToPlay}
            onCreateSong={() => setEditorState({ open: true, song: null })}
            onEditSong={(song) => setEditorState({ open: true, song })}
            onDuplicateSong={(song) => {
              const dup: SongRecord = {
                ...song,
                id: `song_${Date.now()}`,
                title: `${song.title} (Copy)`,
                updatedAt: new Date().toISOString(),
              };
              setSongs((prev) => [dup, ...prev]);
              showToast(locale === 'id' ? 'Lagu diduplikasi' : 'Song duplicated');
            }}
            onToggleFavorite={(id) =>
              setSongs((prev) =>
                prev.map((s) => (s.id === id ? { ...s, favorite: !s.favorite } : s))
              )
            }
            onDeleteSong={(id) => {
              setSongs((prev) => {
                const next = prev.filter((s) => s.id !== id);
                if (activeSongId === id) setActiveSongId(next[0]?.id ?? null);
                return next;
              });
            }}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}

        {activeTab === 'styles' && (
          <StyleSound
            t={t}
            locale={locale}
            onChangeLocale={(loc) => {
              setLocale(loc);
              showToast(loc === 'id' ? 'Bahasa diubah ke Indonesia' : 'Language switched to English');
            }}
            styles={styles}
            activeStyleId={activeStyleId}
            previewingStyleId={previewingStyleId}
            onSelectStyle={(id) => {
              setActiveStyleId(id);
              const found = styles.find((s) => s.id === id);
              if (found) setRuntime((prev) => ({ ...prev, tempo: found.tempo }));
              showToast(locale === 'id' ? 'Style aktif diperbarui' : 'Active style updated');
            }}
            onPreviewStyle={(id) => { void handlePreviewStyle(id); }}
            onAddImportedStyle={(sty) => {
              setStyles((prev) => [...prev, sty]);
              showToast(locale === 'id' ? 'Laporan .STY selesai diperiksa' : '.STY file inspected');
            }}
            onDeleteStyle={(id) => setStyles((prev) => prev.filter((s) => s.id !== id))}
            settings={settings}
            onChangeSettings={handleChangeSettings}
            midiDevices={midiDevices}
            midiSupported={midiSupported}
            onTestAudio={() => {
              void ensureAudioReady().then(() => audioEngine.auditionAudioTest());
            }}
            soundFonts={soundFonts}
            onAddSoundFont={(sf) => setSoundFonts((prev) => [sf, ...prev.filter((item) => item.id !== sf.id)])}
            onDeleteSoundFont={(id) => {
              clearSf2BankCache(id);
              setSoundFonts((prev) => prev.filter((s) => s.id !== id));
              setLoadedSf2Banks((prev) => prev.filter((b) => b.id !== id));
              if (activeSf2Selection?.bankId === id) {
                setActiveSf2Selection(null);
                audioEngine.setActiveSf2Preset(null, null);
              }
            }}
            loadedSf2Banks={loadedSf2Banks}
            activeSf2Selection={activeSf2Selection}
            onLoadSf2Bank={handleLoadSf2Bank}
            onSelectSf2Preset={handleSelectSf2Preset}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetFactory={() => {
              audioEngine.stop();
              audioEngine.setActiveSf2Preset(null, null);
              loadedSf2Banks.forEach((b) => clearSf2BankCache(b.id));
              setLoadedSf2Banks([]);
              setActiveSf2Selection(null);
              setSongs(INITIAL_SONGS);
              setStyles(BUILTIN_STYLES);
              setVariations(createStarterVariations());
              setSettings(DEFAULT_AUDIO_SETTINGS);
              setSoundFonts([]);
              setActiveSongId(INITIAL_SONGS[0].id);
              setActiveStyleId(BUILTIN_STYLES[0].id);
              showToast(locale === 'id' ? 'Pengaturan dikembalikan ke awal' : 'Workspace reset to defaults');
            }}
          />
        )}

        {activeTab === 'melody' && (
          <MelodyStudio
            t={t}
            variations={variations}
            activeSong={activeSong}
            activeStyle={activeStyle}
            onAddVariation={(v) => {
              setVariations((prev) => [v, ...prev]);
              showToast(locale === 'id' ? 'Variasi melodi tersimpan' : 'Melody variation saved');
            }}
            onUpdateVariation={(v) =>
              setVariations((prev) => prev.map((item) => (item.id === v.id ? v : item)))
            }
            onDeleteVariation={(id) => setVariations((prev) => prev.filter((v) => v.id !== id))}
            onAssignToSong={(variationId) => {
              if (!activeSong) return;
              setSongs((prev) =>
                prev.map((s) =>
                  s.id === activeSong.id
                    ? { ...s, introVariationId: variationId, introMode: 'hybrid' }
                    : s
                )
              );
              setRuntime((prev) => ({ ...prev, introMode: 'hybrid' }));
              showToast(
                locale === 'id'
                  ? `Intro dipasang ke "${activeSong.title}"`
                  : `Assigned intro to "${activeSong.title}"`
              );
            }}
            onPreviewHybrid={(v) => { void handlePreviewHybrid(v); }}
            isHybridPlaying={isHybridPlaying}
            onStopHybrid={() => {
              audioEngine.stop();
              setIsHybridPlaying(false);
              setRuntime((prev) => ({ ...prev, isPlaying: false }));
            }}
          />
        )}
      </main>

      {/* Subtle bilingual footer action strip (quiet, no fake telemetry) */}
      <footer className="h-8 shrink-0 px-5 border-t border-[#1b1e28] bg-[#0f1116] flex items-center justify-between text-[11px] text-[#7f879e]">
        <span>
          {activeSong ? `${activeSong.title} · ${activeStyle.name}` : 'GENDEV Worship Arranger'}
        </span>
        <div className="flex items-center gap-3">
          <span>{t.common.language}:</span>
          <button
            type="button"
            onClick={() => setLocale('en')}
            className={`cursor-pointer transition-colors ${locale === 'en' ? 'text-white font-semibold' : 'hover:text-white'}`}
          >
            EN
          </button>
          <span aria-hidden="true">/</span>
          <button
            type="button"
            onClick={() => setLocale('id')}
            className={`cursor-pointer transition-colors ${locale === 'id' ? 'text-white font-semibold' : 'hover:text-white'}`}
          >
            ID
          </button>
        </div>
      </footer>

      {/* Smart Lyrics & Chord Editor Modal */}
      {editorState.open && (
        <LyricsChordEditor
          t={t}
          initialSong={editorState.song}
          styles={styles}
          onSave={(saved) => {
            setSongs((prev) => {
              const exists = prev.some((s) => s.id === saved.id);
              return exists ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev];
            });
            setActiveSongId(saved.id);
            setActiveStyleId(saved.styleId);
            setRuntime((prev) => ({
              ...prev,
              tempo: saved.tempo,
              currentChord: saved.progression[0]?.chord ?? saved.key,
              beatsPerBar: saved.timeSignature === '6/8' ? 6 : 4,
            }));
            setEditorState({ open: false, song: null });
            showToast(locale === 'id' ? 'Lagu disimpan' : 'Song saved');
          }}
          onCancel={() => setEditorState({ open: false, song: null })}
        />
      )}

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div className="fixed bottom-12 right-5 z-50 bg-[#1e2230] border border-[#7c5cff]/60 text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
