import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Heart,
  Link2,
  ListPlus,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  Youtube,
} from 'lucide-react';
import type { AudioTrack, CustomPlaylist } from '../types';
import { formatFileSize, formatTime } from '../lib/constants';
import { extractYouTubeVideoId } from '../lib/localDb';
import { TrackArtwork } from './TrackArtwork';

interface LocalLibraryViewProps {
  tracks: AudioTrack[];
  favorites: AudioTrack[];
  recentTracks: AudioTrack[];
  customLinks: AudioTrack[];
  playlists: CustomPlaylist[];
  currentTrackId: string | null;
  isPlaying: boolean;
  openFavoritesSignal?: number;
  onImportFiles: (files: FileList | File[]) => void;
  onScanFolder: () => void;
  onRescanFolder: () => void;
  folderScanSupported: boolean;
  onPlayTrack: (track: AudioTrack, queue: AudioTrack[]) => void;
  onRemoveLocalTrack: (id: string) => void;
  onToggleFavorite: (track: AudioTrack) => void;
  onRemoveHistoryTrack?: (id: string) => void;
  onAddCustomLink: (track: AudioTrack) => void;
  onRemoveCustomLink: (id: string) => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onAddTrackToPlaylist: (playlistId: string, track: AudioTrack) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
}

type HubSection = 'catalog' | 'radio' | 'playlists' | 'links' | 'local';

const CATALOG_CATEGORIES = [
  { id: 'bangla_all', label: 'বাংলা সব' },
  { id: 'bangla_song', label: 'বাংলা গান' },
  { id: 'bangla_gojol', label: 'বাংলা গজল' },
  { id: 'bangla_waz', label: 'বাংলা ওয়াজ' },
  { id: 'auto_latest', label: 'নতুন (অটো)' },
  { id: 'indian_viral', label: 'ইন্ডিয়ান ভাইরাল' },
  { id: 'global_viral', label: 'বিশ্ব ভাইরাল' },
  { id: 'trending', label: 'ট্রেন্ডিং' },
  { id: 'hindi', label: 'হিন্দি' },
  { id: 'lofi', label: 'লো-ফাই' },
  { id: 'rock', label: 'রক' },
  { id: 'edm', label: 'ইলেকট্রনিক' },
  { id: 'jazz', label: 'জ্যাজ' },
];

const FILTERABLE_CATEGORY_SET = new Set([
  'bangla_all',
  'bangla_song',
  'bangla_gojol',
  'bangla_waz',
  'indian_viral',
  'global_viral',
  'auto_latest',
]);

const BENGALI_GENRE_LABELS = new Set([
  'বাংলা গান',
  'বাংলা গজল',
  'বাংলা ওয়াজ',
  'ইন্ডিয়ান ভাইরাল',
  'বিশ্ব ভাইরাল',
  'নতুন বাংলা',
  'ইন্ডিয়ান নতুন',
  'বিশ্ব নতুন',
]);

function formatSyncTime(ts: number): string {
  if (!ts) return 'এখনই আপডেট হচ্ছে';
  try {
    return new Date(ts).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function formatPlayCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count >= 100_000 ? 0 : 1)}K`;
  return String(count);
}

const RADIO_PRESETS = [
  { q: 'bangla', label: 'বাংলা FM' },
  { q: 'india', label: 'হিন্দি / ইন্ডিয়া' },
  { q: 'lofi', label: 'লো-ফাই ২৪/৭' },
  { q: 'chill', label: 'চিল ও অ্যাম্বিয়েন্ট' },
  { q: 'rock', label: 'রক রেডিও' },
  { q: 'jazz', label: 'জ্যাজ ও ইনস্ট্রুমেন্টাল' },
];

export function LocalLibraryView({
  tracks,
  favorites,
  recentTracks,
  customLinks,
  playlists,
  currentTrackId,
  isPlaying,
  openFavoritesSignal,
  onImportFiles,
  onScanFolder,
  onRescanFolder,
  folderScanSupported,
  onPlayTrack,
  onRemoveLocalTrack,
  onToggleFavorite,
  onRemoveHistoryTrack,
  onAddCustomLink,
  onRemoveCustomLink,
  onCreatePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
}: LocalLibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [section, setSection] = useState<HubSection>('catalog');

  // Unlimited Catalog State (defaults to curated free Bengali songs, gojols & waz!)
  const [category, setCategory] = useState('bangla_all');
  const [catalogTracks, setCatalogTracks] = useState<AudioTrack[]>([]);
  const [catalogOffset, setCatalogOffset] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState<number | null>(null);
  const [libraryCounts, setLibraryCounts] = useState<{
    all: number;
    song: number;
    gojol: number;
    waz: number;
    indian?: number;
    global?: number;
  } | null>(null);
  const [latestCounts, setLatestCounts] = useState<{
    all: number;
    bangla: number;
    indian: number;
    global: number;
  } | null>(null);
  const [latestBucket, setLatestBucket] = useState<'all' | 'bangla' | 'indian' | 'global'>('all');
  const [lastSyncedAt, setLastSyncedAt] = useState(0);
  const [autoRefreshing, setAutoRefreshing] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogLength, setCatalogLength] = useState<'all' | 'full' | 'short'>('all');
  const [catalogHasMore, setCatalogHasMore] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Live 24/7 Radio State
  const [radioQuery, setRadioQuery] = useState('bangla');
  const [radioInput, setRadioInput] = useState('');
  const [radioTracks, setRadioTracks] = useState<AudioTrack[]>([]);
  const [radioLoading, setRadioLoading] = useState(false);
  const [radioError, setRadioError] = useState<string | null>(null);

  // Local Search
  const [localFilter, setLocalFilter] = useState('');

  // Custom Link / YouTube Form
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Playlist Creator
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [showHistoryMode, setShowHistoryMode] = useState(false);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<AudioTrack | null>(null);

  useEffect(() => {
    if (openFavoritesSignal && openFavoritesSignal > 0) {
      setSection('playlists');
      setActivePlaylistId(null);
      setShowHistoryMode(false);
    }
  }, [openFavoritesSignal]);

  const favoriteIds = useMemo(() => new Set(favorites.map((t) => t.id)), [favorites]);

  const loadCatalog = useCallback(
    async (
      cat: string,
      offset: number,
      append: boolean,
      q = '',
      lengthMode: 'all' | 'full' | 'short' = 'all',
      bucket: 'all' | 'bangla' | 'indian' | 'global' = 'all',
      forceRefresh = false
    ) => {
      if (forceRefresh) setAutoRefreshing(true);
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const params = new URLSearchParams({
          category: cat,
          offset: String(offset),
          limit: cat === 'auto_latest' ? '40' : '30',
        });
        if (FILTERABLE_CATEGORY_SET.has(cat)) {
          if (q.trim()) params.set('q', q.trim());
          if (lengthMode !== 'all') params.set('length', lengthMode);
        }
        if (cat === 'auto_latest') {
          params.set('bucket', bucket);
          if (forceRefresh) params.set('refresh', '1');
        }
        const res = await fetch(`/api/catalog?${params.toString()}`);
        const data = (await res.json()) as {
          tracks?: AudioTrack[];
          hasMore?: boolean;
          total?: number;
          lastSyncedAt?: number;
          counts?: {
            all: number;
            song: number;
            gojol: number;
            waz: number;
            indian?: number;
            global?: number;
          };
          latestCounts?: { all: number; bangla: number; indian: number; global: number };
          error?: string;
        };
        if (!res.ok) {
          setCatalogError(data.error || 'গান লোড করতে সমস্যা হয়েছে।');
          return;
        }
        const incoming = Array.isArray(data.tracks) ? data.tracks : [];
        setCatalogTracks((prev) => {
          if (!append) return incoming;
          const existing = new Set(prev.map((p) => p.id));
          return [...prev, ...incoming.filter((i) => !existing.has(i.id))];
        });
        setCatalogOffset(offset + incoming.length);
        setCatalogTotal(typeof data.total === 'number' ? data.total : null);
        if (data.counts) setLibraryCounts(data.counts);
        if (data.latestCounts) setLatestCounts(data.latestCounts);
        if (typeof data.lastSyncedAt === 'number' && data.lastSyncedAt > 0) {
          setLastSyncedAt(data.lastSyncedAt);
        }
        setCatalogHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } catch {
        setCatalogError('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
      } finally {
        setCatalogLoading(false);
        setAutoRefreshing(false);
      }
    },
    []
  );

  const loadRadio = useCallback(async (q: string) => {
    setRadioLoading(true);
    setRadioError(null);
    try {
      const res = await fetch(`/api/radio?q=${encodeURIComponent(q)}&limit=24`);
      const data = (await res.json()) as { tracks?: AudioTrack[]; error?: string };
      if (!res.ok) {
        setRadioError(data.error || 'রেডিও স্টেশন লোড করা যায়নি।');
        setRadioTracks([]);
        return;
      }
      setRadioTracks(Array.isArray(data.tracks) ? data.tracks : []);
    } catch {
      setRadioError('রেডিও সার্ভারের সাথে সংযোগ করা যাচ্ছে না।');
      setRadioTracks([]);
    } finally {
      setRadioLoading(false);
    }
  }, []);

  // Auto-load curated library / live auto-releases / catalog with light debounce for typing search
  useEffect(() => {
    const isFilterable = FILTERABLE_CATEGORY_SET.has(category);
    const delay = isFilterable && catalogSearch.trim() ? 220 : 0;
    const timer = window.setTimeout(() => {
      loadCatalog(
        category,
        0,
        false,
        isFilterable ? catalogSearch : '',
        isFilterable ? catalogLength : 'all',
        latestBucket,
        false
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [category, catalogSearch, catalogLength, latestBucket, loadCatalog]);

  // Load radio stations when switching to Radio tab or changing preset
  useEffect(() => {
    if (section === 'radio') {
      loadRadio(radioQuery);
    }
  }, [section, radioQuery, loadRadio]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onImportFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleAddLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    const trimmed = linkUrl.trim();
    if (!trimmed) return;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmed);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error('protocol');
      }
    } catch {
      setLinkError('সঠিক https:// লিংক দিন (YouTube লিংক অথবা সরাসরি MP3 / রেডিও স্ট্রিম লিংক)।');
      return;
    }

    const ytId = extractYouTubeVideoId(trimmed);
    if (ytId) {
      const track: AudioTrack = {
        id: `yt-${ytId}-${Date.now()}`,
        title: linkTitle.trim() || 'YouTube গান',
        artist: 'YouTube ফ্রি স্ট্রিম',
        album: 'লিংক প্লেয়ার',
        durationSec: 0,
        artworkUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        streamUrl: trimmed,
        source: 'youtube',
        youtubeId: ytId,
        isFullTrack: true,
        genre: 'YouTube',
        addedAt: Date.now(),
      };
      onAddCustomLink(track);
      onPlayTrack(track, [track, ...customLinks]);
      setLinkUrl('');
      setLinkTitle('');
      return;
    }

    const guessName = decodeURIComponent(
      parsedUrl.pathname.split('/').pop()?.replace(/\.[^/.]+$/, '') || ''
    )
      .replace(/[_-]+/g, ' ')
      .trim();

    const track: AudioTrack = {
      id: `url-${Date.now()}`,
      title: linkTitle.trim() || guessName || parsedUrl.hostname,
      artist: parsedUrl.hostname.replace(/^www\./, ''),
      album: 'ডাইরেক্ট অডিও লিংক',
      durationSec: 0,
      artworkUrl: '',
      streamUrl: trimmed,
      source: 'custom_url',
      isFullTrack: true,
      genre: 'ওয়েব স্ট্রিম',
      addedAt: Date.now(),
    };
    onAddCustomLink(track);
    onPlayTrack(track, [track, ...customLinks]);
    setLinkUrl('');
    setLinkTitle('');
  };

  const handleCreatePlaylistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPlaylistName.trim();
    if (!clean) return;
    onCreatePlaylist(clean);
    setNewPlaylistName('');
  };

  const filteredLocalTracks = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
    );
  }, [tracks, localFilter]);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) || null,
    [playlists, activePlaylistId]
  );

  const renderTrackRow = (
    track: AudioTrack,
    listQueue: AudioTrack[],
    extra?: { onDelete?: () => void }
  ) => {
    const active = track.id === currentTrackId;
    const fav = favoriteIds.has(track.id);
    const metaLabel =
      track.source === 'radio'
        ? 'লাইভ রেডিও'
        : track.source === 'youtube'
        ? 'YouTube'
        : track.source === 'itunes'
        ? track.genre === 'ইন্ডিয়ান নতুন' || track.genre === 'বিশ্ব নতুন'
          ? `${track.genre} · ৩০ সে.`
          : '৩০ সে. প্রিভিউ'
        : (track.source === 'archive' || track.source === 'audius') &&
          track.genre &&
          BENGALI_GENRE_LABELS.has(track.genre)
        ? track.genre
        : track.source === 'audius' || track.source === 'archive'
        ? 'পূর্ণ ফ্রি গান'
        : track.source === 'custom_url'
        ? 'ওয়েব স্ট্রিম'
        : formatFileSize(track.fileSizeBytes) || 'অফলাইন';

    return (
      <div
        key={track.id}
        className={`flex items-center justify-between gap-2.5 px-3.5 py-3 min-h-[68px] transition-colors ${
          active ? 'bg-[#231D17]' : 'hover:bg-[#1E2228]'
        }`}
      >
        <button
          type="button"
          onClick={() => onPlayTrack(track, listQueue)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#20242B] border border-[#2D313B] shrink-0 relative flex items-center justify-center">
            <TrackArtwork track={track} iconClassName="w-5 h-5 text-[#E8923E]" />
            {active ? (
              <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                {isPlaying ? (
                  <Pause className="w-4 h-4 text-white fill-current" />
                ) : (
                  <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                )}
              </div>
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <p
              className={`text-sm font-semibold truncate ${
                active ? 'text-[#F2AC63]' : 'text-[#F3F4F6]'
              }`}
            >
              {track.title}
            </p>
            <p className={`text-xs truncate mt-0.5 ${active ? 'text-[#E5E7EB]' : 'text-[#A6ACB8]'}`}>
              <span>{track.artist}</span>
              <span aria-hidden="true"> · </span>
              <span>{metaLabel}</span>
              {track.durationSec > 0 ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">{formatTime(track.durationSec)}</span>
                </>
              ) : null}
              {typeof track.playCount === 'number' && track.playCount > 0 ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className={active ? 'text-[#F2AC63]' : 'text-[#788090]'}>
                    {formatPlayCount(track.playCount)} শোনা
                  </span>
                </>
              ) : null}
            </p>
          </div>
        </button>

        <div className="flex items-center shrink-0">
          {playlists.length > 0 && track.source !== 'local' ? (
            <button
              type="button"
              onClick={() => setPlaylistPickerTrack(track)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A6ACB8] hover:text-[#F3F4F6] hover:bg-[#262A33]"
              aria-label="প্লেলিস্টে যোগ করুন"
            >
              <ListPlus className="w-4 h-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onToggleFavorite(track)}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#262A33]"
            aria-label={fav ? 'পছন্দ থেকে সরান' : 'পছন্দে যোগ করুন'}
          >
            <Heart className={`w-4 h-4 ${fav ? 'fill-[#E8923E] text-[#E8923E]' : 'text-[#A6ACB8]'}`} />
          </button>
          {extra?.onDelete ? (
            <button
              type="button"
              onClick={extra.onDelete}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A6ACB8] hover:text-[#E05A47] hover:bg-[#262A33]"
              aria-label="মুছে ফেলুন"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Music Hub Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs text-[#A6ACB8]">আপলোড ছাড়াই সরাসরি শুনুন · সম্পূর্ণ ফ্রি</p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#F3F4F6]">
            আনলিমিটেড ফ্রি মিউজিক
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setSection('local');
            fileInputRef.current?.click();
          }}
          className="min-h-[40px] px-4 rounded-xl bg-[#171A1F] border border-[#323742] text-xs font-medium text-[#F3F4F6] hover:border-[#E8923E] inline-flex items-center justify-center gap-2 whitespace-nowrap w-fit"
        >
          <FolderOpen className="w-4 h-4 text-[#E8923E]" />
          <span>ফোন থেকে যোগ</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={(el) => {
            folderInputRef.current = el;
            if (el) {
              el.setAttribute('webkitdirectory', '');
              el.setAttribute('directory', '');
            }
          }}
          type="file"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* Main Hub Tabs (clean wrap so zero labels clip on mobile!) */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#171A1F] border border-[#262A33]">
        {(
          [
            { id: 'catalog', label: 'আনলিমিটেড ফ্রি' },
            { id: 'radio', label: 'লাইভ রেডিও' },
            { id: 'playlists', label: `পছন্দ ও হিস্ট্রি (${favorites.length})` },
            { id: 'links', label: 'লিংক / YouTube' },
            { id: 'local', label: `ফোন (${tracks.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
              section === tab.id
                ? 'bg-[#E8923E] text-[#101215] font-semibold'
                : 'text-[#A6ACB8] hover:text-[#F3F4F6] hover:bg-[#20242B]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. UNLIMITED FREE CATALOG */}
      {section === 'catalog' ? (
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {CATALOG_CATEGORIES.map((cat) => {
              const count =
                cat.id === 'bangla_all'
                  ? libraryCounts?.all
                  : cat.id === 'bangla_song'
                  ? libraryCounts?.song
                  : cat.id === 'bangla_gojol'
                  ? libraryCounts?.gojol
                  : cat.id === 'bangla_waz'
                  ? libraryCounts?.waz
                  : cat.id === 'indian_viral'
                  ? libraryCounts?.indian
                  : cat.id === 'global_viral'
                  ? libraryCounts?.global
                  : cat.id === 'auto_latest'
                  ? latestCounts?.all
                  : undefined;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                    category === cat.id
                      ? 'bg-[#251E17] border-[#E8923E] text-[#F2AC63]'
                      : 'bg-[#171A1F] border-[#262A33] text-[#A6ACB8] hover:text-[#F3F4F6]'
                  }`}
                >
                  {cat.label}
                  {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>

          {category === 'auto_latest' ? (
            <div className="rounded-2xl bg-[#1E1A15] border border-[#E8923E]/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-semibold text-[#F2AC63]">
                    স্বয়ংক্রিয় নতুন গান সংগ্রহ চালু আছে
                  </p>
                  <p className="text-xs text-[#A6ACB8]">
                    কোনো আপলোড ছাড়াই প্রতি ৩০ মিনিটে নতুন বাংলা, ইন্ডিয়ান ও বিশ্ব ভাইরাল গান আপডেট হয়
                    {lastSyncedAt > 0 ? ` · সর্বশেষ আপডেট: ${formatSyncTime(lastSyncedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={autoRefreshing}
                  onClick={() =>
                    loadCatalog('auto_latest', 0, false, catalogSearch, catalogLength, latestBucket, true)
                  }
                  className="min-h-[36px] px-3.5 rounded-xl bg-[#E8923E] text-[#101215] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${autoRefreshing ? 'animate-spin' : ''}`} />
                  <span>{autoRefreshing ? 'আপডেট হচ্ছে…' : 'এখনই রিফ্রেশ'}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'সব নতুন', count: latestCounts?.all },
                    { id: 'bangla', label: 'বাংলা', count: latestCounts?.bangla },
                    { id: 'indian', label: 'ইন্ডিয়ান', count: latestCounts?.indian },
                    { id: 'global', label: 'বিশ্ব', count: latestCounts?.global },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setLatestBucket(sub.id)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                      latestBucket === sub.id
                        ? 'bg-[#251E17] border-[#E8923E] text-[#F2AC63]'
                        : 'bg-[#101215] border-[#2C313C] text-[#A6ACB8] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {sub.label}
                    {typeof sub.count === 'number' && sub.count > 0 ? ` (${sub.count})` : ''}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {FILTERABLE_CATEGORY_SET.has(category) ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-3.5 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#A6ACB8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={
                    category === 'indian_viral'
                      ? 'ইন্ডিয়ান ভাইরাল গান খুঁজুন (যেমন: Arijit, Shreya, Punjabi, Bollywood)…'
                      : category === 'global_viral'
                      ? 'বিশ্ব ভাইরাল গান খুঁজুন (যেমন: Skrillex, Zedd, Pop, Remix, Lo-Fi)…'
                      : category === 'auto_latest'
                      ? 'নতুন সংগৃহীত গানের মধ্যে খুঁজুন…'
                      : 'বাংলা গান, গজল বা ওয়াজ খুঁজুন (যেমন: Kalarab, Abu Rayhan, Azhari, Rabindra)…'
                  }
                  className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#101215] border border-[#323742] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'সব' },
                      { id: 'full', label: 'লং / পূর্ণ' },
                      { id: 'short', label: 'শর্ট গান' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCatalogLength(item.id)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                        catalogLength === item.id
                          ? 'bg-[#E8923E] border-[#E8923E] text-[#101215] font-semibold'
                          : 'bg-[#101215] border-[#2C313C] text-[#A6ACB8] hover:text-[#F3F4F6]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {typeof catalogTotal === 'number' ? (
                  <p className="text-xs text-[#A6ACB8] tabular-nums">
                    মোট <span className="text-[#F2AC63] font-semibold">{catalogTotal}</span> টি ফ্রি অডিও
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {catalogError ? (
            <div className="rounded-2xl bg-[#2A1918] border border-[#E05A47]/40 p-4 text-sm text-[#F3F4F6]">
              {catalogError}
            </div>
          ) : null}

          {catalogTracks.length === 0 && catalogLoading ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-12 px-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#F3F4F6]">আনলিমিটেড ফ্রি গান লোড হচ্ছে…</p>
              <p className="text-xs text-[#A6ACB8]">সরাসরি বাজানোর জন্য গান প্রস্তুত করা হচ্ছে</p>
            </div>
          ) : catalogTracks.length === 0 ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-12 px-6 text-center text-sm text-[#A6ACB8]">
              এই ক্যাটাগরিতে এখন কোনো গান পাওয়া যায়নি। অন্য ক্যাটাগরি নির্বাচন করুন।
            </div>
          ) : (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
              {catalogTracks.map((t) => renderTrackRow(t, catalogTracks))}
            </div>
          )}

          {catalogHasMore && catalogTracks.length > 0 ? (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={catalogLoading}
                onClick={() =>
                  loadCatalog(
                    category,
                    catalogOffset,
                    true,
                    FILTERABLE_CATEGORY_SET.has(category) ? catalogSearch : '',
                    FILTERABLE_CATEGORY_SET.has(category) ? catalogLength : 'all',
                    latestBucket,
                    false
                  )
                }
                className="min-h-[46px] px-6 rounded-xl bg-[#171A1F] border border-[#323742] text-sm font-medium text-[#F3F4F6] hover:border-[#E8923E] disabled:opacity-50"
              >
                {catalogLoading
                  ? 'আরো লোড হচ্ছে…'
                  : typeof catalogTotal === 'number'
                  ? `আরো লোড করুন (${catalogTracks.length} / ${catalogTotal})`
                  : 'আরো গান লোড করুন'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 2. LIVE 24/7 FREE RADIO */}
      {section === 'radio' ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-4 space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (radioInput.trim()) setRadioQuery(radioInput.trim());
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#A6ACB8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  inputMode="search"
                  value={radioInput}
                  onChange={(e) => setRadioInput(e.target.value)}
                  placeholder="যেকোনো দেশের লাইভ FM রেডিও খুঁজুন…"
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-[#101215] border border-[#323742] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold whitespace-nowrap"
              >
                খুঁজুন
              </button>
            </form>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {RADIO_PRESETS.map((preset) => (
                <button
                  key={preset.q}
                  type="button"
                  onClick={() => {
                    setRadioInput('');
                    setRadioQuery(preset.q);
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 ${
                    radioQuery === preset.q
                      ? 'bg-[#251E17] border-[#E8923E] text-[#F2AC63]'
                      : 'bg-[#101215] border-[#262A33] text-[#A6ACB8] hover:text-[#F3F4F6]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {radioError ? (
            <div className="rounded-2xl bg-[#2A1918] border border-[#E05A47]/40 p-4 text-sm text-[#F3F4F6]">
              {radioError}
            </div>
          ) : null}

          {radioLoading ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-12 text-center text-sm text-[#A6ACB8]">
              লাইভ রেডিও স্টেশন খোঁজা হচ্ছে…
            </div>
          ) : radioTracks.length === 0 ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-12 text-center text-sm text-[#A6ACB8]">
              কোনো স্টেশন পাওয়া যায়নি। অন্য নাম লিখে চেষ্টা করুন।
            </div>
          ) : (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
              {radioTracks.map((t) => renderTrackRow(t, radioTracks))}
            </div>
          )}
        </div>
      ) : null}

      {/* 3. FAVORITES & CUSTOM PLAYLISTS */}
      {section === 'playlists' ? (
        <div className="space-y-5">
          {/* Create Playlist */}
          <form
            onSubmit={handleCreatePlaylistSubmit}
            className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-4 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="নতুন প্লেলিস্টের নাম লিখুন (যেমন: রাতের গান)…"
              maxLength={40}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#101215] border border-[#323742] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newPlaylistName.trim()}
              className="min-h-[44px] px-5 rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>প্লেলিস্ট তৈরি</span>
            </button>
          </form>

          {/* Favorites / History / Playlist Chips */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActivePlaylistId(null);
                setShowHistoryMode(false);
              }}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-medium border ${
                activePlaylistId === null && !showHistoryMode
                  ? 'bg-[#251E17] border-[#E8923E] text-[#F2AC63]'
                  : 'bg-[#171A1F] border-[#262A33] text-[#A6ACB8]'
              }`}
            >
              পছন্দের গান ({favorites.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActivePlaylistId(null);
                setShowHistoryMode(true);
              }}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-medium border ${
                activePlaylistId === null && showHistoryMode
                  ? 'bg-[#251E17] border-[#E8923E] text-[#F2AC63]'
                  : 'bg-[#171A1F] border-[#262A33] text-[#A6ACB8]'
              }`}
            >
              শোনার হিস্ট্রি ({recentTracks.length})
            </button>
            {playlists.map((pl) => (
              <div key={pl.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowHistoryMode(false);
                    setActivePlaylistId(pl.id);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-l-xl text-xs font-medium border ${
                    activePlaylistId === pl.id
                      ? 'bg-[#251E17] border-[#E8923E] text-[#F2AC63]'
                      : 'bg-[#171A1F] border-[#262A33] text-[#F3F4F6]'
                  }`}
                >
                  {pl.name} ({pl.tracks.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activePlaylistId === pl.id) setActivePlaylistId(null);
                    onDeletePlaylist(pl.id);
                  }}
                  className="min-h-[40px] px-2.5 rounded-r-xl bg-[#171A1F] border border-l-0 border-[#262A33] text-[#A6ACB8] hover:text-[#E05A47]"
                  aria-label={`${pl.name} মুছুন`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {activePlaylist ? (
            activePlaylist.tracks.length === 0 ? (
              <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-10 px-6 text-center text-sm text-[#A6ACB8]">
                এই প্লেলিস্টে এখনো কোনো গান নেই। যেকোনো গানের পাশে + আইকনে ট্যাপ করে যোগ করুন।
              </div>
            ) : (
              <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
                {activePlaylist.tracks.map((t) =>
                  renderTrackRow(t, activePlaylist.tracks, {
                    onDelete: () => onRemoveTrackFromPlaylist(activePlaylist.id, t.id),
                  })
                )}
              </div>
            )
          ) : showHistoryMode ? (
            recentTracks.length === 0 ? (
              <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-10 px-6 text-center text-sm text-[#A6ACB8]">
                এখনো কোনো শোনার হিস্ট্রি নেই। যেকোনো গান প্লে করলে এখানে জমা থাকবে।
              </div>
            ) : (
              <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
                {recentTracks.map((t) =>
                  renderTrackRow(t, recentTracks, {
                    onDelete: onRemoveHistoryTrack ? () => onRemoveHistoryTrack(t.id) : undefined,
                  })
                )}
              </div>
            )
          ) : favorites.length === 0 ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-10 px-6 text-center space-y-1.5">
              <Heart className="w-6 h-6 text-[#A6ACB8] mx-auto" />
              <p className="text-sm text-[#A6ACB8]">
                যেকোনো গানে হার্ট আইকনে ট্যাপ করলে এখানে স্থায়ীভাবে জমা থাকবে।
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
              {favorites.map((t) => renderTrackRow(t, favorites))}
            </div>
          )}
        </div>
      ) : null}

      {/* 4. DIRECT AUDIO URL / YOUTUBE LINK PLAYER */}
      {section === 'links' ? (
        <div className="space-y-5">
          <form
            onSubmit={handleAddLinkSubmit}
            className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">
                  YouTube বা যেকোনো অডিও লিংক থেকে শুনুন
                </h2>
                <p className="text-xs text-[#A6ACB8] mt-1">
                  YouTube ভিডিও/মিউজিক লিংক অথবা যেকোনো ওয়েবসাইটের সরাসরি MP3 / M4A / রেডিও স্ট্রিম লিংক পেস্ট করুন — সাথে সাথে চলবে এবং সেভ থাকবে।
                </p>
              </div>
              <Link2 className="w-5 h-5 text-[#E8923E] shrink-0" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                inputMode="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://youtu.be/... অথবা https://.../song.mp3"
                className="md:col-span-7 min-h-[46px] px-4 rounded-xl bg-[#101215] border border-[#323742] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
              />
              <input
                type="text"
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder="গানের নাম (ঐচ্ছিক)"
                className="md:col-span-3 min-h-[46px] px-4 rounded-xl bg-[#101215] border border-[#323742] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!linkUrl.trim()}
                className="md:col-span-2 min-h-[46px] px-4 rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                চালান ও সেভ
              </button>
            </div>

            {linkError ? (
              <p className="text-xs text-[#E05A47]">{linkError}</p>
            ) : null}
          </form>

          {customLinks.length === 0 ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-10 px-6 text-center text-sm text-[#A6ACB8]">
              এখনো কোনো YouTube বা ওয়েব অডিও লিংক যোগ করা হয়নি।
            </div>
          ) : (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
              {customLinks.map((t) =>
                renderTrackRow(t, customLinks, {
                  onDelete: () => onRemoveCustomLink(t.id),
                })
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* 5. PERMANENT OFFLINE LOCAL FILES (One-tap Music Folder Scan + IndexedDB) */}
      {section === 'local' ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-4 md:p-5 space-y-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#F3F4F6]">ফোনের সব গান এক ক্লিকে যোগ করুন</h2>
              <p className="text-xs text-[#A6ACB8] leading-relaxed">
                ব্রাউজারের নিরাপত্তার কারণে অনুমতি ছাড়া কোনো ওয়েবসাইট ফোনের ফাইল পড়তে পারে না—তাই নিচের বাটনে ট্যাপ করে একবার আপনার <strong>Music</strong> বা <strong>Download</strong> ফোল্ডার সিলেক্ট করুন। সব গান একসাথে যোগ হয়ে স্থায়ীভাবে সেভ থাকবে।
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (folderScanSupported) {
                    onScanFolder();
                  } else {
                    folderInputRef.current?.click();
                  }
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#E8923E] text-[#101215] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4" />
                <span>পুরো ফোল্ডার স্ক্যান করুন</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl bg-[#101215] border border-[#323742] text-xs sm:text-sm font-medium text-[#F3F4F6] hover:border-[#E8923E] inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>এক বা একাধিক গান</span>
              </button>
              {folderScanSupported ? (
                <button
                  type="button"
                  onClick={onRescanFolder}
                  className="min-h-[44px] px-4 rounded-xl bg-[#101215] border border-[#323742] text-xs sm:text-sm font-medium text-[#A6ACB8] hover:text-[#F3F4F6] whitespace-nowrap"
                >
                  ফোল্ডার রিফ্রেশ
                </button>
              ) : null}
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#788090] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              placeholder="অফলাইন গান খুঁজুন…"
              className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-[#171A1F] border border-[#2D313B] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
            />
          </div>

          {filteredLocalTracks.length === 0 ? (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-10 px-6 text-center space-y-2">
              <p className="text-sm font-semibold text-[#F3F4F6]">কোনো অফলাইন ফাইল যোগ করা হয়নি</p>
              <p className="text-xs text-[#A6ACB8]">উপরের “পুরো ফোল্ডার স্ক্যান করুন” বাটনে ট্যাপ করুন অথবা “আনলিমিটেড ফ্রি” ট্যাবে গিয়ে সরাসরি গান শুনুন।</p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] overflow-hidden divide-y divide-[#22262E]">
              {filteredLocalTracks.map((t) =>
                renderTrackRow(t, filteredLocalTracks, {
                  onDelete: () => onRemoveLocalTrack(t.id),
                })
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Playlist Picker Dialog */}
      {playlistPickerTrack ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="প্লেলিস্টে যোগ করুন"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/75"
            onClick={() => setPlaylistPickerTrack(null)}
            aria-label="বন্ধ করুন"
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-[#171A1F] border border-[#323742] p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#F3F4F6] truncate">
              প্লেলিস্টে যোগ: {playlistPickerTrack.title}
            </h3>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onAddTrackToPlaylist(pl.id, playlistPickerTrack);
                    setPlaylistPickerTrack(null);
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#101215] border border-[#262A33] hover:border-[#E8923E] text-left text-sm text-[#F3F4F6] flex items-center justify-between"
                >
                  <span className="truncate">{pl.name}</span>
                  <span className="text-xs text-[#A6ACB8] tabular-nums">{pl.tracks.length}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
