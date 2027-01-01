import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

type NormalizedTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  artworkUrl: string;
  streamUrl: string;
  proxyEligible: boolean;
  source: 'itunes' | 'audius' | 'archive' | 'radio';
  isFullTrack: boolean;
  isLive?: boolean;
  genre: string;
  playCount?: number;
  releaseDate?: string;
  autoBucket?: 'bangla' | 'indian' | 'global';
  isAutoLatest?: boolean;
  hasRealArtwork?: boolean;
};

type ITunesResult = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  trackTimeMillis?: number;
  artworkUrl100?: string;
  previewUrl?: string;
  primaryGenreName?: string;
};

type AudiusTrack = {
  id?: string;
  title?: string;
  user?: { name?: string; handle?: string };
  duration?: number;
  artwork?: { '1000x1000'?: string; '480x480'?: string; '150x150'?: string };
  genre?: string;
  is_streamable?: boolean;
  play_count?: number;
  favorite_count?: number;
};

type RadioStation = {
  stationuuid?: string;
  name?: string;
  url_resolved?: string;
  url?: string;
  favicon?: string;
  country?: string;
  tags?: string;
  bitrate?: number;
};

const ALLOWED_PROXY_HOSTS = ['audio-ssl.itunes.apple.com', 'archive.org', 'api.audius.co'];

function isAllowedProxyUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      ALLOWED_PROXY_HOSTS.includes(host) ||
      host.endsWith('.mzstatic.com') ||
      host.endsWith('.archive.org') ||
      host.endsWith('.audius.co')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 7500): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'AirTuneAudioApp/1.0',
        Accept: 'application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function mapAudiusList(items: AudiusTrack[]): NormalizedTrack[] {
  return items
    .filter((item): item is AudiusTrack & { id: string; title: string } =>
      Boolean(item.id && item.title && item.is_streamable !== false)
    )
    .map((item) => {
      const artworkUrl =
        item.artwork?.['1000x1000'] || item.artwork?.['480x480'] || item.artwork?.['150x150'] || '';
      return {
        id: `audius-${item.id}`,
        title: item.title.replace(/[_]+/g, ' ').trim(),
        artist: item.user?.name || item.user?.handle || 'স্বাধীন শিল্পী',
        album: 'Audius ফ্রি স্ট্রিম',
        durationSec: typeof item.duration === 'number' ? item.duration : 180,
        artworkUrl,
        hasRealArtwork: Boolean(artworkUrl),
        streamUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=AirTune`,
        proxyEligible: true,
        source: 'audius' as const,
        isFullTrack: true,
        genre: item.genre || 'ইন্ডি',
        playCount:
          typeof item.play_count === 'number' && Number.isFinite(item.play_count) && item.play_count > 0
            ? Math.round(item.play_count)
            : undefined,
      };
    });
}

async function searchITunes(query: string, limit = 18): Promise<NormalizedTrack[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=${limit}`;
  const res = await fetchWithTimeout(url, 6500);
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: ITunesResult[] };
  if (!Array.isArray(data.results)) return [];

  return data.results
    .filter((item): item is ITunesResult & { previewUrl: string; trackName: string } =>
      Boolean(item.previewUrl && item.trackName)
    )
    .map((item) => ({
      id: `itunes-${item.trackId ?? Math.random().toString(36).slice(2)}`,
      title: item.trackName,
      artist: item.artistName || 'অজানা শিল্পী',
      album: item.collectionName || 'সিঙ্গেল',
      durationSec: 30,
      artworkUrl: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '400x400bb') : '',
      streamUrl: item.previewUrl,
      proxyEligible: isAllowedProxyUrl(item.previewUrl) !== null,
      source: 'itunes' as const,
      isFullTrack: false,
      genre: item.primaryGenreName || 'সংগীত',
    }));
}

async function searchAudius(query: string, limit = 16, offset = 0): Promise<NormalizedTrack[]> {
  const url = `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=AirTune&limit=${limit}&offset=${offset}`;
  const res = await fetchWithTimeout(url, 7000);
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: AudiusTrack[] };
  return Array.isArray(data.data) ? mapAudiusList(data.data) : [];
}

async function trendingAudius(genre: string, limit = 20, offset = 0): Promise<NormalizedTrack[]> {
  const params = new URLSearchParams({
    app_name: 'AirTune',
    limit: String(limit),
    offset: String(offset),
  });
  if (genre && genre !== 'all') {
    params.set('genre', genre);
  }
  const url = `https://api.audius.co/v1/tracks/trending?${params.toString()}`;
  const res = await fetchWithTimeout(url, 7000);
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: AudiusTrack[] };
  return Array.isArray(data.data) ? mapAudiusList(data.data) : [];
}

type ArchiveDoc = {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  downloads?: number | string;
};

type ArchiveFile = {
  name?: string;
  title?: string;
  artist?: string;
  album?: string;
  length?: string | number;
  size?: string | number;
  format?: string;
  source?: string;
};

const archiveSearchCache = new Map<string, { expires: number; tracks: NormalizedTrack[] }>();

function parseArchiveLengthSec(val: string | number | undefined): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val !== 'string') return 0;
  const trimmed = val.trim();
  if (!trimmed) return 0;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number(p) || 0);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function cleanTrackTitle(raw: string): string {
  return raw
    .replace(/\.[^/.]+$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstText(val: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(val)) return val.find((x) => typeof x === 'string' && x.trim())?.trim() || fallback;
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

async function resolveArchiveItem(
  docItem: ArchiveDoc,
  queryTokens: string[],
  maxPerItem: number
): Promise<NormalizedTrack[]> {
  const id = docItem.identifier;
  if (!id || !/^[a-zA-Z0-9._-]+$/.test(id)) return [];

  try {
    const metaRes = await fetchWithTimeout(`https://archive.org/metadata/${encodeURIComponent(id)}`, 2800);
    if (!metaRes.ok) return [];
    const meta = (await metaRes.json()) as {
      files?: ArchiveFile[];
      metadata?: { title?: string | string[]; creator?: string | string[]; subject?: string | string[] };
    };
    const files = Array.isArray(meta.files) ? meta.files : [];
    const audioFiles = files.filter((f) => {
      if (!f.name || !/\.(mp3|m4a|ogg)$/i.test(f.name)) return false;
      const lower = f.name.toLowerCase();
      // Skip auto-generated low-bitrate duplicates when original exists
      if (lower.includes('_64kb.') || lower.includes('_vbr.')) return false;
      const sizeBytes = Number(f.size) || 0;
      if (sizeBytes > 0 && sizeBytes < 120_000) return false;
      if (sizeBytes > 45_000_000) return false;
      return true;
    });

    if (audioFiles.length === 0) return [];

    // Prefer files whose name/title matches query tokens and are full song length (45s..900s)
    const scored = audioFiles
      .map((f) => {
        const nameLower = `${f.name || ''} ${f.title || ''}`.toLowerCase();
        const matchScore = queryTokens.reduce((acc, tok) => (nameLower.includes(tok) ? acc + 2 : acc), 0);
        const len = parseArchiveLengthSec(f.length);
        const isSongLength = len >= 45 && len <= 900 ? 1 : 0;
        const isMp3 = /\.mp3$/i.test(f.name || '') ? 1 : 0;
        return { f, len, score: matchScore * 10 + isSongLength * 3 + isMp3 };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, maxPerItem);

    const itemTitle = firstText(meta.metadata?.title || docItem.title, 'পূর্ণ ফ্রি গান');
    const itemCreator = firstText(meta.metadata?.creator || docItem.creator, 'Archive অডিও');
    const itemGenre = firstText(meta.metadata?.subject, 'পূর্ণ গান').split(/[;,]/)[0].trim().slice(0, 40) || 'পূর্ণ গান';
    // Prefer true uploader-provided original cover art (skip auto-generated derivative waveform PNGs)
    const origImages = files.filter((f) => {
      if (!f.name || !/\.(jpg|jpeg|png|webp)$/i.test(f.name)) return false;
      if (f.source && f.source !== 'original') return false;
      const low = f.name.toLowerCase();
      if (low.includes('spectrogram') || low.includes('_thumb') || low.includes('__ia_thumb')) return false;
      const sizeBytes = Number(f.size) || 0;
      if (sizeBytes > 0 && sizeBytes < 4_000) return false;
      return true;
    });
    origImages.sort((a, b) => {
      const score = (img: ArchiveFile) => {
        const l = (img.name || '').toLowerCase();
        const named = /(cover|front|folder|poster|banner|album|art|jacket|img)/.test(l) ? 10 : 0;
        const itemImg = (img.format || '').toLowerCase().includes('item image') ? 5 : 0;
        const jpg = /\.(jpg|jpeg)$/i.test(l) ? 3 : 0;
        return named + itemImg + jpg;
      };
      return score(b) - score(a);
    });
    const bestOrigImg = origImages[0]?.name;
    let artworkUrl = bestOrigImg
      ? `https://archive.org/download/${encodeURIComponent(id)}/${bestOrigImg
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/')}`
      : `https://archive.org/services/img/${encodeURIComponent(id)}`;
    let hasRealArtwork = Boolean(bestOrigImg);

    // If a Bangla Waz / Tafsir lecture has no original uploader cover, auto-assign speaker portrait or tasteful Waz banner
    if (!hasRealArtwork) {
      const wazHay = `${itemTitle} ${itemCreator} ${itemGenre}`.toLowerCase();
      if (/zakir\s*naik|জাকির\s*নায়েক|জাকির\s*নায়েক/.test(wazHay)) {
        artworkUrl =
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6e/Dr_Zakir_Naik_%28cropped%29_2.jpg/500px-Dr_Zakir_Naik_%28cropped%29_2.jpg';
        hasRealArtwork = true;
      } else if (/azhari|আজহারী|আজহারি/.test(wazHay)) {
        artworkUrl =
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Mizanur_Rahman_Azhari_in_2023.png/500px-Mizanur_Rahman_Azhari_in_2023.png';
        hasRealArtwork = true;
      } else if (/olipuri|ওলীপুরী|ওলিপুরী|অলিপুরী/.test(wazHay)) {
        artworkUrl =
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a0/Nurul_Islam_Olipuri.jpg/500px-Nurul_Islam_Olipuri.jpg';
        hasRealArtwork = true;
      } else if (/waz|ওয়াজ|ওয়াজ|tafsir|tafseer|boyan|বয়ান|বয়ান|তাফসির|তাফসীর/.test(wazHay)) {
        artworkUrl = /tafsir|tafseer|quran|surah|তাফসির|তাফসীর|কুরআন|সূরা/.test(wazHay)
          ? '/assets/waz/waz-tafsir.jpg'
          : /ramadan|namaz|jannah|dua|রামাদান|রমজান|নামাজ|জান্নাত|দোয়া|মসজিদ/.test(wazHay)
          ? '/assets/waz/waz-mosque.jpg'
          : '/assets/waz/waz-mahfil.jpg';
        hasRealArtwork = true;
      }
    }
    const rawDownloads = Number(docItem.downloads);
    const playCount = Number.isFinite(rawDownloads) && rawDownloads > 0 ? Math.round(rawDownloads) : undefined;

    return scored.map(({ f, len }) => {
      const fileName = f.name as string;
      const encodedPath = fileName.split('/').map((seg) => encodeURIComponent(seg)).join('/');
      const rawTitle = f.title?.trim() || (audioFiles.length === 1 ? itemTitle : cleanTrackTitle(fileName));
      const cleanedTitle = cleanTrackTitle(rawTitle);
      const displayTitle =
        !cleanedTitle || /^\d+$/.test(cleanedTitle)
          ? `${itemTitle} (${cleanedTitle || 'অডিও'})`
          : cleanedTitle;
      return {
        id: `archive-${id}-${encodedPath.slice(0, 60)}`,
        title: displayTitle,
        artist: f.artist?.trim() || itemCreator,
        album: f.album?.trim() || itemTitle,
        durationSec: len > 0 ? len : 210,
        artworkUrl,
        hasRealArtwork,
        streamUrl: `https://archive.org/download/${encodeURIComponent(id)}/${encodedPath}`,
        proxyEligible: true,
        source: 'archive' as const,
        isFullTrack: true,
        genre: itemGenre,
        playCount,
      };
    });
  } catch {
    return [];
  }
}

const TYPO_MAP: Record<string, string> = {
  gaan: 'song',
  gan: 'song',
  arjit: 'arijit',
  arijt: 'arijit',
  sing: 'singh',
  artcel: 'artcell',
  artsell: 'artcell',
  warfez: 'warfaze',
  warfaz: 'warfaze',
  habibw: 'habib wahid',
  hbib: 'habib',
  wahd: 'wahid',
  thsan: 'tahsan',
  tahsn: 'tahsan',
  kfa: 'kufa',
  kuafa: 'kufa',
  wlo: 'walo',
  wala: 'walo',
  mujhe: 'mujhe',
  mjhe: 'mujhe',
  muzhe: 'mujhe',
  atifaslam: 'atif aslam',
  shreya: 'shreya',
  shrea: 'shreya',
  lofi: 'lo-fi',
  nashed: 'nasheed',
  nashid: 'nasheed',
  naat: 'naat',
  gazal: 'ghazal',
};

function normalizeSearchQuery(raw: string): string {
  const cleaned = raw
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return raw.trim();
  const tokens = cleaned.split(' ').map((tok) => {
    const low = tok.toLowerCase();
    return TYPO_MAP[low] || tok;
  });
  return tokens.join(' ').replace(/\s+/g, ' ').trim();
}

function similarityScore(a: string, b: string): number {
  const sa = a.toLowerCase().trim();
  const sb = b.toLowerCase().trim();
  if (!sa || !sb) return 0;
  if (sb.includes(sa) || sa.includes(sb)) return 1;
  const toksA = sa.split(/\s+/).filter((t) => t.length >= 2);
  if (toksA.length === 0) return 0;
  let matches = 0;
  for (const t of toksA) {
    if (sb.includes(t)) {
      matches += 1;
    } else if (t.length >= 3 && sb.includes(t.slice(0, 3))) {
      matches += 0.5;
    }
  }
  return matches / toksA.length;
}

function extractCorrectedQueryFromITunes(rawQuery: string, itunesTracks: NormalizedTrack[]): string | null {
  if (itunesTracks.length === 0) return null;
  const top = itunesTracks[0];
  const rawLower = rawQuery.toLowerCase().trim();
  const cleanTitle = top.title.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const primaryArtist = top.artist.split(/[,&]/)[0].trim();

  const titleSim = similarityScore(rawLower, cleanTitle);
  const artistSim = similarityScore(rawLower, primaryArtist);

  if (artistSim >= 0.7 && primaryArtist.length >= 3 && primaryArtist.toLowerCase() !== rawLower) {
    // User likely typed an artist name with a slight typo (e.g. "arjit sing" -> "Arijit Singh")
    if (titleSim < 0.7) return primaryArtist;
  }
  if (titleSim >= 0.5 && cleanTitle.length >= 3 && cleanTitle.toLowerCase() !== rawLower) {
    return cleanTitle.split(' ').slice(0, 5).join(' ');
  }
  if (primaryArtist.length >= 3 && primaryArtist.toLowerCase() !== rawLower) {
    return primaryArtist;
  }
  return null;
}

async function searchArchiveAudio(
  query: string,
  limit = 16,
  offset = 0,
  broadOr = false
): Promise<NormalizedTrack[]> {
  const clean = query.trim();
  if (!clean) return [];
  const page = Math.floor(offset / 12) + 1;
  const cacheKey = `${clean.toLowerCase()}::${page}::${limit}::${broadOr ? 'or' : 'and'}`;
  const cached = archiveSearchCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.tracks;
  }

  const safeQ = clean.replace(/[()"'\\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!safeQ) return [];
  const tokens = safeQ
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const luceneBody =
    broadOr && tokens.length >= 2
      ? tokens.slice(0, 4).map((t) => `"${t}"`).join(' OR ')
      : safeQ;
  const luceneQuery = `mediatype:audio AND (${luceneBody})`;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    luceneQuery
  )}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=downloads&sort[]=downloads+desc&rows=10&page=${page}&output=json`;

  const res = await fetchWithTimeout(url, 7000);
  if (!res.ok) return [];
  const data = (await res.json()) as { response?: { docs?: ArchiveDoc[] } };
  const docs = Array.isArray(data.response?.docs) ? data.response.docs : [];
  if (docs.length === 0) return [];

  // Pick up to 3 tracks per top 5 items so search stays super fast (~1s) and diverse
  const settled = await Promise.allSettled(
    docs.slice(0, 5).map((d) => resolveArchiveItem(d, tokens, 3))
  );

  const tracks: NormalizedTrack[] = [];
  const seen = new Set<string>();
  for (const entry of settled) {
    if (entry.status === 'fulfilled') {
      for (const t of entry.value) {
        if (!seen.has(t.streamUrl)) {
          seen.add(t.streamUrl);
          tracks.push(t);
        }
      }
    }
  }

  const sliced = tracks.slice(0, limit);
  if (archiveSearchCache.size > 80) {
    const firstKey = archiveSearchCache.keys().next().value;
    if (firstKey) archiveSearchCache.delete(firstKey);
  }
  archiveSearchCache.set(cacheKey, { expires: Date.now() + 10 * 60 * 1000, tracks: sliced });
  return sliced;
}

const RADIO_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
  'https://fr1.api.radio-browser.info',
];

async function searchRadio(query: string, limit = 24, offset = 0): Promise<NormalizedTrack[]> {
  const clean = query.trim();
  const pathSuffix = clean
    ? `/json/stations/search?name=${encodeURIComponent(clean)}&hidebroken=true&order=votes&reverse=true&limit=${limit}&offset=${offset}`
    : `/json/stations/topvote/${limit}?hidebroken=true&offset=${offset}`;

  for (const host of RADIO_MIRRORS) {
    try {
      const res = await fetchWithTimeout(`${host}${pathSuffix}`, 6000);
      if (!res.ok) continue;
      const list = (await res.json()) as RadioStation[];
      if (!Array.isArray(list) || list.length === 0) continue;

      const mapped: NormalizedTrack[] = [];
      for (const st of list) {
        const stream = (st.url_resolved || st.url || '').trim();
        // Prefer HTTPS streams so mobile browsers never block mixed content
        if (!stream.startsWith('https://') || !st.name) continue;
        // Skip playlist container formats that <audio> cannot decode natively
        if (/\.(m3u|m3u8|pls|asx)(\?|$)/i.test(stream)) continue;

        const favicon = st.favicon && st.favicon.startsWith('https://') ? st.favicon : '';
        mapped.push({
          id: `radio-${st.stationuuid || Math.random().toString(36).slice(2)}`,
          title: st.name.trim(),
          artist: st.country || 'লাইভ রেডিও',
          album: st.bitrate ? `${st.bitrate} kbps লাইভ FM` : 'লাইভ FM স্ট্রিম',
          durationSec: 0,
          artworkUrl: favicon,
          streamUrl: stream,
          proxyEligible: false,
          source: 'radio',
          isFullTrack: true,
          isLive: true,
          genre: (st.tags || '').split(',')[0]?.trim() || 'রেডিও',
        });
      }
      if (mapped.length > 0) return mapped;
    } catch {
      // Try next Radio Browser mirror
    }
  }
  return [];
}

const CATALOG_MAP: Record<string, { type: 'trending' | 'search'; query: string; itunes?: string }> = {
  trending: { type: 'trending', query: 'all', itunes: 'top hits bangla' },
  bangla: { type: 'search', query: 'bangla', itunes: 'bangla song' },
  lofi: { type: 'trending', query: 'Lo-Fi', itunes: 'lofi chill' },
  rock: { type: 'trending', query: 'Rock', itunes: 'rock hits' },
  edm: { type: 'trending', query: 'Electronic', itunes: 'electronic dance' },
  hindi: { type: 'search', query: 'hindi bollywood', itunes: 'arijit singh hindi' },
  islamic: { type: 'search', query: 'quran nasheed bangla', itunes: 'nasheed' },
  jazz: { type: 'trending', query: 'Jazz', itunes: 'jazz instrumental' },
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req: Request, res: Response, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '64kb' }));

// Lightweight per-IP sliding window rate limiter (60 req/min) to protect free hosting & upstream APIs
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 60;
function apiRateLimit(req: Request, res: Response, next: () => void) {
  const ip = req.ip || req.socket.remoteAddress || 'anon';
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQ) {
    res.status(429).json({
      error: 'অল্প সময়ে অনেক বেশি অনুরোধ এসেছে। কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।',
      tracks: [],
    });
    return;
  }
  recent.push(now);
  if (rateBuckets.size > 500) {
    const firstKey = rateBuckets.keys().next().value;
    if (firstKey) rateBuckets.delete(firstKey);
  }
  rateBuckets.set(ip, recent);
  next();
}
app.use(['/api/search', '/api/catalog', '/api/radio', '/api/latest', '/api/artwork'], apiRateLimit);

const responseCache = new Map<string, { expires: number; body: unknown }>();
function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit || hit.expires < Date.now()) return null;
  return hit.body as T;
}
function setCached(key: string, body: unknown, ttlMs = 5 * 60 * 1000) {
  if (responseCache.size > 60) {
    const first = responseCache.keys().next().value;
    if (first) responseCache.delete(first);
  }
  responseCache.set(key, { expires: Date.now() + ttlMs, body });
}

type CuratedCatalogTrack = NormalizedTrack & {
  category?: 'bangla_song' | 'bangla_gojol' | 'bangla_waz' | 'indian_viral' | 'global_viral';
};

function loadJsonCatalog(fileName: string): CuratedCatalogTrack[] {
  const candidates = [
    path.resolve(__dirname, `public/data/${fileName}`),
    path.resolve(__dirname, `dist/data/${fileName}`),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(raw)) {
        return raw.filter((item): item is CuratedCatalogTrack => Boolean(item && item.id && item.streamUrl));
      }
    } catch {
      // Try next path
    }
  }
  return [];
}

const BANGLA_LIBRARY: CuratedCatalogTrack[] = loadJsonCatalog('bangla-catalog.json');
const GLOBAL_INDIAN_LIBRARY: CuratedCatalogTrack[] = loadJsonCatalog('global-indian-catalog.json');
const INDIAN_VIRAL_LIBRARY: CuratedCatalogTrack[] = GLOBAL_INDIAN_LIBRARY.filter(
  (t) => t.category === 'indian_viral'
);
const GLOBAL_VIRAL_LIBRARY: CuratedCatalogTrack[] = GLOBAL_INDIAN_LIBRARY.filter(
  (t) => t.category === 'global_viral'
);

const LIBRARY_COUNTS = {
  all: BANGLA_LIBRARY.length,
  song: BANGLA_LIBRARY.filter((t) => t.category === 'bangla_song').length,
  gojol: BANGLA_LIBRARY.filter((t) => t.category === 'bangla_gojol').length,
  waz: BANGLA_LIBRARY.filter((t) => t.category === 'bangla_waz').length,
  indian: INDIAN_VIRAL_LIBRARY.length,
  global: GLOBAL_VIRAL_LIBRARY.length,
};

function filterTrackCollection(
  sourceList: CuratedCatalogTrack[],
  opts: {
    category: string;
    q?: string;
    lengthFilter?: string;
    offset?: number;
    limit?: number;
  }
) {
  const lengthFilter = opts.lengthFilter || 'all';
  const rawQ = (opts.q || '').trim().toLowerCase();
  const offset = Math.max(0, opts.offset || 0);
  const limit = Math.max(10, Math.min(60, opts.limit || 30));

  let list = sourceList;

  if (lengthFilter === 'short') {
    list = list.filter((t) => t.durationSec > 0 && t.durationSec < 150);
  } else if (lengthFilter === 'full') {
    list = list.filter((t) => t.durationSec >= 150);
  }

  if (rawQ) {
    const isGojolWord = /গজল|হামদ|নাত|ইসলামিক|gojol|gazal|ghazal|nasheed|naat/.test(rawQ);
    const isWazWord = /ওয়াজ|ওয়াজ|তাফসির|বয়ান|বয়ান|waz|tafsir|tafseer|bayan/.test(rawQ);
    const tokens = rawQ.split(/\s+/).filter((t) => t.length >= 2);
    list = list.filter((t) => {
      const hay = `${t.title} ${t.artist} ${t.album} ${t.genre}`.toLowerCase();
      if (hay.includes(rawQ)) return true;
      if (tokens.length > 0 && tokens.every((tok) => hay.includes(tok))) return true;
      if (isGojolWord && tokens.length === 1 && t.category === 'bangla_gojol') return true;
      if (isWazWord && tokens.length === 1 && t.category === 'bangla_waz') return true;
      return false;
    });
  }

  const total = list.length;
  const page = list.slice(offset, offset + limit);
  return {
    category: opts.category,
    total,
    counts: LIBRARY_COUNTS,
    offset,
    hasMore: offset + page.length < total,
    tracks: page,
  };
}

function queryBanglaLibrary(opts: {
  category?: string;
  q?: string;
  lengthFilter?: string;
  offset?: number;
  limit?: number;
}) {
  const category = opts.category || 'bangla_all';
  let list = BANGLA_LIBRARY;
  if (category === 'bangla_song' || category === 'bangla') {
    list = list.filter((t) => t.category === 'bangla_song');
  } else if (category === 'bangla_gojol' || category === 'islamic') {
    list = list.filter((t) => t.category === 'bangla_gojol');
  } else if (category === 'bangla_waz') {
    list = list.filter((t) => t.category === 'bangla_waz');
  }
  return filterTrackCollection(list, { ...opts, category });
}

// =====================================================================
// ZERO-KEY AUTOMATIC NEW & TRENDING RELEASES COLLECTOR
// Refreshes every 30 minutes automatically without manual uploads!
// =====================================================================
type ITunesRssEntry = {
  id?: { attributes?: { 'im:id'?: string } };
  'im:name'?: { label?: string };
  'im:artist'?: { label?: string };
  'im:collection'?: { 'im:name'?: { label?: string } };
  'im:image'?: Array<{ label?: string }>;
  'im:releaseDate'?: { label?: string };
  category?: { attributes?: { label?: string } };
  link?: Array<{ attributes?: { rel?: string; type?: string; href?: string } }>;
};

let LIVE_AUTO_RELEASES: NormalizedTrack[] = [];
let lastAutoSyncedAt = 0;
let autoSyncPromise: Promise<void> | null = null;
const AUTO_SYNC_INTERVAL_MS = 30 * 60 * 1000;
const AUTO_SYNC_MANUAL_COOLDOWN_MS = 60 * 1000;

async function fetchAppleTopChart(
  country: 'in' | 'us',
  bucket: 'indian' | 'global',
  limit = 40
): Promise<NormalizedTrack[]> {
  try {
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/${country}/rss/topsongs/limit=${limit}/json`,
      8000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { feed?: { entry?: ITunesRssEntry[] } };
    const entries = Array.isArray(data.feed?.entry) ? data.feed.entry : [];
    const out: NormalizedTrack[] = [];
    for (const item of entries) {
      const previewLink = item.link?.find(
        (l) => l.attributes?.rel === 'enclosure' && l.attributes?.href
      )?.attributes?.href;
      const title = item['im:name']?.label?.trim();
      if (!previewLink || !title) continue;
      const rawImg = item['im:image']?.[item['im:image'].length - 1]?.label || '';
      const artworkUrl = rawImg.replace(/\/\d+x\d+bb\./, '/600x600bb.');
      const trackId = item.id?.attributes?.['im:id'] || Math.random().toString(36).slice(2);
      out.push({
        id: `auto-apple-${country}-${trackId}`,
        title,
        artist: item['im:artist']?.label?.trim() || 'চার্ট শিল্পী',
        album: item['im:collection']?.['im:name']?.label?.trim() || 'নতুন রিলিজ',
        durationSec: 30,
        artworkUrl,
        hasRealArtwork: Boolean(artworkUrl),
        streamUrl: previewLink,
        proxyEligible: isAllowedProxyUrl(previewLink) !== null,
        source: 'itunes',
        isFullTrack: false,
        genre: bucket === 'indian' ? 'ইন্ডিয়ান নতুন' : 'বিশ্ব নতুন',
        releaseDate: item['im:releaseDate']?.label,
        autoBucket: bucket,
        isAutoLatest: true,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchArchiveLatestBangla(limit = 16): Promise<NormalizedTrack[]> {
  try {
    const q =
      'mediatype:audio AND (bangla OR bengali OR kalarab OR rabindra OR nazrul OR gojol OR waz) AND -surah AND -murottal AND -podcast AND -episode AND -news';
    const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
      q
    )}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=downloads&fl[]=addeddate&sort[]=addeddate+desc&rows=14&page=1&output=json`;
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) return [];
    const data = (await res.json()) as { response?: { docs?: ArchiveDoc[] } };
    const docs = Array.isArray(data.response?.docs) ? data.response.docs : [];
    const filteredDocs = docs.filter((d) => {
      const text = `${d.identifier || ''} ${firstText(d.title, '')}`.toLowerCase();
      return !/episode|podcast|news|broadcast|bulletin|voa\b|bbc\b|\d{4}-\d{2}-\d{2}/.test(text);
    });
    const settled = await Promise.allSettled(
      filteredDocs.slice(0, 8).map((d) => resolveArchiveItem(d, [], 2))
    );
    const out: NormalizedTrack[] = [];
    for (const entry of settled) {
      if (entry.status !== 'fulfilled') continue;
      for (const t of entry.value) {
        if (/^(episode|track|audio)[-_ ]?\d+/i.test(t.title)) continue;
        if (/\d{4}-\d{2}-\d{2}/.test(t.title)) continue;
        out.push({
          ...t,
          id: `auto-arch-${t.id}`,
          genre: 'নতুন বাংলা',
          autoBucket: 'bangla',
          isAutoLatest: true,
        });
      }
    }
    return out.slice(0, limit);
  } catch {
    return [];
  }
}

async function fetchAudiusTrendingWeek(limit = 35): Promise<NormalizedTrack[]> {
  try {
    const res = await fetchWithTimeout(
      `https://api.audius.co/v1/tracks/trending?app_name=AirTune&time=week&limit=${limit}`,
      8000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: AudiusTrack[] };
    if (!Array.isArray(data.data)) return [];
    return mapAudiusList(data.data).map((t) => ({
      ...t,
      id: `auto-aud-w-${t.id}`,
      genre: 'বিশ্ব নতুন',
      autoBucket: 'global' as const,
      isAutoLatest: true,
    }));
  } catch {
    return [];
  }
}

async function fetchAudiusRecentQuery(
  query: string,
  bucket: 'bangla' | 'indian' | 'global',
  genreLabel: string,
  limit = 16
): Promise<NormalizedTrack[]> {
  try {
    const res = await fetchWithTimeout(
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
        query
      )}&app_name=AirTune&sort_method=recent&limit=${limit}`,
      8000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: AudiusTrack[] };
    if (!Array.isArray(data.data)) return [];
    return mapAudiusList(data.data).map((t) => ({
      ...t,
      id: `auto-aud-${bucket}-${t.id}`,
      genre: genreLabel,
      autoBucket: bucket,
      isAutoLatest: true,
    }));
  } catch {
    return [];
  }
}

async function autoRefreshLiveReleases(force = false): Promise<void> {
  const now = Date.now();
  if (!force && lastAutoSyncedAt > 0 && now - lastAutoSyncedAt < AUTO_SYNC_INTERVAL_MS) {
    return;
  }
  if (force && lastAutoSyncedAt > 0 && now - lastAutoSyncedAt < AUTO_SYNC_MANUAL_COOLDOWN_MS) {
    return;
  }
  if (autoSyncPromise) return autoSyncPromise;

  autoSyncPromise = (async () => {
    try {
      const [
        audiusWeekly,
        audiusIndian,
        audiusBangla,
        archiveBangla,
        appleIndia,
        appleGlobal,
      ] = await Promise.allSettled([
        fetchAudiusTrendingWeek(35),
        fetchAudiusRecentQuery('bollywood hindi new', 'indian', 'ইন্ডিয়ান নতুন', 20),
        fetchAudiusRecentQuery('bangla new song', 'bangla', 'নতুন বাংলা', 16),
        fetchArchiveLatestBangla(16),
        fetchAppleTopChart('in', 'indian', 40),
        fetchAppleTopChart('us', 'global', 40),
      ]);

      const collected: NormalizedTrack[] = [];
      const seenKeys = new Set<string>();
      const pushList = (res: PromiseSettledResult<NormalizedTrack[]>) => {
        if (res.status !== 'fulfilled') return;
        for (const t of res.value) {
          const dedupKey = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim().slice(0, 14)}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          collected.push(t);
        }
      };

      // Prioritize full-length free streams first, then official daily Apple top charts
      pushList(archiveBangla);
      pushList(audiusBangla);
      pushList(audiusIndian);
      pushList(audiusWeekly);
      pushList(appleIndia);
      pushList(appleGlobal);

      // Automatically resolve real original release banners for any newly arrived tracks missing one
      const needArt = collected.filter((t) => !t.hasRealArtwork && t.genre !== 'বাংলা ওয়াজ').slice(0, 20);
      if (needArt.length > 0) {
        await Promise.allSettled(
          needArt.map(async (t) => {
            const real = await resolveOfficialArtwork(t.title, t.artist);
            if (real) {
              t.artworkUrl = real;
              t.hasRealArtwork = true;
            }
          })
        );
      }

      if (collected.length > 0) {
        LIVE_AUTO_RELEASES = collected;
        lastAutoSyncedAt = Date.now();
      }
    } finally {
      autoSyncPromise = null;
    }
  })();

  return autoSyncPromise;
}

function getLatestCounts() {
  return {
    all: LIVE_AUTO_RELEASES.length,
    bangla: LIVE_AUTO_RELEASES.filter((t) => t.autoBucket === 'bangla').length,
    indian: LIVE_AUTO_RELEASES.filter((t) => t.autoBucket === 'indian').length,
    global: LIVE_AUTO_RELEASES.filter((t) => t.autoBucket === 'global').length,
  };
}

function queryAutoLatest(opts: {
  bucket?: string;
  q?: string;
  lengthFilter?: string;
  offset?: number;
  limit?: number;
}) {
  const bucket = opts.bucket || 'all';
  const lengthFilter = opts.lengthFilter || 'all';
  const rawQ = (opts.q || '').trim().toLowerCase();
  const offset = Math.max(0, opts.offset || 0);
  const limit = Math.max(10, Math.min(100, opts.limit || 40));

  let list = LIVE_AUTO_RELEASES;
  if (bucket === 'bangla' || bucket === 'indian' || bucket === 'global') {
    list = list.filter((t) => t.autoBucket === bucket);
  }
  if (lengthFilter === 'short') {
    list = list.filter((t) => t.durationSec > 0 && t.durationSec < 150);
  } else if (lengthFilter === 'full') {
    list = list.filter((t) => t.durationSec >= 150);
  }
  if (rawQ) {
    const tokens = rawQ.split(/\s+/).filter((tok) => tok.length >= 2);
    list = list.filter((t) => {
      const hay = `${t.title} ${t.artist} ${t.album} ${t.genre}`.toLowerCase();
      return hay.includes(rawQ) || (tokens.length > 0 && tokens.every((tok) => hay.includes(tok)));
    });
  }

  const total = list.length;
  const page = list.slice(offset, offset + limit);
  return {
    category: 'auto_latest',
    bucket,
    lastSyncedAt: lastAutoSyncedAt,
    total,
    counts: LIBRARY_COUNTS,
    latestCounts: getLatestCounts(),
    offset,
    hasMore: offset + page.length < total,
    tracks: page,
  };
}

// =====================================================================
// REAL ORIGINAL RELEASE ARTWORK RESOLVER (Deezer 500x500 + iTunes 600x600)
// Cached for 24h in memory; zero API keys; strict title overlap verification!
// =====================================================================
const artworkLookupCache = new Map<string, { expires: number; url: string | null }>();

function cleanTitleForArtwork(raw: string): string {
  let s = String(raw || '');
  const parenMatch = s.match(
    /^(?:rabindra\s*sangeet|nazrul\s*geeti|adhunik\s*gan|bangla\s*song|islamic\s*song|gojol|ghazal)\s*\(([^)]+)\)/i
  );
  if (parenMatch && parenMatch[1]) s = parenMatch[1];
  return s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(
      /\b(video song|audio song|full song|lyric|lyrics|official|hd|mp3|320kbps|128kbps|songspk|jukebox|remix|dj|mp 3|collection|from|vevo|feat|ft|kbps|gojol|gazal|ghazal|islamic song|bangla|new|by)\b/gi,
      ' '
    )
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/^\d+[\s._-]+/, '')
    .replace(/[^a-zA-Z0-9\s\u0980-\u09ff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function artworkTitleMatches(queryTitle: string, candidateTitle: string): boolean {
  const q = cleanTitleForArtwork(queryTitle).toLowerCase();
  const c = cleanTitleForArtwork(candidateTitle).toLowerCase();
  if (!q || !c || q.length < 3) return false;
  if (c === q || c.includes(q) || q.includes(c)) return true;
  const qToks = q.split(' ').filter((t) => t.length >= 3);
  if (qToks.length === 0) return false;
  const hits = qToks.reduce((acc, tok) => (c.includes(tok) ? acc + 1 : acc), 0);
  return hits / qToks.length >= 0.65;
}

async function resolveOfficialArtwork(title: string, artist = ''): Promise<string | null> {
  const cleanedTitle = cleanTitleForArtwork(title).split(' ').slice(0, 5).join(' ');
  if (!cleanedTitle || cleanedTitle.length < 3) return null;

  const cacheKey = cleanedTitle.toLowerCase();
  const cached = artworkLookupCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.url;
  }

  let foundUrl: string | null = null;

  // 1. Primary: Deezer official release cover art (fast, generous rate limit, 500x500)
  try {
    const res = await fetchWithTimeout(
      `https://api.deezer.com/search?q=${encodeURIComponent(cleanedTitle)}&limit=4`,
      4500
    );
    if (res.ok) {
      const data = (await res.json()) as {
        data?: Array<{ title?: string; album?: { cover_big?: string; cover_xl?: string } }>;
      };
      const match = (data.data || []).find(
        (x) => (x.album?.cover_big || x.album?.cover_xl) && artworkTitleMatches(title, x.title || '')
      );
      if (match) {
        foundUrl = match.album?.cover_big || match.album?.cover_xl || null;
      }
    }
  } catch {
    // Fall through to iTunes
  }

  // 2. Fallback: Apple Music / iTunes official cover art (600x600bb)
  if (!foundUrl) {
    try {
      const q = artist && artist.length < 35 ? `${cleanedTitle} ${cleanTitleForArtwork(artist).split(' ')[0] || ''}`.trim() : cleanedTitle;
      const res = await fetchWithTimeout(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=3`,
        4500
      );
      if (res.ok) {
        const data = (await res.json()) as { results?: ITunesResult[] };
        const match = (data.results || []).find(
          (x) => x.artworkUrl100 && artworkTitleMatches(title, x.trackName || '')
        );
        if (match?.artworkUrl100) {
          foundUrl = match.artworkUrl100.replace('100x100bb', '600x600bb');
        }
      }
    } catch {
      // No artwork found
    }
  }

  if (artworkLookupCache.size > 1000) {
    const first = artworkLookupCache.keys().next().value;
    if (first) artworkLookupCache.delete(first);
  }
  artworkLookupCache.set(cacheKey, {
    expires: Date.now() + (foundUrl ? 24 * 60 * 60 * 1000 : 6 * 60 * 60 * 1000),
    url: foundUrl,
  });
  return foundUrl;
}

app.get('/api/artwork', async (req: Request, res: Response) => {
  const title = typeof req.query.title === 'string' ? req.query.title.slice(0, 120) : '';
  const artist = typeof req.query.artist === 'string' ? req.query.artist.slice(0, 80) : '';
  if (!title.trim()) {
    res.json({ artworkUrl: null });
    return;
  }
  const artworkUrl = await resolveOfficialArtwork(title, artist);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.json({ artworkUrl });
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    banglaLibraryCount: LIBRARY_COUNTS.all,
    indianLibraryCount: LIBRARY_COUNTS.indian,
    globalLibraryCount: LIBRARY_COUNTS.global,
    totalCuratedCount: LIBRARY_COUNTS.all + LIBRARY_COUNTS.indian + LIBRARY_COUNTS.global,
    autoLatestCount: LIVE_AUTO_RELEASES.length,
    lastAutoSyncedAt,
  });
});

// Zero-key automatic new/upcoming & trending releases endpoint
app.get('/api/latest', async (req: Request, res: Response) => {
  const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
  const lengthFilter = typeof req.query.length === 'string' ? req.query.length : 'all';
  const offset = Math.max(0, Math.min(500, Number(req.query.offset) || 0));
  const limit = Math.max(10, Math.min(100, Number(req.query.limit) || 40));
  const forceRefresh = req.query.refresh === '1';

  if (forceRefresh || LIVE_AUTO_RELEASES.length === 0) {
    await autoRefreshLiveReleases(forceRefresh);
  }
  res.json(queryAutoLatest({ bucket, q, lengthFilter, offset, limit }));
});

// Fast paginated endpoint for the 1,858+ curated free Bengali library (songs, gojols, waz)
app.get('/api/bangla-library', (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category : 'bangla_all';
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
  const lengthFilter = typeof req.query.length === 'string' ? req.query.length : 'all';
  const offset = Math.max(0, Math.min(5000, Number(req.query.offset) || 0));
  const limit = Math.max(10, Math.min(60, Number(req.query.limit) || 30));
  res.json(queryBanglaLibrary({ category, q, lengthFilter, offset, limit }));
});

// Unlimited paginated free full-length music catalog (3,800+ curated Bangla/Indian/Global + Live Auto Releases + Audius/Archive/iTunes)
app.get('/api/catalog', async (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category : 'bangla_all';
  const offset = Math.max(0, Math.min(5000, Number(req.query.offset) || 0));
  const limit = Math.max(6, Math.min(50, Number(req.query.limit) || 30));
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
  const lengthFilter = typeof req.query.length === 'string' ? req.query.length : 'all';
  const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : 'all';

  if (category === 'auto_latest') {
    const forceRefresh = req.query.refresh === '1';
    if (forceRefresh || LIVE_AUTO_RELEASES.length === 0) {
      await autoRefreshLiveReleases(forceRefresh);
    }
    res.json(queryAutoLatest({ bucket, q, lengthFilter, offset, limit }));
    return;
  }

  if (category === 'indian_viral' && INDIAN_VIRAL_LIBRARY.length > 0) {
    res.json(filterTrackCollection(INDIAN_VIRAL_LIBRARY, { category, q, lengthFilter, offset, limit }));
    return;
  }

  if (category === 'global_viral' && GLOBAL_VIRAL_LIBRARY.length > 0) {
    res.json(filterTrackCollection(GLOBAL_VIRAL_LIBRARY, { category, q, lengthFilter, offset, limit }));
    return;
  }

  if (
    BANGLA_LIBRARY.length > 0 &&
    (category === 'bangla_all' ||
      category === 'bangla_song' ||
      category === 'bangla_gojol' ||
      category === 'bangla_waz' ||
      category === 'bangla' ||
      category === 'islamic')
  ) {
    res.json(queryBanglaLibrary({ category, q, lengthFilter, offset, limit }));
    return;
  }

  const cacheKey = `catalog::${category}::${offset}::${limit}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  const config = CATALOG_MAP[category] || CATALOG_MAP.trending;

  try {
    const tasks: Array<Promise<NormalizedTrack[]>> = [];
    if (config.type === 'trending') {
      tasks.push(trendingAudius(config.query, limit, offset));
    } else {
      tasks.push(searchAudius(config.query, limit, offset));
      if (category === 'bangla' || category === 'hindi' || category === 'islamic') {
        tasks.push(searchArchiveAudio(config.query, 12, offset));
      }
    }
    if (offset === 0 && config.itunes && (category === 'bangla' || category === 'hindi' || category === 'islamic')) {
      tasks.push(searchITunes(config.itunes, 6));
    }

    const settled = await Promise.allSettled(tasks);
    const tracks: NormalizedTrack[] = [];
    const seen = new Set<string>();
    for (const entry of settled) {
      if (entry.status === 'fulfilled') {
        for (const t of entry.value) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            tracks.push(t);
          }
        }
      }
    }

    // Always place full-length tracks first, then highest views/listens on top
    tracks.sort((a, b) => {
      const fullDiff = Number(b.isFullTrack) - Number(a.isFullTrack);
      if (fullDiff !== 0) return fullDiff;
      return (b.playCount || 0) - (a.playCount || 0);
    });

    const payload = {
      category,
      offset,
      hasMore: tracks.length >= 6,
      tracks,
    };
    if (tracks.length > 0) setCached(cacheKey, payload);
    res.json(payload);
  } catch {
    res.status(502).json({ error: 'ফ্রি গানের তালিকা লোড করা যায়নি।', tracks: [], hasMore: false });
  }
});

// Free 24/7 Live FM & Internet Radio stations (Radio Browser API)
app.get('/api/radio', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : 'bangla';
  const offset = Math.max(0, Math.min(200, Number(req.query.offset) || 0));
  const limit = Math.max(8, Math.min(30, Number(req.query.limit) || 24));

  try {
    const stations = await searchRadio(rawQuery.slice(0, 80), limit, offset);
    res.json({
      query: rawQuery,
      offset,
      tracks: stations,
      hasMore: stations.length >= 10,
    });
  } catch {
    res.status(502).json({ error: 'লাইভ রেডিও স্টেশন লোড করা যায়নি।', tracks: [], hasMore: false });
  }
});

app.get('/api/search', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const source = typeof req.query.source === 'string' ? req.query.source : 'all';
  const offset = Math.max(0, Math.min(200, Number(req.query.offset) || 0));

  if (!rawQuery || rawQuery.length > 120) {
    res.status(400).json({
      error: 'সঠিক গানের নাম বা শিল্পীর নাম লিখুন।',
      tracks: [],
    });
    return;
  }

  try {
    const normalizedQuery = normalizeSearchQuery(rawQuery);
    let correctedQuery: string | null =
      normalizedQuery.toLowerCase() !== rawQuery.toLowerCase() ? normalizedQuery : null;

    const wantFull = source === 'all' || source === 'full' || source === 'audius' || source === 'short';
    const wantPreviews = source === 'all' || source === 'itunes' || source === 'short';

    // Always query iTunes in parallel on page 0 so we can auto-correct misspelled/messy queries for free!
    const tasks: Array<Promise<NormalizedTrack[]>> = [];
    const itunesTask =
      offset === 0
        ? searchITunes(normalizedQuery, source === 'itunes' ? 25 : 14)
        : Promise.resolve([] as NormalizedTrack[]);

    if (wantFull) {
      tasks.push(searchAudius(normalizedQuery, source === 'all' ? 16 : 20, offset));
      tasks.push(searchArchiveAudio(normalizedQuery, source === 'all' ? 16 : 20, offset, false));
    }

    const [itunesSettled, ...fullSettled] = await Promise.allSettled([itunesTask, ...tasks]);
    const itunesTracks = itunesSettled.status === 'fulfilled' ? itunesSettled.value : [];

    const tracks: NormalizedTrack[] = [];
    const seen = new Set<string>();
    const pushUnique = (list: NormalizedTrack[]) => {
      for (const t of list) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          tracks.push(t);
        }
      }
    };

    // Blend instant verified matches from our 3,800+ free Bangla/Indian/Global catalog & live auto-releases on page 0
    if (offset === 0 && wantFull) {
      if (BANGLA_LIBRARY.length > 0) {
        const localBanglaHits = queryBanglaLibrary({
          category: 'bangla_all',
          q: rawQuery,
          limit: 12,
        }).tracks;
        if (localBanglaHits.length > 0) pushUnique(localBanglaHits);
      }
      if (GLOBAL_INDIAN_LIBRARY.length > 0) {
        const localGlobalHits = filterTrackCollection(GLOBAL_INDIAN_LIBRARY, {
          category: 'global_indian',
          q: rawQuery,
          limit: 12,
        }).tracks;
        if (localGlobalHits.length > 0) pushUnique(localGlobalHits);
      }
      if (LIVE_AUTO_RELEASES.length > 0) {
        const autoHits = queryAutoLatest({
          bucket: 'all',
          q: rawQuery,
          limit: 8,
        }).tracks;
        if (autoHits.length > 0) pushUnique(autoHits);
      }
    }

    for (const entry of fullSettled) {
      if (entry.status === 'fulfilled') pushUnique(entry.value);
    }

    // Smart free auto-correction ONLY when combined results are genuinely sparse (< 4)
    if (wantFull && offset === 0 && tracks.length < 4 && itunesTracks.length > 0) {
      const suggestion = extractCorrectedQueryFromITunes(rawQuery, itunesTracks);
      if (suggestion && suggestion.toLowerCase() !== normalizedQuery.toLowerCase()) {
        correctedQuery = suggestion;
        const retrySettled = await Promise.allSettled([
          searchAudius(suggestion, 14, 0),
          searchArchiveAudio(suggestion, 12, 0, false),
        ]);
        for (const entry of retrySettled) {
          if (entry.status === 'fulfilled') pushUnique(entry.value);
        }
      }

      if (tracks.length < 2) {
        const broadFallback = await searchArchiveAudio(
          correctedQuery || normalizedQuery,
          10,
          0,
          true
        ).catch(() => [] as NormalizedTrack[]);
        pushUnique(broadFallback);
      }
    }

    if (wantPreviews && offset === 0) {
      pushUnique(itunesTracks);
    }

    const itunesRankMap = new Map<string, number>();
    itunesTracks.forEach((t, idx) => itunesRankMap.set(t.id, idx));

    // Rank by query relevance + real views/listens popularity so the most-played matching songs always sit on top!
    const activeQ = (correctedQuery || normalizedQuery).toLowerCase();
    const queryTokens = activeQ.split(/\s+/).filter((t) => t.length >= 2);
    const popularityRankScore = (t: NormalizedTrack) => {
      const titleLow = t.title.toLowerCase();
      const hay = `${titleLow} ${t.artist} ${t.album}`.toLowerCase();
      let score = titleLow.includes(activeQ) ? 110 : hay.includes(activeQ) ? 75 : 0;
      for (const tok of queryTokens) {
        if (titleLow.includes(tok)) score += 16;
        else if (hay.includes(tok)) score += 7;
      }
      // Real view/listen count boost (log scale keeps exact matches relevant while elevating popular hits)
      if (t.playCount && t.playCount > 0) {
        score += Math.min(48, Math.log10(t.playCount + 1) * 7.5);
      } else if (itunesRankMap.has(t.id)) {
        // Apple Music / iTunes returns results ordered by popularity
        const idx = itunesRankMap.get(t.id) ?? 20;
        score += Math.max(0, 26 - idx * 2);
      }
      // Slight tie-break bonus for full-length tracks
      if (t.isFullTrack) score += 4;
      // Avoid generic cover/mashup clutter beating exact main songs
      if (
        /\b(cover|fingerstyle|mashup|karaoke|instrumental|8d)\b/i.test(titleLow) &&
        !activeQ.includes('cover') &&
        !activeQ.includes('mashup')
      ) {
        score -= 22;
      }
      return score;
    };
    tracks.sort((a, b) => {
      const diff = popularityRankScore(b) - popularityRankScore(a);
      if (Math.abs(diff) > 0.01) return diff;
      return (b.playCount || 0) - (a.playCount || 0);
    });

    res.json({
      query: rawQuery,
      correctedQuery,
      source,
      offset,
      hasMore: source !== 'itunes' && tracks.length >= 8,
      tracks,
    });
  } catch {
    res.status(502).json({
      error: 'অনলাইন সার্চে সমস্যা হচ্ছে। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
      tracks: [],
    });
  }
});

app.get('/api/trending', async (_req: Request, res: Response) => {
  const cached = getCached<{ tracks: NormalizedTrack[] }>('trending');
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const settled = await Promise.allSettled([
      trendingAudius('all', 16, 0),
      searchAudius('bangla song', 8, 0),
      searchITunes('Bangla song Arijit Habib', 12),
    ]);
    const tracks: NormalizedTrack[] = [];
    const seen = new Set<string>();
    for (const entry of settled) {
      if (entry.status === 'fulfilled') {
        for (const t of entry.value) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            tracks.push(t);
          }
        }
      }
    }
    tracks.sort((a, b) => {
      const fullDiff = Number(b.isFullTrack) - Number(a.isFullTrack);
      if (fullDiff !== 0) return fullDiff;
      return (b.playCount || 0) - (a.playCount || 0);
    });
    const payload = { tracks };
    if (tracks.length > 0) setCached('trending', payload);
    res.json(payload);
  } catch {
    res.json({ tracks: [] });
  }
});

// Same-origin streaming proxy with proper TCP backpressure & Range support
app.get('/api/stream', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const target = isAllowedProxyUrl(rawUrl);
  if (!target) {
    res.status(400).json({ error: 'অননুমোদিত অডিও উৎস।' });
    return;
  }

  const upstreamAbort = new AbortController();
  const connectTimer = setTimeout(() => upstreamAbort.abort(), 12000);
  let nodeStream: Readable | null = null;

  const cleanup = () => {
    clearTimeout(connectTimer);
    upstreamAbort.abort();
    if (nodeStream && !nodeStream.destroyed) {
      nodeStream.destroy();
    }
  };
  req.on('close', cleanup);

  try {
    const forwardHeaders: Record<string, string> = {
      'User-Agent': 'AirTuneAudioApp/1.0',
    };
    const range = req.headers.range;
    if (typeof range === 'string') {
      forwardHeaders['Range'] = range;
    }

    const upstream = await fetch(target.toString(), {
      headers: forwardHeaders,
      signal: upstreamAbort.signal,
    });
    clearTimeout(connectTimer);

    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Accel-Buffering', 'no');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    res.status(upstream.status);
    if (!upstream.body) {
      res.end();
      return;
    }

    nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    clearTimeout(connectTimer);
    if (!res.headersSent) {
      res.status(502).end();
    } else {
      res.end();
    }
  }
});

// Explicit JSON 404 for unknown API endpoints instead of returning SPA HTML
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API এন্ডপয়েন্ট পাওয়া যায়নি।' });
});

// Safe global Express error middleware (never leaks stack traces)
app.use((_err: unknown, _req: Request, res: Response, _next: () => void) => {
  if (!res.headersSent) {
    res.status(500).json({ error: 'সার্ভারে সাময়িক সমস্যা হয়েছে।' });
  }
});

async function startServer() {
  if (!isProd) {
    if (!process.env.DISABLE_HMR) process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Preview proxy disables HMR WebSockets; neutralize only the socket connect call while keeping all exports intact
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in preview */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          setHeaders: (res, filePath) => {
            const base = path.basename(filePath);
            if (
              base === 'sw.js' ||
              base === 'registerSW.js' ||
              base === 'index.html' ||
              base === 'manifest.webmanifest'
            ) {
              res.setHeader('Cache-Control', 'no-cache');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=604800');
            }
          },
        })
      );
      app.get('*', (_req: Request, res: Response) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AirTune server listening on http://localhost:${PORT}`);
    // Trigger initial non-blocking auto-sync & schedule every 30 minutes
    void autoRefreshLiveReleases(false);
  });
  const syncTimer = setInterval(() => {
    void autoRefreshLiveReleases(false);
  }, AUTO_SYNC_INTERVAL_MS);
  syncTimer.unref();

  const shutdown = () => {
    clearInterval(syncTimer);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
