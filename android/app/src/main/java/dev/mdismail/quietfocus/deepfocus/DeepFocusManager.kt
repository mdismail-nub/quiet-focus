package dev.mdismail.quietfocus.deepfocus

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AppOpsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import dev.mdismail.quietfocus.FocusNativeState
import dev.mdismail.quietfocus.FocusTimerService

data class DeepFocusPermissionSnapshot(
    val accessibilityEnabled: Boolean,
    val serviceConnected: Boolean,
    val usageAccessGranted: Boolean,
    val batteryOptimizationIgnored: Boolean,
    val appVisibilityReady: Boolean = true,
) {
    val allReady: Boolean
        get() = accessibilityEnabled && appVisibilityReady

    fun toJSObject(): JSObject = JSObject().apply {
        put("accessibilityEnabled", accessibilityEnabled)
        put("serviceConnected", serviceConnected)
        put("usageAccessGranted", usageAccessGranted)
        put("batteryOptimizationIgnored", batteryOptimizationIgnored)
        put("appVisibilityReady", appVisibilityReady)
        put("allReady", allReady)
    }
}

object DeepFocusManager {
    private const val DEBOUNCE_WINDOW_MS = 750L

    @Volatile
    private var lastBlockedPackage: String = ""

    @Volatile
    private var lastBlockedAtMs: Long = 0L

    fun getPermissionSnapshot(context: Context): DeepFocusPermissionSnapshot {
        val accessibilityEnabled = isAccessibilityServiceEnabled(context)
        val connected = AppBlockingAccessibilityService.isServiceConnected
        val usageAccess = hasUsageAccess(context)
        val batteryIgnored = isIgnoringBatteryOptimizations(context)
        return DeepFocusPermissionSnapshot(
            accessibilityEnabled = accessibilityEnabled,
            serviceConnected = connected,
            usageAccessGranted = usageAccess,
            batteryOptimizationIgnored = batteryIgnored,
            appVisibilityReady = true,
        )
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
        return pm.isIgnoringBatteryOptimizations(context.packageName)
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
        val blocked = (packagesOverride ?: DeepFocusPreferences.getSelectedPackages(context))
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .toSet()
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
        if (perms.accessibilityEnabled) {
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
        if (status != "running" || endAt <= System.currentTimeMillis()) {
            releaseSessionInternal(context, completed = false, abandoned = false, minutes = 0)
        } else {
            onTimerStartedOrSynced(context)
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
    fun shouldHideNotificationControls(context: Context): Boolean {
        if (!DeepFocusPreferences.isEnabled(context)) return false
        val session = DeepFocusPreferences.getActiveSession(context)
        if (!session.active) return false
        return session.lockPolicy == DeepFocusPreferences.POLICY_STRICT ||
            (session.lockPolicy == DeepFocusPreferences.POLICY_CUSTOM && !session.customConfig.allowEndEarly)
    }

    @Synchronized
    fun triggerEmergencyExit(context: Context) {
        val current = DeepFocusPreferences.getActiveSession(context)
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
            DeepFocusPreferences.setPermissionRevokedMidSession(context, true)
            DeepFocusNotificationManager.notifyPermissionRevoked(context)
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
        context.startActivity(blockIntent)
        DeepFocusPlugin.emitAttemptBlocked(context, packageName, appName, attemptCount)
    }

    fun buildStatusJSObject(context: Context): JSObject {
        val perms = getPermissionSnapshot(context)
        val activeSession = DeepFocusPreferences.getActiveSession(context)
        val blockingNow = isBlockingCurrentlyActive(context) && perms.accessibilityEnabled
        val revoked = DeepFocusPreferences.isPermissionRevokedMidSession(context) ||
            (activeSession.active && !perms.accessibilityEnabled)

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
