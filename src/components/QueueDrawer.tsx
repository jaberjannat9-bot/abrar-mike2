import { Music2, Pause, Play, X } from 'lucide-react';
import type { AudioTrack } from '../types';
import { formatTime } from '../lib/constants';

interface QueueDrawerProps {
  open: boolean;
  queue: AudioTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onClose: () => void;
  onPlayTrack: (track: AudioTrack) => void;
  onRemoveFromQueue: (id: string) => void;
}

export function QueueDrawer({
  open,
  queue,
  currentTrackId,
  isPlaying,
  onClose,
  onPlayTrack,
  onRemoveFromQueue,
}: QueueDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end" role="dialog" aria-modal="true" aria-label="প্লেলিস্ট কিউ">
      {/* Solid dark scrim (no backdrop-blur to avoid Android WebView glitches) */}
      <button
        type="button"
        onClick={onClose}
        className="absolute inset-0 bg-black/75"
        aria-label="কিউ বন্ধ করুন"
      />

      <div className="relative z-10 w-full md:w-96 max-h-[75vh] md:max-h-full bg-[#171A1F] border-t md:border-t-0 md:border-l border-[#2D313B] rounded-t-3xl md:rounded-none flex flex-col overflow-hidden pb-safe">
        <div className="px-5 py-4 border-b border-[#262A33] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F3F4F6]">পরবর্তী গানের তালিকা</h2>
            <p className="text-xs text-[#A6ACB8] tabular-nums">{queue.length} টি গান কিউতে আছে</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#20242B] text-[#F3F4F6] hover:bg-[#2A2F38]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#22262E]">
          {queue.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#A6ACB8]">
              কিউতে এখনো কোনো গান নেই।
            </p>
          ) : (
            queue.map((track) => {
              const active = track.id === currentTrackId;
              return (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3 ${
                    active ? 'bg-[#251E17]' : 'hover:bg-[#1E2228]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#20242B] border border-[#2D313B] shrink-0 flex items-center justify-center relative">
                      {track.artworkUrl ? (
                        <img
                          src={track.artworkUrl}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music2 className="w-4 h-4 text-[#E8923E]" />
                      )}
                      {active ? (
                        <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                          {isPlaying ? (
                            <Pause className="w-4 h-4 text-white fill-current" />
                          ) : (
                            <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                          )}
                        </div>
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-medium truncate ${active ? 'text-[#E8923E]' : 'text-[#F3F4F6]'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-[#A6ACB8] truncate tabular-nums">
                        {track.artist}
                        {track.durationSec > 0 ? ` · ${formatTime(track.durationSec)}` : ''}
                      </p>
                    </div>
                  </button>
                  {!active ? (
                    <button
                      type="button"
                      onClick={() => onRemoveFromQueue(track.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#788090] hover:text-[#E05A47]"
                      aria-label="কিউ থেকে সরান"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
