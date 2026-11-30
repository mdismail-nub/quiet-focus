package dev.mdismail.quietfocus.deepfocus

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager
import android.util.Base64
import android.view.inputmethod.InputMethodManager
import com.getcapacitor.JSObject
import java.io.ByteArrayOutputStream
import java.util.Locale

data class InstalledAppItem(
    val packageName: String,
    val appName: String,
    val category: String,
    val iconBase64: String,
) {
    fun toJSObject(): JSObject = JSObject().apply {
        put("packageName", packageName)
        put("appName", appName)
        put("category", category)
        put("iconBase64", iconBase64)
    }
}

data class InstalledAppsQueryResult(
    val apps: List<InstalledAppItem>,
    val available: Boolean,
    val error: String? = null,
)

object InstalledAppsRepository {
    const val CAT_SOCIAL = "Social Media"
    const val CAT_ENTERTAINMENT = "Entertainment"
    const val CAT_VIDEO = "Video Streaming"
    const val CAT_GAMES = "Games"
    const val CAT_BROWSERS = "Browsers"
    const val CAT_SHOPPING = "Shopping"
    const val CAT_OTHER = "Other"

    private val CORE_EXEMPT_PACKAGES = setOf(
        "android",
        "com.android.systemui",
        "com.android.settings",
        "com.android.phone",
        "com.android.server.telecom",
        "com.android.incallui",
        "com.android.dialer",
        "com.google.android.dialer",
        "com.android.emergency",
        "com.google.android.apps.safetyhub",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
        "com.android.intentresolver",
        "com.android.stk",
        "com.android.contacts",
        "com.google.android.contacts",
    )

    private val SOCIAL_HINTS = listOf(
        "instagram", "facebook", "fb.katana", "fb.lite", "orca", "tiktok", "musically", "trill",
        "snapchat", "twitter", "x.android", "reddit", "linkedin", "threads", "pinterest",
        "discord", "whatsapp", "telegram", "viber", "wechat", "line.android", "tumblr", "mastodon",
        "bsky", "bluesky",
    )

    private val VIDEO_HINTS = listOf(
        "youtube", "netflix", "twitch", "disney", "amazon.avod", "primevideo", "hulu", "crunchyroll",
        "vimeo", "hbomax", "max.app", "peacock", "dailymotion", "hotstar", "jiocinema", "bilibili",
        "plexapp", "tubi",
    )

    private val BROWSER_HINTS = listOf(
        "chrome", "firefox", "mozilla", "opera", "brave", "duckduckgo", "microsoft.emmx",
        "sbrowser", "sec.android.app.sbrowser", "kiwibrowser", "vivaldi", "torproject", "ucbrowser",
    )

    private val SHOPPING_HINTS = listOf(
        "amazon.mshop", "amazon.windowshop", "ebay", "aliexpress", "alibaba", "shopee", "lazada",
        "daraz", "flipkart", "myntra", "temu", "shein", "etsy", "walmart", "target.ui",
        "mercadolibre", "wish",
    )

    private val ENTERTAINMENT_HINTS = listOf(
        "spotify", "soundcloud", "apple.android.music", "pandora", "deezer", "tidal", "audible",
        "9gag", "imgur", "webtoon", "wattpad", "kindle", "podcasts",
    )

    private val GAME_HINTS = listOf(
        "supercell", "roblox", "mojang", "minecraft", "pubg", "tencent.ig", "garena", "freefire",
        "king.candycrush", "epicgames", "riotgames", "activision", "ea.game", "zynga",
        "play.games", "gameloft", "mihoyo", "hoyoverse", "brawlstars", "clash",
    )

    private fun resolvePackageForIntent(pm: PackageManager, intent: Intent): String? {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.resolveActivity(intent, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
            } else {
                @Suppress("DEPRECATION")
                pm.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            }
            info?.activityInfo?.packageName?.trim()?.takeIf { it.isNotEmpty() }
        } catch (_: Exception) {
            null
        }
    }

    fun getCriticalExemptPackages(context: Context): Set<String> {
        val out = HashSet<String>(CORE_EXEMPT_PACKAGES)
        out.add(context.packageName)

        val pm = context.packageManager
        val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        try {
            val homes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(homeIntent, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(homeIntent, 0)
            }
            for (ri in homes) {
                ri.activityInfo?.packageName?.trim()?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
            }
        } catch (_: Exception) {
            // Best-effort launcher lookup
        }

        // Resolve critical system & safety apps dynamically by capability/intent across any OEM
        listOf(
            Intent(Intent.ACTION_DIAL),
            Intent(Settings.ACTION_SETTINGS),
            Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(Uri.parse("package:${context.packageName}")),
            Intent(Intent.ACTION_DELETE).setData(Uri.parse("package:${context.packageName}")),
        ).forEach { intent ->
            resolvePackageForIntent(pm, intent)?.let { out.add(it) }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val tm = context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
                tm?.defaultDialerPackage?.trim()?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
            } catch (_: Exception) {
                // Best-effort dialer lookup
            }
        }

        try {
            Telephony.Sms.getDefaultSmsPackage(context)?.trim()?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
        } catch (_: Exception) {
            // Best-effort SMS app lookup
        }

        try {
            val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
            imm?.enabledInputMethodList?.forEach { info ->
                info.packageName?.trim()?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
            }
        } catch (_: Exception) {
            // Best-effort IME lookup
        }

        return out
    }

    fun isPackageInstalled(context: Context, packageName: String): Boolean {
        if (packageName.isBlank()) return false
        val pm = context.packageManager
        return try {
            val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(packageName, 0)
            }
            appInfo.enabled
        } catch (_: Exception) {
            false
        }
    }

    fun filterStillInstalledPackages(context: Context, packages: List<String>): List<String> {
        val cleaned = packages.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (cleaned.isEmpty()) return emptyList()
        val exempt = getCriticalExemptPackages(context)
        return cleaned.filter { pkg -> !exempt.contains(pkg) && isPackageInstalled(context, pkg) }
    }

    fun queryEligibleInstalledApps(context: Context, includeIcons: Boolean = true): InstalledAppsQueryResult {
        val pm = context.packageManager
        val exempt = getCriticalExemptPackages(context)
        val launcherIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }

        val resolved = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(launcherIntent, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(launcherIntent, 0)
            }
        } catch (ex: Exception) {
            return InstalledAppsQueryResult(
                apps = emptyList(),
                available = false,
                error = ex.message ?: "PackageManager query failed",
            )
        }

        val seen = HashSet<String>()
        val result = ArrayList<InstalledAppItem>(resolved.size)

        for (resolveInfo in resolved) {
            val activityInfo = resolveInfo.activityInfo ?: continue
            val pkg = activityInfo.packageName?.trim() ?: continue
            if (pkg.isEmpty() || exempt.contains(pkg) || !seen.add(pkg)) continue

            val appInfo = activityInfo.applicationInfo
            if (appInfo != null && !appInfo.enabled) continue

            val label = try {
                resolveInfo.loadLabel(pm)?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                    ?: appInfo?.loadLabel(pm)?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                    ?: pkg
            } catch (_: Exception) {
                pkg
            }

            val category = classifyApp(pkg, appInfo)
            val iconBase64 = if (includeIcons) {
                try {
                    drawableToBase64Png(resolveInfo.loadIcon(pm))
                } catch (_: Throwable) {
                    try {
                        if (appInfo != null) drawableToBase64Png(pm.getApplicationIcon(appInfo)) else ""
                    } catch (_: Throwable) {
                        ""
                    }
                }
            } else {
                ""
            }

            result.add(
                InstalledAppItem(
                    packageName = pkg,
                    appName = label,
                    category = category,
                    iconBase64 = iconBase64,
                )
            )
        }

        // Fallback if launcher query returned empty on restrictive OEMs
        var fallbackQuerySucceeded = resolved.isNotEmpty()
        if (result.isEmpty()) {
            try {
                val installed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getInstalledApplications(PackageManager.ApplicationInfoFlags.of(0L))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getInstalledApplications(0)
                }
                fallbackQuerySucceeded = installed.isNotEmpty()
                for (appInfo in installed) {
                    val pkg = appInfo.packageName?.trim() ?: continue
                    if (pkg.isEmpty() || !appInfo.enabled || exempt.contains(pkg) || !seen.add(pkg)) continue
                    if (pm.getLaunchIntentForPackage(pkg) == null) continue

                    val label = try {
                        pm.getApplicationLabel(appInfo)?.toString()?.trim()?.takeIf { it.isNotEmpty() } ?: pkg
                    } catch (_: Exception) {
                        pkg
                    }
                    val iconBase64 = if (includeIcons) {
                        try {
                            drawableToBase64Png(pm.getApplicationIcon(appInfo))
                        } catch (_: Throwable) {
                            ""
                        }
                    } else {
                        ""
                    }
                    result.add(
                        InstalledAppItem(
                            packageName = pkg,
                            appName = label,
                            category = classifyApp(pkg, appInfo),
                            iconBase64 = iconBase64,
                        )
                    )
                }
            } catch (ex: Exception) {
                if (result.isEmpty()) {
                    return InstalledAppsQueryResult(
                        apps = emptyList(),
                        available = false,
                        error = ex.message ?: "App discovery unavailable",
                    )
                }
            }
        }

        result.sortWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.appName })
        val available = result.isNotEmpty() || fallbackQuerySucceeded
        return InstalledAppsQueryResult(
            apps = result,
            available = available,
            error = if (!available) "No launchable apps returned by Android PackageManager" else null,
        )
    }

    fun getEligibleInstalledApps(context: Context, includeIcons: Boolean = true): List<InstalledAppItem> =
        queryEligibleInstalledApps(context, includeIcons).apps

    fun resolveAppName(context: Context, packageName: String): String {
        val pm = context.packageManager
        return try {
            val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(packageName, 0)
            }
            pm.getApplicationLabel(appInfo)?.toString()?.trim()?.takeIf { it.isNotEmpty() } ?: packageName
        } catch (_: Exception) {
            packageName
        }
    }

    fun classifyApp(packageName: String, appInfo: ApplicationInfo?): String {
        val lower = packageName.lowercase(Locale.US)
        if (VIDEO_HINTS.any { lower.contains(it) }) return CAT_VIDEO
        if (SOCIAL_HINTS.any { lower.contains(it) }) return CAT_SOCIAL
        if (BROWSER_HINTS.any { lower.contains(it) }) return CAT_BROWSERS
        if (SHOPPING_HINTS.any { lower.contains(it) }) return CAT_SHOPPING
        if (GAME_HINTS.any { lower.contains(it) }) return CAT_GAMES
        if (ENTERTAINMENT_HINTS.any { lower.contains(it) }) return CAT_ENTERTAINMENT

        if (appInfo != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                when (appInfo.category) {
                    ApplicationInfo.CATEGORY_GAME -> return CAT_GAMES
                    ApplicationInfo.CATEGORY_SOCIAL -> return CAT_SOCIAL
                    ApplicationInfo.CATEGORY_VIDEO -> return CAT_VIDEO
                    ApplicationInfo.CATEGORY_AUDIO,
                    ApplicationInfo.CATEGORY_IMAGE,
                    ApplicationInfo.CATEGORY_NEWS -> return CAT_ENTERTAINMENT
                }
            } else {
                @Suppress("DEPRECATION")
                if ((appInfo.flags and ApplicationInfo.FLAG_IS_GAME) != 0) {
                    return CAT_GAMES
                }
            }
        }
        return CAT_OTHER
    }

    private fun drawableToBase64Png(drawable: Drawable?): String {
        if (drawable == null) return ""
        val sizePx = 48
        val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null && !drawable.bitmap.isRecycled) {
            val src = drawable.bitmap
            if (src.width <= 0 || src.height <= 0) return ""
            if (src.width == sizePx && src.height == sizePx) {
                src
            } else {
                Bitmap.createScaledBitmap(src, sizePx, sizePx, true)
            }
        } else {
            val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            drawable.setBounds(0, 0, canvas.width, canvas.height)
            drawable.draw(canvas)
            bmp
        }

        val stream = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 85, stream)
        val bytes = stream.toByteArray()
        return "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
    }
}
