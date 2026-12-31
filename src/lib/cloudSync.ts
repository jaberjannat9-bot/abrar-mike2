import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { AudioTrack, CustomPlaylist, EqSettings, TrackSource } from '../types';
import { DEFAULT_EQ_SETTINGS } from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';

const VALID_CLOUD_SOURCES: ReadonlyArray<Exclude<TrackSource, 'local'>> = [
  'itunes',
  'audius',
  'archive',
  'radio',
  'custom_url',
  'youtube',
];

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function clampUrl(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  return trimmed.slice(0, maxLen);
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function toSafeDocId(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 1 && trimmed.length <= 120 && ID_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const cleaned = trimmed.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 80);
  // Deterministic short hash to avoid collisions when sanitizing special characters
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i += 1) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  const base = cleaned || 'item';
  return `${base}_${suffix}`.slice(0, 120);
}

function isCloudSyncableTrack(track: AudioTrack | null | undefined): track is AudioTrack {
  if (!track || !track.id || !track.title) return false;
  return (VALID_CLOUD_SOURCES as ReadonlyArray<string>).includes(track.source);
}

function buildTrackPayload(uid: string, track: AudioTrack, playedAt: number) {
  const safeDocId = toSafeDocId(track.id);
  const safeSource = (
    VALID_CLOUD_SOURCES.includes(track.source as Exclude<TrackSource, 'local'>)
      ? track.source
      : 'audius'
  ) as Exclude<TrackSource, 'local'>;

  return {
    docId: safeDocId,
    id: clampString(track.id, 240) || safeDocId,
    uid: clampString(uid, 128),
    title: clampString(track.title, 200) || 'শিরোনামহীন গান',
    artist: clampString(track.artist, 160),
    album: clampString(track.album, 160),
    durationSec: clampNumber(track.durationSec, 0, 86400, 0),
    artworkUrl: clampUrl(track.artworkUrl, 1024),
    streamUrl: clampUrl(track.streamUrl, 1500),
    proxyEligible: Boolean(track.proxyEligible),
    source: safeSource,
    isFullTrack: Boolean(track.isFullTrack),
    isLive: Boolean(track.isLive),
    youtubeId: clampString(track.youtubeId, 32),
    genre: clampString(track.genre, 80),
    addedAt: clampNumber(track.addedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
    playedAt: clampNumber(playedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

function parseSavedTrack(data: Record<string, unknown>): AudioTrack | null {
  const id = typeof data.id === 'string' ? data.id : '';
  const title = typeof data.title === 'string' ? data.title : '';
  const source = typeof data.source === 'string' ? data.source : '';
  if (!id || !title || !(VALID_CLOUD_SOURCES as ReadonlyArray<string>).includes(source)) {
    return null;
  }
  const youtubeId = typeof data.youtubeId === 'string' && data.youtubeId ? data.youtubeId : undefined;
  return {
    id,
    title,
    artist: typeof data.artist === 'string' ? data.artist : '',
    album: typeof data.album === 'string' ? data.album : '',
    durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
    artworkUrl: typeof data.artworkUrl === 'string' ? data.artworkUrl : '',
    streamUrl: typeof data.streamUrl === 'string' ? data.streamUrl : '',
    proxyEligible: Boolean(data.proxyEligible),
    source: source as Exclude<TrackSource, 'local'>,
    isFullTrack: Boolean(data.isFullTrack),
    isLive: Boolean(data.isLive),
    youtubeId,
    genre: typeof data.genre === 'string' ? data.genre : '',
    addedAt: typeof data.addedAt === 'number' ? data.addedAt : undefined,
  };
}

function sanitizeEqForCloud(eq: EqSettings): EqSettings {
  const safeGains =
    Array.isArray(eq.gains) && eq.gains.length === 10
      ? eq.gains.map((g) => clampNumber(g, -12, 12, 0))
      : [...DEFAULT_EQ_SETTINGS.gains];

  const validMode = (['normal', '8d', 'slowed_reverb', 'nightcore'] as const).includes(
    eq.effectMode
  )
    ? eq.effectMode
    : 'normal';

  const safePresets = Array.isArray(eq.customPresets)
    ? eq.customPresets.slice(0, 20).map((p) => ({
        id: clampString(p.id, 80) || `preset-${Date.now()}`,
        name: clampString(p.name, 60) || 'কাস্টম',
        gains:
          Array.isArray(p.gains) && p.gains.length === 10
            ? p.gains.map((g) => clampNumber(g, -12, 12, 0))
            : [...DEFAULT_EQ_SETTINGS.gains],
        bassBoost: clampNumber(p.bassBoost, 0, 12, 0),
        preamp: clampNumber(p.preamp, -6, 6, 0),
        isCustom: true,
      }))
    : [];

  return {
    enabled: Boolean(eq.enabled),
    presetId: clampString(eq.presetId, 80) || 'flat',
    gains: safeGains,
    bassBoost: clampNumber(eq.bassBoost, 0, 12, 0),
    preamp: clampNumber(eq.preamp, -6, 6, 0),
    balance: clampNumber(eq.balance, -1, 1, 0),
    spatialWidth: clampNumber(eq.spatialWidth, 0, 100, 0),
    effectMode: validMode,
    reverbLevel: clampNumber(eq.reverbLevel, 0, 100, 0),
    customPresets: safePresets,
  };
}

function sanitizePlaylistTracks(tracks: AudioTrack[]): AudioTrack[] {
  return tracks
    .filter(isCloudSyncableTrack)
    .slice(0, 50)
    .map((t) => ({
      id: clampString(t.id, 240),
      title: clampString(t.title, 200),
      artist: clampString(t.artist, 160),
      album: clampString(t.album, 160),
      durationSec: clampNumber(t.durationSec, 0, 86400, 0),
      artworkUrl: clampUrl(t.artworkUrl, 1024),
      streamUrl: clampUrl(t.streamUrl, 1500),
      proxyEligible: Boolean(t.proxyEligible),
      source: t.source,
      isFullTrack: Boolean(t.isFullTrack),
      isLive: Boolean(t.isLive),
      ...(t.youtubeId ? { youtubeId: clampString(t.youtubeId, 32) } : {}),
      genre: clampString(t.genre, 80),
      addedAt: clampNumber(t.addedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
    }));
}

export interface CloudUserData {
  favorites: AudioTrack[];
  history: AudioTrack[];
  customLinks: AudioTrack[];
  playlists: CustomPlaylist[];
  eqSettings: EqSettings | null;
  maxVolume: number | null;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = clampString(user.displayName || '', 120);
  const email = clampString(user.email || '', 254);
  const photoURL = clampUrl(user.photoURL || '', 1024);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const existing = snap.data();
    if (
      existing.displayName !== displayName ||
      existing.email !== email ||
      existing.photoURL !== photoURL
    ) {
      await updateDoc(ref, {
        displayName,
        email,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserCloudData(uid: string): Promise<CloudUserData> {
  const favoritesPath = `users/${uid}/favorites`;
  const historyPath = `users/${uid}/history`;
  const linksPath = `users/${uid}/customLinks`;
  const playlistsPath = `users/${uid}/playlists`;
  const prefsPath = `users/${uid}/settings/preferences`;

  let favoritesSnap;
  try {
    favoritesSnap = await getDocs(
      query(collection(db, favoritesPath), where('uid', '==', uid), limit(150))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, favoritesPath);
  }

  let historySnap;
  try {
    historySnap = await getDocs(
      query(collection(db, historyPath), where('uid', '==', uid), limit(60))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, historyPath);
  }

  let linksSnap;
  try {
    linksSnap = await getDocs(
      query(collection(db, linksPath), where('uid', '==', uid), limit(50))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, linksPath);
  }

  let playlistsSnap;
  try {
    playlistsSnap = await getDocs(
      query(collection(db, playlistsPath), where('uid', '==', uid), limit(50))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, playlistsPath);
  }

  let prefsSnap;
  try {
    prefsSnap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefsPath);
  }

  const favorites = favoritesSnap.docs
    .map((d) => {
      const data = d.data();
      const track = parseSavedTrack(data);
      return track ? { track, sortKey: typeof data.addedAt === 'number' ? data.addedAt : 0 } : null;
    })
    .filter((x): x is { track: AudioTrack; sortKey: number } => x !== null)
    .sort((a, b) => b.sortKey - a.sortKey)
    .map((x) => x.track);

  const history = historySnap.docs
    .map((d) => {
      const data = d.data();
      const track = parseSavedTrack(data);
      return track
        ? { track, sortKey: typeof data.playedAt === 'number' ? data.playedAt : 0 }
        : null;
    })
    .filter((x): x is { track: AudioTrack; sortKey: number } => x !== null)
    .sort((a, b) => b.sortKey - a.sortKey)
    .map((x) => x.track);

  const customLinks = linksSnap.docs
    .map((d) => {
      const data = d.data();
      const track = parseSavedTrack(data);
      return track ? { track, sortKey: typeof data.addedAt === 'number' ? data.addedAt : 0 } : null;
    })
    .filter((x): x is { track: AudioTrack; sortKey: number } => x !== null)
    .sort((a, b) => b.sortKey - a.sortKey)
    .map((x) => x.track);

  const playlists = playlistsSnap.docs
    .map((d) => {
      const data = d.data();
      const id = typeof data.id === 'string' ? data.id : d.id;
      const name = typeof data.name === 'string' ? data.name : '';
      if (!name) return null;
      const rawTracks = Array.isArray(data.tracks) ? data.tracks : [];
      const tracks = rawTracks
        .map((item) =>
          item && typeof item === 'object' ? parseSavedTrack(item as Record<string, unknown>) : null
        )
        .filter((t): t is AudioTrack => t !== null);
      return {
        id,
        name,
        tracks,
        createdAt: typeof data.playlistCreatedAt === 'number' ? data.playlistCreatedAt : 0,
      } satisfies CustomPlaylist;
    })
    .filter((p): p is CustomPlaylist => p !== null)
    .sort((a, b) => b.createdAt - a.createdAt);

  let eqSettings: EqSettings | null = null;
  let maxVolume: number | null = null;
  if (prefsSnap.exists()) {
    const data = prefsSnap.data();
    if (data.eqSettings && typeof data.eqSettings === 'object') {
      eqSettings = sanitizeEqForCloud(data.eqSettings as EqSettings);
    }
    if (typeof data.maxVolume === 'number' && data.maxVolume >= 0.5 && data.maxVolume <= 1) {
      maxVolume = data.maxVolume;
    }
  }

  return { favorites, history, customLinks, playlists, eqSettings, maxVolume };
}

export async function saveTrackDoc(
  uid: string,
  subcollection: 'favorites' | 'history' | 'customLinks',
  track: AudioTrack,
  playedAt = 0
): Promise<void> {
  if (!isCloudSyncableTrack(track)) return;
  const payload = buildTrackPayload(uid, track, playedAt);
  const path = `users/${uid}/${subcollection}/${payload.docId}`;
  const ref = doc(db, 'users', uid, subcollection, payload.docId);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { docId: _d, id: _i, uid: _u, ...mutable } = payload;
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTrackDoc(
  uid: string,
  subcollection: 'favorites' | 'history' | 'customLinks',
  trackId: string
): Promise<void> {
  const safeId = toSafeDocId(trackId);
  const path = `users/${uid}/${subcollection}/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, subcollection, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePlaylistToCloud(uid: string, playlist: CustomPlaylist): Promise<void> {
  const safeId = toSafeDocId(playlist.id);
  const path = `users/${uid}/playlists/${safeId}`;
  const ref = doc(db, 'users', uid, 'playlists', safeId);
  const name = clampString(playlist.name, 100) || 'নতুন প্লেলিস্ট';
  const tracks = sanitizePlaylistTracks(playlist.tracks);
  const playlistCreatedAt = clampNumber(
    playlist.createdAt,
    0,
    Number.MAX_SAFE_INTEGER,
    Date.now()
  );

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: safeId,
        uid,
        name,
        tracks,
        playlistCreatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name,
        tracks,
        playlistCreatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePlaylistFromCloud(uid: string, playlistId: string): Promise<void> {
  const safeId = toSafeDocId(playlistId);
  const path = `users/${uid}/playlists/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'playlists', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePreferencesToCloud(
  uid: string,
  eqSettings: EqSettings,
  maxVolume: number
): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, 'users', uid, 'settings', 'preferences');
  const safeEq = sanitizeEqForCloud(eqSettings);
  const safeMaxVol = clampNumber(maxVolume, 0.5, 1.0, 1.0);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        eqSettings: safeEq,
        maxVolume: safeMaxVol,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        eqSettings: safeEq,
        maxVolume: safeMaxVol,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mergeGuestDataAndSync(
  user: User,
  guest: {
    favorites: AudioTrack[];
    history: AudioTrack[];
    customLinks: AudioTrack[];
    playlists: CustomPlaylist[];
  }
): Promise<CloudUserData> {
  await ensureUserProfile(user);
  const cloud = await loadUserCloudData(user.uid);

  const cloudFavIds = new Set(cloud.favorites.map((t) => toSafeDocId(t.id)));
  const cloudHistoryIds = new Set(cloud.history.map((t) => toSafeDocId(t.id)));
  const cloudLinkIds = new Set(cloud.customLinks.map((t) => toSafeDocId(t.id)));
  const cloudPlaylistIds = new Set(cloud.playlists.map((p) => toSafeDocId(p.id)));

  const favsToPush = guest.favorites
    .filter(isCloudSyncableTrack)
    .filter((t) => !cloudFavIds.has(toSafeDocId(t.id)))
    .slice(0, 20);
  const histToPush = guest.history
    .filter(isCloudSyncableTrack)
    .filter((t) => !cloudHistoryIds.has(toSafeDocId(t.id)))
    .slice(0, 15);
  const linksToPush = guest.customLinks
    .filter(isCloudSyncableTrack)
    .filter((t) => !cloudLinkIds.has(toSafeDocId(t.id)))
    .slice(0, 15);
  const playlistsToPush = guest.playlists
    .filter((p) => !cloudPlaylistIds.has(toSafeDocId(p.id)))
    .slice(0, 10);

  if (favsToPush.length || histToPush.length || linksToPush.length || playlistsToPush.length) {
    await Promise.all([
      ...favsToPush.map((t) => saveTrackDoc(user.uid, 'favorites', t, 0)),
      ...histToPush.map((t) => saveTrackDoc(user.uid, 'history', t, Date.now())),
      ...linksToPush.map((t) => saveTrackDoc(user.uid, 'customLinks', t, 0)),
      ...playlistsToPush.map((p) => savePlaylistToCloud(user.uid, p)),
    ]);

    return {
      ...cloud,
      favorites: [...favsToPush, ...cloud.favorites],
      history: [...histToPush, ...cloud.history].slice(0, 60),
      customLinks: [...linksToPush, ...cloud.customLinks],
      playlists: [...playlistsToPush, ...cloud.playlists],
    };
  }

  return cloud;
}
