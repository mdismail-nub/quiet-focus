import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronRight,
  FolderLock,
  Info,
  Layers,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  Settings2,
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
  hasLiveBlockingCapability,
  isDeepFocusServiceReady,
  mergeSelectedApps,
  removeSelectedApps,
  type AppCategory,
  type DeepFocusProfile,
  type LockPolicy,
} from "@/lib/deep-focus";
import {
  isCapacitorAndroid,
  openAccessibilitySettingsNative,
  openAppDetailsSettingsNative,
  openExactAlarmSettingsNative,
  openNativeBatteryOptimizationSettings,
  openNativeNotificationSettings,
  requestUsageAccessNative,
} from "@/lib/capacitor-native";
import { Card, Header, PillButton, Sheet } from "@/components/ui-kit";
import { cn, pluralize } from "@/lib/utils";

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
      className="press relative inline-flex min-h-11 min-w-12 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
    >
      <span
        className={cn(
          "relative block h-7 w-12 rounded-full transition-colors",
          on ? "bg-primary" : "bg-track",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-6 rounded-full bg-card shadow-sm transition-transform",
            on && "translate-x-5",
          )}
        />
      </span>
    </button>
  );
}

const POLICIES: { id: LockPolicy; title: string; badge: string }[] = [
  { id: "standard", title: "Standard Mode", badge: "Flexible" },
  { id: "strict", title: "Strict Mode", badge: "Committed" },
  { id: "custom", title: "Custom Mode", badge: "Tailored" },
];

const WIZARD_TOTAL_STEPS = 11;

export function DeepFocusScreen() {
  const f = useFocus();
  const isAndroid = f.ready && (f.isNativeAndroidRuntime || isCapacitorAndroid());
  const cfg = f.deepFocusConfig;
  const perms = f.deepFocusPermissions;
  const liveCapable = hasLiveBlockingCapability(perms);
  const serviceReady = isDeepFocusServiceReady(perms) && f.deepFocusAppDiscoveryAvailable;

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<AppCategory | "All">("All");
  const [permissionSheetOpen, setPermissionSheetOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [accessibilityDisclosureAccepted, setAccessibilityDisclosureAccepted] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<DeepFocusProfile | null>(null);
  const [newProfileName, setNewProfileName] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (!isAndroid) return;
    void f.refreshDeepFocusStatus();
    void f.refreshInstalledApps();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        void f.refreshDeepFocusStatus();
        void f.refreshInstalledApps();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAndroid]);

  const selectedSet = useMemo(() => new Set(cfg.selectedPackages), [cfg.selectedPackages]);
  const appNameByPkg = useMemo(() => {
    const map = new Map<string, string>();
    for (const app of f.deepFocusInstalledApps) {
      map.set(app.packageName, app.appName);
    }
    return map;
  }, [f.deepFocusInstalledApps]);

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

  const openCreateProfileSheet = () => {
    setEditingProfile(null);
    setNewProfileName("");
    setProfileSheetOpen(true);
  };

  const openRenameProfileSheet = (prof: DeepFocusProfile) => {
    setEditingProfile(prof);
    setNewProfileName(prof.name);
    setProfileSheetOpen(true);
  };

  const handleSaveProfile = () => {
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    if (editingProfile) {
      f.saveDeepFocusProfile(
        {
          ...editingProfile,
          name: trimmed.slice(0, 40),
          updatedAt: Date.now(),
        },
        cfg.activeProfileId === editingProfile.id,
      );
    } else {
      const profile: DeepFocusProfile = {
        id: `prof_${Date.now()}`,
        name: trimmed.slice(0, 40),
        packages: cfg.selectedPackages,
        lockPolicy: cfg.lockPolicy,
        customConfig: cfg.customConfig,
        updatedAt: Date.now(),
      };
      f.saveDeepFocusProfile(profile, true);
    }
    setNewProfileName("");
    setEditingProfile(null);
    setProfileSheetOpen(false);
  };

  const openSetupWizard = (initialStep = 1) => {
    setWizardStep(initialStep);
    if (perms.accessibilityEnabled) {
      setAccessibilityDisclosureAccepted(true);
    }
    setPermissionSheetOpen(true);
  };

  const sessionRunningOrPaused =
    f.timer.kind === "focus" && (f.timer.status === "running" || f.timer.status === "paused");

  const notificationsGranted = perms.notificationsGranted ?? f.notificationPermission === "granted";
  const exactAlarmGranted = perms.exactAlarmGranted ?? true;
  const backgroundReady = perms.batteryOptimizationIgnored && exactAlarmGranted;
  const showRestrictedSettingsGuide =
    isAndroid &&
    !perms.accessibilityEnabled &&
    (Boolean(perms.mayNeedRestrictedSettings) || (perms.sdkInt ?? 0) >= 33);

  const overallReadinessLabel =
    f.deepFocusBlockingNow && liveCapable ? "Active" : serviceReady ? "Ready" : "Needs setup";

  return (
    <div className="screen-in min-h-dvh pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      <Header back />

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[26px] font-semibold tracking-tight sm:text-3xl">Deep Focus</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pause distracting apps on Android while your focus timer runs.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary tabular-nums">
          {cfg.selectedPackages.length} selected
        </span>
      </div>

      <div className="mt-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className={cn("min-w-0", isAndroid ? "lg:col-span-6" : "lg:col-span-7")}>
          {/* Master Deep Focus enable card */}
          <Card>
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
                  if (
                    next &&
                    isAndroid &&
                    (!perms.accessibilityEnabled || !perms.serviceConnected)
                  ) {
                    openSetupWizard(perms.accessibilityEnabled ? 6 : 3);
                  }
                }}
              />
            </div>

            {/* Permission revocation or guided setup notice on Android */}
            {isAndroid && (f.deepFocusRevokedMidSession || !liveCapable) && (
              <div className="mt-4 rounded-2xl border border-coral/35 bg-coral/10 p-3.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-coral" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-foreground">
                      {f.deepFocusRevokedMidSession
                        ? "Accessibility permission was turned off"
                        : perms.accessibilityEnabled && !perms.serviceConnected
                          ? "Accessibility service enabled — service disconnected"
                          : "Accessibility permission needed to block apps"}
                    </p>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      {perms.accessibilityEnabled && !perms.serviceConnected
                        ? "Android lists Focus as enabled, but the Accessibility service is not bound right now. Toggle Focus Deep Focus App Guard off and back on in Accessibility Settings, or grant Usage Access as backup."
                        : "Focus never claims blocking is active without an active Accessibility connection. Review the disclosure and enable Focus Deep Focus App Guard."}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openSetupWizard(perms.accessibilityEnabled ? 6 : 3)}
                        className="press min-h-11 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                      >
                        Setup wizard
                      </button>
                      <button
                        type="button"
                        onClick={() => void openAccessibilitySettingsNative()}
                        className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground"
                      >
                        Open Accessibility Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void f.refreshDeepFocusStatus();
                          void f.refreshInstalledApps();
                        }}
                        className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground"
                      >
                        Refresh status
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Android 13+ Restricted Settings Guidance */}
            {showRestrictedSettingsGuide && (
              <div
                data-testid="restricted-settings-guide"
                className="mt-3 rounded-2xl border border-primary/30 bg-primary-soft/45 p-3.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-foreground">
                      See &ldquo;Restricted setting&rdquo; on Android{" "}
                      {perms.androidVersionName || "13+"}?
                    </p>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      Android disables Accessibility toggles by default for APKs installed outside
                      Google Play. If the switch is grayed out:
                    </p>
                    <ol className="mt-2 list-inside list-decimal space-y-1 text-muted-foreground">
                      <li>
                        Tap <strong className="text-foreground">Open App Info</strong> below.
                      </li>
                      <li>
                        Tap the <strong className="text-foreground">3-dot menu (⋮)</strong> in the
                        top-right corner and choose{" "}
                        <strong className="text-foreground">Allow restricted settings</strong>.
                      </li>
                      <li>
                        Return and tap{" "}
                        <strong className="text-foreground">Open Accessibility Settings</strong> to
                        turn on{" "}
                        <strong className="text-foreground">Focus Deep Focus App Guard</strong>.
                      </li>
                    </ol>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void openAppDetailsSettingsNative()}
                        className="press min-h-11 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-ink-foreground"
                      >
                        Open App Info
                      </button>
                      <button
                        type="button"
                        onClick={() => void openAccessibilitySettingsNative()}
                        className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground"
                      >
                        Open Accessibility Settings
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isAndroid && liveCapable && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-secondary/45 px-3.5 py-2.5 text-xs">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <CheckCircle2 className="size-4 shrink-0 text-primary" />
                  {f.deepFocusBlockingNow ? "Deep Focus blocking active" : "App Guard ready"}
                  {!perms.serviceConnected && perms.usageAccessGranted && " (Usage Access backup)"}
                </span>
                <button
                  type="button"
                  onClick={() => openSetupWizard(11)}
                  className="press min-h-10 px-2 font-semibold text-primary"
                >
                  Setup &amp; permissions
                </button>
              </div>
            )}
          </Card>

          {/* Android Native Diagnostic Status Indicators (8 explicit capabilities) */}
          {isAndroid && (
            <Card className="mt-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Android protection diagnostics
                  </p>
                  {perms.sdkInt ? (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Android {perms.androidVersionName || `API ${perms.sdkInt}`} (SDK{" "}
                      {perms.sdkInt})
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openSetupWizard(1)}
                    className="press inline-flex min-h-10 items-center gap-1 rounded-full border border-border bg-secondary/50 px-3 text-xs font-medium text-foreground"
                  >
                    <Settings2 className="size-3.5 text-primary" />
                    Wizard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void f.refreshDeepFocusStatus();
                      void f.refreshInstalledApps();
                    }}
                    className="press inline-flex min-h-10 items-center gap-1 px-1.5 text-xs font-medium text-primary"
                  >
                    <RefreshCw className="size-3.5" />
                    Re-check
                  </button>
                </div>
              </div>

              <div
                data-testid="android-diagnostic-grid"
                className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2"
              >
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Android native support: </span>
                  <strong className="text-primary">Native active</strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">App discovery: </span>
                  <strong
                    className={
                      f.deepFocusAppDiscoveryAvailable && perms.appVisibilityReady
                        ? "text-primary"
                        : "text-coral"
                    }
                  >
                    {f.deepFocusAppDiscoveryAvailable && perms.appVisibilityReady
                      ? "Available"
                      : "Unavailable"}
                  </strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Accessibility permission: </span>
                  <strong className={perms.accessibilityEnabled ? "text-primary" : "text-coral"}>
                    {perms.accessibilityEnabled ? "Enabled" : "Disabled"}
                  </strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Accessibility service connection: </span>
                  <strong className={perms.serviceConnected ? "text-primary" : "text-coral"}>
                    {perms.serviceConnected ? "Connected" : "Disconnected"}
                  </strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Usage access: </span>
                  <strong className={perms.usageAccessGranted ? "text-primary" : "text-foreground"}>
                    {perms.usageAccessGranted ? "Granted" : "Optional backup"}
                  </strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Background timer readiness: </span>
                  <strong className={backgroundReady ? "text-primary" : "text-foreground"}>
                    {backgroundReady
                      ? "Ready"
                      : !exactAlarmGranted
                        ? "Approximate alarms"
                        : "Battery optimized"}
                  </strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Notification permission: </span>
                  <strong className={notificationsGranted ? "text-primary" : "text-coral"}>
                    {notificationsGranted ? "Granted" : "Not granted"}
                  </strong>
                </div>
                <div className="rounded-xl border border-border bg-secondary/35 px-3 py-2">
                  <span className="text-muted-foreground">Overall Deep Focus: </span>
                  <strong className={serviceReady ? "text-primary" : "text-coral"}>
                    {overallReadinessLabel}
                  </strong>
                </div>
              </div>

              {!serviceReady && (
                <ol className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
                  <li>
                    <strong className="text-foreground">Step 1:</strong> Review the Accessibility
                    disclosure and enable{" "}
                    <strong className="text-foreground">Focus Deep Focus App Guard</strong>.
                  </li>
                  <li>
                    <strong className="text-foreground">Step 2:</strong> On Android 13+ sideloaded
                    builds, allow restricted settings in{" "}
                    <strong className="text-foreground">App Info</strong> first if Accessibility is
                    disabled.
                  </li>
                  <li>
                    <strong className="text-foreground">Step 3:</strong> Confirm both{" "}
                    <strong className="text-foreground">Enabled</strong> and{" "}
                    <strong className="text-foreground">Connected</strong> above, then select apps
                    below.
                  </li>
                </ol>
              )}
            </Card>
          )}

          {/* Honest Web/PWA Platform Notice (zero fake apps) */}
          {!isAndroid && f.ready && (
            <Card className="mt-3 border-primary/25 bg-primary-soft/45">
              <div className="flex items-start gap-3">
                <Smartphone className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    Android app required for real app blocking
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Web browsers cannot inspect or restrict other installed apps on your device.
                    Focus never shows fake app lists—install the Focus Android app to pick real
                    installed apps. Your timer, lock policy preference, and stats still work
                    normally here.
                  </p>
                </div>
              </div>
            </Card>
          )}

          {/* Lock Policy Configuration */}
          <section aria-labelledby="policy-heading" className="mt-6">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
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
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold text-foreground">
                          {pol.title}
                        </span>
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
                      During an active Strict session, pause and end controls are locked until the
                      timer completes. Emergency calls, Phone, and Android Settings remain
                      reachable, and a 5-second hold emergency exit is always available if needed.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {cfg.lockPolicy === "custom" && (
              <Card className="mt-3 divide-y divide-border py-1">
                <div className="flex min-h-14 items-center justify-between gap-3 py-2.5">
                  <div>
                    <span className="block text-sm font-medium">Unblock when paused</span>
                    <span className="text-xs text-muted-foreground">
                      Allow access to selected apps if you pause the timer
                    </span>
                  </div>
                  <Toggle
                    label="Unblock when paused"
                    disabled={f.deepFocusStrictLockActive}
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
                      Turn off to block normal stop/reset until the timer completes
                    </span>
                  </div>
                  <Toggle
                    label="Allow early end"
                    disabled={f.deepFocusStrictLockActive}
                    on={cfg.customConfig.allowEndEarly}
                    onChange={(v) =>
                      f.setDeepFocusLockPolicy("custom", { ...cfg.customConfig, allowEndEarly: v })
                    }
                  />
                </div>
                <div className="flex min-h-14 items-center justify-between gap-3 py-2.5">
                  <div>
                    <span className="block text-sm font-medium">Allow 5s emergency exit</span>
                    <span className="text-xs text-muted-foreground">
                      Keep an intentional 5-second hold escape hatch when early end is locked
                    </span>
                  </div>
                  <Toggle
                    label="Allow 5s emergency exit"
                    disabled={f.deepFocusStrictLockActive || cfg.customConfig.allowEndEarly}
                    on={cfg.customConfig.allowEmergencyExit}
                    onChange={(v) =>
                      f.setDeepFocusLockPolicy("custom", {
                        ...cfg.customConfig,
                        allowEmergencyExit: v,
                      })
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
                disabled={f.deepFocusStrictLockActive}
                onClick={openCreateProfileSheet}
                className="press flex min-h-11 items-center gap-1 text-xs font-semibold text-primary disabled:opacity-40"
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
                  const isModified =
                    isActive &&
                    (prof.lockPolicy !== cfg.lockPolicy ||
                      prof.packages.length !== cfg.selectedPackages.length ||
                      prof.packages.some((p) => !selectedSet.has(p)) ||
                      prof.customConfig.allowPause !== cfg.customConfig.allowPause ||
                      prof.customConfig.allowEndEarly !== cfg.customConfig.allowEndEarly ||
                      prof.customConfig.allowEmergencyExit !== cfg.customConfig.allowEmergencyExit);
                  return (
                    <Card
                      key={prof.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 p-3.5",
                        isActive && "border-primary/40 bg-primary-soft/35",
                      )}
                    >
                      <button
                        type="button"
                        disabled={f.deepFocusStrictLockActive}
                        onClick={() => f.applyDeepFocusProfile(prof.id)}
                        className="press flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left disabled:opacity-60"
                      >
                        <span className="truncate text-sm font-semibold">
                          {prof.name}
                          {isActive && (
                            <span className="ml-1.5 text-[11px] font-medium text-primary">
                              · Active
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {pluralize(prof.packages.length, "app")} ·{" "}
                          {formatLockPolicyLabel(prof.lockPolicy)}
                        </span>
                      </button>
                      {isModified && !f.deepFocusStrictLockActive && (
                        <button
                          type="button"
                          onClick={() =>
                            f.saveDeepFocusProfile(
                              {
                                ...prof,
                                packages: cfg.selectedPackages,
                                lockPolicy: cfg.lockPolicy,
                                customConfig: cfg.customConfig,
                                updatedAt: Date.now(),
                              },
                              true,
                            )
                          }
                          className="press min-h-10 rounded-full border border-primary/40 bg-card px-2.5 text-[11px] font-semibold text-primary"
                        >
                          Update
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Rename profile ${prof.name}`}
                        disabled={f.deepFocusStrictLockActive}
                        onClick={() => openRenameProfileSheet(prof)}
                        className="press flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete profile ${prof.name}`}
                        disabled={f.deepFocusStrictLockActive}
                        onClick={() => f.deleteDeepFocusProfile(prof.id)}
                        className="press flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-coral disabled:opacity-40"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className={cn("min-w-0", isAndroid ? "lg:col-span-6" : "lg:col-span-5")}>
          {/* Selected apps quick summary strip (even while filtering) */}
          {cfg.selectedPackages.length > 0 && (
            <Card className="mt-6 p-3.5 lg:mt-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Selected apps ({cfg.selectedPackages.length})
                </span>
                {!f.deepFocusStrictLockActive && (
                  <button
                    type="button"
                    onClick={() => f.setDeepFocusSelectedPackages([])}
                    className="press min-h-10 px-1.5 text-xs font-medium text-muted-foreground hover:text-coral"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cfg.selectedPackages.map((pkg) => {
                  const displayName =
                    appNameByPkg.get(pkg) || f.deepFocusStats.appNamesByPackage[pkg] || pkg;
                  return (
                    <button
                      key={pkg}
                      type="button"
                      disabled={f.deepFocusStrictLockActive}
                      onClick={() => togglePackage(pkg)}
                      aria-label={`Remove ${displayName}`}
                      className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-3 py-1 text-xs font-medium text-foreground hover:border-coral/40 hover:text-coral disabled:opacity-50"
                    >
                      <span className="max-w-36 truncate">{displayName}</span>
                      <X className="size-3 shrink-0 text-muted-foreground" />
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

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
                    className={cn(
                      "size-3.5",
                      f.deepFocusLoadingApps && "animate-spin text-primary",
                    )}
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

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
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

              {(!f.deepFocusAppDiscoveryAvailable || f.deepFocusAppDiscoveryError) && (
                <Card className="mt-3 border-coral/35 bg-coral/10 p-4 text-xs">
                  <p className="font-semibold text-foreground">Unable to load installed apps</p>
                  <p className="mt-1 text-muted-foreground">
                    {f.deepFocusAppDiscoveryError ||
                      "Android did not return launchable applications. Check App Visibility or retry."}
                  </p>
                  <button
                    type="button"
                    onClick={() => void f.refreshInstalledApps()}
                    className="press mt-3 min-h-11 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    Retry app discovery
                  </button>
                </Card>
              )}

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
            <p
              id="privacy-df-heading"
              className="mb-2 px-1 text-xs font-medium text-muted-foreground"
            >
              Privacy &amp; device permissions
            </p>
            <Card className="divide-y divide-border py-1">
              <button
                type="button"
                onClick={() => openSetupWizard(1)}
                className="press flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left"
              >
                <div className="flex items-center gap-3">
                  <ShieldCheck className="size-4 shrink-0 text-primary" />
                  <div>
                    <span className="block text-[15px]">Interactive setup &amp; privacy guide</span>
                    <span className="text-xs text-muted-foreground">
                      Step-by-step setup, Restricted Settings help, and prominent Accessibility
                      disclosure
                    </span>
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>

              {isAndroid && (
                <>
                  <button
                    type="button"
                    onClick={() => void openAppDetailsSettingsNative()}
                    className="press flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left"
                  >
                    <div className="flex items-center gap-3">
                      <Info className="size-4 shrink-0 text-primary" />
                      <div>
                        <span className="block text-[15px]">
                          App Info &amp; Restricted Settings
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Allow restricted settings on Android 13+ sideloaded APKs via 3-dot menu
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void requestUsageAccessNative()}
                    className="press flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left"
                  >
                    <div className="flex items-center gap-3">
                      <SlidersHorizontal className="size-4 shrink-0 text-primary" />
                      <div>
                        <span className="block text-[15px]">
                          Usage Access (optional OEM helper)
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {perms.usageAccessGranted
                            ? "Granted"
                            : "Optional fallback when Accessibility Service is unavailable"}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </>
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
        </div>
      </div>

      {/* Interactive Universal Setup & Verification Wizard Sheet (Steps 1–11) */}
      <Sheet
        open={permissionSheetOpen}
        onClose={() => setPermissionSheetOpen(false)}
        ariaLabel="Deep Focus universal setup wizard"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-primary uppercase">
              Step {wizardStep} of {WIZARD_TOTAL_STEPS}
            </p>
            <h2 className="text-xl font-semibold">Deep Focus setup</h2>
          </div>
          <button
            type="button"
            onClick={() => setPermissionSheetOpen(false)}
            aria-label="Close setup wizard"
            className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-primary transition-all duration-200"
            style={{ width: `${Math.round((wizardStep / WIZARD_TOTAL_STEPS) * 100)}%` }}
          />
        </div>

        <div className="mt-4 max-h-[55dvh] space-y-3 overflow-y-auto pr-1 text-xs leading-relaxed text-muted-foreground">
          {wizardStep === 1 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">Welcome to Deep Focus</p>
              <p className="mt-1.5">
                Deep Focus works on Android 10–16+ devices using standard Android system APIs. When
                you open a selected distracting app during an active focus block, Focus gently
                displays a focus return screen instead.
              </p>
              <p className="mt-2">
                Phone calls, Emergency Dialer, your home launcher, keyboards, and Android Settings
                always remain reachable.
              </p>
            </div>
          )}

          {wizardStep === 2 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Local App Discovery ({perms.appVisibilityReady ? "Available" : "Check visibility"})
              </p>
              <p className="mt-1.5">
                Focus uses standard <code className="text-foreground">MAIN/LAUNCHER</code> Android
                intent visibility to list your launchable apps locally—your app list stays private
                on this device and is never uploaded.
              </p>
              {isAndroid && (
                <button
                  type="button"
                  onClick={() => void f.refreshInstalledApps()}
                  className="press mt-3 min-h-11 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground"
                >
                  Verify installed apps ({f.deepFocusInstalledApps.length} found)
                </button>
              )}
            </div>
          )}

          {wizardStep === 3 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Accessibility API Prominent Disclosure
              </p>
              <p className="mt-1.5">
                Focus requests the optional Android Accessibility Service solely to observe{" "}
                <strong className="text-foreground">TYPE_WINDOW_STATE_CHANGED</strong> foreground
                app transitions while your focus timer is actively running.
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1">
                <li>
                  <strong className="text-foreground">canRetrieveWindowContent</strong> is
                  disabled—Focus cannot read messages, screen text, passwords, or taps.
                </li>
                <li>No telemetry, contacts, or app lists ever leave your device.</li>
                <li>You can disable this service anytime in Android Accessibility Settings.</li>
              </ul>
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={accessibilityDisclosureAccepted}
                  onChange={(e) => setAccessibilityDisclosureAccepted(e.target.checked)}
                  className="size-4 accent-primary"
                />
                <span>
                  I understand and consent to foreground app window detection for blocking.
                </span>
              </label>
            </div>
          )}

          {wizardStep === 4 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Android 13+ Restricted Settings Unlock
              </p>
              <p className="mt-1.5">
                On Android 13, 14, 15, and 16+, APKs installed outside Google Play show a{" "}
                <strong className="text-foreground">&ldquo;Restricted setting&rdquo;</strong> dialog
                on Accessibility switches until explicitly unlocked:
              </p>
              <ol className="mt-2 list-inside list-decimal space-y-1">
                <li>
                  Tap <strong className="text-foreground">Open App Info</strong>.
                </li>
                <li>
                  Tap the <strong className="text-foreground">3-dot menu (⋮)</strong> in the top
                  corner → <strong className="text-foreground">Allow restricted settings</strong>.
                </li>
              </ol>
              {isAndroid && (
                <button
                  type="button"
                  onClick={() => void openAppDetailsSettingsNative()}
                  className="press mt-3 min-h-11 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-ink-foreground"
                >
                  Open App Info
                </button>
              )}
            </div>
          )}

          {wizardStep === 5 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Enable Focus Deep Focus App Guard
              </p>
              <p className="mt-1.5">
                Open Android Accessibility Settings, select{" "}
                <strong className="text-foreground">Focus Deep Focus App Guard</strong> (often under{" "}
                <em>Downloaded apps</em>), and switch it{" "}
                <strong className="text-foreground">On</strong>.
              </p>
              {isAndroid && (
                <button
                  type="button"
                  disabled={!accessibilityDisclosureAccepted && !perms.accessibilityEnabled}
                  onClick={() => void openAccessibilitySettingsNative()}
                  className="press mt-3 min-h-11 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-45"
                >
                  Open Accessibility Settings
                </button>
              )}
              {!accessibilityDisclosureAccepted && !perms.accessibilityEnabled && (
                <p className="mt-2 text-[11px] text-coral">
                  Please acknowledge the disclosure on Step 3 before opening Accessibility Settings.
                </p>
              )}
            </div>
          )}

          {wizardStep === 6 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">Verify Service Connection</p>
              <div className="mt-2 space-y-1.5">
                <p>
                  Accessibility permission:{" "}
                  <strong className={perms.accessibilityEnabled ? "text-primary" : "text-coral"}>
                    {perms.accessibilityEnabled ? "Enabled" : "Disabled"}
                  </strong>
                </p>
                <p>
                  Service connection:{" "}
                  <strong className={perms.serviceConnected ? "text-primary" : "text-coral"}>
                    {perms.serviceConnected ? "Connected" : "Disconnected"}
                  </strong>
                </p>
              </div>
              <p className="mt-2">
                If permission is Enabled but connection is Disconnected, toggle Focus Deep Focus App
                Guard off and back on inside Accessibility Settings, then tap Re-check.
              </p>
              {isAndroid && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void f.refreshDeepFocusStatus()}
                    className="press min-h-11 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    Re-check connection
                  </button>
                  <button
                    type="button"
                    onClick={() => void openAccessibilitySettingsNative()}
                    className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground"
                  >
                    Accessibility Settings
                  </button>
                </div>
              )}
            </div>
          )}

          {wizardStep === 7 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Usage Access (Optional OEM Fallback)
              </p>
              <p className="mt-1.5">
                Status:{" "}
                <strong className="text-foreground">
                  {perms.usageAccessGranted ? "Granted" : "Not enabled"}
                </strong>
                . Usage Access is optional—Focus only polls foreground events if Accessibility
                Service disconnects on a restrictive OEM build.
              </p>
              {isAndroid && (
                <button
                  type="button"
                  onClick={() => void requestUsageAccessNative()}
                  className="press mt-3 min-h-11 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground"
                >
                  Open Usage Access Settings
                </button>
              )}
            </div>
          )}

          {wizardStep === 8 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Background Timers, Notifications &amp; Alarms
              </p>
              <p className="mt-1.5">
                Focus uses standard Foreground Service timers and AlarmManager scheduling. Some
                devices limit background alarms unless notifications and unrestricted battery usage
                are enabled (optional user choice):
              </p>
              {isAndroid && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {!notificationsGranted && (
                    <button
                      type="button"
                      onClick={() => void openNativeNotificationSettings()}
                      className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground"
                    >
                      Notification settings
                    </button>
                  )}
                  {!perms.batteryOptimizationIgnored && (
                    <button
                      type="button"
                      onClick={() => void openNativeBatteryOptimizationSettings()}
                      className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground"
                    >
                      Battery optimization settings
                    </button>
                  )}
                  {!exactAlarmGranted && (
                    <button
                      type="button"
                      onClick={() => void openExactAlarmSettingsNative()}
                      className="press min-h-11 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground"
                    >
                      Exact alarm settings
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {wizardStep === 9 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                App Selection ({cfg.selectedPackages.length} selected)
              </p>
              <p className="mt-1.5">
                {cfg.selectedPackages.length > 0
                  ? `${cfg.selectedPackages.length} app${cfg.selectedPackages.length === 1 ? "" : "s"} currently selected to block when your focus timer runs.`
                  : "No apps selected yet. After closing this wizard, pick the distracting apps you want blocked below."}
              </p>
            </div>
          )}

          {wizardStep === 10 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Lock Policy: {formatLockPolicyLabel(cfg.lockPolicy)}
              </p>
              <p className="mt-1.5">
                {formatLockPolicyDescription(cfg.lockPolicy, cfg.customConfig)} Strict Mode always
                keeps Emergency Dialer, Phone, Settings, and a 5-second emergency hold accessible.
              </p>
            </div>
          )}

          {wizardStep === 11 && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground">
                Final Readiness: {overallReadinessLabel}
              </p>
              <ul className="mt-2 space-y-1">
                <li>App discovery: {perms.appVisibilityReady ? "Available" : "Unavailable"}</li>
                <li>
                  Live guard:{" "}
                  {liveCapable
                    ? perms.serviceConnected
                      ? "Accessibility connected"
                      : "Usage Access fallback"
                    : "Not connected yet"}
                </li>
                <li>Selected apps: {cfg.selectedPackages.length}</li>
                <li>Lock policy: {formatLockPolicyLabel(cfg.lockPolicy)}</li>
              </ul>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {wizardStep > 1 && (
            <button
              type="button"
              onClick={() => setWizardStep((s) => Math.max(1, s - 1))}
              className="press min-h-12 flex-1 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground"
            >
              Back
            </button>
          )}
          {wizardStep < WIZARD_TOTAL_STEPS ? (
            <PillButton
              className="flex-1"
              onClick={() => setWizardStep((s) => Math.min(WIZARD_TOTAL_STEPS, s + 1))}
            >
              Next step
            </PillButton>
          ) : (
            <PillButton
              className="flex-1"
              onClick={() => {
                void f.refreshDeepFocusStatus();
                void f.refreshInstalledApps();
                setPermissionSheetOpen(false);
              }}
            >
              Done
            </PillButton>
          )}
        </div>
      </Sheet>

      {/* Save / Rename Profile Sheet */}
      <Sheet
        open={profileSheetOpen}
        onClose={() => {
          setProfileSheetOpen(false);
          setEditingProfile(null);
        }}
        ariaLabel={editingProfile ? "Rename Deep Focus profile" : "Save Deep Focus profile"}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">
            {editingProfile ? "Rename blocking profile" : "Save blocking profile"}
          </h2>
          <button
            type="button"
            onClick={() => {
              setProfileSheetOpen(false);
              setEditingProfile(null);
            }}
            aria-label="Close save profile"
            className="press flex min-h-10 min-w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {editingProfile
            ? "Update the display name for this Deep Focus blocking profile."
            : `Saves your ${cfg.selectedPackages.length} selected apps and ${formatLockPolicyLabel(cfg.lockPolicy)} for quick switching later.`}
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
            {editingProfile ? "Save name" : "Save profile"}
          </PillButton>
          <PillButton
            variant="ghost"
            onClick={() => {
              setProfileSheetOpen(false);
              setEditingProfile(null);
            }}
          >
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
