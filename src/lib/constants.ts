import type { BluetoothDeviceInfo, EqPreset, EqSettings, TouchAction } from '../types';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

export const BUILT_IN_EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'ব্যালেন্সড',
    labelEn: 'Flat',
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bassBoost: 0,
    preamp: 0,
  },
  {
    id: 'deep-bass',
    name: 'ডিপ বেস',
    labelEn: 'Bass Boost',
    gains: [6, 5.5, 4, 2, 0, 0, 1, 1.5, 2, 1.5],
    bassBoost: 6,
    preamp: -2,
  },
  {
    id: 'vocal',
    name: 'ভোকাল বুস্ট',
    labelEn: 'Vocal',
    gains: [-2, -1.5, 0, 1.5, 3.5, 4.5, 3.5, 2, 0.5, 0],
    bassBoost: 0,
    preamp: -1,
  },
  {
    id: 'rock',
    name: 'রক',
    labelEn: 'Rock',
    gains: [4.5, 3.5, 2, 0, -1, -0.5, 2, 3.5, 4.5, 4],
    bassBoost: 3,
    preamp: -1.5,
  },
  {
    id: 'pop',
    name: 'পপ',
    labelEn: 'Pop',
    gains: [-1, 1.5, 3, 4, 2.5, 0, -0.5, 1.5, 2.5, 3],
    bassBoost: 2,
    preamp: -1,
  },
  {
    id: 'jazz',
    name: 'জ্যাজ',
    labelEn: 'Jazz',
    gains: [3, 2, 1, 2, -1, -1, 0, 1.5, 2.5, 3.5],
    bassBoost: 2,
    preamp: -1,
  },
  {
    id: 'edm',
    name: 'ইলেকট্রনিক',
    labelEn: 'EDM',
    gains: [5.5, 4.5, 2.5, 0, -1.5, 1, 2, 3.5, 5, 4.5],
    bassBoost: 5,
    preamp: -2,
  },
  {
    id: 'classical',
    name: 'ক্লাসিকাল',
    labelEn: 'Classical',
    gains: [4, 3, 2, 1.5, -1, -1, 0, 2, 3, 4],
    bassBoost: 1,
    preamp: -1,
  },
  {
    id: 'podcast',
    name: 'পডকাস্ট',
    labelEn: 'Spoken',
    gains: [-4, -3, -1, 2, 4, 4.5, 3.5, 2, 0, -1],
    bassBoost: 0,
    preamp: 0,
  },
];

export const DEFAULT_EQ_SETTINGS: EqSettings = {
  enabled: true,
  presetId: 'flat',
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bassBoost: 0,
  preamp: 0,
  balance: 0,
  spatialWidth: 0,
  effectMode: 'normal',
  reverbLevel: 0,
  customPresets: [],
};

export const STUDIO_EFFECT_OPTIONS = [
  {
    id: 'normal' as const,
    label: 'স্বাভাবিক',
    desc: 'মূল স্টুডিও সাউন্ড (1.0x)',
    rate: 1.0,
  },
  {
    id: '8d' as const,
    label: '৮ডি অডিও',
    desc: 'হেডফোনে চারপাশে ঘোরানো স্টিরিও ইফেক্ট',
    rate: 1.0,
  },
  {
    id: 'slowed_reverb' as const,
    label: 'স্লোড + রিভার্ব',
    desc: 'ড্রিমি হল রিভার্ব ও ধীর গতির ভোকাল (0.86x)',
    rate: 0.86,
  },
  {
    id: 'nightcore' as const,
    label: 'ফাস্ট / নাইটকোর',
    desc: 'দ্রুত ও এনার্জেটিক সাউন্ড (1.14x)',
    rate: 1.14,
  },
];

export const SLEEP_TIMER_OPTIONS = [
  { minutes: 0, label: 'বন্ধ' },
  { minutes: 10, label: '১০ মি.' },
  { minutes: 15, label: '১৫ মি.' },
  { minutes: 30, label: '৩০ মি.' },
  { minutes: 45, label: '৪৫ মি.' },
  { minutes: 60, label: '৬০ মি.' },
];

export const TOUCH_ACTION_LABELS: Record<TouchAction, string> = {
  play_pause: 'প্লে / পজ',
  next_track: 'পরের গান',
  prev_track: 'আগের গান',
  anc_toggle: 'ANC মোড পরিবর্তন',
  volume_up: 'ভলিউম বাড়ান',
  volume_down: 'ভলিউম কমান',
  voice_assistant: 'ভয়েস অ্যাসিস্ট্যান্ট',
};

export const DEFAULT_DEVICE_INFO: BluetoothDeviceInfo = {
  connected: false,
  name: 'কোনো ডিভাইস সংযুক্ত নেই',
  id: '',
  mode: 'profile_only',
  ancMode: 'anc',
  lowLatencyMode: false,
  spatialAudio: false,
  wearDetection: true,
  multipointEnabled: false,
  touchGestures: {
    leftSingleTap: 'play_pause',
    rightSingleTap: 'play_pause',
    leftDoubleTap: 'prev_track',
    rightDoubleTap: 'next_track',
    leftHold: 'anc_toggle',
    rightHold: 'voice_assistant',
  },
  battery: {
    left: null,
    right: null,
    caseLevel: null,
    singleUnit: null,
    isChargingLeft: false,
    isChargingRight: false,
    isChargingCase: false,
    source: 'none',
    lastUpdated: null,
  },
  lastError: null,
};

export const POPULAR_SEARCH_TERMS = [
  'বাংলা গান',
  'Arijit Singh',
  'Habib Wahid',
  'Artcell',
  'Warfaze',
  'Coke Studio Bangla',
  'Tahsan',
  'Lo-fi chill',
];

export const STUDIO_IMAGES = {
  heroEarbuds: '/src/assets/images/earbuds_hero_matte_1798730063533.jpg',
  headphoneMacro: '/src/assets/images/earbud_left_macro_1798730065656.jpg',
  localVinyl: '/src/assets/images/local_music_cover_1798730065560.jpg',
};

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function estimatePlaybackHours(percent: number | null, ancOn: boolean): string {
  if (percent === null || !Number.isFinite(percent)) return '—';
  // Typical wireless earbud runtime: ~6.5h ANC on, ~8.5h ANC off at 100%
  const maxHours = ancOn ? 6.5 : 8.5;
  const remaining = Math.max(0, (percent / 100) * maxHours);
  if (remaining < 1) {
    return `${Math.round(remaining * 60)} মিনিট`;
  }
  const hrs = Math.floor(remaining);
  const mins = Math.round((remaining - hrs) * 60);
  return mins > 0 ? `${hrs} ঘণ্টা ${mins} মি.` : `${hrs} ঘণ্টা`;
}
