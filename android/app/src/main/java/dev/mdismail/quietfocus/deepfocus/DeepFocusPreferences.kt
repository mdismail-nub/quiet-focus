package dev.mdismail.quietfocus.deepfocus

import android.content.Context
import android.content.SharedPreferences
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONArray
import org.json.JSONObject

data class CustomLockPolicyConfig(
    val allowPause: Boolean = true,
    val allowEndEarly: Boolean = true,
    val allowEmergencyExit: Boolean = true,
) {
    fun toJSObject(): JSObject = JSObject().apply {
        put("allowPause", allowPause)
        put("allowEndEarly", allowEndEarly)
        put("allowEmergencyExit", allowEmergencyExit)
    }

    fun toJSONObject(): JSONObject = JSONObject().apply {
        put("allowPause", allowPause)
        put("allowEndEarly", allowEndEarly)
        put("allowEmergencyExit", allowEmergencyExit)
    }

    companion object {
        fun fromJson(obj: JSONObject?): CustomLockPolicyConfig {
            if (obj == null) return CustomLockPolicyConfig()
            return CustomLockPolicyConfig(
                allowPause = obj.optBoolean("allowPause", true),
                allowEndEarly = obj.optBoolean("allowEndEarly", true),
                allowEmergencyExit = obj.optBoolean("allowEmergencyExit", true),
            )
        }
    }
}

data class DeepFocusProfile(
    val id: String,
    val name: String,
    val packages: List<String>,
    val lockPolicy: String,
    val customConfig: CustomLockPolicyConfig,
    val updatedAt: Long,
) {
    fun toJSObject(): JSObject = JSObject().apply {
        put("id", id)
        put("name", name)
        put("packages", JSArray(packages))
        put("lockPolicy", lockPolicy)
        put("customConfig", customConfig.toJSObject())
        put("updatedAt", updatedAt)
    }

    fun toJSONObject(): JSONObject = JSONObject().apply {
        put("id", id)
        put("name", name)
        put("packages", JSONArray(packages))
        put("lockPolicy", lockPolicy)
        put("customConfig", customConfig.toJSONObject())
        put("updatedAt", updatedAt)
    }

    companion object {
        fun fromJson(obj: JSONObject?): DeepFocusProfile? {
            if (obj == null) return null
            val id = obj.optString("id", "").trim()
            val name = obj.optString("name", "").trim()
            if (id.isEmpty() || name.isEmpty()) return null
            val pkgsArr = obj.optJSONArray("packages") ?: JSONArray()
            val pkgs = buildList {
                for (i in 0 until pkgsArr.length()) {
                    val p = pkgsArr.optString(i, "").trim()
                    if (p.isNotEmpty()) add(p)
                }
            }.distinct()
            val policy = DeepFocusPreferences.sanitizeLockPolicy(obj.optString("lockPolicy", "standard"))
            val custom = CustomLockPolicyConfig.fromJson(obj.optJSONObject("customConfig"))
            val updatedAt = obj.optLong("updatedAt", System.currentTimeMillis())
            return DeepFocusProfile(id, name, pkgs, policy, custom, updatedAt)
        }
    }
}

data class DeepFocusStats(
    val totalAttempts: Int = 0,
    val attemptsByPackage: Map<String, Int> = emptyMap(),
    val appNamesByPackage: Map<String, String> = emptyMap(),
    val deepFocusMinutes: Int = 0,
    val completedSessions: Int = 0,
    val abandonedSessions: Int = 0,
    val distractionsAvoided: Int = 0,
    val strictEmergencyExits: Int = 0,
    val lastAttemptAt: Long = 0L,
) {
    fun toJSObject(): JSObject {
        val attemptsObj = JSObject()
        attemptsByPackage.forEach { (k, v) -> attemptsObj.put(k, v) }
        val namesObj = JSObject()
        appNamesByPackage.forEach { (k, v) -> namesObj.put(k, v) }
        return JSObject().apply {
            put("totalAttempts", totalAttempts)
            put("attemptsByPackage", attemptsObj)
            put("appNamesByPackage", namesObj)
            put("deepFocusMinutes", deepFocusMinutes)
            put("completedSessions", completedSessions)
            put("abandonedSessions", abandonedSessions)
            put("distractionsAvoided", distractionsAvoided)
            put("strictEmergencyExits", strictEmergencyExits)
            put("lastAttemptAt", lastAttemptAt)
        }
    }
}

data class ActiveDeepFocusSession(
    val active: Boolean = false,
    val sessionId: String = "",
    val label: String = "",
    val minutes: Int = 25,
    val startedAt: Long = 0L,
    val endAt: Long = 0L,
    val paused: Boolean = false,
    val leftMs: Long = 0L,
    val lockPolicy: String = "standard",
    val customConfig: CustomLockPolicyConfig = CustomLockPolicyConfig(),
    val blockedPackages: Set<String> = emptySet(),
    val sessionAttemptsCount: Int = 0,
)

object DeepFocusPreferences {
    private const val PREFS_NAME = "quiet_focus_deep_focus"

    private const val KEY_ENABLED = "df_enabled"
    private const val KEY_SELECTED_PACKAGES = "df_selected_packages"
    private const val KEY_LOCK_POLICY = "df_lock_policy"
    private const val KEY_CUSTOM_ALLOW_PAUSE = "df_custom_allow_pause"
    private const val KEY_CUSTOM_ALLOW_END = "df_custom_allow_end"
    private const val KEY_CUSTOM_ALLOW_EMERGENCY = "df_custom_allow_emergency"
    private const val KEY_PROFILES_JSON = "df_profiles_json"
    private const val KEY_ACTIVE_PROFILE_ID = "df_active_profile_id"

    private const val KEY_ACTIVE_FLAG = "df_active_flag"
    private const val KEY_ACTIVE_SESSION_ID = "df_active_session_id"
    private const val KEY_ACTIVE_LABEL = "df_active_label"
    private const val KEY_ACTIVE_MINUTES = "df_active_minutes"
    private const val KEY_ACTIVE_STARTED_AT = "df_active_started_at"
    private const val KEY_ACTIVE_END_AT = "df_active_end_at"
    private const val KEY_ACTIVE_PAUSED = "df_active_paused"
    private const val KEY_ACTIVE_LEFT_MS = "df_active_left_ms"
    private const val KEY_ACTIVE_LOCK_POLICY = "df_active_lock_policy"
    private const val KEY_ACTIVE_ALLOW_PAUSE = "df_active_allow_pause"
    private const val KEY_ACTIVE_ALLOW_END = "df_active_allow_end"
    private const val KEY_ACTIVE_ALLOW_EMERGENCY = "df_active_allow_emergency"
    private const val KEY_ACTIVE_PACKAGES = "df_active_packages"
    private const val KEY_SESSION_ATTEMPTS = "df_session_attempts"

    private const val KEY_STAT_TOTAL_ATTEMPTS = "df_stat_total_attempts"
    private const val KEY_STAT_ATTEMPTS_MAP = "df_stat_attempts_map"
    private const val KEY_STAT_NAMES_MAP = "df_stat_names_map"
    private const val KEY_STAT_MINUTES = "df_stat_minutes"
    private const val KEY_STAT_COMPLETED = "df_stat_completed"
    private const val KEY_STAT_ABANDONED = "df_stat_abandoned"
    private const val KEY_STAT_AVOIDED = "df_stat_avoided"
    private const val KEY_STAT_EMERGENCY_EXITS = "df_stat_emergency_exits"
    private const val KEY_STAT_LAST_ATTEMPT_AT = "df_stat_last_attempt_at"
    private const val KEY_PERMISSION_REVOKED_MID_SESSION = "df_permission_revoked_mid_session"

    const val POLICY_STANDARD = "standard"
    const val POLICY_STRICT = "strict"
    const val POLICY_CUSTOM = "custom"

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun sanitizeLockPolicy(value: String?): String = when (value) {
        POLICY_STRICT -> POLICY_STRICT
        POLICY_CUSTOM -> POLICY_CUSTOM
        else -> POLICY_STANDARD
    }

    @Synchronized
    fun isEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_ENABLED, false)

    @Synchronized
    fun setEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    @Synchronized
    fun getSelectedPackages(context: Context): List<String> {
        val raw = prefs(context).getString(KEY_SELECTED_PACKAGES, "[]") ?: "[]"
        return parseStringListJson(raw)
    }

    @Synchronized
    fun saveSelectedPackages(context: Context, packages: List<String>) {
        val cleaned = packages.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val p = prefs(context)
        val editor = p.edit().putString(KEY_SELECTED_PACKAGES, JSONArray(cleaned).toString())
        if (p.getBoolean(KEY_ACTIVE_FLAG, false)) {
            editor.putString(KEY_ACTIVE_PACKAGES, JSONArray(cleaned).toString())
        }
        editor.apply()
    }

    @Synchronized
    fun getLockPolicy(context: Context): String =
        sanitizeLockPolicy(prefs(context).getString(KEY_LOCK_POLICY, POLICY_STANDARD))

    @Synchronized
    fun getCustomConfig(context: Context): CustomLockPolicyConfig {
        val p = prefs(context)
        return CustomLockPolicyConfig(
            allowPause = p.getBoolean(KEY_CUSTOM_ALLOW_PAUSE, true),
            allowEndEarly = p.getBoolean(KEY_CUSTOM_ALLOW_END, true),
            allowEmergencyExit = p.getBoolean(KEY_CUSTOM_ALLOW_EMERGENCY, true),
        )
    }

    @Synchronized
    fun saveLockPolicy(context: Context, policy: String, customConfig: CustomLockPolicyConfig) {
        val sanitized = sanitizeLockPolicy(policy)
        prefs(context).edit()
            .putString(KEY_LOCK_POLICY, sanitized)
            .putBoolean(KEY_CUSTOM_ALLOW_PAUSE, customConfig.allowPause)
            .putBoolean(KEY_CUSTOM_ALLOW_END, customConfig.allowEndEarly)
            .putBoolean(KEY_CUSTOM_ALLOW_EMERGENCY, customConfig.allowEmergencyExit)
            .apply()
    }

    @Synchronized
    fun getActiveProfileId(context: Context): String? {
        val v = prefs(context).getString(KEY_ACTIVE_PROFILE_ID, null)
        return if (v.isNullOrBlank()) null else v
    }

    @Synchronized
    fun setActiveProfileId(context: Context, id: String?) {
        prefs(context).edit().putString(KEY_ACTIVE_PROFILE_ID, id ?: "").apply()
    }

    @Synchronized
    fun getProfiles(context: Context): List<DeepFocusProfile> {
        val raw = prefs(context).getString(KEY_PROFILES_JSON, "[]") ?: "[]"
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val profile = DeepFocusProfile.fromJson(arr.optJSONObject(i))
                    if (profile != null) add(profile)
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    @Synchronized
    fun saveProfile(context: Context, profile: DeepFocusProfile): List<DeepFocusProfile> {
        val current = getProfiles(context).toMutableList()
        val idx = current.indexOfFirst { it.id == profile.id }
        if (idx >= 0) {
            current[idx] = profile
        } else {
            current.add(profile)
        }
        persistProfiles(context, current)
        return current
    }

    @Synchronized
    fun deleteProfile(context: Context, profileId: String): List<DeepFocusProfile> {
        val next = getProfiles(context).filterNot { it.id == profileId }
        persistProfiles(context, next)
        if (getActiveProfileId(context) == profileId) {
            setActiveProfileId(context, null)
        }
        return next
    }

    private fun persistProfiles(context: Context, profiles: List<DeepFocusProfile>) {
        val arr = JSONArray()
        profiles.forEach { arr.put(it.toJSONObject()) }
        prefs(context).edit().putString(KEY_PROFILES_JSON, arr.toString()).apply()
    }

    @Synchronized
    fun getActiveSession(context: Context): ActiveDeepFocusSession {
        val p = prefs(context)
        val active = p.getBoolean(KEY_ACTIVE_FLAG, false)
        val pkgs = parseStringListJson(p.getString(KEY_ACTIVE_PACKAGES, "[]") ?: "[]").toSet()
        return ActiveDeepFocusSession(
            active = active,
            sessionId = p.getString(KEY_ACTIVE_SESSION_ID, "") ?: "",
            label = p.getString(KEY_ACTIVE_LABEL, "") ?: "",
            minutes = p.getInt(KEY_ACTIVE_MINUTES, 25),
            startedAt = p.getLong(KEY_ACTIVE_STARTED_AT, 0L),
            endAt = p.getLong(KEY_ACTIVE_END_AT, 0L),
            paused = p.getBoolean(KEY_ACTIVE_PAUSED, false),
            leftMs = p.getLong(KEY_ACTIVE_LEFT_MS, 0L),
            lockPolicy = sanitizeLockPolicy(p.getString(KEY_ACTIVE_LOCK_POLICY, POLICY_STANDARD)),
            customConfig = CustomLockPolicyConfig(
                allowPause = p.getBoolean(KEY_ACTIVE_ALLOW_PAUSE, true),
                allowEndEarly = p.getBoolean(KEY_ACTIVE_ALLOW_END, true),
                allowEmergencyExit = p.getBoolean(KEY_ACTIVE_ALLOW_EMERGENCY, true),
            ),
            blockedPackages = pkgs,
            sessionAttemptsCount = p.getInt(KEY_SESSION_ATTEMPTS, 0),
        )
    }

    @Synchronized
    fun saveActiveSession(context: Context, session: ActiveDeepFocusSession) {
        prefs(context).edit()
            .putBoolean(KEY_ACTIVE_FLAG, session.active)
            .putString(KEY_ACTIVE_SESSION_ID, session.sessionId)
            .putString(KEY_ACTIVE_LABEL, session.label)
            .putInt(KEY_ACTIVE_MINUTES, session.minutes.coerceAtLeast(1))
            .putLong(KEY_ACTIVE_STARTED_AT, session.startedAt)
            .putLong(KEY_ACTIVE_END_AT, session.endAt)
            .putBoolean(KEY_ACTIVE_PAUSED, session.paused)
            .putLong(KEY_ACTIVE_LEFT_MS, session.leftMs.coerceAtLeast(0L))
            .putString(KEY_ACTIVE_LOCK_POLICY, sanitizeLockPolicy(session.lockPolicy))
            .putBoolean(KEY_ACTIVE_ALLOW_PAUSE, session.customConfig.allowPause)
            .putBoolean(KEY_ACTIVE_ALLOW_END, session.customConfig.allowEndEarly)
            .putBoolean(KEY_ACTIVE_ALLOW_EMERGENCY, session.customConfig.allowEmergencyExit)
            .putString(KEY_ACTIVE_PACKAGES, JSONArray(session.blockedPackages.toList()).toString())
            .putInt(KEY_SESSION_ATTEMPTS, session.sessionAttemptsCount.coerceAtLeast(0))
            .apply()
    }

    @Synchronized
    fun clearActiveSession(context: Context) {
        prefs(context).edit()
            .putBoolean(KEY_ACTIVE_FLAG, false)
            .putString(KEY_ACTIVE_SESSION_ID, "")
            .putString(KEY_ACTIVE_LABEL, "")
            .putLong(KEY_ACTIVE_STARTED_AT, 0L)
            .putLong(KEY_ACTIVE_END_AT, 0L)
            .putBoolean(KEY_ACTIVE_PAUSED, false)
            .putLong(KEY_ACTIVE_LEFT_MS, 0L)
            .putInt(KEY_SESSION_ATTEMPTS, 0)
            .putBoolean(KEY_PERMISSION_REVOKED_MID_SESSION, false)
            .apply()
    }

    @Synchronized
    fun isPermissionRevokedMidSession(context: Context): Boolean =
        prefs(context).getBoolean(KEY_PERMISSION_REVOKED_MID_SESSION, false)

    @Synchronized
    fun setPermissionRevokedMidSession(context: Context, revoked: Boolean) {
        prefs(context).edit().putBoolean(KEY_PERMISSION_REVOKED_MID_SESSION, revoked).apply()
    }

    @Synchronized
    fun getStats(context: Context): DeepFocusStats {
        val p = prefs(context)
        return DeepFocusStats(
            totalAttempts = p.getInt(KEY_STAT_TOTAL_ATTEMPTS, 0),
            attemptsByPackage = parseIntMapJson(p.getString(KEY_STAT_ATTEMPTS_MAP, "{}") ?: "{}"),
            appNamesByPackage = parseStringMapJson(p.getString(KEY_STAT_NAMES_MAP, "{}") ?: "{}"),
            deepFocusMinutes = p.getInt(KEY_STAT_MINUTES, 0),
            completedSessions = p.getInt(KEY_STAT_COMPLETED, 0),
            abandonedSessions = p.getInt(KEY_STAT_ABANDONED, 0),
            distractionsAvoided = p.getInt(KEY_STAT_AVOIDED, 0),
            strictEmergencyExits = p.getInt(KEY_STAT_EMERGENCY_EXITS, 0),
            lastAttemptAt = p.getLong(KEY_STAT_LAST_ATTEMPT_AT, 0L),
        )
    }

    @Synchronized
    fun recordAttempt(context: Context, packageName: String, appName: String): Pair<Int, DeepFocusStats> {
        val p = prefs(context)
        val attemptsMap = parseIntMapJson(p.getString(KEY_STAT_ATTEMPTS_MAP, "{}") ?: "{}").toMutableMap()
        val namesMap = parseStringMapJson(p.getString(KEY_STAT_NAMES_MAP, "{}") ?: "{}").toMutableMap()

        val nextPkgAttempts = (attemptsMap[packageName] ?: 0) + 1
        attemptsMap[packageName] = nextPkgAttempts
        if (appName.isNotBlank()) {
            namesMap[packageName] = appName
        }

        val totalAttempts = p.getInt(KEY_STAT_TOTAL_ATTEMPTS, 0) + 1
        val avoided = p.getInt(KEY_STAT_AVOIDED, 0) + 1
        val sessionAttempts = p.getInt(KEY_SESSION_ATTEMPTS, 0) + 1
        val now = System.currentTimeMillis()

        val attemptsJson = JSONObject()
        attemptsMap.forEach { (k, v) -> attemptsJson.put(k, v) }
        val namesJson = JSONObject()
        namesMap.forEach { (k, v) -> namesJson.put(k, v) }

        p.edit()
            .putInt(KEY_STAT_TOTAL_ATTEMPTS, totalAttempts)
            .putInt(KEY_STAT_AVOIDED, avoided)
            .putInt(KEY_SESSION_ATTEMPTS, sessionAttempts)
            .putLong(KEY_STAT_LAST_ATTEMPT_AT, now)
            .putString(KEY_STAT_ATTEMPTS_MAP, attemptsJson.toString())
            .putString(KEY_STAT_NAMES_MAP, namesJson.toString())
            .apply()

        return Pair(sessionAttempts, getStats(context))
    }

    @Synchronized
    fun recordSessionCompleted(context: Context, minutes: Int) {
        val p = prefs(context)
        p.edit()
            .putInt(KEY_STAT_COMPLETED, p.getInt(KEY_STAT_COMPLETED, 0) + 1)
            .putInt(KEY_STAT_MINUTES, p.getInt(KEY_STAT_MINUTES, 0) + minutes.coerceAtLeast(1))
            .apply()
    }

    @Synchronized
    fun recordSessionAbandoned(context: Context, strictEmergency: Boolean = false) {
        val p = prefs(context)
        val editor = p.edit()
            .putInt(KEY_STAT_ABANDONED, p.getInt(KEY_STAT_ABANDONED, 0) + 1)
        if (strictEmergency) {
            editor.putInt(KEY_STAT_EMERGENCY_EXITS, p.getInt(KEY_STAT_EMERGENCY_EXITS, 0) + 1)
        }
        editor.apply()
    }

    @Synchronized
    fun clearAllData(context: Context) {
        prefs(context).edit().clear().apply()
    }

    private fun parseStringListJson(raw: String): List<String> = try {
        val arr = JSONArray(raw)
        buildList {
            for (i in 0 until arr.length()) {
                val item = arr.optString(i, "").trim()
                if (item.isNotEmpty()) add(item)
            }
        }.distinct()
    } catch (_: Exception) {
        emptyList()
    }

    private fun parseIntMapJson(raw: String): Map<String, Int> = try {
        val obj = JSONObject(raw)
        val out = LinkedHashMap<String, Int>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            out[k] = obj.optInt(k, 0)
        }
        out
    } catch (_: Exception) {
        emptyMap()
    }

    private fun parseStringMapJson(raw: String): Map<String, String> = try {
        val obj = JSONObject(raw)
        val out = LinkedHashMap<String, String>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = obj.optString(k, "")
            if (v.isNotBlank()) out[k] = v
        }
        out
    } catch (_: Exception) {
        emptyMap()
    }
}
