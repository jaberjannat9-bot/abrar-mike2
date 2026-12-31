import type { AudioTrack } from '../types';

const DB_NAME = 'airtune_offline_music_v2';
const STORE_NAME = 'local_tracks';
const HANDLE_STORE = 'folder_handles';

interface StoredLocalTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  genre: string;
  fileSizeBytes: number;
  addedAt: number;
  blob: Blob;
}

interface DirectoryHandleLike {
  name: string;
  values(): AsyncIterable<FileSystemHandleLike>;
  queryPermission?(opts: { mode: 'read' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(opts: { mode: 'read' }): Promise<'granted' | 'denied' | 'prompt'>;
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterable<FileSystemHandleLike>;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalTrackToDb(
  meta: Omit<StoredLocalTrack, 'blob'>,
  file: Blob
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ ...meta, blob: file });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllLocalTracksFromDb(): Promise<Array<{ track: AudioTrack; blobUrl: string }>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = (req.result || []) as StoredLocalTrack[];
      rows.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
      const mapped = rows.map((row) => {
        const blobUrl = URL.createObjectURL(row.blob);
        const track: AudioTrack = {
          id: row.id,
          title: row.title,
          artist: row.artist,
          album: row.album,
          durationSec: row.durationSec,
          artworkUrl: '',
          streamUrl: blobUrl,
          source: 'local',
          isFullTrack: true,
          genre: row.genre,
          fileSizeBytes: row.fileSizeBytes,
          addedAt: row.addedAt,
        };
        return { track, blobUrl };
      });
      resolve(mapped);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteLocalTrackFromDb(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const AUDIO_EXT_RE = /\.(mp3|m4a|wav|flac|ogg|aac|opus|webm|wma)$/i;

export function isAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || AUDIO_EXT_RE.test(file.name);
}

async function collectAudioFilesFromDir(dir: DirectoryHandleLike, out: File[], depth = 0): Promise<void> {
  if (depth > 3 || out.length >= 250) return;
  for await (const entry of dir.values()) {
    if (out.length >= 250) break;
    if (entry.kind === 'file' && entry.getFile) {
      try {
        const file = await entry.getFile();
        if (isAudioFile(file)) {
          out.push(file);
        }
      } catch {
        // Skip unreadable file
      }
    } else if (entry.kind === 'directory' && entry.values) {
      try {
        await collectAudioFilesFromDir(entry as unknown as DirectoryHandleLike, out, depth + 1);
      } catch {
        // Skip protected directory
      }
    }
  }
}

export function isFolderPickerSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickAndScanMusicFolder(): Promise<{ folderName: string; files: File[] } | null> {
  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<DirectoryHandleLike>;
  };
  if (typeof win.showDirectoryPicker !== 'function') return null;

  const dirHandle = await win.showDirectoryPicker({ mode: 'read' });
  const files: File[] = [];
  await collectAudioFilesFromDir(dirHandle, files);

  try {
    const db = await openDb();
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put({ key: 'music_folder', handle: dirHandle });
  } catch {
    // Handle storage optional
  }

  return { folderName: dirHandle.name, files };
}

export async function rescanSavedMusicFolder(allowPrompt = true): Promise<{ folderName: string; files: File[] } | null> {
  try {
    const db = await openDb();
    const handle = await new Promise<DirectoryHandleLike | null>((resolve) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get('music_folder');
      req.onsuccess = () => resolve((req.result as { handle?: DirectoryHandleLike } | undefined)?.handle || null);
      req.onerror = () => resolve(null);
    });
    if (!handle) return null;

    if (handle.queryPermission) {
      const state = await handle.queryPermission({ mode: 'read' });
      if (state !== 'granted') {
        if (!allowPrompt || !handle.requestPermission) return null;
        const next = await handle.requestPermission({ mode: 'read' });
        if (next !== 'granted') return null;
      }
    } else if (!allowPrompt) {
      return null;
    }

    const files: File[] = [];
    await collectAudioFilesFromDir(handle, files);
    return { folderName: handle.name, files };
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
    return null;
  } catch {
    return null;
  }
}
