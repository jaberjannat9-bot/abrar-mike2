export type AppTab = 'device' | 'library' | 'search' | 'equalizer' | 'studio';

export type TrackSource = 'local' | 'itunes' | 'audius' | 'archive' | 'radio' | 'custom_url' | 'youtube';

export interface AudioTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  artworkUrl: string;
  streamUrl: string;
  proxyEligible?: boolean;
  source: TrackSource;
  isFullTrack: boolean;
  isLive?: boolean;
  youtubeId?: string;
  genre: string;
  fileSizeBytes?: number;
  addedAt?: number;
  playCount?: number;
  hasRealArtwork?: boolean;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  tracks: AudioTrack[];
  createdAt: number;
}

export type AncMode = 'anc' | 'transparency' | 'off';

export type TouchAction =
  | 'play_pause'
  | 'next_track'
  | 'prev_track'
  | 'anc_toggle'
  | 'volume_up'
  | 'volume_down'
  | 'voice_assistant';

export interface TouchGestureMap {
  leftSingleTap: TouchAction;
  rightSingleTap: TouchAction;
  leftDoubleTap: TouchAction;
  rightDoubleTap: TouchAction;
  leftHold: TouchAction;
  rightHold: TouchAction;
}

export interface DeviceBatteryState {
  left: number | null;
  right: number | null;
  caseLevel: number | null;
  singleUnit: number | null;
  isChargingLeft: boolean;
  isChargingRight: boolean;
  isChargingCase: boolean;
  source: 'bluetooth_live' | 'manual' | 'none';
  lastUpdated: number | null;
}

export interface HostBatteryState {
  supported: boolean;
  level: number | null;
  charging: boolean;
}

export interface BluetoothDeviceInfo {
  connected: boolean;
  name: string;
  id: string;
  mode: 'web_bluetooth' | 'audio_output' | 'profile_only';
  manufacturer?: string;
  model?: string;
  audioOutputId?: string;
  ancMode: AncMode;
  lowLatencyMode: boolean;
  spatialAudio: boolean;
  wearDetection: boolean;
  multipointEnabled: boolean;
  touchGestures: TouchGestureMap;
  battery: DeviceBatteryState;
  lastError: string | null;
}

export interface EqPreset {
  id: string;
  name: string;
  labelEn?: string;
  gains: number[]; // 10 bands: -12 to +12 dB
  bassBoost: number; // 0 to 12 dB
  preamp: number; // -6 to +6 dB
  isCustom?: boolean;
}

export type StudioEffectMode = 'normal' | '8d' | 'slowed_reverb' | 'nightcore';

export interface EqSettings {
  enabled: boolean;
  presetId: string;
  gains: number[];
  bassBoost: number;
  preamp: number;
  balance: number; // -1 (L) to +1 (R)
  spatialWidth: number; // 0 to 100
  effectMode: StudioEffectMode;
  reverbLevel: number; // 0 to 100
  customPresets: EqPreset[];
}

export interface AmbientMixerState {
  rain: number; // 0..1
  wind: number; // 0..1
  brown: number; // 0..1
}

export type SoundTestType = 'left' | 'right' | 'center' | 'bass' | 'treble';

export interface HearingGuardState {
  maxVolume: number; // 0.5..1.0
  dailyListeningSec: number;
  dateKey: string;
}
