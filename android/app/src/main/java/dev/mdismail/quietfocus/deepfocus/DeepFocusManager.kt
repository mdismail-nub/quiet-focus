package dev.mdismail.quietfocus.deepfocus

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AlarmManager
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import dev.mdismail.quietfocus.FocusNativeState
import dev.mdismail.quietfocus.FocusTimerService

data class DeepFocusPermissionSnapshot(
    val accessibilityEnabled: Boolean,
    val serviceConnected: Boolean,
    val usageAccessGranted: Boolean,
    val batteryOptimizationIgnored: Boolean,
    val notificationsGranted: Boolean,
    val exactAlarmGranted: Boolean,
    val appVisibilityReady: Boolean,
    val appVisibilityError: String? = null,
    val mayNeedRestrictedSettings: Boolean = false,
    val widgetPinSupported: Boolean = false,
) {
    val allReady: Boolean
        get() = ((accessibilityEnabled && serviceConnected) || usageAccessGranted) && appVisibilityReady

    val overallReady: Boolean
        get() = allReady

    fun toJSObject(): JSObject = JSObject().apply {
        put("accessibilityEnabled", accessibilityEnabled)
        put("serviceConnected", serviceConnected)
        put("usageAccessGranted", usageAccessGranted)
        put("batteryOptimizationIgnored", batteryOptimizationIgnored)
        put("notificationsGranted", notificationsGranted)
        put("exactAlarmGranted", exactAlarmGranted)
        put("appVisibilityReady", appVisibilityReady)
        put("appVisibilityError", appVisibilityError ?: "")
        put("mayNeedRestrictedSettings", mayNeedRestrictedSettings)
        put("widgetPinSupported", widgetPinSupported)
        put("allReady", allReady)
        put("overallReady", overallReady)
        put("manufacturer", Build.MANUFACTURER ?: "")
        put("sdkInt", Build.VERSION.SDK_INT)
        put("androidVersionName", Build.VERSION.RELEASE ?: "")
    }
}

object DeepFocusManager {
    private const val DEBOUNCE_WINDOW_MS = 650L
    private val STORE_INSTALLERS = setOf(
        "com.android.vending",
        "com.amazon.venezia",
        "com.sec.android.app.samsungapps",
    )

    @Volatile
    private var lastBlockedPackage: String = ""

    @Volatile
    private var lastBlockedAtMs: Long = 0L

    @Volatile
    private var lastUsagePollAtMs: Long = 0L

    fun getPermissionSnapshot(context: Context): DeepFocusPermissionSnapshot {
        val accessibilityEnabled = isAccessibilityServiceEnabled(context)
        val connected = AppBlockingAccessibilityService.isServiceConnected
        val usageAccess = hasUsageAccess(context)
        val batteryIgnored = isIgnoringBatteryOptimizations(context)
        val notificationsGranted = hasNotificationPermission(context)
        val exactAlarmGranted = canScheduleExactAlarms(context)
        val visibilityProbe = probeLauncherVisibility(context)
        val mayNeedRestricted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !accessibilityEnabled &&
            isLikelySideloadedInstall(context)
        val widgetPinSupported = canPinAppWidgets(context)
        return DeepFocusPermissionSnapshot(
            accessibilityEnabled = accessibilityEnabled,
            serviceConnected = connected,
            usageAccessGranted = usageAccess,
            batteryOptimizationIgnored = batteryIgnored,
            notificationsGranted = notificationsGranted,
            exactAlarmGranted = exactAlarmGranted,
            appVisibilityReady = visibilityProbe.first,
            appVisibilityError = visibilityProbe.second,
            mayNeedRestrictedSettings = mayNeedRestricted,
            widgetPinSupported = widgetPinSupported,
        )
    }

    private fun isLikelySideloadedInstall(context: Context): Boolean {
        val installer = try {
            val pm = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                pm.getInstallSourceInfo(context.packageName).installingPackageName
            } else {
                @Suppress("DEPRECATION")
                pm.getInstallerPackageName(context.packageName)
            }
        } catch (_: Exception) {
            null
        }
        return installer.isNullOrBlank() || !STORE_INSTALLERS.contains(installer)
    }

    fun canScheduleExactAlarms(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
        return try {
            am.canScheduleExactAlarms()
        } catch (_: Exception) {
            false
        }
    }

    fun canPinAppWidgets(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        return try {
            val awm = AppWidgetManager.getInstance(context)
            awm != null && awm.isRequestPinAppWidgetSupported
        } catch (_: Exception) {
            false
        }
    }

    private fun probeLauncherVisibility(context: Context): Pair<Boolean, String?> {
        return try {
            val pm = context.packageManager
            val launcherIntent = Intent(Intent.ACTION_MAIN, null).apply {
                addCategory(Intent.CATEGORY_LAUNCHER)
            }
            val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(launcherIntent, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(launcherIntent, 0)
            }
            if (resolved.isNotEmpty()) {
                Pair(true, null)
            } else {
                Pair(false, "No launchable apps visible to PackageManager")
            }
        } catch (ex: Exception) {
            Pair(false, ex.message ?: "App discovery probe failed")
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        val channelEnabled = try {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        } catch (_: Exception) {
            true
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return channelEnabled
        }
        val runtimeGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
        return runtimeGranted && channelEnabled
    }

    fun isAccessibilityServiceEnabled(context: Context): Boolean {
        val expectedComponent = ComponentName(context, AppBlockingAccessibilityService::class.java)
        val expectedFlat = expectedComponent.flattenToString()
        val expectedShort = expectedComponent.flattenToShortString()

        try {
            val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            if (am != null) {
                val enabledList = am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
                for (info in enabledList) {
                    val id = info.id ?: continue
                    if (id.equals(expectedFlat, ignoreCase = true) ||
                        id.equals(expectedShort, ignoreCase = true) ||
                        id.contains(AppBlockingAccessibilityService::class.java.name)
                    ) {
                        return true
                    }
                }
            }
        } catch (_: Exception) {
            // Fall through to Settings.Secure check
        }

        return try {
            val enabledServices = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
            ) ?: ""
            enabledServices.split(':').any { entry ->
                val trimmed = entry.trim()
                trimmed.equals(expectedFlat, ignoreCase = true) ||
                    trimmed.equals(expectedShort, ignoreCase = true) ||
                    trimmed.contains(AppBlockingAccessibilityService::class.java.name)
            }
        } catch (_: Exception) {
            false
        }
    }

    fun hasUsageAccess(context: Context): Boolean {
        return try {
            val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                appOps.unsafeCheckOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    context.packageName,
                )
            } else {
                @Suppress("DEPRECATION")
                appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    context.packageName,
                )
            }
            mode == AppOpsManager.MODE_ALLOWED
        } catch (_: Exception) {
            false
        }
    }

    fun isIgnoringBatteryOptimizations(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return true
        return try {
            pm.isIgnoringBatteryOptimizations(context.packageName)
        } catch (_: Exception) {
            true
        }
    }

    @Synchronized
    fun startSession(
        context: Context,
        sessionId: String,
        label: String,
        minutes: Int,
        startedAt: Long,
        endAt: Long,
        lockPolicyOverride: String? = null,
        customConfigOverride: CustomLockPolicyConfig? = null,
        packagesOverride: List<String>? = null,
    ) {
        if (!DeepFocusPreferences.isEnabled(context)) return
        val rawPackages = packagesOverride ?: DeepFocusPreferences.getSelectedPackages(context)
        val blocked = InstalledAppsRepository.filterStillInstalledPackages(context, rawPackages).toSet()
        if (blocked.isEmpty()) return

        val policy = DeepFocusPreferences.sanitizeLockPolicy(
            lockPolicyOverride ?: DeepFocusPreferences.getLockPolicy(context)
        )
        val customConfig = customConfigOverride ?: DeepFocusPreferences.getCustomConfig(context)
        val session = ActiveDeepFocusSession(
            active = true,
            sessionId = sessionId,
            label = label,
            minutes = minutes.coerceAtLeast(1),
            startedAt = startedAt,
            endAt = endAt,
            paused = false,
            leftMs = (endAt - System.currentTimeMillis()).coerceAtLeast(0L),
            lockPolicy = policy,
            customConfig = customConfig,
            blockedPackages = blocked,
            sessionAttemptsCount = 0,
        )
        DeepFocusPreferences.saveActiveSession(context, session)
        DeepFocusPreferences.setPermissionRevokedMidSession(context, false)

        val perms = getPermissionSnapshot(context)
        if ((perms.accessibilityEnabled && perms.serviceConnected) || perms.usageAccessGranted) {
            DeepFocusNotificationManager.showProtectionActiveNotification(context, blocked.size, policy)
        } else {
            DeepFocusPreferences.setPermissionRevokedMidSession(context, true)
        }
        DeepFocusPlugin.emitStatusChanged(context)
    }

    @JvmStatic
    @Synchronized
    fun onTimerStartedOrSynced(context: Context) {
        val status = FocusNativeState.getStatus(context)
        val kind = FocusNativeState.getKind(context)
        if (status != "running" || kind != "focus") {
            if (kind == "break" || status == "idle") {
                releaseSessionInternal(context, completed = false, abandoned = false, minutes = 0)
            }
            return
        }
        val endAt = FocusNativeState.getEndAt(context)
        if (endAt <= System.currentTimeMillis()) {
            onTimerCompleted(context, FocusNativeState.getMinutes(context))
            return
        }
        val current = DeepFocusPreferences.getActiveSession(context)
        val sid = FocusNativeState.getSessionId(context)
        if (!current.active || current.sessionId != sid) {
            startSession(
                context = context,
                sessionId = sid,
                label = FocusNativeState.getLabel(context),
                minutes = FocusNativeState.getMinutes(context),
                startedAt = FocusNativeState.getStartedAt(context),
                endAt = endAt,
            )
        } else {
            DeepFocusPreferences.saveActiveSession(
                context,
                current.copy(paused = false, endAt = endAt, leftMs = endAt - System.currentTimeMillis()),
            )
            DeepFocusPlugin.emitStatusChanged(context)
        }
    }

    @JvmStatic
    @Synchronized
    fun onTimerPaused(context: Context, leftMs: Long) {
        val current = DeepFocusPreferences.getActiveSession(context)
        if (!current.active) return
        DeepFocusPreferences.saveActiveSession(
            context,
            current.copy(paused = true, leftMs = leftMs.coerceAtLeast(0L)),
        )
        DeepFocusPlugin.emitStatusChanged(context)
    }

    @JvmStatic
    @Synchronized
    fun onTimerResumed(context: Context, endAt: Long, leftMs: Long) {
        val current = DeepFocusPreferences.getActiveSession(context)
        if (!current.active) {
            onTimerStartedOrSynced(context)
            return
        }
        DeepFocusPreferences.saveActiveSession(
            context,
            current.copy(paused = false, endAt = endAt, leftMs = leftMs.coerceAtLeast(0L)),
        )
        DeepFocusPlugin.emitStatusChanged(context)
    }

    @JvmStatic
    @Synchronized
    fun onTimerCompleted(context: Context, minutesCompleted: Int) {
        releaseSessionInternal(
            context = context,
            completed = true,
            abandoned = false,
            minutes = minutesCompleted,
        )
    }

    @JvmStatic
    @Synchronized
    fun onTimerStoppedOrAbandoned(context: Context) {
        val current = DeepFocusPreferences.getActiveSession(context)
        val wasRunningFocus = current.active && FocusNativeState.getKind(context) == "focus"
        releaseSessionInternal(
            context = context,
            completed = false,
            abandoned = wasRunningFocus,
            minutes = 0,
        )
    }

    @JvmStatic
    @Synchronized
    fun reconcileOnBootOrRestore(context: Context) {
        val status = FocusNativeState.getStatus(context)
        val endAt = FocusNativeState.getEndAt(context)
        if (status == "idle" || status == "completed" || (status == "running" && endAt <= System.currentTimeMillis())) {
            releaseSessionInternal(context, completed = false, abandoned = false, minutes = 0)
        } else if (status == "running") {
            onTimerStartedOrSynced(context)
        } else {
            DeepFocusPlugin.emitStatusChanged(context)
        }
    }

    @Synchronized
    fun stopSessionFromPlugin(context: Context, completed: Boolean, abandoned: Boolean, strictEmergency: Boolean = false) {
        val current = DeepFocusPreferences.getActiveSession(context)
        val minutes = if (completed) current.minutes.coerceAtLeast(FocusNativeState.getMinutes(context)) else 0
        releaseSessionInternal(
            context = context,
            completed = completed,
            abandoned = abandoned && current.active,
            minutes = minutes,
            strictEmergency = strictEmergency,
        )
    }

    @JvmStatic
    fun shouldBlockPauseControl(context: Context): Boolean {
        if (!DeepFocusPreferences.isEnabled(context)) return false
        val session = DeepFocusPreferences.getActiveSession(context)
        if (!session.active) return false
        return session.lockPolicy == DeepFocusPreferences.POLICY_STRICT ||
            (session.lockPolicy == DeepFocusPreferences.POLICY_CUSTOM && !session.customConfig.allowPause)
    }

    @JvmStatic
    fun shouldBlockEndEarlyControl(context: Context): Boolean {
        if (!DeepFocusPreferences.isEnabled(context)) return false
        val session = DeepFocusPreferences.getActiveSession(context)
        if (!session.active) return false
        return session.lockPolicy == DeepFocusPreferences.POLICY_STRICT ||
            (session.lockPolicy == DeepFocusPreferences.POLICY_CUSTOM && !session.customConfig.allowEndEarly)
    }

    @JvmStatic
    fun shouldAllowEmergencyExitControl(context: Context): Boolean {
        val session = DeepFocusPreferences.getActiveSession(context)
        if (!session.active) return true
        return when (session.lockPolicy) {
            DeepFocusPreferences.POLICY_STRICT -> true
            DeepFocusPreferences.POLICY_CUSTOM -> session.customConfig.allowEmergencyExit
            else -> true
        }
    }

    @JvmStatic
    fun isActiveLockBlockingConfigChanges(context: Context): Boolean {
        return shouldBlockPauseControl(context) || shouldBlockEndEarlyControl(context)
    }

    @JvmStatic
    fun shouldHideNotificationControls(context: Context): Boolean {
        return shouldBlockEndEarlyControl(context)
    }

    @JvmStatic
    fun shouldPollUsageStats(context: Context): Boolean {
        if (!isBlockingCurrentlyActive(context)) return false
        val accessibilityLive = isAccessibilityServiceEnabled(context) &&
            AppBlockingAccessibilityService.isServiceConnected
        if (accessibilityLive) return false
        return hasUsageAccess(context)
    }

    @JvmStatic
    fun pollUsageStatsFallback(context: Context) {
        if (!shouldPollUsageStats(context)) return
        val now = System.currentTimeMillis()
        val windowStart = if (lastUsagePollAtMs > 0L) (now - 4000L).coerceAtLeast(lastUsagePollAtMs - 500L) else now - 4000L
        lastUsagePollAtMs = now
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
        try {
            val events = usm.queryEvents(windowStart, now)
            val event = UsageEvents.Event()
            var latestForegroundPkg = ""
            var latestTs = 0L
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                val isForeground = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    event.eventType == UsageEvents.Event.ACTIVITY_RESUMED
                } else {
                    @Suppress("DEPRECATION")
                    event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
                }
                if (isForeground && event.timeStamp >= latestTs && !event.packageName.isNullOrBlank()) {
                    latestTs = event.timeStamp
                    latestForegroundPkg = event.packageName.trim()
                }
            }
            if (latestForegroundPkg.isNotEmpty() && latestTs >= (now - 2500L)) {
                handleForegroundPackageChanged(context, latestForegroundPkg)
            }
        } catch (_: Exception) {
            // Best-effort OEM fallback
        }
    }

    @Synchronized
    fun triggerEmergencyExit(context: Context) {
        val current = DeepFocusPreferences.getActiveSession(context)
        if (current.active && !shouldAllowEmergencyExitControl(context)) {
            return
        }
        if (current.active) {
            releaseSessionInternal(
                context = context,
                completed = false,
                abandoned = true,
                minutes = 0,
                strictEmergency = true,
            )
        }
        val stopIntent = Intent(context, FocusTimerService::class.java).apply {
            action = FocusTimerService.ACTION_STOP
        }
        try {
            context.startService(stopIntent)
        } catch (_: Exception) {
            val focusMinutes = FocusNativeState.getFocusMinutes(context)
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
                FocusNativeState.getScheduleVersion(context) + 1,
            )
        }
    }

    @Synchronized
    fun releaseSessionInternal(
        context: Context,
        completed: Boolean,
        abandoned: Boolean,
        minutes: Int,
        strictEmergency: Boolean = false,
    ) {
        val current = DeepFocusPreferences.getActiveSession(context)
        if (current.active) {
            if (completed) {
                DeepFocusPreferences.recordSessionCompleted(context, minutes.coerceAtLeast(current.minutes))
            } else if (abandoned) {
                DeepFocusPreferences.recordSessionAbandoned(context, strictEmergency)
            }
        }
        DeepFocusPreferences.clearActiveSession(context)
        DeepFocusNotificationManager.clearProtectionActiveNotification(context)
        lastBlockedPackage = ""
        lastBlockedAtMs = 0L
        lastUsagePollAtMs = 0L
        DeepFocusPlugin.emitStatusChanged(context)
    }

    @Synchronized
    fun isBlockingCurrentlyActive(context: Context): Boolean {
        if (!DeepFocusPreferences.isEnabled(context)) return false
        val session = DeepFocusPreferences.getActiveSession(context)
        if (!session.active) return false
        if (session.blockedPackages.isEmpty()) return false

        val nativeStatus = FocusNativeState.getStatus(context)
        val nativeKind = FocusNativeState.getKind(context)
        if (nativeKind == "break" || nativeStatus == "idle" || nativeStatus == "completed") {
            releaseSessionInternal(
                context = context,
                completed = nativeStatus == "completed",
                abandoned = false,
                minutes = session.minutes,
            )
            return false
        }

        val now = System.currentTimeMillis()
        val effectiveEndAt = if (session.endAt > 0L) session.endAt else FocusNativeState.getEndAt(context)
        if (!session.paused && nativeStatus == "running" && effectiveEndAt > 0L && effectiveEndAt <= now) {
            releaseSessionInternal(context, completed = true, abandoned = false, minutes = session.minutes)
            return false
        }

        if (session.paused || nativeStatus == "paused") {
            return when (session.lockPolicy) {
                DeepFocusPreferences.POLICY_STRICT -> true
                DeepFocusPreferences.POLICY_CUSTOM -> !session.customConfig.allowPause
                else -> false
            }
        }

        return nativeStatus == "running"
    }

    @Synchronized
    fun onAccessibilityServiceStateChanged(context: Context, connected: Boolean) {
        val session = DeepFocusPreferences.getActiveSession(context)
        if (session.active && (!connected || !isAccessibilityServiceEnabled(context))) {
            if (!hasUsageAccess(context)) {
                DeepFocusPreferences.setPermissionRevokedMidSession(context, true)
                DeepFocusNotificationManager.notifyPermissionRevoked(context)
            }
        } else if (connected && isAccessibilityServiceEnabled(context)) {
            DeepFocusPreferences.setPermissionRevokedMidSession(context, false)
        }
        DeepFocusPlugin.emitStatusChanged(context)
    }

    @Synchronized
    fun handleForegroundPackageChanged(context: Context, packageName: String) {
        if (packageName.isBlank()) return
        if (!isBlockingCurrentlyActive(context)) return

        val exempt = InstalledAppsRepository.getCriticalExemptPackages(context)
        if (exempt.contains(packageName)) return

        val session = DeepFocusPreferences.getActiveSession(context)
        if (!session.blockedPackages.contains(packageName)) return

        val now = System.currentTimeMillis()
        if (packageName == lastBlockedPackage && (now - lastBlockedAtMs) < DEBOUNCE_WINDOW_MS) {
            return
        }
        lastBlockedPackage = packageName
        lastBlockedAtMs = now

        val appName = InstalledAppsRepository.resolveAppName(context, packageName)
        val (attemptCount, _) = DeepFocusPreferences.recordAttempt(context, packageName, appName)

        val blockIntent = Intent(context, DeepFocusBlockingActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            )
            putExtra(DeepFocusBlockingActivity.EXTRA_BLOCKED_PACKAGE, packageName)
            putExtra(DeepFocusBlockingActivity.EXTRA_BLOCKED_APP_NAME, appName)
            putExtra(DeepFocusBlockingActivity.EXTRA_END_AT, session.endAt)
            putExtra(DeepFocusBlockingActivity.EXTRA_STARTED_AT, session.startedAt)
            putExtra(DeepFocusBlockingActivity.EXTRA_MINUTES, session.minutes)
            putExtra(DeepFocusBlockingActivity.EXTRA_LABEL, session.label)
            putExtra(DeepFocusBlockingActivity.EXTRA_LOCK_POLICY, session.lockPolicy)
            putExtra(DeepFocusBlockingActivity.EXTRA_ATTEMPT_COUNT, attemptCount)
        }
        try {
            context.startActivity(blockIntent)
        } catch (_: Exception) {
            // Android 12–16 / OEM BAL fallback: post protection redirect notification
            DeepFocusNotificationManager.showBlockedRedirectFallbackNotification(context, appName, blockIntent)
        }
        DeepFocusPlugin.emitAttemptBlocked(context, packageName, appName, attemptCount)
    }

    fun buildStatusJSObject(context: Context): JSObject {
        val perms = getPermissionSnapshot(context)
        val activeSession = DeepFocusPreferences.getActiveSession(context)
        val serviceLive = (perms.accessibilityEnabled && perms.serviceConnected) || perms.usageAccessGranted
        val blockingNow = isBlockingCurrentlyActive(context) && serviceLive
        val revoked = DeepFocusPreferences.isPermissionRevokedMidSession(context) ||
            (activeSession.active && !serviceLive)

        val profilesArr = JSArray()
        DeepFocusPreferences.getProfiles(context).forEach { profilesArr.put(it.toJSObject()) }

        return JSObject().apply {
            put("enabled", DeepFocusPreferences.isEnabled(context))
            put("active", activeSession.active)
            put("blockingNow", blockingNow)
            put("permissionRevokedMidSession", revoked)
            put("lockPolicy", DeepFocusPreferences.getLockPolicy(context))
            put("customConfig", DeepFocusPreferences.getCustomConfig(context).toJSObject())
            put("selectedPackages", JSArray(DeepFocusPreferences.getSelectedPackages(context)))
            put("activeProfileId", DeepFocusPreferences.getActiveProfileId(context) ?: "")
            put("profiles", profilesArr)
            put("permissions", perms.toJSObject())
            put("stats", DeepFocusPreferences.getStats(context).toJSObject())
            put("activeSessionId", activeSession.sessionId)
            put("sessionAttemptsCount", activeSession.sessionAttemptsCount)
            put("endAt", activeSession.endAt)
        }
    }
}
