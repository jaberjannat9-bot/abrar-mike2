import { useState } from 'react';
import {
  ChevronDown,
  Heart,
  ListMusic,
  Moon,
  Music2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioTrack, StudioEffectMode } from '../types';
import { formatTime } from '../lib/constants';

interface MiniPlayerBarProps {
  track: AudioTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: boolean;
  isFavorite: boolean;
  effectMode: StudioEffectMode;
  sleepRemainingSec: number | null;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleFavorite: () => void;
  onOpenEqualizer: () => void;
  onOpenQueue: () => void;
  onOpenStudio: () => void;
}

const EFFECT_BADGE: Record<StudioEffectMode, string> = {
  normal: '',
  '8d': '৮ডি',
  slowed_reverb: 'স্লোড+',
  nightcore: 'ফাস্ট',
};

export function MiniPlayerBar({
  track,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  isFavorite,
  effectMode,
  sleepRemainingSec,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onToggleRepeat,
  onToggleFavorite,
  onOpenEqualizer,
  onOpenQueue,
  onOpenStudio,
}: MiniPlayerBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (!track) return null;

  const isLive = Boolean(track.isLive);
  const safeDuration = isLive ? 1 : duration > 0 ? duration : track.durationSec || 30;
  const progressPct = isLive ? 100 : Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const effectLabel = isLive ? 'লাইভ' : EFFECT_BADGE[effectMode];

  return (
    <>
      {/* Full-screen Now Playing sheet on mobile */}
      {expanded ? (
        <div
          className="fixed inset-0 z-50 bg-[#101215] flex flex-col justify-between p-6 pb-safe md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="বর্তমানে চলছে"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#171A1F] border border-[#262A33] text-[#F3F4F6]"
              aria-label="ছোট করুন"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-[#A6ACB8]">
              {track.source === 'local'
                ? 'মোবাইল মিউজিক'
                : track.source === 'audius'
                ? 'Audius ফ্রি স্ট্রিম'
                : 'iTunes প্রিভিউ'}
            </p>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenQueue();
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#171A1F] border border-[#262A33] text-[#F3F4F6]"
              aria-label="কিউ দেখুন"
            >
              <ListMusic className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-col items-center gap-6 my-auto">
            <div className="w-64 h-64 rounded-3xl overflow-hidden bg-[#171A1F] border border-[#2D313B] flex items-center justify-center">
              {track.artworkUrl ? (
                <img
                  src={track.artworkUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Music2 className="w-16 h-16 text-[#E8923E]" />
              )}
            </div>

            <div className="w-full max-w-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-[#F3F4F6] truncate">{track.title}</h2>
                <p className="text-sm text-[#A6ACB8] truncate mt-0.5">
                  {track.artist}
                  {effectLabel ? ` · ${effectLabel}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleFavorite}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full shrink-0"
                aria-label={isFavorite ? 'পছন্দ থেকে সরান' : 'পছন্দে যোগ করুন'}
              >
                <Heart
                  className={`w-5 h-5 ${isFavorite ? 'fill-[#E8923E] text-[#E8923E]' : 'text-[#A6ACB8]'}`}
                />
              </button>
            </div>

            <div className="w-full max-w-sm space-y-2">
              <input
                type="range"
                min={0}
                max={safeDuration}
                step={0.1}
                value={Math.min(currentTime, safeDuration)}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="w-full studio-slider"
                aria-label="গানের সময়"
              />
              <div className="flex items-center justify-between text-xs font-mono text-[#A6ACB8] tabular-nums">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(safeDuration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full ${
                  shuffle ? 'text-[#E8923E]' : 'text-[#A6ACB8]'
                }`}
                aria-label="শাফল"
              >
                <Shuffle className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full bg-[#171A1F] border border-[#262A33] text-[#F3F4F6]"
                aria-label="আগের গান"
              >
                <SkipBack className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="h-16 w-16 flex items-center justify-center rounded-full bg-[#E8923E] text-[#101215]"
                aria-label={isPlaying ? 'পজ' : 'প্লে'}
              >
                {isPlaying ? <Pause className="w-7 h-7 fill-current" /> : <Play className="w-7 h-7 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full bg-[#171A1F] border border-[#262A33] text-[#F3F4F6]"
                aria-label="পরের গান"
              >
                <SkipForward className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onToggleRepeat}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full ${
                  repeat ? 'text-[#E8923E]' : 'text-[#A6ACB8]'
                }`}
                aria-label="রিপিট"
              >
                <Repeat className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-3 w-full max-w-sm">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenEqualizer();
                }}
                className="flex-1 min-h-[42px] rounded-xl bg-[#171A1F] border border-[#262A33] text-xs font-medium text-[#F3F4F6] flex items-center justify-center gap-2"
              >
                <Sliders className="w-4 h-4 text-[#E8923E]" />
                <span>ইকুয়ালাইজার</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenStudio();
                }}
                className="flex-1 min-h-[42px] rounded-xl bg-[#171A1F] border border-[#262A33] text-xs font-medium text-[#F3F4F6] flex items-center justify-center gap-2"
              >
                <Moon className="w-4 h-4 text-[#E8923E]" />
                <span>
                  {sleepRemainingSec && sleepRemainingSec > 0
                    ? formatTime(sleepRemainingSec)
                    : 'স্টুডিও / টাইমার'}
                </span>
              </button>
            </div>
          </div>

          <div className="w-full max-w-sm mx-auto flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleMute}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A6ACB8]"
              aria-label={muted ? 'শব্দ চালু করুন' : 'মিউট'}
            >
              {muted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="flex-1 studio-slider"
              aria-label="ভলিউম"
            />
          </div>
        </div>
      ) : null}

      {/* Solid Opaque Docked Player Bar (zero backdrop-blur for glitch-free mobile WebView) */}
      <div className="fixed left-0 right-0 bottom-16 md:bottom-0 z-30 bg-[#14161A] border-t border-[#262A33]">
        <div className="h-[2px] w-full bg-[#22262E] overflow-hidden">
          <div
            className="h-full bg-[#E8923E]"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="max-w-7xl mx-auto px-3 md:px-6 h-16 md:h-20 flex items-center justify-between gap-3 md:gap-6">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-3 min-w-0 flex-1 md:flex-none md:w-72 text-left"
          >
            <div className="w-10 h-10 md:w-12 md:h-12 rounded-xl overflow-hidden bg-[#20242B] border border-[#2D313B] shrink-0 flex items-center justify-center">
              {track.artworkUrl ? (
                <img
                  src={track.artworkUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Music2 className="w-5 h-5 text-[#E8923E]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#F3F4F6] truncate">{track.title}</p>
              <p className="text-xs text-[#A6ACB8] truncate">
                {track.artist}
                {effectLabel ? ` · ${effectLabel}` : ''}
                {isBuffering ? ' · লোড হচ্ছে…' : ''}
              </p>
            </div>
          </button>

          {/* Desktop center transport */}
          <div className="hidden md:flex flex-col items-center gap-1 flex-1 max-w-xl">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`p-2 rounded-lg ${shuffle ? 'text-[#E8923E]' : 'text-[#A6ACB8] hover:text-[#F3F4F6]'}`}
                aria-label="শাফল"
              >
                <Shuffle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                className="p-2 rounded-lg text-[#F3F4F6] hover:bg-[#20242B]"
                aria-label="আগের গান"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="h-10 w-10 rounded-full bg-[#E8923E] text-[#101215] flex items-center justify-center hover:bg-[#F2AC63]"
                aria-label={isPlaying ? 'পজ' : 'প্লে'}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-2 rounded-lg text-[#F3F4F6] hover:bg-[#20242B]"
                aria-label="পরের গান"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleRepeat}
                className={`p-2 rounded-lg ${repeat ? 'text-[#E8923E]' : 'text-[#A6ACB8] hover:text-[#F3F4F6]'}`}
                aria-label="রিপিট"
              >
                <Repeat className="w-4 h-4" />
              </button>
            </div>

            <div className="w-full flex items-center gap-3">
              {isLive ? (
                <div className="w-full text-center text-[11px] font-medium text-[#E8923E]">
                  লাইভ FM স্ট্রিম চলছে
                </div>
              ) : (
                <>
                  <span className="text-[11px] font-mono text-[#A6ACB8] tabular-nums w-9 text-right">
                    {formatTime(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={safeDuration}
                    step={0.1}
                    value={Math.min(currentTime, safeDuration)}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    className="flex-1 studio-slider"
                    aria-label="গানের সময়"
                  />
                  <span className="text-[11px] font-mono text-[#A6ACB8] tabular-nums w-9">
                    {formatTime(safeDuration)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Mobile compact controls */}
          <div className="flex items-center gap-1 md:hidden shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full bg-[#E8923E] text-[#101215]"
              aria-label={isPlaying ? 'পজ' : 'প্লে'}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={onNext}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center text-[#F3F4F6]"
              aria-label="পরের গান"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Desktop right controls */}
          <div className="hidden md:flex items-center justify-end gap-2 w-72 shrink-0">
            <button
              type="button"
              onClick={onToggleFavorite}
              className="p-2 rounded-lg hover:bg-[#20242B]"
              aria-label={isFavorite ? 'পছন্দ থেকে সরান' : 'পছন্দে যোগ করুন'}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-[#E8923E] text-[#E8923E]' : 'text-[#A6ACB8]'}`} />
            </button>
            <button
              type="button"
              onClick={onOpenQueue}
              className="p-2 rounded-lg text-[#A6ACB8] hover:text-[#F3F4F6] hover:bg-[#20242B]"
              aria-label="কিউ"
            >
              <ListMusic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenEqualizer}
              className="p-2 rounded-lg text-[#A6ACB8] hover:text-[#E8923E] hover:bg-[#20242B]"
              aria-label="ইকুয়ালাইজার"
            >
              <Sliders className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="p-2 rounded-lg text-[#A6ACB8] hover:text-[#F3F4F6]"
              aria-label={muted ? 'শব্দ চালু' : 'মিউট'}
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="w-24 studio-slider"
              aria-label="ভলিউম"
            />
          </div>
        </div>
      </div>
    </>
  );
}
