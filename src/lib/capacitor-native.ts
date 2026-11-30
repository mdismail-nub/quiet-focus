import { Capacitor, registerPlugin } from "@capacitor/core";
import { App, type BackButtonListenerEvent } from "@capacitor/app";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import {
  LocalNotifications,
  type ActionPerformed,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";
import { ScreenOrientation } from "@capacitor/screen-orientation";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import {
  buildMotivationPayload,
  getEffectiveReminderSlots,
  isWithinQuietHours,
  pickMotivationalMessage,
  type CompanionNotificationPayload,
  type NotificationPermissionState,
  type NotificationPreferences,
} from "./notifications-core";
import type { WidgetStyle } from "./widgets";
import {
  createDefaultDeepFocusPermissions,
  createDefaultDeepFocusStats,
  sanitizeAppCategory,
  type CustomLockPolicyConfig,
  type DeepFocusNativeStatusSnapshot,
  type DeepFocusPermissions,
  type DeepFocusProfile,
  type DeepFocusStats,
  type InstalledAppInfo,
  type LockPolicy,
} from "./deep-focus";

export interface NativeBackgroundCompletion {
  sessionId: string;
  kind: "focus" | "break";
  minutes: number;
  label: string;
  startedAt: number;
  endedAt: number;
}

export interface NativeTimerStateSnapshot {
  status: "idle" | "running" | "paused" | "completed";
  kind: "focus" | "break";
  sessionId: string;
  label: string;
  minutes: number;
  focusMinutes: number;
  startedAt: number;
  endAt: number;
  leftMs: number;
  scheduleVersion: number;
  updatedAt: number;
  backgroundCompleted?: NativeBackgroundCompletion | null;
}

interface FocusNativePluginInterface {
  startTimerService(opts: {
    kind: "focus" | "break";
    sessionId: string;
    label: string;
    minutes: number;
    focusMinutes: number;
    startedAt: number;
    endAt: number;
    leftMs: number;
    scheduleVersion: number;
  }): Promise<void>;
  pauseTimerService(opts: { leftMs: number; scheduleVersion: number }): Promise<void>;
  resumeTimerService(opts: {
    endAt: number;
    leftMs: number;
    scheduleVersion: number;
  }): Promise<void>;
  stopTimerService(opts: {
    focusMinutes: number;
    status: "idle" | "completed";
    label: string;
  }): Promise<void>;
  getNativeTimerState(): Promise<NativeTimerStateSnapshot>;
  clearNativeCompletedSession(): Promise<void>;
  markCompletionNotified(opts: { sessionId: string }): Promise<void>;
  syncWidgetData(opts: {
    todayMinutes: number;
    dailyGoal: number;
    currentStreak: number;
    longestStreak: number;
    widgetStyle: WidgetStyle;
    sound: boolean;
    sessionCompletion: boolean;
    breakReminders: boolean;
  }): Promise<void>;
  requestPinWidget(opts: {
    size: "small" | "medium" | "large";
  }): Promise<{ supported: boolean; requested: boolean }>;
  setKeepAwake(opts: { enabled: boolean }): Promise<void>;
  openAppNotificationSettings(): Promise<void>;
  isIgnoringBatteryOptimizations(): Promise<{ ignoring: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
}

const FocusNative = registerPlugin<FocusNativePluginInterface>("FocusNative");

interface DeepFocusNativePluginInterface {
  isNativeAndroid(): Promise<{
    isNative: boolean;
    platform: string;
    packageName?: string;
    sdkInt?: number;
    androidVersionName?: string;
    manufacturer?: string;
    canPinWidgets?: boolean;
    exactAlarmGranted?: boolean;
    pluginReady?: boolean;
  }>;
  getInstalledApps(opts?: { includeIcons?: boolean }): Promise<{
    apps: InstalledAppInfo[];
    available?: boolean;
    count?: number;
    error?: string;
  }>;
  getSelectedApps(): Promise<{ packages: string[] }>;
  saveSelectedApps(opts: { packages: string[] }): Promise<{ packages: string[] }>;
  setDeepFocusEnabled(opts: { enabled: boolean }): Promise<DeepFocusNativeStatusSnapshot>;
  saveLockPolicy(opts: {
    lockPolicy: LockPolicy;
    customConfig: CustomLockPolicyConfig;
  }): Promise<DeepFocusNativeStatusSnapshot>;
  getProfiles(): Promise<{ profiles: DeepFocusProfile[]; activeProfileId: string }>;
  saveProfile(opts: {
    profile: DeepFocusProfile;
    activate?: boolean;
  }): Promise<{ profiles: DeepFocusProfile[] }>;
  deleteProfile(opts: { profileId: string }): Promise<{ profiles: DeepFocusProfile[] }>;
  requestUsageAccess(): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
  requestAccessibilityPermission(): Promise<void>;
  openAppDetailsSettings(): Promise<void>;
  openExactAlarmSettings(): Promise<void>;
  checkPermissions(): Promise<DeepFocusPermissions>;
  checkDeepFocusPermissions(): Promise<DeepFocusPermissions>;
  startBlocking(opts: {
    sessionId: string;
    label: string;
    minutes: number;
    startedAt: number;
    endAt: number;
    lockPolicy?: LockPolicy;
    customConfig?: CustomLockPolicyConfig;
    packages?: string[];
  }): Promise<DeepFocusNativeStatusSnapshot>;
  startDeepFocus(opts: {
    sessionId: string;
    label: string;
    minutes: number;
    startedAt: number;
    endAt: number;
    lockPolicy?: LockPolicy;
    customConfig?: CustomLockPolicyConfig;
    packages?: string[];
  }): Promise<DeepFocusNativeStatusSnapshot>;
  pauseBlocking(opts: { leftMs: number }): Promise<DeepFocusNativeStatusSnapshot>;
  pauseDeepFocus(opts: { leftMs: number }): Promise<DeepFocusNativeStatusSnapshot>;
  resumeBlocking(opts: { endAt: number; leftMs: number }): Promise<DeepFocusNativeStatusSnapshot>;
  resumeDeepFocus(opts: { endAt: number; leftMs: number }): Promise<DeepFocusNativeStatusSnapshot>;
  stopBlocking(opts: {
    completed?: boolean;
    abandoned?: boolean;
    strictEmergency?: boolean;
  }): Promise<DeepFocusNativeStatusSnapshot>;
  stopDeepFocus(opts: {
    completed?: boolean;
    abandoned?: boolean;
    strictEmergency?: boolean;
  }): Promise<DeepFocusNativeStatusSnapshot>;
  emergencyExitDeepFocus(): Promise<DeepFocusNativeStatusSnapshot>;
  getBlockingStatus(): Promise<DeepFocusNativeStatusSnapshot>;
  getDeepFocusStatus(): Promise<DeepFocusNativeStatusSnapshot>;
  getDeepFocusStats(): Promise<DeepFocusStats>;
  clearDeepFocusData(): Promise<DeepFocusNativeStatusSnapshot>;
  addListener(
    eventName: "deepFocusStatusChanged" | "deepFocusAttemptBlocked" | "deepFocusBlockingTriggered",
    listenerFunc: (data: Record<string, unknown>) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const DeepFocusNative = registerPlugin<DeepFocusNativePluginInterface>("DeepFocus");

const FOCUS_ACTIVE_NOTIF_ID = 1001;
const FOCUS_SCHEDULED_END_ID = 1002;
const FOCUS_MOTIVATION_BASE_ID = 2000;
const FOCUS_MOTIVATION_MAX_SLOTS = 28;
const FOCUS_TEST_NOTIF_ID = 9001;

const CHANNEL_SESSIONS = "quiet_focus_sessions";
const CHANNEL_BREAKS = "quiet_focus_breaks";
const CHANNEL_MOTIVATION = "quiet_focus_motivation";
const ACTION_TYPE_SESSION_ACTIVE = "quiet_focus_session_active";
const ACTION_TYPE_SESSION_COMPLETE = "quiet_focus_session_complete";
const ACTION_TYPE_MOTIVATION = "quiet_focus_motivation";

let cachedNativePermission: NotificationPermissionState = "default";
let channelsInitialized = false;
let splashHidden = false;
let verifiedNativeAndroid: boolean | null = null;

type CapacitorWindowLike = Window & {
  androidBridge?: unknown;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    isPluginAvailable?: (name: string) => boolean;
  };
};

export function resetNativeAndroidBridgeCache(): void {
  verifiedNativeAndroid = null;
}

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  if (verifiedNativeAndroid === true) return true;
  const win = window as CapacitorWindowLike;
  try {
    if (Capacitor.isNativePlatform()) return true;
    if (win.Capacitor?.isNativePlatform?.()) return true;
    if (typeof win.androidBridge !== "undefined") return true;
    return false;
  } catch {
    return typeof win.androidBridge !== "undefined";
  }
}

export function isCapacitorAndroid(): boolean {
  if (typeof window === "undefined") return false;
  if (verifiedNativeAndroid === true) return true;
  const win = window as CapacitorWindowLike;
  try {
    const platform = Capacitor.getPlatform();
    const globalPlatform = win.Capacitor?.getPlatform?.();
    if (
      (Capacitor.isNativePlatform() || win.Capacitor?.isNativePlatform?.()) &&
      (platform === "android" || globalPlatform === "android")
    ) {
      return true;
    }
    if (
      typeof win.androidBridge !== "undefined" &&
      (platform === "android" ||
        globalPlatform === "android" ||
        Capacitor.isPluginAvailable("DeepFocus") ||
        Capacitor.isPluginAvailable("FocusNative"))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function verifyNativeAndroidBridge(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (verifiedNativeAndroid !== null) return verifiedNativeAndroid;

  const win = window as CapacitorWindowLike;
  const mayHaveAndroidBridge =
    isCapacitorAndroid() ||
    typeof win.androidBridge !== "undefined" ||
    Capacitor.isPluginAvailable("DeepFocus") ||
    Capacitor.isPluginAvailable("FocusNative");

  if (!mayHaveAndroidBridge) {
    verifiedNativeAndroid = false;
    return false;
  }

  try {
    const res = await DeepFocusNative.isNativeAndroid();
    const ok = Boolean(res?.isNative && res?.platform === "android");
    verifiedNativeAndroid = ok || isCapacitorAndroid();
    return verifiedNativeAndroid;
  } catch {
    const fallback = isCapacitorAndroid();
    verifiedNativeAndroid = fallback;
    return fallback;
  }
}

export function getApiBaseUrl(): string {
  const configured =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_API_BASE_URL"] as string | undefined)
      : undefined;
  return typeof configured === "string" ? configured.trim().replace(/\/+$/, "") : "";
}

export function resolveApiUrl(apiPath: string): string {
  const base = getApiBaseUrl();
  if (!base) return apiPath;
  const normalized = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  return `${base}${normalized}`;
}

export function getCachedNativePermissionState(): NotificationPermissionState {
  return cachedNativePermission;
}

function mapNativePerm(perm: string | undefined): NotificationPermissionState {
  if (perm === "granted") return "granted";
  if (perm === "denied") return "denied";
  return "default";
}

export function hashTagToNotificationId(tag: string): number {
  if (tag === "focus-active-session") return FOCUS_ACTIVE_NOTIF_ID;
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 900_000;
  return 10_000 + positive;
}

export async function ensureNativeNotificationSetup(): Promise<void> {
  if (!isCapacitorNative() || channelsInitialized) return;
  channelsInitialized = true;
  try {
    if (isCapacitorAndroid()) {
      await Promise.all([
        LocalNotifications.createChannel({
          id: CHANNEL_SESSIONS,
          name: "Focus Sessions",
          description: "Active focus sessions and completion alerts",
          importance: 4,
          visibility: 1,
          sound: "default",
          vibration: true,
        }),
        LocalNotifications.createChannel({
          id: CHANNEL_BREAKS,
          name: "Break Reminders",
          description: "Pomodoro break start and completion alerts",
          importance: 4,
          visibility: 1,
          sound: "default",
          vibration: true,
        }),
        LocalNotifications.createChannel({
          id: CHANNEL_MOTIVATION,
          name: "Daily Motivation",
          description: "Gentle daily encouragement reminders",
          importance: 3,
          visibility: 1,
          vibration: true,
        }),
      ]);
    }
    await Promise.all([
      LocalNotifications.registerActionTypes({
        types: [
          {
            id: ACTION_TYPE_SESSION_ACTIVE,
            actions: [{ id: "open_timer", title: "Open Timer" }],
          },
          {
            id: ACTION_TYPE_SESSION_COMPLETE,
            actions: [
              { id: "open_completion", title: "Open Summary" },
              { id: "start_break", title: "Take Break" },
            ],
          },
          {
            id: ACTION_TYPE_MOTIVATION,
            actions: [
              { id: "start_focus", title: "Start Focus" },
              { id: "dismiss", title: "Dismiss" },
            ],
          },
        ],
      }),
    ]);
  } catch {
    channelsInitialized = false;
  }
}

export async function refreshNativeNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isCapacitorNative()) return "unsupported";
  try {
    const status = await LocalNotifications.checkPermissions();
    cachedNativePermission = mapNativePerm(status.display);
    return cachedNativePermission;
  } catch {
    return cachedNativePermission;
  }
}

export async function requestNativeNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isCapacitorNative()) return "unsupported";
  try {
    const current = await refreshNativeNotificationPermission();
    if (current === "granted" || current === "denied") {
      return current;
    }
    const status = await LocalNotifications.requestPermissions();
    cachedNativePermission = mapNativePerm(status.display);
    return cachedNativePermission;
  } catch {
    return cachedNativePermission;
  }
}

function resolveChannelId(payload: CompanionNotificationPayload): string {
  if (payload.category === "break") return CHANNEL_BREAKS;
  if (payload.category === "motivation") return CHANNEL_MOTIVATION;
  return CHANNEL_SESSIONS;
}

function resolveActionTypeId(payload: CompanionNotificationPayload): string {
  if (payload.category === "completion") return ACTION_TYPE_SESSION_COMPLETE;
  if (payload.category === "motivation") return ACTION_TYPE_MOTIVATION;
  return ACTION_TYPE_SESSION_ACTIVE;
}

function toLocalNotificationSchema(
  id: number,
  payload: CompanionNotificationPayload,
  scheduleAtMs?: number,
): LocalNotificationSchema {
  return {
    id,
    title: payload.title,
    body: payload.body,
    channelId: resolveChannelId(payload),
    actionTypeId: resolveActionTypeId(payload),
    smallIcon: "ic_stat_focus",
    iconColor: "#FF8A3D",
    ongoing: payload.category === "focus" && Boolean(payload.requireInteraction),
    autoCancel: !(payload.category === "focus" && Boolean(payload.requireInteraction)),
    extra: {
      url: payload.url,
      category: payload.category,
      sessionId: payload.sessionId ?? "",
      kind: payload.kind ?? "focus",
      minutes: payload.minutes ?? 0,
      action: payload.actions?.[0]?.action ?? "open_timer",
    },
    ...(scheduleAtMs !== undefined
      ? {
          schedule: {
            at: new Date(scheduleAtMs),
            allowWhileIdle: true,
          },
        }
      : {}),
  };
}

export async function showNativeLocalNotification(
  payload: CompanionNotificationPayload,
): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  await ensureNativeNotificationSetup();
  const perm = await refreshNativeNotificationPermission();
  if (perm !== "granted") return false;

  const id = payload.tag.startsWith("focus-test-")
    ? FOCUS_TEST_NOTIF_ID
    : hashTagToNotificationId(payload.tag);

  try {
    await LocalNotifications.schedule({
      notifications: [toLocalNotificationSchema(id, payload)],
    });
    return true;
  } catch {
    return false;
  }
}

export async function scheduleNativeSessionCompletion(params: {
  expectedEndAt: number;
  payload: CompanionNotificationPayload;
}): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  if (params.expectedEndAt <= Date.now() + 1000) return false;

  await ensureNativeNotificationSetup();
  const perm = await refreshNativeNotificationPermission();
  if (perm !== "granted") return false;

  try {
    await LocalNotifications.cancel({
      notifications: [{ id: FOCUS_SCHEDULED_END_ID }],
    }).catch(() => {});

    await LocalNotifications.schedule({
      notifications: [
        toLocalNotificationSchema(FOCUS_SCHEDULED_END_ID, params.payload, params.expectedEndAt),
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelNativeSessionCompletion(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: FOCUS_SCHEDULED_END_ID }],
    });
  } catch {
    // Ignore cancellation errors
  }
}

export async function closeNativeNotificationsByTag(tag: string): Promise<void> {
  if (!isCapacitorNative()) return;
  const id = hashTagToNotificationId(tag);
  try {
    await LocalNotifications.cancel({ notifications: [{ id }] });
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const matching = delivered.notifications.filter((n) => n.id === id);
    if (matching.length > 0) {
      await LocalNotifications.removeDeliveredNotifications({ notifications: matching });
    }
  } catch {
    // Ignore errors
  }
}

export async function scheduleNativeDailyMotivationReminders(
  prefs: NotificationPreferences,
  activeSessionStatus: "idle" | "running" | "paused" = "idle",
): Promise<void> {
  if (!isCapacitorNative()) return;

  const idsToCancel = Array.from({ length: FOCUS_MOTIVATION_MAX_SLOTS }, (_, i) => ({
    id: FOCUS_MOTIVATION_BASE_ID + i,
  }));
  try {
    await LocalNotifications.cancel({ notifications: idsToCancel });
  } catch {
    // Ignore missing IDs
  }

  if (!prefs.enabled || !prefs.dailyMotivation || activeSessionStatus === "running") return;
  const perm = await refreshNativeNotificationPermission();
  if (perm !== "granted") return;

  await ensureNativeNotificationSetup();
  const slots = getEffectiveReminderSlots(prefs);
  if (slots.length === 0) return;

  const now = new Date();
  const scheduled: LocalNotificationSchema[] = [];
  let recentIds = [...prefs.recentMessageIds];
  let slotIndex = 0;

  for (let dayOffset = 0; dayOffset < 7 && slotIndex < FOCUS_MOTIVATION_MAX_SLOTS; dayOffset++) {
    const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
    const weekday = baseDate.getDay();
    if (!prefs.activeWeekdays.includes(weekday)) continue;

    const yyyy = baseDate.getFullYear();
    const mm = String(baseDate.getMonth() + 1).padStart(2, "0");
    const dd = String(baseDate.getDate()).padStart(2, "0");
    const dayKey = `${yyyy}-${mm}-${dd}`;

    for (const slot of slots) {
      if (slotIndex >= FOCUS_MOTIVATION_MAX_SLOTS) break;
      if (
        prefs.quietHoursEnabled &&
        isWithinQuietHours(slot.time, prefs.quietStart, prefs.quietEnd)
      ) {
        continue;
      }
      const [hStr, mStr] = slot.time.split(":");
      const target = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate(),
        Number(hStr ?? 9),
        Number(mStr ?? 0),
        0,
        0,
      );
      if (target.getTime() <= Date.now() + 5000) continue;

      const picked = pickMotivationalMessage(recentIds, slot.windowHint);
      recentIds = picked.nextRecentIds;
      const payload = buildMotivationPayload({
        dayKey,
        slotId: slot.slotId,
        message: picked.message,
        sound: prefs.sound,
      });
      scheduled.push(
        toLocalNotificationSchema(FOCUS_MOTIVATION_BASE_ID + slotIndex, payload, target.getTime()),
      );
      slotIndex++;
    }
  }

  if (scheduled.length > 0) {
    try {
      await LocalNotifications.schedule({ notifications: scheduled });
    } catch {
      // Ignore scheduling errors if alarm permission is restricted
    }
  }
}

export async function registerNativeNotificationActionListener(
  onAction: (action: string, extra: Record<string, unknown>) => void,
): Promise<() => void> {
  if (!isCapacitorNative()) return () => {};
  try {
    const handle = await LocalNotifications.addListener(
      "localNotificationActionPerformed",
      (event: ActionPerformed) => {
        const extra = (event.notification.extra ?? {}) as Record<string, unknown>;
        const actionId =
          event.actionId && event.actionId !== "tap"
            ? event.actionId
            : typeof extra["action"] === "string"
              ? extra["action"]
              : "open_timer";
        onAction(actionId, extra);
      },
    );
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function hideNativeSplashScreen(): Promise<void> {
  if (!isCapacitorNative() || splashHidden) return;
  splashHidden = true;
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // Ignore
  }
}

export async function syncNativeStatusBar(options: {
  dark: boolean;
  backgroundColor?: string;
}): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await StatusBar.setStyle({ style: options.dark ? Style.Dark : Style.Light });
    if (isCapacitorAndroid() && options.backgroundColor) {
      await StatusBar.setBackgroundColor({ color: options.backgroundColor });
    }
  } catch {
    // StatusBar may be unsupported in some contexts
  }
}

export async function setNativeImmersiveStatusBar(
  immersive: boolean,
  dark: boolean,
): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    if (immersive) {
      await StatusBar.hide();
    } else {
      await StatusBar.show();
      await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    }
  } catch {
    // Ignore
  }
}

export async function triggerNativeHaptic(
  kind: "light" | "medium" | "success" | "warning",
): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    if (kind === "light") {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (kind === "medium") {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else if (kind === "success") {
      await Haptics.notification({ type: NotificationType.Success });
    } else {
      await Haptics.notification({ type: NotificationType.Warning });
    }
  } catch {
    // Ignore on devices without vibrator
  }
}

export async function getNativeOrientationIsLandscape(): Promise<boolean | null> {
  if (!isCapacitorNative()) return null;
  try {
    const res = await ScreenOrientation.orientation();
    return res.type.startsWith("landscape");
  } catch {
    return null;
  }
}

export async function lockNativeLandscape(): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  try {
    await ScreenOrientation.lock({ orientation: "landscape" });
    return true;
  } catch {
    return false;
  }
}

export async function unlockNativeOrientation(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await ScreenOrientation.unlock();
  } catch {
    // Ignore
  }
}

export async function registerNativeOrientationListener(
  onChange: (isLandscape: boolean) => void,
): Promise<() => void> {
  if (!isCapacitorNative()) return () => {};
  try {
    const handle = await ScreenOrientation.addListener("screenOrientationChange", (res) => {
      onChange(res.type.startsWith("landscape"));
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function registerNativeAppLifecycle(handlers: {
  onResume?: () => void;
  onPause?: () => void;
  onBackButton?: (event: BackButtonListenerEvent) => void;
}): Promise<() => void> {
  if (!isCapacitorNative()) return () => {};
  const removers: Array<() => Promise<void>> = [];
  try {
    if (handlers.onResume || handlers.onPause) {
      const stateHandle = await App.addListener("appStateChange", (state) => {
        if (state.isActive) {
          handlers.onResume?.();
        } else {
          handlers.onPause?.();
        }
      });
      removers.push(() => stateHandle.remove());
    }

    if (handlers.onBackButton) {
      const backHandle = await App.addListener("backButton", (ev) => {
        handlers.onBackButton?.(ev);
      });
      removers.push(() => backHandle.remove());
    }
  } catch {
    // Ignore listener setup errors
  }

  return () => {
    for (const remove of removers) {
      void remove();
    }
  };
}

export async function minimizeNativeApp(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await App.minimizeApp();
  } catch {
    // Ignore
  }
}

export async function startNativeTimerService(opts: {
  kind: "focus" | "break";
  sessionId: string;
  label: string;
  minutes: number;
  focusMinutes: number;
  startedAt: number;
  endAt: number;
  leftMs: number;
  scheduleVersion: number;
}): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.startTimerService(opts);
  } catch {
    // Ignore on unsupported runtimes
  }
}

export async function pauseNativeTimerService(opts: {
  leftMs: number;
  scheduleVersion: number;
}): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.pauseTimerService(opts);
  } catch {
    // Ignore
  }
}

export async function resumeNativeTimerService(opts: {
  endAt: number;
  leftMs: number;
  scheduleVersion: number;
}): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.resumeTimerService(opts);
  } catch {
    // Ignore
  }
}

export async function stopNativeTimerService(opts: {
  focusMinutes: number;
  status: "idle" | "completed";
  label: string;
}): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.stopTimerService(opts);
  } catch {
    // Ignore
  }
}

export async function getNativeTimerState(): Promise<NativeTimerStateSnapshot | null> {
  if (!isCapacitorAndroid()) return null;
  try {
    return await FocusNative.getNativeTimerState();
  } catch {
    return null;
  }
}

export async function clearNativeCompletedSession(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.clearNativeCompletedSession();
  } catch {
    // Ignore
  }
}

export async function markNativeCompletionNotified(sessionId: string): Promise<void> {
  if (!isCapacitorAndroid() || !sessionId) return;
  try {
    await FocusNative.markCompletionNotified({ sessionId });
  } catch {
    // Ignore
  }
}

export async function syncNativeWidgetData(opts: {
  todayMinutes: number;
  dailyGoal: number;
  currentStreak: number;
  longestStreak: number;
  widgetStyle: WidgetStyle;
  sound: boolean;
  sessionCompletion: boolean;
  breakReminders: boolean;
}): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.syncWidgetData(opts);
  } catch {
    // Ignore
  }
}

export async function requestPinNativeWidget(
  size: "small" | "medium" | "large",
): Promise<{ supported: boolean; requested: boolean }> {
  if (!isCapacitorAndroid()) return { supported: false, requested: false };
  try {
    return await FocusNative.requestPinWidget({ size });
  } catch {
    return { supported: false, requested: false };
  }
}

export async function setNativeKeepAwake(enabled: boolean): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.setKeepAwake({ enabled });
  } catch {
    // Ignore
  }
}

export async function openNativeNotificationSettings(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.openAppNotificationSettings();
  } catch {
    // Ignore
  }
}

export async function getNativeBatteryOptimizationStatus(): Promise<boolean> {
  if (!isCapacitorAndroid()) return true;
  try {
    const res = await FocusNative.isIgnoringBatteryOptimizations();
    return Boolean(res.ignoring);
  } catch {
    return true;
  }
}

export async function openNativeBatteryOptimizationSettings(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await FocusNative.requestIgnoreBatteryOptimizations();
  } catch {
    // Ignore
  }
}

export interface InstalledAppsFetchResult {
  apps: InstalledAppInfo[];
  available: boolean;
  error?: string;
}

export async function fetchInstalledAppsNative(
  includeIcons = true,
): Promise<InstalledAppsFetchResult> {
  if (!isCapacitorAndroid()) {
    return { apps: [], available: false, error: "Android runtime unavailable" };
  }
  try {
    const res = await DeepFocusNative.getInstalledApps({ includeIcons });
    const rawApps = Array.isArray(res?.apps) ? res.apps : [];
    const apps = rawApps
      .filter((a) => Boolean(a && typeof a.packageName === "string" && a.packageName.trim()))
      .map((a) => ({
        packageName: a.packageName.trim(),
        appName: (a.appName || a.packageName).trim(),
        category: sanitizeAppCategory(a.category),
        ...(typeof a.iconBase64 === "string" && a.iconBase64 ? { iconBase64: a.iconBase64 } : {}),
      }));
    const available = res?.available !== undefined ? Boolean(res.available) : apps.length > 0;
    const error = typeof res?.error === "string" && res.error.trim() ? res.error.trim() : undefined;
    return { apps, available, ...(error ? { error } : {}) };
  } catch (err) {
    return {
      apps: [],
      available: false,
      error: err instanceof Error ? err.message : "Failed to load installed apps from Android",
    };
  }
}

export async function getInstalledAppsNative(includeIcons = true): Promise<InstalledAppInfo[]> {
  const result = await fetchInstalledAppsNative(includeIcons);
  return result.apps;
}

export async function getSelectedAppsNative(): Promise<string[] | null> {
  if (!isCapacitorAndroid()) return null;
  try {
    const res = await DeepFocusNative.getSelectedApps();
    return Array.isArray(res?.packages) ? res.packages : [];
  } catch {
    return null;
  }
}

export async function saveSelectedAppsNative(packages: string[]): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.saveSelectedApps({ packages });
  } catch {
    // Ignore on unsupported runtimes
  }
}

export async function setDeepFocusEnabledNative(enabled: boolean): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.setDeepFocusEnabled({ enabled });
  } catch {
    // Ignore
  }
}

export async function saveDeepFocusLockPolicyNative(
  lockPolicy: LockPolicy,
  customConfig: CustomLockPolicyConfig,
): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.saveLockPolicy({ lockPolicy, customConfig });
  } catch {
    // Ignore
  }
}

export async function saveDeepFocusProfileNative(
  profile: DeepFocusProfile,
  activate = false,
): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.saveProfile({ profile, activate });
  } catch {
    // Ignore
  }
}

export async function deleteDeepFocusProfileNative(profileId: string): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.deleteProfile({ profileId });
  } catch {
    // Ignore
  }
}

export async function requestUsageAccessNative(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.requestUsageAccess();
  } catch {
    // Ignore
  }
}

export async function openAccessibilitySettingsNative(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.openAccessibilitySettings();
  } catch {
    try {
      await DeepFocusNative.requestAccessibilityPermission();
    } catch {
      // Ignore
    }
  }
}

export async function requestAccessibilityPermissionNative(): Promise<void> {
  await openAccessibilitySettingsNative();
}

export async function openAppDetailsSettingsNative(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.openAppDetailsSettings();
  } catch {
    // Ignore on unsupported runtimes
  }
}

export async function openExactAlarmSettingsNative(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.openExactAlarmSettings();
  } catch {
    // Ignore on unsupported runtimes
  }
}

export async function checkDeepFocusPermissionsNative(): Promise<DeepFocusPermissions> {
  if (!isCapacitorAndroid()) return createDefaultDeepFocusPermissions();
  try {
    return await DeepFocusNative.checkPermissions();
  } catch {
    try {
      return await DeepFocusNative.checkDeepFocusPermissions();
    } catch {
      return createDefaultDeepFocusPermissions();
    }
  }
}

export async function startDeepFocusNative(opts: {
  sessionId: string;
  label: string;
  minutes: number;
  startedAt: number;
  endAt: number;
  lockPolicy?: LockPolicy;
  customConfig?: CustomLockPolicyConfig;
  packages?: string[];
}): Promise<DeepFocusNativeStatusSnapshot | null> {
  if (!isCapacitorAndroid()) return null;
  try {
    return await DeepFocusNative.startBlocking(opts);
  } catch {
    try {
      return await DeepFocusNative.startDeepFocus(opts);
    } catch {
      return null;
    }
  }
}

export async function pauseDeepFocusNative(leftMs: number): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.pauseBlocking({ leftMs });
  } catch {
    try {
      await DeepFocusNative.pauseDeepFocus({ leftMs });
    } catch {
      // Ignore
    }
  }
}

export async function resumeDeepFocusNative(endAt: number, leftMs: number): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.resumeBlocking({ endAt, leftMs });
  } catch {
    try {
      await DeepFocusNative.resumeDeepFocus({ endAt, leftMs });
    } catch {
      // Ignore
    }
  }
}

export async function stopDeepFocusNative(opts: {
  completed?: boolean;
  abandoned?: boolean;
  strictEmergency?: boolean;
}): Promise<DeepFocusNativeStatusSnapshot | null> {
  if (!isCapacitorAndroid()) return null;
  try {
    return await DeepFocusNative.stopBlocking(opts);
  } catch {
    try {
      return await DeepFocusNative.stopDeepFocus(opts);
    } catch {
      return null;
    }
  }
}

export async function emergencyExitDeepFocusNative(): Promise<DeepFocusNativeStatusSnapshot | null> {
  if (!isCapacitorAndroid()) return null;
  try {
    return await DeepFocusNative.emergencyExitDeepFocus();
  } catch {
    return null;
  }
}

export async function getDeepFocusStatusNative(): Promise<DeepFocusNativeStatusSnapshot | null> {
  if (!isCapacitorAndroid()) return null;
  try {
    return await DeepFocusNative.getBlockingStatus();
  } catch {
    try {
      return await DeepFocusNative.getDeepFocusStatus();
    } catch {
      return null;
    }
  }
}

export async function getDeepFocusStatsNative(): Promise<DeepFocusStats> {
  if (!isCapacitorAndroid()) return createDefaultDeepFocusStats();
  try {
    return await DeepFocusNative.getDeepFocusStats();
  } catch {
    return createDefaultDeepFocusStats();
  }
}

export async function clearDeepFocusDataNative(): Promise<void> {
  if (!isCapacitorAndroid()) return;
  try {
    await DeepFocusNative.clearDeepFocusData();
  } catch {
    // Ignore
  }
}

export async function registerDeepFocusListeners(handlers: {
  onStatusChanged?: (snapshot: DeepFocusNativeStatusSnapshot) => void;
  onAttemptBlocked?: (event: {
    packageName: string;
    appName: string;
    attemptCount: number;
    timestamp: number;
  }) => void;
}): Promise<() => void> {
  if (!isCapacitorAndroid()) return () => {};
  const removers: Array<() => Promise<void>> = [];
  try {
    if (handlers.onStatusChanged) {
      const h1 = await DeepFocusNative.addListener("deepFocusStatusChanged", (data) => {
        handlers.onStatusChanged?.(data as unknown as DeepFocusNativeStatusSnapshot);
      });
      removers.push(() => h1.remove());
    }
    if (handlers.onAttemptBlocked) {
      const handler = (data: Record<string, unknown>) => {
        handlers.onAttemptBlocked?.(
          data as unknown as {
            packageName: string;
            appName: string;
            attemptCount: number;
            timestamp: number;
          },
        );
      };
      const h2 = await DeepFocusNative.addListener("deepFocusAttemptBlocked", handler);
      removers.push(() => h2.remove());
      const h3 = await DeepFocusNative.addListener("deepFocusBlockingTriggered", handler);
      removers.push(() => h3.remove());
    }
  } catch {
    // Ignore listener setup errors
  }

  return () => {
    for (const remove of removers) {
      void remove();
    }
  };
}
