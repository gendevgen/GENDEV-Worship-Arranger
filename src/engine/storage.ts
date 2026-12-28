import { AudioSettings, MelodyVariation, SongRecord, SoundFontMeta, WorshipStyle } from '../types/music';
import {
  BUILTIN_STYLES,
  createStarterVariations,
  DEFAULT_AUDIO_SETTINGS,
  INITIAL_SONGS,
} from '../data/defaults';

const KEYS = {
  songs: 'gendev_worship_songs_v1',
  styles: 'gendev_worship_custom_styles_v1',
  variations: 'gendev_worship_melody_vars_v1',
  settings: 'gendev_worship_audio_settings_v1',
  soundfonts: 'gendev_worship_soundfonts_v1',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSongs(): SongRecord[] {
  const data = safeRead<SongRecord[] | null>(KEYS.songs, null);
  if (!data || data.length === 0) {
    safeWrite(KEYS.songs, INITIAL_SONGS);
    return INITIAL_SONGS;
  }
  return data;
}

export function saveSongs(songs: SongRecord[]): void {
  safeWrite(KEYS.songs, songs);
}

export function loadAllStyles(): WorshipStyle[] {
  const custom = safeRead<WorshipStyle[]>(KEYS.styles, []);
  return [...BUILTIN_STYLES, ...custom];
}

export function saveCustomStyles(customStyles: WorshipStyle[]): void {
  const filtered = customStyles.filter((s) => s.source !== 'builtin');
  safeWrite(KEYS.styles, filtered);
}

export function loadVariations(): MelodyVariation[] {
  const data = safeRead<MelodyVariation[] | null>(KEYS.variations, null);
  if (!data) {
    const starters = createStarterVariations();
    safeWrite(KEYS.variations, starters);
    return starters;
  }
  return data;
}

export function saveVariations(vars: MelodyVariation[]): void {
  safeWrite(KEYS.variations, vars);
}

export function loadAudioSettings(): AudioSettings {
  const data = safeRead<Partial<AudioSettings>>(KEYS.settings, {});
  return { ...DEFAULT_AUDIO_SETTINGS, ...data };
}

export function saveAudioSettings(settings: AudioSettings): void {
  safeWrite(KEYS.settings, settings);
}

export function loadSoundFonts(): SoundFontMeta[] {
  return safeRead<SoundFontMeta[]>(KEYS.soundfonts, []);
}

export function saveSoundFonts(list: SoundFontMeta[]): void {
  safeWrite(KEYS.soundfonts, list);
}

export interface BackupPayload {
  app: 'GENDEV Worship Arranger';
  version: 1;
  exportedAt: string;
  songs: SongRecord[];
  customStyles: WorshipStyle[];
  variations: MelodyVariation[];
  settings: AudioSettings;
  soundFonts: SoundFontMeta[];
}

export function buildBackupPayload(
  songs: SongRecord[],
  styles: WorshipStyle[],
  variations: MelodyVariation[],
  settings: AudioSettings,
  soundFonts: SoundFontMeta[]
): BackupPayload {
  return {
    app: 'GENDEV Worship Arranger',
    version: 1,
    exportedAt: new Date().toISOString(),
    songs,
    customStyles: styles.filter((s) => s.source !== 'builtin'),
    variations,
    settings,
    soundFonts,
  };
}
