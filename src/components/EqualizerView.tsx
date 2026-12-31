import { useMemo, useState } from 'react';
import { Power, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { EqPreset, EqSettings } from '../types';
import { BUILT_IN_EQ_PRESETS, EQ_LABELS } from '../lib/constants';
import { SpectrumCanvas } from './SpectrumCanvas';

interface EqualizerViewProps {
  settings: EqSettings;
  isPlaying: boolean;
  onUpdateSettings: (patch: Partial<EqSettings>) => void;
  onApplyPreset: (preset: EqPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onReset: () => void;
}

export function EqualizerView({
  settings,
  isPlaying,
  onUpdateSettings,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onReset,
}: EqualizerViewProps) {
  const [presetName, setPresetName] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);

  const allPresets = useMemo(
    () => [...BUILT_IN_EQ_PRESETS, ...settings.customPresets],
    [settings.customPresets]
  );

  // Build smooth SVG frequency response curve from the 10 EQ band gains (-12..+12 dB)
  const curvePaths = useMemo(() => {
    const width = 600;
    const height = 120;
    const padX = 24;
    const padY = 14;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    const midY = padY + usableH / 2;

    const pts = settings.gains.map((gain, idx) => {
      const x = padX + (idx / (settings.gains.length - 1)) * usableW;
      const g = settings.enabled ? Math.max(-12, Math.min(12, gain)) : 0;
      const y = midY - (g / 12) * (usableH / 2);
      return { x, y };
    });

    if (pts.length === 0) return { line: '', area: '', pts: [] };
    let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cpX = (p0.x + p1.x) / 2;
      line += ` C ${cpX.toFixed(1)} ${p0.y.toFixed(1)}, ${cpX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    const area = `${line} L ${last.x.toFixed(1)} ${height} L ${pts[0].x.toFixed(1)} ${height} Z`;
    return { line, area, pts };
  }, [settings.gains, settings.enabled]);

  const handleBandChange = (index: number, value: number) => {
    const nextGains = [...settings.gains];
    nextGains[index] = value;
    onUpdateSettings({ gains: nextGains, presetId: 'custom' });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = presetName.trim();
    if (!clean) return;
    onSaveCustomPreset(clean);
    setPresetName('');
    setShowSaveForm(false);
  };

  const balanceLabel =
    Math.abs(settings.balance) < 0.05
      ? 'সেন্টার'
      : settings.balance < 0
      ? `বাম ${Math.round(Math.abs(settings.balance) * 100)}%`
      : `ডান ${Math.round(settings.balance * 100)}%`;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#9EA3AD]">Web Audio স্টুডিও DSP · সম্পূর্ণ ফ্রি</p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#F3F4F6]">
            ১০-ব্যান্ড ইকুয়ালাইজার
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
              settings.enabled
                ? 'bg-[#E8923E] text-[#111214]'
                : 'bg-[#171A1F] border border-[#323742] text-[#9EA3AD]'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>{settings.enabled ? 'EQ চালু' : 'EQ বন্ধ'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSaveForm((prev) => !prev)}
            className="min-h-[44px] px-4 rounded-xl bg-[#171A1F] border border-[#323742] text-sm font-medium text-[#F3F4F6] hover:bg-[#212429] flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>প্রিসেট সেভ</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="min-h-[44px] px-4 rounded-xl bg-[#171A1F] border border-[#323742] text-sm font-medium text-[#9EA3AD] hover:text-[#F3F4F6] flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>রিসেট</span>
          </button>
        </div>
      </div>

      {/* Save Custom Preset Form */}
      {showSaveForm ? (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-[#191B1F] border border-[#E8923E]/30 p-4 flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="প্রিসেটের নাম লিখুন (যেমন: আমার হেডফোন বেস)…"
            maxLength={32}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#111214] border border-white/[0.1] text-sm text-[#F3F4F6] placeholder:text-[#6E7480] focus:border-[#E8923E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!presetName.trim()}
            className="min-h-[44px] px-5 rounded-xl bg-[#E8923E] text-[#111214] text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            সংরক্ষণ করুন
          </button>
        </form>
      ) : null}

      {/* Frequency Response Curve + Live Spectrum */}
      <section className="rounded-3xl bg-[#171A1F] border border-[#262A33] p-5 md:p-6 space-y-5 overflow-hidden">
        <div className="relative h-36 md:h-40 rounded-2xl bg-[#101215] border border-[#262A33] overflow-hidden">
          <div className="absolute inset-x-0 bottom-0 opacity-75">
            <SpectrumCanvas isPlaying={isPlaying} height={140} />
          </div>
          <svg
            viewBox="0 0 600 120"
            preserveAspectRatio="none"
            className="relative z-10 w-full h-full"
            aria-label="ইকুয়ালাইজার ফ্রিকোয়েন্সি কার্ভ"
          >
            <defs>
              <linearGradient id="eqCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E8923E" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#E8923E" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1="60"
              x2="600"
              y2="60"
              stroke="rgba(255,255,255,0.12)"
              strokeDasharray="4 4"
            />
            <path d={curvePaths.area} fill="url(#eqCurveFill)" />
            <path
              d={curvePaths.line}
              fill="none"
              stroke={settings.enabled ? '#E8923E' : '#6E7480'}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {curvePaths.pts.map((pt, idx) => (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r="3.5"
                fill="#111214"
                stroke={settings.enabled ? '#F2AC63' : '#6E7480'}
                strokeWidth="2"
              />
            ))}
          </svg>
        </div>

        {/* 10-Band Vertical Faders */}
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-10 gap-2 md:gap-3 min-w-[540px]">
            {EQ_LABELS.map((freqLabel, idx) => {
              const val = settings.gains[idx] ?? 0;
              const fillPct = ((val + 12) / 24) * 100;
              return (
                <div key={freqLabel} className="flex flex-col items-center gap-2.5">
                  <span className="font-mono text-[11px] tabular-nums text-[#F3F4F6]">
                    {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                  </span>

                  <div className="relative h-44 w-full flex items-center justify-center touch-none">
                    <div className="w-1.5 h-36 rounded-full bg-[#2C313C] relative overflow-hidden">
                      <div
                        className={`absolute left-0 right-0 bottom-0 rounded-full ${
                          settings.enabled ? 'bg-[#E8923E]' : 'bg-[#6E7480]'
                        }`}
                        style={{ height: `${fillPct}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                      aria-label={`${freqLabel} Hz ব্যান্ড`}
                      className="absolute w-36 h-12 -rotate-90 opacity-0 cursor-pointer touch-none"
                    />
                    <div
                      className={`pointer-events-none absolute w-4 h-4 rounded-full border-2 shadow-md transition-colors ${
                        settings.enabled
                          ? 'bg-[#F3F4F6] border-[#E8923E]'
                          : 'bg-[#9EA3AD] border-[#6E7480]'
                      }`}
                      style={{ bottom: `calc(${fillPct}% * 0.818 + 8px)` }}
                    />
                  </div>

                  <span className="font-mono text-[11px] text-[#9EA3AD] tabular-nums">
                    {freqLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Preset Selector */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#F3F4F6]">প্রিসেট সাউন্ড প্রোফাইল</h2>
        <div className="flex flex-wrap gap-2">
          {allPresets.map((preset) => {
            const active = settings.presetId === preset.id;
            return (
              <div key={preset.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className={`min-h-[42px] px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    preset.isCustom ? 'rounded-l-xl' : 'rounded-xl'
                  } ${
                    active
                      ? 'bg-[#E8923E] text-[#111214]'
                      : 'bg-[#171A1F] border border-[#262A33] text-[#9EA3AD] hover:text-[#F3F4F6]'
                  }`}
                >
                  {preset.name}
                </button>
                {preset.isCustom ? (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(preset.id)}
                    className={`min-h-[42px] px-2.5 rounded-r-xl border-l border-black/15 transition-colors ${
                      active
                        ? 'bg-[#E8923E] text-[#111214] hover:bg-[#F2AC63]'
                        : 'bg-[#191B1F] border border-l-0 border-white/[0.08] text-[#9EA3AD] hover:text-[#E05A47]'
                    }`}
                    aria-label={`${preset.name} মুছুন`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Acoustic Shaping Controls */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="eq-bass" className="text-sm font-medium text-[#F3F4F6]">
              বেস বুস্ট
            </label>
            <span className="font-mono text-xs text-[#E8923E] tabular-nums">
              +{settings.bassBoost.toFixed(1)} dB
            </span>
          </div>
          <input
            id="eq-bass"
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={settings.bassBoost}
            onChange={(e) => onUpdateSettings({ bassBoost: Number(e.target.value) })}
            className="w-full studio-slider"
          />
          <p className="text-xs text-[#6E7480]">গভীর সাব-বেস ও পাঞ্চ বাড়ায়</p>
        </div>

        <div className="rounded-2xl bg-[#171A1F] border border-[#262A33] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="eq-preamp" className="text-sm font-medium text-[#F3F4F6]">
              প্রি-অ্যাম্প
            </label>
            <span className="font-mono text-xs text-[#F3F4F6] tabular-nums">
              {settings.preamp > 0 ? `+${settings.preamp.toFixed(1)}` : settings.preamp.toFixed(1)} dB
            </span>
          </div>
          <input
            id="eq-preamp"
            type="range"
            min={-6}
            max={6}
            step={0.5}
            value={settings.preamp}
            onChange={(e) => onUpdateSettings({ preamp: Number(e.target.value) })}
            className="w-full studio-slider"
          />
          <p className="text-xs text-[#6E7480]">সাউন্ড ক্লিপিং ছাড়া ভলিউম ব্যালেন্স</p>
        </div>

        <div className="rounded-2xl bg-[#191B1F] border border-white/[0.08] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="eq-balance" className="text-sm font-medium text-[#F3F4F6]">
              ব্যালেন্স (L ↔ R)
            </label>
            <span className="font-mono text-xs text-[#F3F4F6] tabular-nums">{balanceLabel}</span>
          </div>
          <input
            id="eq-balance"
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={settings.balance}
            onChange={(e) => onUpdateSettings({ balance: Number(e.target.value) })}
            className="w-full studio-slider"
          />
          <p className="text-xs text-[#6E7480]">বাম ও ডান ইয়ারবাডের শব্দের সমতা</p>
        </div>

        <div className="rounded-2xl bg-[#191B1F] border border-white/[0.08] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="eq-spatial" className="text-sm font-medium text-[#F3F4F6]">
              স্পেশাল ওয়াইডথ
            </label>
            <span className="font-mono text-xs text-[#E8923E] tabular-nums">
              {settings.spatialWidth}%
            </span>
          </div>
          <input
            id="eq-spatial"
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.spatialWidth}
            onChange={(e) => onUpdateSettings({ spatialWidth: Number(e.target.value) })}
            className="w-full studio-slider"
          />
          <p className="text-xs text-[#6E7480]">সিনেমা ও মিউজিকের প্রশস্ত স্টেজ</p>
        </div>
      </section>
    </div>
  );
}
