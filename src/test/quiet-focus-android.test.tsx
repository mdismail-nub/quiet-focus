import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CloudMascot, type CloudExpression } from "@/components/CloudMascot";
import { FirstTimeOnboarding } from "@/components/FirstTimeOnboarding";
import { SplashLaunchGate } from "@/components/SplashLaunchGate";
import { Logo } from "@/components/ui-kit";
import { AMBIENT_OPTIONS, clampAmbientVolume } from "@/lib/ambient";
import { FocusProvider, useFocus } from "@/lib/focus-store";
import { DEFAULT_TIMEZONE, defaultNotificationPreferences } from "@/lib/notifications-core";
import {
  COMPLETION_MESSAGES,
  WIDGET_STYLES,
  getTimeBasedGreeting,
  pickCompletionMessage,
  sanitizeWidgetStyle,
} from "@/lib/widgets";
import { routeTree } from "@/routeTree.gen";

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

const { requestPermMock } = vi.hoisted(() => ({
  requestPermMock: vi.fn().mockResolvedValue("granted"),
}));

vi.mock("@/lib/notification-db", () => ({
  loadNotificationRecord: vi.fn().mockResolvedValue({
    installationId: "test-inst",
    installSecret: "test-sec",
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

vi.mock("@/lib/notification-client", () => ({
  getNotificationSupport: vi.fn(() => ({
    notificationApi: true,
    serviceWorker: false,
    pushManager: false,
    actionsSupported: false,
    isIOS: false,
    isStandalone: false,
    iosNeedsHomeScreen: false,
  })),
  getPermissionState: vi.fn(() => "default"),
  refreshPermissionState: vi.fn().mockResolvedValue("default"),
  requestNotificationPermissionExplicit: (...args: unknown[]) => requestPermMock(...args),
  showAppNotification: vi.fn().mockResolvedValue(true),
  closeAppNotificationsByTag: vi.fn().mockResolvedValue(undefined),
  syncPushSubscriptionAndPrefs: vi.fn().mockResolvedValue({ subscribed: false, offline: false }),
  syncSessionScheduleToServer: vi.fn().mockResolvedValue({ scheduled: false, offline: false }),
  cancelSessionScheduleOnServer: vi.fn().mockResolvedValue(undefined),
  sendServerOrLocalTestNotification: vi
    .fn()
    .mockResolvedValue({ ok: true, via: "local", message: "ok" }),
}));

describe("Focus Android & UI foundations", () => {
  beforeEach(() => {
    localStorage.clear();
    requestPermMock.mockClear();
  });

  it("renders all five CloudMascot expressions cleanly", () => {
    const expressions: CloudExpression[] = [
      "sleeping",
      "happy",
      "focused",
      "excited",
      "celebrating",
    ];
    for (const expression of expressions) {
      const { unmount } = render(<CloudMascot expression={expression} size="md" />);
      const img = screen.getByRole("img");
      expect(img.getAttribute("data-expression")).toBe(expression);
      unmount();
    }
  });

  it("walks through all 4 onboarding steps without auto-prompting notifications", async () => {
    const onFinish = vi.fn();
    render(
      <FocusProvider>
        <FirstTimeOnboarding onFinish={onFinish} />
      </FocusProvider>,
    );

    expect(screen.getByText("Make time for what matters.")).toBeTruthy();
    expect(requestPermMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByText("Build better habits")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByText("Daily focus goal")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /2 hours/i }));

    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByText("Personalize experience")).toBeTruthy();
    expect(requestPermMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: /dark/i }));
    fireEvent.click(screen.getByRole("button", { name: /enable notifications/i }));

    await waitFor(() => {
      expect(requestPermMock).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole("button", { name: /start focusing/i }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("includes Forest soundscape and clamps ambient volume bounds", () => {
    expect(AMBIENT_OPTIONS.map((o) => o.id)).toContain("forest");
    expect(clampAmbientVolume(0)).toBe(0.05);
    expect(clampAmbientVolume(1.5)).toBe(1);
    expect(clampAmbientVolume(undefined)).toBe(0.7);
  });

  it("supports all 4 widget styles, greetings, and completion messages", () => {
    expect(WIDGET_STYLES.map((s) => s.id)).toEqual(["cotton_candy", "peachy", "minty", "midnight"]);
    expect(sanitizeWidgetStyle("peachy")).toBe("peachy");
    expect(sanitizeWidgetStyle("unknown")).toBe("cotton_candy");

    expect(getTimeBasedGreeting(new Date(2026, 4, 1, 9, 0))).toBe("Good morning");
    expect(getTimeBasedGreeting(new Date(2026, 4, 1, 14, 0))).toBe("Good afternoon");
    expect(getTimeBasedGreeting(new Date(2026, 4, 1, 19, 0))).toBe("Good evening");
    expect(pickCompletionMessage(0)).toBe(COMPLETION_MESSAGES[0]);
  });

  it("uses Asia/Dhaka as default notification timezone", () => {
    expect(DEFAULT_TIMEZONE).toBe("Asia/Dhaka");
    expect(defaultNotificationPreferences().timezone).toBe("Asia/Dhaka");
  });

  it("matches /widgets route in router tree", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/widgets");
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("restores an expired running timer cleanly without creating duplicate sessions", async () => {
    const now = Date.now();
    const expiredEndAt = now - 5000;
    const startedAt = expiredEndAt - 25 * 60000;
    localStorage.setItem("focus.onboardingCompleted", "true");
    localStorage.setItem(
      "focus.timer",
      JSON.stringify({
        kind: "focus",
        minutes: 25,
        focusMinutes: 25,
        label: "Deep focus",
        status: "running",
        startedAt,
        endAt: expiredEndAt,
        leftMs: 0,
        sessionId: "sess_dedupe_test",
        scheduleVersion: 1,
      }),
    );

    function Harness() {
      const f = useFocus();
      return (
        <div>
          <span data-testid="status">{f.timer.status}</span>
          <span data-testid="count">{f.sessions.length}</span>
          <button type="button" onClick={() => f.replayOnboarding()}>
            replay
          </button>
          <span data-testid="onboarded">{String(f.onboardingCompleted)}</span>
          <span data-testid="export-len">{f.exportDataJson().length}</span>
        </div>
      );
    }

    render(
      <FocusProvider>
        <Harness />
      </FocusProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("completed");
      expect(screen.getByTestId("count").textContent).toBe("1");
    });

    // Ensure export and onboarding replay work cleanly
    expect(Number(screen.getByTestId("export-len").textContent)).toBeGreaterThan(20);
    act(() => {
      fireEvent.click(screen.getByText("replay"));
    });
    expect(screen.getByTestId("onboarded").textContent).toBe("false");
  });

  it("hydrates FocusProvider and SplashLaunchGate from SSR HTML without mismatch warnings", async () => {
    function SsrGreetingProbe() {
      const f = useFocus();
      const greeting = f.ready ? getTimeBasedGreeting() : "Ready to focus?";
      return (
        <div>
          <h1>{greeting}</h1>
          <span>{f.notificationSupport.notificationApi ? "api" : "no-api"}</span>
          <CloudMascot expression={f.ready ? "excited" : "happy"} size="sm" />
        </div>
      );
    }

    const ssrHtml = renderToString(
      <FocusProvider>
        <SplashLaunchGate>
          <SsrGreetingProbe />
        </SplashLaunchGate>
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
            <SplashLaunchGate>
              <SsrGreetingProbe />
            </SplashLaunchGate>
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

  it("renders the Focus brand name and previous ring logo mark", () => {
    const html = renderToString(<Logo />);
    expect(html).toContain(">Focus<");
    expect(html).not.toContain("Quiet Focus");
    expect(html).toContain("<svg");
    expect(html).toContain("M12 2a10 10 0 0 1 10 10");
  });
});
