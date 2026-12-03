import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CloudOff,
  Crown,
  Flame,
  RefreshCw,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import type { DocumentSnapshot } from "firebase/firestore";
import { useFocus } from "@/lib/focus-store";
import { formatUserErrorMessage } from "@/lib/firebase";
import { formatMinutes } from "@/lib/stats";
import {
  AuthErrorAlert,
  AvatarBadge,
  BottomNav,
  Card,
  GoogleMark,
  Header,
  PillButton,
  SyncStatusChip,
} from "@/components/ui-kit";
import {
  fetchFriendsLeaderboard,
  fetchLeaderboard,
  loadCachedLeaderboardWithMeta,
  type LeaderboardPeriod,
  type LeaderboardRow,
} from "@/lib/social-service";
import { cn, pluralize } from "@/lib/utils";

export const Route = createFileRoute("/leaderboard")({
  head: () => ({
    meta: [
      { title: "Leaderboard — Focus" },
      {
        name: "description",
        content: "Daily, weekly, all-time and friends verified focus leaderboards.",
      },
      { property: "og:title", content: "Leaderboard — Focus" },
      {
        property: "og:description",
        content: "Daily, weekly, all-time and friends verified focus leaderboards.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LeaderboardScreen,
});

const TABS: { id: LeaderboardPeriod; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "allTime", label: "All-time" },
  { id: "friends", label: "Friends" },
];

function formatCachedTime(ms: number | null): string {
  if (!ms) return "previously";
  try {
    return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "previously";
  }
}

function LeaderboardScreen() {
  const f = useFocus();
  const [period, setPeriod] = useState<LeaderboardPeriod>("daily");
  const [friendsSubPeriod, setFriendsSubPeriod] = useState<"daily" | "weekly" | "allTime">("daily");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [cursorDoc, setCursorDoc] = useState<DocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [showingCached, setShowingCached] = useState(false);
  const [cachedAtMs, setCachedAtMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const loadBoard = useCallback(async () => {
    const reqId = ++reqIdRef.current;

    if (!f.user || !f.serverOnline) {
      const cached = loadCachedLeaderboardWithMeta(period, friendsSubPeriod);
      if (reqId !== reqIdRef.current) return;
      setRows(cached.rows);
      setCachedAtMs(cached.cachedAt);
      setShowingCached(true);
      setHasMore(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setShowingCached(false);
    setCachedAtMs(null);
    try {
      if (period === "friends") {
        const list = await fetchFriendsLeaderboard(f.user.uid, friendsSubPeriod);
        if (reqId !== reqIdRef.current) return;
        setRows(list);
        setCursorDoc(null);
        setHasMore(false);
      } else {
        const res = await fetchLeaderboard(period, 25, null);
        if (reqId !== reqIdRef.current) return;
        setRows(res.rows);
        setCursorDoc(res.lastDoc);
        setHasMore(res.hasMore && res.rows.length < 100);
      }
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      const cached = loadCachedLeaderboardWithMeta(period, friendsSubPeriod);
      if (cached.rows.length > 0) {
        setRows(cached.rows);
        setCachedAtMs(cached.cachedAt);
        setShowingCached(true);
      }
      setErrorMsg(formatUserErrorMessage(err, "Could not load leaderboard."));
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [f.user, f.serverOnline, period, friendsSubPeriod]);

  useEffect(() => {
    if (f.authReady) {
      void loadBoard();
    }
  }, [f.authReady, f.leaderboardVersion, loadBoard]);

  const loadMore = async () => {
    if (period === "friends" || !cursorDoc || loadingMore || rows.length >= 100) return;
    setLoadingMore(true);
    try {
      const remainingCap = Math.max(1, 100 - rows.length);
      const res = await fetchLeaderboard(period, Math.min(25, remainingCap), cursorDoc);
      let nextLength = rows.length;
      setRows((prev) => {
        const existingIds = new Set(prev.map((r) => r.userId));
        const next = res.rows.filter((r) => !existingIds.has(r.userId));
        const merged = [...prev, ...next].slice(0, 100);
        nextLength = merged.length;
        return merged;
      });
      setCursorDoc(res.lastDoc);
      setHasMore(res.hasMore && nextLength < 100);
    } catch (err) {
      setErrorMsg(formatUserErrorMessage(err, "Could not load more leaderboard entries."));
    } finally {
      setLoadingMore(false);
    }
  };

  const effectivePeriod = period === "friends" ? friendsSubPeriod : period;
  const myIndex = f.user ? rows.findIndex((r) => r.userId === f.user?.uid) : -1;
  const myRow = myIndex >= 0 ? rows[myIndex] : null;
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  const myConfirmedMinutes = f.profile
    ? effectivePeriod === "daily"
      ? f.profile.dailyMinutes
      : effectivePeriod === "weekly"
        ? f.profile.weeklyMinutes
        : f.profile.totalMinutes
    : 0;
  const myConfirmedSessions = f.profile
    ? effectivePeriod === "daily"
      ? f.profile.dailySessions
      : effectivePeriod === "weekly"
        ? f.profile.weeklySessions
        : f.profile.totalSessions
    : 0;

  const resetNote =
    effectivePeriod === "daily"
      ? "Resets daily at local midnight"
      : effectivePeriod === "weekly"
        ? "Resets Monday at 00:00 local"
        : "Cumulative lifetime focus";

  const hasLeftColumn = Boolean(
    !f.user ||
      (f.user && f.profile) ||
      (f.user && f.profileError && !f.profile) ||
      podium.length > 0,
  );

  return (
    <div className="screen-in pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      <Header />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold tracking-tight sm:text-3xl">Leaderboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Verified focus rankings · {resetNote}.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <SyncStatusChip status={f.syncStatus} pendingCount={f.pendingCount} />
          {f.user && f.serverOnline && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadBoard()}
              aria-label="Refresh leaderboard"
              className="press flex size-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground disabled:opacity-45"
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} />
            </button>
          )}
        </div>
      </div>

      {/* Category tabs */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Leaderboard period"
          className="grid w-full max-w-lg grid-cols-4 gap-1 rounded-full border border-border bg-card p-1"
        >
          {TABS.map((t) => {
            const active = period === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(t.id)}
                className={cn(
                  "press min-h-10 rounded-full px-1.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:px-3 sm:text-sm",
                  active
                    ? "bg-ink text-ink-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {period === "friends" && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 sm:justify-end">
            <span className="text-xs text-muted-foreground sm:hidden">Window</span>
            <div className="flex rounded-full border border-border bg-secondary p-0.5 text-xs">
              {(
                [
                  { id: "daily", label: "Daily" },
                  { id: "weekly", label: "Weekly" },
                  { id: "allTime", label: "All-time" },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setFriendsSubPeriod(sub.id)}
                  className={cn(
                    "press min-h-9 rounded-full px-3 py-1 transition-colors",
                    friendsSubPeriod === sub.id
                      ? "bg-card font-medium text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Primary Content Grid — collapses cleanly to centered column if side column has no content */}
      <div
        className={cn(
          "mt-5",
          hasLeftColumn
            ? "grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start lg:gap-6"
            : "mx-auto max-w-2xl",
        )}
      >
        {hasLeftColumn && (
          <div className="min-w-0 space-y-4 lg:col-span-5">
            {/* Unauthenticated Sign-In Card */}
            {!f.user && (
              <Card>
                <div className="flex items-start gap-3.5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Trophy className="size-5" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-semibold tracking-tight">
                      Sign in to join the leaderboard
                    </h2>
                    <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
                      Your local sessions ({formatMinutes(f.analytics.lifetimeMinutes)} total) stay
                      saved on this device and sync automatically once you sign in.
                    </p>
                  </div>
                </div>

                {f.authError && (
                  <AuthErrorAlert
                    className="mt-4"
                    error={f.authError}
                    errorCode={f.authErrorCode}
                    busy={f.signingIn}
                    popupBlocked={f.popupBlockedOfferRedirect}
                    onRetry={() => void f.signInWithGoogle()}
                    onRedirect={() => void f.signInWithGoogleRedirect()}
                    onDismiss={f.clearAuthError}
                  />
                )}

                <div className="mt-4 space-y-2">
                  <PillButton
                    size="sm"
                    variant="outline"
                    className="bg-card shadow-2xs"
                    disabled={f.signingIn}
                    onClick={() => void f.signInWithGoogle()}
                  >
                    <GoogleMark />
                    <span>{f.signingIn ? "Signing in..." : "Continue with Google"}</span>
                  </PillButton>
                  {f.popupBlockedOfferRedirect && !f.authError && (
                    <PillButton
                      size="sm"
                      variant="ghost"
                      disabled={f.signingIn}
                      onClick={() => void f.signInWithGoogleRedirect()}
                    >
                      Use redirect sign-in
                    </PillButton>
                  )}
                </div>
              </Card>
            )}

            {/* Profile Setup Error */}
            {f.user && f.profileError && !f.profile && (
              <Card className="border-coral/35 bg-coral/6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 flex-1 text-xs leading-relaxed text-foreground break-words">
                    {f.profileError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void f.retryProfileInit()}
                    className="press min-h-10 shrink-0 rounded-full bg-card px-3.5 text-xs font-semibold text-foreground shadow-2xs"
                  >
                    Retry setup
                  </button>
                </div>
              </Card>
            )}

            {/* Current User Position Highlight */}
            {f.user && f.profile && (
              <Card className="border-primary/35 bg-primary-soft/60">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-xs font-bold tabular-nums">
                      {myIndex >= 0 ? `#${myIndex + 1}` : "—"}
                    </span>
                    <AvatarBadge
                      username={f.profile.username}
                      avatarId={f.profile.avatarId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        @{f.profile.username}{" "}
                        <span className="font-normal text-muted-foreground">(You)</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {f.profile.privacy === "private"
                          ? "Private profile · hidden from public rankings"
                          : f.profile.privacy === "friends"
                            ? "Friends-only · visible on Friends leaderboard"
                            : `${pluralize(myRow ? myRow.sessions : myConfirmedSessions, "session")} · Lv.${f.profile.level}`}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-base font-bold tabular-nums">
                      {formatMinutes(myRow ? myRow.minutes : myConfirmedMinutes)}
                    </p>
                    {f.pendingMinutes > 0 && (
                      <p className="text-[11px] font-medium text-primary tabular-nums">
                        +{formatMinutes(f.pendingMinutes)} pending
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {/* Top 3 Podium */}
            {podium.length > 0 && (
              <div
                className="grid grid-cols-3 items-end gap-2 sm:gap-2.5"
                aria-label="Top three focus leaders"
              >
                <PodiumSlot rank={2} row={podium[1]} isMe={podium[1]?.userId === f.user?.uid} />
                <PodiumSlot rank={1} row={podium[0]} isMe={podium[0]?.userId === f.user?.uid} />
                <PodiumSlot rank={3} row={podium[2]} isMe={podium[2]?.userId === f.user?.uid} />
              </div>
            )}
          </div>
        )}

        <div className={cn("min-w-0 space-y-4", hasLeftColumn && "lg:col-span-7")}>
          {/* Offline / Cached Snapshot Banner */}
          {showingCached && rows.length > 0 && (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
              <CloudOff className="size-3.5 shrink-0 text-primary" />
              <span>
                Showing cached snapshot ({formatCachedTime(cachedAtMs)}). Refreshes automatically
                when online.
              </span>
            </div>
          )}

          {/* Error Banner with Retry */}
          {errorMsg && (
            <Card className="border-coral/35 bg-coral/6 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-coral" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">Couldn&apos;t load rankings</p>
                    <p className="mt-0.5 text-xs text-muted-foreground break-words">{errorMsg}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadBoard()}
                  className="press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-45"
                >
                  <RefreshCw className={cn("size-3", loading && "animate-spin")} />
                  Retry
                </button>
              </div>
            </Card>
          )}

          {/* Remaining Ranked List */}
          {rest.length > 0 && (
            <Card className="divide-y divide-border py-1">
              {rest.map((row, i) => {
                const rank = i + 4;
                const isMe = row.userId === f.user?.uid;
                return (
                  <div
                    key={row.userId}
                    className={cn(
                      "flex items-center justify-between gap-3 py-3 transition-colors",
                      isMe && "-mx-3 rounded-xl bg-primary-soft px-3",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-6 shrink-0 text-center text-xs font-semibold text-muted-foreground tabular-nums">
                        {rank}
                      </span>
                      <AvatarBadge username={row.username} avatarId={row.avatarId} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          @{row.username}
                          {isMe && <span className="ml-1.5 text-xs text-primary">(You)</span>}
                        </p>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span>Lv.{row.level}</span>
                          <span>· {pluralize(row.sessions, "session")}</span>
                          {row.currentStreak > 0 && (
                            <span className="inline-flex items-center gap-0.5 tabular-nums">
                              <Flame className="size-3 text-primary" />
                              {row.currentStreak}d
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatMinutes(row.minutes)}
                    </span>
                  </div>
                );
              })}
            </Card>
          )}

          {hasMore && (
            <PillButton
              size="sm"
              variant="outline"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading..." : "Load more"}
            </PillButton>
          )}

          {/* Loading Skeleton */}
          {loading && rows.length === 0 && (
            <Card aria-busy="true" aria-label="Loading rankings">
              <div className="space-y-3">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 py-1.5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="size-8 shrink-0 animate-pulse rounded-full bg-secondary" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="h-3.5 w-32 animate-pulse rounded-full bg-secondary" />
                        <div className="h-2.5 w-20 animate-pulse rounded-full bg-secondary/70" />
                      </div>
                    </div>
                    <div className="h-4 w-12 shrink-0 animate-pulse rounded-full bg-secondary" />
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Compact, Balanced Empty State */}
          {!loading && rows.length === 0 && (
            <Card className="p-6 text-center">
              <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                {period === "friends" ? (
                  <Users className="size-4" strokeWidth={1.8} />
                ) : (
                  <Trophy className="size-4" strokeWidth={1.8} />
                )}
              </div>
              <h2 className="mt-3 text-sm font-semibold">
                {period === "friends"
                  ? "No friends ranked yet"
                  : "No verified sessions in this window yet"}
              </h2>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                {period === "friends"
                  ? "Connect with friends in the Social tab to compare daily, weekly, and lifetime focus."
                  : f.user
                    ? "Start a focus session to record verified minutes and appear on the leaderboard."
                    : "Start a focus session locally, then sign in anytime to post your verified minutes."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Link
                  to="/"
                  className="press inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-ink-foreground"
                >
                  <Timer className="size-3.5" />
                  Start focusing
                </Link>
                {period === "friends" && (
                  <Link
                    to="/social"
                    className="press inline-flex min-h-10 items-center justify-center gap-1 rounded-full border border-border bg-secondary px-4 py-2 text-xs font-medium text-foreground"
                  >
                    Find friends
                    <ArrowRight className="size-3.5" />
                  </Link>
                )}
              </div>
            </Card>
          )}

          {podium.length > 0 && rest.length === 0 && (
            <Card className="hidden py-4 text-center lg:block">
              <p className="text-xs text-muted-foreground">
                All ranked entries in this window are shown on the podium.
              </p>
            </Card>
          )}
        </div>
      </div>

      <BottomNav />
    </div>
  );
}

function PodiumSlot({
  rank,
  row,
  isMe,
}: {
  rank: 1 | 2 | 3;
  row: LeaderboardRow | undefined;
  isMe: boolean;
}) {
  if (!row) {
    return (
      <div className="flex h-32 flex-col items-center justify-center rounded-[22px] border border-dashed border-border bg-card/40 p-3 text-center">
        <span className="text-xs font-semibold text-muted-foreground/60">#{rank}</span>
        <span className="mt-1 text-[11px] text-muted-foreground/50">Open</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "screen-in flex flex-col items-center rounded-[22px] border bg-card p-3.5 text-center transition-transform",
        rank === 1
          ? "min-h-44 border-primary/50 shadow-sm"
          : rank === 2
            ? "min-h-36 border-border"
            : "min-h-32 border-border",
        isMe && "bg-primary-soft/45",
      )}
    >
      <div className="flex items-center gap-1 text-xs font-bold tabular-nums">
        {rank === 1 && <Crown className="size-3.5 text-primary" strokeWidth={2.25} />}
        <span className={rank === 1 ? "text-primary" : "text-muted-foreground"}>#{rank}</span>
      </div>
      <div className="mt-2">
        <AvatarBadge
          username={row.username}
          avatarId={row.avatarId}
          size={rank === 1 ? "md" : "sm"}
        />
      </div>
      <p className="mt-2 w-full truncate text-xs font-semibold">@{row.username}</p>
      <p className="mt-0.5 text-sm font-bold tabular-nums">{formatMinutes(row.minutes)}</p>
      <span className="mt-1 text-[10px] text-muted-foreground">
        {pluralize(row.sessions, "session")} · Lv.{row.level}
      </span>
    </div>
  );
}
