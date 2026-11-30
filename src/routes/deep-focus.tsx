import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronRight,
  FolderLock,
  Layers,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useFocus } from "@/lib/focus-store";
import {
  APP_CATEGORIES,
  filterInstalledApps,
  formatLockPolicyDescription,
  formatLockPolicyLabel,
  groupInstalledAppsByCategory,
  mergeSelectedApps,
  removeSelectedApps,
  type AppCategory,
  type DeepFocusProfile,
  type LockPolicy,
} from "@/lib/deep-focus";
import {
  isCapacitorAndroid,
  openNativeBatteryOptimizationSettings,
  requestAccessibilityPermissionNative,
  requestUsageAccessNative,
} from "@/lib/capacitor-native";
import { Card, Header, PillButton, Sheet } from "@/components/ui-kit";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/deep-focus")({
  head: () => ({
    meta: [
      { title: "Deep Focus — Focus" },
      {
        name: "description",
        content:
          "Block distracting Android apps during focus sessions with Standard, Strict, or Custom lock policies.",
      },
      { property: "og:title", content: "Deep Focus — Focus" },
      {
        property: "og:description",
        content:
          "Block distracting Android apps during focus sessions with Standard, Strict, or Custom lock policies.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DeepFocusScreen,
});

function Toggle({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        "press relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40",
        on ? "bg-primary" : "bg-track",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-6 rounded-full bg-card shadow-sm transition-transform",
          on && "translate-x-5",
        )}
      />
    </button>
  );
}

const POLICIES: { id: LockPolicy; title: string; badge: string }[] = [
  { id: "standard", title: "Standard Mode", badge: "Flexible" },
  { id: "strict", title: "Strict Mode", badge: "Committed" },
  { id: "custom", title: "Custom Mode", badge: "Tailored" },
];

export function DeepFocusScreen() {
  const f = useFocus();
  const isAndroid = f.ready && isCapacitorAndroid();
  const cfg = f.deepFocusConfig;
  const perms = f.deepFocusPermissions;

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<AppCategory | "All">("All");
  const [permissionSheetOpen, setPermissionSheetOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (!isAndroid) return;
    if (f.deepFocusInstalledApps.length === 0 && !f.deepFocusLoadingApps) {
      void f.refreshInstalledApps();
    }
    void f.refreshDeepFocusStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAndroid]);

  const selectedSet = useMemo(() => new Set(cfg.selectedPackages), [cfg.selectedPackages]);

  const filteredApps = useMemo(
    () => filterInstalledApps(f.deepFocusInstalledApps, query, categoryFilter),
    [f.deepFocusInstalledApps, query, categoryFilter],
  );

  const groupedApps = useMemo(() => groupInstalledAppsByCategory(filteredApps), [filteredApps]);

  const togglePackage = (packageName: string) => {
    if (selectedSet.has(packageName)) {
      f.setDeepFocusSelectedPackages(cfg.selectedPackages.filter((p) => p !== packageName));
    } else {
      f.setDeepFocusSelectedPackages([...cfg.selectedPackages, packageName]);
    }
  };

  const allVisibleSelected =
    filteredApps.length > 0 && filteredApps.every((a) => selectedSet.has(a.packageName));

  const handleToggleSelectVisible = () => {
    if (allVisibleSelected) {
      f.setDeepFocusSelectedPackages(removeSelectedApps(cfg.selectedPackages, filteredApps));
    } else {
      f.setDeepFocusSelectedPackages(mergeSelectedApps(cfg.selectedPackages, filteredApps));
    }
  };

  const handleSaveProfile = () => {
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    const profile: DeepFocusProfile = {
      id: `prof_${Date.now()}`,
      name: trimmed.slice(0, 40),
      packages: cfg.selectedPackages,
      lockPolicy: cfg.lockPolicy,
      customConfig: cfg.customConfig,
      updatedAt: Date.now(),
    };
    f.saveDeepFocusProfile(profile, true);
    setNewProfileName("");
    setProfileSheetOpen(false);
  };

  const sessionRunningOrPaused =
    f.timer.kind === "focus" && (f.timer.status === "running" || f.timer.status === "paused");

  return (
    <div className="screen-in min-h-dvh pb-16">
      <Header back />

      <div className="mt-2 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Deep Focus</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pause distracting apps on Android while your focus timer runs.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary tabular-nums">
          {cfg.selectedPackages.length} selected
        </span>
      </div>

      {/* Master Deep Focus enable card */}
      <Card className="mt-5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FolderLock className="size-4 shrink-0 text-primary" />
              <p className="text-[15px] font-semibold">Enable Deep Focus</p>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {cfg.enabled
                ? `${cfg.selectedPackages.length} app${cfg.selectedPackages.length === 1 ? "" : "s"} queued · ${formatLockPolicyLabel(cfg.lockPolicy)}`
                : "Automatically guard against selected apps when you start focusing."}
            </p>
          </div>
          <Toggle
            label="Enable Deep Focus"
            on={cfg.enabled}
            disabled={f.deepFocusStrictLockActive}
            onChange={(next) => {
              f.setDeepFocusEnabled(next);
              if (next && isAndroid && !perms.accessibilityEnabled) {
                setPermissionSheetOpen(true);
              }
            }}
          />
        </div>

        {/* Permission revocation or setup notice on Android */}
        {isAndroid &&
          (f.deepFocusRevokedMidSession || (cfg.enabled && !perms.accessibilityEnabled)) && (
            <div className="mt-4 rounded-2xl border border-coral/35 bg-coral/10 p-3.5 text-xs">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-coral" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">
                    {f.deepFocusRevokedMidSession
                      ? "Accessibility permission was turned off"
                      : "Accessibility permission needed to block apps"}
                  </p>
                  <p className="mt-1 leading-relaxed text-muted-foreground">
                    Focus will never claim blocking is active without permission. Grant Focus Deep
                    Focus App Guard in Android Accessibility Settings to detect blocked apps.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void requestAccessibilityPermissionNative()}
                      className="press min-h-11 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground"
                    >
                      Open Accessibility Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => setPermissionSheetOpen(true)}
                      className="press min-h-11 rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground"
                    >
                      How it works
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        {isAndroid && perms.accessibilityEnabled && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-border bg-secondary/45 px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium text-foreground">
              <CheckCircle2 className="size-4 shrink-0 text-primary" />
              App Guard ready
              {!perms.serviceConnected && " (waiting for system bind)"}
            </span>
            <button
              type="button"
              onClick={() => setPermissionSheetOpen(true)}
              className="press min-h-9 px-2 font-semibold text-primary"
            >
              Permissions
            </button>
          </div>
        )}
      </Card>

      {/* Honest Web/PWA Platform Notice (zero fake apps) */}
      {!isAndroid && f.ready && (
        <Card className="mt-3 border-primary/25 bg-primary-soft/45">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Android app required for real app blocking</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Web browsers cannot inspect or restrict other installed apps on your device. Focus
                never shows fake app lists—install the Focus Android app to pick real installed
                apps. Your timer, lock policy preference, and stats still work normally here.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Lock Policy Configuration */}
      <section aria-labelledby="policy-heading" className="mt-6">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 id="policy-heading" className="text-xs font-medium text-muted-foreground">
            Lock policy
          </h2>
          {sessionRunningOrPaused && (
            <span className="text-[11px] font-medium text-primary">
              Applies cleanly to next session
            </span>
          )}
        </div>

        <div className="space-y-2.5" role="radiogroup" aria-label="Deep Focus lock policy">
          {POLICIES.map((pol) => {
            const selected = cfg.lockPolicy === pol.id;
            return (
              <button
                key={pol.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={f.deepFocusStrictLockActive}
                onClick={() => f.setDeepFocusLockPolicy(pol.id)}
                className={cn(
                  "press flex min-h-14 w-full items-start gap-3 rounded-[22px] border p-4 text-left transition-colors disabled:opacity-60",
                  selected
                    ? "border-primary bg-primary-soft"
                    : "border-border bg-card hover:bg-secondary/40",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/40",
                  )}
                >
                  {selected && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-semibold text-foreground">{pol.title}</span>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {pol.badge}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    {formatLockPolicyDescription(pol.id, cfg.customConfig)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {cfg.lockPolicy === "strict" && (
          <div className="mt-3 rounded-2xl border border-primary/30 bg-card p-3.5 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="leading-relaxed text-muted-foreground">
                <p className="font-semibold text-foreground">Strict Mode note</p>
                <p className="mt-0.5">
                  During an active Strict session, pause and end controls are locked until the timer
                  completes. Emergency calls, Phone, and Android Settings remain reachable, and a
                  5-second hold emergency exit is always available if needed.
                </p>
              </div>
            </div>
          </div>
        )}

        {cfg.lockPolicy === "custom" && (
          <Card className="mt-3 py-1">
            <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border py-2.5">
              <div>
                <span className="block text-sm font-medium">Unblock when paused</span>
                <span className="text-xs text-muted-foreground">
                  Allow access to selected apps if you pause the timer
                </span>
              </div>
              <Toggle
                label="Unblock when paused"
                on={cfg.customConfig.allowPause}
                onChange={(v) =>
                  f.setDeepFocusLockPolicy("custom", { ...cfg.customConfig, allowPause: v })
                }
              />
            </div>
            <div className="flex min-h-14 items-center justify-between gap-3 py-2.5">
              <div>
                <span className="block text-sm font-medium">Allow early end</span>
                <span className="text-xs text-muted-foreground">
                  Turn off to require the 5s emergency hold before ending early
                </span>
              </div>
              <Toggle
                label="Allow early end"
                on={cfg.customConfig.allowEndEarly}
                onChange={(v) =>
                  f.setDeepFocusLockPolicy("custom", { ...cfg.customConfig, allowEndEarly: v })
                }
              />
            </div>
          </Card>
        )}
      </section>

      {/* Saved Profiles */}
      <section aria-labelledby="profiles-heading" className="mt-6">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 id="profiles-heading" className="text-xs font-medium text-muted-foreground">
            Saved profiles
          </h2>
          <button
            type="button"
            onClick={() => setProfileSheetOpen(true)}
            className="press flex min-h-11 items-center gap-1 text-xs font-semibold text-primary"
          >
            <BookmarkPlus className="size-3.5" />
            Save current
          </button>
        </div>

        {cfg.profiles.length === 0 ? (
          <Card className="py-4 text-center">
            <Layers className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-2 text-xs text-muted-foreground">
              Save app sets and lock modes as reusable profiles like Study or Social Detox.
            </p>
          </Card>
        ) : (
          <div className="space-y-2">
            {cfg.profiles.map((prof) => {
              const isActive = cfg.activeProfileId === prof.id;
              return (
                <Card
                  key={prof.id}
                  className={cn(
                    "flex items-center justify-between gap-3 p-3.5",
                    isActive && "border-primary/40 bg-primary-soft/35",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => f.applyDeepFocusProfile(prof.id)}
                    className="press flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"
                  >
                    <span className="truncate text-sm font-semibold">{prof.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {prof.packages.length} apps · {formatLockPolicyLabel(prof.lockPolicy)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete profile ${prof.name}`}
                    onClick={() => f.deleteDeepFocusProfile(prof.id)}
                    className="press flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-coral"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Installed Android Apps Selector */}
      {isAndroid && (
        <section aria-labelledby="apps-heading" className="mt-6">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 id="apps-heading" className="text-xs font-medium text-muted-foreground">
              Installed apps ({f.deepFocusInstalledApps.length})
            </h2>
            <button
              type="button"
              onClick={() => void f.refreshInstalledApps()}
              disabled={f.deepFocusLoadingApps}
              className="press flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw
                className={cn("size-3.5", f.deepFocusLoadingApps && "animate-spin text-primary")}
              />
              Refresh
            </button>
          </div>

          <Card className="p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search installed apps"
                placeholder="Search installed apps..."
                className="h-11 w-full rounded-full border border-border bg-secondary/45 pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
              />
            </div>

            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {(["All", ...APP_CATEGORIES] as const).map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={cn(
                      "press min-h-11 shrink-0 rounded-full border px-3.5 text-xs font-medium whitespace-nowrap transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-foreground"
                        : "border-border bg-secondary/40 text-muted-foreground",
                    )}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <button
                type="button"
                onClick={handleToggleSelectVisible}
                disabled={filteredApps.length === 0}
                className="press min-h-11 px-1 font-semibold text-primary disabled:opacity-40"
              >
                {allVisibleSelected
                  ? `Deselect visible (${filteredApps.length})`
                  : `Select all eligible (${filteredApps.length})`}
              </button>
              {cfg.selectedPackages.length > 0 && (
                <button
                  type="button"
                  onClick={() => f.setDeepFocusSelectedPackages([])}
                  className="press min-h-11 px-1 font-medium text-muted-foreground hover:text-coral"
                >
                  Clear all ({cfg.selectedPackages.length})
                </button>
              )}
            </div>
          </Card>

          {f.deepFocusLoadingApps && f.deepFocusInstalledApps.length === 0 ? (
            <Card className="mt-3 py-8 text-center text-xs text-muted-foreground">
              Loading installed apps from Android...
            </Card>
          ) : groupedApps.length === 0 ? (
            <Card className="mt-3 py-8 text-center text-xs text-muted-foreground">
              {f.deepFocusInstalledApps.length === 0
                ? "No eligible launchable apps were found on this device."
                : "No installed apps matched your search or category filter."}
            </Card>
          ) : (
            <div className="mt-3 space-y-4">
              {groupedApps.map((group) => (
                <div key={group.category}>
                  <p className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">
                    {group.category} ({group.apps.length})
                  </p>
                  <Card className="divide-y divide-border p-1">
                    {group.apps.map((app) => {
                      const isSelected = selectedSet.has(app.packageName);
                      return (
                        <button
                          key={app.packageName}
                          type="button"
                          onClick={() => togglePackage(app.packageName)}
                          aria-pressed={isSelected}
                          className="press flex min-h-15 w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-secondary/40"
                        >
                          {app.iconBase64 ? (
                            <img
                              src={app.iconBase64}
                              alt=""
                              className="size-9 shrink-0 rounded-xl border border-border object-cover"
                            />
                          ) : (
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-xs font-bold text-foreground">
                              {app.appName.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground">
                              {app.appName}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {app.category}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-secondary/50",
                            )}
                          >
                            {isSelected && <Check className="size-3.5" strokeWidth={2.75} />}
                          </span>
                        </button>
                      );
                    })}
                  </Card>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Privacy, Permissions & Data Reset */}
      <section aria-labelledby="privacy-df-heading" className="mt-6">
        <p id="privacy-df-heading" className="mb-2 px-1 text-xs font-medium text-muted-foreground">
          Privacy &amp; device permissions
        </p>
        <Card className="divide-y divide-border py-1">
          <button
            type="button"
            onClick={() => setPermissionSheetOpen(true)}
            className="press flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="size-4 shrink-0 text-primary" />
              <div>
                <span className="block text-[15px]">Permission &amp; privacy guide</span>
                <span className="text-xs text-muted-foreground">
                  Why app list and Accessibility access are requested—and stored only on-device
                </span>
              </div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>

          {isAndroid && (
            <button
              type="button"
              onClick={() => void requestUsageAccessNative()}
              className="press flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left"
            >
              <div className="flex items-center gap-3">
                <SlidersHorizontal className="size-4 shrink-0 text-primary" />
                <div>
                  <span className="block text-[15px]">Usage Access (optional OEM helper)</span>
                  <span className="text-xs text-muted-foreground">
                    {perms.usageAccessGranted
                      ? "Granted"
                      : "Optional fallback on restrictive OEM devices"}
                  </span>
                </div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}

          <button
            type="button"
            disabled={f.deepFocusStrictLockActive}
            onClick={() => setConfirmClearOpen(true)}
            className="press flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left text-coral disabled:opacity-40"
          >
            <div className="flex items-center gap-3">
              <Lock className="size-4 shrink-0" />
              <div>
                <span className="block text-[15px] font-medium">
                  Disable &amp; clear Deep Focus data
                </span>
                <span className="text-xs text-muted-foreground">
                  Removes selected apps, profiles, and local distraction counts
                </span>
              </div>
            </div>
            <ChevronRight className="size-4 shrink-0" />
          </button>
        </Card>
      </section>

      {/* Permission & Privacy Onboarding Sheet */}
      <Sheet
        open={permissionSheetOpen}
        onClose={() => setPermissionSheetOpen(false)}
        ariaLabel="Deep Focus permissions and privacy"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">How Deep Focus works</h2>
          <button
            type="button"
            onClick={() => setPermissionSheetOpen(false)}
            aria-label="Close permission guide"
            className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs leading-relaxed text-muted-foreground">
          <div className="rounded-2xl border border-border bg-secondary/40 p-3.5">
            <p className="font-semibold text-foreground">1. Installed app list (on-device only)</p>
            <p className="mt-1">
              Focus queries Android&apos;s launcher apps locally using standard launcher intent
              visibility so you can choose which distracting apps to pause. Your app list never
              leaves your phone.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-secondary/40 p-3.5">
            <p className="font-semibold text-foreground">
              2. Accessibility Service (
              {perms.accessibilityEnabled ? "Enabled" : "Required on Android"})
            </p>
            <p className="mt-1">
              Focus only listens for foreground app window changes while an active Deep Focus timer
              is running. <strong className="text-foreground">canRetrieveWindowContent</strong> is
              disabled—Focus cannot read messages, passwords, or screen text, and never blocks
              calls, Emergency Dialer, or Android Settings.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-secondary/40 p-3.5">
            <p className="font-semibold text-foreground">3. Instant user control</p>
            <p className="mt-1">
              You can turn off Accessibility access anytime in Android Settings or wipe all local
              Deep Focus data from this screen.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-2">
          {isAndroid && (
            <>
              <PillButton
                onClick={() => {
                  void requestAccessibilityPermissionNative();
                }}
              >
                {perms.accessibilityEnabled
                  ? "Open Accessibility Settings"
                  : "Enable Focus Deep Focus Guard"}
              </PillButton>
              {!perms.batteryOptimizationIgnored && (
                <PillButton
                  variant="outline"
                  onClick={() => void openNativeBatteryOptimizationSettings()}
                >
                  Allow unrestricted background timer
                </PillButton>
              )}
              <PillButton
                variant="ghost"
                onClick={() => {
                  void f.refreshDeepFocusStatus();
                  setPermissionSheetOpen(false);
                }}
              >
                Check permission status
              </PillButton>
            </>
          )}
          {!isAndroid && (
            <PillButton variant="outline" onClick={() => setPermissionSheetOpen(false)}>
              Got it
            </PillButton>
          )}
        </div>
      </Sheet>

      {/* Save Profile Sheet */}
      <Sheet
        open={profileSheetOpen}
        onClose={() => setProfileSheetOpen(false)}
        ariaLabel="Save Deep Focus profile"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Save blocking profile</h2>
          <button
            type="button"
            onClick={() => setProfileSheetOpen(false)}
            aria-label="Close save profile"
            className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Saves your {cfg.selectedPackages.length} selected apps and{" "}
          {formatLockPolicyLabel(cfg.lockPolicy)} for quick switching later.
        </p>
        <input
          type="text"
          value={newProfileName}
          maxLength={40}
          onChange={(e) => setNewProfileName(e.target.value)}
          placeholder="Profile name (e.g. Study Lock)"
          aria-label="Profile name"
          className="mt-4 h-12 w-full rounded-2xl border border-border bg-secondary/45 px-4 text-sm text-foreground focus:border-primary focus:outline-hidden"
        />
        <div className="mt-5 space-y-2">
          <PillButton disabled={!newProfileName.trim()} onClick={handleSaveProfile}>
            Save profile
          </PillButton>
          <PillButton variant="ghost" onClick={() => setProfileSheetOpen(false)}>
            Cancel
          </PillButton>
        </div>
      </Sheet>

      {/* Clear Deep Focus Data Confirmation */}
      <Sheet
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        ariaLabel="Clear Deep Focus data"
      >
        <h2 className="text-xl font-semibold">Clear Deep Focus data?</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This turns off Deep Focus and deletes your selected apps, saved profiles, and distraction
          blocking statistics from this device.
        </p>
        <div className="mt-6 space-y-2">
          <PillButton
            variant="danger"
            onClick={() => {
              void f.clearDeepFocusData();
              setConfirmClearOpen(false);
            }}
          >
            Disable &amp; clear data
          </PillButton>
          <PillButton variant="ghost" onClick={() => setConfirmClearOpen(false)}>
            Cancel
          </PillButton>
        </div>
      </Sheet>
    </div>
  );
}
