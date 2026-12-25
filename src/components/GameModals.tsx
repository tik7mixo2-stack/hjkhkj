import { useEffect, useState } from 'react';
import type {
  ControlAction,
  DisplayMode,
  GameSettings,
  ResolutionMode,
  ShadowQuality,
  SubtitleSize,
} from '../game/types';

type OptionsTab = 'graphics' | 'audio' | 'controls' | 'accessibility';

const BIND_LABELS: Record<ControlAction, string> = {
  forward: 'التحرك للأمام (أو السهم العلوي)',
  backward: 'التحرك للخلف (أو السهم السفلي)',
  left: 'التحرك لليسار (أو السهم الأيسر)',
  right: 'التحرك لليمين (أو السهم الأيمن)',
  run: 'الجري',
  crouch: 'الانحناء',
  interact: 'التفاعل',
  flashlight: 'المصباح اليدوي',
  inventory: 'الحقيبة',
};

interface OptionsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetBinds: () => void;
  onClose: () => void;
  onClickSound: () => void;
  onRebindingChange: (active: boolean) => void;
}

export function OptionsModal({
  settings,
  onChange,
  onResetBinds,
  onClose,
  onClickSound,
  onRebindingChange,
}: OptionsModalProps) {
  const [tab, setTab] = useState<OptionsTab>('graphics');
  const [rebinding, setRebinding] = useState<ControlAction | null>(null);

  useEffect(() => {
    onRebindingChange(rebinding !== null);
    if (!rebinding) return;

    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onChange({
        ...settings,
        binds: {
          ...settings.binds,
          [rebinding]: e.code,
        },
      });
      setRebinding(null);
      onClickSound();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [rebinding, settings, onChange, onClickSound, onRebindingChange]);

  const tabButton = (id: OptionsTab, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        onClickSound();
        setTab(id);
      }}
      className={`cursor-pointer whitespace-nowrap rounded border px-4 py-2 text-xs font-medium tracking-wider transition-colors ${
        tab === id
          ? 'border-[#a63434] bg-[#471c1c] text-[#f0df7c]'
          : 'border-[#354734] bg-[#141e15] text-[#b4b29e] hover:bg-[#1e2c1f]'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="absolute inset-0 z-30 flex flex-col overflow-y-auto bg-[#070b08]/95 px-8 py-8 sm:px-12">
      <div className="mb-5 flex items-center justify-between border-b border-[#2b3a29] pb-3">
        <h2 className="font-display text-2xl font-semibold text-[#dfc35d]">
          الخيارات والإعدادات
        </h2>
        <button
          type="button"
          onClick={() => {
            onClickSound();
            onClose();
          }}
          className="cursor-pointer whitespace-nowrap rounded border border-[#354734] bg-[#141e15] px-4 py-2 text-xs font-medium text-[#dad6c5] transition-colors hover:bg-[#1e2c1f]"
        >
          حفظ ورجوع
        </button>
      </div>

      <div className="mb-6 flex flex-wrap gap-2.5">
        {tabButton('graphics', 'الرسومات')}
        {tabButton('audio', 'الصوت')}
        {tabButton('controls', 'التحكم')}
        {tabButton('accessibility', 'سهولة الوصول')}
      </div>

      <div className="max-w-3xl divide-y divide-[#1b251b]">
        {tab === 'graphics' && (
          <>
            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>جودة العرض</span>
              <select
                value={settings.resolution}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    resolution: e.target.value as ResolutionMode,
                  })
                }
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-3 py-1.5 text-xs text-[#e2ddc7] outline-none"
              >
                <option value="high">عالية (HD)</option>
                <option value="medium">متوسطة</option>
                <option value="low">منخفضة (أداء أسرع)</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>وضع الشاشة</span>
              <select
                value={settings.displayMode}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    displayMode: e.target.value as DisplayMode,
                  })
                }
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-3 py-1.5 text-xs text-[#e2ddc7] outline-none"
              >
                <option value="16:9">16:9 ملء الشاشة</option>
                <option value="4:3">4:3 كلاسيكي</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>
                السطوع{' '}
                <span className="font-mono-ui text-xs text-[#9da696]">
                  ({Math.round(settings.brightness * 100)}%)
                </span>
              </span>
              <input
                type="range"
                className="horror-range"
                min={0.7}
                max={1.8}
                step={0.05}
                value={settings.brightness}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    brightness: parseFloat(e.target.value),
                  })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>جودة الظلال</span>
              <select
                value={settings.shadowQuality}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    shadowQuality: e.target.value as ShadowQuality,
                  })
                }
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-3 py-1.5 text-xs text-[#e2ddc7] outline-none"
              >
                <option value="high">عالية (ظلال ناعمة)</option>
                <option value="off">إيقاف</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>المزامنة العمودية (VSync)</span>
              <button
                type="button"
                onClick={() => {
                  onClickSound();
                  onChange({ ...settings, vsync: !settings.vsync });
                }}
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-4 py-1.5 text-xs text-[#e2ddc7] transition-colors hover:bg-[#1e2c1f]"
              >
                {settings.vsync ? 'تشغيل' : 'إيقاف'}
              </button>
            </div>
          </>
        )}

        {tab === 'audio' && (
          <>
            {(
              [
                ['الصوت الرئيسي', 'masterVol'],
                ['الأجواء والموسيقى', 'musicVol'],
                ['المؤثرات الصوتية', 'sfxVol'],
                ['الحوار والهمسات', 'dialogueVol'],
              ] as const
            ).map(([label, key]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <span>
                  {label}{' '}
                  <span className="font-mono-ui text-xs text-[#9da696]">
                    ({Math.round(settings[key] * 100)}%)
                  </span>
                </span>
                <input
                  type="range"
                  className="horror-range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings[key]}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      [key]: parseFloat(e.target.value),
                    })
                  }
                />
              </div>
            ))}
          </>
        )}

        {tab === 'controls' && (
          <>
            {(Object.keys(BIND_LABELS) as ControlAction[]).map((action) => (
              <div
                key={action}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
              >
                <span>{BIND_LABELS[action]}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClickSound();
                    setRebinding(action);
                  }}
                  className={`font-mono-ui cursor-pointer rounded border px-4 py-1.5 text-xs transition-colors ${
                    rebinding === action
                      ? 'border-[#a63434] bg-[#471c1c] text-[#f0df7c]'
                      : 'border-[#3b4d3a] bg-[#141e15] text-[#e2ddc7] hover:bg-[#1e2c1f]'
                  }`}
                >
                  {rebinding === action
                    ? 'اضغط أي زر...'
                    : settings.binds[action]}
                </button>
              </div>
            ))}
            <div className="pt-4">
              <button
                type="button"
                onClick={() => {
                  onClickSound();
                  onResetBinds();
                }}
                className="cursor-pointer rounded border border-[#354734] bg-[#141e15] px-4 py-2 text-xs text-[#b4b29e] transition-colors hover:bg-[#1e2c1f] hover:text-[#e2ddc7]"
              >
                استعادة الإعدادات الافتراضية
              </button>
            </div>
          </>
        )}

        {tab === 'accessibility' && (
          <>
            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>حجم الترجمة</span>
              <select
                value={settings.subtitleSize}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    subtitleSize: e.target.value as SubtitleSize,
                  })
                }
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-3 py-1.5 text-xs text-[#e2ddc7] outline-none"
              >
                <option value="small">صغير</option>
                <option value="medium">متوسط</option>
                <option value="large">كبير</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>إيقاف اهتزاز الكاميرا</span>
              <button
                type="button"
                onClick={() => {
                  onClickSound();
                  onChange({ ...settings, reduceShake: !settings.reduceShake });
                }}
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-4 py-1.5 text-xs text-[#e2ddc7] transition-colors hover:bg-[#1e2c1f]"
              >
                {settings.reduceShake ? 'تشغيل' : 'إيقاف'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>تقليل الومضات</span>
              <button
                type="button"
                onClick={() => {
                  onClickSound();
                  onChange({
                    ...settings,
                    reduceFlashing: !settings.reduceFlashing,
                  });
                }}
                className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-4 py-1.5 text-xs text-[#e2ddc7] transition-colors hover:bg-[#1e2c1f]"
              >
                {settings.reduceFlashing ? 'تشغيل' : 'إيقاف'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
