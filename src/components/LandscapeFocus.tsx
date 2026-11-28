import { useEffect, useRef, useState } from "react";
import {
  Check,
  CloudOff,
  Image as ImageIcon,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useFocus } from "@/lib/focus-store";
import { formatClock } from "@/lib/stats";
import { AMBIENT_OPTIONS, clampAmbientVolume } from "@/lib/ambient-controls";
import { clampBackgroundDim } from "@/lib/custom-background-db";
import {
  isFullscreenActive,
  isFullscreenSupported,
  onFullscreenChange,
  toggleFullscreen,
} from "@/lib/fullscreen";
import { CloudMascot } from "@/components/CloudMascot";
import { CustomBackgroundControls } from "@/components/CustomBackgroundControls";
import { cn } from "@/lib/utils";

const PRESETS = [25, 50, 90];

export function LandscapeFocus({ onExit }: { onExit: () => void }) {
  const f = useFocus();
  const { timer, settings, notificationPrefs } = f;
  const [fsSupported, setFsSupported] = useState(false);
  const [fsActive, setFsActive] = useState(false);
  const [chromeActive, setChromeActive] = useState(true);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasCustomBg = Boolean(settings.customBackgroundEnabled && f.customBackgroundUrl);
  const showBreakOffer = settings.pomodoro || notificationPrefs.breakReminders;

  const active = timer.status === "running" || timer.status === "paused";
  const isRunning = timer.status === "running";
  const total = Math.max(1, timer.minutes * 60000);
  const progress = active
    ? Math.min(1, Math.max(0, 1 - f.left / total))
    : timer.status === "completed"
      ? 1
      : 0;

  useEffect(() => {
    setFsSupported(isFullscreenSupported());
    setFsActive(isFullscreenActive());
    return onFullscreenChange((val) => setFsActive(val));
  }, []);

  useEffect(() => {
    if (!ambientOpen && !bgOpen && !confirmEnd) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAmbientOpen(false);
        setBgOpen(false);
        setConfirmEnd(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ambientOpen, bgOpen, confirmEnd]);

  useEffect(() => {
    if (!isRunning || ambientOpen || bgOpen || confirmEnd) {
      setChromeActive(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      return;
    }

    const wakeChrome = () => {
      setChromeActive(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => setChromeActive(false), 3500);
    };

    wakeChrome();
    window.addEventListener("pointermove", wakeChrome, { passive: true });
    window.addEventListener("touchstart", wakeChrome, { passive: true });
    window.addEventListener("keydown", wakeChrome);

    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      window.removeEventListener("pointermove", wakeChrome);
      window.removeEventListener("touchstart", wakeChrome);
      window.removeEventListener("keydown", wakeChrome);
    };
  }, [isRunning, ambientOpen, bgOpen, confirmEnd]);

  const themeClass = hasCustomBg ? "landscape-custom-bg" : `landscape-${settings.landscapeTheme}`;
  const chromeOpacity =
    isRunning && !chromeActive
      ? "opacity-45 hover:opacity-100 focus-within:opacity-100"
      : "opacity-100";

  const taskText = timer.label.trim() || (timer.kind === "break" ? "Break" : "Focus session");
  const statusDetail =
    timer.status === "paused"
      ? "Paused"
      : timer.kind === "break"
        ? `${timer.minutes} min break`
        : `${timer.minutes} min`;

  const ambientLabel = AMBIENT_OPTIONS.find((a) => a.id === settings.ambient)?.label ?? "Off";
  const ambientVol = clampAmbientVolume(settings.ambientVolume);

  return (
    <div
      className={cn(
        "landscape-in landscape-stage fixed inset-0 z-40 flex h-dvh w-screen flex-col justify-between overflow-hidden select-none",
        "pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]",
        "pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]",
        "sm:px-10 sm:py-7",
        themeClass,
      )}
      onPointerDown={() => setChromeActive(true)}
    >
      {hasCustomBg && f.customBackgroundUrl && (
        <div
          aria-hidden="true"
          data-testid="landscape-custom-background"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <img src={f.customBackgroundUrl} alt="" className="size-full object-cover" />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: `rgba(12, 13, 18, ${clampBackgroundDim(settings.customBackgroundDim)})`,
            }}
          />
        </div>
      )}

      {/* Top discreet bar */}
      <header
        className={cn(
          "motion-safe-transition relative z-10 flex items-center justify-between gap-4 transition-opacity duration-500",
          chromeOpacity,
        )}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
          <CloudMascot
            expression={
              timer.status === "completed"
                ? "celebrating"
                : timer.status === "paused"
                  ? "sleeping"
                  : isRunning
                    ? timer.kind === "break"
                      ? "happy"
                      : "focused"
                    : "happy"
            }
            size="xs"
            animated={false}
          />
          <span className="truncate font-medium text-[var(--lf-fg)]">{taskText}</span>
          <span aria-hidden="true" className="text-[var(--lf-muted)]">
            ·
          </span>
          <span className="shrink-0 whitespace-nowrap text-[var(--lf-muted)]">{statusDetail}</span>
          {(!f.serverOnline || f.pendingCount > 0) && (
            <span
              title="Sessions are saved locally and sync automatically when online"
              className="hidden items-center gap-1 rounded-full bg-[var(--lf-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--lf-muted)] sm:inline-flex"
            >
              <CloudOff className="size-3" />
              {!f.serverOnline ? "Offline" : `${f.pendingCount} queued`}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAmbientOpen(false);
              setBgOpen((v) => !v);
            }}
            aria-label="Customize landscape background"
            className="press flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--lf-muted)] transition-colors hover:bg-[var(--lf-surface)] hover:text-[var(--lf-fg)]"
          >
            <ImageIcon
              className={cn("size-4", hasCustomBg && "text-[var(--lf-accent)]")}
              strokeWidth={1.75}
            />
            <span className="hidden whitespace-nowrap sm:inline">
              {hasCustomBg ? "Custom bg" : "Background"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBgOpen(false);
              setAmbientOpen((v) => !v);
            }}
            aria-label={`Ambient sound: ${ambientLabel}`}
            className="press flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--lf-muted)] transition-colors hover:bg-[var(--lf-surface)] hover:text-[var(--lf-fg)]"
          >
            {settings.ambient === "off" ? (
              <VolumeX className="size-4" strokeWidth={1.75} />
            ) : (
              <Volume2 className="size-4 text-[var(--lf-accent)]" strokeWidth={1.75} />
            )}
            <span className="hidden whitespace-nowrap sm:inline">{ambientLabel}</span>
          </button>

          {fsSupported && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={fsActive ? "Exit full screen" : "Enter full screen"}
              className="press flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--lf-muted)] transition-colors hover:bg-[var(--lf-surface)] hover:text-[var(--lf-fg)]"
            >
              {fsActive ? (
                <Minimize className="size-4" strokeWidth={1.75} />
              ) : (
                <Maximize className="size-4" strokeWidth={1.75} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            aria-label="Exit landscape mode"
            className="press flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--lf-muted)] transition-colors hover:bg-[var(--lf-surface)] hover:text-[var(--lf-fg)]"
          >
            <X className="size-4" strokeWidth={1.75} />
            <span className="hidden whitespace-nowrap sm:inline">Exit</span>
          </button>
        </div>
      </header>

      {/* Center focal stage */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 text-center">
        {timer.status === "completed" ? (
          <div className="flex flex-col items-center">
            <div className="relative flex size-20 items-center justify-center sm:size-24">
              <span className="done-pulse absolute inset-0 rounded-full bg-[var(--lf-surface-strong)]" />
              <span className="done-pop relative flex size-16 items-center justify-center rounded-full bg-[var(--lf-accent)] text-[var(--lf-pill-fg)] sm:size-20">
                <Check className="size-8" strokeWidth={2.5} />
              </span>
            </div>
            <h1 className="mt-5 text-2xl font-bold tracking-tight text-balance sm:text-4xl">
              Session completed!
            </h1>
            <p className="mt-2 text-sm text-[var(--lf-muted)] sm:text-base">
              Focused for {timer.minutes} min
              {timer.label.trim() ? ` · ${timer.label.trim()}` : ""}
            </p>
            <p className="mt-2 rounded-full bg-[var(--lf-surface)] px-3 py-1 text-xs font-medium text-[var(--lf-accent)]">
              +{timer.minutes} XP ·{" "}
              {f.serverOnline ? "Saved & queued for sync" : "Saved locally offline"}
            </p>
          </div>
        ) : (
          <div className="flex w-full flex-col items-center">
            <span className="mb-2 text-[11px] font-semibold tracking-[0.2em] uppercase text-[var(--lf-muted)] sm:mb-3 sm:text-xs">
              {timer.kind === "break" ? "Break" : timer.status === "paused" ? "Paused" : "Focus"}
            </span>

            <div
              className="text-[clamp(3.75rem,min(20vw,34dvh),11rem)] leading-none font-bold tracking-[-0.04em] text-[var(--lf-fg)] tabular-nums"
              aria-live="off"
            >
              {f.ready ? formatClock(f.left) : "--:--"}
            </div>

            {/* Subtle horizon progress indicator */}
            <div
              role="progressbar"
              aria-label="Session progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              className="mt-4 h-[3px] w-full max-w-[min(26rem,62vw)] overflow-hidden rounded-full bg-[var(--lf-track)] sm:mt-6"
            >
              <div
                className="motion-safe-transition h-full w-full origin-left rounded-full bg-[var(--lf-accent)] transition-transform duration-300 ease-linear"
                style={{ transform: `scaleX(${progress})` }}
              />
            </div>
          </div>
        )}
      </main>

      {/* Bottom discreet controls */}
      <footer
        className={cn(
          "motion-safe-transition relative z-10 flex min-h-12 items-center justify-center transition-opacity duration-500",
          chromeOpacity,
        )}
      >
        {timer.status === "completed" ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {showBreakOffer && (
              <button
                type="button"
                onClick={f.startBreak}
                className="press min-h-11 rounded-full bg-[var(--lf-pill-bg)] px-6 text-sm font-semibold whitespace-nowrap text-[var(--lf-pill-fg)]"
              >
                Start {settings.breakMinutes} min break
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                f.dismiss();
                f.start();
              }}
              className={cn(
                "press min-h-11 rounded-full px-6 text-sm font-semibold whitespace-nowrap",
                showBreakOffer
                  ? "bg-[var(--lf-surface)] text-[var(--lf-fg)] hover:bg-[var(--lf-surface-strong)]"
                  : "bg-[var(--lf-pill-bg)] text-[var(--lf-pill-fg)]",
              )}
            >
              Start another
            </button>
            <button
              type="button"
              onClick={() => {
                f.dismiss();
                onExit();
              }}
              className="press min-h-11 rounded-full px-5 text-sm font-medium whitespace-nowrap text-[var(--lf-muted)] hover:text-[var(--lf-fg)]"
            >
              Exit
            </button>
          </div>
        ) : timer.status === "idle" ? (
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5">
            <div
              className="flex items-center gap-1 rounded-full bg-[var(--lf-surface)] p-1"
              role="radiogroup"
              aria-label="Duration"
            >
              {PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={timer.minutes === m}
                  onClick={() => f.selectMinutes(m)}
                  className={cn(
                    "press min-h-9 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm",
                    timer.minutes === m
                      ? "bg-[var(--lf-pill-bg)] text-[var(--lf-pill-fg)]"
                      : "text-[var(--lf-muted)] hover:text-[var(--lf-fg)]",
                  )}
                >
                  {m}m
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={f.start}
              className="press flex min-h-11 items-center gap-2 rounded-full bg-[var(--lf-pill-bg)] px-6 text-sm font-semibold whitespace-nowrap text-[var(--lf-pill-fg)]"
            >
              <Play className="size-4 fill-current" />
              Start
            </button>
          </div>
        ) : confirmEnd ? (
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--lf-muted)] sm:text-sm">
              End session without saving?
            </span>
            <button
              type="button"
              onClick={() => {
                f.end();
                setConfirmEnd(false);
              }}
              className="press min-h-11 rounded-full bg-[var(--lf-pill-bg)] px-5 text-xs font-semibold whitespace-nowrap text-[var(--lf-pill-fg)] sm:text-sm"
            >
              End session
            </button>
            <button
              type="button"
              onClick={() => setConfirmEnd(false)}
              className="press min-h-11 rounded-full px-4 text-xs font-medium whitespace-nowrap text-[var(--lf-muted)] hover:text-[var(--lf-fg)] sm:text-sm"
            >
              Keep going
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3">
            {isRunning ? (
              <button
                type="button"
                onClick={f.pause}
                className="press flex min-h-11 items-center gap-2 rounded-full bg-[var(--lf-surface)] px-5 text-sm font-medium whitespace-nowrap text-[var(--lf-fg)] transition-colors hover:bg-[var(--lf-surface-strong)]"
              >
                <Pause className="size-4" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={f.resume}
                className="press flex min-h-11 items-center gap-2 rounded-full bg-[var(--lf-pill-bg)] px-6 text-sm font-semibold whitespace-nowrap text-[var(--lf-pill-fg)]"
              >
                <Play className="size-4 fill-current" />
                Resume
              </button>
            )}

            <button
              type="button"
              onClick={f.reset}
              aria-label="Reset timer"
              className="press flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium whitespace-nowrap text-[var(--lf-muted)] transition-colors hover:bg-[var(--lf-surface)] hover:text-[var(--lf-fg)]"
            >
              <RotateCcw className="size-4" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (timer.kind === "break") {
                  f.end();
                } else {
                  setConfirmEnd(true);
                }
              }}
              className="press min-h-11 rounded-full px-4 text-sm font-medium whitespace-nowrap text-[var(--lf-muted)] transition-colors hover:bg-[var(--lf-surface)] hover:text-[var(--lf-fg)]"
            >
              {timer.kind === "break" ? "Skip break" : "End"}
            </button>
          </div>
        )}
      </footer>

      {/* Discreet themed ambient sound picker overlay */}
      {ambientOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4"
          onClick={() => setAmbientOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ambient sound"
            onClick={(e) => e.stopPropagation()}
            className="screen-in w-full max-w-sm rounded-3xl border border-[var(--lf-border)] bg-[var(--lf-sheet)] p-5 text-[var(--lf-fg)] shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Ambient sound</h2>
              <button
                type="button"
                onClick={() => setAmbientOpen(false)}
                aria-label="Close ambient sound menu"
                className="press flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--lf-muted)] hover:bg-[var(--lf-surface)]"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {AMBIENT_OPTIONS.map((opt) => {
                const selected = settings.ambient === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      f.setSettings({ ambient: opt.id, ambientPaused: false });
                    }}
                    className={cn(
                      "press min-h-11 rounded-2xl px-4 text-left text-sm font-medium transition-colors",
                      selected
                        ? "bg-[var(--lf-pill-bg)] text-[var(--lf-pill-fg)]"
                        : "bg-[var(--lf-surface)] text-[var(--lf-fg)] hover:bg-[var(--lf-surface-strong)]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {settings.ambient !== "off" && (
              <div className="mt-4 space-y-3 rounded-2xl border border-[var(--lf-border)] bg-[var(--lf-surface)] p-3.5">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--lf-muted)]">Volume</span>
                    <span className="font-semibold tabular-nums">
                      {Math.round(ambientVol * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Ambient sound volume"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={ambientVol}
                    onChange={(e) =>
                      f.setSettings({ ambientVolume: clampAmbientVolume(Number(e.target.value)) })
                    }
                    className="mt-1.5 h-2 w-full cursor-pointer accent-primary"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => f.setSettings({ ambientPaused: !settings.ambientPaused })}
                  className="press flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--lf-pill-bg)] text-xs font-semibold text-[var(--lf-pill-fg)]"
                >
                  {settings.ambientPaused ? (
                    <>
                      <Play className="size-3.5 fill-current" />
                      Resume soundscape
                    </>
                  ) : (
                    <>
                      <Pause className="size-3.5" />
                      Pause soundscape
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Discreet custom background picker overlay */}
      {bgOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onClick={() => setBgOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Focus background"
            onClick={(e) => e.stopPropagation()}
            className="screen-in max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-border bg-card p-5 text-foreground shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Focus background</h2>
              <button
                type="button"
                onClick={() => setBgOpen(false)}
                aria-label="Close background menu"
                className="press flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-3">
              <CustomBackgroundControls compact />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
