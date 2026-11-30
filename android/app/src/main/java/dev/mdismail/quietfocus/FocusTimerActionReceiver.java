package dev.mdismail.quietfocus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import dev.mdismail.quietfocus.deepfocus.DeepFocusManager;

public class FocusTimerActionReceiver extends BroadcastReceiver {
    public static final String ACTION_PAUSE = "dev.mdismail.quietfocus.widget.PAUSE";
    public static final String ACTION_RESUME = "dev.mdismail.quietfocus.widget.RESUME";
    public static final String ACTION_STOP = "dev.mdismail.quietfocus.widget.STOP";
    public static final String ACTION_QUICK_START = "dev.mdismail.quietfocus.widget.QUICK_START";
    public static final String EXTRA_MINUTES = "minutes";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        Intent serviceIntent = new Intent(context, FocusTimerService.class);
        if (ACTION_PAUSE.equals(action)) {
            if (DeepFocusManager.shouldHideNotificationControls(context)) return;
            serviceIntent.setAction(FocusTimerService.ACTION_PAUSE);
            startServiceCompat(context, serviceIntent);
        } else if (ACTION_RESUME.equals(action)) {
            serviceIntent.setAction(FocusTimerService.ACTION_RESUME);
            startServiceCompat(context, serviceIntent);
        } else if (ACTION_STOP.equals(action)) {
            if (DeepFocusManager.shouldHideNotificationControls(context)) return;
            serviceIntent.setAction(FocusTimerService.ACTION_STOP);
            try {
                context.startService(serviceIntent);
            } catch (RuntimeException ex) {
                // Service may not be running in background on Android 8+
                FocusTimerService.cancelCompletionAlarm(context);
                int focusMinutes = FocusNativeState.getFocusMinutes(context);
                FocusNativeState.saveTimerState(
                    context,
                    "idle",
                    "focus",
                    "",
                    FocusNativeState.getLabel(context),
                    focusMinutes,
                    focusMinutes,
                    0L,
                    0L,
                    focusMinutes * 60000L,
                    FocusNativeState.getScheduleVersion(context) + 1
                );
                DeepFocusManager.onTimerStoppedOrAbandoned(context);
                FocusWidgetHelper.updateAllWidgets(context);
            }
        } else if (ACTION_QUICK_START.equals(action)) {
            if ("running".equals(FocusNativeState.getStatus(context))) {
                return;
            }
            int minutes = Math.max(1, intent.getIntExtra(EXTRA_MINUTES, 25));
            long now = System.currentTimeMillis();
            long endAt = now + minutes * 60000L;
            String sessionId = "s_" + now + "_" + minutes;
            FocusNativeState.saveTimerState(
                context,
                "running",
                "focus",
                sessionId,
                "",
                minutes,
                minutes,
                now,
                endAt,
                minutes * 60000L,
                FocusNativeState.getScheduleVersion(context) + 1
            );
            serviceIntent.setAction(FocusTimerService.ACTION_START);
            startServiceCompat(context, serviceIntent);
        }
    }

    private static void startServiceCompat(Context context, Intent serviceIntent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(context, serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (RuntimeException ignored) {
            // Android 12–16 background FGS restriction fallback
            FocusWidgetHelper.updateAllWidgets(context);
        }
    }
}
