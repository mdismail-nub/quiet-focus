import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatFirebaseAuthError, isPopupBlockedAuthError } from "@/lib/firebase";
import { mergeSessionsLocalAndCloud } from "@/lib/sync-service";
import { loadCachedLeaderboardWithMeta, mapLeaderboardDoc } from "@/lib/social-service";
import {
  canPauseSessionFreely,
  canUseEmergencyExit,
  createDefaultDeepFocusConfig,
  createDefaultDeepFocusPermissions,
} from "@/lib/deep-focus";
import serverHandler from "@/server";

const rootDir = process.cwd();

describe("Auth, cloud session merge & leaderboard hardening", () => {
  it("identifies popup-blocked / COOP errors for redirect fallback and formats requires-recent-login", () => {
    expect(isPopupBlockedAuthError({ code: "auth/popup-blocked" })).toBe(true);
    expect(
      isPopupBlockedAuthError({ code: "auth/operation-not-supported-in-this-environment" }),
    ).toBe(true);
    expect(
      isPopupBlockedAuthError(
        new Error("Cross-Origin-Opener-Policy policy would block the window.closed call."),
      ),
    ).toBe(true);
    expect(isPopupBlockedAuthError({ code: "auth/network-request-failed" })).toBe(false);

    expect(formatFirebaseAuthError({ code: "auth/requires-recent-login" })).toContain(
      "sign in again",
    );
  });

  it("merges local and cloud sessions idempotently without dropping local unsynced history", () => {
    const merged = mergeSessionsLocalAndCloud(
      [
        {
          id: "sess_1001",
          startedAt: 1000,
          endedAt: 2000,
          minutes: 25,
          label: "Math",
          synced: false,
        },
        {
          id: "sess_local_3",
          startedAt: 5000,
          endedAt: 6000,
          minutes: 15,
          synced: false,
        },
      ],
      [
        {
          id: "sess_1001",
          startedAt: 1000,
          endedAt: 2000,
          minutes: 25,
          label: "Math",
          synced: true,
          syncedAt: 9999,
        },
        {
          id: "sess_cloud_2",
          startedAt: 3000,
          endedAt: 4000,
          minutes: 50,
          label: "Writing",
          synced: true,
          syncedAt: 8888,
        },
      ],
    );

    expect(merged.map((s) => s.id)).toEqual(["sess_1001", "sess_cloud_2", "sess_local_3"]);
    expect(merged[0]?.synced).toBe(true);
    expect(merged[0]?.syncedAt).toBe(9999);
    expect(merged[1]?.label).toBe("Writing");
    expect(merged[2]?.synced).toBe(false);
  });

  it("computes daily/weekly session counts accurately and zeroes stale leaderboard periods", () => {
    const rowToday = mapLeaderboardDoc(
      {
        userId: "u1",
        username: "focus_pro",
        avatarId: "amber",
        privacy: "public",
        level: 4,
        currentStreak: 3,
        dailyKey: "2026-12-03",
        dailyMinutes: 75,
        dailySessions: 2,
        weeklyKey: "2026-W49",
        weeklyMinutes: 200,
        weeklySessions: 5,
        totalMinutes: 500,
        totalSessions: 14,
      },
      "daily",
      "2026-12-03",
      "2026-W49",
    );
    expect(rowToday.minutes).toBe(75);
    expect(rowToday.sessions).toBe(2);

    const rowStaleDay = mapLeaderboardDoc(
      {
        userId: "u2",
        username: "yesterday_user",
        dailyKey: "2026-12-02",
        dailyMinutes: 120,
        dailySessions: 4,
        weeklyKey: "2026-W49",
        weeklyMinutes: 120,
        weeklySessions: 4,
        totalMinutes: 120,
        totalSessions: 4,
      },
      "daily",
      "2026-12-03",
      "2026-W49",
    );
    expect(rowStaleDay.minutes).toBe(0);
    expect(rowStaleDay.sessions).toBe(0);
  });

  it("isolates cached friend leaderboards by sub-period and exposes cache metadata", () => {
    localStorage.clear();
    localStorage.setItem(
      "focus.leaderboardCache.friends_daily",
      JSON.stringify({
        cachedAt: 1700000000000,
        rows: [
          {
            userId: "u1",
            username: "alice",
            avatarId: "amber",
            privacy: "public",
            level: 2,
            currentStreak: 1,
            minutes: 50,
            sessions: 2,
            totalMinutes: 50,
            dailyMinutes: 50,
            weeklyMinutes: 50,
            dailySessions: 2,
            weeklySessions: 2,
            totalSessions: 2,
          },
        ],
      }),
    );

    const daily = loadCachedLeaderboardWithMeta("friends", "daily");
    const weekly = loadCachedLeaderboardWithMeta("friends", "weekly");
    expect(daily.rows).toHaveLength(1);
    expect(daily.cachedAt).toBe(1700000000000);
    expect(weekly.rows).toHaveLength(0);
  });
});

describe("Deep Focus custom lock policy & native Android enforcement", () => {
  it("evaluates canUseEmergencyExit and canPauseSessionFreely consistently", () => {
    const base = {
      ...createDefaultDeepFocusConfig(),
      enabled: true,
      selectedPackages: ["com.instagram.android"],
    };
    const readyPerms = {
      ...createDefaultDeepFocusPermissions(),
      accessibilityEnabled: true,
      serviceConnected: true,
      allReady: true,
    };

    expect(
      canUseEmergencyExit({
        ...base,
        lockPolicy: "custom",
        customConfig: { allowPause: false, allowEndEarly: false, allowEmergencyExit: false },
      }),
    ).toBe(false);

    expect(
      canUseEmergencyExit({
        ...base,
        lockPolicy: "custom",
        customConfig: { allowPause: false, allowEndEarly: false, allowEmergencyExit: true },
      }),
    ).toBe(true);

    expect(
      canPauseSessionFreely({
        config: {
          ...base,
          lockPolicy: "custom",
          customConfig: { allowPause: true, allowEndEarly: false, allowEmergencyExit: false },
        },
        timerKind: "focus",
        isAndroid: true,
        permissions: readyPerms,
      }),
    ).toBe(true);
  });

  it("enforces Custom & Strict controls in native Kotlin and Java timer services", () => {
    const managerKt = fs.readFileSync(
      path.join(
        rootDir,
        "android/app/src/main/java/dev/mdismail/quietfocus/deepfocus/DeepFocusManager.kt",
      ),
      "utf8",
    );
    const pluginKt = fs.readFileSync(
      path.join(
        rootDir,
        "android/app/src/main/java/dev/mdismail/quietfocus/deepfocus/DeepFocusPlugin.kt",
      ),
      "utf8",
    );
    const timerServiceJava = fs.readFileSync(
      path.join(
        rootDir,
        "android/app/src/main/java/dev/mdismail/quietfocus/FocusTimerService.java",
      ),
      "utf8",
    );

    expect(managerKt).toContain("fun shouldBlockPauseControl");
    expect(managerKt).toContain("fun shouldBlockEndEarlyControl");
    expect(managerKt).toContain("fun shouldAllowEmergencyExitControl");
    expect(managerKt).toContain("fun isActiveLockBlockingConfigChanges");
    expect(pluginKt).toContain("DeepFocusManager.shouldBlockPauseControl");
    expect(pluginKt).toContain("DeepFocusManager.shouldBlockEndEarlyControl");
    expect(pluginKt).toContain("DeepFocusManager.isActiveLockBlockingConfigChanges");
    expect(timerServiceJava).toContain("DeepFocusManager.shouldBlockPauseControl");
    expect(timerServiceJava).toContain("DeepFocusManager.shouldBlockEndEarlyControl");
  });
});

describe("Server payload limits, UI selection safety & lazy analytics", () => {
  it("rejects oversized JSON bodies on push endpoints with 413 and unauthenticated /api/sessions/validate with 401", async () => {
    const oversized = JSON.stringify({
      installationId: "inst-1",
      installSecret: "sec-1",
      pad: "x".repeat(40_000),
    });

    const pushRes = await serverHandler.fetch(
      new Request("http://localhost:3000/api/push/preferences", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-installation-id": "inst-1",
        },
        body: oversized,
      }),
      {},
      {},
    );
    expect(pushRes.status).toBe(413);

    const validateRes = await serverHandler.fetch(
      new Request("http://localhost:3000/api/sessions/validate", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer invalid-token",
        },
        body: oversized,
      }),
      {},
      {},
    );
    expect(validateRes.status).toBe(401);
  });

  it("enforces selection/drag protection in CSS & root shell, lazy-loads analytics, and supports account deletion", () => {
    const css = fs.readFileSync(path.join(rootDir, "src/styles.css"), "utf8");
    const rootTsx = fs.readFileSync(path.join(rootDir, "src/routes/__root.tsx"), "utf8");
    const progressTsx = fs.readFileSync(path.join(rootDir, "src/routes/progress.tsx"), "utf8");
    const settingsTsx = fs.readFileSync(path.join(rootDir, "src/routes/settings.tsx"), "utf8");

    expect(css).toContain("user-drag: none");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("select,");
    expect(rootTsx).toContain("dragstart");
    expect(rootTsx).toContain("select,");
    expect(progressTsx).toContain("lazy(() =>");
    expect(settingsTsx).toContain("deleteAccountAndData");
  });
});
