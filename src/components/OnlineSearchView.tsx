import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Heart,
  History,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AudioTrack } from '../types';
import { formatTime, POPULAR_SEARCH_TERMS } from '../lib/constants';

const SEARCH_HISTORY_KEY = 'airtune.searchHistory.v1';

function loadSearchHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 16)
      : [];
  } catch {
    return [];
  }
}

function saveSearchHistory(items: string[]) {
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(items.slice(0, 16)));
  } catch {
    // Ignore quota errors
  }
}

interface OnlineSearchViewProps {
  favorites: AudioTrack[];
  recentTracks: AudioTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: AudioTrack, queue: AudioTrack[]) => void;
  onToggleFavorite: (track: AudioTrack) => void;
}

type SearchSource = 'all' | 'full' | 'short' | 'itunes';

function formatPlayCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(count >= 100_000 ? 0 : 1)}K`;
  }
  return String(count);
}

export function OnlineSearchView({
  favorites,
  recentTracks,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onToggleFavorite,
}: OnlineSearchViewProps) {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<SearchSource>('all');
  const [results, setResults] = useState<AudioTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [activeQueryLabel, setActiveQueryLabel] = useState('জনপ্রিয় ফ্রি গান');
  const [correctedQuery, setCorrectedQuery] = useState<string | null>(null);
  const lastFetchedQueryRef = useRef<string>('');
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadSearchHistory());
  const searchAbortRef = useRef<AbortController | null>(null);

  const favoriteIds = useMemo(() => new Set(favorites.map((t) => t.id)), [favorites]);

  const recordSearchTerm = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 16);
      saveSearchHistory(next);
      return next;
    });
  };

  const removeSearchHistoryItem = (term: string) => {
    setSearchHistory((prev) => {
      const next = prev.filter((item) => item !== term);
      saveSearchHistory(next);
      return next;
    });
  };

  const clearAllSearchHistory = () => {
    setSearchHistory([]);
    saveSearchHistory([]);
  };

  useEffect(() => {
    let cancelled = false;
    const loadTrending = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/trending');
        if (!res.ok) throw new Error('network');
        const data = (await res.json()) as { tracks?: AudioTrack[] };
        if (!cancelled) {
          setResults(Array.isArray(data.tracks) ? data.tracks : []);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setError('অনলাইন ফ্রি গানের তালিকা লোড করা যায়নি। উপরে সার্চ করে দেখুন।');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadTrending();
    return () => {
      cancelled = true;
      searchAbortRef.current?.abort();
    };
  }, []);

  const performSearch = async (term: string, src: SearchSource = source, nextOffset = 0, append = false) => {
    const clean = term.trim();
    if (!clean) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 14000);

    if (!append) {
      recordSearchTerm(clean);
      setCorrectedQuery(null);
    }
    setLoading(true);
    setError(null);
    setHasSearched(true);
    setActiveQueryLabel(`“${clean}” এর ফলাফল`);
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(clean)}&source=${encodeURIComponent(src)}&offset=${nextOffset}`,
        { signal: controller.signal }
      );
      const data = (await res.json()) as {
        tracks?: AudioTrack[];
        correctedQuery?: string | null;
        hasMore?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'সার্চ করতে সমস্যা হয়েছে।');
        if (!append) setResults([]);
        return;
      }
      if (!append) {
        setCorrectedQuery(data.correctedQuery || null);
        lastFetchedQueryRef.current = clean.toLowerCase();
      }
      const incoming = Array.isArray(data.tracks) ? data.tracks : [];
      setResults((prev) => {
        if (!append) return incoming;
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...incoming.filter((i) => !seen.has(i.id))];
      });
      setOffset(nextOffset + incoming.length);
      setHasMore(Boolean(data.hasMore) && incoming.length > 0);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (searchAbortRef.current === controller) {
          setError('সার্চ করতে বেশি সময় লাগছে। আবার চেষ্টা করুন।');
        }
        return;
      }
      setError('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
      if (!append) setResults([]);
    } finally {
      window.clearTimeout(timeoutId);
      if (searchAbortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performSearch(query, 'all');
  };

  const handleSourceChange = (nextSource: SearchSource) => {
    setSource(nextSource);
    const clean = query.trim();
    // Instant client-side filter switching when results for this query are already loaded!
    if (clean && results.length > 0 && lastFetchedQueryRef.current === clean.toLowerCase()) {
      return;
    }
    if (clean) {
      performSearch(clean, 'all');
    }
  };

  const filteredResults = useMemo(() => {
    if (source === 'all') return results;
    if (source === 'full') return results.filter((t) => t.isFullTrack && t.durationSec >= 150);
    if (source === 'short') return results.filter((t) => t.durationSec > 0 && t.durationSec < 150);
    return results.filter((t) => t.source === 'itunes');
  }, [results, source]);

  return (
    <div className="space-y-6">
      {/* Solid Matte Header & Search Form (zero backdrop-blur / type=search glitches on Android) */}
      <section className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-8 space-y-5">
        <div className="space-y-1.5">
          <p className="text-xs text-[#A6ACB8]">
            ১০০% ফ্রি · কোনো সাবস্ক্রিপশন বা API কী লাগবে না
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#F3F4F6]">
            অনলাইনে ফ্রি গান খুঁজুন ও শুনুন
          </h1>
          <p className="text-sm text-[#A6ACB8] leading-relaxed">
            Audius ও Archive ফ্রি লাইব্রেরি থেকে পূর্ণ দৈর্ঘ্যের গান এবং iTunes থেকে যেকোনো বাংলা বা আন্তর্জাতিক গানের ফ্রি প্রিভিউ শুনুন।
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#A6ACB8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="গানের নাম বা শিল্পী লিখুন (যেমন: Arijit, Artcell)…"
              className="w-full min-h-[48px] pl-11 pr-10 rounded-xl bg-[#101215] border border-[#323742] text-sm text-[#F3F4F6] placeholder:text-[#788090] focus:border-[#E8923E] focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[#A6ACB8] hover:text-[#F3F4F6]"
                aria-label="মুছে ফেলুন"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="min-h-[48px] px-6 rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold hover:bg-[#F2AC63] disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'খুঁজছে…' : 'খুঁজুন'}</span>
          </button>
        </form>

        {/* User Search History (with per-item delete & clear all) */}
        <div className="space-y-2.5 pt-1">
          {searchHistory.length > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A6ACB8]">
                  <History className="w-3.5 h-3.5 text-[#E8923E]" />
                  <span>সাম্প্রতিক সার্চ ({searchHistory.length})</span>
                </span>
                <button
                  type="button"
                  onClick={clearAllSearchHistory}
                  className="inline-flex items-center gap-1 text-xs text-[#A6ACB8] hover:text-[#E05A47] px-2 py-1 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>সব মুছুন</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {searchHistory.map((term) => (
                  <div
                    key={term}
                    className="inline-flex items-center rounded-lg bg-[#101215] border border-[#2C313C] hover:border-[#E8923E]/70 transition-colors overflow-hidden max-w-full"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(term);
                        performSearch(term, 'all');
                      }}
                      className="min-h-[38px] pl-3 pr-1.5 text-xs font-medium text-[#D1D5DB] hover:text-[#F3F4F6] truncate max-w-[180px]"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSearchHistoryItem(term)}
                      className="min-h-[38px] min-w-[34px] flex items-center justify-center text-[#788090] hover:text-[#E05A47] hover:bg-[#1E2228] transition-colors"
                      aria-label={`${term} হিস্ট্রি মুছুন`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#788090] mr-1">জনপ্রিয়:</span>
              {POPULAR_SEARCH_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setQuery(term);
                    performSearch(term, 'all');
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#101215] border border-[#2C313C] text-xs font-medium text-[#D1D5DB] hover:text-[#F3F4F6] hover:border-[#E8923E] transition-colors whitespace-nowrap"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recently Played Quick Resume Strip */}
      {recentTracks.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
            <Clock className="w-4 h-4 text-[#E8923E]" />
            <h2>সাম্প্রতিক শোনা গান</h2>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {recentTracks.slice(0, 6).map((track) => {
              const active = track.id === currentTrackId;
              return (
                <button
                  key={`recent-${track.id}`}
                  type="button"
                  onClick={() => onPlayTrack(track, recentTracks)}
                  className={`w-48 shrink-0 rounded-2xl p-2.5 border text-left flex items-center gap-2.5 transition-colors ${
                    active
                      ? 'bg-[#251E17] border-[#E8923E]'
                      : 'bg-[#171A1F] border-[#262A33] hover:border-[#3A404E]'
                  }`}
                >
                  <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#20242B] shrink-0 flex items-center justify-center">
                    {track.artworkUrl ? (
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music2 className="w-4 h-4 text-[#E8923E]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#F3F4F6] truncate">{track.title}</p>
                    <p className="text-[11px] text-[#A6ACB8] truncate">{track.artist}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Source Filter & Count */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1 p-1 rounded-xl bg-[#171A1F] border border-[#262A33] w-full sm:w-fit">
          {(
            [
              { id: 'all', label: 'সব ফ্রি গান' },
              { id: 'full', label: 'পূর্ণ গান (লং)' },
              { id: 'short', label: 'শর্ট গান' },
              { id: 'itunes', label: 'প্রিভিউ (৩০ সে.)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSourceChange(item.id)}
              className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center justify-center ${
                source === item.id
                  ? 'bg-[#E8923E] text-[#101215] font-semibold'
                  : 'text-[#A6ACB8] hover:text-[#F3F4F6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-[#A6ACB8] tabular-nums">
            {activeQueryLabel} · {filteredResults.length} টি গান
          </p>
          {hasSearched && query.trim() ? (
            <a
              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-[#E8923E] hover:text-[#F2AC63] underline underline-offset-2 whitespace-nowrap"
            >
              YouTube-এ মূল ভিডিও খুঁজুন
            </a>
          ) : null}
        </div>
      </div>

      {/* Error State with Retry */}
      {error ? (
        <div className="rounded-2xl bg-[#2A1918] border border-[#E05A47]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-[#F3F4F6]">
          <span>{error}</span>
          {query.trim() ? (
            <button
              type="button"
              onClick={() => performSearch(query, 'all')}
              className="min-h-[38px] px-4 rounded-xl bg-[#20242B] border border-[#323742] text-xs font-semibold text-[#F3F4F6] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Auto-corrected spelling banner */}
      {correctedQuery && !loading ? (
        <div className="rounded-xl bg-[#231D17] border border-[#E8923E]/40 px-3.5 py-2.5 text-xs text-[#F2AC63]">
          বানান হালকা ভুল বা অগোছালো ছিল — স্বয়ংক্রিয়ভাবে{' '}
          <strong className="font-semibold text-[#F3F4F6]">“{correctedQuery}”</strong> দিয়ে পূর্ণ গান দেখানো হচ্ছে।
        </div>
      ) : null}

      {/* Results (zero animate-pulse skeletons to eliminate WebView static glitch) */}
      {loading ? (
        <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-12 px-6 text-center space-y-2">
          <p className="text-sm font-semibold text-[#F3F4F6]">ফ্রি পূর্ণ গান খোঁজা হচ্ছে…</p>
          <p className="text-xs text-[#A6ACB8]">Archive, Audius ও iTunes থেকে ফলাফল লোড হচ্ছে</p>
        </div>
      ) : filteredResults.length === 0 ? (
        <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] py-12 px-6 text-center space-y-3">
          <Music2 className="w-8 h-8 text-[#788090] mx-auto" />
          <p className="text-sm font-semibold text-[#F3F4F6]">
            {hasSearched ? 'কোনো পূর্ণ গান খুঁজে পাওয়া যায়নি' : 'এই মুহূর্তে কোনো গান দেখানো যাচ্ছে না'}
          </p>
          <p className="text-xs text-[#A6ACB8]">
            অন্য বানানে বা শিল্পীর নাম লিখে আবার চেষ্টা করুন।
          </p>
          {hasSearched && (source === 'full' || source === 'short') && query.trim() ? (
            <button
              type="button"
              onClick={() => handleSourceChange('all')}
              className="min-h-[42px] px-5 rounded-xl bg-[#E8923E] text-[#101215] text-xs font-semibold"
            >
              সব ফ্রি গান দেখুন
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredResults.map((track) => {
            const active = track.id === currentTrackId;
            const fav = favoriteIds.has(track.id);
            return (
              <div
                key={track.id}
                className={`rounded-2xl border p-3 flex items-center justify-between gap-3 transition-colors ${
                  active
                    ? 'bg-[#231D17] border-[#E8923E]'
                    : 'bg-[#171A1F] border-[#262A33] hover:bg-[#1E2228]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, filteredResults)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#20242B] border border-[#2D313B] shrink-0 relative flex items-center justify-center">
                    {track.artworkUrl ? (
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music2 className="w-5 h-5 text-[#E8923E]" />
                    )}
                    {active ? (
                      <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                        {isPlaying ? (
                          <Pause className="w-5 h-5 text-white fill-current" />
                        ) : (
                          <Play className="w-5 h-5 text-white fill-current ml-0.5" />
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
                      {track.artist}
                    </p>
                    <p className={`text-[11px] truncate mt-0.5 tabular-nums ${active ? 'text-[#D6B490]' : 'text-[#788090]'}`}>
                      <span>
                        {!track.isFullTrack
                          ? '৩০ সে. প্রিভিউ'
                          : track.durationSec > 0 && track.durationSec < 150
                          ? 'শর্ট গান'
                          : 'পূর্ণ ফ্রি গান'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {track.source === 'archive'
                          ? 'Archive'
                          : track.source === 'audius'
                          ? 'Audius'
                          : 'iTunes'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{formatTime(track.durationSec)}</span>
                      {typeof track.playCount === 'number' && track.playCount > 0 ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className={active ? 'text-[#F2AC63]' : 'text-[#A6ACB8]'}>
                            {formatPlayCount(track.playCount)} শোনা
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(track)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[#262A33] transition-colors shrink-0"
                  aria-label={fav ? 'পছন্দ থেকে সরান' : 'পছন্দে যোগ করুন'}
                >
                  <Heart
                    className={`w-4 h-4 ${fav ? 'fill-[#E8923E] text-[#E8923E]' : 'text-[#A6ACB8]'}`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {hasSearched && hasMore && filteredResults.length > 0 && source !== 'itunes' ? (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => performSearch(query, 'all', offset, true)}
            className="min-h-[46px] px-6 rounded-xl bg-[#171A1F] border border-[#323742] text-sm font-medium text-[#F3F4F6] hover:border-[#E8923E] disabled:opacity-50"
          >
            {loading ? 'আরো লোড হচ্ছে…' : 'আরো গান লোড করুন'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
