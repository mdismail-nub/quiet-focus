import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Bell,
  ChevronRight,
  Flame,
  Image as ImageIcon,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  Shield,
  Target,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useFocus } from "@/lib/focus-store";
import { formatClock } from "@/lib/stats";
import { AMBIENT_OPTIONS, clampAmbientVolume } from "@/lib/ambient-controls";
import { clampBackgroundDim } from "@/lib/custom-background-db";
import { useOrientationImmersive } from "@/lib/use-orientation";
import { isCapacitorAndroid } from "@/lib/capacitor-native";
import {
  canPauseSessionFreely,
  canUseEmergencyExit,
  formatLockPolicyLabel,
  hasLiveBlockingCapability,
} from "@/lib/deep-focus";
import { getTimeBasedGreeting, pickCompletionMessage } from "@/lib/widgets";
import { CloudMascot, type CloudExpression } from "@/components/CloudMascot";
import { FirstTimeOnboarding } from "@/components/FirstTimeOnboarding";
import { SplashLaunchGate } from "@/components/SplashLaunchGate";
import { LandscapeFocus } from "@/components/LandscapeFocus";
import { NotificationOnboarding } from "@/components/NotificationOnboarding";
import { CustomBackgroundControls } from "@/components/CustomBackgroundControls";
import { BottomNav, Header, PillButton, Sheet } from "@/components/ui-kit";
import { TimerRing } from "@/components/TimerRing";
import { cn, formatStreakDays, pluralize } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Focus — Make time for what matters" },
      { name: "description", content: "Pick a duration, start the timer and get to work." },
      { property: "og:title", content: "Focus — Make time for what matters" },
      { property: "og:description", content: "Pick a duration, start the timer and get to work." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FocusScreen,
});

const PRESETS = [25, 50, 90];

function FocusScreen() {
  const f = useFocus();
  const { isImmersive, enterImmersive, exitImmersive } = useOrientationImmersive();
  const [customOpen, setCustomOpen] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [emergencySheetOpen, setEmergencySheetOpen] = useState(false);
  const [emergencyHoldPct, setEmergencyHoldPct] = useState(0);
  const [holdingEmergency, setHoldingEmergency] = useState(false);
  const { timer, settings, gamification, analytics, sessions, triggerDeepFocusEmergencyExit } = f;
  const isAndroid = f.ready && (f.isNativeAndroidRuntime || isCapacitorAndroid());
  const deepFocusCapable = hasLiveBlockingCapability(f.deepFocusPermissions);

  useEffect(() => {
    if (!holdingEmergency) {
      setEmergencyHoldPct(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - started) / 5000) * 100));
      setEmergencyHoldPct(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        setHoldingEmergency(false);
        setEmergencySheetOpen(false);
        void triggerDeepFocusEmergencyExit();
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [holdingEmergency, triggerDeepFocusEmergencyExit]);

  if (f.ready && !f.onboardingCompleted) {
    return (
      <SplashLaunchGate>
        <FirstTimeOnboarding />
      </SplashLaunchGate>
    );
  }

  if (isImmersive) {
    return (
      <SplashLaunchGate>
        <LandscapeFocus onExit={exitImmersive} />
      </SplashLaunchGate>
    );
  }

  const hasCustomBg = Boolean(settings.customBackgroundEnabled && f.customBackgroundUrl);

  if (timer.status === "completed") {
    return (
      <SplashLaunchGate>
        <Completed onImmersive={enterImmersive} />
      </SplashLaunchGate>
    );
  }

  const active = timer.status === "running" || timer.status === "paused";
  const total = Math.max(1, timer.minutes * 60000);
  const progress = active ? Math.min(1, Math.max(0, 1 - f.left / total)) : 0;
  const isCustom = !PRESETS.includes(timer.minutes);
  const ambientLabel = AMBIENT_OPTIONS.find((a) => a.id === settings.ambient)?.label ?? "Off";

  const greeting = f.ready ? getTimeBasedGreeting() : "Ready to focus?";
  const hourNow = f.ready ? new Date().getHours() : 12;
  const todayMinutes = analytics.todayMinutes;
  const currentStreak = gamification.streak.currentStreak;
  const mascotExpression: CloudExpression =
    timer.status === "paused"
      ? "sleeping"
      : timer.status === "running"
        ? timer.kind === "break"
          ? "happy"
          : "focused"
        : hourNow >= 22 && todayMinutes === 0
          ? "sleeping"
          : currentStreak > 0 || todayMinutes > 0
            ? "excited"
            : "happy";

  const heading = !active
    ? greeting
    : timer.status === "paused"
      ? "Paused"
      : timer.kind === "break"
        ? "Take a breather"
        : "Stay focused";

  const subheading = active
    ? timer.kind === "break"
      ? `${timer.minutes} minute break`
      : `${timer.minutes} minute session`
    : "Make time for what matters.";

  const recentSessions = sessions.slice(-2).reverse();
  const goalPct =
    settings.dailyGoal > 0
      ? Math.min(100, Math.round((todayMinutes / settings.dailyGoal) * 100))
      : 0;

  const allowEmergencyExit = canUseEmergencyExit(f.deepFocusConfig);

  return (
    <SplashLaunchGate>
      <div
        className={cn(
          "screen-in relative mx-auto flex min-h-dvh w-full flex-col",
          active
            ? "pb-6 md:max-w-lg"
            : "pb-[calc(6.25rem+max(env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px)))] md:max-w-2xl lg:max-w-4xl lg:pb-10",
        )}
      >
        {hasCustomBg && f.customBackgroundUrl && (
          <div
            aria-hidden="true"
            data-testid="custom-focus-background"
            className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          >
            <img src={f.customBackgroundUrl} alt="" className="size-full object-cover" />
            <div
              className="absolute inset-0 backdrop-blur-[1px]"
              style={{
                backgroundColor: `rgba(12, 13, 18, ${clampBackgroundDim(settings.customBackgroundDim)})`,
              }}
            />
          </div>
        )}

        <div className={cn("relative z-10 flex flex-1 flex-col", hasCustomBg && "text-white")}>
          <Header onImmersive={enterImmersive} contrastOverBg={hasCustomBg} />

          <div
            className={cn(
              "flex flex-1 flex-col",
              !active && "lg:my-auto lg:grid lg:grid-cols-12 lg:items-center lg:gap-10",
            )}
          >
            <div className={cn("flex flex-1 flex-col", !active && "lg:col-span-7")}>
              <div className="mt-1 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h1 className="text-[26px] font-semibold tracking-tight">{heading}</h1>
                  <p
                    className={cn(
                      "mt-0.5 text-sm",
                      hasCustomBg ? "text-white/80" : "text-muted-foreground",
                    )}
                  >
                    {subheading}
                  </p>
                </div>
                <CloudMascot expression={mascotExpression} size="sm" />
              </div>

              {/* Optional lightweight session label */}
              <div className="mt-2.5 min-h-7">
                {!active ? (
                  <input
                    type="text"
                    value={timer.label}
                    maxLength={60}
                    aria-label="Session focus task"
                    placeholder="Add a focus task (optional)"
                    onChange={(e) => f.setLabel(e.target.value)}
                    className={cn(
                      "w-full border-b border-transparent bg-transparent py-1 text-sm focus:outline-hidden",
                      hasCustomBg
                        ? "text-white placeholder:text-white/65 focus:border-white/40"
                        : "text-foreground placeholder:text-muted-foreground/70 focus:border-border",
                    )}
                  />
                ) : timer.label.trim() ? (
                  <p
                    className={cn(
                      "truncate py-1 text-sm font-medium",
                      hasCustomBg ? "text-white/90" : "text-foreground/85",
                    )}
                  >
                    {timer.label.trim()}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-1 flex-col justify-center py-4">
                <TimerRing
                  progress={progress}
                  ringFill={hasCustomBg ? "rgba(14, 16, 22, 0.56)" : "var(--color-card)"}
                  trackStroke={hasCustomBg ? "rgba(255, 255, 255, 0.24)" : "var(--color-track)"}
                >
                  <span className="text-[11px] font-semibold tracking-[0.18em] text-primary">
                    {timer.kind === "break" ? "BREAK" : "FOCUS SESSION"}
                  </span>
                  <span
                    className={cn(
                      "mt-2 text-5xl font-bold tracking-tight tabular-nums sm:text-6xl",
                      hasCustomBg && "text-white",
                    )}
                    aria-live="off"
                  >
                    {f.ready ? formatClock(f.left) : "--:--"}
                  </span>
                  <span
                    className={cn(
                      "mt-3 max-w-[180px] truncate text-sm",
                      hasCustomBg ? "text-white/75" : "text-muted-foreground",
                    )}
                  >
                    {timer.kind === "break" ? "Step back and rest." : "One thing at a time."}
                  </span>
                </TimerRing>
              </div>

              {active && (
                <div
                  className={cn(
                    "mb-3 flex flex-wrap items-center justify-center gap-1.5 text-xs",
                    hasCustomBg ? "text-white/80" : "text-muted-foreground",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setAmbientOpen(true)}
                    className={cn(
                      "press flex min-h-9 items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors",
                      hasCustomBg
                        ? "bg-black/30 text-white backdrop-blur-md hover:bg-black/45"
                        : "hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    {settings.ambient === "off" || settings.ambientPaused ? (
                      <VolumeX className="size-3.5" strokeWidth={1.75} />
                    ) : (
                      <Volume2 className="size-3.5 text-primary" strokeWidth={1.75} />
                    )}
                    <span>
                      Sound: {ambientLabel}
                      {settings.ambient !== "off" && settings.ambientPaused ? " (Paused)" : ""}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBgOpen(true)}
                    aria-label="Customize focus background"
                    className={cn(
                      "press flex min-h-9 items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors",
                      hasCustomBg
                        ? "bg-black/30 text-white backdrop-blur-md hover:bg-black/45"
                        : "hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <ImageIcon
                      className={cn("size-3.5", hasCustomBg && "text-primary")}
                      strokeWidth={1.75}
                    />
                    <span>{hasCustomBg ? "Background: On" : "Background"}</span>
                  </button>
                </div>
              )}

              {!active && (
                <div
                  className="mb-4 grid grid-cols-4 gap-2"
                  role="radiogroup"
                  aria-label="Duration"
                >
                  {PRESETS.map((m) => (
                    <Chip
                      key={m}
                      selected={timer.minutes === m}
                      contrastOverBg={hasCustomBg}
                      onClick={() => f.selectMinutes(m)}
                    >
                      {m} min
                    </Chip>
                  ))}
                  <Chip
                    selected={isCustom}
                    contrastOverBg={hasCustomBg}
                    onClick={() => setCustomOpen(true)}
                  >
                    {isCustom ? `${timer.minutes} min` : "Custom"}
                  </Chip>
                </div>
              )}

              <div className="space-y-1 pb-2">
                {timer.status === "idle" && (
                  <PillButton
                    onClick={f.start}
                    className={hasCustomBg ? "!bg-white !text-neutral-950 hover:!bg-white/90" : ""}
                  >
                    Start Focus
                  </PillButton>
                )}
                {timer.status === "running" &&
                  (canPauseSessionFreely({
                    config: f.deepFocusConfig,
                    timerKind: timer.kind,
                    isAndroid,
                    permissions: f.deepFocusPermissions,
                  }) ? (
                    <PillButton
                      onClick={f.pause}
                      className={
                        hasCustomBg ? "!bg-white !text-neutral-950 hover:!bg-white/90" : ""
                      }
                    >
                      Pause
                    </PillButton>
                  ) : (
                    <div
                      className={cn(
                        "flex h-14 w-full items-center justify-center gap-2 rounded-full border text-sm font-semibold",
                        hasCustomBg
                          ? "border-white/25 bg-black/40 text-white backdrop-blur-md"
                          : "border-primary/30 bg-primary-soft text-foreground",
                      )}
                    >
                      <Lock className="size-4 text-primary" />
                      <span>Strict Deep Focus Active</span>
                    </div>
                  ))}
                {timer.status === "paused" && (
                  <PillButton
                    onClick={f.resume}
                    className={hasCustomBg ? "!bg-white !text-neutral-950 hover:!bg-white/90" : ""}
                  >
                    Resume
                  </PillButton>
                )}
                {active &&
                  (f.deepFocusStrictLockActive ? (
                    allowEmergencyExit ? (
                      <div className="pt-1">
                        <PillButton
                          variant="ghost"
                          onClick={() => setEmergencySheetOpen(true)}
                          className={
                            hasCustomBg ? "!text-white/85 hover:!bg-white/10 hover:!text-white" : ""
                          }
                        >
                          Emergency exit
                        </PillButton>
                      </div>
                    ) : (
                      <p
                        className={cn(
                          "pt-2 text-center text-xs font-medium",
                          hasCustomBg ? "text-white/75" : "text-muted-foreground",
                        )}
                      >
                        Locked until timer completes
                      </p>
                    )
                  ) : (
                    <div className="grid grid-cols-2">
                      <PillButton
                        variant="ghost"
                        onClick={f.reset}
                        className={
                          hasCustomBg ? "!text-white/85 hover:!bg-white/10 hover:!text-white" : ""
                        }
                      >
                        Reset
                      </PillButton>
                      <PillButton
                        variant="ghost"
                        onClick={() => {
                          if (timer.kind === "break") {
                            f.end();
                          } else {
                            setConfirmEnd(true);
                          }
                        }}
                        className={
                          hasCustomBg ? "!text-white/85 hover:!bg-white/10 hover:!text-white" : ""
                        }
                      >
                        {timer.kind === "break" ? "Skip break" : "End session"}
                      </PillButton>
                    </div>
                  ))}
              </div>
            </div>

            {!active && (
              <div className="mt-3 flex flex-col gap-3 lg:col-span-5 lg:mt-0">
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs",
                    hasCustomBg
                      ? "border-white/20 bg-black/30 text-white backdrop-blur-md"
                      : "border-border bg-card/85 text-foreground",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Target className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate font-medium">
                      Today: <strong className="tabular-nums">{todayMinutes}m</strong>
                      {settings.dailyGoal > 0 ? (
                        <span
                          className={cn(
                            "ml-0.5 tabular-nums",
                            hasCustomBg ? "text-white/70" : "text-muted-foreground",
                          )}
                        >
                          / {settings.dailyGoal}m ({goalPct}%)
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold",
                      hasCustomBg ? "bg-white/15 text-white" : "bg-primary-soft text-foreground",
                    )}
                  >
                    <Flame className="size-3 text-primary" />
                    {formatStreakDays(currentStreak)}
                  </span>
                </div>

                <div
                  className={cn(
                    "flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-xs lg:flex-col lg:items-stretch lg:gap-1 lg:p-3",
                    hasCustomBg
                      ? "border-white/20 bg-black/30 text-white/85 backdrop-blur-md"
                      : "border-border bg-card/85 text-muted-foreground",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setAmbientOpen(true)}
                    className={cn(
                      "press flex min-h-9 items-center gap-2 rounded-xl px-2.5 py-1.5 transition-colors lg:justify-between",
                      hasCustomBg
                        ? "hover:bg-white/10 hover:text-white"
                        : "hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      {settings.ambient === "off" || settings.ambientPaused ? (
                        <VolumeX className="size-3.5" strokeWidth={1.75} />
                      ) : (
                        <Volume2 className="size-3.5 text-primary" strokeWidth={1.75} />
                      )}
                      <span>
                        Sound: {ambientLabel}
                        {settings.ambient !== "off" && settings.ambientPaused ? " (Paused)" : ""}
                      </span>
                    </span>
                    <ChevronRight className="hidden size-3.5 lg:block" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setBgOpen(true)}
                    aria-label="Customize focus background"
                    className={cn(
                      "press flex min-h-9 items-center gap-2 rounded-xl px-2.5 py-1.5 transition-colors lg:justify-between",
                      hasCustomBg
                        ? "hover:bg-white/10 hover:text-white"
                        : "hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <ImageIcon
                        className={cn("size-3.5", hasCustomBg && "text-primary")}
                        strokeWidth={1.75}
                      />
                      <span>{hasCustomBg ? "Background: On" : "Background"}</span>
                    </span>
                    <ChevronRight className="hidden size-3.5 lg:block" />
                  </button>

                  <Link
                    to="/deep-focus"
                    aria-label="Configure Deep Focus app blocking"
                    className={cn(
                      "press flex min-h-9 items-center gap-2 rounded-xl px-2.5 py-1.5 transition-colors lg:justify-between",
                      hasCustomBg
                        ? "hover:bg-white/10 hover:text-white"
                        : "hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Shield
                        className={cn(
                          "size-3.5",
                          f.ready && f.deepFocusConfig.enabled ? "text-primary" : "",
                        )}
                        strokeWidth={1.75}
                      />
                      <span>
                        {!f.ready || !f.deepFocusConfig.enabled
                          ? "Deep Focus: Off"
                          : isAndroid && !deepFocusCapable
                            ? "Deep Focus: Setup needed"
                            : isAndroid && f.deepFocusBlockingNow
                              ? `Deep Focus: Active · ${pluralize(f.deepFocusConfig.selectedPackages.length, "app")}`
                              : `Deep Focus: ${pluralize(f.deepFocusConfig.selectedPackages.length, "app")} · ${formatLockPolicyLabel(f.deepFocusConfig.lockPolicy).replace(" Mode", "")}`}
                      </span>
                    </span>
                    <ChevronRight className="hidden size-3.5 lg:block" />
                  </Link>

                  {settings.pomodoro && (
                    <span
                      className={cn(
                        "rounded-xl px-2.5 py-1.5 text-center lg:text-left",
                        hasCustomBg ? "bg-white/10 text-white/85" : "bg-secondary/50",
                      )}
                    >
                      Pomodoro: {settings.breakMinutes}m break after focus
                    </span>
                  )}
                </div>

                {recentSessions.length > 0 && (
                  <Link
                    to="/progress"
                    className={cn(
                      "flex items-center justify-between rounded-2xl border px-4 py-3 text-xs transition-colors",
                      hasCustomBg
                        ? "border-white/20 bg-black/30 text-white/85 backdrop-blur-md hover:bg-black/40"
                        : "border-border bg-card/75 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span className="truncate">
                      Recent:{" "}
                      {recentSessions
                        .map((s) => `${s.minutes}m${s.label ? ` · ${s.label}` : ""}`)
                        .join("  •  ")}
                    </span>
                    <ChevronRight className="size-3.5 shrink-0" />
                  </Link>
                )}
              </div>
            )}
          </div>

          {!active && <BottomNav />}
        </div>

        <CustomSheet open={customOpen} onClose={() => setCustomOpen(false)} />
        <AmbientSheet open={ambientOpen} onClose={() => setAmbientOpen(false)} />
        <BackgroundSheet open={bgOpen} onClose={() => setBgOpen(false)} />
        <Sheet
          open={confirmEnd}
          onClose={() => setConfirmEnd(false)}
          ariaLabel="End session confirmation"
        >
          <h2 className="text-xl font-semibold">End this session?</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Your progress on this session won&apos;t be saved.
          </p>
          <div className="mt-6 space-y-2">
            <PillButton
              onClick={() => {
                f.end();
                setConfirmEnd(false);
              }}
            >
              End session
            </PillButton>
            <PillButton variant="ghost" onClick={() => setConfirmEnd(false)}>
              Keep focusing
            </PillButton>
          </div>
        </Sheet>
        <Sheet
          open={emergencySheetOpen}
          onClose={() => {
            setHoldingEmergency(false);
            setEmergencySheetOpen(false);
          }}
          ariaLabel="Strict mode emergency exit"
        >
          <h2 className="text-xl font-semibold">Strict Mode Emergency Exit</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Phone calls, Emergency Dialer, and Android Settings are never blocked. If you have an
            urgent reason to end this Strict session early, press and hold below for 5 seconds.
          </p>
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-track">
            <div
              className="h-full rounded-full bg-primary transition-all duration-75"
              style={{ width: `${emergencyHoldPct}%` }}
            />
          </div>
          <div className="mt-5 space-y-2">
            <button
              type="button"
              onPointerDown={() => setHoldingEmergency(true)}
              onPointerUp={() => setHoldingEmergency(false)}
              onPointerLeave={() => setHoldingEmergency(false)}
              onPointerCancel={() => setHoldingEmergency(false)}
              className="press h-14 w-full rounded-full bg-coral text-[15px] font-semibold text-primary-foreground select-none"
            >
              {holdingEmergency
                ? `Hold to unlock (${Math.max(1, Math.ceil((100 - emergencyHoldPct) / 20))}s)...`
                : "Hold 5s for Emergency Exit"}
            </button>
            <PillButton
              variant="ghost"
              onClick={() => {
                setHoldingEmergency(false);
                setEmergencySheetOpen(false);
              }}
            >
              Keep focusing
            </PillButton>
          </div>
        </Sheet>
      </div>
    </SplashLaunchGate>
  );
}

function Chip({
  selected,
  contrastOverBg,
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  selected: boolean;
  contrastOverBg?: boolean;
}) {
  return (
    <button
      role="radio"
      aria-checked={selected}
      {...p}
      className={cn(
        "press h-11 rounded-full border px-1 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm",
        contrastOverBg
          ? selected
            ? "border-primary bg-primary text-white shadow-xs"
            : "border-white/25 bg-black/35 text-white/85 backdrop-blur-md hover:bg-black/50"
          : selected
            ? "border-primary bg-primary-soft text-foreground"
            : "border-border bg-card text-muted-foreground",
      )}
    />
  );
}

export function CustomSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const f = useFocus();
  const clamp = (v: number) => Math.min(240, Math.max(1, Math.round(v)));
  const [m, setM] = useState(f.settings.customMinutes);
  const [draft, setDraft] = useState(String(f.settings.customMinutes));

  useEffect(() => {
    if (open) {
      const clamped = clamp(f.settings.customMinutes);
      setM(clamped);
      setDraft(String(clamped));
    }
  }, [open, f.settings.customMinutes]);

  const applyStep = (delta: number) => {
    const next = clamp(m + delta);
    setM(next);
    setDraft(String(next));
  };

  const commitDraft = () => {
    const parsed = Number(draft);
    const next = Number.isFinite(parsed) && draft.trim() !== "" ? clamp(parsed) : m;
    setM(next);
    setDraft(String(next));
    return next;
  };

  return (
    <Sheet open={open} onClose={onClose} ariaLabel="Custom duration">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Custom duration</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close custom duration"
          className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="my-8 flex items-center justify-center gap-6">
        <button
          type="button"
          aria-label="Less"
          className="press flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border p-3"
          onClick={() => applyStep(-5)}
        >
          <Minus className="size-5" />
        </button>
        <label className="flex items-baseline gap-1">
          <input
            aria-label="Minutes"
            type="number"
            inputMode="numeric"
            min={1}
            max={240}
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              if (val.trim() !== "") {
                const parsed = Number(val);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  setM(clamp(parsed));
                }
              }
            }}
            onBlur={commitDraft}
            className="w-24 bg-transparent text-center text-5xl font-bold tabular-nums outline-hidden"
          />
          <span className="text-muted-foreground">min</span>
        </label>
        <button
          type="button"
          aria-label="More"
          className="press flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border p-3"
          onClick={() => applyStep(5)}
        >
          <Plus className="size-5" />
        </button>
      </div>
      <PillButton
        onClick={() => {
          const finalMinutes = commitDraft();
          f.setSettings({ customMinutes: finalMinutes });
          f.selectMinutes(finalMinutes);
          onClose();
        }}
      >
        Set {m} minutes
      </PillButton>
    </Sheet>
  );
}

function AmbientSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const f = useFocus();
  const vol = clampAmbientVolume(f.settings.ambientVolume);

  return (
    <Sheet open={open} onClose={onClose} ariaLabel="Ambient sound">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Ambient sound</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close ambient sound"
          className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Plays quietly during focus sessions.</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {AMBIENT_OPTIONS.map((opt) => {
          const selected = f.settings.ambient === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                f.setSettings({ ambient: opt.id, ambientPaused: false });
              }}
              className={cn(
                "press min-h-12 rounded-2xl border px-4 text-left text-sm font-medium transition-colors",
                selected
                  ? "border-primary bg-primary-soft text-foreground"
                  : "border-border bg-secondary/50 text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {f.settings.ambient !== "off" && (
        <div className="mt-5 space-y-4 rounded-2xl border border-border bg-secondary/40 p-4">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Sound volume</span>
              <span className="font-semibold tabular-nums">{Math.round(vol * 100)}%</span>
            </div>
            <input
              type="range"
              aria-label="Ambient sound volume"
              min={0.05}
              max={1}
              step={0.05}
              value={vol}
              onChange={(e) =>
                f.setSettings({ ambientVolume: clampAmbientVolume(Number(e.target.value)) })
              }
              className="mt-2 h-2 w-full cursor-pointer accent-primary"
            />
          </div>

          <button
            type="button"
            onClick={() => f.setSettings({ ambientPaused: !f.settings.ambientPaused })}
            className="press flex min-h-10 w-full items-center justify-center gap-2 rounded-full border border-border bg-card text-xs font-semibold text-foreground"
          >
            {f.settings.ambientPaused ? (
              <>
                <Play className="size-3.5 fill-current text-primary" />
                Resume soundscape
              </>
            ) : (
              <>
                <Pause className="size-3.5 text-primary" />
                Pause soundscape
              </>
            )}
          </button>
        </div>
      )}

      <div className="mt-5">
        <PillButton variant="outline" onClick={onClose}>
          Done
        </PillButton>
      </div>
    </Sheet>
  );
}

function BackgroundSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} ariaLabel="Focus timer background">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">Focus background</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Upload your own photo or artwork to appear behind the timer.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close background settings"
          className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-5">
        <CustomBackgroundControls compact />
      </div>

      <div className="mt-5">
        <PillButton variant="outline" onClick={onClose}>
          Done
        </PillButton>
      </div>
    </Sheet>
  );
}

function Completed({ onImmersive }: { onImmersive: () => void }) {
  const f = useFocus();
  const { settings, timer, gamification, notificationPrefs, notificationPermission, sessions } = f;
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const hasCustomBg = Boolean(settings.customBackgroundEnabled && f.customBackgroundUrl);
  const showBreakOffer = settings.pomodoro || notificationPrefs.breakReminders;
  const showOnboardingCard =
    !notificationPrefs.enabled &&
    !notificationPrefs.onboardingCompleted &&
    !notificationPrefs.onboardingDismissed &&
    notificationPermission === "default";
  const celebrationCopy = pickCompletionMessage(sessions.length);

  return (
    <div className="screen-in relative mx-auto flex min-h-dvh w-full flex-col md:max-w-lg">
      {hasCustomBg && f.customBackgroundUrl && (
        <div
          aria-hidden="true"
          data-testid="custom-focus-background"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <img src={f.customBackgroundUrl} alt="" className="size-full object-cover" />
          <div
            className="absolute inset-0 backdrop-blur-[1px]"
            style={{
              backgroundColor: `rgba(12, 13, 18, ${clampBackgroundDim(settings.customBackgroundDim)})`,
            }}
          />
        </div>
      )}

      <div className={cn("relative z-10 flex flex-1 flex-col", hasCustomBg && "text-white")}>
        <Header onImmersive={onImmersive} contrastOverBg={hasCustomBg} />
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="relative flex size-32 items-center justify-center rounded-full bg-primary-soft/75">
            <CloudMascot expression="celebrating" size="lg" />
          </div>
          <h1 className="mt-6 text-[30px] font-bold tracking-tight">Session completed!</h1>
          <p
            className={cn("mt-2 max-w-xs", hasCustomBg ? "text-white/80" : "text-muted-foreground")}
          >
            {celebrationCopy}
          </p>
          <p
            className={cn("mt-5 text-sm", hasCustomBg ? "text-white/80" : "text-muted-foreground")}
          >
            Focused for{" "}
            <span className={cn("font-semibold", hasCustomBg ? "text-white" : "text-foreground")}>
              {timer.minutes} min
            </span>
            {timer.label.trim() ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className={hasCustomBg ? "text-white" : "text-foreground"}>
                  {timer.label.trim()}
                </span>
              </>
            ) : null}
          </p>
          <p className="mt-2 rounded-full bg-primary-soft px-3.5 py-1 text-xs font-semibold text-primary">
            +{timer.minutes} XP · Level {gamification.levelInfo.level}{" "}
            {gamification.levelInfo.title}
          </p>

          {showOnboardingCard && (
            <div className="mt-6 w-full rounded-[22px] border border-border bg-card p-4 text-left text-foreground">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Bell className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <p className="text-sm font-semibold">Want gentle focus reminders?</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Get break nudges and warm daily check-ins on your schedule.
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOnboardingOpen(true)}
                  className="press min-h-9 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
                >
                  Set up reminders
                </button>
                <button
                  type="button"
                  onClick={() => f.setNotificationPrefs({ onboardingDismissed: true })}
                  className="press min-h-9 rounded-full px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  No thanks
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="space-y-1.5 pb-6">
          {showBreakOffer && (
            <PillButton
              onClick={f.startBreak}
              className={hasCustomBg ? "!bg-white !text-neutral-950 hover:!bg-white/90" : ""}
            >
              Start {settings.breakMinutes} min break
            </PillButton>
          )}
          <PillButton
            variant={showBreakOffer ? "outline" : "primary"}
            onClick={() => {
              f.dismiss();
              f.start();
            }}
            className={
              hasCustomBg && !showBreakOffer ? "!bg-white !text-neutral-950 hover:!bg-white/90" : ""
            }
          >
            Start another session
          </PillButton>
          <PillButton
            variant="ghost"
            onClick={f.dismiss}
            className={hasCustomBg ? "!text-white/85 hover:!bg-white/10 hover:!text-white" : ""}
          >
            Back to home
          </PillButton>
        </div>
      </div>
      <NotificationOnboarding open={onboardingOpen} onClose={() => setOnboardingOpen(false)} />
    </div>
  );
}
