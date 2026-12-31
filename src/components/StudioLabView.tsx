import {
  CloudRain,
  Disc3,
  Ear,
  Moon,
  ShieldCheck,
  Volume2,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import type {
  AmbientMixerState,
  EqSettings,
  HearingGuardState,
  SoundTestType,
  StudioEffectMode,
} from '../types';
import {
  formatTime,
  SLEEP_TIMER_OPTIONS,
  STUDIO_EFFECT_OPTIONS,
} from '../lib/constants';

interface StudioLabViewProps {
  eqSettings: EqSettings;
  ambient: AmbientMixerState;
  activeTest: SoundTestType | null;
  sleepRemainingSec: number | null;
  hearingGuard: HearingGuardState;
  onSetEffectMode: (mode: StudioEffectMode) => void;
  onSetReverbLevel: (level: number) => void;
  onUpdateAmbient: (patch: Partial<AmbientMixerState>) => void;
  onStopAllAmbient: () => void;
  onPlaySoundTest: (type: SoundTestType) => void;
  onSetSleepTimer: (minutes: number) => void;
  onSetMaxVolume: (cap: number) => void;
}

const SOUND_TESTS: Array<{ id: SoundTestType; label: string; desc: string }> = [
  { id: 'left', label: 'বাম (L)', desc: 'বাম কানের চ্যানেল টেস্ট' },
  { id: 'center', label: 'সেন্টার', desc: 'উভয় কানের সমতা টেস্ট' },
  { id: 'right', label: 'ডান (R)', desc: 'ডান কানের চ্যানেল টেস্ট' },
  { id: 'bass', label: 'বেস সুইপ', desc: '36–115 Hz গভীর বেস চেক' },
  { id: 'treble', label: 'ট্রেবল চেক', desc: '8–12.5 kHz স্বচ্ছতা টেস্ট' },
];

export function StudioLabView({
  eqSettings,
  ambient,
  activeTest,
  sleepRemainingSec,
  hearingGuard,
  onSetEffectMode,
  onSetReverbLevel,
  onUpdateAmbient,
  onStopAllAmbient,
  onPlaySoundTest,
  onSetSleepTimer,
  onSetMaxVolume,
}: StudioLabViewProps) {
  const anyAmbient = ambient.rain > 0 || ambient.wind > 0 || ambient.brown > 0;
  const listeningMins = Math.floor(hearingGuard.dailyListeningSec / 60);
  const listeningHrs = Math.floor(listeningMins / 60);
  const listeningLabel =
    listeningHrs > 0
      ? `${listeningHrs} ঘণ্টা ${listeningMins % 60} মি.`
      : `${listeningMins} মিনিট`;

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs text-[#A6ACB8]">AirTune এক্সক্লুসিভ · সম্পূর্ণ ফ্রি ও অফলাইন</p>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#F3F4F6]">
          সাউন্ড স্টুডিও ও ল্যাব
        </h1>
        <p className="text-sm text-[#A6ACB8] max-w-2xl">
          যেকোনো গানকে ৮ডি অডিও বা স্লোড + রিভার্বে রূপান্তর করুন, হেডফোনের চ্যানেল টেস্ট করুন, ঘুমের স্লিপ টাইমার দিন এবং অডিও ফাইল ছাড়াই শান্ত বৃষ্টির শব্দ মিশিয়ে শুনুন।
        </p>
      </div>

      {/* 1. Real-Time Studio Audio Effects (8D / Slowed+Reverb / Nightcore) */}
      <section className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F3F4F6]">রিয়েল-টাইম অডিও ইফেক্ট</h2>
            <p className="text-xs text-[#A6ACB8] mt-0.5">
              বর্তমানে চলা যেকোনো লোকাল বা অনলাইন গানে সরাসরি কার্যকর হবে
            </p>
          </div>
          <Disc3 className="w-5 h-5 text-[#E8923E] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STUDIO_EFFECT_OPTIONS.map((opt) => {
            const active = eqSettings.effectMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSetEffectMode(opt.id)}
                className={`p-4 rounded-2xl border text-left transition-colors min-h-[84px] flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'bg-[#251E17] border-[#E8923E] text-[#F3F4F6]'
                    : 'bg-[#101215] border-[#262A33] text-[#F3F4F6] hover:border-[#3A404E]'
                }`}
              >
                <span className={`text-sm font-semibold ${active ? 'text-[#E8923E]' : 'text-[#F3F4F6]'}`}>
                  {opt.label}
                </span>
                <span className="text-xs text-[#A6ACB8] leading-snug">{opt.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-[#262A33] space-y-2.5 max-w-md">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="studio-reverb" className="text-[#F3F4F6] font-medium">
              হল রিভার্ব (ইকো গভীরতা)
            </label>
            <span className="font-mono text-[#E8923E] tabular-nums">{eqSettings.reverbLevel}%</span>
          </div>
          <input
            id="studio-reverb"
            type="range"
            min={0}
            max={100}
            step={5}
            value={eqSettings.reverbLevel}
            onChange={(e) => onSetReverbLevel(Number(e.target.value))}
            className="w-full studio-slider"
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 2. Offline Synthesized Ambient Focus Mixer */}
        <section className="lg:col-span-6 rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F3F4F6]">ফোকাস ও ঘুমের সাউন্ড মিক্সার</h2>
              <p className="text-xs text-[#A6ACB8] mt-0.5">
                গানের সাথে বা আলাদাভাবে চালান — কোনো ডেটা খরচ হয় না
              </p>
            </div>
            {anyAmbient ? (
              <button
                type="button"
                onClick={onStopAllAmbient}
                className="min-h-[36px] px-3 rounded-lg bg-[#251E17] border border-[#E8923E]/40 text-xs font-medium text-[#E8923E] flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>সব বন্ধ</span>
              </button>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#F3F4F6]">
                  <CloudRain className="w-4 h-4 text-[#E8923E]" />
                  <span>হালকা বৃষ্টি</span>
                </span>
                <span className="font-mono text-xs text-[#A6ACB8] tabular-nums">
                  {Math.round(ambient.rain * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={ambient.rain}
                onChange={(e) => onUpdateAmbient({ rain: Number(e.target.value) })}
                className="w-full studio-slider"
                aria-label="হালকা বৃষ্টির শব্দ"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#F3F4F6]">
                  <Wind className="w-4 h-4 text-[#E8923E]" />
                  <span>রাতের বাতাস</span>
                </span>
                <span className="font-mono text-xs text-[#A6ACB8] tabular-nums">
                  {Math.round(ambient.wind * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={ambient.wind}
                onChange={(e) => onUpdateAmbient({ wind: Number(e.target.value) })}
                className="w-full studio-slider"
                aria-label="রাতের বাতাসের শব্দ"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#F3F4F6]">
                  <Waves className="w-4 h-4 text-[#E8923E]" />
                  <span>ডিপ ব্রাউন নয়েজ</span>
                </span>
                <span className="font-mono text-xs text-[#A6ACB8] tabular-nums">
                  {Math.round(ambient.brown * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={ambient.brown}
                onChange={(e) => onUpdateAmbient({ brown: Number(e.target.value) })}
                className="w-full studio-slider"
                aria-label="ব্রাউন নয়েজ"
              />
            </div>
          </div>
        </section>

        {/* 3. Sleep Timer & Hearing Protection */}
        <section className="lg:col-span-6 space-y-6">
          {/* Sleep Timer */}
          <div className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">স্লিপ টাইমার</h2>
                <p className="text-xs text-[#A6ACB8] mt-0.5">
                  সময় শেষে গান ধীরে ধীরে কমিয়ে নিজেই বন্ধ হয়ে যাবে
                </p>
              </div>
              <Moon className="w-5 h-5 text-[#E8923E] shrink-0" />
            </div>

            {sleepRemainingSec !== null && sleepRemainingSec > 0 ? (
              <div className="rounded-xl bg-[#251E17] border border-[#E8923E]/40 px-4 py-3 flex items-center justify-between">
                <span className="text-sm text-[#F3F4F6]">বাকি সময়</span>
                <span className="font-mono text-lg font-semibold text-[#E8923E] tabular-nums">
                  {formatTime(sleepRemainingSec)}
                </span>
              </div>
            ) : null}

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {SLEEP_TIMER_OPTIONS.map((opt) => {
                const isOffActive = opt.minutes === 0 && (sleepRemainingSec === null || sleepRemainingSec <= 0);
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => onSetSleepTimer(opt.minutes)}
                    className={`min-h-[42px] px-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                      isOffActive
                        ? 'bg-[#20242B] border-[#3A404E] text-[#F3F4F6]'
                        : 'bg-[#101215] border-[#262A33] text-[#A6ACB8] hover:text-[#F3F4F6] hover:border-[#E8923E]/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hearing Safety Limiter */}
          <div className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">কান সুরক্ষা (ভলিউম লিমিটার)</h2>
                <p className="text-xs text-[#A6ACB8] mt-0.5">
                  আজকের মোট গান শোনার সময়: <span className="text-[#F3F4F6] font-mono tabular-nums">{listeningLabel}</span>
                </p>
              </div>
              <ShieldCheck className="w-5 h-5 text-[#3FA37A] shrink-0" />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { cap: 0.7, label: 'নিরাপদ (৭০%)' },
                { cap: 0.85, label: 'ব্যালেন্স (৮৫%)' },
                { cap: 1.0, label: 'পূর্ণ (১০০%)' },
              ].map((opt) => {
                const active = Math.abs(hearingGuard.maxVolume - opt.cap) < 0.01;
                return (
                  <button
                    key={opt.cap}
                    type="button"
                    onClick={() => onSetMaxVolume(opt.cap)}
                    className={`min-h-[42px] px-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#182923] border-[#3FA37A]/60 text-[#3FA37A]'
                        : 'bg-[#101215] border-[#262A33] text-[#A6ACB8] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* 4. Stereo Channel & Headphone Driver Test */}
      <section className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F3F4F6]">হেডফোন সাউন্ড চেক</h2>
            <p className="text-xs text-[#A6ACB8] mt-0.5">
              বাম ও ডান ইয়ারবাডের স্পিকার, বেস ও ট্রেবল ঠিকমতো কাজ করছে কি না পরীক্ষা করুন
            </p>
          </div>
          <Ear className="w-5 h-5 text-[#E8923E] shrink-0" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {SOUND_TESTS.map((test) => {
            const running = activeTest === test.id;
            return (
              <button
                key={test.id}
                type="button"
                onClick={() => onPlaySoundTest(test.id)}
                className={`p-4 rounded-2xl border text-left transition-colors min-h-[78px] flex flex-col justify-between gap-1 ${
                  running
                    ? 'bg-[#251E17] border-[#E8923E] text-[#E8923E]'
                    : 'bg-[#101215] border-[#262A33] text-[#F3F4F6] hover:border-[#E8923E]/60'
                }`}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>{running ? 'চলছে…' : test.label}</span>
                </span>
                <span className="text-[11px] text-[#A6ACB8] leading-snug">{test.desc}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
