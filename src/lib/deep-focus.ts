export const APP_CATEGORIES = [
  "Social Media",
  "Entertainment",
  "Video Streaming",
  "Games",
  "Browsers",
  "Shopping",
  "Other",
] as const;

export type AppCategory = (typeof APP_CATEGORIES)[number];

export type LockPolicy = "standard" | "strict" | "custom";

export interface CustomLockPolicyConfig {
  allowPause: boolean;
  allowEndEarly: boolean;
  allowEmergencyExit: boolean;
}

export interface InstalledAppInfo {
  packageName: string;
  appName: string;
  category: AppCategory;
  iconBase64?: string;
}

export interface DeepFocusProfile {
  id: string;
  name: string;
  packages: string[];
  lockPolicy: LockPolicy;
  customConfig: CustomLockPolicyConfig;
  updatedAt: number;
}

export interface DeepFocusPermissions {
  accessibilityEnabled: boolean;
  serviceConnected: boolean;
  usageAccessGranted: boolean;
  batteryOptimizationIgnored: boolean;
  notificationsGranted?: boolean;
  exactAlarmGranted?: boolean;
  appVisibilityReady: boolean;
  appVisibilityError?: string;
  mayNeedRestrictedSettings?: boolean;
  widgetPinSupported?: boolean;
  overallReady?: boolean;
  allReady: boolean;
  manufacturer?: string;
  sdkInt?: number;
  androidVersionName?: string;
}

export interface DeepFocusStats {
  totalAttempts: number;
  attemptsByPackage: Record<string, number>;
  appNamesByPackage: Record<string, string>;
  deepFocusMinutes: number;
  completedSessions: number;
  abandonedSessions: number;
  distractionsAvoided: number;
  strictEmergencyExits: number;
  lastAttemptAt: number;
}

export interface DeepFocusConfig {
  enabled: boolean;
  selectedPackages: string[];
  lockPolicy: LockPolicy;
  customConfig: CustomLockPolicyConfig;
  profiles: DeepFocusProfile[];
  activeProfileId: string | null;
}

export interface DeepFocusNativeStatusSnapshot {
  enabled: boolean;
  active: boolean;
  blockingNow: boolean;
  permissionRevokedMidSession: boolean;
  lockPolicy: LockPolicy;
  customConfig: CustomLockPolicyConfig;
  selectedPackages: string[];
  activeProfileId: string;
  profiles: DeepFocusProfile[];
  permissions: DeepFocusPermissions;
  stats: DeepFocusStats;
  activeSessionId: string;
  sessionAttemptsCount: number;
  endAt: number;
}

export const DEEP_FOCUS_CONFIG_STORAGE_KEY = "focus.deepFocus.config";
export const DEEP_FOCUS_STATS_STORAGE_KEY = "focus.deepFocus.stats";

export function createDefaultCustomLockPolicyConfig(): CustomLockPolicyConfig {
  return {
    allowPause: true,
    allowEndEarly: true,
    allowEmergencyExit: true,
  };
}

export function createDefaultDeepFocusConfig(): DeepFocusConfig {
  return {
    enabled: false,
    selectedPackages: [],
    lockPolicy: "standard",
    customConfig: createDefaultCustomLockPolicyConfig(),
    profiles: [],
    activeProfileId: null,
  };
}

export function createDefaultDeepFocusPermissions(): DeepFocusPermissions {
  return {
    accessibilityEnabled: false,
    serviceConnected: false,
    usageAccessGranted: false,
    batteryOptimizationIgnored: true,
    notificationsGranted: false,
    exactAlarmGranted: true,
    appVisibilityReady: true,
    appVisibilityError: "",
    mayNeedRestrictedSettings: false,
    widgetPinSupported: false,
    overallReady: false,
    allReady: false,
    manufacturer: "",
    sdkInt: 0,
    androidVersionName: "",
  };
}

export function createDefaultDeepFocusStats(): DeepFocusStats {
  return {
    totalAttempts: 0,
    attemptsByPackage: {},
    appNamesByPackage: {},
    deepFocusMinutes: 0,
    completedSessions: 0,
    abandonedSessions: 0,
    distractionsAvoided: 0,
    strictEmergencyExits: 0,
    lastAttemptAt: 0,
  };
}

export function sanitizeLockPolicy(value: unknown): LockPolicy {
  if (value === "strict" || value === "custom") return value;
  return "standard";
}

export function sanitizeAppCategory(value: unknown): AppCategory {
  if (typeof value === "string" && (APP_CATEGORIES as readonly string[]).includes(value)) {
    return value as AppCategory;
  }
  return "Other";
}

export function sanitizeCustomLockPolicyConfig(
  raw: Partial<CustomLockPolicyConfig> | undefined | null,
): CustomLockPolicyConfig {
  return {
    allowPause: raw?.allowPause !== undefined ? Boolean(raw.allowPause) : true,
    allowEndEarly: raw?.allowEndEarly !== undefined ? Boolean(raw.allowEndEarly) : true,
    allowEmergencyExit:
      raw?.allowEmergencyExit !== undefined ? Boolean(raw.allowEmergencyExit) : true,
  };
}

export function sanitizeDeepFocusProfile(raw: unknown): DeepFocusProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj["id"] === "string" ? obj["id"].trim() : "";
  const name = typeof obj["name"] === "string" ? obj["name"].trim().slice(0, 40) : "";
  if (!id || !name) return null;

  const rawPackages = Array.isArray(obj["packages"]) ? obj["packages"] : [];
  const packages = Array.from(
    new Set(
      rawPackages
        .filter((item): item is string => typeof item === "string")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );

  return {
    id,
    name,
    packages,
    lockPolicy: sanitizeLockPolicy(obj["lockPolicy"]),
    customConfig: sanitizeCustomLockPolicyConfig(
      obj["customConfig"] as Partial<CustomLockPolicyConfig> | undefined,
    ),
    updatedAt: typeof obj["updatedAt"] === "number" ? obj["updatedAt"] : 0,
  };
}

export function sanitizeDeepFocusConfig(raw: unknown): DeepFocusConfig {
  const def = createDefaultDeepFocusConfig();
  if (!raw || typeof raw !== "object") return def;
  const obj = raw as Record<string, unknown>;

  const selectedPackages = Array.isArray(obj["selectedPackages"])
    ? Array.from(
        new Set(
          obj["selectedPackages"]
            .filter((p): p is string => typeof p === "string")
            .map((p) => p.trim())
            .filter(Boolean),
        ),
      )
    : [];

  const profiles = Array.isArray(obj["profiles"])
    ? obj["profiles"]
        .map((p) => sanitizeDeepFocusProfile(p))
        .filter((p): p is DeepFocusProfile => p !== null)
    : [];

  const rawActiveId =
    typeof obj["activeProfileId"] === "string" ? obj["activeProfileId"].trim() : "";
  const activeProfileId =
    rawActiveId && profiles.some((p) => p.id === rawActiveId) ? rawActiveId : null;

  return {
    enabled: Boolean(obj["enabled"]),
    selectedPackages,
    lockPolicy: sanitizeLockPolicy(obj["lockPolicy"]),
    customConfig: sanitizeCustomLockPolicyConfig(
      obj["customConfig"] as Partial<CustomLockPolicyConfig> | undefined,
    ),
    profiles,
    activeProfileId,
  };
}

export function sanitizeDeepFocusStats(raw: unknown): DeepFocusStats {
  const def = createDefaultDeepFocusStats();
  if (!raw || typeof raw !== "object") return def;
  const obj = raw as Record<string, unknown>;

  const attemptsByPackage: Record<string, number> = {};
  if (obj["attemptsByPackage"] && typeof obj["attemptsByPackage"] === "object") {
    for (const [k, v] of Object.entries(obj["attemptsByPackage"] as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        attemptsByPackage[k] = Math.round(v);
      }
    }
  }

  const appNamesByPackage: Record<string, string> = {};
  if (obj["appNamesByPackage"] && typeof obj["appNamesByPackage"] === "object") {
    for (const [k, v] of Object.entries(obj["appNamesByPackage"] as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) {
        appNamesByPackage[k] = v.trim();
      }
    }
  }

  const num = (key: keyof DeepFocusStats): number => {
    const val = obj[key];
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
  };

  return {
    totalAttempts: num("totalAttempts"),
    attemptsByPackage,
    appNamesByPackage,
    deepFocusMinutes: num("deepFocusMinutes"),
    completedSessions: num("completedSessions"),
    abandonedSessions: num("abandonedSessions"),
    distractionsAvoided: num("distractionsAvoided"),
    strictEmergencyExits: num("strictEmergencyExits"),
    lastAttemptAt: typeof obj["lastAttemptAt"] === "number" ? obj["lastAttemptAt"] : 0,
  };
}

export function filterInstalledApps(
  apps: InstalledAppInfo[],
  query: string,
  category: AppCategory | "All",
): InstalledAppInfo[] {
  const q = query.trim().toLowerCase();
  return apps.filter((app) => {
    if (category !== "All" && app.category !== category) return false;
    if (!q) return true;
    return (
      app.appName.toLowerCase().includes(q) ||
      app.packageName.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q)
    );
  });
}

export function groupInstalledAppsByCategory(
  apps: InstalledAppInfo[],
): Array<{ category: AppCategory; apps: InstalledAppInfo[] }> {
  const map = new Map<AppCategory, InstalledAppInfo[]>();
  for (const cat of APP_CATEGORIES) {
    map.set(cat, []);
  }
  for (const app of apps) {
    const cat = sanitizeAppCategory(app.category);
    map.get(cat)?.push(app);
  }
  return APP_CATEGORIES.map((category) => ({
    category,
    apps: map.get(category) ?? [],
  })).filter((group) => group.apps.length > 0);
}

export function mergeSelectedApps(
  currentSelected: string[],
  appsToAdd: InstalledAppInfo[],
): string[] {
  const set = new Set(currentSelected);
  for (const app of appsToAdd) {
    if (app.packageName.trim()) {
      set.add(app.packageName.trim());
    }
  }
  return Array.from(set);
}

export function removeSelectedApps(
  currentSelected: string[],
  appsToRemove: InstalledAppInfo[],
): string[] {
  const removeSet = new Set(appsToRemove.map((a) => a.packageName));
  return currentSelected.filter((pkg) => !removeSet.has(pkg));
}

export function hasLiveBlockingCapability(permissions: DeepFocusPermissions): boolean {
  return (
    (permissions.accessibilityEnabled && permissions.serviceConnected) ||
    permissions.usageAccessGranted
  );
}

export function isDeepFocusServiceReady(permissions: DeepFocusPermissions): boolean {
  return hasLiveBlockingCapability(permissions) && permissions.appVisibilityReady;
}

export function isStrictSessionLockActive(params: {
  config: DeepFocusConfig;
  timerKind: "focus" | "break";
  timerStatus: "idle" | "running" | "paused" | "completed";
  isAndroid: boolean;
  permissions: DeepFocusPermissions;
}): boolean {
  const { config, timerKind, timerStatus, isAndroid, permissions } = params;
  if (!config.enabled) return false;
  if (timerKind !== "focus") return false;
  if (timerStatus !== "running" && timerStatus !== "paused") return false;
  if (config.selectedPackages.length === 0) return false;
  if (isAndroid && !hasLiveBlockingCapability(permissions)) return false;
  if (config.lockPolicy === "strict") return true;
  if (config.lockPolicy === "custom" && !config.customConfig.allowEndEarly) return true;
  return false;
}

export function canPauseSessionFreely(params: {
  config: DeepFocusConfig;
  timerKind: "focus" | "break";
  isAndroid: boolean;
  permissions: DeepFocusPermissions;
}): boolean {
  const { config, timerKind, isAndroid, permissions } = params;
  if (!config.enabled || timerKind !== "focus" || config.selectedPackages.length === 0) {
    return true;
  }
  if (isAndroid && !hasLiveBlockingCapability(permissions)) return true;
  if (config.lockPolicy === "strict") return false;
  if (config.lockPolicy === "custom") return config.customConfig.allowPause;
  return true;
}

export function canUseEmergencyExit(config: DeepFocusConfig): boolean {
  if (config.lockPolicy === "strict") return true;
  if (config.lockPolicy === "custom") return config.customConfig.allowEmergencyExit;
  return true;
}

export function getMostAttemptedBlockedApp(
  stats: DeepFocusStats,
): { packageName: string; appName: string; count: number } | null {
  let topPkg = "";
  let topCount = 0;
  for (const [pkg, count] of Object.entries(stats.attemptsByPackage)) {
    if (count > topCount) {
      topPkg = pkg;
      topCount = count;
    }
  }
  if (!topPkg || topCount <= 0) return null;
  return {
    packageName: topPkg,
    appName: stats.appNamesByPackage[topPkg] || topPkg,
    count: topCount,
  };
}

export function formatLockPolicyLabel(policy: LockPolicy): string {
  switch (policy) {
    case "strict":
      return "Strict Mode";
    case "custom":
      return "Custom Mode";
    default:
      return "Standard Mode";
  }
}

export function formatLockPolicyDescription(
  policy: LockPolicy,
  custom?: CustomLockPolicyConfig,
): string {
  if (policy === "strict") {
    return "Selected apps stay blocked until the timer finishes. No casual pause or end button; includes a 5-second emergency hold recovery path.";
  }
  if (policy === "custom") {
    const pauseNote = custom?.allowPause ? "Pausing allowed" : "Pause locked";
    const endNote = custom?.allowEndEarly ? "Normal end allowed" : "End early locked";
    const emergencyNote =
      custom?.allowEndEarly || custom?.allowEmergencyExit !== false
        ? "5s emergency hold enabled"
        : "Emergency exit disabled";
    return `${pauseNote} · ${endNote} · ${emergencyNote}.`;
  }
  return "Selected apps stay blocked while focusing. You can pause or end your session normally from Focus.";
}
