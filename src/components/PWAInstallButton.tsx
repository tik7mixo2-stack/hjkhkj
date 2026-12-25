import { useState } from 'react';
import { Download, Monitor, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onClickSound?: () => void;
}

export function PWAInstallButton({ onClickSound }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    onClickSound?.();
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="mt-1 flex w-full cursor-pointer items-center justify-start gap-2.5 whitespace-nowrap rounded border border-[#6e5d2c]/60 bg-[#181f14]/80 px-4 py-2.5 text-right text-sm font-semibold text-[#dfc35d] transition-colors hover:border-[#dfc35d]/80 hover:bg-[#2a2312]/80 hover:text-[#f5df86] focus-visible:outline-none sm:text-base"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>تثبيت اللعبة على الكمبيوتر</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            dir="rtl"
            className="relative w-full max-w-md rounded-lg border border-[#3c4a39] bg-[#0d140e] p-6 text-right shadow-[0_18px_50px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="إغلاق"
              className="absolute top-4 left-4 cursor-pointer rounded p-1 text-[#8f998a] transition-colors hover:bg-[#202a1f] hover:text-[#dfc35d]"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-3 flex items-center gap-2.5 text-[#dfc35d]">
              <Monitor className="h-5 w-5 shrink-0" />
              <h3 className="font-display text-xl font-bold">
                تثبيت اللعبة على جهازك
              </h3>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-sm leading-relaxed text-[#c7c5b2]">
                <p>1. افتح رابط اللعبة المنشور في متصفح Safari.</p>
                <p>2. اضغط على زر المشاركة في الشريط السفلي.</p>
                <p>3. اختر «إضافة إلى الشاشة الرئيسية».</p>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm leading-relaxed text-[#c7c5b2]">
                <p>
                  1. انشر اللعبة أولاً من زر النشر ثم افتح رابطها في متصفح
                  Chrome أو Edge على الكمبيوتر.
                </p>
                <p>
                  2. اضغط على زر «تثبيت اللعبة على الكمبيوتر» أو أيقونة التثبيت
                  في شريط العنوان أعلى المتصفح.
                </p>
                <p className="text-xs text-[#9da696]">
                  ستُضاف أيقونة اللعبة مباشرة إلى سطح المكتب وتعمل في نافذة
                  كاملة بدون إنترنت بعد التحميل الأول.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full cursor-pointer rounded border border-[#6e5d2c] bg-[#2a2312] py-2 text-sm font-semibold text-[#f0df7c] transition-colors hover:bg-[#3a3018]"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
}
