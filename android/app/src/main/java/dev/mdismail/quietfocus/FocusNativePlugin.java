package dev.mdismail.quietfocus;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FocusNative")
public class FocusNativePlugin extends Plugin {
    @PluginMethod
    public void startTimerService(PluginCall call) {
        Context context = getContext();
        String kind = call.getString("kind", "focus");
        String sessionId = call.getString("sessionId", "");
        String label = call.getString("label", "");
        int minutes = call.getInt("minutes", 25);
        int focusMinutes = call.getInt("focusMinutes", minutes);
        long startedAt = longOpt(call, "startedAt", System.currentTimeMillis());
        long endAt = longOpt(call, "endAt", startedAt + minutes * 60000L);
        long leftMs = longOpt(call, "leftMs", Math.max(0L, endAt - System.currentTimeMillis()));
        int scheduleVersion = call.getInt("scheduleVersion", 1);

        FocusNativeState.saveTimerState(
            context,
            "running",
            kind,
            sessionId,
            label,
            minutes,
            focusMinutes,
            startedAt,
            endAt,
            leftMs,
            scheduleVersion
        );

        Intent intent = new Intent(context, FocusTimerService.class);
        intent.setAction(FocusTimerService.ACTION_START);
        startForegroundCompat(context, intent);
        call.resolve();
    }

    @PluginMethod
    public void pauseTimerService(PluginCall call) {
        Context context = getContext();
        long leftMs = longOpt(call, "leftMs", FocusNativeState.getLeftMs(context));
        int scheduleVersion = call.getInt("scheduleVersion", FocusNativeState.getScheduleVersion(context) + 1);

        FocusNativeState.saveTimerState(
            context,
            "paused",
            FocusNativeState.getKind(context),
            FocusNativeState.getSessionId(context),
            FocusNativeState.getLabel(context),
            FocusNativeState.getMinutes(context),
            FocusNativeState.getFocusMinutes(context),
            FocusNativeState.getStartedAt(context),
            0L,
            leftMs,
            scheduleVersion
        );

        Intent intent = new Intent(context, FocusTimerService.class);
        intent.setAction(FocusTimerService.ACTION_PAUSE);
        startForegroundCompat(context, intent);
        call.resolve();
    }

    @PluginMethod
    public void resumeTimerService(PluginCall call) {
        Context context = getContext();
        long now = System.currentTimeMillis();
        long leftMs = longOpt(call, "leftMs", FocusNativeState.getLeftMs(context));
        long endAt = longOpt(call, "endAt", now + leftMs);
        int scheduleVersion = call.getInt("scheduleVersion", FocusNativeState.getScheduleVersion(context) + 1);

        FocusNativeState.saveTimerState(
            context,
            "running",
            FocusNativeState.getKind(context),
            FocusNativeState.getSessionId(context),
            FocusNativeState.getLabel(context),
            FocusNativeState.getMinutes(context),
            FocusNativeState.getFocusMinutes(context),
            FocusNativeState.getStartedAt(context),
            endAt,
            leftMs,
            scheduleVersion
        );

        Intent intent = new Intent(context, FocusTimerService.class);
        intent.setAction(FocusTimerService.ACTION_RESUME);
        startForegroundCompat(context, intent);
        call.resolve();
    }

    @PluginMethod
    public void stopTimerService(PluginCall call) {
        Context context = getContext();
        FocusTimerService.cancelCompletionAlarm(context);
        int focusMinutes = call.getInt("focusMinutes", FocusNativeState.getFocusMinutes(context));
        String status = call.getString("status", "idle");
        String label = call.getString("label", FocusNativeState.getLabel(context));

        FocusNativeState.saveTimerState(
            context,
            status,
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

        Intent intent = new Intent(context, FocusTimerService.class);
        context.stopService(intent);
        FocusWidgetHelper.updateAllWidgets(context);
        call.resolve();
    }

    @PluginMethod
    public void getNativeTimerState(PluginCall call) {
        call.resolve(FocusNativeState.toJSObject(getContext()));
    }

    @PluginMethod
    public void clearNativeCompletedSession(PluginCall call) {
        FocusNativeState.clearBackgroundCompletion(getContext());
        call.resolve();
    }

    @PluginMethod
    public void markCompletionNotified(PluginCall call) {
        String sessionId = call.getString("sessionId", "");
        FocusNativeState.markCompletionDelivered(getContext(), sessionId);
        call.resolve();
    }

    @PluginMethod
    public void syncWidgetData(PluginCall call) {
        Context context = getContext();
        int todayMinutes = call.getInt("todayMinutes", FocusNativeState.getTodayMinutes(context));
        int dailyGoal = call.getInt("dailyGoal", FocusNativeState.getDailyGoal(context));
        int currentStreak = call.getInt("currentStreak", FocusNativeState.getCurrentStreak(context));
        int longestStreak = call.getInt("longestStreak", FocusNativeState.getLongestStreak(context));
        String widgetStyle = call.getString("widgetStyle", FocusNativeState.getWidgetStyle(context));
        boolean sound = call.getBoolean("sound", FocusNativeState.isSoundEnabled(context));
        boolean sessionCompletion = call.getBoolean(
            "sessionCompletion",
            FocusNativeState.isSessionCompletionEnabled(context)
        );
        boolean breakReminders = call.getBoolean(
            "breakReminders",
            FocusNativeState.isBreakRemindersEnabled(context)
        );

        FocusNativeState.saveWidgetAndPrefs(
            context,
            todayMinutes,
            dailyGoal,
            currentStreak,
            longestStreak,
            widgetStyle,
            sound,
            sessionCompletion,
            breakReminders
        );
        FocusWidgetHelper.updateAllWidgets(context);
        call.resolve();
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        Context context = getContext();
        String size = call.getString("size", "medium");
        JSObject result = new JSObject();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            result.put("supported", false);
            result.put("requested", false);
            call.resolve(result);
            return;
        }

        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null || !manager.isRequestPinAppWidgetSupported()) {
            result.put("supported", false);
            result.put("requested", false);
            call.resolve(result);
            return;
        }

        Class<?> providerClass = MediumFocusWidgetProvider.class;
        if ("small".equals(size)) {
            providerClass = SmallFocusWidgetProvider.class;
        } else if ("large".equals(size)) {
            providerClass = LargeFocusWidgetProvider.class;
        }

        ComponentName provider = new ComponentName(context, providerClass);
        boolean requested = manager.requestPinAppWidget(provider, null, null);
        result.put("supported", true);
        result.put("requested", requested);
        call.resolve(result);
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (enabled) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void openAppNotificationSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        } else {
            intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(android.net.Uri.parse("package:" + context.getPackageName()));
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                ignoring = pm.isIgnoringBatteryOptimizations(context.getPackageName());
            }
        }
        JSObject result = new JSObject();
        result.put("ignoring", ignoring);
        call.resolve(result);
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } catch (RuntimeException ignored) {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(android.net.Uri.parse("package:" + context.getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            }
        }
        call.resolve();
    }

    private static long longOpt(PluginCall call, String key, long fallback) {
        Double d = call.getDouble(key);
        return d != null ? d.longValue() : fallback;
    }

    private static void startForegroundCompat(Context context, Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ContextCompat.startForegroundService(context, intent);
        } else {
            context.startService(intent);
        }
    }
}
