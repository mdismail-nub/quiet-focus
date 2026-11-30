package dev.mdismail.quietfocus.deepfocus

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import dev.mdismail.quietfocus.MainActivity
import dev.mdismail.quietfocus.R

object DeepFocusNotificationManager {
    private const val CHANNEL_DEEP_FOCUS = "quiet_focus_deep_focus"
    private const val CHANNEL_DEEP_FOCUS_URGENT = "quiet_focus_deep_focus_urgent"
    private const val NOTIF_PERMISSION_REVOKED_ID = 4301
    private const val NOTIF_DEEP_FOCUS_ACTIVE_ID = 4302
    private const val NOTIF_BLOCKED_FALLBACK_ID = 4303

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val channel = NotificationChannel(
            CHANNEL_DEEP_FOCUS,
            "Deep Focus App Guard",
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = "Status alerts for Deep Focus app blocking and permission changes"
            setShowBadge(false)
        }
        nm.createNotificationChannel(channel)

        val urgentChannel = NotificationChannel(
            CHANNEL_DEEP_FOCUS_URGENT,
            "Deep Focus Redirect Alerts",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Alerts when a blocked app is opened while Deep Focus is active"
            setShowBadge(false)
        }
        nm.createNotificationChannel(urgentChannel)
    }

    fun showProtectionActiveNotification(context: Context, blockedCount: Int, policy: String) {
        ensureChannel(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            context,
            4302,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val modeLabel = when (policy) {
            DeepFocusPreferences.POLICY_STRICT -> "Strict Mode"
            DeepFocusPreferences.POLICY_CUSTOM -> "Custom Mode"
            else -> "Standard Mode"
        }
        val builder = NotificationCompat.Builder(context, CHANNEL_DEEP_FOCUS)
            .setSmallIcon(R.drawable.ic_stat_focus)
            .setColor(Color.parseColor("#FF8A3D"))
            .setContentTitle("Deep Focus protecting your session")
            .setContentText("$blockedCount distracting apps paused · $modeLabel")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(pending)

        try {
            nm.notify(NOTIF_DEEP_FOCUS_ACTIVE_ID, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted
        }
    }

    fun showBlockedRedirectFallbackNotification(
        context: Context,
        appName: String,
        blockIntent: Intent,
    ) {
        ensureChannel(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val pending = PendingIntent.getActivity(
            context,
            4303,
            blockIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(context, CHANNEL_DEEP_FOCUS_URGENT)
            .setSmallIcon(R.drawable.ic_stat_focus)
            .setColor(Color.parseColor("#FF8A3D"))
            .setContentTitle("$appName is paused during Deep Focus")
            .setContentText("Tap to return to your active Focus session.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .setFullScreenIntent(pending, true)

        try {
            nm.notify(NOTIF_BLOCKED_FALLBACK_ID, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted
        }
    }

    fun clearProtectionActiveNotification(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        nm.cancel(NOTIF_DEEP_FOCUS_ACTIVE_ID)
        nm.cancel(NOTIF_BLOCKED_FALLBACK_ID)
    }

    fun notifyPermissionRevoked(context: Context) {
        ensureChannel(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val settingsIntent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        val pending = PendingIntent.getActivity(
            context,
            4301,
            settingsIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(context, CHANNEL_DEEP_FOCUS)
            .setSmallIcon(R.drawable.ic_stat_focus)
            .setColor(Color.parseColor("#F2688A"))
            .setContentTitle("Deep Focus protection paused")
            .setContentText("Accessibility permission was turned off. Re-enable Focus Deep Focus App Guard to resume blocking.")
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "Accessibility permission was turned off while Deep Focus was running. Re-enable Focus Deep Focus App Guard in Android Accessibility Settings to resume app blocking."
                )
            )
            .setAutoCancel(true)
            .setContentIntent(pending)

        try {
            nm.notify(NOTIF_PERMISSION_REVOKED_ID, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted
        }
    }

    fun clearAllNotifications(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        nm.cancel(NOTIF_DEEP_FOCUS_ACTIVE_ID)
        nm.cancel(NOTIF_PERMISSION_REVOKED_ID)
        nm.cancel(NOTIF_BLOCKED_FALLBACK_ID)
    }
}
