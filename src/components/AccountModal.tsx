import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  Heart,
  History,
  ListMusic,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

interface AccountModalProps {
  open: boolean;
  user: User | null;
  authLoading: boolean;
  isSyncing: boolean;
  authError: string | null;
  favoritesCount: number;
  historyCount: number;
  playlistsCount: number;
  onClose: () => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
  onOpenFavoritesHistory: () => void;
}

function GoogleIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AccountModal({
  open,
  user,
  authLoading,
  isSyncing,
  authError,
  favoritesCount,
  historyCount,
  playlistsCount,
  onClose,
  onSignInGoogle,
  onSignOut,
  onManualSync,
  onOpenFavoritesHistory,
}: AccountModalProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  if (!open) return null;

  const initials = (user?.displayName || user?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AirTune অ্যাকাউন্ট"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#171A1F] border border-[#323742] p-5 sm:p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/file_0000000038d09208931b78b4be0ba417_14715553.png"
              alt="AirTune লোগো"
              className="w-10 h-10 rounded-xl object-cover bg-[#101215] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs text-[#A6ACB8]">সম্পূর্ণ ফ্রি ক্লাউড সিঙ্ক</p>
              <h2 className="font-display text-xl font-bold text-[#F3F4F6] truncate">AirTune অ্যাকাউন্ট</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#20242B] border border-[#323742] flex items-center justify-center text-[#A6ACB8] hover:text-[#F3F4F6]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {authError ? (
          <div className="rounded-xl bg-[#2A1918] border border-[#E05A47]/50 px-3.5 py-3 text-xs sm:text-sm text-[#F3F4F6] leading-relaxed">
            {authError}
          </div>
        ) : null}

        {!user ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#101215] border border-[#262A33] p-4 space-y-3">
              <div className="flex items-start gap-3">
                <Cloud className="w-5 h-5 text-[#E8923E] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#F3F4F6]">
                    লগআউট করলেও আপনার গান ও হিস্ট্রি থাকবে
                  </p>
                  <p className="text-xs text-[#A6ACB8] leading-relaxed">
                    Google অ্যাকাউন্ট দিয়ে লগইন করলে আপনার পছন্দের গান, শোনার হিস্ট্রি, প্লেলিস্ট ও
                    ইকুয়ালাইজার সেটিংস সম্পূর্ণ ফ্রিতে আপনার অ্যাকাউন্টে সেভ থাকবে।
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#3FA37A] pt-1">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>কোনো পেইড সাবস্ক্রিপশন নেই · সব ডেটা শুধু আপনার</span>
              </div>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={onSignInGoogle}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#F3F4F6] text-[#101215] font-semibold text-sm flex items-center justify-center gap-3 hover:bg-white disabled:opacity-60 transition-colors"
            >
              <GoogleIcon />
              <span>{authLoading ? 'লগইন হচ্ছে…' : 'Google দিয়ে লগইন করুন'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Profile card */}
            <div className="rounded-2xl bg-[#101215] border border-[#262A33] p-4 flex items-center gap-3.5">
              {user.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Google প্রোফাইল'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-12 h-12 rounded-full object-cover border border-[#E8923E]/60 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-[#251E17] border border-[#E8923E]/60 flex items-center justify-center text-lg font-bold text-[#F2AC63] shrink-0">
                  {initials}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#F3F4F6] truncate">
                  {user.displayName || 'Google ব্যবহারকারী'}
                </p>
                <p className="text-xs text-[#A6ACB8] truncate mt-0.5">{user.email}</p>
                <p className="text-xs text-[#3FA37A] flex items-center gap-1 mt-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isSyncing ? 'সিঙ্ক হচ্ছে…' : 'ফ্রি ক্লাউড সিঙ্ক চালু'}</span>
                </p>
              </div>
            </div>

            {/* Saved counts */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#101215] border border-[#262A33] p-3 text-center">
                <Heart className="w-4 h-4 text-[#E8923E] mx-auto mb-1" />
                <p className="font-mono tabular-nums text-base font-bold text-[#F3F4F6]">
                  {favoritesCount}
                </p>
                <p className="text-[11px] text-[#A6ACB8]">পছন্দ</p>
              </div>
              <div className="rounded-xl bg-[#101215] border border-[#262A33] p-3 text-center">
                <History className="w-4 h-4 text-[#E8923E] mx-auto mb-1" />
                <p className="font-mono tabular-nums text-base font-bold text-[#F3F4F6]">
                  {historyCount}
                </p>
                <p className="text-[11px] text-[#A6ACB8]">হিস্ট্রি</p>
              </div>
              <div className="rounded-xl bg-[#101215] border border-[#262A33] p-3 text-center">
                <ListMusic className="w-4 h-4 text-[#E8923E] mx-auto mb-1" />
                <p className="font-mono tabular-nums text-base font-bold text-[#F3F4F6]">
                  {playlistsCount}
                </p>
                <p className="text-[11px] text-[#A6ACB8]">প্লেলিস্ট</p>
              </div>
            </div>

            <p className="text-xs text-[#A6ACB8] leading-relaxed">
              লগআউট করলেও আপনার পছন্দের গান ও শোনার হিস্ট্রি মুছে যাবে না — আবার এই Google
              অ্যাকাউন্টে লগইন করলেই সব ফিরে পাবেন।
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onOpenFavoritesHistory();
                  onClose();
                }}
                className="min-h-[44px] px-3 rounded-xl bg-[#E8923E] text-[#101215] text-xs sm:text-sm font-semibold"
              >
                পছন্দ ও হিস্ট্রি
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={onManualSync}
                className="min-h-[44px] px-3 rounded-xl bg-[#20242B] border border-[#323742] text-xs sm:text-sm font-medium text-[#F3F4F6] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>সিঙ্ক করুন</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#2A1918] border border-[#E05A47]/40 text-sm font-medium text-[#F3F4F6] inline-flex items-center justify-center gap-2 hover:bg-[#35201E]"
            >
              <LogOut className="w-4 h-4 text-[#E05A47]" />
              <span>লগ আউট করুন</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
