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
import { FocusProvider, useFocus } from "@/lib/focus-store";
import { DeepFocusScreen } from "@/routes/deep-focus";

vi.mock("@/lib/firebase", () => ({
  auth: {},
  googleProvider: {},
  testConnection: vi.fn().mockResolvedValue(true),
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
});
