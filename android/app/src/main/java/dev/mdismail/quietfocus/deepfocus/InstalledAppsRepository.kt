package dev.mdismail.quietfocus.deepfocus

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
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

object InstalledAppsRepository {
    const val CAT_SOCIAL = "Social Media"
    const val CAT_ENTERTAINMENT = "Entertainment"
    const val CAT_VIDEO = "Video Streaming"
    const val CAT_GAMES = "Games"
    const val CAT_BROWSERS = "Browsers"
    const val CAT_SHOPPING = "Shopping"
    const val CAT_OTHER = "Other"

    private val CRITICAL_EXEMPT_PACKAGES = setOf(
        "android",
        "com.android.systemui",
        "com.android.settings",
        "com.samsung.android.settings",
        "com.samsung.accessibility",
        "com.android.phone",
        "com.android.server.telecom",
        "com.android.incallui",
        "com.samsung.android.incallui",
        "com.samsung.android.dialer",
        "com.google.android.dialer",
        "com.android.dialer",
        "com.android.emergency",
        "com.google.android.apps.safetyhub",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
        "com.samsung.android.packageinstaller",
        "com.android.stk",
        "com.android.contacts",
        "com.samsung.android.app.contacts",
        "com.google.android.contacts",
        "com.miui.securitycenter",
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

    fun getCriticalExemptPackages(context: Context): Set<String> {
        val out = HashSet<String>(CRITICAL_EXEMPT_PACKAGES)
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
                ri.activityInfo?.packageName?.let { out.add(it) }
            }
        } catch (_: Exception) {
            // Best-effort launcher lookup
        }

        try {
            val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
            imm?.enabledInputMethodList?.forEach { info ->
                info.packageName?.let { out.add(it) }
            }
        } catch (_: Exception) {
            // Best-effort IME lookup
        }

        return out
    }

    fun getEligibleInstalledApps(context: Context, includeIcons: Boolean = true): List<InstalledAppItem> {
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
        } catch (_: Exception) {
            emptyList()
        }

        val seen = HashSet<String>()
        val result = ArrayList<InstalledAppItem>(resolved.size)

        for (resolveInfo in resolved) {
            val activityInfo = resolveInfo.activityInfo ?: continue
            val pkg = activityInfo.packageName ?: continue
            if (pkg.isBlank() || exempt.contains(pkg) || !seen.add(pkg)) continue

            val appInfo = activityInfo.applicationInfo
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
                } catch (_: Exception) {
                    ""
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

        result.sortWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.appName })
        return result
    }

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
        val sizePx = 64
        val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null) {
            val src = drawable.bitmap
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
