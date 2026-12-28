export type AppLocale = 'en' | 'id';

const STORAGE_KEY = 'gendev_worship_locale_v1';

export function loadLocale(): AppLocale {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'id' || val === 'en') return val;
  } catch {
    // ignore storage errors
  }
  // Respect browser preference if Indonesian, otherwise default to English
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('id')) {
    return 'id';
  }
  return 'en';
}

export function saveLocale(locale: AppLocale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // ignore
  }
}

export interface TranslationStrings {
  nav: {
    play: string;
    songs: string;
    styles: string;
    melody: string;
    audioReady: string;
    enableAudio: string;
  };
  common: {
    save: string;
    cancel: string;
    delete: string;
    duplicate: string;
    edit: string;
    export: string;
    import: string;
    preview: string;
    stop: string;
    play: string;
    search: string;
    key: string;
    tempo: string;
    style: string;
    category: string;
    all: string;
    favorites: string;
    language: string;
    reset: string;
    close: string;
    bars: string;
    beat: string;
    bar: string;
    none: string;
    assigned: string;
  };
  play: {
    activeChord: string;
    nextChord: string;
    sections: string;
    autoScroll: string;
    cuePrev: string;
    cueNext: string;
    start: string;
    stop: string;
    syncStart: string;
    syncStop: string;
    acmpOn: string;
    acmpOff: string;
    autoFill: string;
    hold: string;
    emergencyHold: string;
    tapTempo: string;
    transpose: string;
    acmpMode: string;
    modes: {
      manual: string;
      smart_hold: string;
      auto_progression: string;
      hybrid: string;
    };
    transition: string;
    timings: {
      instant: string;
      next_beat: string;
      next_bar: string;
    };
    introSource: string;
    introModes: {
      original: string;
      generated: string;
      hybrid: string;
    };
    mixerTitle: string;
    master: string;
    drums: string;
    bass: string;
    accomp: string;
    melody: string;
    keyboardToggle: string;
    chordHistory: string;
    manualOverrideNote: string;
    noLyricsTitle: string;
    noLyricsBody: string;
    openEditor: string;
    fontSize: string;
    otsTitle: string;
    outputMeter: string;
  };
  keyboard: {
    title: string;
    mode: string;
    singleFinger: string;
    fingered: string;
    fingeredBass: string;
    splitNote: string;
    quickChords: string;
    midiHint: string;
    sustainOn: string;
    clearHold: string;
    computerKeysHint: string;
  };
  songs: {
    title: string;
    subtitle: string;
    newSong: string;
    importBackup: string;
    exportBackup: string;
    searchPlaceholder: string;
    sortTitle: string;
    sortTempo: string;
    sortUpdated: string;
    loadToPlay: string;
    emptyTitle: string;
    emptyBody: string;
    colTitle: string;
    colKey: string;
    colTempo: string;
    colStyle: string;
    colCategory: string;
    colActions: string;
  };
  editor: {
    titleNew: string;
    titleEdit: string;
    songTitle: string;
    artist: string;
    meter: string;
    assignedStyle: string;
    pasteLabel: string;
    pasteHint: string;
    parseBtn: string;
    formatDetected: string;
    chordsFound: string;
    previewTitle: string;
    progressionTitle: string;
    addBarChord: string;
    transposeUp: string;
    transposeDown: string;
    clickChordHint: string;
    exportChordPro: string;
    saveSong: string;
    originalTextTab: string;
    anchorEditorTab: string;
    addChordSymbol: string;
    addChordAtOffset: string;
  };
  styles: {
    title: string;
    subtitle: string;
    importSty: string;
    importStyHint: string;
    builtinLibrary: string;
    importedLibrary: string;
    compatibilityReport: string;
    soundfontTitle: string;
    soundfontSubtitle: string;
    loadSf2: string;
    sf2ActivePreset: string;
    sf2UseBuiltIn: string;
    sf2InvalidError: string;
    sf2PresetsLabel: string;
    audioMidiTitle: string;
    audioOutput: string;
    midiInput: string;
    midiUnavailable: string;
    noMidiDevices: string;
    testAudioBtn: string;
    reverb: string;
    chorus: string;
    velocityCurve: string;
    autoResumeBars: string;
    defaultOutput: string;
    backupTitle: string;
    backupSubtitle: string;
  };
  melody: {
    title: string;
    subtitle: string;
    generatorTitle: string;
    variationName: string;
    purpose: string;
    character: string;
    instrument: string;
    progressionInput: string;
    generateBtn: string;
    regenerateBtn: string;
    pianoRollTitle: string;
    pianoRollHint: string;
    libraryTitle: string;
    unlimitedNote: string;
    assignToSong: string;
    exportMidi: string;
    previewHybrid: string;
    previewSolo: string;
    notesCount: string;
    emptyLibrary: string;
  };
}

export const TRANSLATIONS: Record<AppLocale, TranslationStrings> = {
  en: {
    nav: {
      play: 'Play Mode',
      songs: 'Song Library',
      styles: 'Style & Sound',
      melody: 'Melody Studio',
      audioReady: 'Audio Active',
      enableAudio: 'Start Audio',
    },
    common: {
      save: 'Save',
      cancel: 'Cancel',
      delete: 'Delete',
      duplicate: 'Duplicate',
      edit: 'Edit',
      export: 'Export',
      import: 'Import',
      preview: 'Preview',
      stop: 'Stop',
      play: 'Play',
      search: 'Search',
      key: 'Key',
      tempo: 'Tempo',
      style: 'Style',
      category: 'Category',
      all: 'All',
      favorites: 'Favorites',
      language: 'Language',
      reset: 'Reset',
      close: 'Close',
      bars: 'bars',
      beat: 'Beat',
      bar: 'Bar',
      none: 'None',
      assigned: 'Assigned',
    },
    play: {
      activeChord: 'Active Chord',
      nextChord: 'Next',
      sections: 'Sections',
      autoScroll: 'Auto Scroll',
      cuePrev: 'Prev Cue',
      cueNext: 'Next Cue',
      start: 'Start',
      stop: 'Stop',
      syncStart: 'Sync Start',
      syncStop: 'Sync Stop',
      acmpOn: 'ACMP On',
      acmpOff: 'ACMP Off',
      autoFill: 'Auto Fill',
      hold: 'Hold',
      emergencyHold: 'Emergency Hold',
      tapTempo: 'Tap',
      transpose: 'Transpose',
      acmpMode: 'Smart ACMP',
      modes: {
        manual: 'Manual',
        smart_hold: 'Smart Hold',
        auto_progression: 'Auto Prog',
        hybrid: 'Hybrid',
      },
      transition: 'Switch',
      timings: {
        instant: 'Instant',
        next_beat: 'Next Beat',
        next_bar: 'Next Bar',
      },
      introSource: 'Intro Mode',
      introModes: {
        original: 'Original Style',
        generated: 'Generated',
        hybrid: 'Hybrid Intro',
      },
      mixerTitle: 'Console Mixer',
      master: 'Master',
      drums: 'Drums',
      bass: 'Bass',
      accomp: 'Accomp',
      melody: 'Melody',
      keyboardToggle: 'Keyboard',
      chordHistory: 'Recent Chords',
      manualOverrideNote: 'Manual override active — auto progression paused',
      noLyricsTitle: 'No lyrics loaded',
      noLyricsBody: 'Add or paste worship lyrics and chords in the Song Editor.',
      openEditor: 'Edit Song',
      fontSize: 'Text Size',
      otsTitle: 'One Touch Setting (OTS)',
      outputMeter: 'Output L / R',
    },
    keyboard: {
      title: 'Virtual Keyboard & Chord Detection',
      mode: 'Chord Mode',
      singleFinger: 'Single Finger',
      fingered: 'Fingered',
      fingeredBass: 'Fingered On Bass',
      splitNote: 'ACMP Split',
      quickChords: 'Diatonic Chords',
      midiHint: 'Connect a USB MIDI keyboard or play directly with mouse / keys A–L.',
      sustainOn: 'Sustain',
      clearHold: 'Release Hold',
      computerKeysHint: 'Keys A S D F G H J K L (white) · W E T Y U (black)',
    },
    songs: {
      title: 'Song Library',
      subtitle: 'Offline worship repertoire stored locally in this browser with instant transposition and ChordPro export.',
      newSong: 'New Song',
      importBackup: 'Import JSON',
      exportBackup: 'Export Backup',
      searchPlaceholder: 'Search title, artist, or key...',
      sortTitle: 'Title',
      sortTempo: 'Tempo',
      sortUpdated: 'Recently Updated',
      loadToPlay: 'Open in Play Mode',
      emptyTitle: 'No songs match your filter',
      emptyBody: 'Try clearing the search query or create a new worship song.',
      colTitle: 'Song Title',
      colKey: 'Key',
      colTempo: 'BPM',
      colStyle: 'Style',
      colCategory: 'Category',
      colActions: 'Actions',
    },
    editor: {
      titleNew: 'Create Worship Song',
      titleEdit: 'Edit Song & Chord Anchors',
      songTitle: 'Song Title',
      artist: 'Artist / Source',
      meter: 'Time Signature',
      assignedStyle: 'Assigned Style',
      pasteLabel: 'Paste Lyrics & Chords',
      pasteHint: 'Supports inline [G]lyrics, chords above lyrics, ChordPro {title:...}, plain lyrics, and Verse / Bait / Chorus / Reff / Bridge headers.',
      parseBtn: 'Parse Lyrics & Chords',
      formatDetected: 'Format detected',
      chordsFound: 'chords anchored',
      previewTitle: 'Live Preview & Anchor Editor',
      progressionTitle: 'Bar Progression (Auto / Hybrid ACMP)',
      addBarChord: 'Add Bar',
      transposeUp: '+1 Semi',
      transposeDown: '-1 Semi',
      clickChordHint: 'Click any chord badge to edit or remove it. Click any lyric word position to insert a chord.',
      exportChordPro: 'Copy ChordPro',
      saveSong: 'Save Song',
      originalTextTab: 'Raw Import Text',
      anchorEditorTab: 'Anchored View',
      addChordSymbol: 'Chord (e.g. F#m7)',
      addChordAtOffset: 'Add at char',
    },
    styles: {
      title: 'Style & Sound',
      subtitle: 'Browse worship arranger styles, inspect Yamaha .STY files, configure audio output, and bind Web MIDI devices.',
      importSty: 'Import Yamaha .STY',
      importStyHint: 'Inspects SMF headers (MThd/MTrk), SFF1/SFF2 markers, CASM/CSEG/CTAB chunks, and section markers with an honest compatibility report.',
      builtinLibrary: 'Built-in Worship Styles',
      importedLibrary: 'Imported .STY Reports',
      compatibilityReport: 'Compatibility Report',
      soundfontTitle: 'SoundFont (.sf2) Sample Engine',
      soundfontSubtitle: 'Loads RIFF/sfbk SoundFont 2 files natively in memory with lazy 16-bit PCM decoding for live keyboard playback. Falls back to the built-in worship synth when no preset is active.',
      loadSf2: 'Load .sf2 Bank',
      sf2ActivePreset: 'Active Live Preset',
      sf2UseBuiltIn: 'Built-in Synth',
      sf2InvalidError: 'Failed to parse SoundFont (.sf2):',
      sf2PresetsLabel: 'Extracted Presets',
      audioMidiTitle: 'Audio Output & MIDI Hardware',
      audioOutput: 'Audio Output Device',
      midiInput: 'MIDI Input Keyboard',
      midiUnavailable: 'Web MIDI is not supported by this browser (use Chrome or Edge for USB MIDI hardware).',
      noMidiDevices: 'No external MIDI keyboard detected — use the Virtual Keyboard in Play Mode.',
      testAudioBtn: 'Test Audio Output',
      reverb: 'Sanctuary Reverb',
      chorus: 'Stereo Chorus',
      velocityCurve: 'MIDI Velocity Curve',
      autoResumeBars: 'Auto Resume After Override (bars)',
      defaultOutput: 'System Default Output',
      backupTitle: 'Offline Library & Preferences',
      backupSubtitle: 'All songs, custom styles, melody variations, and settings persist offline in local storage.',
    },
    melody: {
      title: 'Melody Studio',
      subtitle: 'Generate harmonically accurate intros, interludes, fills, bridge transitions, and endings as real playable MIDI notes.',
      generatorTitle: 'Arrangement Generator',
      variationName: 'Variation Name',
      purpose: 'Section Purpose',
      character: 'Musical Character',
      instrument: 'Lead Instrument',
      progressionInput: 'Chord Progression (space or dash separated)',
      generateBtn: 'Generate & Save',
      regenerateBtn: 'Regenerate Pattern',
      pianoRollTitle: 'Interactive Piano Roll Preview',
      pianoRollHint: 'Click cells to toggle or audition melody notes. Export directly to a Standard MIDI (.mid) file.',
      libraryTitle: 'Unlimited Intro & Melody Library',
      unlimitedNote: 'No fixed cap — limited only by local browser storage.',
      assignToSong: 'Assign to Active Song',
      exportMidi: 'Download .mid',
      previewHybrid: 'Hybrid Intro Preview',
      previewSolo: 'Preview Notes',
      notesCount: 'notes',
      emptyLibrary: 'No melody variations saved yet. Generate your first intro above.',
    },
  },
  id: {
    nav: {
      play: 'Mode Main',
      songs: 'Pustaka Lagu',
      styles: 'Style & Suara',
      melody: 'Studio Melodi',
      audioReady: 'Audio Aktif',
      enableAudio: 'Aktifkan Audio',
    },
    common: {
      save: 'Simpan',
      cancel: 'Batal',
      delete: 'Hapus',
      duplicate: 'Duplikat',
      edit: 'Ubah',
      export: 'Ekspor',
      import: 'Impor',
      preview: 'Pratinjau',
      stop: 'Berhenti',
      play: 'Putar',
      search: 'Cari',
      key: 'Nada Dasar',
      tempo: 'Tempo',
      style: 'Style',
      category: 'Kategori',
      all: 'Semua',
      favorites: 'Favorit',
      language: 'Bahasa',
      reset: 'Reset',
      close: 'Tutup',
      bars: 'bar',
      beat: 'Ketukan',
      bar: 'Bar',
      none: 'Tidak ada',
      assigned: 'Terpasang',
    },
    play: {
      activeChord: 'Akord Aktif',
      nextChord: 'Berikutnya',
      sections: 'Bagian Lagu',
      autoScroll: 'Gulir Otomatis',
      cuePrev: 'Cue Sebelum',
      cueNext: 'Cue Lanjut',
      start: 'Mulai',
      stop: 'Berhenti',
      syncStart: 'Sync Start',
      syncStop: 'Sync Stop',
      acmpOn: 'ACMP Aktif',
      acmpOff: 'ACMP Mati',
      autoFill: 'Auto Fill',
      hold: 'Tahan',
      emergencyHold: 'Tahan Darurat',
      tapTempo: 'Tap',
      transpose: 'Transpose',
      acmpMode: 'Smart ACMP',
      modes: {
        manual: 'Manual',
        smart_hold: 'Smart Hold',
        auto_progression: 'Auto Prog',
        hybrid: 'Hybrid',
      },
      transition: 'Pindah',
      timings: {
        instant: 'Instan',
        next_beat: 'Ketukan Berikut',
        next_bar: 'Bar Berikut',
      },
      introSource: 'Mode Intro',
      introModes: {
        original: 'Style Asli',
        generated: 'Generasi',
        hybrid: 'Intro Hybrid',
      },
      mixerTitle: 'Mixer Konsol',
      master: 'Master',
      drums: 'Drum',
      bass: 'Bass',
      accomp: 'Pengiring',
      melody: 'Melodi',
      keyboardToggle: 'Keyboard',
      chordHistory: 'Riwayat Akord',
      manualOverrideNote: 'Override manual aktif — progresi otomatis dijeda',
      noLyricsTitle: 'Belum ada lirik',
      noLyricsBody: 'Tambahkan atau tempel lirik dan akord di Editor Lagu.',
      openEditor: 'Edit Lagu',
      fontSize: 'Ukuran Teks',
      otsTitle: 'One Touch Setting (OTS)',
      outputMeter: 'Output L / R',
    },
    keyboard: {
      title: 'Keyboard Virtual & Deteksi Akord',
      mode: 'Mode Akord',
      singleFinger: 'Single Finger',
      fingered: 'Fingered',
      fingeredBass: 'Fingered On Bass',
      splitNote: 'Titik Split ACMP',
      quickChords: 'Akord Diatonis',
      midiHint: 'Hubungkan keyboard MIDI USB atau mainkan langsung dengan mouse / tombol A–L.',
      sustainOn: 'Sustain',
      clearHold: 'Lepas Hold',
      computerKeysHint: 'Tombol A S D F G H J K L (putih) · W E T Y U (hitam)',
    },
    songs: {
      title: 'Pustaka Lagu',
      subtitle: 'Kumpulan lagu pujian & penyembahan tersimpan offline di browser dengan transpose instan dan ekspor ChordPro.',
      newSong: 'Lagu Baru',
      importBackup: 'Impor JSON',
      exportBackup: 'Ekspor Cadangan',
      searchPlaceholder: 'Cari judul, penyanyi, atau nada dasar...',
      sortTitle: 'Judul',
      sortTempo: 'Tempo',
      sortUpdated: 'Terakhir Diubah',
      loadToPlay: 'Buka di Mode Main',
      emptyTitle: 'Tidak ada lagu yang cocok',
      emptyBody: 'Coba hapus kata kunci pencarian atau buat lagu penyembahan baru.',
      colTitle: 'Judul Lagu',
      colKey: 'Kunci',
      colTempo: 'BPM',
      colStyle: 'Style',
      colCategory: 'Kategori',
      colActions: 'Aksi',
    },
    editor: {
      titleNew: 'Buat Lagu Penyembahan',
      titleEdit: 'Edit Lagu & Jangkar Akord',
      songTitle: 'Judul Lagu',
      artist: 'Penyanyi / Sumber',
      meter: 'Birama',
      assignedStyle: 'Style Terpilih',
      pasteLabel: 'Tempel Lirik & Akord',
      pasteHint: 'Mendukung format inline [G]lirik, akord di atas lirik, ChordPro {title:...}, lirik polos, dan label Verse / Bait / Chorus / Reff / Bridge.',
      parseBtn: 'Proses Lirik & Akord',
      formatDetected: 'Format terdeteksi',
      chordsFound: 'akord terjangkar',
      previewTitle: 'Pratinjau & Editor Jangkar',
      progressionTitle: 'Progresi Bar (Auto / Hybrid ACMP)',
      addBarChord: 'Tambah Bar',
      transposeUp: '+1 Semi',
      transposeDown: '-1 Semi',
      clickChordHint: 'Klik label akord untuk mengubah atau menghapus. Klik posisi teks lirik untuk menyisipkan akord.',
      exportChordPro: 'Salin ChordPro',
      saveSong: 'Simpan Lagu',
      originalTextTab: 'Teks Asli Impor',
      anchorEditorTab: 'Tampilan Jangkar',
      addChordSymbol: 'Akord (mis. F#m7)',
      addChordAtOffset: 'Tambah di karakter',
    },
    styles: {
      title: 'Style & Suara',
      subtitle: 'Jelajahi style pengiring penyembahan, periksa file Yamaha .STY, atur output audio, dan hubungkan keyboard MIDI.',
      importSty: 'Impor Yamaha .STY',
      importStyHint: 'Memeriksa header SMF (MThd/MTrk), penanda SFF1/SFF2, blok CASM/CSEG/CTAB, serta penanda bagian lagu secara jujur dan transparan.',
      builtinLibrary: 'Style Penyembahan Bawaan',
      importedLibrary: 'Laporan File .STY Terimpor',
      compatibilityReport: 'Laporan Kompatibilitas',
      soundfontTitle: 'Mesin Sampel SoundFont (.sf2)',
      soundfontSubtitle: 'Membaca file SoundFont 2 (RIFF/sfbk) langsung secara lokal dengan dekode PCM 16-bit hemat memori untuk permainan keyboard live. Kembali ke synth worship bawaan bila tidak ada preset aktif.',
      loadSf2: 'Muat Bank .sf2',
      sf2ActivePreset: 'Preset Live Aktif',
      sf2UseBuiltIn: 'Synth Bawaan',
      sf2InvalidError: 'Gagal membaca SoundFont (.sf2):',
      sf2PresetsLabel: 'Daftar Preset',
      audioMidiTitle: 'Output Audio & Perangkat MIDI',
      audioOutput: 'Perangkat Output Audio',
      midiInput: 'Keyboard Input MIDI',
      midiUnavailable: 'Web MIDI tidak didukung browser ini (gunakan Chrome atau Edge untuk perangkat MIDI USB).',
      noMidiDevices: 'Keyboard MIDI eksternal tidak terdeteksi — gunakan Keyboard Virtual di Mode Main.',
      testAudioBtn: 'Uji Output Audio',
      reverb: 'Reverb Ruang Ibadah',
      chorus: 'Chorus Stereo',
      velocityCurve: 'Kurva Velocity MIDI',
      autoResumeBars: 'Lanjut Otomatis Setelah Override (bar)',
      defaultOutput: 'Output Default Sistem',
      backupTitle: 'Pustaka Offline & Preferensi',
      backupSubtitle: 'Semua lagu, style kustom, variasi melodi, dan pengaturan tersimpan offline di penyimpanan lokal.',
    },
    melody: {
      title: 'Studio Melodi',
      subtitle: 'Buat intro, interlude, fill, transisi bridge, dan ending secara harmonis sebagai not MIDI nyata yang bisa diputar.',
      generatorTitle: 'Generator Aransemen',
      variationName: 'Nama Variasi',
      purpose: 'Fungsi Bagian',
      character: 'Karakter Musik',
      instrument: 'Instrumen Utama',
      progressionInput: 'Progresi Akord (pisahkan spasi atau tanda -)',
      generateBtn: 'Buat & Simpan',
      regenerateBtn: 'Acak Ulang Pola',
      pianoRollTitle: 'Pratinjau Piano Roll Interaktif',
      pianoRollHint: 'Klik kotak untuk menambah, menghapus, atau mendengarkan not. Ekspor langsung menjadi file MIDI (.mid).',
      libraryTitle: 'Pustaka Intro & Melodi Tanpa Batas',
      unlimitedNote: 'Tanpa batas tetap — hanya dibatasi ruang penyimpanan lokal browser.',
      assignToSong: 'Pasang ke Lagu Aktif',
      exportMidi: 'Unduh .mid',
      previewHybrid: 'Pratinjau Intro Hybrid',
      previewSolo: 'Putar Not',
      notesCount: 'not',
      emptyLibrary: 'Belum ada variasi melodi tersimpan. Buat intro pertama Anda di atas.',
    },
  },
};
