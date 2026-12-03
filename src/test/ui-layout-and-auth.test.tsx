import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const focusMockHolder = vi.hoisted(() => ({
  current: null as unknown,
}));

vi.mock("@/lib/focus-store", async () => {
  const actual = await vi.importActual<typeof import("@/lib/focus-store")>("@/lib/focus-store");
  return {
    ...actual,
    FocusProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
    useFocus: () => focusMockHolder.current as ReturnType<typeof actual.useFocus>,
  };
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AuthErrorAlert, BottomNav, Sheet } from "@/components/ui-kit";
import { computeAnalytics, computeGamificationSummary } from "@/lib/gamification";
import * as socialService from "@/lib/social-service";
import { getAuthErrorPresentation } from "@/lib/utils";
import { routeTree } from "@/routeTree.gen";

async function renderRoute(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  });
  await router.load();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...result, router };
}

function makeFocusStub(overrides: Record<string, unknown> = {}) {
  return {
    ready: true,
    timer: {
      kind: "focus" as const,
      status: "idle" as const,
      minutes: 25,
      focusMinutes: 25,
      label: "",
      endAt: null,
      leftMs: 25 * 60_000,
    },
    left: 25 * 60_000,
    sessions: [],
    settings: {
      defaultMinutes: 25,
      customMinutes: 45,
      pomodoro: false,
      breakMinutes: 5,
      dailyGoal: 60,
      theme: "light" as const,
      landscapeTheme: "warm" as const,
      ambient: "off" as const,
      ambientVolume: 0.4,
      ambientPaused: false,
      sound: true,
      chimeTone: "warm" as const,
      chimeVolume: 0.7,
      haptics: true,
      keepAwake: true,
      widgetStyle: "minimal-light" as const,
      customBackgroundEnabled: false,
      customBackgroundDim: 0.35,
    },
    onboardingCompleted: true,
    gamification: computeGamificationSummary([], 60, {}, [], 43_200_000),
    analytics: computeAnalytics([], 43_200_000),
    authReady: true,
    user: null,
    profile: null,
    profileLoading: false,
    profileError: null,
    signingIn: false,
    authError: null,
    authErrorCode: null,
    popupBlockedOfferRedirect: false,
    syncStatus: "offline" as const,
    pendingCount: 0,
    pendingMinutes: 0,
    serverOnline: true,
    leaderboardVersion: 0,
    notificationPrefs: {
      enabled: false,
      sessionCompletion: true,
      sessionOngoing: true,
      dailyMotivation: true,
      breakReminders: true,
      dailyCount: 2 as const,
      morningTime: "09:00",
      afternoonTime: "14:00",
      eveningTime: "20:00",
      customTimes: [],
      quietHoursEnabled: true,
      quietStart: "22:00",
      quietEnd: "07:00",
      activeWeekdays: [0, 1, 2, 3, 4, 5, 6],
      sound: true,
      timezone: "UTC",
      onboardingCompleted: false,
      onboardingDismissed: false,
      recentMessageIds: [],
      updatedAt: 0,
    },
    notificationPermission: "default" as const,
    notificationSupport: { supported: true, webPushSupported: false, iosNeedsHomeScreen: false },
    pushSubscribed: false,
    pushSyncPending: false,
    notificationSyncError: null,
    customBackgroundUrl: null,
    customBackgroundMeta: null,
    deepFocusConfig: {
      enabled: false,
      lockPolicy: "standard" as const,
      selectedPackages: [],
      profiles: [],
      activeProfileId: null,
      customConfig: { allowPause: true, allowEndEarly: true, allowEmergencyExit: true },
    },
    deepFocusStats: {
      totalAttempts: 0,
      distractionsAvoided: 0,
      deepFocusMinutes: 0,
      completedSessions: 0,
      abandonedSessions: 0,
      attemptsByPackage: {},
      appNamesByPackage: {},
    },
    deepFocusPermissions: {
      accessibilityEnabled: false,
      serviceConnected: false,
      usageAccessGranted: false,
      batteryOptimizationIgnored: false,
      appVisibilityReady: false,
      notificationsGranted: false,
      exactAlarmGranted: false,
    },
    deepFocusInstalledApps: [],
    deepFocusLoadingApps: false,
    deepFocusAppDiscoveryAvailable: false,
    deepFocusAppDiscoveryError: null,
    deepFocusBlockingNow: false,
    deepFocusStrictLockActive: false,
    deepFocusRevokedMidSession: false,
    isNativeAndroidRuntime: false,
    start: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    reset: vi.fn(),
    end: vi.fn(),
    dismiss: vi.fn(),
    startBreak: vi.fn(),
    selectMinutes: vi.fn(),
    setLabel: vi.fn(),
    setSettings: vi.fn(),
    clearStats: vi.fn(),
    completeOnboarding: vi.fn(),
    replayOnboarding: vi.fn(),
    signInWithGoogle: vi.fn().mockResolvedValue(undefined),
    signInWithGoogleRedirect: vi.fn().mockResolvedValue(undefined),
    clearAuthError: vi.fn(),
    signOutAccount: vi.fn().mockResolvedValue(undefined),
    retryProfileInit: vi.fn().mockResolvedValue(undefined),
    saveProfileChanges: vi.fn().mockResolvedValue(undefined),
    triggerSync: vi.fn().mockResolvedValue(undefined),
    deleteAccountAndData: vi.fn().mockResolvedValue(undefined),
    exportDataJson: vi.fn(() => "{}"),
    previewChime: vi.fn(),
    setNotificationPrefs: vi.fn(),
    enableCompanionNotifications: vi.fn().mockResolvedValue({ ok: true }),
    disableCompanionNotifications: vi.fn().mockResolvedValue(undefined),
    sendTestCompanionNotification: vi.fn().mockResolvedValue({ ok: true, message: "Sent" }),
    setCustomBackgroundFromFile: vi.fn().mockResolvedValue(undefined),
    clearCustomBackground: vi.fn().mockResolvedValue(undefined),
    setDeepFocusEnabled: vi.fn(),
    setDeepFocusLockPolicy: vi.fn(),
    setDeepFocusSelectedPackages: vi.fn(),
    saveDeepFocusProfile: vi.fn(),
    applyDeepFocusProfile: vi.fn(),
    deleteDeepFocusProfile: vi.fn(),
    refreshDeepFocusStatus: vi.fn().mockResolvedValue(undefined),
    refreshInstalledApps: vi.fn().mockResolvedValue(undefined),
    triggerDeepFocusEmergencyExit: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("UI layout, navigation, empty/error states & auth errors", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    focusMockHolder.current = makeFocusStub();
  });

  it("maps Firebase auth error codes into structured AuthErrorPresentation objects", () => {
    const domainErr = getAuthErrorPresentation(
      "auth/unauthorized-domain",
      "Google Sign-In is not authorized for this domain in Firebase Authentication.",
    );
    expect(domainErr.isDomainError).toBe(true);
    expect(domainErr.title).toBe("Sign-in unavailable on this domain");
    expect(domainErr.consolePath).toContain("Authorized domains");
    expect(domainErr.troubleshootingSteps?.length).toBeGreaterThanOrEqual(2);

    const popupErr = getAuthErrorPresentation("auth/popup-blocked", "Popup blocked.");
    expect(popupErr.isPopupError).toBe(true);
    expect(popupErr.title).toBe("Sign-in popup blocked");

    const netErr = getAuthErrorPresentation("auth/network-request-failed", "Network failed");
    expect(netErr.title).toBe("Network issue");

    const rateErr = getAuthErrorPresentation("auth/too-many-requests", "Rate limited");
    expect(rateErr.title).toBe("Too many attempts");
  });

  it("renders AuthErrorAlert with retry, redirect fallback, dismiss, and collapsible domain details", () => {
    const onRetry = vi.fn();
    const onRedirect = vi.fn();
    const onDismiss = vi.fn();

    render(
      <AuthErrorAlert
        error="Google Sign-In is not authorized for this domain in Firebase Authentication."
        errorCode="auth/unauthorized-domain"
        popupBlocked
        onRetry={onRetry}
        onRedirect={onRedirect}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Sign-in unavailable on this domain")).toBeInTheDocument();
    expect(screen.queryByText(/Current host:/i)).not.toBeInTheDocument();

    const detailsToggle = screen.getByRole("button", { name: /Domain details/i });
    expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(detailsToggle);
    expect(detailsToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Current host:/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Firebase Console → Authentication → Settings → Authorized domains/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Use redirect sign-in" }));
    expect(onRedirect).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss sign-in error" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("renders BottomNav fixed at the mobile viewport bottom with safe-area padding and 4 targets", async () => {
    await renderRoute("/leaderboard");

    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    const wrapper = nav.parentElement;
    expect(wrapper?.className).toContain("fixed");
    expect(wrapper?.className).toContain("bottom-0");
    expect(wrapper?.className).toContain("lg:hidden");
    expect(wrapper?.className).toContain("env(safe-area-inset-bottom)");

    const links = nav.querySelectorAll("a");
    expect(links).toHaveLength(4);
    expect(Array.from(links).map((a) => a.textContent)).toEqual([
      "Focus",
      "Progress",
      "Ranks",
      "Social",
    ]);
    for (const link of links) {
      expect(link.className).toContain("min-h-11");
    }
    expect(BottomNav).toBeDefined();
  });

  it("renders compact Leaderboard empty state, Sign-In card, and AuthErrorAlert with retry", async () => {
    const signInMock = vi.fn().mockResolvedValue(undefined);
    focusMockHolder.current = makeFocusStub({
      user: null,
      authError: "Google Sign-In is not authorized for this domain in Firebase Authentication.",
      authErrorCode: "auth/unauthorized-domain",
      signInWithGoogle: signInMock,
    });

    await renderRoute("/leaderboard");

    expect(screen.getByText("Sign in to join the leaderboard")).toBeInTheDocument();
    expect(screen.getByText("Sign-in unavailable on this domain")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Domain details/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(signInMock).toHaveBeenCalledTimes(1);

    expect(screen.getByText("No verified sessions in this window yet")).toBeInTheDocument();
    const startLink = screen.getByRole("link", { name: /Start focusing/i });
    expect(startLink).toHaveAttribute("href", "/");

    fireEvent.click(screen.getByRole("tab", { name: "Friends" }));
    expect(screen.getByText("No friends ranked yet")).toBeInTheDocument();
    const findFriendsLink = screen.getByRole("link", { name: /Find friends/i });
    expect(findFriendsLink).toHaveAttribute("href", "/social");
  });

  it("renders Leaderboard loading skeleton and error retry recovery cleanly", async () => {
    let resolveFirst!: (val: {
      rows: socialService.LeaderboardRow[];
      lastDoc: null;
      hasMore: boolean;
    }) => void;
    const pendingPromise = new Promise<{
      rows: socialService.LeaderboardRow[];
      lastDoc: null;
      hasMore: boolean;
    }>((res) => {
      resolveFirst = res;
    });

    const fetchSpy = vi
      .spyOn(socialService, "fetchLeaderboard")
      .mockReturnValueOnce(pendingPromise)
      .mockRejectedValueOnce(new Error("Temporary Firestore outage"))
      .mockResolvedValueOnce({
        rows: [
          {
            userId: "u2",
            username: "alex",
            avatarId: "amber",
            privacy: "public",
            minutes: 90,
            sessions: 3,
            level: 4,
            currentStreak: 2,
            totalMinutes: 240,
            dailyMinutes: 90,
            weeklyMinutes: 180,
            dailySessions: 3,
            weeklySessions: 6,
            totalSessions: 9,
          },
        ],
        lastDoc: null,
        hasMore: false,
      });

    focusMockHolder.current = makeFocusStub({
      user: { uid: "u1" },
      profile: {
        userId: "u1",
        username: "maya",
        avatarId: "amber",
        privacy: "public",
        dailyGoal: 60,
        dailyMinutes: 30,
        dailySessions: 1,
        weeklyMinutes: 90,
        weeklySessions: 3,
        totalMinutes: 120,
        totalSessions: 4,
        xp: 200,
        level: 3,
        currentStreak: 2,
        longestStreak: 5,
        createdAtMs: 1_700_000_000_000,
      },
      serverOnline: true,
    });

    await renderRoute("/leaderboard");

    expect(screen.getByLabelText("Loading rankings")).toHaveAttribute("aria-busy", "true");

    resolveFirst({ rows: [], lastDoc: null, hasMore: false });
    await waitFor(() => {
      expect(screen.queryByLabelText("Loading rankings")).not.toBeInTheDocument();
    });

    // Trigger refresh -> fails -> shows retry card
    fireEvent.click(screen.getByRole("button", { name: "Refresh leaderboard" }));
    await waitFor(() => {
      expect(screen.getByText("Couldn't load rankings")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("@alex")).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("renders Social guest view with clean Sign-In card, Rooms preview, and AuthErrorAlert", async () => {
    focusMockHolder.current = makeFocusStub({
      user: null,
      authError: "Google Sign-In is not authorized for this domain in Firebase Authentication.",
      authErrorCode: "auth/unauthorized-domain",
    });

    await renderRoute("/social");

    expect(screen.getByText(/Sign in to sync & compete/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign in with Google/i })).toBeInTheDocument();
    expect(screen.getByText("Sign-in unavailable on this domain")).toBeInTheDocument();
    expect(screen.getByText("Shared Focus Rooms")).toBeInTheDocument();
  });

  it("keeps Progress weekly calendar and Settings AuthErrorAlert responsive across narrow and desktop viewports", async () => {
    focusMockHolder.current = makeFocusStub({
      user: null,
      authError: "Google Sign-In is not authorized for this domain in Firebase Authentication.",
      authErrorCode: "auth/unauthorized-domain",
    });

    const progressRender = await renderRoute("/progress");
    const bottomNavWrapper = progressRender.getByRole("navigation", {
      name: "Primary navigation",
    }).parentElement;
    expect(bottomNavWrapper?.previousElementSibling?.className).not.toBe("flex-1");
    expect(progressRender.container.querySelector(".size-7")).not.toBeNull();
    progressRender.unmount();

    const settingsRender = await renderRoute("/settings");
    expect(settingsRender.getByText("Sign-in unavailable on this domain")).toBeInTheDocument();
    settingsRender.unmount();

    const widgetsRender = await renderRoute("/widgets");
    expect(
      widgetsRender.getByRole("radiogroup", { name: "Widget color style" }).className,
    ).toContain("min-[360px]:grid-cols-2");
    widgetsRender.unmount();
  });

  it("renders bottom Sheet full-width on mobile with sm:max-w-md only on larger viewports", () => {
    render(
      <Sheet open onClose={() => {}} ariaLabel="End session confirmation">
        <h2>End this session?</h2>
      </Sheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "End session confirmation" });
    expect(dialog.className).toContain("w-full");
    expect(dialog.className).toContain("sm:max-w-md");
    expect(dialog.className).not.toMatch(/(^|\s)max-w-md(\s|$)/);
    expect(dialog.className).toContain("rounded-t-[28px]");
    expect(dialog.className).toContain("env(safe-area-inset-bottom)");
  });

  it("removes unconditional max-w-md from FocusScreen while keeping desktop/tablet framing", async () => {
    focusMockHolder.current = makeFocusStub({
      timer: {
        kind: "focus",
        status: "running",
        minutes: 25,
        focusMinutes: 25,
        label: "",
        endAt: Date.now() + 60_000,
        leftMs: 60_000,
      },
      left: 60_000,
    });

    const activeRender = await renderRoute("/");
    const screenRoot = activeRender.container.querySelector(".screen-in");
    expect(screenRoot?.className).toContain("w-full");
    expect(screenRoot?.className).toContain("md:max-w-lg");
    expect(screenRoot?.className).not.toMatch(/(^|\s)max-w-md(\s|$)/);
    activeRender.unmount();
  });

  it("keeps Android native WebView, manifest, and styles configured for full-width edge-to-edge layout", () => {
    const rootDir = resolve(process.cwd());
    const manifest = readFileSync(
      resolve(rootDir, "android/app/src/main/AndroidManifest.xml"),
      "utf8",
    );
    const mainActivity = readFileSync(
      resolve(rootDir, "android/app/src/main/java/dev/mdismail/quietfocus/MainActivity.java"),
      "utf8",
    );
    const stylesV28 = readFileSync(
      resolve(rootDir, "android/app/src/main/res/values-v28/styles.xml"),
      "utf8",
    );
    const capConfig = readFileSync(resolve(rootDir, "capacitor.config.ts"), "utf8");

    expect(manifest).toContain('android:resizeableActivity="true"');
    expect(mainActivity).toContain("WindowCompat.setDecorFitsSystemWindows(window, false)");
    expect(mainActivity).toContain("setUseWideViewPort(true)");
    expect(mainActivity).toContain("LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES");
    expect(stylesV28).toContain("windowLayoutInDisplayCutoutMode");
    expect(capConfig).toContain('initialViewportFitValueHint: "cover"');
    expect(capConfig).toContain("overlaysWebView: true");
  });
});
