import { Minimize2, X } from 'lucide-react';
import { useState } from 'react';
import type { AudioTrack } from '../types';

interface YouTubePlayerModalProps {
  track: AudioTrack | null;
  onClose: () => void;
}

export function YouTubePlayerModal({ track, onClose }: YouTubePlayerModalProps) {
  const [compact, setCompact] = useState(false);

  if (!track || !track.youtubeId) return null;

  const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    track.youtubeId
  )}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;

  return (
    <div
      className={`fixed z-40 right-3 md:right-6 bg-[#171A1F] border border-[#323742] rounded-2xl overflow-hidden shadow-2xl ${
        compact
          ? 'bottom-20 md:bottom-24 w-72'
          : 'bottom-20 md:bottom-24 left-3 md:left-auto md:w-[400px]'
      }`}
      role="dialog"
      aria-label="YouTube মিউজিক প্লেয়ার"
    >
      <div className="px-3.5 py-2.5 bg-[#14161A] border-b border-[#262A33] flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#F3F4F6] truncate">{track.title}</p>
          <p className="text-[11px] text-[#A6ACB8] truncate">YouTube স্ট্রিম · AirTune</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCompact((c) => !c)}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#A6ACB8] hover:text-[#F3F4F6] hover:bg-[#20242B]"
            aria-label="আকার পরিবর্তন"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#A6ACB8] hover:text-[#E05A47] hover:bg-[#20242B]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className={`w-full bg-black ${compact ? 'h-40' : 'aspect-video'}`}>
        <iframe
          key={track.youtubeId}
          src={embedUrl}
          title={track.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="w-full h-full border-0"
        />
      </div>
    </div>
  );
}
