import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { CinematicIntro } from './components/CinematicIntro';
import { OptionsModal } from './components/GameModals';
import { InspectCanvas } from './components/InspectCanvas';
import { PWAInstallButton } from './components/PWAInstallButton';
import { GameEngine } from './game/engine';
import { CHARACTER_PREVIEW_INFO } from './game/scenes';
import { createDefaultSettings } from './game/settings';
import type {
  CharacterAnimState,
  CharacterKey,
  DemonMouthMode,
  LilyExpression,
  UISnapshot,
} from './game/types';

type MenuSubModal = 'none' | 'chapters' | 'extras' | 'options';

const CHAR_KEYS: { key: CharacterKey; label: string }[] = [
  { key: 'redface', label: 'الوحش الأحمر' },
  { key: 'lily', label: 'ليلي' },
  { key: 'ron', label: 'رون' },
  { key: 'mother', label: 'الأم الشاحبة' },
  { key: 'doll', label: 'الدمية' },
];

const ANIM_STATES: { state: CharacterAnimState; label: string }[] = [
  { state: 'idle', label: 'وقوف' },
  { state: 'walk', label: 'مشي' },
  { state: 'horror', label: 'رعب / خاص' },
  { state: 'interact', label: 'تفاعل / حوار' },
];

const MOUTH_MODES: { mode: DemonMouthMode; label: string }[] = [
  { mode: 'closed', label: 'مغلق' },
  { mode: 'partial', label: 'نصف مفتوح' },
  { mode: 'full_open', label: 'مفتوح بالكامل' },
];

const EXTRAS_ARCHIVE = [
  {
    title: 'الكيان 01: السيد ذو الوجه الأحمر',
    desc: 'عينان محتقنتان بالدم، فك متفكك بأسنان حادة وأنياب طويلة، ندوب وجهية، ظهر محدب، وأذرع طويلة بمخالب مرعبة.',
  },
  {
    title: 'ليلي ورون',
    desc: 'شخصيات أطفال كاملة التحريك مع شعر مفصل وملابس نوم وتعبيرات وجه قابلة للتغيير.',
  },
  {
    title: 'الأم الشاحبة',
    desc: 'قامة طويلة ونحيلة ترتدي فستاناً أصفر متسخاً مع شعر أسود متطاير يراقب الكاميرا باستمرار.',
  },
  {
    title: 'الدمية الخزفية',
    desc: 'وجه خزفي متشقق بعين زجاجية واحدة تتبع الحركة، وفم مخيّط، وجرس نحاسي حول العنق.',
  },
];

const INITIAL_SNAPSHOT: UISnapshot = {
  mode: 'menu',
  room: 'غرفة المعيشة',
  flashlightLabel: 'غير متوفر',
  objective: null,
  interactPrompt: null,
  pointerLocked: false,
  subtitle: null,
  menuWhisper: '',
  inventory: [],
  inspect: null,
  previewChar: 'redface',
  previewAnim: 'horror',
  previewExpr: 'neutral',
  previewMouth: 'closed',
  webglLost: false,
  hasSave: false,
  blackout: 0,
  chokeVignette: 0,
  horrorFlash: 0,
  glitchAmount: 0,
  povLabel: null,
  awaitingSpace: false,
  settings: createDefaultSettings(),
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snap, setSnap] = useState<UISnapshot>(INITIAL_SNAPSHOT);
  const [menuModal, setMenuModal] = useState<MenuSubModal>('none');
  const [pauseOptionsOpen, setPauseOptionsOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [previewDockOpen, setPreviewDockOpen] = useState(true);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new GameEngine(mount, (next) => {
      setSnap(next);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const handleToggle = () => {
      setInventoryOpen((prev) => {
        const next = !prev;
        engineRef.current?.setInventoryOpen(next);
        return next;
      });
    };
    const handleClose = () => {
      setInventoryOpen(false);
      engineRef.current?.setInventoryOpen(false);
    };
    window.addEventListener('bp2-toggle-inventory', handleToggle);
    window.addEventListener('bp2-close-inventory', handleClose);
    return () => {
      window.removeEventListener('bp2-toggle-inventory', handleToggle);
      window.removeEventListener('bp2-close-inventory', handleClose);
    };
  }, []);

  const handleCinematicComplete = useCallback(() => {
    engineRef.current?.enterApartment(null);
  }, []);

  const closeInventory = () => {
    setInventoryOpen(false);
    engineRef.current?.setInventoryOpen(false);
  };

  const subtitleClass =
    snap.settings.subtitleSize === 'small'
      ? 'text-sm'
      : snap.settings.subtitleSize === 'large'
        ? 'text-xl sm:text-2xl'
        : 'text-base sm:text-lg';

  const isAspect43 = snap.settings.displayMode === '4:3';
  const previewInfo = CHARACTER_PREVIEW_INFO[snap.previewChar];

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-[#020302]">
      <div
        className={`relative h-full w-full overflow-hidden bg-[#0a100a] ${
          isAspect43
            ? 'max-h-[75vw] max-w-[133.33vh] shadow-[0_0_50px_#000]'
            : ''
        }`}
      >
        {/* Dedicated empty WebGL canvas mount container */}
        <div ref={mountRef} className="absolute inset-0 h-full w-full" />

        {/* WebGL context lost fallback */}
        {snap.webglLost && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#060906] px-6 text-center">
            <h2 className="font-display mb-2 text-2xl text-[#dfc35d]">
              انقطع سياق العرض
            </h2>
            <p className="mb-5 text-sm text-[#9da696]">
              تم إيقاف عرض الرسومات مؤقتاً بواسطة المتصفح. أعد التحميل للمتابعة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer rounded border border-[#a63434] bg-[#471c1c] px-5 py-2 text-xs font-medium text-[#f0df7c]"
            >
              إعادة تحميل اللعبة
            </button>
          </div>
        )}

        {/* Ambush cinematic overlays (choking vignette, impact flash, blackout eyelids) */}
        {snap.chokeVignette > 0.01 && (
          <div
            className="pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0,0,0,0) 34%, rgba(92,4,6,0.72) 76%, rgba(18,0,2,0.96) 100%)',
              opacity: snap.chokeVignette,
            }}
          />
        )}
        {snap.horrorFlash > 0.01 && (
          <div
            className="pointer-events-none absolute inset-0 z-20 bg-[#6e0608]"
            style={{ opacity: snap.horrorFlash * 0.62 }}
          />
        )}
        {snap.blackout > 0.01 && (
          <div
            className="pointer-events-none absolute inset-0 z-[25] bg-[#010101]"
            style={{ opacity: snap.blackout }}
          />
        )}
        {snap.glitchAmount > 0.01 && (
          <div
            className="pointer-events-none absolute inset-0 z-[26] overflow-hidden"
            style={{ opacity: Math.min(1, snap.glitchAmount) }}
          >
            {/* VHS scanlines + chromatic horizontal tear bars */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'repeating-linear-gradient(0deg, rgba(0,0,0,0.42) 0px, rgba(0,0,0,0.42) 2px, rgba(255,32,32,0.14) 3px, rgba(30,220,255,0.12) 4px)',
              }}
            />
            <div
              className="absolute right-0 left-0 top-[18%] h-[9%] bg-[#e61e1e]/35"
              style={{
                transform: `translateX(${((Math.sin(snap.glitchAmount * 73) * 14) | 0)}px)`,
              }}
            />
            <div
              className="absolute right-0 left-0 top-[54%] h-[12%] bg-[#20d6e8]/28"
              style={{
                transform: `translateX(${((Math.cos(snap.glitchAmount * 91) * -18) | 0)}px)`,
              }}
            />
            <div
              className="absolute right-0 left-0 top-[76%] h-[7%] bg-[#f5f0dc]/28"
              style={{
                transform: `translateX(${((Math.sin(snap.glitchAmount * 119) * 12) | 0)}px)`,
              }}
            />
          </div>
        )}

        {/* Main Menu Overlay */}
        {snap.mode === 'menu' && (
          <div className="pointer-events-none absolute inset-0 z-10 flex">
            <div className="hidden h-full w-[58%] border-l border-[#1e281e] shadow-[inset_0_0_60px_rgba(0,0,0,0.68)] md:block" />
            <div className="pointer-events-auto flex h-full w-full flex-col justify-between border-r border-[#2b3a29] bg-gradient-to-bl from-[#101a11]/95 to-[#080d09]/98 px-8 py-10 sm:px-12 md:w-[42%]">
              <div className="mt-4">
                <h1 className="font-display text-4xl font-bold text-[#dfc35d] drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)] sm:text-5xl lg:text-6xl">
                  سوء التربية 2
                </h1>
                <p className="font-display mt-2 text-lg text-[#b34040] sm:text-xl">
                  وقت النوم الأخير
                </p>
              </div>

              <nav
                aria-label="القائمة الرئيسية"
                className="my-6 flex flex-col gap-2"
              >
                {[
                  {
                    label: 'لعبة جديدة',
                    action: () => {
                      setMenuModal('none');
                      engineRef.current?.startNewGame(false);
                    },
                  },
                  {
                    label: 'متابعة',
                    action: () => {
                      if (engineRef.current?.continueGame()) {
                        setMenuModal('none');
                      }
                    },
                  },
                  {
                    label: 'اختيار الفصل',
                    action: () => setMenuModal('chapters'),
                  },
                  {
                    label: 'الإعدادات',
                    action: () => setMenuModal('options'),
                  },
                  {
                    label: 'الإضافات',
                    action: () => setMenuModal('extras'),
                  },
                  {
                    label: 'خروج',
                    action: () => engineRef.current?.exitSession(),
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onMouseEnter={() => engineRef.current?.playClick()}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engineRef.current?.playClick();
                      item.action();
                    }}
                    className="w-full cursor-pointer whitespace-nowrap rounded px-4 py-2.5 text-right text-base font-semibold text-[#c2c0ae] transition-colors hover:bg-[#912626]/25 hover:text-[#f0df7c] focus-visible:bg-[#912626]/25 focus-visible:text-[#f0df7c] focus-visible:outline-none sm:text-lg"
                  >
                    {item.label}
                  </button>
                ))}
                <PWAInstallButton
                  onClickSound={() => engineRef.current?.playClick()}
                />
              </nav>

              <div>
                <div className="min-h-[24px] text-sm text-[#cc5252]">
                  {snap.menuWhisper}
                </div>
                <div className="mt-2 border-t border-[#1d281c] pt-3 text-xs text-[#6f7f6c]">
                  الجزء 01 · شقة العائلة · أواخر 1999
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Gameplay HUD */}
        {(snap.mode === 'playing' ||
          snap.mode === 'pause' ||
          snap.mode === 'inspect') && (
          <>
            <div className="pointer-events-none absolute inset-0 z-[12]">
              <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f0ebd2]/85 shadow-[0_0_4px_rgba(0,0,0,0.9)]" />

              <div className="absolute top-4 right-4 flex items-center gap-3 rounded border border-[#283427] bg-[#080c08]/80 px-3.5 py-2 text-xs text-[#c7c5b2]">
                <span>{snap.room}</span>
                <span aria-hidden="true" className="text-[#4a5748]">
                  ·
                </span>
                <span>المصباح: {snap.flashlightLabel}</span>
              </div>

              {snap.povLabel ? (
                <div className="absolute top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-[#d64545] bg-[#160606]/90 px-6 py-2 text-base font-bold text-[#ffdf7a] shadow-[0_6px_26px_rgba(160,16,16,0.55)]">
                  {snap.povLabel}
                </div>
              ) : (
                snap.objective && (
                  <div className="absolute top-14 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-[#a63434]/85 bg-[#0c100b]/88 px-5 py-2 text-sm font-semibold text-[#f0df7c] shadow-[0_6px_22px_rgba(0,0,0,0.72)] sm:top-4">
                    {snap.objective}
                  </div>
                )
              )}

              {!snap.pointerLocked && snap.mode === 'playing' && (
                <div className="absolute top-4 left-4 rounded border border-[#a63434] bg-[#461414]/88 px-3.5 py-2 text-xs text-[#f0df7c]">
                  انقر على الشاشة لقفل المؤشر أو اسحب للنظر حولك
                </div>
              )}

              {snap.interactPrompt && (
                <div className="absolute top-[56%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-[#6b785f] bg-[#0a0e0a]/88 px-4 py-2 text-sm text-[#f0e6a8] shadow-lg">
                  {snap.interactPrompt}
                </div>
              )}
            </div>

            {snap.subtitle && (
              <div
                className={`pointer-events-none absolute bottom-[7%] left-1/2 z-[28] w-[min(78%,720px)] -translate-x-1/2 rounded border bg-[#060806]/90 px-5 py-3 text-center text-[#ede6c4] shadow-[0_8px_28px_rgba(0,0,0,0.75)] ${
                  snap.awaitingSpace ? 'border-[#bfa24c]/90' : 'border-[#2e362b]'
                } ${subtitleClass}`}
              >
                <div>{snap.subtitle}</div>
                {snap.awaitingSpace && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded border border-[#8c7838]/70 bg-[#1a1609]/85 px-3 py-0.5 text-xs font-medium tracking-wide text-[#f0df7c]">
                    <span>اضغط</span>
                    <kbd className="rounded border border-[#bfa24c]/80 bg-[#0d0c07] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#ffea94]">
                      Space
                    </kbd>
                    <span>للمتابعة</span>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* 3D Character Preview Studio — Collapsible Bottom Dock */}
        {snap.mode === 'preview' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="pointer-events-auto max-w-md rounded border border-[#354734] bg-[#0a100b]/88 px-4 py-3">
                <h2 className="font-display text-xl font-semibold text-[#dfc35d]">
                  {previewInfo.name}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#a9b3a6]">
                  {previewInfo.desc}
                </p>
                <p className="mt-1.5 text-[11px] text-[#7a8778]">
                  اسحب للتدوير 360° · استخدم العجلة للتقريب والإبعاد
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.exitPreview();
                  setMenuModal('extras');
                }}
                className="pointer-events-auto cursor-pointer whitespace-nowrap rounded border border-[#a63434] bg-[#471c1c] px-4 py-2 text-xs font-medium text-[#f0df7c] transition-colors hover:bg-[#5c2525]"
              >
                العودة إلى الإضافات
              </button>
            </div>

            <div className="mx-auto flex w-full max-w-[min(940px,94vw)] flex-col items-center">
              <button
                type="button"
                onClick={() => setPreviewDockOpen((o) => !o)}
                className="pointer-events-auto mb-1.5 flex cursor-pointer items-center gap-1.5 rounded border border-[#354734] bg-[#0a100b]/90 px-3 py-1 text-[11px] font-medium text-[#c5c3b2] hover:bg-[#142016]"
              >
                {previewDockOpen ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    إخفاء التحكم
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    إظهار التحكم
                  </>
                )}
              </button>

              {previewDockOpen && (
                <div className="pointer-events-auto flex w-full flex-col gap-3 rounded border border-[#354734] bg-[#0a100b]/92 px-4 py-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {CHAR_KEYS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() =>
                          engineRef.current?.selectPreviewChar(c.key)
                        }
                        className={`cursor-pointer whitespace-nowrap rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                          snap.previewChar === c.key
                            ? 'border-[#a63434] bg-[#471c1c] text-[#f0df7c]'
                            : 'border-[#354734] bg-[#141e15] text-[#b4b29e] hover:bg-[#1e2c1f]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#1e2c1f] pt-2.5">
                    <span className="ml-1 text-xs text-[#9a9885]">
                      الحركة:
                    </span>
                    {ANIM_STATES.map((a) => (
                      <button
                        key={a.state}
                        type="button"
                        onClick={() =>
                          engineRef.current?.setPreviewAnim(a.state)
                        }
                        className={`cursor-pointer whitespace-nowrap rounded border px-3 py-1.5 text-xs transition-colors ${
                          snap.previewAnim === a.state
                            ? 'border-[#a63434] bg-[#471c1c] text-[#f0df7c]'
                            : 'border-[#354734] bg-[#141e15] text-[#b4b29e] hover:bg-[#1e2c1f]'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}

                    {snap.previewChar === 'redface' && (
                      <div className="mr-auto flex flex-wrap items-center gap-1.5">
                        <span className="ml-0.5 text-[11px] text-[#9a9885]">
                          الفم:
                        </span>
                        {MOUTH_MODES.map((m) => (
                          <button
                            key={m.mode}
                            type="button"
                            onClick={() =>
                              engineRef.current?.setPreviewMouthMode(m.mode)
                            }
                            className={`cursor-pointer whitespace-nowrap rounded border px-2 py-1 text-[11px] transition-colors ${
                              snap.previewMouth === m.mode
                                ? 'border-[#a63434] bg-[#471c1c] text-[#f0df7c]'
                                : 'border-[#354734] bg-[#141e15] text-[#b4b29e] hover:bg-[#1e2c1f]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            void engineRef.current?.exportPreviewGLB(false)
                          }
                          className="mr-1.5 cursor-pointer whitespace-nowrap rounded border border-[#a63434] bg-[#471c1c] px-2.5 py-1 text-xs font-medium text-[#f0df7c] transition-colors hover:bg-[#5c2525]"
                        >
                          تصدير GLB
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void engineRef.current?.exportPreviewGLB(true)
                          }
                          className="cursor-pointer whitespace-nowrap rounded border border-[#354734] bg-[#141e15] px-2.5 py-1 text-xs font-medium text-[#c5c3b2] transition-colors hover:bg-[#1e2c1f]"
                        >
                          وضعية A GLB
                        </button>
                      </div>
                    )}

                    {snap.previewChar === 'lily' && (
                      <div className="mr-auto flex items-center gap-2">
                        <label
                          htmlFor="lily-expr"
                          className="text-xs text-[#9a9885]"
                        >
                          التعبير:
                        </label>
                        <select
                          id="lily-expr"
                          value={snap.previewExpr}
                          onChange={(e) =>
                            engineRef.current?.setPreviewExpr(
                              e.target.value as LilyExpression,
                            )
                          }
                          className="cursor-pointer rounded border border-[#3b4d3a] bg-[#141e15] px-2.5 py-1 text-xs text-[#dfc35d] outline-none"
                        >
                          <option value="neutral">طبيعي</option>
                          <option value="curious">فضول</option>
                          <option value="fear">خوف</option>
                          <option value="crying">بكاء</option>
                          <option value="confusion">حيرة</option>
                          <option value="shock">صدمة</option>
                          <option value="sadness">حزن</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Cinematic Intro */}
        {snap.mode === 'cinematic' && (
          <CinematicIntro onComplete={handleCinematicComplete} />
        )}

        {/* Chapters Modal */}
        {snap.mode === 'menu' && menuModal === 'chapters' && (
          <div className="absolute inset-0 z-30 flex flex-col overflow-y-auto bg-[#070b08]/95 px-8 py-8 sm:px-12">
            <div className="mb-6 flex items-center justify-between border-b border-[#2b3a29] pb-3">
              <h2 className="font-display text-2xl font-semibold text-[#dfc35d]">
                اختيار الفصل
              </h2>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playClick();
                  setMenuModal('none');
                }}
                className="cursor-pointer whitespace-nowrap rounded border border-[#354734] bg-[#141e15] px-4 py-2 text-xs font-medium text-[#dad6c5] hover:bg-[#1e2c1f]"
              >
                رجوع
              </button>
            </div>
            <div className="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col justify-between gap-3 rounded-md border border-[#2e3d2d] bg-[#101811] p-5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#dfc35d]">
                    الفصل 01: وقت النوم الأخير
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#a7a592]">
                    شقة العائلة. أواخر عام 1999. هناك شيء في الممر يمنعك من النوم.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuModal('none');
                    engineRef.current?.startNewGame(true);
                  }}
                  className="w-fit cursor-pointer rounded border border-[#a63434] bg-[#471c1c] px-4 py-2 text-xs font-medium text-[#f0df7c] hover:bg-[#5c2525]"
                >
                  العب الفصل 01
                </button>
              </div>

              {[
                {
                  title: 'الفصل 02',
                  desc: 'متاح في مرحلة تطوير الجزء الثاني.',
                },
                {
                  title: 'الفصل 03',
                  desc: 'متاح في مراحل التطوير القادمة.',
                },
                {
                  title: 'الفصل 04',
                  desc: 'متاح في مراحل التطوير القادمة.',
                },
              ].map((ch) => (
                <div
                  key={ch.title}
                  className="flex flex-col gap-2 rounded-md border border-[#2e3d2d] bg-[#101811] p-5 opacity-45"
                >
                  <h3 className="font-display text-lg font-semibold text-[#dfc35d]">
                    {ch.title} · مغلق
                  </h3>
                  <p className="text-sm text-[#a7a592]">{ch.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Extras Modal */}
        {snap.mode === 'menu' && menuModal === 'extras' && (
          <div className="absolute inset-0 z-30 flex flex-col overflow-y-auto bg-[#070b08]/95 px-8 py-8 sm:px-12">
            <div className="mb-6 flex items-center justify-between border-b border-[#2b3a29] pb-3">
              <h2 className="font-display text-2xl font-semibold text-[#dfc35d]">
                أرشيف الإضافات
              </h2>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playClick();
                  setMenuModal('none');
                }}
                className="cursor-pointer whitespace-nowrap rounded border border-[#354734] bg-[#141e15] px-4 py-2 text-xs font-medium text-[#dad6c5] hover:bg-[#1e2c1f]"
              >
                رجوع
              </button>
            </div>

            <div className="mb-6 flex max-w-4xl flex-col items-start justify-between gap-4 rounded-md border border-[#496647] bg-[#132114] p-5 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#dfc35d]">
                  معاينة الشخصيات والوحوش 3D
                </h3>
                <p className="mt-1 text-sm text-[#a9b3a6]">
                  استعرض الوحش الأحمر وليلي ورون والأم الشاحبة والدمية الخزفية بزاوية 360°.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuModal('none');
                  engineRef.current?.enterPreview();
                }}
                className="cursor-pointer whitespace-nowrap rounded border border-[#a63434] bg-[#471c1c] px-5 py-2.5 text-xs font-medium text-[#f0df7c] hover:bg-[#5c2525]"
              >
                فتح المعاينة 3D
              </button>
            </div>

            <div className="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
              {EXTRAS_ARCHIVE.map((it) => (
                <div
                  key={it.title}
                  className="flex flex-col gap-1.5 rounded-md border border-[#2e3d2d] bg-[#101811] p-5"
                >
                  <h4 className="font-display text-base font-semibold text-[#dfc35d]">
                    {it.title}
                  </h4>
                  <p className="text-sm leading-relaxed text-[#a7a592]">
                    {it.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Options Modal (from Menu or Pause) */}
        {((snap.mode === 'menu' && menuModal === 'options') ||
          (snap.mode === 'pause' && pauseOptionsOpen)) && (
          <OptionsModal
            settings={snap.settings}
            onChange={(next) => engineRef.current?.updateSettings(next)}
            onResetBinds={() => engineRef.current?.resetBinds()}
            onClose={() => {
              setMenuModal('none');
              setPauseOptionsOpen(false);
            }}
            onClickSound={() => engineRef.current?.playClick()}
            onRebindingChange={(active) =>
              engineRef.current?.setRebindingActive(active)
            }
          />
        )}

        {/* Inventory Modal */}
        {inventoryOpen && snap.mode === 'playing' && (
          <div className="absolute inset-0 z-30 flex flex-col overflow-y-auto bg-[#070b08]/95 px-8 py-8 sm:px-12">
            <div className="mb-6 flex items-center justify-between border-b border-[#2b3a29] pb-3">
              <h2 className="font-display text-2xl font-semibold text-[#dfc35d]">
                الحقيبة
              </h2>
              <button
                type="button"
                onClick={closeInventory}
                className="cursor-pointer whitespace-nowrap rounded border border-[#354734] bg-[#141e15] px-4 py-2 text-xs font-medium text-[#dad6c5] hover:bg-[#1e2c1f]"
              >
                إغلاق
              </button>
            </div>
            {snap.inventory.length === 0 ? (
              <p className="mt-4 text-sm text-[#8e9b8a]">
                جيوبك فارغة.
              </p>
            ) : (
              <div className="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
                {snap.inventory.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 rounded-md border border-[#2e3d2d] bg-[#101811] p-5"
                  >
                    <h4 className="font-display text-lg font-semibold text-[#dfc35d]">
                      {item.name}
                    </h4>
                    <p className="text-sm text-[#a7a592]">{item.desc}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inspect Overlay */}
        {snap.mode === 'inspect' && snap.inspect && (
          <div className="absolute inset-0 z-35 flex flex-col items-center justify-center bg-[#050805]/92 px-8 text-center">
            <InspectCanvas payload={snap.inspect} />
            <p className="mb-6 max-w-lg text-base leading-relaxed text-[#e2dcc0]">
              {snap.inspect.desc}
            </p>
            <button
              type="button"
              onClick={() => engineRef.current?.closeInspect()}
              className="cursor-pointer rounded border border-[#a63434] bg-[#471c1c] px-5 py-2 text-xs font-medium text-[#f0df7c] hover:bg-[#5c2525]"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* Pause Modal */}
        {snap.mode === 'pause' && !pauseOptionsOpen && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070b08]/88 px-6">
            <div className="w-full max-w-xs rounded-md border border-[#303e2d] bg-[#09100a] p-7">
              <h2 className="font-display mb-5 border-b border-[#2b3a29] pb-3 text-center text-2xl font-semibold text-[#dfc35d]">
                إيقاف مؤقت
              </h2>
              <div className="flex flex-col gap-2">
                {[
                  {
                    label: 'استئناف',
                    action: () => engineRef.current?.resumeGame(),
                  },
                  {
                    label: 'إعادة من آخر نقطة حفظ',
                    action: () => engineRef.current?.restartCheckpoint(),
                  },
                  {
                    label: 'الإعدادات',
                    action: () => setPauseOptionsOpen(true),
                  },
                  {
                    label: 'القائمة الرئيسية',
                    action: () => engineRef.current?.returnToMainMenu(),
                  },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => {
                      engineRef.current?.playClick();
                      btn.action();
                    }}
                    className="w-full cursor-pointer whitespace-nowrap rounded px-4 py-2.5 text-right text-base font-medium text-[#c2c0ae] transition-colors hover:bg-[#912626]/25 hover:text-[#f0df7c]"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Exit Modal */}
        {snap.mode === 'exited' && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#070b08]/95 px-6 text-center">
            <h2 className="font-display mb-3 text-2xl font-semibold text-[#b84040]">
              انتهت الجلسة
            </h2>
            <p className="mb-6 max-w-sm text-sm leading-relaxed text-[#95a08f]">
              تم حفظ الإعدادات والتقدم محلياً. يمكنك إغلاق هذه الصفحة بأمان.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer rounded border border-[#354734] bg-[#141e15] px-5 py-2.5 text-xs font-medium text-[#dad6c5] hover:bg-[#1e2c1f]"
            >
              إعادة تشغيل اللعبة
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
