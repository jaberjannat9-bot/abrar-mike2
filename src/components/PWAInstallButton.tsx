import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Already running as installed standalone app (no Chrome address bar!)
  if (isInstalled) {
    return null;
  }

  // Only show when directly installable via browser prompt or on iOS Safari
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="অ্যাপ ইনস্টল করুন"
        className="min-h-[38px] md:min-h-[40px] min-w-[38px] px-2.5 md:px-3 rounded-xl bg-[#171A1F] border border-[#E8923E]/60 text-[#F2AC63] hover:bg-[#231D17] flex items-center justify-center gap-1.5 text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">ইনস্টল</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          aria-label="হোম স্ক্রিনে যোগ করুন"
          className="min-h-[38px] md:min-h-[40px] min-w-[38px] px-2.5 md:px-3 rounded-xl bg-[#171A1F] border border-[#E8923E]/60 text-[#F2AC63] hover:bg-[#231D17] flex items-center justify-center gap-1.5 text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">ইনস্টল</span>
        </button>

        {showGuide ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#171A1F] border border-[#323742] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#F3F4F6]">অ্যাপ হিসেবে ইনস্টল করুন</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="বন্ধ করুন"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#A6ACB8] hover:text-[#F3F4F6]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-[#D1D5DB] list-decimal list-inside leading-relaxed">
                <li>Safari-র নিচের <strong>Share</strong> আইকনে ট্যাপ করুন।</li>
                <li>নিচে স্ক্রল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।</li>
                <li>উপরের <strong>Add</strong> বাটনে ট্যাপ করলেই ফুল-স্ক্রিন অ্যাপ হিসেবে সেভ হবে।</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[42px] rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold"
              >
                বুঝেছি
              </button>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return null;
}
