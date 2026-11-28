package dev.mdismail.quietfocus;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

public final class FocusWidgetHelper {
    private FocusWidgetHelper() {}

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        updateProvider(context, manager, SmallFocusWidgetProvider.class, R.layout.widget_focus_small, "small");
        updateProvider(context, manager, MediumFocusWidgetProvider.class, R.layout.widget_focus_medium, "medium");
        updateProvider(context, manager, LargeFocusWidgetProvider.class, R.layout.widget_focus_large, "large");
    }

    private static void updateProvider(
        Context context,
        AppWidgetManager manager,
        Class<?> providerClass,
        int layoutId,
        String sizeKey
    ) {
        ComponentName cn = new ComponentName(context, providerClass);
        int[] ids = manager.getAppWidgetIds(cn);
        if (ids == null || ids.length == 0) return;

        for (int appWidgetId : ids) {
            RemoteViews views = buildRemoteViews(context, layoutId, sizeKey, appWidgetId);
            manager.updateAppWidget(appWidgetId, views);
        }
    }

    public static RemoteViews buildRemoteViews(
        Context context,
        int layoutId,
        String sizeKey,
        int appWidgetId
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);

        String style = FocusNativeState.getWidgetStyle(context);
        boolean isMidnight = "midnight".equals(style);
        boolean isMinty = "minty".equals(style);

        int bgRes = R.drawable.widget_bg_cotton_candy;
        int fgColor = Color.parseColor("#18181B");
        int mutedColor = Color.parseColor("#64748B");
        int accentColor = Color.parseColor("#FF7E1D");
        int chipBgRes = R.drawable.widget_chip_light;
        int cardBgRes = R.drawable.widget_card_light;
        int btnBgRes = R.drawable.widget_btn_primary;

        if ("peachy".equals(style)) {
            bgRes = R.drawable.widget_bg_peachy;
            fgColor = Color.parseColor("#231915");
            mutedColor = Color.parseColor("#7C5E52");
        } else if (isMinty) {
            bgRes = R.drawable.widget_bg_minty;
            fgColor = Color.parseColor("#14261F");
            mutedColor = Color.parseColor("#4E7062");
            accentColor = Color.parseColor("#1F9D76");
            btnBgRes = R.drawable.widget_btn_minty;
        } else if (isMidnight) {
            bgRes = R.drawable.widget_bg_midnight;
            fgColor = Color.parseColor("#F8FAFC");
            mutedColor = Color.parseColor("#94A3B8");
            chipBgRes = R.drawable.widget_chip_dark;
            cardBgRes = R.drawable.widget_card_dark;
        }

        views.setInt(R.id.widget_root, "setBackgroundResource", bgRes);
        views.setTextColor(R.id.widget_status_label, accentColor);
        views.setTextColor(R.id.widget_subtitle, mutedColor);
        views.setTextColor(R.id.widget_time_text, fgColor);
        views.setTextColor(R.id.widget_chronometer, fgColor);

        String status = FocusNativeState.getStatus(context);
        String kind = FocusNativeState.getKind(context);
        String label = FocusNativeState.getLabel(context);
        int minutes = FocusNativeState.getMinutes(context);
        long endAt = FocusNativeState.getEndAt(context);
        long leftMs = FocusNativeState.getLeftMs(context);
        int todayMinutes = FocusNativeState.getTodayMinutes(context);
        int dailyGoal = FocusNativeState.getDailyGoal(context);
        int streak = FocusNativeState.getCurrentStreak(context);

        long now = System.currentTimeMillis();
        boolean isRunning = "running".equals(status) && endAt > now;
        boolean isPaused = "paused".equals(status) && leftMs > 0;
        boolean isCompleted = "completed".equals(status);

        if (isRunning) {
            views.setTextViewText(R.id.widget_status_label, "break".equals(kind) ? "BREAK TIME" : "FOCUSING");
            views.setTextViewText(R.id.widget_subtitle, !label.isEmpty() ? label : ("break".equals(kind) ? "Take a breather" : "Stay present"));
            long remaining = Math.max(0L, endAt - now);
            long baseElapsed = SystemClock.elapsedRealtime() + remaining;
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setViewVisibility(R.id.widget_time_text, View.GONE);
            views.setChronometer(R.id.widget_chronometer, baseElapsed, null, true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                views.setChronometerCountDown(R.id.widget_chronometer, true);
            }
        } else if (isPaused) {
            views.setTextViewText(R.id.widget_status_label, "PAUSED");
            views.setTextViewText(R.id.widget_subtitle, !label.isEmpty() ? label : "Tap Resume when ready");
            views.setViewVisibility(R.id.widget_chronometer, View.GONE);
            views.setViewVisibility(R.id.widget_time_text, View.VISIBLE);
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime(), null, false);
            views.setTextViewText(R.id.widget_time_text, formatMs(leftMs));
        } else if (isCompleted) {
            views.setTextViewText(R.id.widget_status_label, "COMPLETED");
            views.setTextViewText(R.id.widget_subtitle, "Great work today!");
            views.setViewVisibility(R.id.widget_chronometer, View.GONE);
            views.setViewVisibility(R.id.widget_time_text, View.VISIBLE);
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime(), null, false);
            views.setTextViewText(R.id.widget_time_text, formatMs(minutes * 60000L));
        } else {
            views.setTextViewText(R.id.widget_status_label, "FOCUS");
            views.setTextViewText(R.id.widget_subtitle, "Ready to focus");
            views.setViewVisibility(R.id.widget_chronometer, View.GONE);
            views.setViewVisibility(R.id.widget_time_text, View.VISIBLE);
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime(), null, false);
            views.setTextViewText(R.id.widget_time_text, String.format("%02d:00", FocusNativeState.getFocusMinutes(context)));
        }

        // Open app when tapping the widget root
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPending = PendingIntent.getActivity(
            context,
            200 + appWidgetId,
            launchIntent,
            pendingFlags()
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPending);

        if ("small".equals(sizeKey)) {
            views.setTextViewText(R.id.widget_today_pill, "Today " + todayMinutes + "m");
            views.setInt(R.id.widget_today_pill, "setBackgroundResource", chipBgRes);
            views.setTextColor(R.id.widget_today_pill, fgColor);
        } else if ("medium".equals(sizeKey)) {
            views.setTextViewText(
                R.id.widget_today_pill,
                dailyGoal > 0 ? "Today: " + todayMinutes + "m / " + dailyGoal + "m" : "Today: " + todayMinutes + "m"
            );
            views.setTextColor(R.id.widget_today_pill, mutedColor);
            views.setTextViewText(R.id.widget_streak_badge, streak + "d streak");
            views.setInt(R.id.widget_streak_badge, "setBackgroundResource", chipBgRes);
            views.setTextColor(R.id.widget_streak_badge, fgColor);
            views.setInt(R.id.widget_primary_action, "setBackgroundResource", btnBgRes);

            if (isRunning) {
                views.setTextViewText(R.id.widget_primary_action, "Pause");
                views.setOnClickPendingIntent(
                    R.id.widget_primary_action,
                    actionBroadcast(context, FocusTimerActionReceiver.ACTION_PAUSE, 310)
                );
            } else if (isPaused) {
                views.setTextViewText(R.id.widget_primary_action, "Resume");
                views.setOnClickPendingIntent(
                    R.id.widget_primary_action,
                    actionBroadcast(context, FocusTimerActionReceiver.ACTION_RESUME, 311)
                );
            } else {
                views.setTextViewText(R.id.widget_primary_action, "Start 25m");
                views.setOnClickPendingIntent(
                    R.id.widget_primary_action,
                    quickStartBroadcast(context, 25, 312)
                );
            }
        } else if ("large".equals(sizeKey)) {
            views.setInt(R.id.widget_goal_card, "setBackgroundResource", cardBgRes);
            views.setTextViewText(
                R.id.widget_today_pill,
                dailyGoal > 0
                    ? "Today: " + todayMinutes + "m / " + dailyGoal + "m goal"
                    : "Today: " + todayMinutes + "m focused"
            );
            views.setTextColor(R.id.widget_today_pill, fgColor);
            views.setTextViewText(R.id.widget_streak_badge, streak + "d streak");
            views.setInt(R.id.widget_streak_badge, "setBackgroundResource", chipBgRes);
            views.setTextColor(R.id.widget_streak_badge, fgColor);

            int progressPct = dailyGoal > 0 ? Math.min(100, Math.round((todayMinutes * 100f) / dailyGoal)) : 0;
            if (isMinty) {
                views.setViewVisibility(R.id.widget_goal_progress, View.GONE);
                views.setViewVisibility(R.id.widget_goal_progress_minty, View.VISIBLE);
                views.setProgressBar(R.id.widget_goal_progress_minty, 100, progressPct, false);
            } else {
                views.setViewVisibility(R.id.widget_goal_progress, View.VISIBLE);
                views.setViewVisibility(R.id.widget_goal_progress_minty, View.GONE);
                views.setProgressBar(R.id.widget_goal_progress, 100, progressPct, false);
            }

            views.setInt(R.id.widget_preset_25, "setBackgroundResource", btnBgRes);
            views.setInt(R.id.widget_preset_50, "setBackgroundResource", chipBgRes);
            views.setTextColor(R.id.widget_preset_50, fgColor);
            views.setInt(R.id.widget_preset_90, "setBackgroundResource", chipBgRes);
            views.setTextColor(R.id.widget_preset_90, fgColor);

            if (isRunning) {
                views.setTextViewText(R.id.widget_preset_25, "Pause");
                views.setOnClickPendingIntent(
                    R.id.widget_preset_25,
                    actionBroadcast(context, FocusTimerActionReceiver.ACTION_PAUSE, 401)
                );
                views.setTextViewText(R.id.widget_preset_50, "End");
                views.setOnClickPendingIntent(
                    R.id.widget_preset_50,
                    actionBroadcast(context, FocusTimerActionReceiver.ACTION_STOP, 402)
                );
                views.setTextViewText(R.id.widget_preset_90, "Open");
                views.setOnClickPendingIntent(R.id.widget_preset_90, launchPending);
            } else if (isPaused) {
                views.setTextViewText(R.id.widget_preset_25, "Resume");
                views.setOnClickPendingIntent(
                    R.id.widget_preset_25,
                    actionBroadcast(context, FocusTimerActionReceiver.ACTION_RESUME, 403)
                );
                views.setTextViewText(R.id.widget_preset_50, "End");
                views.setOnClickPendingIntent(
                    R.id.widget_preset_50,
                    actionBroadcast(context, FocusTimerActionReceiver.ACTION_STOP, 404)
                );
                views.setTextViewText(R.id.widget_preset_90, "Open");
                views.setOnClickPendingIntent(R.id.widget_preset_90, launchPending);
            } else {
                views.setTextViewText(R.id.widget_preset_25, "25m");
                views.setOnClickPendingIntent(R.id.widget_preset_25, quickStartBroadcast(context, 25, 425));
                views.setTextViewText(R.id.widget_preset_50, "50m");
                views.setOnClickPendingIntent(R.id.widget_preset_50, quickStartBroadcast(context, 50, 450));
                views.setTextViewText(R.id.widget_preset_90, "90m");
                views.setOnClickPendingIntent(R.id.widget_preset_90, quickStartBroadcast(context, 90, 490));
            }
        }

        return views;
    }

    private static PendingIntent actionBroadcast(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, FocusTimerActionReceiver.class);
        intent.setAction(action);
        return PendingIntent.getBroadcast(context, requestCode, intent, pendingFlags());
    }

    private static PendingIntent quickStartBroadcast(Context context, int minutes, int requestCode) {
        Intent intent = new Intent(context, FocusTimerActionReceiver.class);
        intent.setAction(FocusTimerActionReceiver.ACTION_QUICK_START);
        intent.putExtra(FocusTimerActionReceiver.EXTRA_MINUTES, minutes);
        return PendingIntent.getBroadcast(context, requestCode, intent, pendingFlags());
    }

    private static int pendingFlags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    private static String formatMs(long ms) {
        long totalSec = Math.max(0L, (long) Math.ceil(ms / 1000.0));
        long mins = totalSec / 60;
        long secs = totalSec % 60;
        return String.format("%02d:%02d", mins, secs);
    }
}
