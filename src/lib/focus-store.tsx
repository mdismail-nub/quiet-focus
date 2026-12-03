import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { remainingMs, type Session } from "./stats";
import { startAmbient, type Ambient } from "./ambient";
import { clampAmbientVolume, updateLiveAmbientVolume } from "./ambient-controls";
import {
  auth,
  checkGoogleRedirectResult,
  ensureAuthPersistence,
  formatFirebaseAuthError,
  formatUserErrorMessage,
  googleProvider,
  isPopupBlockedAuthError,
  signInWithGoogleRedirectFallback,
  testConnection,
} from "./firebase";
import {
  computeAnalytics,
  computeGamificationSummary,
  createSessionId,
  evaluateAchievements,
  evaluateDailyChallenges,
  normalizeSession,
  type AnalyticsSummary,
  type AvatarId,
  type FocusSessionRecord,
  type GamificationSummary,
  type PendingSyncItem,
  type PrivacySetting,
  type SyncStatus,
} from "./gamification";
import {
  checkServerConnectivity,
  enqueuePendingSession,
  fetchUserCloudSessions,
  loadSyncQueue,
  mergeSessionsLocalAndCloud,
  saveSyncQueue,
  syncPendingSessions,
} from "./sync-service";
import {
  deleteAccountCloudDocs,
  ensureUserProfile,
  updateUserProfile,
  type UserProfileData,
} from "./social-service";
import {
  buildBreakCompletePayload,
  buildBreakStartPayload,
  buildFocusPausedPayload,
  buildFocusStartPayload,
  buildSessionCompletePayload,
  defaultNotificationPreferences,
  sanitizeNotificationPreferences,
  type NotificationPermissionState,
  type NotificationPreferences,
} from "./notifications-core";
import {
  loadNotificationRecord,
  saveNotificationRecord,
  saveTimerSnapshotToDB,
} from "./notification-db";
import {
  cancelSessionScheduleOnServer,
  closeAppNotificationsByTag,
  getNotificationSupport,
  getPermissionState,
  refreshPermissionState,
  requestNotificationPermissionExplicit,
  sendServerOrLocalTestNotification,
  showAppNotification,
  syncPushSubscriptionAndPrefs,
  syncSessionScheduleToServer,
  type NotificationSupportInfo,
} from "./notification-client";
import {
  clearNativeCompletedSession,
  getNativeTimerState,
  hideNativeSplashScreen,
  isCapacitorAndroid,
  isCapacitorNative,
  markNativeCompletionNotified,
  pauseNativeTimerService,
  registerNativeAppLifecycle,
  registerNativeNotificationActionListener,
  resumeNativeTimerService,
  scheduleNativeDailyMotivationReminders,
  setNativeKeepAwake,
  startNativeTimerService,
  stopNativeTimerService,
  syncNativeStatusBar,
  syncNativeWidgetData,
  triggerNativeHaptic,
  checkDeepFocusPermissionsNative,
  clearDeepFocusDataNative,
  deleteDeepFocusProfileNative,
  emergencyExitDeepFocusNative,
  fetchInstalledAppsNative,
  getDeepFocusStatsNative,
  getDeepFocusStatusNative,
  pauseDeepFocusNative,
  registerDeepFocusListeners,
  resumeDeepFocusNative,
  saveDeepFocusLockPolicyNative,
  saveDeepFocusProfileNative,
  saveSelectedAppsNative,
  setDeepFocusEnabledNative,
  startDeepFocusNative,
  stopDeepFocusNative,
  verifyNativeAndroidBridge,
} from "./capacitor-native";
import { sanitizeWidgetStyle, type WidgetStyle } from "./widgets";
import {
  canPauseSessionFreely,
  createDefaultDeepFocusConfig,
  createDefaultDeepFocusPermissions,
  createDefaultDeepFocusStats,
  DEEP_FOCUS_CONFIG_STORAGE_KEY,
  DEEP_FOCUS_STATS_STORAGE_KEY,
  isStrictSessionLockActive,
  sanitizeDeepFocusConfig,
  sanitizeDeepFocusProfile,
  sanitizeDeepFocusStats,
  type CustomLockPolicyConfig,
  type DeepFocusConfig,
  type DeepFocusNativeStatusSnapshot,
  type DeepFocusPermissions,
  type DeepFocusProfile,
  type DeepFocusStats,
  type InstalledAppInfo,
  type LockPolicy,
} from "./deep-focus";
import {
  playGentleChime,
  shouldPlayTimerChime,
  warmUpChimeAudio,
  type ChimeEvent,
  type ChimeTone,
} from "./sound-notifications";
import {
  clampBackgroundDim,
  deleteCustomBackground,
  loadCustomBackground,
  processUploadedBackgroundFile,
  saveCustomBackground,
} from "./custom-background-db";

export type Theme = "light" | "dark" | "system";
export type LandscapeTheme = "minimal" | "midnight" | "sunset" | "forest";
export type Settings = {
  defaultMinutes: number;
  customMinutes: number;
  sound: boolean;
  haptics: boolean;
  chimeTone: ChimeTone;
  chimeVolume: number;
  notify: boolean;
  theme: Theme;
  landscapeTheme: LandscapeTheme;
  ambient: Ambient;
  ambientVolume: number;
  ambientPaused: boolean;
  widgetStyle: WidgetStyle;
  pomodoro: boolean;
  breakMinutes: number;
  dailyGoal: number;
  keepAwake: boolean;
  customBackgroundEnabled: boolean;
  customBackgroundName: string;
  customBackgroundDim: number;
};
export type Timer = {
  minutes: number;
  kind: "focus" | "break";
  focusMinutes: number; // focus length to return to after a break
  label: string;
  status: "idle" | "running" | "paused" | "completed";
  startedAt: number;
  endAt: number;
  leftMs: number;
  sessionId?: string;
  scheduleVersion?: number;
};

const DEFAULT_SETTINGS: Settings = {
  defaultMinutes: 25,
  customMinutes: 15,
  sound: true,
  haptics: true,
  chimeTone: "gentle-bell",
  chimeVolume: 0.6,
  notify: false,
  theme: "system",
  landscapeTheme: "minimal",
  ambient: "off",
  ambientVolume: 0.7,
  ambientPaused: false,
  widgetStyle: "cotton_candy",
  pomodoro: false,
  breakMinutes: 5,
  dailyGoal: 60,
  keepAwake: true,
  customBackgroundEnabled: false,
  customBackgroundName: "",
  customBackgroundDim: 0.4,
};

function clampVolume(v: number | undefined, fallback = 0.7): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.min(1, Math.max(0.05, Math.round(v * 100) / 100));
}

const idle = (m: number, label = "", scheduleVersion = 0): Timer => ({
  minutes: m,
  kind: "focus",
  focusMinutes: m,
  label,
  status: "idle",
  startedAt: 0,
  endAt: 0,
  leftMs: m * 60000,
  sessionId: "",
  scheduleVersion,
});

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

type Ctx = {
  ready: boolean;
  settings: Settings;
  setSettings: (p: Partial<Settings>) => void;
  timer: Timer;
  left: number;
  sessions: FocusSessionRecord[];
  selectMinutes: (m: number) => void;
  setLabel: (l: string) => void;
  start: () => void;
  startBreak: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  end: () => void;
  dismiss: () => void;
  clearStats: () => void;
  immersiveManual: boolean;
  setImmersiveManual: (v: boolean) => void;
  // Gamification & analytics
  gamification: GamificationSummary;
  analytics: AnalyticsSummary;
  achievementUnlocks: Record<string, number>;
  // Auth & Profile
  authReady: boolean;
  user: User | null;
  profile: UserProfileData | null;
  profileLoading: boolean;
  profileError: string | null;
  authError: string | null;
  authErrorCode: string | null;
  clearAuthError: () => void;
  popupBlockedOfferRedirect: boolean;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  signOutAccount: () => Promise<void>;
  retryProfileInit: () => Promise<void>;
  deleteAccountAndData: () => Promise<void>;
  saveProfileChanges: (updates: {
    username?: string;
    avatarId?: AvatarId;
    privacy?: PrivacySetting;
    dailyGoal?: number;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
  // Offline-first synchronization
  serverOnline: boolean;
  syncStatus: SyncStatus;
  syncQueue: PendingSyncItem[];
  pendingCount: number;
  pendingMinutes: number;
  lastSyncError: string | null;
  syncNotice: string | null;
  dismissSyncNotice: () => void;
  triggerSync: () => Promise<void>;
  leaderboardVersion: number;
  // Focus Companion Notifications
  notificationPrefs: NotificationPreferences;
  notificationPermission: NotificationPermissionState;
  notificationSupport: NotificationSupportInfo;
  pushSubscribed: boolean;
  pushSyncPending: boolean;
  notificationSyncError: string | null;
  setNotificationPrefs: (patch: Partial<NotificationPreferences>) => void;
  enableCompanionNotifications: (patch?: Partial<NotificationPreferences>) => Promise<{
    ok: boolean;
    permission: NotificationPermissionState;
    offline: boolean;
    error?: string;
  }>;
  disableCompanionNotifications: () => Promise<void>;
  syncNotificationPrefsNow: () => Promise<void>;
  sendTestCompanionNotification: () => Promise<{
    ok: boolean;
    via: "push" | "local" | "none";
    message: string;
  }>;
  previewChime: (event?: ChimeEvent, tone?: ChimeTone, volume?: number) => void;
  // Custom focus background
  customBackgroundUrl: string | null;
  customBackgroundBusy: boolean;
  customBackgroundError: string | null;
  uploadCustomBackground: (file: File) => Promise<boolean>;
  clearCustomBackground: () => Promise<void>;
  clearCustomBackgroundError: () => void;
  // First-time onboarding & data export
  onboardingCompleted: boolean;
  completeOnboarding: () => void;
  replayOnboarding: () => void;
  exportDataJson: () => string;
  // Deep Focus app blocking
  isNativeAndroidRuntime: boolean;
  deepFocusConfig: DeepFocusConfig;
  deepFocusPermissions: DeepFocusPermissions;
  deepFocusStats: DeepFocusStats;
  deepFocusInstalledApps: InstalledAppInfo[];
  deepFocusLoadingApps: boolean;
  deepFocusAppDiscoveryAvailable: boolean;
  deepFocusAppDiscoveryError: string | null;
  deepFocusBlockingNow: boolean;
  deepFocusRevokedMidSession: boolean;
  deepFocusStrictLockActive: boolean;
  setDeepFocusEnabled: (enabled: boolean) => void;
  setDeepFocusSelectedPackages: (packages: string[]) => void;
  setDeepFocusLockPolicy: (policy: LockPolicy, customConfig?: CustomLockPolicyConfig) => void;
  saveDeepFocusProfile: (profile: DeepFocusProfile, activate?: boolean) => void;
  applyDeepFocusProfile: (profileId: string) => void;
  deleteDeepFocusProfile: (profileId: string) => void;
  refreshInstalledApps: () => Promise<void>;
  refreshDeepFocusStatus: () => Promise<void>;
  triggerDeepFocusEmergencyExit: () => Promise<void>;
  clearDeepFocusData: () => Promise<void>;
};

const FocusCtx = createContext<Ctx | null>(null);

const SSR_DEFAULT_NOTIFICATION_SUPPORT: NotificationSupportInfo = {
  notificationApi: false,
  serviceWorker: false,
  pushManager: false,
  actionsSupported: false,
  isIOS: false,
  isStandalone: false,
  iosNeedsHomeScreen: false,
  isNativeApp: false,
};

export function FocusProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [timer, setTimer] = useState<Timer>(idle(25));
  const [sessions, setSessions] = useState<FocusSessionRecord[]>([]);
  const [achievementUnlocks, setAchievementUnlocks] = useState<Record<string, number>>({});
  const [claimedChallenges, setClaimedChallenges] = useState<string[]>([]);
  const [now, setNow] = useState(0);
  const [immersiveManual, setImmersiveManual] = useState(false);

  // Auth & Profile state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [popupBlockedOfferRedirect, setPopupBlockedOfferRedirect] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  // Sync & connectivity state
  const [serverOnline, setServerOnline] = useState(true);
  const [syncQueue, setSyncQueue] = useState<PendingSyncItem[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);

  // Notification companion state
  const [notificationPrefs, setNotificationPrefsState] = useState<NotificationPreferences>(() => ({
    ...defaultNotificationPreferences(),
    updatedAt: 0,
  }));
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>("default");
  const [notificationSupport, setNotificationSupport] = useState<NotificationSupportInfo>(
    SSR_DEFAULT_NOTIFICATION_SUPPORT,
  );
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushSyncPending, setPushSyncPending] = useState(false);
  const [notificationSyncError, setNotificationSyncError] = useState<string | null>(null);
  const [customBackgroundUrl, setCustomBackgroundUrl] = useState<string | null>(null);
  const [customBackgroundBusy, setCustomBackgroundBusy] = useState(false);
  const [customBackgroundError, setCustomBackgroundError] = useState<string | null>(null);

  const [onboardingCompleted, setOnboardingCompleted] = useState(true);

  // Deep Focus app blocking state (deterministic SSR defaults)
  const [isNativeAndroidRuntime, setIsNativeAndroidRuntime] = useState(false);
  const [deepFocusConfig, setDeepFocusConfig] = useState<DeepFocusConfig>(
    createDefaultDeepFocusConfig,
  );
  const [deepFocusPermissions, setDeepFocusPermissions] = useState<DeepFocusPermissions>(
    createDefaultDeepFocusPermissions,
  );
  const [deepFocusStats, setDeepFocusStats] = useState<DeepFocusStats>(createDefaultDeepFocusStats);
  const [deepFocusInstalledApps, setDeepFocusInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [deepFocusLoadingApps, setDeepFocusLoadingApps] = useState(false);
  const [deepFocusAppDiscoveryAvailable, setDeepFocusAppDiscoveryAvailable] = useState(true);
  const [deepFocusAppDiscoveryError, setDeepFocusAppDiscoveryError] = useState<string | null>(null);
  const [deepFocusBlockingNow, setDeepFocusBlockingNow] = useState(false);
  const [deepFocusRevokedMidSession, setDeepFocusRevokedMidSession] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const userRef = useRef(user);
  userRef.current = user;
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const notificationPrefsRef = useRef(notificationPrefs);
  notificationPrefsRef.current = notificationPrefs;
  const notificationPrefsModifiedRef = useRef(false);
  const completedSessionIdsRef = useRef<Set<string>>(new Set());
  const achievementUnlocksRef = useRef(achievementUnlocks);
  achievementUnlocksRef.current = achievementUnlocks;
  const syncingRef = useRef(false);
  const wasOfflineOrPendingRef = useRef(false);
  const isNativeAndroidRuntimeRef = useRef(isNativeAndroidRuntime);
  isNativeAndroidRuntimeRef.current = isNativeAndroidRuntime;
  const deepFocusConfigRef = useRef(deepFocusConfig);
  deepFocusConfigRef.current = deepFocusConfig;
  const deepFocusPermissionsRef = useRef(deepFocusPermissions);
  deepFocusPermissionsRef.current = deepFocusPermissions;

  // Initial load from localStorage & IndexedDB
  useEffect(() => {
    let active = true;
    const s = load("focus.settings", DEFAULT_SETTINGS);
    s.customBackgroundDim = clampBackgroundDim(s.customBackgroundDim);
    s.ambientVolume = clampVolume(s.ambientVolume);
    s.widgetStyle = sanitizeWidgetStyle(s.widgetStyle);
    setSettingsState(s);

    const rawSessions = loadJson<Session[]>("focus.sessions", []);
    const normalized = Array.isArray(rawSessions) ? rawSessions.map(normalizeSession) : [];
    completedSessionIdsRef.current = new Set(normalized.map((item) => item.id));
    setSessions(normalized);

    const storedOnboarding = localStorage.getItem("focus.onboardingCompleted");
    if (storedOnboarding === "true") {
      setOnboardingCompleted(true);
    } else if (storedOnboarding === "false") {
      setOnboardingCompleted(false);
    } else if (normalized.length > 0) {
      localStorage.setItem("focus.onboardingCompleted", "true");
      setOnboardingCompleted(true);
    } else {
      setOnboardingCompleted(false);
    }

    setAchievementUnlocks(loadJson<Record<string, number>>("focus.achievements", {}));
    setClaimedChallenges(loadJson<string[]>("focus.challenges", []));

    const loadedQueue = loadSyncQueue();
    setSyncQueue(loadedQueue);
    if (loadedQueue.length > 0) {
      setSyncStatus(navigator.onLine !== false ? "waiting" : "offline");
      wasOfflineOrPendingRef.current = true;
    }

    const loadedTimer = load("focus.timer", idle(s.defaultMinutes));
    if (loadedTimer.status === "running" && !loadedTimer.startedAt) {
      loadedTimer.startedAt = loadedTimer.endAt - loadedTimer.minutes * 60000;
    }
    if (loadedTimer.status === "running" && !loadedTimer.sessionId) {
      loadedTimer.sessionId = createSessionId(loadedTimer.startedAt || Date.now());
      loadedTimer.scheduleVersion = loadedTimer.scheduleVersion ?? 1;
    }
    timerRef.current = loadedTimer;
    setTimer(loadedTimer);
    setNow(Date.now());
    setNotificationSupport(getNotificationSupport());
    setNotificationPermission(getPermissionState());
    setReady(true);

    const storedDfConfig = sanitizeDeepFocusConfig(
      loadJson<unknown>(DEEP_FOCUS_CONFIG_STORAGE_KEY, null),
    );
    deepFocusConfigRef.current = storedDfConfig;
    setDeepFocusConfig(storedDfConfig);

    const storedDfStats = sanitizeDeepFocusStats(
      loadJson<unknown>(DEEP_FOCUS_STATS_STORAGE_KEY, null),
    );
    setDeepFocusStats(storedDfStats);

    const syncAndroid = isCapacitorAndroid();
    if (syncAndroid) {
      isNativeAndroidRuntimeRef.current = true;
      setIsNativeAndroidRuntime(true);
    }

    void verifyNativeAndroidBridge().then((verified) => {
      if (!active) return;
      if (verified) {
        isNativeAndroidRuntimeRef.current = true;
        setIsNativeAndroidRuntime(true);
      }
      if (verified || isCapacitorNative()) {
        void hideNativeSplashScreen();
        void refreshPermissionState().then((perm) => {
          if (active) setNotificationPermission(perm);
        });
      }
    });

    void loadNotificationRecord()
      .then((rec) => {
        if (!active) return;
        if (!notificationPrefsModifiedRef.current) {
          const migratedPrefs =
            s.notify && !rec.preferences.enabled && getPermissionState() === "granted"
              ? { ...rec.preferences, enabled: true }
              : rec.preferences;
          notificationPrefsRef.current = migratedPrefs;
          setNotificationPrefsState(migratedPrefs);
        }
        setPushSubscribed(Boolean(rec.pushEndpoint));
        setPushSyncPending(rec.pendingSync);
      })
      .catch(() => {
        // IndexedDB may be unavailable in restricted contexts
      });

    void loadCustomBackground()
      .then((bg) => {
        if (!active || !bg) return;
        setCustomBackgroundUrl(bg.dataUrl);
        if (bg.name && !settingsRef.current.customBackgroundName) {
          setSettingsState((prev) => ({ ...prev, customBackgroundName: bg.name }));
        }
      })
      .catch(() => {
        // IndexedDB may be unavailable in restricted contexts
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem("focus.settings", JSON.stringify(settings));
  }, [settings, ready]);
  useEffect(() => {
    if (ready) {
      localStorage.setItem("focus.timer", JSON.stringify(timer));
      void saveTimerSnapshotToDB({
        sessionId: timer.sessionId ?? "",
        scheduleVersion: timer.scheduleVersion ?? 0,
        kind: timer.kind,
        status: timer.status,
        minutes: timer.minutes,
        label: timer.label,
        startedAt: timer.startedAt,
        endAt: timer.endAt,
        leftMs: timer.leftMs,
        updatedAt: Date.now(),
      });
    }
  }, [timer, ready]);
  useEffect(() => {
    if (ready) localStorage.setItem("focus.sessions", JSON.stringify(sessions));
  }, [sessions, ready]);
  useEffect(() => {
    if (ready) localStorage.setItem("focus.achievements", JSON.stringify(achievementUnlocks));
  }, [achievementUnlocks, ready]);
  useEffect(() => {
    if (ready) localStorage.setItem("focus.challenges", JSON.stringify(claimedChallenges));
  }, [claimedChallenges, ready]);
  useEffect(() => {
    if (ready) {
      localStorage.setItem(DEEP_FOCUS_CONFIG_STORAGE_KEY, JSON.stringify(deepFocusConfig));
    }
  }, [deepFocusConfig, ready]);
  useEffect(() => {
    if (ready) {
      localStorage.setItem(DEEP_FOCUS_STATS_STORAGE_KEY, JSON.stringify(deepFocusStats));
    }
  }, [deepFocusStats, ready]);

  const applyNativeDeepFocusSnapshot = useCallback((snapshot: DeepFocusNativeStatusSnapshot) => {
    setDeepFocusPermissions(snapshot.permissions);
    setDeepFocusAppDiscoveryAvailable(snapshot.permissions.appVisibilityReady);
    setDeepFocusAppDiscoveryError(
      snapshot.permissions.appVisibilityError?.trim()
        ? snapshot.permissions.appVisibilityError.trim()
        : null,
    );
    setDeepFocusStats(sanitizeDeepFocusStats(snapshot.stats));
    setDeepFocusBlockingNow(Boolean(snapshot.blockingNow));
    setDeepFocusRevokedMidSession(Boolean(snapshot.permissionRevokedMidSession));
    setDeepFocusConfig((prev) => {
      const next = sanitizeDeepFocusConfig({
        enabled: snapshot.enabled,
        selectedPackages: snapshot.selectedPackages,
        lockPolicy: snapshot.lockPolicy,
        customConfig: snapshot.customConfig,
        profiles: snapshot.profiles?.length ? snapshot.profiles : prev.profiles,
        activeProfileId: snapshot.activeProfileId || prev.activeProfileId,
      });
      deepFocusConfigRef.current = next;
      return next;
    });
  }, []);

  const refreshDeepFocusStatus = useCallback(async () => {
    if (!(isNativeAndroidRuntimeRef.current || isCapacitorAndroid())) return;
    const [status, perms] = await Promise.all([
      getDeepFocusStatusNative(),
      checkDeepFocusPermissionsNative(),
    ]);
    setDeepFocusPermissions(perms);
    setDeepFocusAppDiscoveryAvailable(perms.appVisibilityReady);
    setDeepFocusAppDiscoveryError(
      perms.appVisibilityError?.trim() ? perms.appVisibilityError.trim() : null,
    );
    if (status) {
      applyNativeDeepFocusSnapshot(status);
    } else {
      const stats = await getDeepFocusStatsNative();
      setDeepFocusStats(sanitizeDeepFocusStats(stats));
    }
  }, [applyNativeDeepFocusSnapshot]);

  const refreshInstalledApps = useCallback(async () => {
    if (!(isNativeAndroidRuntimeRef.current || isCapacitorAndroid())) {
      setDeepFocusInstalledApps([]);
      return;
    }
    setDeepFocusLoadingApps(true);
    try {
      const res = await fetchInstalledAppsNative(true);
      setDeepFocusInstalledApps(res.apps);
      setDeepFocusAppDiscoveryAvailable(res.available);
      setDeepFocusAppDiscoveryError(res.error ?? null);
    } finally {
      setDeepFocusLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    if (!ready || !(isNativeAndroidRuntime || isCapacitorAndroid())) return;
    let active = true;
    void refreshDeepFocusStatus();
    let unsub: (() => void) | undefined;
    void registerDeepFocusListeners({
      onStatusChanged: (snapshot) => {
        if (active) applyNativeDeepFocusSnapshot(snapshot);
      },
      onAttemptBlocked: () => {
        if (active) void refreshDeepFocusStatus();
      },
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [ready, isNativeAndroidRuntime, applyNativeDeepFocusSnapshot, refreshDeepFocusStatus]);

  // App Light / Dark theme + native Android status bar styling
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && mq.matches);
      root.classList.toggle("dark", dark);
      if (isCapacitorNative()) {
        void syncNativeStatusBar({
          dark,
          backgroundColor: dark ? "#29292b" : "#F7F6F2",
        });
      }
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme]);

  const hydrateUserProfileAndCloudSessions = useCallback(
    async (targetUser: User, isCancelled?: () => boolean) => {
      if (!targetUser.emailVerified) {
        setProfile(null);
        setProfileLoading(false);
        setProfileError(
          "Your Google account email is not verified yet. Cloud sync requires a verified email address.",
        );
        return;
      }

      setProfileLoading(true);
      setProfileError(null);
      try {
        const prof = await ensureUserProfile(targetUser, settingsRef.current.dailyGoal);
        if (isCancelled?.()) return;
        setProfile(prof);
        setProfileError(null);

        try {
          const cloudSessions = await fetchUserCloudSessions(targetUser.uid);
          if (isCancelled?.()) return;
          if (cloudSessions.length > 0) {
            const merged = mergeSessionsLocalAndCloud(sessionsRef.current, cloudSessions);
            sessionsRef.current = merged;
            completedSessionIdsRef.current = new Set(merged.map((s) => s.id));
            setSessions(merged);

            const cloudIdSet = new Set(cloudSessions.map((c) => c.id));
            const existingQueue = loadSyncQueue();
            const filteredQueue = existingQueue.filter((q) => !cloudIdSet.has(q.sessionId));
            if (filteredQueue.length !== existingQueue.length) {
              saveSyncQueue(filteredQueue);
              setSyncQueue(filteredQueue);
            }
          }
        } catch {
          // Best-effort cloud history hydration; keep local sessions intact
        }
      } catch (err) {
        if (isCancelled?.()) return;
        setProfile(null);
        setProfileError(
          formatUserErrorMessage(
            err,
            "Signed in, but your cloud profile could not be initialized yet. Retry below.",
          ),
        );
      } finally {
        if (!isCancelled?.()) setProfileLoading(false);
      }
    },
    [],
  );

  // Firebase Auth listener + redirect fallback completion
  useEffect(() => {
    let active = true;
    const isCancelled = () => !active;

    void ensureAuthPersistence().then(() =>
      checkGoogleRedirectResult().catch((err) => {
        if (!active) return;
        const friendly = formatFirebaseAuthError(err);
        if (friendly !== null) {
          const code =
            typeof err === "object" && err !== null && "code" in err
              ? String((err as { code?: unknown }).code)
              : null;
          setAuthErrorCode(code);
          setAuthError(friendly);
        }
      }),
    );

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthError(null);
      setAuthErrorCode(null);
      setPopupBlockedOfferRedirect(false);
      if (nextUser) {
        void testConnection();
        setAuthReady(true);
        await hydrateUserProfileAndCloudSessions(nextUser, isCancelled);
      } else {
        setProfile(null);
        setProfileError(null);
        setProfileLoading(false);
        if (active) setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [hydrateUserProfileAndCloudSessions]);

  const refreshProfile = useCallback(async () => {
    const u = userRef.current;
    if (!u) return;
    await hydrateUserProfileAndCloudSessions(u);
  }, [hydrateUserProfileAndCloudSessions]);

  const retryProfileInit = useCallback(async () => {
    const u = userRef.current;
    if (!u) return;
    await hydrateUserProfileAndCloudSessions(u);
  }, [hydrateUserProfileAndCloudSessions]);

  const triggerSync = useCallback(async () => {
    if (syncingRef.current) return;
    const queue = loadSyncQueue();
    setSyncQueue(queue);

    const reachable = await checkServerConnectivity();
    setServerOnline(reachable);

    if (!reachable) {
      setSyncStatus("offline");
      if (queue.length > 0) wasOfflineOrPendingRef.current = true;
      return;
    }

    if (queue.length === 0) {
      if (wasOfflineOrPendingRef.current) {
        wasOfflineOrPendingRef.current = false;
      }
      setSyncStatus("synced");
      setLastSyncError(null);
      return;
    }

    const u = userRef.current;
    if (!u) {
      setSyncStatus("waiting");
      return;
    }

    syncingRef.current = true;
    setSyncStatus("syncing");
    setLastSyncError(null);

    try {
      // Ensure profile exists before syncing queued sessions
      if (!profile) {
        await hydrateUserProfileAndCloudSessions(u);
      }

      const result = await syncPendingSessions({
        uid: u.uid,
        allSessions: sessionsRef.current,
        dailyGoal: settingsRef.current.dailyGoal,
      });

      setSyncQueue(result.remainingQueue);
      if (result.syncedSessionIds.length > 0) {
        const syncedSet = new Set(result.syncedSessionIds);
        const ts = Date.now();
        setSessions((prev) =>
          prev.map((s) => (syncedSet.has(s.id) ? { ...s, synced: true, syncedAt: ts } : s)),
        );
      }

      if (result.status === "synced") {
        setSyncStatus("synced");
        setLastSyncError(null);
        await refreshProfile();
        setLeaderboardVersion((v) => v + 1);
        if (result.syncedCount > 0 || wasOfflineOrPendingRef.current) {
          wasOfflineOrPendingRef.current = false;
          setSyncNotice(
            "You're back online! Your focus sessions have been synchronized and your leaderboard is updated.",
          );
        }
      } else {
        setSyncStatus(result.status);
        setLastSyncError(
          result.errorMessage
            ? formatUserErrorMessage(result.errorMessage, "Some sessions are waiting to retry.")
            : null,
        );
      }
    } catch (err) {
      setSyncStatus("failed");
      setLastSyncError(formatUserErrorMessage(err, "Synchronization failed."));
    } finally {
      syncingRef.current = false;
    }
  }, [profile, hydrateUserProfileAndCloudSessions, refreshProfile]);

  const recordCompletedFocusSession = useCallback(
    (params: {
      sessionId: string;
      startedAt: number;
      endedAt: number;
      minutes: number;
      label?: string;
    }): boolean => {
      const { sessionId, startedAt, endedAt, minutes, label } = params;
      if (
        completedSessionIdsRef.current.has(sessionId) ||
        sessionsRef.current.some((s) => s.id === sessionId)
      ) {
        return false;
      }

      completedSessionIdsRef.current.add(sessionId);
      const st = settingsRef.current;
      const sessionRecord: FocusSessionRecord = {
        id: sessionId,
        startedAt,
        endedAt,
        minutes,
        ...(label?.trim() ? { label: label.trim().slice(0, 60) } : {}),
        synced: false,
      };

      const nextSessions = [...sessionsRef.current, sessionRecord];
      sessionsRef.current = nextSessions;
      setSessions((prev) =>
        prev.some((s) => s.id === sessionId) ? prev : [...prev, sessionRecord],
      );

      const { newlyUnlocked } = evaluateAchievements(
        nextSessions,
        st.dailyGoal,
        achievementUnlocksRef.current,
        endedAt,
      );
      if (Object.keys(newlyUnlocked).length > 0) {
        setAchievementUnlocks((prev) => ({ ...prev, ...newlyUnlocked }));
      }

      const completedChallenges = evaluateDailyChallenges(
        nextSessions,
        st.dailyGoal,
        endedAt,
      ).filter((c) => c.completed);
      if (completedChallenges.length > 0) {
        setClaimedChallenges((prev) => {
          const set = new Set(prev);
          for (const c of completedChallenges) set.add(`${c.dayKey}_${c.id}`);
          return Array.from(set);
        });
      }

      const nextQueue = enqueuePendingSession(sessionRecord);
      setSyncQueue(nextQueue);
      const online = typeof navigator === "undefined" || navigator.onLine !== false;
      setSyncStatus(online ? "waiting" : "offline");
      if (!online) wasOfflineOrPendingRef.current = true;

      if (userRef.current) {
        void triggerSync();
      }
      return true;
    },
    [triggerSync],
  );

  const reconcileWithNativeTimerState = useCallback(async () => {
    if (!(isNativeAndroidRuntimeRef.current || isCapacitorAndroid())) return;
    const nativeState = await getNativeTimerState();
    if (!nativeState) return;

    if (nativeState.backgroundCompleted) {
      const bg = nativeState.backgroundCompleted;
      if (bg.kind === "focus") {
        recordCompletedFocusSession({
          sessionId: bg.sessionId || createSessionId(bg.endedAt || Date.now()),
          startedAt: bg.startedAt || bg.endedAt - bg.minutes * 60000,
          endedAt: bg.endedAt || Date.now(),
          minutes: bg.minutes,
          label: bg.label,
        });
        const completedTimer: Timer = {
          kind: "focus",
          minutes: bg.minutes,
          focusMinutes: nativeState.focusMinutes || bg.minutes,
          label: bg.label || timerRef.current.label,
          status: "completed",
          startedAt: bg.startedAt || bg.endedAt - bg.minutes * 60000,
          endAt: bg.endedAt || Date.now(),
          leftMs: 0,
          sessionId: bg.sessionId,
          scheduleVersion: nativeState.scheduleVersion,
        };
        timerRef.current = completedTimer;
        setTimer(completedTimer);
      } else {
        const nextIdle = idle(
          nativeState.focusMinutes || settingsRef.current.defaultMinutes,
          nativeState.label || timerRef.current.label,
          nativeState.scheduleVersion,
        );
        timerRef.current = nextIdle;
        setTimer(nextIdle);
      }
      await clearNativeCompletedSession();
      return;
    }

    if (nativeState.updatedAt <= 0) return;

    const cur = timerRef.current;
    const externalMutation =
      (nativeState.sessionId && nativeState.sessionId !== cur.sessionId) ||
      nativeState.scheduleVersion > (cur.scheduleVersion ?? 0) ||
      (nativeState.status !== "idle" && cur.status === "idle");

    if (!externalMutation) return;

    const nowMs = Date.now();
    if (nativeState.status === "running") {
      if (nativeState.endAt > nowMs) {
        const syncedRunning: Timer = {
          kind: nativeState.kind,
          minutes: nativeState.minutes,
          focusMinutes: nativeState.focusMinutes,
          label: nativeState.label,
          status: "running",
          startedAt: nativeState.startedAt,
          endAt: nativeState.endAt,
          leftMs: Math.max(0, nativeState.endAt - nowMs),
          sessionId: nativeState.sessionId,
          scheduleVersion: nativeState.scheduleVersion,
        };
        timerRef.current = syncedRunning;
        setTimer(syncedRunning);
        setNow(nowMs);
      }
    } else if (nativeState.status === "paused") {
      const syncedPaused: Timer = {
        kind: nativeState.kind,
        minutes: nativeState.minutes,
        focusMinutes: nativeState.focusMinutes,
        label: nativeState.label,
        status: "paused",
        startedAt: nativeState.startedAt,
        endAt: 0,
        leftMs: nativeState.leftMs,
        sessionId: nativeState.sessionId,
        scheduleVersion: nativeState.scheduleVersion,
      };
      timerRef.current = syncedPaused;
      setTimer(syncedPaused);
    } else if (
      nativeState.status === "idle" &&
      (cur.status === "running" || cur.status === "paused")
    ) {
      const syncedIdle = idle(
        nativeState.focusMinutes || cur.focusMinutes,
        nativeState.label || cur.label,
        nativeState.scheduleVersion,
      );
      timerRef.current = syncedIdle;
      setTimer(syncedIdle);
    }
  }, [recordCompletedFocusSession]);

  const syncNotificationPrefsNow = useCallback(async () => {
    const prefs = notificationPrefsRef.current;
    const status = timerRef.current.status;
    const activeSessionStatus: "idle" | "running" | "paused" =
      status === "running" ? "running" : status === "paused" ? "paused" : "idle";
    let idToken: string | null = null;
    if (userRef.current) {
      idToken = await userRef.current.getIdToken().catch(() => null);
    }
    const res = await syncPushSubscriptionAndPrefs({
      preferences: prefs,
      activeSessionStatus,
      idToken,
    });
    setPushSubscribed(res.subscribed);
    setPushSyncPending(res.offline);
    setNotificationSyncError(res.error ?? null);

    // If reconnected during an active running session, ensure completion schedule is registered
    const curTimer = timerRef.current;
    if (
      !res.offline &&
      res.subscribed &&
      prefs.enabled &&
      curTimer.status === "running" &&
      curTimer.endAt > Date.now()
    ) {
      const sid = curTimer.sessionId || createSessionId(curTimer.startedAt || Date.now());
      const ver = curTimer.scheduleVersion || 1;
      await syncSessionScheduleToServer({
        sessionId: sid,
        scheduleVersion: ver,
        kind: curTimer.kind,
        expectedEndAt: curTimer.endAt,
        minutes: curTimer.minutes,
        label: curTimer.label,
        idToken,
      });
    }
  }, []);

  // Monitor real server connectivity & trigger automatic sync on reconnect
  useEffect(() => {
    if (!ready) return;
    let active = true;

    const probeAndSync = async () => {
      const reachable = await checkServerConnectivity();
      if (!active) return;
      setServerOnline(reachable);
      setNotificationPermission(getPermissionState());
      if (!reachable) {
        setSyncStatus("offline");
        wasOfflineOrPendingRef.current = true;
        return;
      }
      if (isCapacitorNative() || isNativeAndroidRuntimeRef.current) {
        void reconcileWithNativeTimerState();
      }
      const rec = await loadNotificationRecord().catch(() => null);
      if (!active) return;
      if (rec?.pendingSync) {
        void syncNotificationPrefsNow();
      }
      const q = loadSyncQueue();
      if (q.length > 0 && userRef.current) {
        void triggerSync();
      } else if (q.length > 0) {
        setSyncStatus("waiting");
      } else {
        setSyncStatus("synced");
      }
    };

    void probeAndSync();

    const onOnline = () => {
      void probeAndSync();
    };
    const onOffline = () => {
      setServerOnline(false);
      setSyncStatus("offline");
      wasOfflineOrPendingRef.current = true;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        if (isCapacitorNative() || isNativeAndroidRuntimeRef.current) {
          void reconcileWithNativeTimerState();
          void refreshPermissionState().then((perm) => {
            if (active) setNotificationPermission(perm);
          });
          if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
            void refreshDeepFocusStatus();
          }
        } else {
          setNotificationPermission(getPermissionState());
        }
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);

    let removeNativeAppListener: (() => void) | undefined;
    if (isCapacitorNative() || isNativeAndroidRuntimeRef.current) {
      void registerNativeAppLifecycle({
        onResume: () => {
          setNow(Date.now());
          void reconcileWithNativeTimerState();
          void refreshPermissionState().then((perm) => {
            if (active) setNotificationPermission(perm);
          });
          if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
            void refreshDeepFocusStatus();
          }
          void probeAndSync();
        },
      }).then((unsub) => {
        removeNativeAppListener = unsub;
      });
    }

    const intervalId = window.setInterval(() => {
      if (loadSyncQueue().length > 0 || !serverOnline) {
        void probeAndSync();
      }
    }, 15_000);

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      removeNativeAppListener?.();
      window.clearInterval(intervalId);
    };
  }, [
    ready,
    isNativeAndroidRuntime,
    triggerSync,
    serverOnline,
    syncNotificationPrefsNow,
    reconcileWithNativeTimerState,
    refreshDeepFocusStatus,
  ]);

  // Sync automatically when user finishes signing in
  useEffect(() => {
    if (ready && user && profile && loadSyncQueue().length > 0) {
      void triggerSync();
    }
  }, [ready, user, profile, triggerSync]);

  const running = timer.status === "running";

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [running]);

  // Ambient sound only while a focus session runs (and not paused locally).
  useEffect(() => {
    if (
      !running ||
      timer.kind !== "focus" ||
      settings.ambient === "off" ||
      settings.ambientPaused
    ) {
      return;
    }
    return startAmbient(settings.ambient, clampAmbientVolume(settings.ambientVolume));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, timer.kind, settings.ambient, settings.ambientPaused]);

  useEffect(() => {
    updateLiveAmbientVolume(settings.ambientVolume);
  }, [settings.ambientVolume]);

  // Keep the screen on during sessions via Web Wake Lock and native Android FLAG_KEEP_SCREEN_ON.
  useEffect(() => {
    const keepOn = running && settings.keepAwake;
    if (isCapacitorNative()) {
      void setNativeKeepAwake(keepOn);
    }
    if (!keepOn || !("wakeLock" in navigator)) {
      return () => {
        if (isCapacitorNative()) void setNativeKeepAwake(false);
      };
    }
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const get = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          if (alive) lock = l;
          else l.release();
        })
        .catch(() => {});
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", get);
      lock?.release().catch(() => {});
      if (isCapacitorNative()) void setNativeKeepAwake(false);
    };
  }, [running, settings.keepAwake]);

  // Suppress motivational reminders while an active session is running on native Android.
  useEffect(() => {
    if (!ready || !isCapacitorNative()) return;
    const np = notificationPrefsRef.current;
    if (!np.enabled || !np.dailyMotivation) return;
    void scheduleNativeDailyMotivationReminders(
      np,
      timer.status === "running" ? "running" : timer.status === "paused" ? "paused" : "idle",
    );
  }, [ready, timer.status]);

  // Completion detection, computed from the end timestamp so it never drifts.
  useEffect(() => {
    if (timer.status !== "running" || remainingMs(timer.endAt, now) > 0) return;
    const st = settingsRef.current;
    const np = notificationPrefsRef.current;
    const perm = getPermissionState();
    const activeSessionId = timer.sessionId || createSessionId(timer.endAt);

    if (timer.kind === "focus") {
      const alreadyRecorded =
        completedSessionIdsRef.current.has(activeSessionId) ||
        sessionsRef.current.some((s) => s.id === activeSessionId);

      if (alreadyRecorded) {
        const completedTimer: Timer = { ...timer, status: "completed", leftMs: 0 };
        timerRef.current = completedTimer;
        setTimer(completedTimer);
        return;
      }
    }

    const shouldPlaySound = shouldPlayTimerChime({
      settingsSound: st.sound,
      companionEnabled: np.enabled,
      companionSound: np.sound,
    });
    if (shouldPlaySound) {
      playGentleChime(timer.kind === "break" ? "break-end" : "focus-end", {
        tone: st.chimeTone,
        volume: st.chimeVolume,
      });
    }
    if (st.haptics) {
      void triggerNativeHaptic("success");
    }

    void closeAppNotificationsByTag("focus-active-session");
    const isAndroidRuntime = isNativeAndroidRuntimeRef.current || isCapacitorAndroid();
    if (isAndroidRuntime) {
      void markNativeCompletionNotified(activeSessionId);
      void stopNativeTimerService({
        focusMinutes: timer.focusMinutes,
        status: timer.kind === "break" ? "idle" : "completed",
        label: timer.label,
      });
      void stopDeepFocusNative({
        completed: timer.kind === "focus",
        abandoned: false,
      }).then((snap) => {
        if (snap) applyNativeDeepFocusSnapshot(snap);
      });
    }

    if (timer.kind === "break") {
      const nextIdle = idle(timer.focusMinutes, timer.label, (timer.scheduleVersion ?? 0) + 1);
      timerRef.current = nextIdle;
      setTimer(nextIdle);
      if (
        !isAndroidRuntime &&
        ((np.enabled && np.breakReminders && perm === "granted") || st.notify)
      ) {
        void showAppNotification(
          buildBreakCompletePayload({
            sessionId: activeSessionId,
            minutes: timer.minutes,
            sound: np.sound,
          }),
        );
      }
      if (!isAndroidRuntime) {
        void cancelSessionScheduleOnServer({
          sessionId: activeSessionId,
          nextStatus: "idle",
        });
      }
      return;
    }

    const endedAt = timer.endAt;
    const startedAt = timer.startedAt || endedAt - timer.minutes * 60000;
    recordCompletedFocusSession({
      sessionId: activeSessionId,
      startedAt,
      endedAt,
      minutes: timer.minutes,
      label: timer.label,
    });

    const completedTimer: Timer = { ...timer, status: "completed", leftMs: 0 };
    timerRef.current = completedTimer;
    setTimer(completedTimer);

    if (
      !isAndroidRuntime &&
      ((np.enabled && np.sessionCompletion && perm === "granted") || st.notify)
    ) {
      void showAppNotification(
        buildSessionCompletePayload({
          sessionId: activeSessionId,
          minutes: timer.minutes,
          label: timer.label,
          sound: np.sound,
        }),
      );
    }
    if (!isAndroidRuntime) {
      void cancelSessionScheduleOnServer({
        sessionId: activeSessionId,
        nextStatus: "idle",
      });
    }
  }, [now, timer, recordCompletedFocusSession, applyNativeDeepFocusSnapshot]);

  const left = running
    ? Math.min(Math.max(1, timer.minutes) * 60000, remainingMs(timer.endAt, now))
    : Math.min(Math.max(1, timer.minutes) * 60000, Math.max(0, timer.leftMs));

  const setSettings = useCallback((p: Partial<Settings>) => {
    setSettingsState((s) => {
      const next = { ...s, ...p };
      if (p.customBackgroundDim !== undefined) {
        next.customBackgroundDim = clampBackgroundDim(p.customBackgroundDim);
      }
      if (p.ambientVolume !== undefined) {
        next.ambientVolume = clampVolume(p.ambientVolume, s.ambientVolume);
      }
      if (p.widgetStyle !== undefined) {
        next.widgetStyle = sanitizeWidgetStyle(p.widgetStyle);
      }
      if (p.ambient !== undefined && p.ambient !== s.ambient) {
        next.ambientPaused = false;
      }
      settingsRef.current = next;
      return next;
    });
  }, []);

  const clearCustomBackgroundError = useCallback(() => setCustomBackgroundError(null), []);

  const uploadCustomBackground = useCallback(async (file: File) => {
    setCustomBackgroundBusy(true);
    setCustomBackgroundError(null);
    try {
      const processed = await processUploadedBackgroundFile(file);
      const saved = await saveCustomBackground({
        dataUrl: processed.dataUrl,
        name: processed.name,
        updatedAt: Date.now(),
      });
      setCustomBackgroundUrl(saved.dataUrl);
      setSettingsState((s) => {
        const next = {
          ...s,
          customBackgroundEnabled: true,
          customBackgroundName: saved.name,
        };
        settingsRef.current = next;
        return next;
      });
      return true;
    } catch (err) {
      setCustomBackgroundError(
        err instanceof Error ? err.message : "Could not load selected image.",
      );
      return false;
    } finally {
      setCustomBackgroundBusy(false);
    }
  }, []);

  const clearCustomBackground = useCallback(async () => {
    setCustomBackgroundBusy(true);
    setCustomBackgroundError(null);
    try {
      await deleteCustomBackground();
      setCustomBackgroundUrl(null);
      setSettingsState((s) => {
        const next = {
          ...s,
          customBackgroundEnabled: false,
          customBackgroundName: "",
        };
        settingsRef.current = next;
        return next;
      });
    } finally {
      setCustomBackgroundBusy(false);
    }
  }, []);

  const setNotificationPrefs = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      notificationPrefsModifiedRef.current = true;
      setNotificationPrefsState((prev) => {
        const next = sanitizeNotificationPreferences({
          ...prev,
          ...patch,
          updatedAt: Date.now(),
        });
        notificationPrefsRef.current = next;
        if (patch.enabled !== undefined) {
          setSettingsState((s) => ({ ...s, notify: Boolean(patch.enabled) }));
        }
        void loadNotificationRecord().then(async (rec) => {
          await saveNotificationRecord({
            ...rec,
            preferences: next,
            pendingSync: true,
          });
          setPushSyncPending(true);
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            void syncNotificationPrefsNow();
          }
        });
        return next;
      });
    },
    [syncNotificationPrefsNow],
  );

  const enableCompanionNotifications = useCallback(
    async (patch?: Partial<NotificationPreferences>) => {
      const support = getNotificationSupport();
      setNotificationSupport(support);
      if (!support.notificationApi) {
        setNotificationPermission("unsupported");
        return {
          ok: false,
          permission: "unsupported" as NotificationPermissionState,
          offline: typeof navigator !== "undefined" ? navigator.onLine === false : false,
          error: "Notifications are not supported in this browser.",
        };
      }

      const perm = await requestNotificationPermissionExplicit();
      setNotificationPermission(perm);

      if (perm !== "granted") {
        return {
          ok: false,
          permission: perm,
          offline: typeof navigator !== "undefined" ? navigator.onLine === false : false,
          error:
            perm === "denied"
              ? "Notifications are blocked in your browser settings."
              : "Notification permission was not granted.",
        };
      }

      const nextPrefs = sanitizeNotificationPreferences({
        ...notificationPrefsRef.current,
        ...patch,
        enabled: true,
        onboardingCompleted: true,
        updatedAt: Date.now(),
      });
      notificationPrefsModifiedRef.current = true;
      notificationPrefsRef.current = nextPrefs;
      setNotificationPrefsState(nextPrefs);
      setSettingsState((s) => ({ ...s, notify: true }));

      let idToken: string | null = null;
      if (userRef.current) {
        idToken = await userRef.current.getIdToken().catch(() => null);
      }

      const status = timerRef.current.status;
      const res = await syncPushSubscriptionAndPrefs({
        preferences: nextPrefs,
        activeSessionStatus:
          status === "running" ? "running" : status === "paused" ? "paused" : "idle",
        idToken,
        forceSubscribe: true,
      });

      setPushSubscribed(res.subscribed);
      setPushSyncPending(res.offline);
      setNotificationSyncError(res.error ?? null);

      return {
        ok: true,
        permission: perm,
        offline: res.offline,
        ...(res.error ? { error: res.error } : {}),
      };
    },
    [],
  );

  const disableCompanionNotifications = useCallback(async () => {
    const nextPrefs = sanitizeNotificationPreferences({
      ...notificationPrefsRef.current,
      enabled: false,
      updatedAt: Date.now(),
    });
    notificationPrefsModifiedRef.current = true;
    notificationPrefsRef.current = nextPrefs;
    setNotificationPrefsState(nextPrefs);
    setSettingsState((s) => ({ ...s, notify: false }));
    void closeAppNotificationsByTag("focus-active-session");

    let idToken: string | null = null;
    if (userRef.current) {
      idToken = await userRef.current.getIdToken().catch(() => null);
    }
    const res = await syncPushSubscriptionAndPrefs({
      preferences: nextPrefs,
      activeSessionStatus: "idle",
      idToken,
    });
    setPushSubscribed(res.subscribed);
    setPushSyncPending(res.offline);
    setNotificationSyncError(res.error ?? null);
  }, []);

  const previewChime = useCallback(
    (event: ChimeEvent = "focus-end", tone?: ChimeTone, volume?: number) => {
      const st = settingsRef.current;
      warmUpChimeAudio();
      playGentleChime(event, {
        tone: tone ?? st.chimeTone,
        volume: volume ?? st.chimeVolume,
      });
    },
    [],
  );

  const sendTestCompanionNotification = useCallback(async () => {
    let idToken: string | null = null;
    if (userRef.current) {
      idToken = await userRef.current.getIdToken().catch(() => null);
    }
    const st = settingsRef.current;
    const np = notificationPrefsRef.current;
    if (
      shouldPlayTimerChime({
        settingsSound: st.sound,
        companionEnabled: np.enabled,
        companionSound: np.sound,
      })
    ) {
      warmUpChimeAudio();
      playGentleChime("focus-end", {
        tone: st.chimeTone,
        volume: st.chimeVolume,
      });
    }
    return sendServerOrLocalTestNotification(idToken);
  }, []);

  const updateTimerSync = useCallback((updater: (prev: Timer) => Timer) => {
    const next = updater(timerRef.current);
    timerRef.current = next;
    setTimer(next);
    return next;
  }, []);

  const selectMinutes = useCallback(
    (m: number) => {
      updateTimerSync((t) => idle(m, t.label, t.scheduleVersion ?? 0));
    },
    [updateTimerSync],
  );

  const setLabel = useCallback(
    (label: string) => {
      updateTimerSync((t) => ({ ...t, label }));
    },
    [updateTimerSync],
  );

  const start = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const cur = timerRef.current;
    if (cur.status === "running") return; // Guard against duplicate session starts

    if (settingsRef.current.sound) {
      warmUpChimeAudio();
    }
    if (settingsRef.current.haptics) {
      void triggerNativeHaptic("light");
    }

    const sessionId = createSessionId(n);
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    const endAt = n + cur.focusMinutes * 60000;

    updateTimerSync(() => ({
      ...idle(cur.focusMinutes, cur.label, scheduleVersion),
      status: "running",
      startedAt: n,
      endAt,
      sessionId,
      scheduleVersion,
    }));

    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      void startNativeTimerService({
        kind: "focus",
        sessionId,
        label: cur.label,
        minutes: cur.focusMinutes,
        focusMinutes: cur.focusMinutes,
        startedAt: n,
        endAt,
        leftMs: cur.focusMinutes * 60000,
        scheduleVersion,
      });
      const df = deepFocusConfigRef.current;
      if (df.enabled && df.selectedPackages.length > 0) {
        void startDeepFocusNative({
          sessionId,
          label: cur.label,
          minutes: cur.focusMinutes,
          startedAt: n,
          endAt,
          lockPolicy: df.lockPolicy,
          customConfig: df.customConfig,
          packages: df.selectedPackages,
        }).then((snap) => {
          if (snap) applyNativeDeepFocusSnapshot(snap);
        });
      }
    } else {
      const np = notificationPrefsRef.current;
      if (np.enabled && (getPermissionState() === "granted" || isCapacitorNative())) {
        if (np.sessionOngoing) {
          void showAppNotification(
            buildFocusStartPayload({
              sessionId,
              scheduleVersion,
              minutes: cur.focusMinutes,
              remainingMinutes: cur.focusMinutes,
              endAt,
              label: cur.label,
              timezone: np.timezone,
            }),
          );
        }
        if (np.sessionCompletion) {
          void syncSessionScheduleToServer({
            sessionId,
            scheduleVersion,
            kind: "focus",
            expectedEndAt: endAt,
            minutes: cur.focusMinutes,
            label: cur.label,
          });
        }
      }
    }
  }, [updateTimerSync, applyNativeDeepFocusSnapshot]);

  const startBreak = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const cur = timerRef.current;
    if (cur.status === "running" && cur.kind === "break") return;

    const st = settingsRef.current;
    const np = notificationPrefsRef.current;
    if (st.sound) {
      warmUpChimeAudio();
    }
    if (st.haptics) {
      void triggerNativeHaptic("light");
    }
    if (
      shouldPlayTimerChime({
        settingsSound: st.sound,
        companionEnabled: np.enabled,
        companionSound: np.sound,
      })
    ) {
      playGentleChime("break-start", {
        tone: st.chimeTone,
        volume: st.chimeVolume,
      });
    }

    const b = st.breakMinutes;
    const sessionId = createSessionId(n);
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    const endAt = n + b * 60000;

    updateTimerSync((prev) => ({
      ...prev,
      kind: "break",
      minutes: b,
      status: "running",
      startedAt: n,
      endAt,
      leftMs: b * 60000,
      sessionId,
      scheduleVersion,
    }));

    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      void startNativeTimerService({
        kind: "break",
        sessionId,
        label: "Break",
        minutes: b,
        focusMinutes: cur.focusMinutes,
        startedAt: n,
        endAt,
        leftMs: b * 60000,
        scheduleVersion,
      });
    } else if (
      np.enabled &&
      np.breakReminders &&
      (getPermissionState() === "granted" || isCapacitorNative())
    ) {
      void showAppNotification(
        buildBreakStartPayload({
          sessionId,
          scheduleVersion,
          minutes: b,
          endAt,
          timezone: np.timezone,
        }),
      );
      void syncSessionScheduleToServer({
        sessionId,
        scheduleVersion,
        kind: "break",
        expectedEndAt: endAt,
        minutes: b,
        label: "Break",
      });
    }
  }, [updateTimerSync]);

  const pause = useCallback(() => {
    const cur = timerRef.current;
    if (cur.status !== "running") return;
    const isAndroidRuntime = isNativeAndroidRuntimeRef.current || isCapacitorAndroid();
    if (
      !canPauseSessionFreely({
        config: deepFocusConfigRef.current,
        timerKind: cur.kind,
        isAndroid: isAndroidRuntime,
        permissions: deepFocusPermissionsRef.current,
      })
    ) {
      return;
    }
    if (settingsRef.current.haptics) {
      void triggerNativeHaptic("light");
    }
    const leftMsNow = Math.min(
      Math.max(1, cur.minutes) * 60000,
      remainingMs(cur.endAt, Date.now()),
    );
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    const sessionId = cur.sessionId || createSessionId(Date.now());

    updateTimerSync((prev) => ({
      ...prev,
      status: "paused",
      leftMs: leftMsNow,
      sessionId,
      scheduleVersion,
    }));

    if (isAndroidRuntime) {
      void pauseNativeTimerService({
        leftMs: leftMsNow,
        scheduleVersion,
      });
      void pauseDeepFocusNative(leftMsNow);
    } else {
      const np = notificationPrefsRef.current;
      if (np.enabled && np.sessionOngoing && getPermissionState() === "granted") {
        void showAppNotification(
          buildFocusPausedPayload({
            sessionId,
            scheduleVersion,
            remainingMinutes: Math.max(1, Math.ceil(leftMsNow / 60000)),
            label: cur.label,
          }),
        );
      }
      void cancelSessionScheduleOnServer({
        sessionId,
        scheduleVersion,
        nextStatus: "paused",
      });
    }
  }, [updateTimerSync]);

  const resume = useCallback(() => {
    const cur = timerRef.current;
    if (cur.status !== "paused") return;
    if (settingsRef.current.sound) {
      warmUpChimeAudio();
    }
    if (settingsRef.current.haptics) {
      void triggerNativeHaptic("light");
    }
    const n = Date.now();
    setNow(n);
    const endAt = n + cur.leftMs;
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    const sessionId = cur.sessionId || createSessionId(n);

    updateTimerSync((prev) => ({
      ...prev,
      status: "running",
      endAt,
      sessionId,
      scheduleVersion,
    }));

    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      void resumeNativeTimerService({
        endAt,
        leftMs: cur.leftMs,
        scheduleVersion,
      });
      void resumeDeepFocusNative(endAt, cur.leftMs);
    } else {
      const np = notificationPrefsRef.current;
      if (np.enabled && (getPermissionState() === "granted" || isCapacitorNative())) {
        const remMins = Math.max(1, Math.ceil(cur.leftMs / 60000));
        if (cur.kind === "focus" && np.sessionOngoing) {
          void showAppNotification(
            buildFocusStartPayload({
              sessionId,
              scheduleVersion,
              minutes: cur.minutes,
              remainingMinutes: remMins,
              endAt,
              label: cur.label,
              timezone: np.timezone,
            }),
          );
        } else if (cur.kind === "break" && np.breakReminders) {
          void showAppNotification(
            buildBreakStartPayload({
              sessionId,
              scheduleVersion,
              minutes: cur.minutes,
              endAt,
              timezone: np.timezone,
            }),
          );
        }
        if (
          (cur.kind === "focus" && np.sessionCompletion) ||
          (cur.kind === "break" && np.breakReminders)
        ) {
          void syncSessionScheduleToServer({
            sessionId,
            scheduleVersion,
            kind: cur.kind,
            expectedEndAt: endAt,
            minutes: cur.minutes,
            label: cur.label,
          });
        }
      }
    }
  }, [updateTimerSync]);

  const reset = useCallback(() => {
    const cur = timerRef.current;
    const isAndroidRuntime = isNativeAndroidRuntimeRef.current || isCapacitorAndroid();
    if (
      isStrictSessionLockActive({
        config: deepFocusConfigRef.current,
        timerKind: cur.kind,
        timerStatus: cur.status,
        isAndroid: isAndroidRuntime,
        permissions: deepFocusPermissionsRef.current,
      })
    ) {
      return;
    }
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    if (settingsRef.current.haptics) {
      void triggerNativeHaptic("warning");
    }
    void closeAppNotificationsByTag("focus-active-session");
    if (isAndroidRuntime) {
      void stopNativeTimerService({
        focusMinutes: cur.focusMinutes,
        status: "idle",
        label: cur.label,
      });
      void stopDeepFocusNative({
        completed: false,
        abandoned: cur.kind === "focus" && cur.status !== "idle",
      }).then((snap) => {
        if (snap) applyNativeDeepFocusSnapshot(snap);
      });
    } else {
      void cancelSessionScheduleOnServer({
        ...(cur.sessionId ? { sessionId: cur.sessionId } : {}),
        scheduleVersion,
        nextStatus: "idle",
      });
    }
    updateTimerSync((t) => idle(t.focusMinutes, t.label, scheduleVersion));
  }, [updateTimerSync, applyNativeDeepFocusSnapshot]);

  const end = useCallback(() => {
    const cur = timerRef.current;
    const isAndroidRuntime = isNativeAndroidRuntimeRef.current || isCapacitorAndroid();
    if (
      isStrictSessionLockActive({
        config: deepFocusConfigRef.current,
        timerKind: cur.kind,
        timerStatus: cur.status,
        isAndroid: isAndroidRuntime,
        permissions: deepFocusPermissionsRef.current,
      })
    ) {
      return;
    }
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    if (settingsRef.current.haptics) {
      void triggerNativeHaptic("warning");
    }
    void closeAppNotificationsByTag("focus-active-session");
    if (isAndroidRuntime) {
      void stopNativeTimerService({
        focusMinutes: cur.focusMinutes,
        status: "idle",
        label: cur.label,
      });
      void stopDeepFocusNative({
        completed: false,
        abandoned: cur.kind === "focus" && cur.status !== "idle",
      }).then((snap) => {
        if (snap) applyNativeDeepFocusSnapshot(snap);
      });
    } else {
      void cancelSessionScheduleOnServer({
        ...(cur.sessionId ? { sessionId: cur.sessionId } : {}),
        scheduleVersion,
        nextStatus: "idle",
      });
    }
    updateTimerSync((t) => idle(t.focusMinutes, t.label, scheduleVersion));
  }, [updateTimerSync, applyNativeDeepFocusSnapshot]);

  const dismiss = useCallback(() => {
    const cur = timerRef.current;
    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      void stopNativeTimerService({
        focusMinutes: cur.focusMinutes,
        status: "idle",
        label: cur.label,
      });
    }
    updateTimerSync((t) => idle(t.focusMinutes, t.label, (cur.scheduleVersion ?? 0) + 1));
  }, [updateTimerSync]);

  const isStrictLockCurrentlyEnforced = useCallback(() => {
    const cur = timerRef.current;
    return isStrictSessionLockActive({
      config: deepFocusConfigRef.current,
      timerKind: cur.kind,
      timerStatus: cur.status,
      isAndroid: isNativeAndroidRuntimeRef.current || isCapacitorAndroid(),
      permissions: deepFocusPermissionsRef.current,
    });
  }, []);

  const setDeepFocusEnabled = useCallback(
    (enabled: boolean) => {
      if (!enabled && isStrictLockCurrentlyEnforced()) return;
      setDeepFocusConfig((prev) => {
        const next = { ...prev, enabled };
        deepFocusConfigRef.current = next;
        return next;
      });
      if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
        void setDeepFocusEnabledNative(enabled);
      }
    },
    [isStrictLockCurrentlyEnforced],
  );

  const setDeepFocusSelectedPackages = useCallback(
    (packages: string[]) => {
      const deduped = Array.from(new Set(packages.map((p) => p.trim()).filter(Boolean)));
      if (isStrictLockCurrentlyEnforced()) {
        const existing = deepFocusConfigRef.current.selectedPackages;
        if (existing.some((pkg) => !deduped.includes(pkg))) {
          return;
        }
      }
      setDeepFocusConfig((prev) => {
        const next = { ...prev, selectedPackages: deduped };
        deepFocusConfigRef.current = next;
        return next;
      });
      if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
        void saveSelectedAppsNative(deduped);
      }
    },
    [isStrictLockCurrentlyEnforced],
  );

  const setDeepFocusLockPolicy = useCallback(
    (lockPolicy: LockPolicy, customConfig?: CustomLockPolicyConfig) => {
      if (isStrictLockCurrentlyEnforced()) return;
      setDeepFocusConfig((prev) => {
        const nextCustom = customConfig ?? prev.customConfig;
        const next = { ...prev, lockPolicy, customConfig: nextCustom };
        deepFocusConfigRef.current = next;
        if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
          void saveDeepFocusLockPolicyNative(lockPolicy, nextCustom);
        }
        return next;
      });
    },
    [isStrictLockCurrentlyEnforced],
  );

  const saveDeepFocusProfile = useCallback(
    (rawProfile: DeepFocusProfile, activate = false) => {
      const sanitized = sanitizeDeepFocusProfile(rawProfile);
      if (!sanitized) return;
      const lockedNow = isStrictLockCurrentlyEnforced();
      const shouldActivate = activate && !lockedNow;
      setDeepFocusConfig((prev) => {
        const idx = prev.profiles.findIndex((p) => p.id === sanitized.id);
        const profiles =
          idx >= 0
            ? prev.profiles.map((p, i) => (i === idx ? sanitized : p))
            : [...prev.profiles, sanitized];
        const next: DeepFocusConfig = shouldActivate
          ? {
              ...prev,
              profiles,
              activeProfileId: sanitized.id,
              selectedPackages: sanitized.packages,
              lockPolicy: sanitized.lockPolicy,
              customConfig: sanitized.customConfig,
            }
          : { ...prev, profiles };
        deepFocusConfigRef.current = next;
        return next;
      });
      if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
        void saveDeepFocusProfileNative(sanitized, shouldActivate);
      }
    },
    [isStrictLockCurrentlyEnforced],
  );

  const applyDeepFocusProfile = useCallback(
    (profileId: string) => {
      if (isStrictLockCurrentlyEnforced()) return;
      setDeepFocusConfig((prev) => {
        const found = prev.profiles.find((p) => p.id === profileId);
        if (!found) return prev;
        const next: DeepFocusConfig = {
          ...prev,
          activeProfileId: found.id,
          selectedPackages: found.packages,
          lockPolicy: found.lockPolicy,
          customConfig: found.customConfig,
        };
        deepFocusConfigRef.current = next;
        if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
          void saveSelectedAppsNative(found.packages);
          void saveDeepFocusLockPolicyNative(found.lockPolicy, found.customConfig);
        }
        return next;
      });
    },
    [isStrictLockCurrentlyEnforced],
  );

  const deleteDeepFocusProfile = useCallback((profileId: string) => {
    setDeepFocusConfig((prev) => {
      const profiles = prev.profiles.filter((p) => p.id !== profileId);
      const next = {
        ...prev,
        profiles,
        activeProfileId: prev.activeProfileId === profileId ? null : prev.activeProfileId,
      };
      deepFocusConfigRef.current = next;
      return next;
    });
    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      void deleteDeepFocusProfileNative(profileId);
    }
  }, []);

  const triggerDeepFocusEmergencyExit = useCallback(async () => {
    const cur = timerRef.current;
    const scheduleVersion = (cur.scheduleVersion ?? 0) + 1;
    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      const snap = await emergencyExitDeepFocusNative();
      if (snap) applyNativeDeepFocusSnapshot(snap);
      void stopNativeTimerService({
        focusMinutes: cur.focusMinutes,
        status: "idle",
        label: cur.label,
      });
    } else {
      setDeepFocusStats((prev) => ({
        ...prev,
        abandonedSessions: prev.abandonedSessions + 1,
        strictEmergencyExits: prev.strictEmergencyExits + 1,
      }));
    }
    setDeepFocusBlockingNow(false);
    updateTimerSync((t) => idle(t.focusMinutes, t.label, scheduleVersion));
  }, [applyNativeDeepFocusSnapshot, updateTimerSync]);

  const clearDeepFocusData = useCallback(async () => {
    if (isStrictLockCurrentlyEnforced()) return;
    const defConfig = createDefaultDeepFocusConfig();
    const defStats = createDefaultDeepFocusStats();
    deepFocusConfigRef.current = defConfig;
    setDeepFocusConfig(defConfig);
    setDeepFocusStats(defStats);
    setDeepFocusBlockingNow(false);
    setDeepFocusRevokedMidSession(false);
    if (typeof window !== "undefined") {
      localStorage.removeItem(DEEP_FOCUS_CONFIG_STORAGE_KEY);
      localStorage.removeItem(DEEP_FOCUS_STATS_STORAGE_KEY);
    }
    if (isNativeAndroidRuntimeRef.current || isCapacitorAndroid()) {
      await clearDeepFocusDataNative();
      await refreshDeepFocusStatus();
    }
  }, [isStrictLockCurrentlyEnforced, refreshDeepFocusStatus]);

  // Handle notificationclick actions via SW messages and launch URL params
  useEffect(() => {
    if (!ready || typeof window === "undefined") return;

    const handleAction = (action: string) => {
      const cur = timerRef.current;
      if (action === "start_focus") {
        if (cur.status !== "running") {
          start();
        }
      } else if (action === "start_break") {
        if (cur.status !== "running") {
          startBreak();
        }
      }
    };

    const params = new URLSearchParams(window.location.search);
    const launchAction = params.get("action");
    if (launchAction) {
      handleAction(launchAction);
      params.delete("action");
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState(null, "", nextUrl);
    }

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; action?: string } | undefined;
      if (!data) return;
      if (data.type === "FOCUS_NOTIFICATION_ACTION" && typeof data.action === "string") {
        handleAction(data.action);
      } else if (data.type === "FOCUS_PUSH_SUBSCRIPTION_CHANGED") {
        void syncNotificationPrefsNow();
      }
    };

    let removeNativeNotifListener: (() => void) | undefined;
    if (isCapacitorNative()) {
      void registerNativeNotificationActionListener((action) => {
        handleAction(action);
      }).then((unsub) => {
        removeNativeNotifListener = unsub;
      });
    }

    if ("serviceWorker" in navigator && !isCapacitorNative()) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
        removeNativeNotifListener?.();
      };
    }
    return () => {
      removeNativeNotifListener?.();
    };
  }, [ready, start, startBreak, syncNotificationPrefsNow]);

  const signingInRef = useRef(false);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthErrorCode(null);
    setPopupBlockedOfferRedirect(false);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    setPopupBlockedOfferRedirect(false);
    try {
      await ensureAuthPersistence();
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const blocked = isPopupBlockedAuthError(err);
      if (blocked) setPopupBlockedOfferRedirect(true);
      const friendly = formatFirebaseAuthError(err);
      if (friendly !== null) {
        const code =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code)
            : null;
        setAuthErrorCode(code);
        setAuthError(friendly);
      }
    } finally {
      signingInRef.current = false;
      setSigningIn(false);
    }
  }, []);

  const signInWithGoogleRedirect = useCallback(async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    setPopupBlockedOfferRedirect(false);
    try {
      await signInWithGoogleRedirectFallback();
    } catch (err) {
      const friendly = formatFirebaseAuthError(err);
      if (friendly !== null) {
        const code =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code)
            : null;
        setAuthErrorCode(code);
        setAuthError(friendly);
      }
      signingInRef.current = false;
      setSigningIn(false);
    }
  }, []);

  const signOutAccount = useCallback(async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    setProfileError(null);
    setPopupBlockedOfferRedirect(false);
    try {
      await signOut(auth);
      // Preserve local focus sessions & stats cleanly after sign-out
      setProfile(null);
    } catch (err) {
      setAuthError(formatUserErrorMessage(err, "Could not sign out cleanly."));
    }
  }, []);

  const deleteAccountAndData = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error("Sign in to delete your cloud account.");
    }
    setAuthError(null);
    try {
      await deleteAccountCloudDocs(current.uid, profile);
      try {
        await deleteUser(current);
      } catch (err) {
        const code =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code)
            : "";
        if (code === "auth/requires-recent-login") {
          await reauthenticateWithPopup(current, googleProvider);
          await deleteAccountCloudDocs(current.uid, profile);
          await deleteUser(current);
        } else {
          throw err;
        }
      }
      setProfile(null);
      setProfileError(null);
      saveSyncQueue([]);
      setSyncQueue([]);
      setLeaderboardVersion((v) => v + 1);
    } catch (err) {
      const msg =
        formatFirebaseAuthError(err) ?? formatUserErrorMessage(err, "Could not delete account.");
      setAuthError(msg);
      throw new Error(msg);
    }
  }, [profile]);

  const saveProfileChanges = useCallback(
    async (updates: {
      username?: string;
      avatarId?: AvatarId;
      privacy?: PrivacySetting;
      dailyGoal?: number;
    }) => {
      const u = userRef.current;
      if (!u || !profile) throw new Error("Sign in to update your profile.");
      const updated = await updateUserProfile(u.uid, profile, updates);
      setProfile(updated);
      if (updates.dailyGoal !== undefined) {
        setSettings({ dailyGoal: updates.dailyGoal });
      }
      setLeaderboardVersion((v) => v + 1);
    },
    [profile, setSettings],
  );

  const effectiveNow = ready ? now || Date.now() : 43_200_000;

  const gamification = useMemo(
    () =>
      computeGamificationSummary(
        sessions,
        settings.dailyGoal,
        achievementUnlocks,
        claimedChallenges,
        effectiveNow,
      ),
    [sessions, settings.dailyGoal, achievementUnlocks, claimedChallenges, effectiveNow],
  );

  const analytics = useMemo(
    () => computeAnalytics(sessions, effectiveNow),
    [sessions, effectiveNow],
  );

  const pendingCount = syncQueue.length;
  const pendingMinutes = useMemo(
    () => syncQueue.reduce((sum, item) => sum + item.minutes, 0),
    [syncQueue],
  );

  // Keep native Android Home Screen Widgets synchronized with live goal, streak & widget theme.
  useEffect(() => {
    if (!ready || !(isNativeAndroidRuntime || isCapacitorAndroid())) return;
    void syncNativeWidgetData({
      todayMinutes: analytics.todayMinutes,
      dailyGoal: settings.dailyGoal,
      currentStreak: gamification.streak.currentStreak,
      longestStreak: gamification.streak.longestStreak,
      widgetStyle: settings.widgetStyle,
      sound: settings.sound,
      sessionCompletion: notificationPrefs.sessionCompletion,
      breakReminders: notificationPrefs.breakReminders,
    });
  }, [
    ready,
    isNativeAndroidRuntime,
    analytics.todayMinutes,
    gamification.streak.currentStreak,
    gamification.streak.longestStreak,
    settings.dailyGoal,
    settings.widgetStyle,
    settings.sound,
    notificationPrefs.sessionCompletion,
    notificationPrefs.breakReminders,
  ]);

  const completeOnboarding = useCallback(() => {
    localStorage.setItem("focus.onboardingCompleted", "true");
    setOnboardingCompleted(true);
  }, []);

  const replayOnboarding = useCallback(() => {
    localStorage.setItem("focus.onboardingCompleted", "false");
    setOnboardingCompleted(false);
  }, []);

  const deepFocusStrictLockActive = useMemo(
    () =>
      ready &&
      isStrictSessionLockActive({
        config: deepFocusConfig,
        timerKind: timer.kind,
        timerStatus: timer.status,
        isAndroid: isNativeAndroidRuntime || isCapacitorAndroid(),
        permissions: deepFocusPermissions,
      }),
    [
      ready,
      isNativeAndroidRuntime,
      deepFocusConfig,
      timer.kind,
      timer.status,
      deepFocusPermissions,
    ],
  );

  const exportDataJson = useCallback(() => {
    return JSON.stringify(
      {
        app: "Focus",
        version: "1.0.0",
        exportedAt: new Date().toISOString(),
        settings: settingsRef.current,
        sessions: sessionsRef.current,
        achievementUnlocks: achievementUnlocksRef.current,
        claimedChallenges,
        deepFocusStats,
      },
      null,
      2,
    );
  }, [claimedChallenges, deepFocusStats]);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      settings,
      setSettings,
      timer,
      left,
      sessions,
      immersiveManual,
      setImmersiveManual,
      selectMinutes,
      setLabel,
      start,
      startBreak,
      pause,
      resume,
      reset,
      end,
      dismiss,
      clearStats: () => {
        completedSessionIdsRef.current.clear();
        sessionsRef.current = [];
        setSessions([]);
        setAchievementUnlocks({});
        setClaimedChallenges([]);
        saveSyncQueue([]);
        setSyncQueue([]);
      },
      gamification,
      analytics,
      achievementUnlocks,
      authReady,
      user,
      profile,
      profileLoading,
      profileError,
      authError,
      authErrorCode,
      clearAuthError,
      popupBlockedOfferRedirect,
      signingIn,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signOutAccount,
      retryProfileInit,
      deleteAccountAndData,
      saveProfileChanges,
      refreshProfile,
      serverOnline,
      syncStatus,
      syncQueue,
      pendingCount,
      pendingMinutes,
      lastSyncError,
      syncNotice,
      dismissSyncNotice: () => setSyncNotice(null),
      triggerSync,
      leaderboardVersion,
      notificationPrefs,
      notificationPermission,
      notificationSupport,
      pushSubscribed,
      pushSyncPending,
      notificationSyncError,
      setNotificationPrefs,
      enableCompanionNotifications,
      disableCompanionNotifications,
      syncNotificationPrefsNow,
      sendTestCompanionNotification,
      previewChime,
      customBackgroundUrl,
      customBackgroundBusy,
      customBackgroundError,
      uploadCustomBackground,
      clearCustomBackground,
      clearCustomBackgroundError,
      onboardingCompleted,
      completeOnboarding,
      replayOnboarding,
      exportDataJson,
      isNativeAndroidRuntime,
      deepFocusConfig,
      deepFocusPermissions,
      deepFocusStats,
      deepFocusInstalledApps,
      deepFocusLoadingApps,
      deepFocusAppDiscoveryAvailable,
      deepFocusAppDiscoveryError,
      deepFocusBlockingNow,
      deepFocusRevokedMidSession,
      deepFocusStrictLockActive,
      setDeepFocusEnabled,
      setDeepFocusSelectedPackages,
      setDeepFocusLockPolicy,
      saveDeepFocusProfile,
      applyDeepFocusProfile,
      deleteDeepFocusProfile,
      refreshInstalledApps,
      refreshDeepFocusStatus,
      triggerDeepFocusEmergencyExit,
      clearDeepFocusData,
    }),
    [
      ready,
      settings,
      setSettings,
      timer,
      left,
      sessions,
      immersiveManual,
      selectMinutes,
      setLabel,
      start,
      startBreak,
      pause,
      resume,
      reset,
      end,
      dismiss,
      gamification,
      analytics,
      achievementUnlocks,
      authReady,
      user,
      profile,
      profileLoading,
      profileError,
      authError,
      authErrorCode,
      clearAuthError,
      popupBlockedOfferRedirect,
      signingIn,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signOutAccount,
      retryProfileInit,
      deleteAccountAndData,
      saveProfileChanges,
      refreshProfile,
      serverOnline,
      syncStatus,
      syncQueue,
      pendingCount,
      pendingMinutes,
      lastSyncError,
      syncNotice,
      triggerSync,
      leaderboardVersion,
      notificationPrefs,
      notificationPermission,
      notificationSupport,
      pushSubscribed,
      pushSyncPending,
      notificationSyncError,
      setNotificationPrefs,
      enableCompanionNotifications,
      disableCompanionNotifications,
      syncNotificationPrefsNow,
      sendTestCompanionNotification,
      previewChime,
      customBackgroundUrl,
      customBackgroundBusy,
      customBackgroundError,
      uploadCustomBackground,
      clearCustomBackground,
      clearCustomBackgroundError,
      onboardingCompleted,
      completeOnboarding,
      replayOnboarding,
      exportDataJson,
      isNativeAndroidRuntime,
      deepFocusConfig,
      deepFocusPermissions,
      deepFocusStats,
      deepFocusInstalledApps,
      deepFocusLoadingApps,
      deepFocusAppDiscoveryAvailable,
      deepFocusAppDiscoveryError,
      deepFocusBlockingNow,
      deepFocusRevokedMidSession,
      deepFocusStrictLockActive,
      setDeepFocusEnabled,
      setDeepFocusSelectedPackages,
      setDeepFocusLockPolicy,
      saveDeepFocusProfile,
      applyDeepFocusProfile,
      deleteDeepFocusProfile,
      refreshInstalledApps,
      refreshDeepFocusStatus,
      triggerDeepFocusEmergencyExit,
      clearDeepFocusData,
    ],
  );

  return <FocusCtx.Provider value={value}>{children}</FocusCtx.Provider>;
}

export function useFocus() {
  const c = useContext(FocusCtx);
  if (!c) throw new Error("useFocus outside FocusProvider");
  return c;
}
