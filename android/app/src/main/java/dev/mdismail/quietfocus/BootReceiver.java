package dev.mdismail.quietfocus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import dev.mdismail.quietfocus.deepfocus.DeepFocusManager;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            return;
        }

        FocusWidgetHelper.updateAllWidgets(context);
        DeepFocusManager.reconcileOnBootOrRestore(context);

        if ("running".equals(FocusNativeState.getStatus(context))) {
            long endAt = FocusNativeState.getEndAt(context);
            Intent serviceIntent = new Intent(context, FocusTimerService.class);
            if (endAt <= System.currentTimeMillis()) {
                serviceIntent.setAction(FocusTimerService.ACTION_COMPLETE);
            } else {
                serviceIntent.setAction(FocusTimerService.ACTION_START);
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ContextCompat.startForegroundService(context, serviceIntent);
                } else {
                    context.startService(serviceIntent);
                }
            } catch (RuntimeException ignored) {
                // Restricted background start on Android 12+ OEMs; state remains reconciled for next app open
            }
        }
    }
}
