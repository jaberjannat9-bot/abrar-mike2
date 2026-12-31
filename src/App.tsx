import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bluetooth,
  Disc3,
  Headphones,
  Music,
  Search,
  Sliders,
  User as UserIcon,
} from 'lucide-react';
import type {
  AmbientMixerState,
  AncMode,
  AppTab,
  AudioTrack,
  BluetoothDeviceInfo,
  CustomPlaylist,
  EqPreset,
  EqSettings,
  HearingGuardState,
  HostBatteryState,
  SoundTestType,
  StudioEffectMode,
  TouchAction,
  TouchGestureMap,
} from './types';
import {
  DEFAULT_DEVICE_INFO,
  DEFAULT_EQ_SETTINGS,
  STUDIO_EFFECT_OPTIONS,
  STUDIO_IMAGES,
} from './lib/constants';
import { audioEngine, setAudioSinkDevice } from './lib/audioEngine';
import {
  deleteLocalTrackFromDb,
  isAudioFile,
  isFolderPickerSupported,
  loadAllLocalTracksFromDb,
  pickAndScanMusicFolder,
  rescanSavedMusicFolder,
  saveLocalTrackToDb,
} from './lib/localDb';
import {
  detectConnectedHeadsetOutput,
  isBluetoothBlockedByPolicy,
  isWebBluetoothSupported,
  listAudioOutputDevices,
  requestBluetoothHeadset,
  subscribeHostBattery,
  type AudioOutputOption,
  type BluetoothDeviceLike,
} from './lib/bluetooth';
import { HeadphoneView } from './components/HeadphoneView';
import { LocalLibraryView } from './components/LocalLibraryView';
import { OnlineSearchView } from './components/OnlineSearchView';
import { EqualizerView } from './components/EqualizerView';
import { StudioLabView } from './components/StudioLabView';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { QueueDrawer } from './components/QueueDrawer';
import { YouTubePlayerModal } from './components/YouTubePlayerModal';
import { AccountModal } from './components/AccountModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  auth,
  isQuotaError,
  mapAuthErrorToBengali,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  deletePlaylistFromCloud,
  deleteTrackDoc,
  loadUserCloudData,
  mergeGuestDataAndSync,
  savePlaylistToCloud,
  savePreferencesToCloud,
  saveTrackDoc,
} from './lib/cloudSync';

const STORAGE_KEYS = {
  device: 'airtune.device.v1',
  eq: 'airtune.eq.v1',
  favorites: 'airtune.favorites.v1',
  recent: 'airtune.recent.v1',
  customLinks: 'airtune.links.v1',
  playlists: 'airtune.playlists.v1',
  volume: 'airtune.volume.v1',
  hearing: 'airtune.hearing.v1',
  legacyDevice: 'sursongi.device.v1',
  legacyEq: 'sursongi.eq.v1',
  legacyFavorites: 'sursongi.favorites.v1',
};

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function readStorage<T>(key: string, fallback: T, legacyKey?: string): T {
  try {
    const raw = window.localStorage.getItem(key) || (legacyKey ? window.localStorage.getItem(legacyKey) : null);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof Headphones }> = [
  { id: 'device', label: 'হেডফোন', shortLabel: 'হেডফোন', icon: Headphones },
  { id: 'library', label: 'ফ্রি মিউজিক', shortLabel: 'মিউজিক', icon: Music },
  { id: 'search', label: 'অনলাইন সার্চ', shortLabel: 'সার্চ', icon: Search },
  { id: 'equalizer', label: 'ইকুয়ালাইজার', shortLabel: 'EQ', icon: Sliders },
  { id: 'studio', label: 'স্টুডিও ল্যাব', shortLabel: 'স্টুডিও', icon: Disc3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('library');

  const [device, setDevice] = useState<BluetoothDeviceInfo>(() => {
    const saved = readStorage<Partial<BluetoothDeviceInfo>>(STORAGE_KEYS.device, {}, STORAGE_KEYS.legacyDevice);
    const hasSavedProfile = Boolean(saved.connected && saved.name && saved.name !== DEFAULT_DEVICE_INFO.name);
    return {
      ...DEFAULT_DEVICE_INFO,
      ...saved,
      connected: hasSavedProfile,
      mode: hasSavedProfile ? 'profile_only' : 'profile_only',
      lastError: null,
      touchGestures: {
        ...DEFAULT_DEVICE_INFO.touchGestures,
        ...(saved.touchGestures || {}),
      },
      battery: {
        ...DEFAULT_DEVICE_INFO.battery,
        ...(saved.battery || {}),
        source: saved.battery?.source === 'manual' ? 'manual' : 'none',
      },
    };
  });

  const [eqSettings, setEqSettings] = useState<EqSettings>(() => {
    const saved = readStorage<Partial<EqSettings>>(STORAGE_KEYS.eq, {}, STORAGE_KEYS.legacyEq);
    return {
      ...DEFAULT_EQ_SETTINGS,
      ...saved,
      gains:
        Array.isArray(saved.gains) && saved.gains.length === 10
          ? saved.gains
          : DEFAULT_EQ_SETTINGS.gains,
      effectMode: saved.effectMode || 'normal',
      reverbLevel: typeof saved.reverbLevel === 'number' ? saved.reverbLevel : 0,
      customPresets: Array.isArray(saved.customPresets) ? saved.customPresets : [],
    };
  });

  const [localTracks, setLocalTracks] = useState<AudioTrack[]>([]);
  const [favorites, setFavorites] = useState<AudioTrack[]>(() => {
    const saved = readStorage<AudioTrack[]>(STORAGE_KEYS.favorites, [], STORAGE_KEYS.legacyFavorites);
    return Array.isArray(saved) ? saved.filter((t) => t && t.source !== 'local') : [];
  });
  const [recentTracks, setRecentTracks] = useState<AudioTrack[]>(() => {
    const saved = readStorage<AudioTrack[]>(STORAGE_KEYS.recent, []);
    return Array.isArray(saved) ? saved.filter((t) => t && t.source !== 'local') : [];
  });
  const [customLinks, setCustomLinks] = useState<AudioTrack[]>(() => {
    const saved = readStorage<AudioTrack[]>(STORAGE_KEYS.customLinks, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(() => {
    const saved = readStorage<CustomPlaylist[]>(STORAGE_KEYS.playlists, []);
    return Array.isArray(saved) ? saved : [];
  });

  const [hearingGuard, setHearingGuard] = useState<HearingGuardState>(() => {
    const key = todayKey();
    const saved = readStorage<Partial<HearingGuardState>>(STORAGE_KEYS.hearing, {});
    return {
      maxVolume: typeof saved.maxVolume === 'number' && saved.maxVolume >= 0.5 && saved.maxVolume <= 1 ? saved.maxVolume : 1,
      dailyListeningSec: saved.dateKey === key && typeof saved.dailyListeningSec === 'number' ? saved.dailyListeningSec : 0,
      dateKey: key,
    };
  });

  const [queue, setQueue] = useState<AudioTrack[]>([]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [currentTrack, setCurrentTrack] = useState<AudioTrack | null>(null);
  const [youtubeTrack, setYoutubeTrack] = useState<AudioTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState<number>(() => {
    const v = readStorage<number>(STORAGE_KEYS.volume, 0.85);
    return typeof v === 'number' && v >= 0 && v <= 1 ? v : 0.85;
  });
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const [ambient, setAmbient] = useState<AmbientMixerState>({ rain: 0, wind: 0, brown: 0 });
  const [activeTest, setActiveTest] = useState<SoundTestType | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const [hostBattery, setHostBattery] = useState<HostBatteryState>({
    supported: false,
    level: null,
    charging: false,
  });
  const [audioOutputs, setAudioOutputs] = useState<AudioOutputOption[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState('default');
  const [isConnectingBt, setIsConnectingBt] = useState(false);
  const [btPolicyBlocked, setBtPolicyBlocked] = useState(false);
  const [findChimeChannel, setFindChimeChannel] = useState<'left' | 'right' | 'both' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  // Firebase Auth & Cloud Sync state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [headerAvatarFailed, setHeaderAvatarFailed] = useState(false);
  const [openFavoritesSignal, setOpenFavoritesSignal] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const usingFallbackElementRef = useRef(false);
  const btDeviceRef = useRef<BluetoothDeviceLike | null>(null);
  const localBlobUrlsRef = useRef<Map<string, string>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const eqConnectedRef = useRef(false);
  const lowBatteryAlertedRef = useRef(false);
  const playRequestIdRef = useRef(0);
  const hydratedUidRef = useRef<string | null>(null);
  const lastSyncedPrefsJsonRef = useRef<string>('');
  const guestSnapshotRef = useRef({ favorites, recentTracks, customLinks, playlists, eqSettings, maxVolume: hearingGuard.maxVolume });
  guestSnapshotRef.current = { favorites, recentTracks, customLinks, playlists, eqSettings, maxVolume: hearingGuard.maxVolume };

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const reportCloudError = useCallback(
    (err: unknown) => {
      if (isQuotaError(err)) {
        showToast('আজকের ফ্রি সিঙ্ক সীমা শেষ হয়েছে — কাল আবার সিঙ্ক হবে।');
      }
    },
    [showToast]
  );

  // Listen to Firebase Auth state & hydrate/merge cloud account data on Google sign-in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setHeaderAvatarFailed(false);
      setAuthReady(true);

      if (!user) {
        hydratedUidRef.current = null;
        return;
      }
      if (hydratedUidRef.current === user.uid) return;
      hydratedUidRef.current = user.uid;
      setIsSyncing(true);
      setAuthError(null);

      try {
        const guestSnap = guestSnapshotRef.current;
        const merged = await mergeGuestDataAndSync(user, {
          favorites: guestSnap.favorites,
          history: guestSnap.recentTracks,
          customLinks: guestSnap.customLinks,
          playlists: guestSnap.playlists,
        });
        const nextEq = merged.eqSettings || guestSnap.eqSettings;
        const nextMaxVol = merged.maxVolume !== null ? (merged.maxVolume as number) : guestSnap.maxVolume;
        lastSyncedPrefsJsonRef.current = JSON.stringify({ eq: nextEq, maxVolume: nextMaxVol });
        setFavorites(merged.favorites);
        setRecentTracks(merged.history);
        setCustomLinks(merged.customLinks);
        setPlaylists(merged.playlists);
        if (merged.eqSettings) setEqSettings(merged.eqSettings);
        if (merged.maxVolume !== null) {
          setHearingGuard((prev) => ({ ...prev, maxVolume: merged.maxVolume as number }));
        }
        showToast(`${user.displayName || 'Google'} অ্যাকাউন্ট সিঙ্ক হয়েছে।`);
      } catch (err) {
        reportCloudError(err);
        setAuthError('অ্যাকাউন্টের ডেটা লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
      } finally {
        setIsSyncing(false);
      }
    });
    return () => unsubscribe();
  }, [reportCloudError, showToast]);

  // Load permanently saved offline phone songs & silently rescan previously granted Music folder on startup
  useEffect(() => {
    let mounted = true;
    const initLocalMusic = async () => {
      try {
        const rows = await loadAllLocalTracksFromDb();
        if (!mounted) return;
        const loaded: AudioTrack[] = [];
        rows.forEach(({ track, blobUrl }) => {
          localBlobUrlsRef.current.set(track.id, blobUrl);
          loaded.push(track);
        });
        if (loaded.length > 0) setLocalTracks(loaded);

        const scanned = await rescanSavedMusicFolder(false);
        if (!mounted || !scanned || scanned.files.length === 0) return;

        const newlyAdded: AudioTrack[] = [];
        for (const file of scanned.files) {
          const id = `local-${file.name}-${file.size}-${file.lastModified}`;
          if (localBlobUrlsRef.current.has(id)) continue;
          const url = URL.createObjectURL(file);
          localBlobUrlsRef.current.set(id, url);
          const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
          const meta = {
            id,
            title: cleanName || file.name,
            artist: 'মোবাইল স্টোরেজ',
            album: scanned.folderName || 'অফলাইন মিউজিক',
            durationSec: 0,
            genre: 'লোকাল',
            fileSizeBytes: file.size,
            addedAt: Date.now(),
          };
          newlyAdded.push({
            ...meta,
            artworkUrl: '',
            streamUrl: url,
            source: 'local',
            isFullTrack: true,
          });
          saveLocalTrackToDb(meta, file).catch(() => undefined);
        }
        if (newlyAdded.length > 0) {
          setLocalTracks((prev) => [...newlyAdded, ...prev]);
        }
      } catch {
        // Ignore startup IndexedDB errors
      }
    };
    initLocalMusic();
    return () => {
      mounted = false;
    };
  }, []);

  const getEffectiveVolume = useCallback(
    (rawVol: number, isMuted: boolean, sleepSec: number | null, maxCap: number) => {
      if (isMuted) return 0;
      let v = Math.min(rawVol, maxCap);
      if (sleepSec !== null && sleepSec > 0 && sleepSec <= 5) {
        v *= sleepSec / 5;
      }
      return Math.max(0, Math.min(1, v));
    },
    []
  );

  // Persist user settings
  useEffect(() => {
    writeStorage(STORAGE_KEYS.device, {
      connected: device.connected,
      name: device.name,
      ancMode: device.ancMode,
      lowLatencyMode: device.lowLatencyMode,
      spatialAudio: device.spatialAudio,
      wearDetection: device.wearDetection,
      multipointEnabled: device.multipointEnabled,
      touchGestures: device.touchGestures,
      battery: device.battery.source === 'manual' ? device.battery : DEFAULT_DEVICE_INFO.battery,
    });
  }, [device]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.eq, eqSettings);
    audioEngine.applySettings(eqSettings, device.spatialAudio);

    const opt = STUDIO_EFFECT_OPTIONS.find((o) => o.id === eqSettings.effectMode);
    const rate = currentTrack?.isLive ? 1.0 : opt ? opt.rate : 1.0;
    if (audioRef.current) audioRef.current.playbackRate = rate;
    if (fallbackAudioRef.current) fallbackAudioRef.current.playbackRate = rate;
  }, [eqSettings, device.spatialAudio, currentTrack?.isLive]);

  useEffect(() => {
    if (!currentUser) {
      writeStorage(STORAGE_KEYS.favorites, favorites.filter((t) => t.source !== 'local'));
    }
  }, [favorites, currentUser]);

  useEffect(() => {
    if (!currentUser) {
      writeStorage(
        STORAGE_KEYS.recent,
        recentTracks.filter((t) => t.source !== 'local').slice(0, 20)
      );
    }
  }, [recentTracks, currentUser]);

  useEffect(() => {
    if (!currentUser) {
      writeStorage(STORAGE_KEYS.customLinks, customLinks);
    }
  }, [customLinks, currentUser]);

  useEffect(() => {
    if (!currentUser) {
      writeStorage(STORAGE_KEYS.playlists, playlists);
    }
  }, [playlists, currentUser]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.hearing, hearingGuard);
  }, [hearingGuard]);

  // Debounced cloud sync for EQ & hearing guard limit (quota-efficient: >= 2.5s, skips no-op writes)
  useEffect(() => {
    if (!authReady || !currentUser || hydratedUidRef.current !== currentUser.uid) return;
    const serialized = JSON.stringify({ eq: eqSettings, maxVolume: hearingGuard.maxVolume });
    if (serialized === lastSyncedPrefsJsonRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedPrefsJsonRef.current = serialized;
      savePreferencesToCloud(currentUser.uid, eqSettings, hearingGuard.maxVolume).catch(
        reportCloudError
      );
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [authReady, currentUser, eqSettings, hearingGuard.maxVolume, reportCloudError]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.volume, volume);
    const effective = getEffectiveVolume(volume, muted, sleepRemainingSec, hearingGuard.maxVolume);
    if (audioRef.current) audioRef.current.volume = 1;
    audioEngine.setVolume(effective);
    if (fallbackAudioRef.current) fallbackAudioRef.current.volume = effective;
  }, [volume, muted, sleepRemainingSec, hearingGuard.maxVolume, getEffectiveVolume]);

  // Network connectivity listener
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Daily listening tracker — batched every 15s so playback never stutters from root re-renders
  useEffect(() => {
    if (!isPlaying) return;
    let accumulated = 0;
    const timer = window.setInterval(() => {
      accumulated += 15;
      setHearingGuard((prev) => {
        const key = todayKey();
        if (prev.dateKey !== key) {
          return { ...prev, dateKey: key, dailyListeningSec: 15 };
        }
        return { ...prev, dailyListeningSec: prev.dailyListeningSec + 15 };
      });
      accumulated = 0;
    }, 15000);
    return () => {
      window.clearInterval(timer);
      if (accumulated > 0) {
        setHearingGuard((prev) => ({ ...prev, dailyListeningSec: prev.dailyListeningSec + accumulated }));
      }
    };
  }, [isPlaying]);

  // Sleep Timer countdown with smooth 5-second fade-out
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      if (audioRef.current) audioRef.current.pause();
      if (fallbackAudioRef.current) fallbackAudioRef.current.pause();
      setIsPlaying(false);
      setAmbient({ rain: 0, wind: 0, brown: 0 });
      audioEngine.setAmbientMixer({ rain: 0, wind: 0, brown: 0 });
      setSleepRemainingSec(null);
      showToast('স্লিপ টাইমার শেষ — গান ও সাউন্ড বন্ধ করা হয়েছে।');
      return;
    }
    const timer = window.setTimeout(() => {
      setSleepRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [sleepRemainingSec, showToast]);

  // Ambient Focus Mixer sync
  useEffect(() => {
    audioEngine.setAmbientMixer(ambient);
  }, [ambient]);

  // Host battery + automatic OS Bluetooth headset audio output detection
  useEffect(() => {
    let cleanupBattery: (() => void) | null = null;
    subscribeHostBattery(setHostBattery).then((unsub) => {
      cleanupBattery = unsub;
    });

    const syncHeadsetOutputs = async () => {
      const list = await listAudioOutputDevices();
      setAudioOutputs(list);
      if (list.length > 0) {
        setSelectedSinkId((prev) => (list.some((d) => d.deviceId === prev) ? prev : list[0].deviceId));
      }
      const detected = await detectConnectedHeadsetOutput();
      if (detected) {
        setDevice((prev) => {
          if (prev.mode === 'web_bluetooth' && prev.connected) return prev;
          return {
            ...prev,
            connected: true,
            name: detected.label,
            mode: 'audio_output',
          };
        });
      }
    };

    syncHeadsetOutputs();
    navigator.mediaDevices?.addEventListener?.('devicechange', syncHeadsetOutputs);

    return () => {
      cleanupBattery?.();
      navigator.mediaDevices?.removeEventListener?.('devicechange', syncHeadsetOutputs);
      audioEngine.dispose();
      localBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      localBlobUrlsRef.current.clear();
    };
  }, []);

  const stopBothElements = () => {
    if (audioRef.current) audioRef.current.pause();
    if (fallbackAudioRef.current) fallbackAudioRef.current.pause();
  };

  const getActiveAudioElement = useCallback((): HTMLAudioElement | null => {
    return usingFallbackElementRef.current ? fallbackAudioRef.current : audioRef.current;
  }, []);

  const startPlaybackOnTrack = useCallback(
    async (track: AudioTrack, nextQueue?: AudioTrack[]) => {
      const reqId = ++playRequestIdRef.current;

      // YouTube links play via official embedded player
      if (track.source === 'youtube' && track.youtubeId) {
        stopBothElements();
        setIsPlaying(false);
        setIsBuffering(false);
        setYoutubeTrack(track);
        const now = Date.now();
        setRecentTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));
        if (currentUser) {
          saveTrackDoc(currentUser.uid, 'history', track, now).catch(reportCloudError);
        }
        showToast(`YouTube চালু হচ্ছে: ${track.title}`);
        return;
      }

      setYoutubeTrack(null);
      if (nextQueue && nextQueue.length > 0) {
        setQueue(nextQueue.filter((q) => q.source !== 'youtube'));
      }
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);
      setIsBuffering(true);
      setIsPlaying(true); // Instant tactile UI response
      stopBothElements();

      if (track.source !== 'local') {
        const now = Date.now();
        setRecentTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));
        if (currentUser) {
          saveTrackDoc(currentUser.uid, 'history', track, now).catch(reportCloudError);
        }
      }

      const primaryEl = audioRef.current;
      const fallbackEl = fallbackAudioRef.current;
      if (!primaryEl) return;

      const opt = STUDIO_EFFECT_OPTIONS.find((o) => o.id === eqSettings.effectMode);
      const rate = track.isLive ? 1.0 : opt ? opt.rate : 1.0;

      // Live radio & custom web streams often block Web Audio CORS — play directly on fallback element
      const useDirectFirst = track.source === 'radio' || track.source === 'custom_url';

      if (useDirectFirst && fallbackEl) {
        usingFallbackElementRef.current = true;
        fallbackEl.src = track.streamUrl;
        fallbackEl.playbackRate = 1.0;
        fallbackEl.volume = getEffectiveVolume(
          volume,
          muted,
          sleepRemainingSec,
          hearingGuard.maxVolume
        );
        try {
          await fallbackEl.play();
          if (playRequestIdRef.current !== reqId) {
            fallbackEl.pause();
            return;
          }
          setIsPlaying(true);
          setIsBuffering(false);
        } catch {
          if (playRequestIdRef.current !== reqId) return;
          setIsPlaying(false);
          setIsBuffering(false);
          showToast('এই স্ট্রিম লিংকটি এই মুহূর্তে চালু হচ্ছে না। অন্যটি চেষ্টা করুন।');
        }
        return;
      }

      if (!eqConnectedRef.current) {
        try {
          audioEngine.connect(primaryEl, eqSettings, device.spatialAudio);
          audioEngine.setVolume(
            getEffectiveVolume(volume, muted, sleepRemainingSec, hearingGuard.maxVolume)
          );
          eqConnectedRef.current = true;
        } catch {
          // Continue even if AudioContext blocked
        }
      }
      // Non-blocking resume so play() triggers instantly on tap!
      void audioEngine.resume();

      // Use same-origin proxy first for iTunes (short previews); use direct CDN edge first for
      // full-length Archive & Audius streams (1 hop = far faster start & pause!), falling back to proxy if needed.
      const proxyUrl = track.proxyEligible
        ? `/api/stream?url=${encodeURIComponent(track.streamUrl)}`
        : track.streamUrl;
      const primaryUrl = track.source === 'itunes' ? proxyUrl : track.streamUrl;
      const secondaryUrl = track.source === 'itunes' ? track.streamUrl : proxyUrl;

      usingFallbackElementRef.current = false;
      primaryEl.crossOrigin = track.source === 'local' || track.source === 'itunes' ? null : 'anonymous';
      primaryEl.src = primaryUrl;
      primaryEl.playbackRate = rate;

      try {
        await primaryEl.play();
        if (playRequestIdRef.current !== reqId) {
          primaryEl.pause();
          return;
        }
        setIsPlaying(true);
        setIsBuffering(false);
      } catch {
        if (playRequestIdRef.current !== reqId) return;
        if (track.source !== 'local' && fallbackEl) {
          usingFallbackElementRef.current = true;
          fallbackEl.src = secondaryUrl;
          fallbackEl.playbackRate = rate;
          fallbackEl.volume = getEffectiveVolume(
            volume,
            muted,
            sleepRemainingSec,
            hearingGuard.maxVolume
          );
          try {
            await fallbackEl.play();
            if (playRequestIdRef.current !== reqId) {
              fallbackEl.pause();
              return;
            }
            setIsPlaying(true);
            setIsBuffering(false);
          } catch {
            if (playRequestIdRef.current !== reqId) return;
            setIsPlaying(false);
            setIsBuffering(false);
            showToast('এই গানটি এই মুহূর্তে চালু করা যায়নি। অন্য গান চেষ্টা করুন।');
          }
        } else {
          setIsPlaying(false);
          setIsBuffering(false);
          showToast('অডিও ফাইলটি প্লে করা যায়নি।');
        }
      }
    },
    [
      currentUser,
      device.spatialAudio,
      eqSettings,
      getEffectiveVolume,
      hearingGuard.maxVolume,
      muted,
      reportCloudError,
      showToast,
      sleepRemainingSec,
      volume,
    ]
  );

  const handleTogglePlay = useCallback(() => {
    const el = getActiveAudioElement();
    if (!el || !currentTrack) return;
    if (isPlaying || !el.paused) {
      // Cancel any pending slow play() immediately & pause synchronously with ZERO lag
      playRequestIdRef.current += 1;
      stopBothElements();
      setIsPlaying(false);
      setIsBuffering(false);
    } else {
      const reqId = ++playRequestIdRef.current;
      setIsPlaying(true);
      void audioEngine.resume();
      el.play()
        .then(() => {
          if (playRequestIdRef.current !== reqId) {
            el.pause();
          } else {
            setIsBuffering(false);
          }
        })
        .catch(() => {
          if (playRequestIdRef.current === reqId) {
            setIsPlaying(false);
            setIsBuffering(false);
            showToast('আবার প্লে বাটনে ট্যাপ করুন।');
          }
        });
    }
  }, [currentTrack, getActiveAudioElement, isPlaying, showToast]);

  const handleNext = useCallback(() => {
    if (queue.length === 0) return;
    if (shuffle && queue.length > 1) {
      const candidates = queue.filter((t) => t.id !== currentTrack?.id);
      const next = candidates[Math.floor(Math.random() * candidates.length)];
      if (next) startPlaybackOnTrack(next);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack?.id);
    const nextIdx = idx >= 0 ? (idx + 1) % queue.length : 0;
    startPlaybackOnTrack(queue[nextIdx]);
  }, [currentTrack?.id, queue, shuffle, startPlaybackOnTrack]);

  const handlePrev = useCallback(() => {
    const el = getActiveAudioElement();
    if (el && el.currentTime > 3 && !currentTrack?.isLive) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === currentTrack?.id);
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    startPlaybackOnTrack(queue[prevIdx]);
  }, [currentTrack?.id, currentTrack?.isLive, getActiveAudioElement, queue, startPlaybackOnTrack]);

  const handleSeek = useCallback(
    (time: number) => {
      if (currentTrack?.isLive) return;
      const el = getActiveAudioElement();
      if (!el) return;
      el.currentTime = time;
      setCurrentTime(time);
    },
    [currentTrack?.isLive, getActiveAudioElement]
  );

  const lastPositionSyncRef = useRef(0);
  const defaultTitleRef = 'AirTune — ব্লুটুথ হেডফোন ও মিউজিক স্টুডিও';

  const handleMediaPlay = useCallback(() => {
    const el = getActiveAudioElement();
    if (!el || !currentTrack) return;
    const reqId = ++playRequestIdRef.current;
    setIsPlaying(true);
    void audioEngine.resume();
    el.play()
      .then(() => {
        if (playRequestIdRef.current !== reqId) {
          el.pause();
        } else {
          setIsBuffering(false);
        }
      })
      .catch(() => {
        if (playRequestIdRef.current === reqId) {
          setIsPlaying(false);
          setIsBuffering(false);
        }
      });
  }, [currentTrack, getActiveAudioElement]);

  const handleMediaPause = useCallback(() => {
    playRequestIdRef.current += 1;
    stopBothElements();
    setIsPlaying(false);
    setIsBuffering(false);
  }, []);

  // Update document title cleanly while audio plays in background
  useEffect(() => {
    if (currentTrack && isPlaying) {
      document.title = `▶ ${currentTrack.title} — AirTune`;
    } else if (currentTrack) {
      document.title = `${currentTrack.title} — AirTune`;
    } else {
      document.title = defaultTitleRef;
    }
  }, [currentTrack, isPlaying]);

  // Media Session API for Android lock-screen / notification shade & Bluetooth headset controls
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!currentTrack) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // Ignore
      }
      return;
    }

    const artwork: MediaImage[] = currentTrack.artworkUrl
      ? [
          { src: currentTrack.artworkUrl, sizes: '512x512' },
          { src: currentTrack.artworkUrl, sizes: '192x192' },
        ]
      : [
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: STUDIO_IMAGES.localVinyl, sizes: '512x512' },
        ];

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || 'AirTune',
        album: currentTrack.album || 'AirTune মিউজিক',
        artwork,
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', handleMediaPlay);
      navigator.mediaSession.setActionHandler('pause', handleMediaPause);
      navigator.mediaSession.setActionHandler('stop', () => {
        handleMediaPause();
        handleSeek(0);
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => handleNext());
      navigator.mediaSession.setActionHandler('previoustrack', () => handlePrev());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const el = getActiveAudioElement();
        if (!el || currentTrack.isLive) return;
        const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 10;
        handleSeek(Math.max(0, (el.currentTime || 0) - offset));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const el = getActiveAudioElement();
        if (!el || currentTrack.isLive) return;
        const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 10;
        const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
        handleSeek(maxDur > 0 ? Math.min(maxDur, (el.currentTime || 0) + offset) : (el.currentTime || 0) + offset);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number' && !currentTrack.isLive) {
          handleSeek(details.seekTime);
        }
      });
    } catch {
      // Ignore unsupported action handlers
    }
  }, [
    currentTrack,
    duration,
    getActiveAudioElement,
    handleMediaPause,
    handleMediaPlay,
    handleNext,
    handlePrev,
    handleSeek,
    isPlaying,
  ]);

  // Audio element events
  useEffect(() => {
    const primary = audioRef.current;
    const fallback = fallbackAudioRef.current;

    const makeHandlers = (isFallback: boolean) => ({
      onTimeUpdate: (e: Event) => {
        if (usingFallbackElementRef.current !== isFallback) return;
        const target = e.currentTarget as HTMLAudioElement;
        const pos = target.currentTime || 0;
        setCurrentTime(pos);
        const now = Date.now();
        if (
          'mediaSession' in navigator &&
          typeof navigator.mediaSession.setPositionState === 'function' &&
          now - lastPositionSyncRef.current > 2000 &&
          Number.isFinite(target.duration) &&
          target.duration > 0
        ) {
          lastPositionSyncRef.current = now;
          try {
            navigator.mediaSession.setPositionState({
              duration: target.duration,
              playbackRate: target.playbackRate || 1,
              position: Math.min(pos, target.duration),
            });
          } catch {
            // Ignore invalid position state
          }
        }
      },
      onLoadedMetadata: (e: Event) => {
        if (usingFallbackElementRef.current !== isFallback) return;
        const target = e.currentTarget as HTMLAudioElement;
        if (Number.isFinite(target.duration) && target.duration > 0) {
          setDuration(target.duration);
          if ('mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function') {
            try {
              navigator.mediaSession.setPositionState({
                duration: target.duration,
                playbackRate: target.playbackRate || 1,
                position: Math.min(target.currentTime || 0, target.duration),
              });
            } catch {
              // Ignore
            }
          }
        }
      },
      onWaiting: () => {
        if (usingFallbackElementRef.current === isFallback) setIsBuffering(true);
      },
      onCanPlay: () => {
        if (usingFallbackElementRef.current === isFallback) setIsBuffering(false);
      },
      onStalled: () => {
        if (usingFallbackElementRef.current === isFallback) setIsBuffering(true);
      },
      onError: () => {
        if (usingFallbackElementRef.current !== isFallback) return;
        setIsBuffering(false);
        setIsPlaying(false);
        if ('mediaSession' in navigator) {
          try {
            navigator.mediaSession.playbackState = 'paused';
          } catch {
            // Ignore
          }
        }
        showToast('নেটওয়ার্ক বা স্ট্রিম সমস্যায় গান আটকে গেছে। আবার চেষ্টা করুন।');
      },
      onPlaying: () => {
        if (usingFallbackElementRef.current === isFallback) {
          setIsBuffering(false);
          setIsPlaying(true);
          if ('mediaSession' in navigator) {
            try {
              navigator.mediaSession.playbackState = 'playing';
            } catch {
              // Ignore
            }
          }
        }
      },
      onPause: () => {
        if (usingFallbackElementRef.current === isFallback) {
          setIsPlaying(false);
          if ('mediaSession' in navigator) {
            try {
              navigator.mediaSession.playbackState = 'paused';
            } catch {
              // Ignore
            }
          }
        }
      },
      onEnded: () => {
        if (usingFallbackElementRef.current !== isFallback) return;
        if (repeat) {
          const target = isFallback ? fallback : primary;
          if (target) {
            target.currentTime = 0;
            target.play().catch(() => undefined);
          }
        } else {
          handleNext();
        }
      },
    });

    const pH = makeHandlers(false);
    const fH = makeHandlers(true);
    const bind = (el: HTMLAudioElement | null, h: typeof pH) => {
      if (!el) return;
      el.addEventListener('timeupdate', h.onTimeUpdate);
      el.addEventListener('loadedmetadata', h.onLoadedMetadata);
      el.addEventListener('waiting', h.onWaiting);
      el.addEventListener('canplay', h.onCanPlay);
      el.addEventListener('stalled', h.onStalled);
      el.addEventListener('error', h.onError);
      el.addEventListener('playing', h.onPlaying);
      el.addEventListener('pause', h.onPause);
      el.addEventListener('ended', h.onEnded);
    };
    const unbind = (el: HTMLAudioElement | null, h: typeof pH) => {
      if (!el) return;
      el.removeEventListener('timeupdate', h.onTimeUpdate);
      el.removeEventListener('loadedmetadata', h.onLoadedMetadata);
      el.removeEventListener('waiting', h.onWaiting);
      el.removeEventListener('canplay', h.onCanPlay);
      el.removeEventListener('stalled', h.onStalled);
      el.removeEventListener('error', h.onError);
      el.removeEventListener('playing', h.onPlaying);
      el.removeEventListener('pause', h.onPause);
      el.removeEventListener('ended', h.onEnded);
    };

    bind(primary, pH);
    bind(fallback, fH);
    return () => {
      unbind(primary, pH);
      unbind(fallback, fH);
    };
  }, [handleNext, repeat, showToast]);

  const handleConnectBluetooth = async () => {
    // Always refresh real OS audio output detection first
    const detected = await detectConnectedHeadsetOutput();
    if (detected) {
      setDevice((prev) => ({
        ...prev,
        connected: true,
        name: detected.label,
        mode: prev.mode === 'web_bluetooth' ? 'web_bluetooth' : 'audio_output',
      }));
    }

    if (!isWebBluetoothSupported()) {
      setBtPolicyBlocked(true);
      setActiveTab('device');
      return;
    }

    setIsConnectingBt(true);
    setDevice((prev) => ({ ...prev, lastError: null }));
    try {
      const result = await requestBluetoothHeadset(
        (liveLevel) => {
          if (liveLevel <= 20 && !lowBatteryAlertedRef.current) {
            lowBatteryAlertedRef.current = true;
            showToast(`সতর্কতা: হেডফোনের চার্জ কম (${liveLevel}%)। চার্জে লাগান।`);
          } else if (liveLevel > 25) {
            lowBatteryAlertedRef.current = false;
          }
          setDevice((prev) => ({
            ...prev,
            battery: {
              ...prev.battery,
              singleUnit: liveLevel,
              left: liveLevel,
              right: liveLevel,
              source: 'bluetooth_live',
              lastUpdated: Date.now(),
            },
          }));
        },
        () => {
          btDeviceRef.current = null;
          setDevice((prev) => ({
            ...prev,
            connected: false,
            mode: 'profile_only',
          }));
          showToast('ব্লুটুথ হেডফোন সংযোগ বিচ্ছিন্ন হয়েছে।');
        }
      );

      setBtPolicyBlocked(false);
      btDeviceRef.current = result.device;
      setDevice((prev) => ({
        ...prev,
        connected: true,
        name: result.device.name || 'ব্লুটুথ হেডফোন',
        id: result.device.id,
        mode: 'web_bluetooth',
        manufacturer: result.manufacturer,
        model: result.model,
        lastError: null,
        battery:
          result.batteryLevel !== null
            ? {
                ...prev.battery,
                singleUnit: result.batteryLevel,
                left: result.batteryLevel,
                right: result.batteryLevel,
                source: 'bluetooth_live',
                lastUpdated: Date.now(),
              }
            : prev.battery,
      }));
      showToast(
        result.batteryLevel !== null
          ? `${result.device.name || 'হেডফোন'} সংযুক্ত · চার্জ ${result.batteryLevel}%`
          : `${result.device.name || 'হেডফোন'} সংযুক্ত হয়েছে।`
      );
    } catch (err) {
      if (isBluetoothBlockedByPolicy(err) || (err instanceof Error && err.message === 'UNSUPPORTED_BLUETOOTH')) {
        setBtPolicyBlocked(true);
        setActiveTab('device');
        showToast(
          detected
            ? `সংযুক্ত: ${detected.label}`
            : 'প্রিভিউতে সরাসরি ব্লুটুথ স্ক্যান বন্ধ — Chrome-এ আলাদা ট্যাবে খুলুন।'
        );
      }
    } finally {
      setIsConnectingBt(false);
    }
  };

  const handleDisconnectBluetooth = () => {
    try {
      btDeviceRef.current?.gatt?.disconnect();
    } catch {
      // Ignore
    }
    btDeviceRef.current = null;
    setDevice((prev) => ({
      ...prev,
      connected: false,
      mode: 'profile_only',
    }));
    showToast('ব্লুটুথ সংযোগ বিচ্ছিন্ন করা হয়েছে।');
  };

  const handleSelectAudioOutput = async (sinkId: string) => {
    setSelectedSinkId(sinkId);
    const okPrimary = await setAudioSinkDevice(audioRef.current, sinkId);
    await setAudioSinkDevice(fallbackAudioRef.current, sinkId);
    const found = audioOutputs.find((o) => o.deviceId === sinkId);
    if (okPrimary && found) {
      setDevice((prev) => ({
        ...prev,
        connected: prev.mode === 'web_bluetooth' ? prev.connected : sinkId !== 'default',
        name: prev.mode === 'web_bluetooth' ? prev.name : found.label,
        mode: prev.mode === 'web_bluetooth' ? 'web_bluetooth' : 'audio_output',
      }));
      showToast(`অডিও আউটপুট: ${found.label}`);
    } else if (found) {
      showToast('সিস্টেম ব্লুটুথ সেটিংস থেকে হেডফোন সিলেক্ট করুন।');
    }
  };

  const handleRefreshOutputs = async () => {
    const list = await listAudioOutputDevices();
    setAudioOutputs(list);
    showToast('অডিও আউটপুট তালিকা আপডেট হয়েছে।');
  };

  const handleToggleFindChime = (channel: 'left' | 'right' | 'both') => {
    if (findChimeChannel === channel) {
      audioEngine.stopFindChime();
      setFindChimeChannel(null);
      return;
    }
    audioEngine.startFindChime(channel);
    setFindChimeChannel(channel);
    showToast(
      channel === 'left'
        ? 'বাম ইয়ারবাডে খোঁজার শব্দ চলছে…'
        : channel === 'right'
        ? 'ডান ইয়ারবাডে খোঁজার শব্দ চলছে…'
        : 'উভয় ইয়ারবাডে খোঁজার শব্দ চলছে…'
    );
  };

  const handlePlaySoundTest = (type: SoundTestType) => {
    if (activeTest === type) {
      audioEngine.stopSoundTest();
      setActiveTest(null);
      return;
    }
    setActiveTest(type);
    audioEngine.playSoundTest(type, () => setActiveTest(null));
  };

  const handleImportFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter(isAudioFile);
    if (arr.length === 0) {
      showToast('এই ফোল্ডারে কোনো অডিও ফাইল পাওয়া যায়নি।');
      return;
    }
    const created: AudioTrack[] = [];
    for (const file of arr) {
      const id = `local-${file.name}-${file.size}-${file.lastModified}`;
      if (localBlobUrlsRef.current.has(id)) continue;
      const url = URL.createObjectURL(file);
      localBlobUrlsRef.current.set(id, url);
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const addedAt = Date.now();
      const meta = {
        id,
        title: cleanName || file.name,
        artist: 'মোবাইল স্টোরেজ',
        album: 'অফলাইন মিউজিক',
        durationSec: 0,
        genre: 'লোকাল',
        fileSizeBytes: file.size,
        addedAt,
      };
      created.push({
        ...meta,
        artworkUrl: '',
        streamUrl: url,
        source: 'local',
        isFullTrack: true,
      });
      saveLocalTrackToDb(meta, file).catch(() => undefined);
    }
    if (created.length > 0) {
      setLocalTracks((prev) => [...created, ...prev]);
      showToast(`${created.length} টি গান স্থায়ীভাবে সেভ হয়েছে।`);
      if (!currentTrack) {
        startPlaybackOnTrack(created[0], [...created, ...localTracks]);
      }
    } else {
      showToast('এই গানগুলো আগে থেকেই যোগ করা আছে।');
    }
  };

  const handleScanFolder = async () => {
    try {
      const res = await pickAndScanMusicFolder();
      if (!res) {
        showToast('আপনার ব্রাউজার ফোল্ডার স্ক্যান সাপোর্ট করে না — ফাইল বেছে নিন।');
        return;
      }
      if (res.files.length === 0) {
        showToast(`“${res.folderName}” ফোল্ডারে কোনো অডিও ফাইল পাওয়া যায়নি।`);
        return;
      }
      await handleImportFiles(res.files);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (!msg.includes('abort') && !msg.includes('cancel')) {
        showToast('ফোল্ডার খোলা যায়নি। “এক বা একাধিক গান” দিয়ে চেষ্টা করুন।');
      }
    }
  };

  const handleRescanFolder = async () => {
    const res = await rescanSavedMusicFolder();
    if (!res) {
      showToast('আগে একবার “পুরো ফোল্ডার স্ক্যান করুন” দিয়ে ফোল্ডার নির্বাচন করুন।');
      return;
    }
    await handleImportFiles(res.files);
  };

  const handleRemoveLocalTrack = (id: string) => {
    const blob = localBlobUrlsRef.current.get(id);
    if (blob) {
      URL.revokeObjectURL(blob);
      localBlobUrlsRef.current.delete(id);
    }
    deleteLocalTrackFromDb(id).catch(() => undefined);
    setLocalTracks((prev) => prev.filter((t) => t.id !== id));
    if (currentTrack?.id === id) {
      stopBothElements();
      setIsPlaying(false);
      setCurrentTrack(null);
    }
  };

  const handleToggleFavorite = (track: AudioTrack) => {
    const exists = favorites.some((t) => t.id === track.id);
    if (exists) {
      setFavorites((prev) => prev.filter((t) => t.id !== track.id));
      showToast('পছন্দের তালিকা থেকে সরানো হয়েছে।');
      if (currentUser && track.source !== 'local') {
        deleteTrackDoc(currentUser.uid, 'favorites', track.id).catch(reportCloudError);
      }
    } else {
      const savedTrack: AudioTrack = { ...track, addedAt: Date.now() };
      setFavorites((prev) => [savedTrack, ...prev.filter((t) => t.id !== track.id)]);
      showToast(
        currentUser
          ? 'পছন্দের গান Google অ্যাকাউন্টে সেভ হয়েছে।'
          : 'পছন্দের তালিকায় সেভ হয়েছে।'
      );
      if (currentUser && track.source !== 'local') {
        saveTrackDoc(currentUser.uid, 'favorites', savedTrack, 0).catch(reportCloudError);
      }
    }
  };

  const handleRemoveHistoryTrack = (id: string) => {
    setRecentTracks((prev) => prev.filter((t) => t.id !== id));
    if (currentUser) {
      deleteTrackDoc(currentUser.uid, 'history', id).catch(reportCloudError);
    }
    showToast('হিস্ট্রি থেকে সরানো হয়েছে।');
  };

  const handleAddCustomLink = (track: AudioTrack) => {
    setCustomLinks((prev) => [track, ...prev.filter((t) => t.streamUrl !== track.streamUrl)]);
    if (currentUser) {
      saveTrackDoc(currentUser.uid, 'customLinks', track, 0).catch(reportCloudError);
    }
  };

  const handleRemoveCustomLink = (id: string) => {
    setCustomLinks((prev) => prev.filter((t) => t.id !== id));
    if (currentUser) {
      deleteTrackDoc(currentUser.uid, 'customLinks', id).catch(reportCloudError);
    }
    if (youtubeTrack?.id === id) setYoutubeTrack(null);
    if (currentTrack?.id === id) {
      stopBothElements();
      setIsPlaying(false);
      setCurrentTrack(null);
    }
  };

  const handleCreatePlaylist = (name: string) => {
    const pl: CustomPlaylist = {
      id: `pl-${Date.now()}`,
      name,
      tracks: [],
      createdAt: Date.now(),
    };
    setPlaylists((prev) => [pl, ...prev]);
    if (currentUser) {
      savePlaylistToCloud(currentUser.uid, pl).catch(reportCloudError);
    }
    showToast(`“${name}” প্লেলিস্ট তৈরি হয়েছে।`);
  };

  const handleDeletePlaylist = (id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    if (currentUser) {
      deletePlaylistFromCloud(currentUser.uid, id).catch(reportCloudError);
    }
    showToast('প্লেলিস্ট মুছে ফেলা হয়েছে।');
  };

  const handleAddTrackToPlaylist = (playlistId: string, track: AudioTrack) => {
    let updatedPlaylist: CustomPlaylist | null = null;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.tracks.some((t) => t.id === track.id)) return p;
        updatedPlaylist = { ...p, tracks: [track, ...p.tracks].slice(0, 50) };
        return updatedPlaylist;
      })
    );
    if (currentUser && updatedPlaylist) {
      savePlaylistToCloud(currentUser.uid, updatedPlaylist).catch(reportCloudError);
    }
    showToast('প্লেলিস্টে যোগ হয়েছে।');
  };

  const handleRemoveTrackFromPlaylist = (playlistId: string, trackId: string) => {
    let updatedPlaylist: CustomPlaylist | null = null;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        updatedPlaylist = { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) };
        return updatedPlaylist;
      })
    );
    if (currentUser && updatedPlaylist) {
      savePlaylistToCloud(currentUser.uid, updatedPlaylist).catch(reportCloudError);
    }
  };

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(mapAuthErrorToBengali(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      // Clear active account view in memory ONLY — cloud history & favorites stay safely stored in Firestore!
      hydratedUidRef.current = null;
      lastSyncedPrefsJsonRef.current = '';
      setFavorites(readStorage<AudioTrack[]>(STORAGE_KEYS.favorites, [], STORAGE_KEYS.legacyFavorites).filter((t) => t && t.source !== 'local'));
      setRecentTracks(readStorage<AudioTrack[]>(STORAGE_KEYS.recent, []).filter((t) => t && t.source !== 'local'));
      setCustomLinks(readStorage<AudioTrack[]>(STORAGE_KEYS.customLinks, []));
      setPlaylists(readStorage<CustomPlaylist[]>(STORAGE_KEYS.playlists, []));
      setAccountOpen(false);
      showToast('লগআউট হয়েছে — আপনার পছন্দ ও হিস্ট্রি Google অ্যাকাউন্টে নিরাপদ আছে।');
    } catch {
      setAuthError('লগআউট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    }
  };

  const handleManualSync = async () => {
    if (!currentUser) return;
    setIsSyncing(true);
    setAuthError(null);
    try {
      const cloud = await loadUserCloudData(currentUser.uid);
      const nextEq = cloud.eqSettings || guestSnapshotRef.current.eqSettings;
      const nextMaxVol = cloud.maxVolume !== null ? (cloud.maxVolume as number) : guestSnapshotRef.current.maxVolume;
      lastSyncedPrefsJsonRef.current = JSON.stringify({ eq: nextEq, maxVolume: nextMaxVol });
      setFavorites(cloud.favorites);
      setRecentTracks(cloud.history);
      setCustomLinks(cloud.customLinks);
      setPlaylists(cloud.playlists);
      if (cloud.eqSettings) setEqSettings(cloud.eqSettings);
      if (cloud.maxVolume !== null) {
        setHearingGuard((prev) => ({ ...prev, maxVolume: cloud.maxVolume as number }));
      }
      showToast('অ্যাকাউন্টের ডেটা আপডেট হয়েছে।');
    } catch (err) {
      reportCloudError(err);
      setAuthError('সিঙ্ক করতে সমস্যা হয়েছে।');
    } finally {
      setIsSyncing(false);
    }
  };

  const isCurrentFavorite = useMemo(
    () => Boolean(currentTrack && favorites.some((f) => f.id === currentTrack.id)),
    [currentTrack, favorites]
  );

  const handleApplyEqPreset = (preset: EqPreset) => {
    setEqSettings((prev) => ({
      ...prev,
      enabled: true,
      presetId: preset.id,
      gains: [...preset.gains],
      bassBoost: preset.bassBoost,
      preamp: preset.preamp,
    }));
    showToast(`ইকুয়ালাইজার: ${preset.name}`);
  };

  const handleSaveCustomPreset = (name: string) => {
    const newPreset: EqPreset = {
      id: `custom-${Date.now()}`,
      name,
      gains: [...eqSettings.gains],
      bassBoost: eqSettings.bassBoost,
      preamp: eqSettings.preamp,
      isCustom: true,
    };
    setEqSettings((prev) => ({
      ...prev,
      presetId: newPreset.id,
      customPresets: [...prev.customPresets, newPreset],
    }));
    showToast(`“${name}” প্রিসেট সংরক্ষিত হয়েছে।`);
  };

  const handleDeleteCustomPreset = (id: string) => {
    setEqSettings((prev) => ({
      ...prev,
      presetId: prev.presetId === id ? 'flat' : prev.presetId,
      customPresets: prev.customPresets.filter((p) => p.id !== id),
    }));
    showToast('কাস্টম প্রিসেট মুছে ফেলা হয়েছে।');
  };

  const handleResetEq = () => {
    setEqSettings((prev) => ({
      ...DEFAULT_EQ_SETTINGS,
      customPresets: prev.customPresets,
    }));
    showToast('ইকুয়ালাইজার রিসেট হয়েছে।');
  };

  const handleSetEffectMode = (mode: StudioEffectMode) => {
    setEqSettings((prev) => ({
      ...prev,
      effectMode: mode,
      reverbLevel:
        mode === 'slowed_reverb'
          ? Math.max(prev.reverbLevel, 55)
          : mode === '8d'
          ? Math.max(prev.reverbLevel, 25)
          : mode === 'normal'
          ? 0
          : prev.reverbLevel,
    }));
    const label = STUDIO_EFFECT_OPTIONS.find((o) => o.id === mode)?.label || mode;
    showToast(`অডিও ইফেক্ট: ${label}`);
  };

  const handleSetSleepTimer = (minutes: number) => {
    if (minutes <= 0) {
      setSleepRemainingSec(null);
      showToast('স্লিপ টাইমার বন্ধ করা হয়েছে।');
    } else {
      setSleepRemainingSec(minutes * 60);
      showToast(`${minutes} মিনিটের স্লিপ টাইমার চালু হয়েছে।`);
    }
  };

  const bottomPaddingClass = currentTrack || youtubeTrack ? 'pb-44 md:pb-32' : 'pb-24 md:pb-12';

  return (
    <div className="min-h-screen bg-[#101215] text-[#F3F4F6] flex flex-col">
      <audio ref={audioRef} preload="auto" playsInline className="hidden" />
      <audio ref={fallbackAudioRef} preload="auto" playsInline className="hidden" />
      {isOffline ? (
        <div
          role="status"
          className="bg-[#2A1918] border-b border-[#E05A47]/40 px-4 py-2 text-center text-xs text-[#F3F4F6]"
        >
          ইন্টারনেট সংযোগ বিচ্ছিন্ন — ফোনের অফলাইন গান ও ইকুয়ালাইজার স্বাভাবিকভাবে চলবে।
        </div>
      ) : null}

      {/* Solid Opaque Top Bar (safe-area aware for standalone installed PWA) */}
      <header className="sticky top-0 z-30 bg-[#14161A] border-b border-[#262A33] pt-safe">
        <div className="max-w-7xl mx-auto h-14 md:h-16 px-4 md:px-6 flex items-center justify-between gap-3 md:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('device')}
            className="flex items-center gap-2 font-display text-lg md:text-xl font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/file_0000000038d09208931b78b4be0ba417_14715553.png"
              alt="AirTune লোগো"
              className="w-8 h-8 md:w-9 md:h-9 rounded-xl object-cover bg-[#101215] shrink-0"
            />
            <span>AirTune</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium" aria-label="প্রধান মেনু">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#F3F4F6] border-[#E8923E]'
                      : 'text-[#A6ACB8] border-transparent hover:text-[#F3F4F6]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={device.connected ? () => setActiveTab('device') : handleConnectBluetooth}
              className={`min-h-[38px] md:min-h-[40px] px-3 md:px-4 rounded-xl text-xs md:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                device.connected
                  ? 'bg-[#182923] text-[#3FA37A] border border-[#3FA37A]/50'
                  : 'bg-[#E8923E] text-[#101215] hover:bg-[#F2AC63]'
              }`}
            >
              <Bluetooth className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[100px] sm:max-w-[140px]">
                {device.connected ? device.name : 'সংযুক্ত করুন'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAccountOpen(true);
              }}
              aria-label={currentUser ? 'Google অ্যাকাউন্ট' : 'লগইন করুন'}
              className={`min-h-[38px] md:min-h-[40px] min-w-[38px] md:px-3 rounded-xl border flex items-center justify-center gap-2 text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                currentUser
                  ? 'bg-[#171A1F] border-[#3FA37A]/60 text-[#F3F4F6]'
                  : 'bg-[#171A1F] border-[#323742] text-[#A6ACB8] hover:text-[#F3F4F6] hover:border-[#E8923E]'
              }`}
            >
              {currentUser?.photoURL && !headerAvatarFailed ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'প্রোফাইল'}
                  referrerPolicy="no-referrer"
                  onError={() => setHeaderAvatarFailed(true)}
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                />
              ) : (
                <UserIcon className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden md:inline max-w-[100px] truncate">
                {currentUser ? currentUser.displayName?.split(' ')[0] || 'অ্যাকাউন্ট' : 'লগইন'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 pt-5 md:pt-8 ${bottomPaddingClass}`}>
        {activeTab === 'device' ? (
          <HeadphoneView
            device={device}
            hostBattery={hostBattery}
            audioOutputs={audioOutputs}
            selectedSinkId={selectedSinkId}
            isConnecting={isConnectingBt}
            btPolicyBlocked={btPolicyBlocked}
            findChimeChannel={findChimeChannel}
            onConnectBluetooth={handleConnectBluetooth}
            onDisconnectBluetooth={handleDisconnectBluetooth}
            onSelectAudioOutput={handleSelectAudioOutput}
            onRefreshOutputs={handleRefreshOutputs}
            onSetAncMode={(ancMode: AncMode) => {
              setDevice((prev) => ({ ...prev, ancMode }));
              showToast(
                ancMode === 'anc'
                  ? 'ANC চালু করা হয়েছে।'
                  : ancMode === 'transparency'
                  ? 'ট্রান্সপারেন্সি মোড চালু।'
                  : 'সাধারণ সাউন্ড মোড।'
              );
            }}
            onToggleSetting={(key) => {
              setDevice((prev) => ({ ...prev, [key]: !prev[key] }));
            }}
            onUpdateGesture={(key: keyof TouchGestureMap, action: TouchAction) => {
              setDevice((prev) => ({
                ...prev,
                touchGestures: { ...prev.touchGestures, [key]: action },
              }));
              showToast('টাচ কন্ট্রোল আপডেট হয়েছে।');
            }}
            onUpdateManualBattery={(patch) => {
              setDevice((prev) => ({
                ...prev,
                battery: {
                  ...prev.battery,
                  ...patch,
                  source: 'manual',
                  lastUpdated: Date.now(),
                },
              }));
            }}
            onToggleFindChime={handleToggleFindChime}
          />
        ) : null}

        {activeTab === 'library' ? (
          <LocalLibraryView
            tracks={localTracks}
            favorites={favorites}
            recentTracks={recentTracks}
            customLinks={customLinks}
            playlists={playlists}
            currentTrackId={youtubeTrack?.id || currentTrack?.id || null}
            isPlaying={isPlaying}
            openFavoritesSignal={openFavoritesSignal}
            onImportFiles={handleImportFiles}
            onScanFolder={handleScanFolder}
            onRescanFolder={handleRescanFolder}
            folderScanSupported={isFolderPickerSupported()}
            onPlayTrack={startPlaybackOnTrack}
            onRemoveLocalTrack={handleRemoveLocalTrack}
            onToggleFavorite={handleToggleFavorite}
            onRemoveHistoryTrack={handleRemoveHistoryTrack}
            onAddCustomLink={handleAddCustomLink}
            onRemoveCustomLink={handleRemoveCustomLink}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onAddTrackToPlaylist={handleAddTrackToPlaylist}
            onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
          />
        ) : null}

        {activeTab === 'search' ? (
          <OnlineSearchView
            favorites={favorites}
            recentTracks={recentTracks}
            currentTrackId={currentTrack?.id || null}
            isPlaying={isPlaying}
            onPlayTrack={startPlaybackOnTrack}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activeTab === 'equalizer' ? (
          <EqualizerView
            settings={eqSettings}
            isPlaying={isPlaying}
            onUpdateSettings={(patch) => setEqSettings((prev) => ({ ...prev, ...patch }))}
            onApplyPreset={handleApplyEqPreset}
            onSaveCustomPreset={handleSaveCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
            onReset={handleResetEq}
          />
        ) : null}

        {activeTab === 'studio' ? (
          <StudioLabView
            eqSettings={eqSettings}
            ambient={ambient}
            activeTest={activeTest}
            sleepRemainingSec={sleepRemainingSec}
            hearingGuard={hearingGuard}
            onSetEffectMode={handleSetEffectMode}
            onSetReverbLevel={(level) => setEqSettings((prev) => ({ ...prev, reverbLevel: level }))}
            onUpdateAmbient={(patch) => setAmbient((prev) => ({ ...prev, ...patch }))}
            onStopAllAmbient={() => {
              setAmbient({ rain: 0, wind: 0, brown: 0 });
              showToast('ফোকাস সাউন্ড বন্ধ করা হয়েছে।');
            }}
            onPlaySoundTest={handlePlaySoundTest}
            onSetSleepTimer={handleSetSleepTimer}
            onSetMaxVolume={(cap) => {
              setHearingGuard((prev) => ({ ...prev, maxVolume: cap }));
              showToast(`সর্বোচ্চ ভলিউম সীমা: ${Math.round(cap * 100)}%`);
            }}
          />
        ) : null}
      </main>

      {/* Toast Feedback */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-xl bg-[#20242B] border border-[#323742] text-xs sm:text-sm text-[#F3F4F6] shadow-2xl whitespace-nowrap max-w-[92vw] truncate ${
            currentTrack ? 'bottom-36 md:bottom-24' : 'bottom-20 md:bottom-8'
          }`}
        >
          {toast}
        </div>
      ) : null}

      {/* Official YouTube Floating Player */}
      <YouTubePlayerModal track={youtubeTrack} onClose={() => setYoutubeTrack(null)} />

      {/* Google Account & Cloud Sync Modal */}
      <AccountModal
        open={accountOpen}
        user={currentUser}
        authLoading={authLoading}
        isSyncing={isSyncing}
        authError={authError}
        favoritesCount={favorites.length}
        historyCount={recentTracks.length}
        playlistsCount={playlists.length}
        onClose={() => setAccountOpen(false)}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onManualSync={handleManualSync}
        onOpenFavoritesHistory={() => {
          setActiveTab('library');
          setOpenFavoritesSignal((n) => n + 1);
        }}
      />

      {/* Docked Audio Mini Player */}
      <MiniPlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeat={repeat}
        isFavorite={isCurrentFavorite}
        effectMode={eqSettings.effectMode}
        sleepRemainingSec={sleepRemainingSec}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={(v) => {
          setVolume(v);
          if (muted && v > 0) setMuted(false);
        }}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onToggleRepeat={() => setRepeat((r) => !r)}
        onToggleFavorite={() => currentTrack && handleToggleFavorite(currentTrack)}
        onOpenEqualizer={() => setActiveTab('equalizer')}
        onOpenQueue={() => setQueueOpen(true)}
        onOpenStudio={() => setActiveTab('studio')}
      />

      {/* Queue Drawer */}
      <QueueDrawer
        open={queueOpen}
        queue={queue}
        currentTrackId={currentTrack?.id || null}
        isPlaying={isPlaying}
        onClose={() => setQueueOpen(false)}
        onPlayTrack={(track) => startPlaybackOnTrack(track)}
        onRemoveFromQueue={(id) => setQueue((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* Solid Mobile Bottom Tab Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 md:hidden bg-[#14161A] border-t border-[#262A33] pb-safe"
        aria-label="মোবাইল নেভিগেশন"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full flex flex-col items-center justify-center gap-1 ${
                  active ? 'text-[#E8923E]' : 'text-[#A6ACB8]'
                }`}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-[#E8923E]"
                  />
                ) : null}
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
