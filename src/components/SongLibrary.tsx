import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Edit3,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { SongRecord, WorshipStyle } from '../types/music';
import { TranslationStrings } from '../i18n/translations';

interface SongLibraryProps {
  t: TranslationStrings;
  songs: SongRecord[];
  styles: WorshipStyle[];
  activeSongId: string | null;
  onSelectPlay: (songId: string) => void;
  onCreateSong: () => void;
  onEditSong: (song: SongRecord) => void;
  onDuplicateSong: (song: SongRecord) => void;
  onToggleFavorite: (songId: string) => void;
  onDeleteSong: (songId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
}

export function SongLibrary({
  t,
  songs,
  styles,
  activeSongId,
  onSelectPlay,
  onCreateSong,
  onEditSong,
  onDuplicateSong,
  onToggleFavorite,
  onDeleteSong,
  onExportBackup,
  onImportBackup,
}: SongLibraryProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('__ALL__');
  const [sortBy, setSortBy] = useState<'title' | 'tempo' | 'updatedAt'>('title');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    songs.forEach((s) => set.add(s.category || 'Worship'));
    return Array.from(set).sort();
  }, [songs]);

  const styleMap = useMemo(() => {
    const m = new Map<string, string>();
    styles.forEach((s) => m.set(s.id, s.name));
    return m;
  }, [styles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return songs
      .filter((s) => {
        if (categoryFilter === '__FAV__' && !s.favorite) return false;
        if (categoryFilter !== '__ALL__' && categoryFilter !== '__FAV__' && s.category !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          (s.artist ?? '').toLowerCase().includes(q) ||
          s.key.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'tempo') return a.tempo - b.tempo;
        if (sortBy === 'updatedAt') return b.updatedAt.localeCompare(a.updatedAt);
        return a.title.localeCompare(b.title);
      });
  }, [songs, query, categoryFilter, sortBy]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0c0d11] px-6 py-7">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-white tracking-tight">
              {t.songs.title}
            </h1>
            <p className="text-sm text-[#9aa1b4] mt-1 max-w-2xl">{t.songs.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181b24] hover:bg-[#222633] border border-[#2a2f3e] text-[#d5d9e6] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t.songs.importBackup}</span>
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181b24] hover:bg-[#222633] border border-[#2a2f3e] text-[#d5d9e6] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.songs.exportBackup}</span>
            </button>
            <button
              type="button"
              onClick={onCreateSong}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.songs.newSong}</span>
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#222633]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7f879e] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.songs.searchPlaceholder}
                className="w-64 sm:w-72 bg-[#13151c] border border-[#262a36] rounded-md pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-[#7c5cff]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 bg-[#13151c] border border-[#262a36] p-1 rounded-md">
              <button
                type="button"
                onClick={() => setCategoryFilter('__ALL__')}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                  categoryFilter === '__ALL__' ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4] hover:text-white'
                }`}
              >
                {t.common.all}
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('__FAV__')}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                  categoryFilter === '__FAV__' ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4] hover:text-white'
                }`}
              >
                {t.common.favorites}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                    categoryFilter === cat ? 'bg-[#7c5cff] text-white' : 'text-[#9aa1b4] hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'title' | 'tempo' | 'updatedAt')}
            className="bg-[#13151c] border border-[#262a36] rounded-md px-3 py-2 text-xs text-[#d5d9e6] outline-none focus:border-[#7c5cff]"
          >
            <option value="title">{t.songs.sortTitle}</option>
            <option value="tempo">{t.songs.sortTempo}</option>
            <option value="updatedAt">{t.songs.sortUpdated}</option>
          </select>
        </div>

        {/* High-density song table */}
        {filtered.length === 0 ? (
          <div className="py-16 text-center border border-[#222633] rounded-lg bg-[#111319]">
            <h3 className="font-display text-base font-semibold text-white mb-1">
              {t.songs.emptyTitle}
            </h3>
            <p className="text-xs text-[#9aa1b4] mb-4">{t.songs.emptyBody}</p>
            <button
              type="button"
              onClick={onCreateSong}
              className="px-4 py-2 text-xs font-semibold bg-[#7c5cff] hover:bg-[#6d4cf5] text-white rounded-md"
            >
              {t.songs.newSong}
            </button>
          </div>
        ) : (
          <div className="border border-[#262a36] rounded-lg overflow-hidden bg-[#13151c]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#262a36] text-[11px] font-medium text-[#8d95ac] bg-[#101218]">
                    <th className="py-3 pl-4 pr-2 w-9" aria-label="Favorite" />
                    <th className="py-3 px-3">{t.songs.colTitle}</th>
                    <th className="py-3 px-3">{t.songs.colKey}</th>
                    <th className="py-3 px-3 text-right">{t.songs.colTempo}</th>
                    <th className="py-3 px-3">{t.songs.colCategory}</th>
                    <th className="py-3 px-3">{t.songs.colStyle}</th>
                    <th className="py-3 pl-3 pr-4 text-right">{t.songs.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f2330] text-sm">
                  {filtered.map((song) => {
                    const isActive = song.id === activeSongId;
                    return (
                      <tr
                        key={song.id}
                        className={`transition-colors ${
                          isActive ? 'bg-[#7c5cff]/10' : 'hover:bg-[#191c26]'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(song.id)}
                            aria-label="Toggle favorite"
                            className={`transition-colors ${
                              song.favorite ? 'text-amber-400' : 'text-[#50576d] hover:text-[#9aa1b4]'
                            }`}
                          >
                            <Star className={`w-4 h-4 ${song.favorite ? 'fill-current' : ''}`} />
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => onSelectPlay(song.id)}
                            className="text-left group"
                          >
                            <div className="font-medium text-white group-hover:text-[#c5baff] transition-colors">
                              {song.title}
                            </div>
                            <div className="text-xs text-[#8890a7]">
                              {song.artist || song.category} · {song.timeSignature}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono-num text-xs font-semibold text-[#c5baff]">
                          {song.key}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-xs text-right text-[#d5d9e6]">
                          {song.tempo}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#9aa1b4]">{song.category}</td>
                        <td className="py-3 px-3 text-xs text-[#c8cde0]">
                          {styleMap.get(song.styleId) ?? 'Worship Ballad'}
                        </td>
                        <td className="py-3 pl-3 pr-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectPlay(song.id)}
                              title={t.songs.loadToPlay}
                              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#7c5cff]/20 hover:bg-[#7c5cff] text-[#d6ceff] hover:text-white rounded transition-colors"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span className="hidden sm:inline">{t.common.play}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditSong(song)}
                              title={t.common.edit}
                              className="p-1.5 text-[#9aa1b4] hover:text-white hover:bg-[#232735] rounded transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateSong(song)}
                              title={t.common.duplicate}
                              className="p-1.5 text-[#9aa1b4] hover:text-white hover:bg-[#232735] rounded transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSong(song.id)}
                              title={t.common.delete}
                              className="p-1.5 text-[#9aa1b4] hover:text-rose-300 hover:bg-rose-500/15 rounded transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        )}
      </div>
    </div>
  );
}
