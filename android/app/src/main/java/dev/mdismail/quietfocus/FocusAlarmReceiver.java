package dev.mdismail.quietfocus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import androidx.core.content.ContextCompat;
import dev.mdismail.quietfocus.deepfocus.DeepFocusManager;

public class FocusAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_TIMER_EXPIRED = "dev.mdismail.quietfocus.alarm.TIMER_EXPIRED";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_TIMER_EXPIRED.equals(intent.getAction())) return;

        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        try {
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "quietfocus:AlarmCompletion");
                wakeLock.acquire(8000L);
            }

            if (!"running".equals(FocusNativeState.getStatus(context))) return;
            long endAt = FocusNativeState.getEndAt(context);
            if (endAt > System.currentTimeMillis() + 1500L) return;

            Intent completeIntent = new Intent(context, FocusTimerService.class);
            completeIntent.setAction(FocusTimerService.ACTION_COMPLETE);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ContextCompat.startForegroundService(context, completeIntent);
                } else {
                    context.startService(completeIntent);
                }
            } catch (RuntimeException ex) {
                // Android 12–16 / OEM background FGS restrictions fallback:
                // complete session state and post notification directly without crashing.
                completeDirectlyFallback(context);
            }
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (RuntimeException ignored) {
                    // Already released
                }
            }
        }
    }

    private static void completeDirectlyFallback(Context context) {
        String kind = FocusNativeState.getKind(context);
        String sessionId = FocusNativeState.getSessionId(context);
        String label = FocusNativeState.getLabel(context);
        int minutes = FocusNativeState.getMinutes(context);
        int focusMinutes = FocusNativeState.getFocusMinutes(context);
        long startedAt = FocusNativeState.getStartedAt(context);
        long endAt = FocusNativeState.getEndAt(context);
        long endedAt = endAt > 0L ? endAt : System.currentTimeMillis();

        if ("focus".equals(kind)) {
            FocusNativeState.recordBackgroundCompletion(
                context,
                sessionId,
                "focus",
                minutes,
                label,
                startedAt > 0L ? startedAt : endedAt - minutes * 60000L,
                endedAt
            );
            FocusNativeState.saveTimerState(
                context,
                "completed",
                "focus",
                sessionId,
                label,
                minutes,
                focusMinutes,
                startedAt,
                endedAt,
                0L,
                FocusNativeState.getScheduleVersion(context) + 1
            );
            DeepFocusManager.onTimerCompleted(context, minutes);
        } else {
            FocusNativeState.saveTimerState(
                context,
                "idle",
                "focus",
                "",
                label,
                focusMinutes,
                focusMinutes,
                0L,
                0L,
                focusMinutes * 60000L,
                FocusNativeState.getScheduleVersion(context) + 1
            );
            DeepFocusManager.onTimerStoppedOrAbandoned(context);
        }

        FocusTimerService.postCompletionNotificationIfNeeded(context, sessionId, kind, minutes, label);
        FocusWidgetHelper.updateAllWidgets(context);
    }
}
