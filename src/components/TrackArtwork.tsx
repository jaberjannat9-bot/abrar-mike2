import { useEffect, useState } from 'react';
import { Music2, Radio, Youtube } from 'lucide-react';
import type { AudioTrack } from '../types';

const resolvedArtworkCache = new Map<string, string | null>();
const inflightArtwork = new Map<string, Promise<string | null>>();

function isArchiveWaveformPlaceholder(url: string | undefined): boolean {
  return Boolean(url && url.includes('archive.org/services/img/'));
}

function shouldSkipAutoLookup(track: AudioTrack): boolean {
  if (track.source === 'local' || track.source === 'radio' || track.source === 'youtube') {
    return true;
  }
  if (track.genre === 'বাংলা ওয়াজ') return true;
  return false;
}

function getCacheKey(track: AudioTrack): string {
  return `${track.title.trim().toLowerCase()}::${(track.artist || '').trim().toLowerCase().slice(0, 24)}`;
}

async function fetchRealArtwork(track: AudioTrack): Promise<string | null> {
  const key = getCacheKey(track);
  if (resolvedArtworkCache.has(key)) {
    return resolvedArtworkCache.get(key) ?? null;
  }
  const existing = inflightArtwork.get(key);
  if (existing) return existing;

  const task = (async () => {
    try {
      const params = new URLSearchParams({
        title: track.title,
        artist: track.artist || '',
      });
      const res = await fetch(`/api/artwork?${params.toString()}`);
      if (!res.ok) {
        resolvedArtworkCache.set(key, null);
        return null;
      }
      const data = (await res.json()) as { artworkUrl?: string | null };
      const url = typeof data.artworkUrl === 'string' && data.artworkUrl.startsWith('https://')
        ? data.artworkUrl
        : null;
      if (resolvedArtworkCache.size > 600) {
        const first = resolvedArtworkCache.keys().next().value;
        if (first) resolvedArtworkCache.delete(first);
      }
      resolvedArtworkCache.set(key, url);
      return url;
    } catch {
      resolvedArtworkCache.set(key, null);
      return null;
    } finally {
      inflightArtwork.delete(key);
    }
  })();

  inflightArtwork.set(key, task);
  return task;
}

interface TrackArtworkProps {
  track: AudioTrack;
  imgClassName?: string;
  iconClassName?: string;
}

export function TrackArtwork({
  track,
  imgClassName = 'w-full h-full object-cover',
  iconClassName = 'w-5 h-5 text-[#E8923E]',
}: TrackArtworkProps) {
  const cacheKey = getCacheKey(track);
  const cachedUpgrade = resolvedArtworkCache.get(cacheKey);
  const initialSrc =
    cachedUpgrade !== undefined && cachedUpgrade !== null
      ? cachedUpgrade
      : track.artworkUrl || '';

  const [src, setSrc] = useState<string>(initialSrc);
  const [failed, setFailed] = useState(false);
  const [triedLookup, setTriedLookup] = useState(cachedUpgrade !== undefined);

  useEffect(() => {
    const cached = resolvedArtworkCache.get(cacheKey);
    const nextSrc =
      cached !== undefined && cached !== null ? cached : track.artworkUrl || '';
    setSrc(nextSrc);
    setFailed(false);
    setTriedLookup(cached !== undefined);

    const needsAutoUpgrade =
      !shouldSkipAutoLookup(track) &&
      cached === undefined &&
      !track.hasRealArtwork &&
      (!track.artworkUrl || isArchiveWaveformPlaceholder(track.artworkUrl));

    if (!needsAutoUpgrade) return;

    let cancelled = false;
    fetchRealArtwork(track).then((found) => {
      if (cancelled) return;
      setTriedLookup(true);
      if (found) {
        setSrc(found);
        setFailed(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, track.artworkUrl, track.hasRealArtwork, track.source, track.genre, track.title, track.artist]);

  const handleError = () => {
    if (!triedLookup && !shouldSkipAutoLookup(track)) {
      setTriedLookup(true);
      fetchRealArtwork(track).then((found) => {
        if (found && found !== src) {
          setSrc(found);
          setFailed(false);
        } else {
          setFailed(true);
        }
      });
      return;
    }
    setFailed(true);
  };

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={track.title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={handleError}
        className={imgClassName}
      />
    );
  }

  if (track.source === 'radio') {
    return <Radio className={iconClassName} />;
  }
  if (track.source === 'youtube') {
    return <Youtube className={iconClassName} />;
  }
  return <Music2 className={iconClassName} />;
}
