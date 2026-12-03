import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  canPauseSessionFreely,
  createDefaultDeepFocusConfig,
  createDefaultDeepFocusPermissions,
  createDefaultDeepFocusStats,
  DEEP_FOCUS_CONFIG_STORAGE_KEY,
  DEEP_FOCUS_STATS_STORAGE_KEY,
  filterInstalledApps,
  getMostAttemptedBlockedApp,
  groupInstalledAppsByCategory,
  isStrictSessionLockActive,
  mergeSelectedApps,
  removeSelectedApps,
  sanitizeDeepFocusConfig,
  sanitizeDeepFocusStats,
  type InstalledAppInfo,
} from "@/lib/deep-focus";
import * as capacitorNative from "@/lib/capacitor-native";
import { FocusProvider, useFocus } from "@/lib/focus-store";
import { DeepFocusScreen } from "@/routes/deep-focus";

vi.mock("@/lib/firebase", () => ({
  auth: {},
  googleProvider: {},
  testConnection: vi.fn().mockResolvedValue(true),
  ensureAuthPersistence: vi.fn().mockResolvedValue(undefined),
  checkGoogleRedirectResult: vi.fn().mockResolvedValue(null),
  signInWithGoogleRedirectFallback: vi.fn().mockResolvedValue(undefined),
  isPopupBlockedAuthError: vi.fn(() => false),
  formatFirebaseAuthError: vi.fn(() => null),
  formatUserErrorMessage: vi.fn((_e: unknown, fallback: string) => fallback),
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (u: null) => void) => {
    cb(null);
    return () => {};
  }),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/sync-service", () => ({
  checkServerConnectivity: vi.fn().mockResolvedValue(false),
  fetchUserCloudSessions: vi.fn().mockResolvedValue([]),
  mergeSessionsLocalAndCloud: vi.fn((local: unknown[]) => local),
  loadSyncQueue: vi.fn(() => []),
  saveSyncQueue: vi.fn(),
  enqueuePendingSession: vi.fn(() => []),
  syncPendingSessions: vi.fn(),
}));

vi.mock("@/lib/notification-db", () => ({
  loadNotificationRecord: vi.fn().mockResolvedValue({
    installationId: "df-inst",
    installSecret: "df-sec",
    preferences: {
      enabled: false,
      sessionCompletion: true,
      sessionOngoing: true,
      dailyMotivation: true,
      breakReminders: true,
      dailyCount: 2,
      morningTime: "09:00",
      afternoonTime: "14:00",
      eveningTime: "20:00",
      customTimes: [],
      quietHoursEnabled: true,
      quietStart: "22:00",
      quietEnd: "07:00",
      activeWeekdays: [0, 1, 2, 3, 4, 5, 6],
      sound: true,
      timezone: "Asia/Dhaka",
      onboardingCompleted: false,
      onboardingDismissed: false,
      recentMessageIds: [],
      updatedAt: 0,
    },
    pushEndpoint: null,
    pendingSync: false,
  }),
  saveNotificationRecord: vi.fn().mockResolvedValue(undefined),
  saveTimerSnapshotToDB: vi.fn().mockResolvedValue(undefined),
  hasDeliveredNotification: vi.fn().mockResolvedValue(false),
  markNotificationDelivered: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({
      children,
      to,
      ...rest
    }: {
      children: React.ReactNode;
      to: string;
      [key: string]: unknown;
    }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
    useNavigate: () => vi.fn(),
    useRouter: () => ({ history: { back: vi.fn() } }),
  };
});

const SAMPLE_APPS: InstalledAppInfo[] = [
  { packageName: "com.instagram.android", appName: "Instagram", category: "Social Media" },
  { packageName: "com.google.android.youtube", appName: "YouTube", category: "Video Streaming" },
  { packageName: "com.zhiliaoapp.musically", appName: "TikTok", category: "Social Media" },
  { packageName: "com.supercell.clashofclans", appName: "Clash of Clans", category: "Games" },
  { packageName: "com.android.chrome", appName: "Chrome", category: "Browsers" },
];

describe("Deep Focus domain logic", () => {
  it("filters, groups, merges, and removes installed apps cleanly", () => {
    const social = filterInstalledApps(SAMPLE_APPS, "", "Social Media");
    expect(social.map((a) => a.appName)).toEqual(["Instagram", "TikTok"]);

    const searched = filterInstalledApps(SAMPLE_APPS, "tube", "All");
    expect(searched.map((a) => a.packageName)).toEqual(["com.google.android.youtube"]);

    const grouped = groupInstalledAppsByCategory(SAMPLE_APPS);
    expect(grouped.map((g) => g.category)).toEqual([
      "Social Media",
      "Video Streaming",
      "Games",
      "Browsers",
    ]);

    const merged = mergeSelectedApps(["com.android.chrome"], social);
    expect(merged).toEqual([
      "com.android.chrome",
      "com.instagram.android",
      "com.zhiliaoapp.musically",
    ]);

    const removed = removeSelectedApps(merged, [SAMPLE_APPS[0]!]);
    expect(removed).toEqual(["com.android.chrome", "com.zhiliaoapp.musically"]);
  });

  it("enforces Strict and Custom lock policy rules", () => {
    const baseConfig = {
      ...createDefaultDeepFocusConfig(),
      enabled: true,
      selectedPackages: ["com.instagram.android"],
    };
    const permsGranted = {
      ...createDefaultDeepFocusPermissions(),
      accessibilityEnabled: true,
      serviceConnected: true,
      allReady: true,
    };

    expect(
      isStrictSessionLockActive({
        config: { ...baseConfig, lockPolicy: "strict" },
        timerKind: "focus",
        timerStatus: "running",
        isAndroid: true,
        permissions: permsGranted,
      }),
    ).toBe(true);

    expect(
      isStrictSessionLockActive({
        config: { ...baseConfig, lockPolicy: "strict" },
        timerKind: "focus",
        timerStatus: "running",
        isAndroid: true,
        permissions: {
          ...createDefaultDeepFocusPermissions(),
          accessibilityEnabled: true,
          serviceConnected: false,
          usageAccessGranted: false,
          allReady: true,
        },
      }),
    ).toBe(false);

    expect(
      isStrictSessionLockActive({
        config: { ...baseConfig, lockPolicy: "strict" },
        timerKind: "focus",
        timerStatus: "running",
        isAndroid: true,
        permissions: createDefaultDeepFocusPermissions(),
      }),
    ).toBe(false);

    expect(
      canPauseSessionFreely({
        config: {
          ...baseConfig,
          lockPolicy: "custom",
          customConfig: { allowPause: false, allowEndEarly: true, allowEmergencyExit: true },
        },
        timerKind: "focus",
        isAndroid: true,
        permissions: permsGranted,
      }),
    ).toBe(false);

    expect(
      canPauseSessionFreely({
        config: { ...baseConfig, lockPolicy: "strict" },
        timerKind: "break",
        isAndroid: false,
        permissions: createDefaultDeepFocusPermissions(),
      }),
    ).toBe(true);
  });

  it("sanitizes stored config/stats and computes most attempted blocked app", () => {
    const cfg = sanitizeDeepFocusConfig({
      enabled: true,
      selectedPackages: [" com.instagram.android ", "com.instagram.android", ""],
      lockPolicy: "invalid_mode",
      profiles: [
        { id: "p1", name: "Study", packages: ["com.instagram.android"], lockPolicy: "strict" },
        { id: "", name: "Bad" },
      ],
      activeProfileId: "p1",
    });
    expect(cfg.selectedPackages).toEqual(["com.instagram.android"]);
    expect(cfg.lockPolicy).toBe("standard");
    expect(cfg.profiles).toHaveLength(1);
    expect(cfg.activeProfileId).toBe("p1");

    const stats = sanitizeDeepFocusStats({
      totalAttempts: 7,
      attemptsByPackage: {
        "com.instagram.android": 5,
        "com.google.android.youtube": 2,
      },
      appNamesByPackage: {
        "com.instagram.android": "Instagram",
        "com.google.android.youtube": "YouTube",
      },
      deepFocusMinutes: 50,
      completedSessions: 2,
      abandonedSessions: 1,
      distractionsAvoided: 7,
    });
    expect(getMostAttemptedBlockedApp(stats)).toEqual({
      packageName: "com.instagram.android",
      appName: "Instagram",
      count: 5,
    });
  });
});

describe("Deep Focus UI, state, and SSR hydration", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders honest Android-required fallback on Web with zero fake apps and saves lock policies & profiles", async () => {
    localStorage.setItem("focus.onboardingCompleted", "true");
    render(
      <FocusProvider>
        <DeepFocusScreen />
      </FocusProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Android app required for real app blocking")).toBeTruthy();
    });
    expect(screen.queryByText("Installed apps (")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: /strict mode/i }));
    expect(screen.getByText("Strict Mode note")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /save current/i }));
    fireEvent.change(screen.getByLabelText("Profile name"), {
      target: { value: "Study Lock" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^save profile$/i }));

    expect(screen.getByText("Study Lock")).toBeTruthy();

    const stored = JSON.parse(localStorage.getItem(DEEP_FOCUS_CONFIG_STORAGE_KEY) || "{}");
    expect(stored.lockPolicy).toBe("strict");
    expect(stored.profiles).toHaveLength(1);
  });

  it("prevents disabling Deep Focus or wiping data during an active Strict session until Emergency Exit", async () => {
    localStorage.setItem("focus.onboardingCompleted", "true");
    localStorage.setItem(
      DEEP_FOCUS_CONFIG_STORAGE_KEY,
      JSON.stringify({
        ...createDefaultDeepFocusConfig(),
        enabled: true,
        selectedPackages: ["com.instagram.android"],
        lockPolicy: "strict",
      }),
    );

    function StrictHarness() {
      const f = useFocus();
      return (
        <div>
          <span data-testid="status">{f.timer.status}</span>
          <span data-testid="strict">{String(f.deepFocusStrictLockActive)}</span>
          <span data-testid="enabled">{String(f.deepFocusConfig.enabled)}</span>
          <span data-testid="exits">{f.deepFocusStats.strictEmergencyExits}</span>
          <button type="button" onClick={f.start}>
            start
          </button>
          <button type="button" onClick={f.pause}>
            pause
          </button>
          <button type="button" onClick={f.end}>
            end
          </button>
          <button type="button" onClick={() => f.setDeepFocusEnabled(false)}>
            disable-df
          </button>
          <button type="button" onClick={() => void f.triggerDeepFocusEmergencyExit()}>
            emergency
          </button>
        </div>
      );
    }

    render(
      <FocusProvider>
        <StrictHarness />
      </FocusProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("enabled").textContent).toBe("true");
    });

    act(() => {
      fireEvent.click(screen.getByText("start"));
    });
    expect(screen.getByTestId("status").textContent).toBe("running");
    expect(screen.getByTestId("strict").textContent).toBe("true");

    // Normal pause, end, and disabling Deep Focus are blocked during Strict session
    act(() => {
      fireEvent.click(screen.getByText("pause"));
      fireEvent.click(screen.getByText("end"));
      fireEvent.click(screen.getByText("disable-df"));
    });
    expect(screen.getByTestId("status").textContent).toBe("running");
    expect(screen.getByTestId("enabled").textContent).toBe("true");

    // Explicit Emergency Exit terminates the Strict session and records the exit
    await act(async () => {
      fireEvent.click(screen.getByText("emergency"));
    });
    expect(screen.getByTestId("status").textContent).toBe("idle");
    expect(screen.getByTestId("exits").textContent).toBe("1");
  });

  it("clears Deep Focus data cleanly when user confirms", async () => {
    localStorage.setItem("focus.onboardingCompleted", "true");
    localStorage.setItem(
      DEEP_FOCUS_CONFIG_STORAGE_KEY,
      JSON.stringify({
        ...createDefaultDeepFocusConfig(),
        enabled: true,
        selectedPackages: ["com.instagram.android"],
        lockPolicy: "standard",
      }),
    );
    localStorage.setItem(
      DEEP_FOCUS_STATS_STORAGE_KEY,
      JSON.stringify({
        ...createDefaultDeepFocusStats(),
        totalAttempts: 4,
        distractionsAvoided: 4,
      }),
    );

    render(
      <FocusProvider>
        <DeepFocusScreen />
      </FocusProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("1 selected")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /disable & clear deep focus data/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /disable & clear data/i }));
    });

    expect(screen.getByText("0 selected")).toBeTruthy();
    expect(localStorage.getItem(DEEP_FOCUS_STATS_STORAGE_KEY)).toBe(
      JSON.stringify(createDefaultDeepFocusStats()),
    );
  });

  it("hydrates DeepFocusScreen from SSR HTML without hydration mismatch warnings", async () => {
    const ssrHtml = renderToString(
      <FocusProvider>
        <DeepFocusScreen />
      </FocusProvider>,
    );

    const container = document.createElement("div");
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(
          container,
          <FocusProvider>
            <DeepFocusScreen />
          </FocusProvider>,
        );
      });

      const hydrationWarnings = errorSpy.mock.calls.filter((args) =>
        args.some((arg) => String(arg).toLowerCase().includes("hydrat")),
      );
      expect(hydrationWarnings).toHaveLength(0);
    } finally {
      await act(async () => {
        root?.unmount();
      });
      errorSpy.mockRestore();
      container.remove();
    }
  });

  it("detects Capacitor Android fallback via window.androidBridge and renders native Deep Focus diagnostics", async () => {
    localStorage.setItem("focus.onboardingCompleted", "true");
    capacitorNative.resetNativeAndroidBridgeCache();

    const win = window as Window & {
      androidBridge?: unknown;
      Capacitor?:
        | {
            isNativePlatform?: () => boolean;
            getPlatform?: () => string;
            isPluginAvailable?: (name: string) => boolean;
          }
        | undefined;
    };
    const prevAndroidBridge = win.androidBridge;
    const prevCapacitor = win.Capacitor;

    win.androidBridge = {};
    win.Capacitor = {
      isNativePlatform: () => false,
      getPlatform: () => "android",
      isPluginAvailable: (name: string) => name === "DeepFocus",
    };
    expect(capacitorNative.isCapacitorAndroid()).toBe(true);

    const verifySpy = vi
      .spyOn(capacitorNative, "verifyNativeAndroidBridge")
      .mockResolvedValue(true);
    const androidSpy = vi.spyOn(capacitorNative, "isCapacitorAndroid").mockReturnValue(true);
    const nativeSpy = vi.spyOn(capacitorNative, "isCapacitorNative").mockReturnValue(true);
    const appsSpy = vi.spyOn(capacitorNative, "fetchInstalledAppsNative").mockResolvedValue({
      apps: SAMPLE_APPS,
      available: true,
    });
    const permsSpy = vi
      .spyOn(capacitorNative, "checkDeepFocusPermissionsNative")
      .mockResolvedValue({
        ...createDefaultDeepFocusPermissions(),
        accessibilityEnabled: true,
        serviceConnected: true,
        appVisibilityReady: true,
        allReady: true,
      });
    const statusSpy = vi.spyOn(capacitorNative, "getDeepFocusStatusNative").mockResolvedValue({
      enabled: true,
      active: false,
      blockingNow: false,
      permissionRevokedMidSession: false,
      lockPolicy: "standard",
      customConfig: { allowPause: true, allowEndEarly: true, allowEmergencyExit: true },
      selectedPackages: ["com.instagram.android"],
      activeProfileId: "",
      profiles: [],
      permissions: {
        ...createDefaultDeepFocusPermissions(),
        accessibilityEnabled: true,
        serviceConnected: true,
        appVisibilityReady: true,
        allReady: true,
      },
      stats: createDefaultDeepFocusStats(),
      activeSessionId: "",
      sessionAttemptsCount: 0,
      endAt: 0,
    });
    const listenersSpy = vi
      .spyOn(capacitorNative, "registerDeepFocusListeners")
      .mockResolvedValue(() => {});

    try {
      render(
        <FocusProvider>
          <DeepFocusScreen />
        </FocusProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText("Android protection diagnostics")).toBeTruthy();
        expect(screen.getAllByText("Instagram").length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.queryByText("Android app required for real app blocking")).toBeNull();
      expect(screen.getByText(/Android native support:/i).parentElement?.textContent).toContain(
        "Native active",
      );
      expect(screen.getByText(/Accessibility permission:/i).parentElement?.textContent).toContain(
        "Enabled",
      );
      expect(
        screen.getByText(/Accessibility service connection:/i).parentElement?.textContent,
      ).toContain("Connected");
      expect(screen.getByText(/App discovery:/i).parentElement?.textContent).toContain("Available");
      expect(screen.getByText(/Overall Deep Focus:/i).parentElement?.textContent).toContain(
        "Ready",
      );
    } finally {
      verifySpy.mockRestore();
      androidSpy.mockRestore();
      nativeSpy.mockRestore();
      appsSpy.mockRestore();
      permsSpy.mockRestore();
      statusSpy.mockRestore();
      listenersSpy.mockRestore();
      if (prevAndroidBridge === undefined) {
        delete win.androidBridge;
      } else {
        win.androidBridge = prevAndroidBridge;
      }
      if (prevCapacitor === undefined) {
        delete win.Capacitor;
      } else {
        win.Capacitor = prevCapacitor;
      }
      capacitorNative.resetNativeAndroidBridgeCache();
    }
  });

  it("shows Restricted Settings Open App Info button, honest Disconnected status, and 11-step setup wizard", async () => {
    localStorage.setItem("focus.onboardingCompleted", "true");
    capacitorNative.resetNativeAndroidBridgeCache();

    const verifySpy = vi
      .spyOn(capacitorNative, "verifyNativeAndroidBridge")
      .mockResolvedValue(true);
    const androidSpy = vi.spyOn(capacitorNative, "isCapacitorAndroid").mockReturnValue(true);
    const nativeSpy = vi.spyOn(capacitorNative, "isCapacitorNative").mockReturnValue(true);
    const appsSpy = vi.spyOn(capacitorNative, "fetchInstalledAppsNative").mockResolvedValue({
      apps: SAMPLE_APPS,
      available: true,
    });
    const permsSpy = vi
      .spyOn(capacitorNative, "checkDeepFocusPermissionsNative")
      .mockResolvedValue({
        ...createDefaultDeepFocusPermissions(),
        accessibilityEnabled: false,
        serviceConnected: false,
        usageAccessGranted: false,
        batteryOptimizationIgnored: false,
        notificationsGranted: false,
        exactAlarmGranted: false,
        appVisibilityReady: true,
        mayNeedRestrictedSettings: true,
        sdkInt: 35,
        androidVersionName: "15",
        allReady: false,
        overallReady: false,
      });
    const statusSpy = vi.spyOn(capacitorNative, "getDeepFocusStatusNative").mockResolvedValue({
      enabled: false,
      active: false,
      blockingNow: false,
      permissionRevokedMidSession: false,
      lockPolicy: "standard",
      customConfig: { allowPause: true, allowEndEarly: true, allowEmergencyExit: true },
      selectedPackages: [],
      activeProfileId: "",
      profiles: [],
      permissions: {
        ...createDefaultDeepFocusPermissions(),
        accessibilityEnabled: false,
        serviceConnected: false,
        usageAccessGranted: false,
        batteryOptimizationIgnored: false,
        notificationsGranted: false,
        exactAlarmGranted: false,
        appVisibilityReady: true,
        mayNeedRestrictedSettings: true,
        sdkInt: 35,
        androidVersionName: "15",
        allReady: false,
        overallReady: false,
      },
      stats: createDefaultDeepFocusStats(),
      activeSessionId: "",
      sessionAttemptsCount: 0,
      endAt: 0,
    });
    const listenersSpy = vi
      .spyOn(capacitorNative, "registerDeepFocusListeners")
      .mockResolvedValue(() => {});
    const appDetailsSpy = vi
      .spyOn(capacitorNative, "openAppDetailsSettingsNative")
      .mockResolvedValue(undefined);
    const accSettingsSpy = vi
      .spyOn(capacitorNative, "openAccessibilitySettingsNative")
      .mockResolvedValue(undefined);

    try {
      render(
        <FocusProvider>
          <DeepFocusScreen />
        </FocusProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId("restricted-settings-guide")).toBeTruthy();
      });

      expect(
        screen.getByText(/Accessibility service connection:/i).parentElement?.textContent,
      ).toContain("Disconnected");
      expect(screen.getByText(/Overall Deep Focus:/i).parentElement?.textContent).toContain(
        "Needs setup",
      );
      expect(screen.getByText(/Notification permission:/i).parentElement?.textContent).toContain(
        "Not granted",
      );
      expect(screen.getByText(/Background timer readiness:/i).parentElement?.textContent).toContain(
        "Approximate alarms",
      );

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /^open app info$/i }));
      });
      expect(appDetailsSpy).toHaveBeenCalledTimes(1);

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /^wizard$/i }));
      });
      expect(screen.getByText("Step 1 of 11")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: /next step/i }));
      expect(screen.getByText("Step 2 of 11")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /next step/i }));
      expect(screen.getByText("Accessibility API Prominent Disclosure")).toBeTruthy();
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: /i understand and consent to foreground app window detection/i,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: /next step/i }));
      fireEvent.click(screen.getByRole("button", { name: /next step/i }));
      expect(screen.getByText("Step 5 of 11")).toBeTruthy();

      await act(async () => {
        const buttons = screen.getAllByRole("button", { name: /open accessibility settings/i });
        fireEvent.click(buttons[buttons.length - 1]!);
      });
      expect(accSettingsSpy).toHaveBeenCalled();
    } finally {
      verifySpy.mockRestore();
      androidSpy.mockRestore();
      nativeSpy.mockRestore();
      appsSpy.mockRestore();
      permsSpy.mockRestore();
      statusSpy.mockRestore();
      listenersSpy.mockRestore();
      appDetailsSpy.mockRestore();
      accSettingsSpy.mockRestore();
      capacitorNative.resetNativeAndroidBridgeCache();
    }
  });
});
