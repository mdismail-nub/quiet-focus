package dev.mdismail.quietfocus.deepfocus

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import dev.mdismail.quietfocus.FocusNativeState
import java.lang.ref.WeakReference
import java.util.concurrent.Executors

@CapacitorPlugin(name = "DeepFocus")
class DeepFocusPlugin : Plugin() {

    companion object {
        @Volatile
        private var activePluginRef: WeakReference<DeepFocusPlugin>? = null

        fun emitStatusChanged(context: Context) {
            val plugin = activePluginRef?.get() ?: return
            plugin.notifyStatusChanged(context)
        }

        fun emitAttemptBlocked(context: Context, packageName: String, appName: String, attemptCount: Int) {
            val plugin = activePluginRef?.get() ?: return
            val payload = JSObject().apply {
                put("packageName", packageName)
                put("appName", appName)
                put("attemptCount", attemptCount)
                put("timestamp", System.currentTimeMillis())
            }
            plugin.bridge?.executeOnMainThread {
                plugin.notifyListeners("deepFocusAttemptBlocked", payload)
            }
            plugin.notifyStatusChanged(context)
        }
    }

    private val executor = Executors.newSingleThreadExecutor()

    override fun load() {
        super.load()
        activePluginRef = WeakReference(this)
    }

    override fun handleOnDestroy() {
        if (activePluginRef?.get() === this) {
            activePluginRef = null
        }
        executor.shutdownNow()
        super.handleOnDestroy()
    }

    private fun notifyStatusChanged(context: Context) {
        val status = DeepFocusManager.buildStatusJSObject(context)
        bridge?.executeOnMainThread {
            notifyListeners("deepFocusStatusChanged", status)
        }
    }

    @PluginMethod
    fun getInstalledApps(call: PluginCall) {
        val includeIcons = call.getBoolean("includeIcons", true) ?: true
        val ctx = context.applicationContext
        executor.execute {
            val apps = InstalledAppsRepository.getEligibleInstalledApps(ctx, includeIcons)
            val arr = JSArray()
            apps.forEach { arr.put(it.toJSObject()) }
            val result = JSObject().apply {
                put("apps", arr)
            }
            call.resolve(result)
        }
    }

    @PluginMethod
    fun getSelectedApps(call: PluginCall) {
        val packages = DeepFocusPreferences.getSelectedPackages(context)
        call.resolve(
            JSObject().apply {
                put("packages", JSArray(packages))
            }
        )
    }

    @PluginMethod
    fun saveSelectedApps(call: PluginCall) {
        val packages = parseStringArray(call.getArray("packages"))
        if (DeepFocusManager.shouldHideNotificationControls(context) && DeepFocusManager.isBlockingCurrentlyActive(context)) {
            val activeSession = DeepFocusPreferences.getActiveSession(context)
            val missingExisting = activeSession.blockedPackages.any { !packages.contains(it) }
            if (missingExisting) {
                call.reject("Cannot remove blocked apps while Strict Deep Focus is active")
                return
            }
        }
        DeepFocusPreferences.saveSelectedPackages(context, packages)
        notifyStatusChanged(context)
        call.resolve(
            JSObject().apply {
                put("packages", JSArray(DeepFocusPreferences.getSelectedPackages(context)))
            }
        )
    }

    @PluginMethod
    fun setDeepFocusEnabled(call: PluginCall) {
        val enabled = call.getBoolean("enabled", false) ?: false
        if (!enabled && DeepFocusManager.shouldHideNotificationControls(context) && DeepFocusManager.isBlockingCurrentlyActive(context)) {
            call.reject("Cannot disable Deep Focus while Strict Deep Focus is active")
            return
        }
        DeepFocusPreferences.setEnabled(context, enabled)
        notifyStatusChanged(context)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun saveLockPolicy(call: PluginCall) {
        if (DeepFocusManager.shouldHideNotificationControls(context) && DeepFocusManager.isBlockingCurrentlyActive(context)) {
            call.reject("Cannot change lock policy while Strict Deep Focus is active")
            return
        }
        val policy = call.getString("lockPolicy", DeepFocusPreferences.POLICY_STANDARD)
            ?: DeepFocusPreferences.POLICY_STANDARD
        val customObj = call.getObject("customConfig")
        val custom = CustomLockPolicyConfig(
            allowPause = customObj?.optBoolean("allowPause", true) ?: true,
            allowEndEarly = customObj?.optBoolean("allowEndEarly", true) ?: true,
            allowEmergencyExit = customObj?.optBoolean("allowEmergencyExit", true) ?: true,
        )
        DeepFocusPreferences.saveLockPolicy(context, policy, custom)
        notifyStatusChanged(context)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun getProfiles(call: PluginCall) {
        val arr = JSArray()
        DeepFocusPreferences.getProfiles(context).forEach { arr.put(it.toJSObject()) }
        call.resolve(
            JSObject().apply {
                put("profiles", arr)
                put("activeProfileId", DeepFocusPreferences.getActiveProfileId(context) ?: "")
            }
        )
    }

    @PluginMethod
    fun saveProfile(call: PluginCall) {
        val profileObj = call.getObject("profile")
        val parsed = DeepFocusProfile.fromJson(profileObj)
        if (parsed == null) {
            call.reject("Invalid profile payload")
            return
        }
        val profiles = DeepFocusPreferences.saveProfile(context, parsed)
        if (call.getBoolean("activate", false) == true) {
            DeepFocusPreferences.setActiveProfileId(context, parsed.id)
            DeepFocusPreferences.saveSelectedPackages(context, parsed.packages)
            DeepFocusPreferences.saveLockPolicy(context, parsed.lockPolicy, parsed.customConfig)
        }
        notifyStatusChanged(context)
        val arr = JSArray()
        profiles.forEach { arr.put(it.toJSObject()) }
        call.resolve(JSObject().apply { put("profiles", arr) })
    }

    @PluginMethod
    fun deleteProfile(call: PluginCall) {
        val id = call.getString("profileId", "") ?: ""
        val profiles = DeepFocusPreferences.deleteProfile(context, id)
        notifyStatusChanged(context)
        val arr = JSArray()
        profiles.forEach { arr.put(it.toJSObject()) }
        call.resolve(JSObject().apply { put("profiles", arr) })
    }

    @PluginMethod
    fun requestUsageAccess(call: PluginCall) {
        val ctx = context
        try {
            val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                data = Uri.parse("package:${ctx.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
        } catch (_: Exception) {
            try {
                val fallback = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                ctx.startActivity(fallback)
            } catch (_: Exception) {
                openAppDetailsSettings(ctx)
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun requestAccessibilityPermission(call: PluginCall) {
        val ctx = context
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                // Android system highlight hint for this app's AccessibilityService on supported OEMs
                val cn = ComponentName(ctx, AppBlockingAccessibilityService::class.java).flattenToString()
                putExtra(":settings:fragment_args_key", cn)
                val bundle = Bundle().apply {
                    putString(":settings:fragment_args_key", cn)
                }
                putExtra(":settings:show_fragment_args", bundle)
            }
            ctx.startActivity(intent)
        } catch (_: Exception) {
            openAppDetailsSettings(ctx)
        }
        call.resolve()
    }

    @PluginMethod
    fun checkDeepFocusPermissions(call: PluginCall) {
        call.resolve(DeepFocusManager.getPermissionSnapshot(context).toJSObject())
    }

    @PluginMethod
    fun startDeepFocus(call: PluginCall) {
        val sessionId = call.getString("sessionId", FocusNativeState.getSessionId(context))
            ?: FocusNativeState.getSessionId(context)
        val label = call.getString("label", FocusNativeState.getLabel(context))
            ?: FocusNativeState.getLabel(context)
        val minutes = call.getInt("minutes", FocusNativeState.getMinutes(context))
            ?: FocusNativeState.getMinutes(context)
        val now = System.currentTimeMillis()
        val startedAt = call.getDouble("startedAt")?.toLong() ?: now
        val endAt = call.getDouble("endAt")?.toLong() ?: (startedAt + minutes * 60000L)
        val lockPolicy = call.getString("lockPolicy")
        val customObj = call.getObject("customConfig")
        val custom = if (customObj != null) CustomLockPolicyConfig.fromJson(customObj) else null
        val packagesArr = call.getArray("packages")
        val packages = if (packagesArr != null) parseStringArray(packagesArr) else null

        DeepFocusManager.startSession(
            context = context,
            sessionId = sessionId,
            label = label,
            minutes = minutes,
            startedAt = startedAt,
            endAt = endAt,
            lockPolicyOverride = lockPolicy,
            customConfigOverride = custom,
            packagesOverride = packages,
        )
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun pauseDeepFocus(call: PluginCall) {
        val leftMs = call.getDouble("leftMs")?.toLong() ?: FocusNativeState.getLeftMs(context)
        DeepFocusManager.onTimerPaused(context, leftMs)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun resumeDeepFocus(call: PluginCall) {
        val leftMs = call.getDouble("leftMs")?.toLong() ?: FocusNativeState.getLeftMs(context)
        val endAt = call.getDouble("endAt")?.toLong() ?: (System.currentTimeMillis() + leftMs)
        DeepFocusManager.onTimerResumed(context, endAt, leftMs)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun stopDeepFocus(call: PluginCall) {
        val completed = call.getBoolean("completed", false) ?: false
        val abandoned = call.getBoolean("abandoned", false) ?: false
        val strictEmergency = call.getBoolean("strictEmergency", false) ?: false
        DeepFocusManager.stopSessionFromPlugin(context, completed, abandoned, strictEmergency)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun emergencyExitDeepFocus(call: PluginCall) {
        DeepFocusManager.triggerEmergencyExit(context)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun getDeepFocusStatus(call: PluginCall) {
        DeepFocusManager.reconcileOnBootOrRestore(context)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    @PluginMethod
    fun getDeepFocusStats(call: PluginCall) {
        call.resolve(DeepFocusPreferences.getStats(context).toJSObject())
    }

    @PluginMethod
    fun clearDeepFocusData(call: PluginCall) {
        if (DeepFocusManager.shouldHideNotificationControls(context) && DeepFocusManager.isBlockingCurrentlyActive(context)) {
            call.reject("Cannot clear Deep Focus data while Strict Deep Focus is active")
            return
        }
        DeepFocusPreferences.clearAllData(context)
        DeepFocusNotificationManager.clearAllNotifications(context)
        notifyStatusChanged(context)
        call.resolve(DeepFocusManager.buildStatusJSObject(context))
    }

    private fun parseStringArray(arr: JSArray?): List<String> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val item = arr.optString(i, "").trim()
                if (item.isNotEmpty()) add(item)
            }
        }.distinct()
    }

    private fun openAppDetailsSettings(ctx: Context) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${ctx.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
        } catch (_: Exception) {
            // Ignore
        }
    }
}
