import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { Award, Check, ChevronRight, Flame, Lock, Shield, Sparkles } from "lucide-react";
import { useFocus } from "@/lib/focus-store";
import { getMostAttemptedBlockedApp, hasLiveBlockingCapability } from "@/lib/deep-focus";
import { isCapacitorAndroid } from "@/lib/capacitor-native";
import { computeStats, formatMinutes, goalProgress } from "@/lib/stats";
import { BottomNav, Card, Header, SyncStatusChip } from "@/components/ui-kit";
import { cn } from "@/lib/utils";

const FocusAnalytics = lazy(() =>
  import("@/components/FocusAnalytics").then((m) => ({ default: m.FocusAnalytics })),
);

export const Route = createFileRoute("/progress")({
  head: () => ({
    meta: [
      { title: "Progress — Focus" },
      {
        name: "description",
        content: "Your focus time, XP level, daily streak, challenges, achievements and analytics.",
      },
      { property: "og:title", content: "Progress — Focus" },
      {
        property: "og:description",
        content: "Your focus time, XP level, daily streak, challenges, achievements and analytics.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProgressScreen,
});

function formatSessionTime(endedAt: number): string {
  const d = new Date(endedAt);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatUnlockDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function ProgressScreen() {
  const {
    ready,
    sessions,
    settings,
    gamification,
    analytics,
    syncStatus,
    pendingCount,
    pendingMinutes,
    deepFocusStats,
    deepFocusConfig,
    deepFocusPermissions,
    deepFocusBlockingNow,
    isNativeAndroidRuntime,
  } = useFocus();
  const isAndroid = ready && (isNativeAndroidRuntime || isCapacitorAndroid());
  const s = computeStats(sessions, ready ? undefined : 43_200_000);
  const hasGoal = settings.dailyGoal > 0;
  const gp = goalProgress(s.todayMinutes, settings.dailyGoal);
  const recent = [...sessions].reverse().slice(0, 5);
  const [achFilter, setAchFilter] = useState<"all" | "unlocked" | "locked">("all");
  const topBlockedApp = ready ? getMostAttemptedBlockedApp(deepFocusStats) : null;

  const { levelInfo, streak, challenges, achievements, recentRewards } = gamification;
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const filteredAchievements = achievements.filter((a) => {
    if (achFilter === "unlocked") return a.unlocked;
    if (achFilter === "locked") return !a.unlocked;
    return true;
  });

  return (
    <div className="screen-in pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      <Header />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Progress</h1>
          <p className="mt-1 text-sm text-muted-foreground">Small sessions add up.</p>
        </div>
        <SyncStatusChip status={syncStatus} pendingCount={pendingCount} />
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="space-y-3 lg:col-span-5">
          {/* Today's focus & daily goal */}
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm text-muted-foreground">Focused today</p>
              {hasGoal && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {s.todayMinutes >= settings.dailyGoal
                    ? "Daily goal reached"
                    : `${formatMinutes(settings.dailyGoal - s.todayMinutes)} left of ${formatMinutes(settings.dailyGoal)}`}
                </p>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-5xl font-bold tracking-tight tabular-nums">
                {formatMinutes(s.todayMinutes)}
              </p>
              {pendingCount > 0 && (
                <span className="text-xs font-medium text-primary tabular-nums">
                  {formatMinutes(pendingMinutes)} pending sync
                </span>
              )}
            </div>
            {hasGoal && (
              <div
                role="progressbar"
                aria-label="Daily focus goal"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(gp * 100)}
                className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-track"
              >
                <div
                  className="motion-safe-transition h-full w-full origin-left rounded-full bg-primary transition-transform duration-300"
                  style={{ transform: `scaleX(${gp})` }}
                />
              </div>
            )}
          </Card>

          {/* Daily streak & weekly activity calendar */}
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Card>
              <p className="text-sm text-muted-foreground">Sessions today</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{s.todayCount}</p>
            </Card>
            <Card>
              <p className="text-sm text-muted-foreground">Current streak</p>
              <div className="mt-1 flex items-center gap-2">
                <Flame
                  className={cn(
                    "size-6 shrink-0",
                    streak.currentStreak > 0
                      ? "flame-pulse text-primary"
                      : "text-muted-foreground/40",
                  )}
                  strokeWidth={1.85}
                />
                <p className="text-3xl font-bold tabular-nums">
                  {streak.currentStreak}
                  <span className="ml-1 text-base font-medium text-muted-foreground">
                    {streak.currentStreak === 1 ? "day" : "days"}
                  </span>
                </p>
              </div>
            </Card>
            <Card className="col-span-2 sm:col-span-1">
              <p className="text-sm text-muted-foreground">Longest streak</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">
                {streak.longestStreak}
                <span className="ml-1 text-base font-medium text-muted-foreground">
                  {streak.longestStreak === 1 ? "day" : "days"}
                </span>
              </p>
            </Card>
          </div>

          {/* Weekly streak calendar */}
          <Card className="mt-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm text-muted-foreground">Weekly goal calendar</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Goal: {formatMinutes(streak.goalMinutes)}/day
              </p>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
              {ready
                ? streak.calendar.map((day) => (
                    <div key={day.dayKey} className="flex flex-col items-center gap-1.5">
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          day.isToday ? "font-semibold text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {day.label}
                      </span>
                      <div
                        title={`${day.dayKey}: ${formatMinutes(day.minutes)}`}
                        className={cn(
                          "flex size-7 items-center justify-center rounded-full border text-xs font-medium tabular-nums transition-colors min-[360px]:size-8 sm:size-9",
                          day.completed
                            ? "border-primary bg-primary text-primary-foreground"
                            : day.isToday
                              ? "border-primary bg-primary-soft text-foreground"
                              : day.isUpcoming
                                ? "border-dashed border-border text-muted-foreground/50"
                                : "border-border bg-secondary/50 text-muted-foreground",
                        )}
                      >
                        {day.completed ? (
                          <Check className="size-4" strokeWidth={2.25} />
                        ) : (
                          day.dateNum
                        )}
                      </div>
                    </div>
                  ))
                : ["M", "T", "W", "T", "F", "S", "S"].map((lbl, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-1.5">
                      <span className="text-[11px] font-medium text-muted-foreground">{lbl}</span>
                      <div className="flex size-7 items-center justify-center rounded-full border border-border bg-secondary/50 text-xs font-medium text-muted-foreground min-[360px]:size-8 sm:size-9">
                        –
                      </div>
                    </div>
                  ))}
            </div>
          </Card>

          {/* XP & Leveling */}
          <Card className="mt-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="size-4 shrink-0 text-primary" strokeWidth={1.85} />
                  <span className="text-xs font-semibold tracking-wide text-primary uppercase">
                    Level {levelInfo.level}
                  </span>
                </div>
                <p className="mt-0.5 text-xl font-semibold tracking-tight break-words">
                  {levelInfo.title}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-bold tabular-nums">{levelInfo.totalXp} XP</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {levelInfo.isMax ? "Max level reached" : `${levelInfo.xpToNext} XP to next level`}
                </p>
              </div>
            </div>
            <div
              role="progressbar"
              aria-label="Level XP progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(levelInfo.progress * 100)}
              className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-track"
            >
              <div
                className="motion-safe-transition h-full w-full origin-left rounded-full bg-primary transition-transform duration-300"
                style={{ transform: `scaleX(${levelInfo.progress})` }}
              />
            </div>
            {recentRewards.length > 0 && (
              <div className="mt-4 border-t border-border pt-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Recent XP rewards</p>
                <div className="space-y-1.5">
                  {recentRewards.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate text-foreground/85">{r.label}</span>
                      <span className="shrink-0 font-semibold text-primary tabular-nums">
                        +{r.xp} XP
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="mt-6 space-y-6 lg:col-span-7 lg:mt-0">
          {/* Daily Challenges */}
          <section aria-labelledby="challenges-heading">
            <div className="mb-2 flex items-baseline justify-between px-1">
              <h2 id="challenges-heading" className="text-xs font-medium text-muted-foreground">
                Daily challenges
              </h2>
              <span className="text-xs text-muted-foreground">Resets at midnight</span>
            </div>
            <Card className="divide-y divide-border py-1">
              {challenges.map((ch) => {
                const pct = Math.min(100, Math.round((ch.progress / Math.max(1, ch.target)) * 100));
                return (
                  <div key={ch.id} className="py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm font-medium">
                          {ch.completed && (
                            <Check className="size-4 shrink-0 text-primary" strokeWidth={2.25} />
                          )}
                          <span className={ch.completed ? "text-foreground" : ""}>{ch.title}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{ch.description}</p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
                          ch.completed
                            ? "bg-primary-soft text-primary"
                            : "bg-secondary text-muted-foreground",
                        )}
                      >
                        +{ch.xpReward} XP
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-track">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {ch.progress}/{ch.target}
                      </span>
                    </div>
                  </div>
                );
              })}
            </Card>
          </section>

          {/* Deep Focus Protection Statistics */}
          <section aria-labelledby="deep-focus-stats-heading">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2
                id="deep-focus-stats-heading"
                className="text-xs font-medium text-muted-foreground"
              >
                Deep Focus protection
              </h2>
              <Link
                to="/deep-focus"
                className="press inline-flex items-center gap-1 text-xs font-medium text-primary"
              >
                Configure
                <ChevronRight className="size-3.5" />
              </Link>
            </div>
            <Card>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Shield className="size-4" strokeWidth={2} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">
                      {!ready
                        ? "Deep Focus"
                        : isAndroid &&
                            deepFocusBlockingNow &&
                            hasLiveBlockingCapability(deepFocusPermissions)
                          ? "Deep Focus Active"
                          : deepFocusConfig.enabled &&
                              isAndroid &&
                              !hasLiveBlockingCapability(deepFocusPermissions)
                            ? "Deep Focus: Setup needed"
                            : deepFocusConfig.enabled
                              ? "Deep Focus Enabled"
                              : "Deep Focus Ready"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {ready
                        ? `${deepFocusConfig.selectedPackages.length} distracting apps selected`
                        : "Local app blocking summary"}
                    </p>
                  </div>
                </div>
                <span className="text-right text-xs font-semibold text-primary tabular-nums">
                  {ready ? `${deepFocusStats.distractionsAvoided} avoided` : "0 avoided"}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Distraction attempts</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">
                    {ready ? deepFocusStats.totalAttempts : 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Time in Deep Focus</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">
                    {ready ? formatMinutes(deepFocusStats.deepFocusMinutes) : "0m"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Sessions completed</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">
                    {ready ? deepFocusStats.completedSessions : 0}
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      ({ready ? deepFocusStats.abandonedSessions : 0} abandoned)
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
                Most attempted blocked app:{" "}
                <strong className="text-foreground">
                  {topBlockedApp
                    ? `${topBlockedApp.appName} (${topBlockedApp.count})`
                    : "None recorded"}
                </strong>
              </div>
            </Card>
          </section>
        </div>
      </div>

      {/* Achievements & Badges */}
      <section aria-labelledby="achievements-heading" className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 id="achievements-heading" className="text-xs font-medium text-muted-foreground">
            Achievements ({unlockedCount}/{achievements.length})
          </h2>
          <div className="flex rounded-full bg-secondary p-0.5 text-xs">
            {(["all", "unlocked", "locked"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setAchFilter(tab)}
                className={cn(
                  "press rounded-full px-2.5 py-1 capitalize transition-colors",
                  achFilter === tab
                    ? "bg-card font-medium text-foreground shadow-xs"
                    : "text-muted-foreground",
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredAchievements.map((ach) => (
            <Card
              key={ach.id}
              className={cn(
                "p-4 transition-colors",
                ach.unlocked ? "border-primary/35 bg-card" : "opacity-85",
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full",
                    ach.unlocked
                      ? "bg-primary-soft text-primary"
                      : "bg-secondary text-muted-foreground",
                  )}
                >
                  {ach.unlocked ? (
                    <Award className="size-4" strokeWidth={2} />
                  ) : (
                    <Lock className="size-4" strokeWidth={1.75} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{ach.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{ach.description}</p>
                </div>
              </div>
              <div className="mt-3">
                {ach.unlocked && ach.unlockedAt ? (
                  <p className="text-[11px] font-medium text-primary">
                    Unlocked {formatUnlockDate(ach.unlockedAt)}
                  </p>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-track">
                      <div
                        className="h-full rounded-full bg-primary/70"
                        style={{ width: `${ach.progressPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {ach.progress}/{ach.target} {ach.unit}
                    </span>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Personal Focus Analytics */}
      <Suspense
        fallback={
          <Card className="mt-6">
            <p className="text-xs text-muted-foreground">Loading focus analytics...</p>
          </Card>
        }
      >
        <FocusAnalytics analytics={analytics} />
      </Suspense>

      {/* Recent Sessions */}
      {recent.length > 0 && (
        <Card className="mt-6 py-2">
          <p className="py-2 text-sm text-muted-foreground">Recent sessions</p>
          <div className="divide-y divide-border">
            {recent.map((session, i) => (
              <div
                key={`${session.id ?? session.endedAt}-${i}`}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate font-medium text-foreground">
                  {session.label?.trim() || "Focus session"}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {session.minutes}m · {formatSessionTime(session.endedAt)}
                  {session.synced === false ? " · local" : ""}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <BottomNav />
    </div>
  );
}
