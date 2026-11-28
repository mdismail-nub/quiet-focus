package dev.mdismail.quietfocus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import androidx.core.content.ContextCompat;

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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(context, completeIntent);
            } else {
                context.startService(completeIntent);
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
}
