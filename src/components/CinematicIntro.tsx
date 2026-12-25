import { useEffect, useRef, useState } from 'react';

const LINES = [
  'نوفمبر 1999.',
  'تشاجر الوالدان مجدداً حتى ساد الصمت في الممر.',
  'أمراني بالذهاب إلى النوم وألا أفتح باب الخزانة أبداً.',
  'الآن بعد منتصف الليل... وهناك شخص لا يزال مستيقظاً.',
];

interface CinematicIntroProps {
  onComplete: () => void;
}

export function CinematicIntro({ onComplete }: CinematicIntroProps) {
  const [lineIndex, setLineIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete();
    };

    const showTimer = window.setTimeout(() => setVisible(true), 120);
    const handleKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearTimeout(showTimer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onComplete]);

  useEffect(() => {
    if (doneRef.current) return;
    setVisible(true);
    const fadeOut = window.setTimeout(() => {
      setVisible(false);
    }, 2800);
    const next = window.setTimeout(() => {
      if (lineIndex + 1 >= LINES.length) {
        if (!doneRef.current) {
          doneRef.current = true;
          onComplete();
        }
      } else {
        setLineIndex((i) => i + 1);
      }
    }, 3600);

    return () => {
      window.clearTimeout(fadeOut);
      window.clearTimeout(next);
    };
  }, [lineIndex, onComplete]);

  const handleSkip = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onComplete();
  };

  return (
    <div
      onClick={handleSkip}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.code === 'Space' || e.code === 'Enter') handleSkip();
      }}
      className="absolute inset-0 z-40 flex cursor-pointer flex-col items-center justify-center bg-black px-10 text-center"
    >
      <p
        className={`font-display max-w-2xl text-2xl leading-relaxed tracking-wide text-[#d6c594] transition-opacity duration-700 sm:text-3xl ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {LINES[lineIndex]}
      </p>
      <div className="absolute left-7 bottom-6 text-xs text-[#6b7068]">
        اضغط مسافة أو انقر للتخطي
      </div>
    </div>
  );
}
