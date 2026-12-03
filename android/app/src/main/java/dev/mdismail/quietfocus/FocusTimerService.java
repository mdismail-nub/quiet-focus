package dev.mdismail.quietfocus;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import dev.mdismail.quietfocus.deepfocus.DeepFocusManager;

public class FocusTimerService extends Service {
    public static final String ACTION_START = "dev.mdismail.quietfocus.action.START";
    public static final String ACTION_PAUSE = "dev.mdismail.quietfocus.action.PAUSE";
    public static final String ACTION_RESUME = "dev.mdismail.quietfocus.action.RESUME";
    public static final String ACTION_STOP = "dev.mdismail.quietfocus.action.STOP";
    public static final String ACTION_COMPLETE = "dev.mdismail.quietfocus.action.COMPLETE";

    public static final int FOREGROUND_NOTIFICATION_ID = 4101;
    public static final int COMPLETION_NOTIFICATION_ID = 4102;
    public static final String CHANNEL_TIMER_SERVICE = "quiet_focus_timer_service";
    public static final String CHANNEL_COMPLETION = "quiet_focus_sessions";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable completionRunnable = () -> handleComplete();
    private final Runnable usagePollRunnable = new Runnable() {
        @Override
        public void run() {
            if (DeepFocusManager.shouldPollUsageStats(FocusTimerService.this)) {
                DeepFocusManager.pollUsageStatsFallback(FocusTimerService.this);
                handler.postDelayed(this, 1500L);
            }
        }
    };

    private void startUsagePollIfNeeded() {
        handler.removeCallbacks(usagePollRunnable);
        if (DeepFocusManager.shouldPollUsageStats(this)) {
            handler.postDelayed(usagePollRunnable, 1500L);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureChannels(this);

        String action = intent != null ? intent.getAction() : ACTION_RESUME;
        if (ACTION_STOP.equals(action)) {
            if (DeepFocusManager.shouldBlockEndEarlyControl(this)) {
                return START_STICKY;
            }
            handler.removeCallbacks(usagePollRunnable);
            cancelCompletionCallbacksAndAlarm(this);
            FocusNativeState.saveTimerState(
                this,
                "idle",
                "focus",
                "",
                FocusNativeState.getLabel(this),
                FocusNativeState.getFocusMinutes(this),
                FocusNativeState.getFocusMinutes(this),
                0L,
                0L,
                FocusNativeState.getFocusMinutes(this) * 60000L,
                FocusNativeState.getScheduleVersion(this) + 1
            );
            FocusWidgetHelper.updateAllWidgets(this);
            DeepFocusManager.onTimerStoppedOrAbandoned(this);
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_COMPLETE.equals(action)) {
            handleComplete();
            return START_NOT_STICKY;
        }

        if (ACTION_PAUSE.equals(action)) {
            if (DeepFocusManager.shouldBlockPauseControl(this)) {
                return START_STICKY;
            }
            handler.removeCallbacks(completionRunnable);
            cancelCompletionAlarm(this);
            long now = System.currentTimeMillis();
            long endAt = FocusNativeState.getEndAt(this);
            long leftMs = "running".equals(FocusNativeState.getStatus(this)) && endAt > now
                ? Math.max(1000L, endAt - now)
                : FocusNativeState.getLeftMs(this);
            FocusNativeState.saveTimerState(
                this,
                "paused",
                FocusNativeState.getKind(this),
                FocusNativeState.getSessionId(this),
                FocusNativeState.getLabel(this),
                FocusNativeState.getMinutes(this),
                FocusNativeState.getFocusMinutes(this),
                FocusNativeState.getStartedAt(this),
                0L,
                leftMs,
                FocusNativeState.getScheduleVersion(this) + 1
            );
            startForegroundCompat(buildOngoingNotification(false, leftMs));
            FocusWidgetHelper.updateAllWidgets(this);
            DeepFocusManager.onTimerPaused(this, leftMs);
            startUsagePollIfNeeded();
            return START_STICKY;
        }

        // ACTION_START or ACTION_RESUME
        String status = FocusNativeState.getStatus(this);
        long now = System.currentTimeMillis();
        long endAt = FocusNativeState.getEndAt(this);

        if ("paused".equals(status) && ACTION_RESUME.equals(action)) {
            long leftMs = Math.max(1000L, FocusNativeState.getLeftMs(this));
            endAt = now + leftMs;
            FocusNativeState.saveTimerState(
                this,
                "running",
                FocusNativeState.getKind(this),
                FocusNativeState.getSessionId(this),
                FocusNativeState.getLabel(this),
                FocusNativeState.getMinutes(this),
                FocusNativeState.getFocusMinutes(this),
                FocusNativeState.getStartedAt(this),
                endAt,
                leftMs,
                FocusNativeState.getScheduleVersion(this) + 1
            );
            status = "running";
        }

        if (!"running".equals(status)) {
            handler.removeCallbacks(usagePollRunnable);
            FocusWidgetHelper.updateAllWidgets(this);
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        long remainingMs = endAt - now;
        if (remainingMs <= 0L) {
            handleComplete();
            return START_NOT_STICKY;
        }

        startForegroundCompat(buildOngoingNotification(true, remainingMs));
        scheduleCompletionCallbacksAndAlarm(this, endAt, remainingMs);
        FocusWidgetHelper.updateAllWidgets(this);
        DeepFocusManager.onTimerStartedOrSynced(this);
        startUsagePollIfNeeded();
        return START_STICKY;
    }

    private void handleComplete() {
        handler.removeCallbacks(usagePollRunnable);
        handler.removeCallbacks(completionRunnable);
        cancelCompletionAlarm(this);

        String status = FocusNativeState.getStatus(this);
        String kind = FocusNativeState.getKind(this);
        String sessionId = FocusNativeState.getSessionId(this);
        String label = FocusNativeState.getLabel(this);
        int minutes = FocusNativeState.getMinutes(this);
        int focusMinutes = FocusNativeState.getFocusMinutes(this);
        long startedAt = FocusNativeState.getStartedAt(this);
        long endAt = FocusNativeState.getEndAt(this);

        if ("running".equals(status)) {
            long endedAt = endAt > 0L ? endAt : System.currentTimeMillis();
            if ("focus".equals(kind)) {
                FocusNativeState.recordBackgroundCompletion(
                    this,
                    sessionId,
                    "focus",
                    minutes,
                    label,
                    startedAt > 0L ? startedAt : endedAt - minutes * 60000L,
                    endedAt
                );
                FocusNativeState.saveTimerState(
                    this,
                    "completed",
                    "focus",
                    sessionId,
                    label,
                    minutes,
                    focusMinutes,
                    startedAt,
                    endedAt,
                    0L,
                    FocusNativeState.getScheduleVersion(this) + 1
                );
            } else {
                FocusNativeState.saveTimerState(
                    this,
                    "idle",
                    "focus",
                    "",
                    label,
                    focusMinutes,
                    focusMinutes,
                    0L,
                    0L,
                    focusMinutes * 60000L,
                    FocusNativeState.getScheduleVersion(this) + 1
                );
            }

            postCompletionNotificationIfNeeded(this, sessionId, kind, minutes, label);
            if ("focus".equals(kind)) {
                DeepFocusManager.onTimerCompleted(this, minutes);
            } else {
                DeepFocusManager.onTimerStoppedOrAbandoned(this);
            }
        } else {
            DeepFocusManager.onTimerStoppedOrAbandoned(this);
        }

        FocusWidgetHelper.updateAllWidgets(this);
        stopForegroundCompat();
        stopSelf();
    }

    public static void postCompletionNotificationIfNeeded(
        Context context,
        String sessionId,
        String kind,
        int minutes,
        String label
    ) {
        boolean isBreak = "break".equals(kind);
        if (isBreak && !FocusNativeState.isBreakRemindersEnabled(context)) return;
        if (!isBreak && !FocusNativeState.isSessionCompletionEnabled(context)) return;
        if (!FocusNativeState.markCompletionDeliveredIfNew(context, sessionId)) return;

        ensureChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPending = PendingIntent.getActivity(
            context,
            5101,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title = isBreak ? "Break complete!" : "Your focus session is complete!";
        String body = isBreak
            ? "Your " + minutes + "-minute break is over. Ready to focus again?"
            : (!label.isEmpty()
                ? "Beautiful work! You spent " + minutes + " minutes focusing on \"" + label + "\"."
                : "Beautiful work! You spent " + minutes + " minutes focusing.");

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_COMPLETION)
            .setSmallIcon(R.drawable.ic_stat_focus)
            .setColor(Color.parseColor("#FF8A3D"))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(contentPending);

        if (!FocusNativeState.isSoundEnabled(context)) {
            builder.setSilent(true);
        }

        try {
            nm.notify(COMPLETION_NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS not granted
        }
    }

    private Notification buildOngoingNotification(boolean running, long remainingMs) {
        String kind = FocusNativeState.getKind(this);
        String label = FocusNativeState.getLabel(this);
        int minutes = FocusNativeState.getMinutes(this);
        long endAt = FocusNativeState.getEndAt(this);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
            this,
            5001,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title;
        if (!running) {
            title = !label.isEmpty() ? "Paused: " + label : "Focus session paused";
        } else if ("break".equals(kind)) {
            title = "Break time · " + minutes + "m";
        } else {
            title = !label.isEmpty() ? "Focusing: " + label : "Focus active";
        }

        int minsLeft = Math.max(1, (int) Math.ceil(remainingMs / 60000.0));
        String body = running
            ? ("break".equals(kind) ? "Rest gently · " + minsLeft + "m left" : minutes + "m focus block running")
            : minsLeft + "m remaining · Tap Resume to continue";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_TIMER_SERVICE)
            .setSmallIcon(R.drawable.ic_stat_focus)
            .setColor(Color.parseColor("#FF8A3D"))
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openPending);

        if (running && endAt > System.currentTimeMillis()) {
            builder.setWhen(endAt);
            builder.setShowWhen(true);
            builder.setUsesChronometer(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setChronometerCountDown(true);
            }
        }

        if (running) {
            if (!DeepFocusManager.shouldBlockPauseControl(this)) {
                builder.addAction(
                    0,
                    "Pause",
                    actionBroadcast(FocusTimerActionReceiver.ACTION_PAUSE, 5002)
                );
            }
        } else {
            builder.addAction(
                0,
                "Resume",
                actionBroadcast(FocusTimerActionReceiver.ACTION_RESUME, 5003)
            );
        }
        if (!DeepFocusManager.shouldBlockEndEarlyControl(this)) {
            builder.addAction(
                0,
                "End",
                actionBroadcast(FocusTimerActionReceiver.ACTION_STOP, 5004)
            );
        }

        return builder.build();
    }

    private PendingIntent actionBroadcast(String action, int requestCode) {
        Intent intent = new Intent(this, FocusTimerActionReceiver.class);
        intent.setAction(action);
        return PendingIntent.getBroadcast(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void scheduleCompletionCallbacksAndAlarm(Context context, long endAt, long remainingMs) {
        handler.removeCallbacks(completionRunnable);
        handler.postDelayed(completionRunnable, Math.max(500L, remainingMs));

        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = completionAlarmIntent(context);
        am.cancel(pi);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, pi);
                }
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, pi);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, pi);
        }
    }

    public static void cancelCompletionAlarm(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(completionAlarmIntent(context));
    }

    private void cancelCompletionCallbacksAndAlarm(Context context) {
        handler.removeCallbacks(completionRunnable);
        cancelCompletionAlarm(context);
    }

    private static PendingIntent completionAlarmIntent(Context context) {
        Intent intent = new Intent(context, FocusAlarmReceiver.class);
        intent.setAction(FocusAlarmReceiver.ACTION_TIMER_EXPIRED);
        return PendingIntent.getBroadcast(
            context,
            6001,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void startForegroundCompat(Notification notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                FOREGROUND_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            );
        } else {
            startForeground(FOREGROUND_NOTIFICATION_ID, notification);
        }
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel ongoing = new NotificationChannel(
            CHANNEL_TIMER_SERVICE,
            "Active Focus Timer",
            NotificationManager.IMPORTANCE_LOW
        );
        ongoing.setDescription("Persistent timer countdown while a session runs");
        ongoing.setShowBadge(false);
        nm.createNotificationChannel(ongoing);

        NotificationChannel completion = new NotificationChannel(
            CHANNEL_COMPLETION,
            "Session Completion",
            NotificationManager.IMPORTANCE_HIGH
        );
        completion.setDescription("Alerts when your focus session or break finishes");
        nm.createNotificationChannel(completion);
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(usagePollRunnable);
        handler.removeCallbacks(completionRunnable);
        super.onDestroy();
    }
}
