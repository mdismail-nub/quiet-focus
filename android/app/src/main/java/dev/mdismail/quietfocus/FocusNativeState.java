package dev.mdismail.quietfocus;

import android.content.Context;
import android.content.SharedPreferences;
import android.text.TextUtils;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public final class FocusNativeState {
    private static final String PREFS_NAME = "quiet_focus_native_state";

    private static final String KEY_STATUS = "timer_status";
    private static final String KEY_KIND = "timer_kind";
    private static final String KEY_SESSION_ID = "timer_session_id";
    private static final String KEY_LABEL = "timer_label";
    private static final String KEY_MINUTES = "timer_minutes";
    private static final String KEY_FOCUS_MINUTES = "timer_focus_minutes";
    private static final String KEY_STARTED_AT = "timer_started_at";
    private static final String KEY_END_AT = "timer_end_at";
    private static final String KEY_LEFT_MS = "timer_left_ms";
    private static final String KEY_SCHEDULE_VERSION = "timer_schedule_version";
    private static final String KEY_UPDATED_AT = "timer_updated_at";

    private static final String KEY_BG_COMPLETED_SESSION_ID = "bg_completed_session_id";
    private static final String KEY_BG_COMPLETED_KIND = "bg_completed_kind";
    private static final String KEY_BG_COMPLETED_MINUTES = "bg_completed_minutes";
    private static final String KEY_BG_COMPLETED_LABEL = "bg_completed_label";
    private static final String KEY_BG_COMPLETED_STARTED_AT = "bg_completed_started_at";
    private static final String KEY_BG_COMPLETED_ENDED_AT = "bg_completed_ended_at";

    private static final String KEY_DELIVERED_IDS = "delivered_completion_ids";

    private static final String KEY_TODAY_MINUTES = "widget_today_minutes";
    private static final String KEY_DAILY_GOAL = "widget_daily_goal";
    private static final String KEY_CURRENT_STREAK = "widget_current_streak";
    private static final String KEY_LONGEST_STREAK = "widget_longest_streak";
    private static final String KEY_WIDGET_STYLE = "widget_style";
    private static final String KEY_SOUND_ENABLED = "prefs_sound";
    private static final String KEY_SESSION_COMPLETION_ENABLED = "prefs_session_completion";
    private static final String KEY_BREAK_REMINDERS_ENABLED = "prefs_break_reminders";

    private FocusNativeState() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized void saveTimerState(
        Context context,
        String status,
        String kind,
        String sessionId,
        String label,
        int minutes,
        int focusMinutes,
        long startedAt,
        long endAt,
        long leftMs,
        int scheduleVersion
    ) {
        prefs(context)
            .edit()
            .putString(KEY_STATUS, status != null ? status : "idle")
            .putString(KEY_KIND, kind != null ? kind : "focus")
            .putString(KEY_SESSION_ID, sessionId != null ? sessionId : "")
            .putString(KEY_LABEL, label != null ? label : "")
            .putInt(KEY_MINUTES, Math.max(1, minutes))
            .putInt(KEY_FOCUS_MINUTES, Math.max(1, focusMinutes))
            .putLong(KEY_STARTED_AT, startedAt)
            .putLong(KEY_END_AT, endAt)
            .putLong(KEY_LEFT_MS, Math.max(0L, leftMs))
            .putInt(KEY_SCHEDULE_VERSION, scheduleVersion)
            .putLong(KEY_UPDATED_AT, System.currentTimeMillis())
            .apply();
    }

    public static synchronized void recordBackgroundCompletion(
        Context context,
        String sessionId,
        String kind,
        int minutes,
        String label,
        long startedAt,
        long endedAt
    ) {
        prefs(context)
            .edit()
            .putString(KEY_BG_COMPLETED_SESSION_ID, sessionId != null ? sessionId : "")
            .putString(KEY_BG_COMPLETED_KIND, kind != null ? kind : "focus")
            .putInt(KEY_BG_COMPLETED_MINUTES, Math.max(1, minutes))
            .putString(KEY_BG_COMPLETED_LABEL, label != null ? label : "")
            .putLong(KEY_BG_COMPLETED_STARTED_AT, startedAt)
            .putLong(KEY_BG_COMPLETED_ENDED_AT, endedAt)
            .apply();
    }

    public static synchronized void clearBackgroundCompletion(Context context) {
        prefs(context)
            .edit()
            .remove(KEY_BG_COMPLETED_SESSION_ID)
            .remove(KEY_BG_COMPLETED_KIND)
            .remove(KEY_BG_COMPLETED_MINUTES)
            .remove(KEY_BG_COMPLETED_LABEL)
            .remove(KEY_BG_COMPLETED_STARTED_AT)
            .remove(KEY_BG_COMPLETED_ENDED_AT)
            .apply();
    }

    public static synchronized boolean markCompletionDeliveredIfNew(Context context, String sessionId) {
        if (sessionId == null || sessionId.isEmpty()) return true;
        SharedPreferences p = prefs(context);
        String raw = p.getString(KEY_DELIVERED_IDS, "");
        List<String> ids = new ArrayList<>();
        if (raw != null && !raw.isEmpty()) {
            ids.addAll(Arrays.asList(raw.split(",")));
        }
        if (ids.contains(sessionId)) {
            return false;
        }
        ids.add(sessionId);
        while (ids.size() > 40) {
            ids.remove(0);
        }
        p.edit().putString(KEY_DELIVERED_IDS, TextUtils.join(",", ids)).apply();
        return true;
    }

    public static synchronized void markCompletionDelivered(Context context, String sessionId) {
        markCompletionDeliveredIfNew(context, sessionId);
    }

    public static synchronized void saveWidgetAndPrefs(
        Context context,
        int todayMinutes,
        int dailyGoal,
        int currentStreak,
        int longestStreak,
        String widgetStyle,
        boolean soundEnabled,
        boolean sessionCompletionEnabled,
        boolean breakRemindersEnabled
    ) {
        prefs(context)
            .edit()
            .putInt(KEY_TODAY_MINUTES, Math.max(0, todayMinutes))
            .putInt(KEY_DAILY_GOAL, Math.max(0, dailyGoal))
            .putInt(KEY_CURRENT_STREAK, Math.max(0, currentStreak))
            .putInt(KEY_LONGEST_STREAK, Math.max(0, longestStreak))
            .putString(KEY_WIDGET_STYLE, sanitizeStyle(widgetStyle))
            .putBoolean(KEY_SOUND_ENABLED, soundEnabled)
            .putBoolean(KEY_SESSION_COMPLETION_ENABLED, sessionCompletionEnabled)
            .putBoolean(KEY_BREAK_REMINDERS_ENABLED, breakRemindersEnabled)
            .apply();
    }

    public static String sanitizeStyle(String style) {
        if ("peachy".equals(style) || "minty".equals(style) || "midnight".equals(style)) {
            return style;
        }
        return "cotton_candy";
    }

    public static String getStatus(Context context) {
        return prefs(context).getString(KEY_STATUS, "idle");
    }

    public static String getKind(Context context) {
        return prefs(context).getString(KEY_KIND, "focus");
    }

    public static String getSessionId(Context context) {
        return prefs(context).getString(KEY_SESSION_ID, "");
    }

    public static String getLabel(Context context) {
        return prefs(context).getString(KEY_LABEL, "");
    }

    public static int getMinutes(Context context) {
        return prefs(context).getInt(KEY_MINUTES, 25);
    }

    public static int getFocusMinutes(Context context) {
        return prefs(context).getInt(KEY_FOCUS_MINUTES, 25);
    }

    public static long getStartedAt(Context context) {
        return prefs(context).getLong(KEY_STARTED_AT, 0L);
    }

    public static long getEndAt(Context context) {
        return prefs(context).getLong(KEY_END_AT, 0L);
    }

    public static long getLeftMs(Context context) {
        return prefs(context).getLong(KEY_LEFT_MS, 25 * 60000L);
    }

    public static int getScheduleVersion(Context context) {
        return prefs(context).getInt(KEY_SCHEDULE_VERSION, 0);
    }

    public static int getTodayMinutes(Context context) {
        return prefs(context).getInt(KEY_TODAY_MINUTES, 0);
    }

    public static int getDailyGoal(Context context) {
        return prefs(context).getInt(KEY_DAILY_GOAL, 60);
    }

    public static int getCurrentStreak(Context context) {
        return prefs(context).getInt(KEY_CURRENT_STREAK, 0);
    }

    public static int getLongestStreak(Context context) {
        return prefs(context).getInt(KEY_LONGEST_STREAK, 0);
    }

    public static String getWidgetStyle(Context context) {
        return sanitizeStyle(prefs(context).getString(KEY_WIDGET_STYLE, "cotton_candy"));
    }

    public static boolean isSoundEnabled(Context context) {
        return prefs(context).getBoolean(KEY_SOUND_ENABLED, true);
    }

    public static boolean isSessionCompletionEnabled(Context context) {
        return prefs(context).getBoolean(KEY_SESSION_COMPLETION_ENABLED, true);
    }

    public static boolean isBreakRemindersEnabled(Context context) {
        return prefs(context).getBoolean(KEY_BREAK_REMINDERS_ENABLED, true);
    }

    public static JSObject toJSObject(Context context) {
        SharedPreferences p = prefs(context);
        JSObject obj = new JSObject();
        obj.put("status", p.getString(KEY_STATUS, "idle"));
        obj.put("kind", p.getString(KEY_KIND, "focus"));
        obj.put("sessionId", p.getString(KEY_SESSION_ID, ""));
        obj.put("label", p.getString(KEY_LABEL, ""));
        obj.put("minutes", p.getInt(KEY_MINUTES, 25));
        obj.put("focusMinutes", p.getInt(KEY_FOCUS_MINUTES, 25));
        obj.put("startedAt", p.getLong(KEY_STARTED_AT, 0L));
        obj.put("endAt", p.getLong(KEY_END_AT, 0L));
        obj.put("leftMs", p.getLong(KEY_LEFT_MS, 25 * 60000L));
        obj.put("scheduleVersion", p.getInt(KEY_SCHEDULE_VERSION, 0));
        obj.put("updatedAt", p.getLong(KEY_UPDATED_AT, 0L));

        String bgId = p.getString(KEY_BG_COMPLETED_SESSION_ID, "");
        if (bgId != null && !bgId.isEmpty()) {
            JSObject bg = new JSObject();
            bg.put("sessionId", bgId);
            bg.put("kind", p.getString(KEY_BG_COMPLETED_KIND, "focus"));
            bg.put("minutes", p.getInt(KEY_BG_COMPLETED_MINUTES, 25));
            bg.put("label", p.getString(KEY_BG_COMPLETED_LABEL, ""));
            bg.put("startedAt", p.getLong(KEY_BG_COMPLETED_STARTED_AT, 0L));
            bg.put("endedAt", p.getLong(KEY_BG_COMPLETED_ENDED_AT, 0L));
            obj.put("backgroundCompleted", bg);
        } else {
            obj.put("backgroundCompleted", null);
        }

        obj.put("todayMinutes", p.getInt(KEY_TODAY_MINUTES, 0));
        obj.put("dailyGoal", p.getInt(KEY_DAILY_GOAL, 60));
        obj.put("currentStreak", p.getInt(KEY_CURRENT_STREAK, 0));
        obj.put("widgetStyle", getWidgetStyle(context));
        return obj;
    }
}
