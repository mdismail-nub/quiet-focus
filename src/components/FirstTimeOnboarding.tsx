import { useState } from "react";
import { ArrowLeft, ArrowRight, Bell, Check, Moon, Smartphone, Sun } from "lucide-react";
import { useFocus, type Theme } from "@/lib/focus-store";
import { CloudMascot } from "@/components/CloudMascot";
import { LogoMark, PillButton } from "@/components/ui-kit";
import { cn } from "@/lib/utils";

const GOAL_PRESETS = [
  { minutes: 60, label: "1 hour", hint: "Light & steady" },
  { minutes: 120, label: "2 hours", hint: "Balanced daily focus" },
  { minutes: 180, label: "3 hours", hint: "Deep progress" },
  { minutes: 240, label: "4 hours", hint: "Ambitious flow" },
] as const;

const THEME_OPTIONS: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Smartphone },
];

export function FirstTimeOnboarding({ onFinish }: { onFinish?: () => void }) {
  const f = useFocus();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [customGoalMode, setCustomGoalMode] = useState(
    () => ![60, 120, 180, 240].includes(f.settings.dailyGoal) && f.settings.dailyGoal > 0,
  );
  const [customGoalInput, setCustomGoalInput] = useState(() =>
    f.settings.dailyGoal > 0 ? String(f.settings.dailyGoal) : "90",
  );
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string | null>(null);

  const finish = () => {
    if (onFinish) {
      onFinish();
    } else {
      f.completeOnboarding();
    }
  };

  const selectGoalPreset = (minutes: number) => {
    setCustomGoalMode(false);
    f.setSettings({ dailyGoal: minutes });
  };

  const applyCustomGoal = (raw: string) => {
    setCustomGoalInput(raw);
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 10) {
      f.setSettings({ dailyGoal: Math.min(600, Math.max(10, Math.round(parsed))) });
    }
  };

  const handleEnableNotifications = async () => {
    setNotifBusy(true);
    setNotifStatus(null);
    try {
      const res = await f.enableCompanionNotifications({
        dailyMotivation: true,
        sessionCompletion: true,
        breakReminders: true,
      });
      if (res.ok) {
        setNotifStatus("Daily reminders and completion pings are active.");
      } else {
        setNotifStatus(
          res.error ?? "No problem — you can always enable reminders later in Settings.",
        );
      }
    } finally {
      setNotifBusy(false);
    }
  };

  return (
    <div
      data-testid="first-time-onboarding"
      className="screen-in mx-auto flex min-h-dvh w-full flex-col justify-between py-6 md:max-w-lg"
    >
      {/* Top progress bar & Skip */}
      <div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground">
            Step {step} of 4
          </span>
          <button
            type="button"
            onClick={finish}
            className="press min-h-10 rounded-full px-3 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            Skip
          </button>
        </div>

        <div
          className="mt-2 grid grid-cols-4 gap-1.5"
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={step}
        >
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={cn(
                "h-1.5 rounded-full transition-colors",
                idx <= step ? "bg-primary" : "bg-track",
              )}
            />
          ))}
        </div>
      </div>

      {/* Step body */}
      <div className="my-6 flex flex-1 flex-col justify-center">
        {step === 1 && (
          <div className="flex flex-col items-center text-center">
            <div className="flex size-36 items-center justify-center rounded-[36px] bg-primary-soft/80">
              <CloudMascot expression="happy" size="xl" />
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-foreground">
              <LogoMark className="size-3.5" />
              Focus
            </span>
            <h1 className="mt-3 text-[30px] leading-tight font-bold tracking-tight">
              Make time for what matters.
            </h1>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">
              A calm space for deep, distraction-free work. Pick a duration, silence the noise, and
              build steady momentum one session at a time.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col items-center text-center">
            <div className="flex size-36 items-center justify-center rounded-[36px] bg-primary-soft/80">
              <CloudMascot expression="focused" size="xl" />
            </div>
            <h1 className="mt-6 text-[28px] leading-tight font-bold tracking-tight">
              Build better habits
            </h1>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Work in focused blocks, then take intentional breaks. Using the Pomodoro rhythm keeps
              your mind fresh and makes consistency effortless.
            </p>

            <div className="mt-6 w-full rounded-[22px] border border-border bg-card p-4 text-left">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Offer Pomodoro breaks</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Suggest a {f.settings.breakMinutes}-minute breather after each focus block
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={f.settings.pomodoro}
                  aria-label="Offer Pomodoro breaks"
                  onClick={() => f.setSettings({ pomodoro: !f.settings.pomodoro })}
                  className={cn(
                    "press relative h-7 w-12 shrink-0 rounded-full transition-colors",
                    f.settings.pomodoro ? "bg-primary" : "bg-track",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 left-0.5 size-6 rounded-full bg-card shadow-sm transition-transform",
                      f.settings.pomodoro && "translate-x-5",
                    )}
                  />
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col items-center text-center">
            <div className="flex size-36 items-center justify-center rounded-[36px] bg-primary-soft/80">
              <CloudMascot expression="excited" size="xl" />
            </div>
            <h1 className="mt-6 text-[28px] leading-tight font-bold tracking-tight">
              Daily focus goal
            </h1>
            <p className="mt-2 max-w-xs text-sm text-muted-foreground">
              Choose a realistic daily target. You can adjust it any time.
            </p>

            <div
              className="mt-5 grid w-full grid-cols-2 gap-2.5 text-left"
              role="radiogroup"
              aria-label="Daily focus goal"
            >
              {GOAL_PRESETS.map((preset) => {
                const selected = !customGoalMode && f.settings.dailyGoal === preset.minutes;
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectGoalPreset(preset.minutes)}
                    className={cn(
                      "press rounded-2xl border p-3.5 transition-colors",
                      selected
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-card hover:bg-secondary/60",
                    )}
                  >
                    <p className="text-base font-bold text-foreground">{preset.label}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{preset.hint}</p>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setCustomGoalMode(true);
                applyCustomGoal(customGoalInput);
              }}
              className={cn(
                "press mt-2.5 flex min-h-12 w-full items-center justify-between rounded-2xl border px-4 text-sm font-medium transition-colors",
                customGoalMode
                  ? "border-primary bg-primary-soft text-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span>Custom goal</span>
              <span className="text-xs font-semibold text-primary">
                {customGoalMode ? `${f.settings.dailyGoal} min/day` : "Set minutes"}
              </span>
            </button>

            {customGoalMode && (
              <div className="mt-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <label
                  htmlFor="onboarding-custom-goal"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Daily target (minutes)
                </label>
                <input
                  id="onboarding-custom-goal"
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={600}
                  value={customGoalInput}
                  onChange={(e) => applyCustomGoal(e.target.value)}
                  className="w-24 rounded-xl border border-border bg-secondary/50 px-3 py-1.5 text-right text-sm font-bold tabular-nums"
                />
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col items-center text-center">
            <div className="flex size-32 items-center justify-center rounded-[32px] bg-primary-soft/80">
              <CloudMascot expression="celebrating" size="xl" />
            </div>
            <h1 className="mt-5 text-[28px] leading-tight font-bold tracking-tight">
              Personalize experience
            </h1>
            <p className="mt-2 max-w-xs text-sm text-muted-foreground">
              Pick your favorite look and choose whether you want gentle reminders.
            </p>

            {/* Theme selector */}
            <div className="mt-5 w-full rounded-[22px] border border-border bg-card p-4 text-left">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground">
                Appearance
              </p>
              <div
                className="mt-2.5 grid grid-cols-3 gap-2"
                role="radiogroup"
                aria-label="Theme preference"
              >
                {THEME_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const selected = f.settings.theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => f.setSettings({ theme: opt.id })}
                      className={cn(
                        "press flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors",
                        selected
                          ? "border-primary bg-primary-soft text-foreground"
                          : "border-border bg-secondary/50 text-muted-foreground",
                      )}
                    >
                      <Icon className="size-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Notification benefit + explicit opt-in */}
            <div className="mt-3 w-full rounded-[22px] border border-border bg-card p-4 text-left">
              <div className="flex items-start gap-2.5">
                <Bell className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-sm font-semibold">Daily motivational reminders</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Stay consistent with warm daily nudges, break offers, and session completion
                    alerts — suppressed automatically while focusing.
                  </p>
                </div>
              </div>

              {f.notificationPermission === "granted" && f.notificationPrefs.enabled ? (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-foreground">
                  <Check className="size-3.5 text-primary" />
                  Notifications enabled
                </div>
              ) : (
                <button
                  type="button"
                  disabled={notifBusy}
                  onClick={() => void handleEnableNotifications()}
                  className="press mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-primary/40 bg-primary-soft px-4 text-xs font-semibold text-foreground hover:bg-primary/20 disabled:opacity-50"
                >
                  <Bell className="size-3.5 text-primary" />
                  {notifBusy ? "Requesting permission…" : "Enable notifications"}
                </button>
              )}

              {notifStatus && <p className="mt-2 text-xs text-muted-foreground">{notifStatus}</p>}
            </div>
          </div>
        )}
      </div>

      {/* Bottom navigation */}
      <div className="flex items-center gap-3 pt-2">
        {step > 1 && (
          <button
            type="button"
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
            aria-label="Back"
            className="press flex h-14 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground"
          >
            <ArrowLeft className="size-4" />
            Back
          </button>
        )}

        {step < 4 ? (
          <PillButton
            onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
            className="flex items-center justify-center gap-2"
          >
            <span>Continue</span>
            <ArrowRight className="size-4" />
          </PillButton>
        ) : (
          <PillButton onClick={finish} className="flex items-center justify-center gap-2">
            <span>Start focusing</span>
            <ArrowRight className="size-4" />
          </PillButton>
        )}
      </div>
    </div>
  );
}
