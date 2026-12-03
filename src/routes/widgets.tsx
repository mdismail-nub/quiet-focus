import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Flame, Pause, Pin, Play, Smartphone, Square, Target } from "lucide-react";
import { useFocus } from "@/lib/focus-store";
import { formatClock } from "@/lib/stats";
import { getWidgetStyleSpec, WIDGET_STYLES } from "@/lib/widgets";
import { isCapacitorAndroid, requestPinNativeWidget } from "@/lib/capacitor-native";
import { CloudMascot } from "@/components/CloudMascot";
import { Card, Header, LogoMark, PillButton } from "@/components/ui-kit";
import { cn, formatStreakDays } from "@/lib/utils";

export const Route = createFileRoute("/widgets")({
  head: () => ({
    meta: [
      { title: "Widgets — Focus" },
      {
        name: "description",
        content: "Customize Focus Android home-screen widgets and themes.",
      },
      { property: "og:title", content: "Widgets — Focus" },
      {
        property: "og:description",
        content: "Customize Focus Android home-screen widgets and themes.",
      },
    ],
  }),
  component: WidgetsScreen,
});

type WidgetSize = "small" | "medium" | "large";

const SIZE_TABS: { id: WidgetSize; label: string; grid: string }[] = [
  { id: "small", label: "Small", grid: "2×2" },
  { id: "medium", label: "Medium", grid: "4×2" },
  { id: "large", label: "Large", grid: "4×3" },
];

export function WidgetsScreen() {
  const f = useFocus();
  const [size, setSize] = useState<WidgetSize>("medium");
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [pinning, setPinning] = useState(false);

  const style = getWidgetStyleSpec(f.settings.widgetStyle);
  const { timer, settings, gamification, analytics } = f;
  const active = timer.status === "running" || timer.status === "paused";
  const timeText = active ? formatClock(f.left) : formatClock(timer.focusMinutes * 60000);
  const todayMinutes = analytics.todayMinutes;
  const currentStreak = gamification.streak.currentStreak;

  const goalMinutes = Math.max(0, settings.dailyGoal);
  const goalPct =
    goalMinutes > 0 ? Math.min(100, Math.round((todayMinutes / goalMinutes) * 100)) : 0;

  const mascotExpr =
    timer.status === "completed"
      ? "celebrating"
      : timer.status === "running"
        ? "focused"
        : timer.status === "paused"
          ? "sleeping"
          : "happy";

  const handleQuickStart = (minutes: number) => {
    if (active) return;
    f.selectMinutes(minutes);
    window.setTimeout(() => f.start(), 0);
  };

  const handlePinWidget = async () => {
    setPinNotice(null);
    if (!isCapacitorAndroid()) {
      setPinNotice(
        "Install the Focus Android app, then long-press your home screen → Widgets → Focus.",
      );
      return;
    }
    setPinning(true);
    try {
      const res = await requestPinNativeWidget(size);
      if (res.requested) {
        setPinNotice("Pin request sent to your Android launcher.");
      } else {
        setPinNotice(
          "Your launcher does not allow direct pinning. Long-press your home screen → Widgets → Focus.",
        );
      }
    } finally {
      setPinning(false);
    }
  };

  return (
    <div className="screen-in min-h-dvh pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      <Header back />
      <div className="mt-2">
        <h1 className="text-[26px] font-semibold tracking-tight text-balance">
          Home Screen Widgets
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Preview sizes, pick a palette, and sync your live focus progress to Android.
        </p>
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="space-y-5 lg:col-span-6">
          {/* Size selector */}
          <div
            className="grid grid-cols-3 gap-1 rounded-full bg-secondary p-1 sm:gap-1.5"
            role="tablist"
            aria-label="Widget preview size"
          >
            {SIZE_TABS.map((tab) => {
              const selected = size === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSize(tab.id)}
                  className={cn(
                    "press min-h-11 rounded-full px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:px-3 sm:text-xs",
                    selected ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
                  )}
                >
                  {tab.label} · {tab.grid}
                </button>
              );
            })}
          </div>

          {/* Interactive Live Preview Stage */}
          <div className="flex flex-col items-center rounded-[36px] border border-border bg-secondary/45 p-5 sm:p-6">
            <div
              data-testid={`widget-preview-${size}`}
              className={cn(
                "w-full transition-all duration-200",
                size === "small"
                  ? "max-w-[216px] rounded-[30px] p-4"
                  : "max-w-full rounded-[32px] p-5",
                style.isDark
                  ? "ring-1 ring-white/15 ring-inset shadow-[0_20px_44px_-16px_rgba(0,0,0,0.55)]"
                  : "ring-1 ring-black/6 ring-inset shadow-[0_18px_40px_-16px_rgba(24,24,27,0.18)]",
              )}
              style={{
                background: style.gradientCss,
                color: style.textColor,
              }}
            >
              {size === "small" && (
                <div className="flex flex-col justify-between gap-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <LogoMark className="size-4.5" contrastOverBg={style.isDark} />
                      <span
                        className="text-[11px] font-bold tracking-wide uppercase"
                        style={{ color: style.accentColor }}
                      >
                        {timer.status === "running"
                          ? "Focus"
                          : timer.status === "paused"
                            ? "Paused"
                            : "Ready"}
                      </span>
                    </div>
                    <CloudMascot expression={mascotExpr} size="xs" animated={false} />
                  </div>

                  <div>
                    <p className="text-[32px] leading-none font-bold tracking-tight tabular-nums">
                      {timeText}
                    </p>
                    <p
                      className="mt-1.5 text-xs font-medium tabular-nums"
                      style={{ color: style.mutedColor }}
                    >
                      {todayMinutes}m today · {formatStreakDays(currentStreak)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (timer.status === "running") f.pause();
                      else if (timer.status === "paused") f.resume();
                      else f.start();
                    }}
                    className="press flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full text-xs font-semibold whitespace-nowrap text-white shadow-xs"
                    style={{ backgroundColor: style.accentColor }}
                  >
                    {timer.status === "running" ? (
                      <>
                        <Pause className="size-3.5" />
                        Pause
                      </>
                    ) : timer.status === "paused" ? (
                      <>
                        <Play className="size-3.5 fill-current" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Play className="size-3.5 fill-current" />
                        Start {timer.focusMinutes}m
                      </>
                    )}
                  </button>
                </div>
              )}

              {size === "medium" && (
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CloudMascot expression={mascotExpr} size="sm" animated={false} />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <LogoMark className="size-3.5" contrastOverBg={style.isDark} />
                          <p
                            className="text-[11px] font-bold tracking-wide uppercase"
                            style={{ color: style.accentColor }}
                          >
                            {timer.status === "running"
                              ? "Focusing"
                              : timer.status === "paused"
                                ? "Paused"
                                : "Focus"}
                          </p>
                        </div>
                        <p className="mt-0.5 text-[28px] leading-none font-bold tracking-tight tabular-nums">
                          {timeText}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums"
                        style={{ backgroundColor: style.chipBg, color: style.chipText }}
                      >
                        <Flame className="size-3" style={{ color: style.accentColor }} />
                        {formatStreakDays(currentStreak)}
                      </span>
                      <p
                        className="mt-1.5 text-[11px] font-medium tabular-nums"
                        style={{ color: style.mutedColor }}
                      >
                        {todayMinutes}m {goalMinutes > 0 ? `/ ${goalMinutes}m goal` : "focused"}
                      </p>
                    </div>
                  </div>

                  {active ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => (timer.status === "running" ? f.pause() : f.resume())}
                        className="press flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold whitespace-nowrap text-white shadow-xs"
                        style={{ backgroundColor: style.accentColor }}
                      >
                        {timer.status === "running" ? (
                          <>
                            <Pause className="size-3.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="size-3.5 fill-current" />
                            Resume
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={f.end}
                        className="press flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
                        style={{ backgroundColor: style.chipBg, color: style.chipText }}
                      >
                        <Square className="size-3" />
                        End
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {[25, 50, 90].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleQuickStart(m)}
                          className="press min-h-10 rounded-full text-xs font-semibold whitespace-nowrap"
                          style={{
                            backgroundColor: m === 25 ? style.accentColor : style.chipBg,
                            color: m === 25 ? "#FFFFFF" : style.chipText,
                          }}
                        >
                          {m} min
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {size === "large" && (
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CloudMascot expression={mascotExpr} size="md" animated={false} />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <LogoMark className="size-3.5" contrastOverBg={style.isDark} />
                          <p className="text-xs font-semibold" style={{ color: style.mutedColor }}>
                            {timer.label.trim() || "Ready for deep work"}
                          </p>
                        </div>
                        <p className="mt-0.5 text-[34px] leading-none font-bold tracking-tight tabular-nums">
                          {timeText}
                        </p>
                      </div>
                    </div>
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap tabular-nums"
                      style={{ backgroundColor: style.chipBg, color: style.chipText }}
                    >
                      <Flame className="size-3.5" style={{ color: style.accentColor }} />
                      {formatStreakDays(currentStreak)}
                    </span>
                  </div>

                  <div
                    className="rounded-[20px] p-3.5"
                    style={{ backgroundColor: style.chipBg, color: style.chipText }}
                  >
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <Target className="size-3.5" style={{ color: style.accentColor }} />
                        Today&apos;s goal
                      </span>
                      <span className="font-semibold tabular-nums">
                        {todayMinutes}m {goalMinutes > 0 ? `/ ${goalMinutes}m` : ""}
                      </span>
                    </div>
                    <div
                      className={cn(
                        "mt-2.5 h-2 w-full overflow-hidden rounded-full",
                        style.isDark ? "bg-white/15" : "bg-black/10",
                      )}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${goalPct}%`,
                          backgroundColor: style.accentColor,
                        }}
                      />
                    </div>
                  </div>

                  {active ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => (timer.status === "running" ? f.pause() : f.resume())}
                        className="press flex min-h-11 items-center justify-center gap-1.5 rounded-full text-xs font-semibold whitespace-nowrap text-white shadow-xs"
                        style={{ backgroundColor: style.accentColor }}
                      >
                        {timer.status === "running" ? (
                          <>
                            <Pause className="size-3.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="size-3.5 fill-current" />
                            Resume
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={f.end}
                        className="press flex min-h-11 items-center justify-center gap-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
                        style={{ backgroundColor: style.chipBg, color: style.chipText }}
                      >
                        <Square className="size-3" />
                        End session
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {[25, 50, 90].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleQuickStart(m)}
                          className="press min-h-11 rounded-full text-xs font-semibold whitespace-nowrap"
                          style={{
                            backgroundColor: m === 25 ? style.accentColor : style.chipBg,
                            color: m === 25 ? "#FFFFFF" : style.chipText,
                          }}
                        >
                          Start {m}m
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="mt-3.5 text-center text-[11px] text-muted-foreground">
              Tap quick presets or controls inside the preview to test live timer sync.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-6 lg:col-span-6 lg:mt-0">
          {/* Style selector */}
          <div>
            <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">Widget style</p>
            <div
              className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2"
              role="radiogroup"
              aria-label="Widget color style"
            >
              {WIDGET_STYLES.map((opt) => {
                const selected = f.settings.widgetStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => f.setSettings({ widgetStyle: opt.id })}
                    className={cn(
                      "press relative flex items-center gap-3 rounded-[22px] border p-3.5 text-left transition-colors",
                      selected
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-card hover:bg-secondary/60",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="relative flex size-10 shrink-0 items-center justify-center rounded-[14px] border border-black/10 shadow-xs"
                      style={{ background: opt.gradientCss }}
                    >
                      <span
                        className="size-3 rounded-full"
                        style={{ backgroundColor: opt.accentColor }}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug text-foreground">
                        {opt.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                        {opt.description}
                      </span>
                    </span>
                    {selected && (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pin / Android setup */}
          <div className="space-y-3">
            <PillButton disabled={pinning} onClick={() => void handlePinWidget()}>
              <span className="inline-flex items-center gap-2">
                <Pin className="size-4" />
                {pinning
                  ? "Requesting pin…"
                  : `Add ${SIZE_TABS.find((t) => t.id === size)?.label} widget to Home Screen`}
              </span>
            </PillButton>

            {pinNotice && (
              <p className="rounded-2xl border border-border bg-card px-4 py-3 text-center text-xs text-muted-foreground">
                {pinNotice}
              </p>
            )}

            <Card>
              <div className="flex items-start gap-3">
                <Smartphone className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-sm font-semibold">Manual Android setup</p>
                  <ol className="mt-1.5 list-inside list-decimal space-y-1 text-xs leading-relaxed text-muted-foreground">
                    <li>Touch and hold an empty space on your Android home screen.</li>
                    <li>Tap Widgets and find Focus.</li>
                    <li>Drag Small (2×2), Medium (4×2), or Large (4×3) onto your home screen.</li>
                  </ol>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
