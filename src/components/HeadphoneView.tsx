import { useState } from 'react';
import {
  Bluetooth,
  BluetoothOff,
  Check,
  ChevronDown,
  ChevronUp,
  Headphones,
  Minus,
  Plus,
  RefreshCw,
  Shield,
  Speaker,
  Square,
  Volume2,
  Waves,
  Zap,
} from 'lucide-react';
import type { AncMode, BluetoothDeviceInfo, HostBatteryState, TouchAction, TouchGestureMap } from '../types';
import {
  estimatePlaybackHours,
  STUDIO_IMAGES,
  TOUCH_ACTION_LABELS,
} from '../lib/constants';
import { type AudioOutputOption } from '../lib/bluetooth';
import { BatteryRing } from './BatteryRing';

interface HeadphoneViewProps {
  device: BluetoothDeviceInfo;
  hostBattery: HostBatteryState;
  audioOutputs: AudioOutputOption[];
  selectedSinkId: string;
  isConnecting: boolean;
  btPolicyBlocked: boolean;
  findChimeChannel: 'left' | 'right' | 'both' | null;
  onConnectBluetooth: () => void;
  onDisconnectBluetooth: () => void;
  onSelectAudioOutput: (sinkId: string) => void;
  onRefreshOutputs: () => void;
  onSetAncMode: (mode: AncMode) => void;
  onToggleSetting: (key: 'lowLatencyMode' | 'spatialAudio' | 'wearDetection' | 'multipointEnabled') => void;
  onUpdateGesture: (key: keyof TouchGestureMap, action: TouchAction) => void;
  onUpdateManualBattery: (patch: {
    left?: number | null;
    right?: number | null;
    caseLevel?: number | null;
    isChargingLeft?: boolean;
    isChargingRight?: boolean;
    isChargingCase?: boolean;
  }) => void;
  onToggleFindChime: (channel: 'left' | 'right' | 'both') => void;
}

const TOUCH_ACTIONS: TouchAction[] = [
  'play_pause',
  'next_track',
  'prev_track',
  'anc_toggle',
  'volume_up',
  'volume_down',
  'voice_assistant',
];

const GESTURE_SLOTS: Array<{ key: keyof TouchGestureMap; label: string }> = [
  { key: 'leftSingleTap', label: 'বাম · সিঙ্গেল ট্যাপ' },
  { key: 'rightSingleTap', label: 'ডান · সিঙ্গেল ট্যাপ' },
  { key: 'leftDoubleTap', label: 'বাম · ডাবল ট্যাপ' },
  { key: 'rightDoubleTap', label: 'ডান · ডাবল ট্যাপ' },
  { key: 'leftHold', label: 'বাম · লং প্রেস' },
  { key: 'rightHold', label: 'ডান · লং প্রেস' },
];

export function HeadphoneView({
  device,
  hostBattery,
  audioOutputs,
  selectedSinkId,
  isConnecting,
  btPolicyBlocked,
  findChimeChannel,
  onConnectBluetooth,
  onDisconnectBluetooth,
  onSelectAudioOutput,
  onRefreshOutputs,
  onSetAncMode,
  onToggleSetting,
  onUpdateGesture,
  onUpdateManualBattery,
  onToggleFindChime,
}: HeadphoneViewProps) {
  const [showManualBattery, setShowManualBattery] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  const effectiveLeft = device.battery.left ?? device.battery.singleUnit;
  const effectiveRight = device.battery.right ?? device.battery.singleUnit;
  const effectiveCase = device.battery.caseLevel;
  const ancActive = device.ancMode === 'anc';

  const lastUpdatedLabel = device.battery.lastUpdated
    ? new Date(device.battery.lastUpdated).toLocaleTimeString('bn-BD', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const stepBattery = (
    field: 'left' | 'right' | 'caseLevel',
    current: number | null,
    delta: number
  ) => {
    const base = current ?? 80;
    const next = Math.max(0, Math.min(100, base + delta));
    onUpdateManualBattery({ [field]: next });
  };

  return (
    <div className="space-y-6">
      {/* Hero Split: Direct Connected Status Only (No manual model picker popup) */}
      <section className="rounded-3xl overflow-hidden bg-[#171A1F] border border-[#262A33] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-6 p-5 md:p-8 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A6ACB8]">
              <span className={device.connected ? 'text-[#3FA37A] font-medium' : ''}>
                {device.connected ? 'সংযুক্ত' : 'অপেক্ষমাণ'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {device.mode === 'web_bluetooth'
                  ? 'সরাসরি ব্লুটুথ'
                  : device.mode === 'audio_output'
                  ? 'সিস্টেম অডিও আউটপুট'
                  : 'ব্লুটুথ কন্ট্রোলার'}
              </span>
              {device.battery.source === 'bluetooth_live' && lastUpdatedLabel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#3FA37A] tabular-nums">লাইভ চার্জ {lastUpdatedLabel}</span>
                </>
              ) : null}
            </div>

            <h1 className="font-display text-2xl md:text-4xl font-bold text-[#F3F4F6] tracking-tight leading-tight text-balance">
              {device.connected ? device.name : 'কোনো ব্লুটুথ ডিভাইস শনাক্ত হয়নি'}
            </h1>

            <p className="text-sm text-[#A6ACB8] leading-relaxed max-w-xl">
              {device.connected
                ? device.mode === 'web_bluetooth'
                  ? 'হেডফোনটি সরাসরি Web Bluetooth-এর মাধ্যমে সংযুক্ত। সাপোর্টেড হলে ব্যাটারির চার্জ লাইভ আপডেট হবে।'
                  : 'আপনার ফোনের সিস্টেম অডিও আউটপুট হিসেবে সংযুক্ত। AirTune-এর সকল সাউন্ড, EQ ও ৮ডি ইফেক্ট এখন সরাসরি এই হেডফোনে বাজবে।'
                : 'ফোনের Bluetooth থেকে হেডফোন পেয়ার করা থাকলে সিস্টেম অটো-ডিটেক্ট করে স্ট্যাটাস দেখাবে।'}
            </p>

            {btPolicyBlocked ? (
              <p className="text-xs text-[#D1D5DB] bg-[#251E17] border border-[#E8923E]/40 rounded-xl px-3.5 py-2.5 leading-relaxed">
                এই প্রিভিউ ফ্রেমে ব্রাউজার সরাসরি Web Bluetooth স্ক্যান অনুমতি দেয় না। সরাসরি লাইভ ব্লুটুথ চার্জ ও ডিভাইসের নাম পড়তে অ্যাপটি আলাদা Chrome ট্যাবে খুলুন।
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {device.connected && device.mode === 'web_bluetooth' ? (
              <button
                type="button"
                onClick={onDisconnectBluetooth}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#20242B] border border-[#323742] text-[#F3F4F6] text-sm font-medium flex items-center gap-2 hover:bg-[#2A2F38] whitespace-nowrap shrink-0"
              >
                <BluetoothOff className="w-4 h-4" />
                <span>সংযোগ বিচ্ছিন্ন</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnectBluetooth}
                disabled={isConnecting}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold flex items-center gap-2 hover:bg-[#F2AC63] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Bluetooth className="w-4 h-4" />
                <span>{isConnecting ? 'স্ক্যান হচ্ছে…' : 'ব্লুটুথ রিফ্রেশ / সংযুক্ত'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowManualBattery((prev) => !prev)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#101215] border border-[#323742] text-[#F3F4F6] text-sm font-medium flex items-center gap-2 hover:border-[#E8923E] whitespace-nowrap shrink-0"
            >
              <span>চার্জ আপডেট</span>
              {showManualBattery ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[200px] lg:min-h-[290px] bg-[#14161A]">
          {!heroImgError ? (
            <img
              src={STUDIO_IMAGES.heroEarbuds}
              alt="ম্যাট ব্ল্যাক ওয়্যারলেস ব্লুটুথ ইয়ারবাড ও চার্জিং কেস"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="w-full h-full object-cover object-center lg:h-full"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#171A1F]">
              <Headphones className="w-20 h-20 text-[#E8923E]" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#171A1F] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#171A1F] lg:via-transparent lg:to-transparent" />
        </div>
      </section>

      {/* 4-Column Battery Charge Strip */}
      <section aria-label="ব্যাটারি চার্জ">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-[#F3F4F6]">চার্জ ও ব্যাকআপ</h2>
          <p className="text-xs text-[#A6ACB8]">
            {device.battery.source === 'bluetooth_live'
              ? 'সরাসরি ব্লুটুথ রিডিং'
              : device.battery.source === 'manual'
              ? 'সংরক্ষিত চার্জ'
              : 'লাইভ চার্জের জন্য ব্লুটুথ সংযুক্ত করুন'}
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          <BatteryRing
            label="বাম ইয়ারবাড (L)"
            percent={effectiveLeft}
            charging={device.battery.isChargingLeft}
            estimate={effectiveLeft !== null ? `আনু. ${estimatePlaybackHours(effectiveLeft, ancActive)}` : undefined}
          />
          <BatteryRing
            label="ডান ইয়ারবাড (R)"
            percent={effectiveRight}
            charging={device.battery.isChargingRight}
            estimate={effectiveRight !== null ? `আনু. ${estimatePlaybackHours(effectiveRight, ancActive)}` : undefined}
          />
          <BatteryRing
            label="চার্জিং কেস"
            percent={effectiveCase}
            charging={device.battery.isChargingCase}
            estimate={effectiveCase !== null ? 'অতিরিক্ত ৩ বার পর্যন্ত' : undefined}
          />
          <BatteryRing
            label="ফোন / ডিভাইস"
            percent={hostBattery.level}
            charging={hostBattery.charging}
            estimate={hostBattery.supported ? 'লাইভ সিস্টেম রিডিং' : 'ব্রাউজার সাপোর্ট নেই'}
          />
        </div>
      </section>

      {/* Optional Manual Battery Adjuster (collapsed by default for clean look) */}
      {showManualBattery ? (
        <section className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#F3F4F6]">চার্জ ম্যানুয়ালি আপডেট করুন</h2>
            <p className="text-xs text-[#A6ACB8] mt-1">
              সাধারণ ব্লুটুথ হেডফোনে ব্রাউজার চার্জ পড়তে না পারলে এখান থেকে নিজের হেডফোনের চার্জ সংরক্ষণ করে রাখতে পারবেন।
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {(
              [
                { key: 'left', label: 'বাম ইয়ারবাড (L)', chargeKey: 'isChargingLeft', val: effectiveLeft, charging: device.battery.isChargingLeft },
                { key: 'right', label: 'ডান ইয়ারবাড (R)', chargeKey: 'isChargingRight', val: effectiveRight, charging: device.battery.isChargingRight },
                { key: 'caseLevel', label: 'চার্জিং কেস', chargeKey: 'isChargingCase', val: effectiveCase, charging: device.battery.isChargingCase },
              ] as const
            ).map((item) => (
              <div key={item.key} className="rounded-xl bg-[#101215] border border-[#262A33] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#F3F4F6]">{item.label}</span>
                  <span className="font-mono text-sm font-semibold text-[#E8923E] tabular-nums">
                    {item.val === null ? '—' : `${item.val}%`}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={item.val ?? 80}
                  onChange={(e) => onUpdateManualBattery({ [item.key]: Number(e.target.value) })}
                  className="w-full studio-slider"
                  aria-label={item.label}
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => stepBattery(item.key, item.val, -5)}
                      className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1C2026] border border-[#323742] text-[#F3F4F6] flex items-center justify-center hover:border-[#E8923E]"
                      aria-label="৫% কমান"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepBattery(item.key, item.val, 5)}
                      className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1C2026] border border-[#323742] text-[#F3F4F6] flex items-center justify-center hover:border-[#E8923E]"
                      aria-label="৫% বাড়ান"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-[#D1D5DB] cursor-pointer min-h-[34px]">
                    <input
                      type="checkbox"
                      checked={item.charging}
                      onChange={(e) => onUpdateManualBattery({ [item.chargeKey]: e.target.checked })}
                      className="accent-[#3FA37A] w-4 h-4 rounded"
                    />
                    <span>চার্জিং</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Main Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">নয়েজ কন্ট্রোল (ANC)</h2>
                <p className="text-xs text-[#A6ACB8] mt-0.5">আশেপাশের শব্দ নিয়ন্ত্রণ মোড বেছে নিন</p>
              </div>
              <Shield className="w-5 h-5 text-[#E8923E] shrink-0" />
            </div>

            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#101215] border border-[#262A33]">
              {(
                [
                  { id: 'anc', label: 'ANC চালু' },
                  { id: 'transparency', label: 'ট্রান্সপারেন্সি' },
                  { id: 'off', label: 'সাধারণ' },
                ] as const
              ).map((mode) => {
                const active = device.ancMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onSetAncMode(mode.id)}
                    className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap px-2 ${
                      active
                        ? 'bg-[#E8923E] text-[#101215] font-semibold'
                        : 'text-[#A6ACB8] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-1">
            <h2 className="text-base font-semibold text-[#F3F4F6] mb-3">সাউন্ড ও স্মার্ট ফিচার</h2>

            {(
              [
                {
                  key: 'spatialAudio',
                  title: 'স্পেশাল ৩ডি অডিও',
                  desc: 'গান শোনার সময় প্রশস্ত স্টিরিও সাউন্ডস্টেজ (সরাসরি অডিও ইঞ্জিনে কার্যকর)',
                  icon: Waves,
                },
                {
                  key: 'lowLatencyMode',
                  title: 'গেম / লো-লেটেন্সি মোড',
                  desc: 'ভিডিও ও গেমের জন্য অডিও ডিলে কমানোর প্রোফাইল',
                  icon: Zap,
                },
                {
                  key: 'wearDetection',
                  title: 'অটো-পজ (কান থেকে খুললে)',
                  desc: 'হেডফোন ব্যবহারের পছন্দ সংরক্ষিত থাকে',
                  icon: Headphones,
                },
                {
                  key: 'multipointEnabled',
                  title: 'ডুয়াল ডিভাইস পেয়ারিং',
                  desc: 'একসাথে ফোন ও ল্যাপটপে ব্যবহারের প্রোফাইল',
                  icon: Bluetooth,
                },
              ] as const
            ).map((item, idx) => {
              const Icon = item.icon;
              const enabled = device[item.key];
              return (
                <div
                  key={item.key}
                  className={`flex items-center justify-between gap-4 py-3.5 ${
                    idx > 0 ? 'border-t border-[#22262E]' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#20242B] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className={`w-4 h-4 ${enabled ? 'text-[#E8923E]' : 'text-[#A6ACB8]'}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F3F4F6]">{item.title}</p>
                      <p className="text-xs text-[#A6ACB8] mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={item.title}
                    onClick={() => onToggleSetting(item.key)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      enabled ? 'bg-[#E8923E]' : 'bg-[#2C313C]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-[#101215] shadow transition-transform ${
                        enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">অডিও আউটপুট নির্বাচন</h2>
                <p className="text-xs text-[#A6ACB8] mt-0.5">
                  পেয়ার করা ব্লুটুথ হেডফোনে সরাসরি সাউন্ড পাঠান
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshOutputs}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#20242B] hover:bg-[#2A2F38] text-[#A6ACB8] hover:text-[#F3F4F6]"
                aria-label="তালিকা রিফ্রেশ করুন"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {audioOutputs.length === 0 ? (
              <p className="text-xs text-[#A6ACB8] py-2">
                ডিফল্ট সিস্টেম আউটপুট ব্যবহৃত হচ্ছে। ফোনে ব্লুটুথ হেডফোন কানেক্ট থাকলে গান স্বয়ংক্রিয়ভাবে হেডফোনেই বাজবে।
              </p>
            ) : (
              <div className="space-y-1.5">
                {audioOutputs.map((out) => {
                  const selected = out.deviceId === selectedSinkId;
                  return (
                    <button
                      key={out.deviceId}
                      type="button"
                      onClick={() => onSelectAudioOutput(out.deviceId)}
                      className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left ${
                        selected
                          ? 'bg-[#251E17] border border-[#E8923E] text-[#F3F4F6]'
                          : 'bg-[#101215] border border-[#262A33] text-[#A6ACB8] hover:text-[#F3F4F6]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 text-sm">
                        <Speaker className="w-4 h-4 shrink-0" />
                        <span className="truncate">{out.label}</span>
                      </span>
                      {selected ? <Check className="w-4 h-4 text-[#E8923E] shrink-0" /> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">ইয়ারবাড খুঁজুন</h2>
                <p className="text-xs text-[#A6ACB8] mt-0.5">
                  হারিয়ে যাওয়া ইয়ারবাডে জোরে বিঁপ শব্দ বাজান
                </p>
              </div>
              <Volume2 className={`w-5 h-5 ${findChimeChannel ? 'text-[#E8923E]' : 'text-[#A6ACB8]'}`} />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'left', label: 'বাম (L)' },
                  { id: 'both', label: 'উভয়' },
                  { id: 'right', label: 'ডান (R)' },
                ] as const
              ).map((ch) => {
                const active = findChimeChannel === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onToggleFindChime(ch.id)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      active
                        ? 'bg-[#E05A47] text-white'
                        : 'bg-[#101215] border border-[#262A33] text-[#F3F4F6] hover:border-[#E8923E]'
                    }`}
                  >
                    {active ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{active ? 'বন্ধ' : ch.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#788090]">
              সতর্কতা: ইয়ারবাড কানে থাকা অবস্থায় এই শব্দ বাজাবেন না।
            </p>
          </div>

          <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#F3F4F6]">টাচ কন্ট্রোল কাস্টমাইজ</h2>
              <p className="text-xs text-[#A6ACB8] mt-0.5">
                বাম ও ডান ইয়ারবাডে ট্যাপ করলে কী কাজ হবে সেট করুন
              </p>
            </div>

            <div className="space-y-2.5">
              {GESTURE_SLOTS.map((slot) => (
                <div
                  key={slot.key}
                  className="flex items-center justify-between gap-3 py-2 border-b border-[#22262E] last:border-b-0"
                >
                  <label htmlFor={`gesture-${slot.key}`} className="text-sm text-[#F3F4F6] whitespace-nowrap">
                    {slot.label}
                  </label>
                  <select
                    id={`gesture-${slot.key}`}
                    value={device.touchGestures[slot.key]}
                    onChange={(e) => onUpdateGesture(slot.key, e.target.value as TouchAction)}
                    className="min-h-[40px] studio-select rounded-xl bg-[#101215] border border-[#323742] px-3 text-xs text-[#F3F4F6] focus:border-[#E8923E] focus:outline-none"
                  >
                    {TOUCH_ACTIONS.map((action) => (
                      <option key={action} value={action}>
                        {TOUCH_ACTION_LABELS[action]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
