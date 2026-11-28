import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Flame, Pause, Pin, Play, Smartphone, Square, Target } from "lucide-react";
import { useFocus } from "@/lib/focus-store";
import { formatClock } from "@/lib/stats";
import { getWidgetStyleSpec, WIDGET_STYLES } from "@/lib/widgets";
import { isCapacitorAndroid, requestPinNativeWidget } from "@/lib/capacitor-native";
import { CloudMascot } from "@/components/CloudMascot";
import { Card, Header, PillButton } from "@/components/ui-kit";
import { cn } from "@/lib/utils";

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
    <div className="screen-in min-h-dvh pb-14">
      <Header back />
      <div className="mt-2">
        <h1 className="text-[26px] font-semibold tracking-tight">Home Screen Widgets</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Preview sizes, pick a cloud palette, and sync your live focus progress to Android.
        </p>
      </div>

      {/* Size selector */}
      <div
        className="mt-6 grid grid-cols-3 gap-1.5 rounded-full bg-secondary p-1"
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
                "press min-h-10 rounded-full px-3 text-xs font-semibold transition-colors",
                selected ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
              )}
            >
              {tab.label} · {tab.grid}
            </button>
          );
        })}
      </div>

      {/* Interactive Live Preview Stage */}
      <div className="mt-5 flex flex-col items-center rounded-[28px] border border-border bg-secondary/45 p-5">
        <div
          data-testid={`widget-preview-${size}`}
          className={cn(
            "w-full rounded-[26px] p-4 shadow-md transition-all",
            size === "small" ? "max-w-[200px]" : "max-w-full",
          )}
          style={{
            background: style.gradientCss,
            color: style.textColor,
          }}
        >
          {size === "small" && (
            <div className="flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <CloudMascot expression={mascotExpr} size="xs" animated={false} />
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: style.chipBg, color: style.chipText }}
                >
                  {timer.status === "running"
                    ? "Focusing"
                    : timer.status === "paused"
                      ? "Paused"
                      : `${currentStreak}d streak`}
                </span>
              </div>
              <div>
                <p className="text-3xl font-bold tracking-tight tabular-nums">{timeText}</p>
                <p className="mt-0.5 text-[11px]" style={{ color: style.mutedColor }}>
                  {todayMinutes}m today
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (timer.status === "running") f.pause();
                  else if (timer.status === "paused") f.resume();
                  else f.start();
                }}
                className="press flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-white"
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
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CloudMascot expression={mascotExpr} size="sm" animated={false} />
                  <div>
                    <p className="text-[11px] font-semibold" style={{ color: style.mutedColor }}>
                      Focus
                    </p>
                    <p className="text-2xl leading-tight font-bold tracking-tight tabular-nums">
                      {timeText}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                    style={{ backgroundColor: style.chipBg, color: style.chipText }}
                  >
                    <Flame className="size-3" style={{ color: style.accentColor }} />
                    {currentStreak}d streak
                  </span>
                  <p className="mt-1 text-[11px]" style={{ color: style.mutedColor }}>
                    {todayMinutes}m {goalMinutes > 0 ? `/ ${goalMinutes}m goal` : "focused"}
                  </p>
                </div>
              </div>

              {active ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => (timer.status === "running" ? f.pause() : f.resume())}
                    className="press flex min-h-9 items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-white"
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
                    className="press flex min-h-9 items-center justify-center gap-1.5 rounded-full text-xs font-semibold"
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
                      className="press min-h-9 rounded-full text-xs font-semibold"
                      style={{ backgroundColor: style.chipBg, color: style.chipText }}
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
                    <p className="text-xs font-semibold" style={{ color: style.mutedColor }}>
                      {timer.label.trim() || "Ready for deep work"}
                    </p>
                    <p className="text-3xl font-bold tracking-tight tabular-nums">{timeText}</p>
                  </div>
                </div>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                  style={{ backgroundColor: style.chipBg, color: style.chipText }}
                >
                  <Flame className="size-3.5" style={{ color: style.accentColor }} />
                  {currentStreak} day streak
                </span>
              </div>

              <div
                className="rounded-2xl p-3"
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
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/10">
                  <div
                    className="h-full rounded-full transition-all"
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
                    className="press flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-white"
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
                    className="press flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold"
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
                      className="press min-h-10 rounded-full text-xs font-semibold"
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
        <p className="mt-3 text-[11px] text-muted-foreground">
          Tap quick presets or controls inside the preview to test live timer sync.
        </p>
      </div>

      {/* Style selector */}
      <p className="mt-6 mb-2 px-1 text-xs font-medium text-muted-foreground">Widget style</p>
      <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Widget color style">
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
                "press flex items-center gap-3 rounded-[20px] border p-3.5 text-left transition-colors",
                selected
                  ? "border-primary bg-primary-soft"
                  : "border-border bg-card hover:bg-secondary/60",
              )}
            >
              <span
                aria-hidden="true"
                className="size-9 shrink-0 rounded-2xl border border-black/10 shadow-xs"
                style={{ background: opt.gradientCss }}
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground">
                  {opt.name}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {opt.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Pin / Android setup */}
      <div className="mt-6 space-y-3">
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
  );
}
