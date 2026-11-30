# Focus (`dev.mdismail.quietfocus`) — Universal Android Compatibility & Google Play Readiness

## 1. Compatibility Strategy (Capability-Driven, No OEM Forks)

Focus supports Android 10 (API 29) through Android 16+ (API 36+) using runtime API-level and system-capability detection (`Build.VERSION.SDK_INT`, `PackageManager`, `AccessibilityManager`, `AppOpsManager`, `AlarmManager.canScheduleExactAlarms()`, `PowerManager.isIgnoringBatteryOptimizations()`, `NotificationManagerCompat.areNotificationsEnabled()`, `AppWidgetManager.isRequestPinAppWidgetSupported()`). Manufacturer names (`Build.MANUFACTURER`) are never used to fork core logic.

| OS Release | API | Key Android Behaviors Handled |
| --- | --- | --- |
| Android 10 | 29 | Scoped background activity launches handled via `AccessibilityService` context + notification fallback; `AppOpsManager.unsafeCheckOpNoThrow` for Usage Access fallback. |
| Android 11 | 30 | Package visibility `<queries>` for `ACTION_MAIN` + `CATEGORY_LAUNCHER` & `CATEGORY_HOME`; `InstallSourceInfo` API; dynamic system dialer/settings/installer exemption lookup. |
| Android 12 / 12L | 31–32 | `PendingIntent.FLAG_IMMUTABLE`; `AlarmManager.canScheduleExactAlarms()` runtime gate with `setAndAllowWhileIdle` fallback; `try/catch RuntimeException` around background `startForegroundService()` in broadcast receivers. |
| Android 13 | 33 | `POST_NOTIFICATIONS` runtime check; `PackageManager.*InfoFlags.of(0L)`; Android Restricted Settings unlock guidance (`ACTION_APPLICATION_DETAILS_SETTINGS` + 3-dot menu) when sideloaded installs disable Accessibility switches. |
| Android 14 | 34 | `FOREGROUND_SERVICE_SPECIAL_USE` (`android:foregroundServiceType="specialUse"` + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`); BAL fallback notification when OS blocks activity launch. |
| Android 15–16+ | 35–36+ | Edge-to-edge `WindowCompat.setDecorFitsSystemWindows(window, false)` + `WindowInsetsCompat` (`systemBars | displayCutout`) on native blocking screen; exact alarm & FGS safety guards; responsive tablet width capping (`480dp`) and `wrap_content` + `minHeight="48dp"` scaling for large system fonts. |

---

## 2. Google Play Policy & Privacy Readiness

### AccessibilityService API Compliance
- **Prominent Disclosure & Affirmative Consent**: Before opening Android Accessibility Settings from the 11-step setup wizard (`src/routes/deep-focus.tsx`), Focus displays an explicit disclosure detailing what events are observed (`TYPE_WINDOW_STATE_CHANGED`), confirming it never reads window text, messages, passwords, or keystrokes, and requires explicit checkbox consent.
- **Minimal Configuration**: `res/xml/deep_focus_accessibility_config.xml` sets `android:canRetrieveWindowContent="false"`, observes only `typeWindowStateChanged`, omits `isAccessibilityTool`, and relies strictly on user-selected package matching inside `DeepFocusManager.kt`.
- **Safety Exemptions**: `InstalledAppsRepository.getCriticalExemptPackages(context)` dynamically exempts Phone/Dialer (`ACTION_DIAL`, `TelecomManager.defaultDialerPackage`), Home launchers (`CATEGORY_HOME`), Android Settings (`ACTION_SETTINGS`, `ACTION_ACCESSIBILITY_SETTINGS`), PackageInstaller, active IMEs, default SMS, and Focus itself.

### Package Visibility (`QUERY_ALL_PACKAGES` Avoided)
- `AndroidManifest.xml` does **not** declare `QUERY_ALL_PACKAGES`.
- Instead, it declares the smallest targeted `<queries>` intents (`ACTION_MAIN` + `CATEGORY_LAUNCHER` and `ACTION_MAIN` + `CATEGORY_HOME`), avoiding broad Play Store `QUERY_ALL_PACKAGES` review risk while reliably discovering user-selectable launchable apps.

### Foreground Service (`specialUse`)
- `FocusTimerService` declares `FOREGROUND_SERVICE_SPECIAL_USE` and `<property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Focus countdown timer and persistent notification" />` for continuous user-initiated countdown timing.

---

## 3. Android 13+ Restricted Settings (Sideloaded / Direct APK Installs)

On Android 13–16+, sideloaded APK installations outside Google Play have Restricted Settings protection enabled by default. Deep Focus detects API 33+ non-store installs (`mayNeedRestrictedSettings`) when Accessibility is disabled and displays step-by-step instructions plus two dedicated actions:
1. **Open App Info** (`ACTION_APPLICATION_DETAILS_SETTINGS` for `dev.mdismail.quietfocus`) -> tap **⋮** -> **Allow restricted settings**.
2. **Open Accessibility Settings** -> enable **Focus Deep Focus App Guard**.

---

## 4. Cross-Device QA Verification Matrix

> **Honesty note**: In this cloud build environment, Java/Android SDK are not installed locally. Automated Vitest, TypeScript, ESLint, Vite/PWA production build, and `npx cap sync android` checks ran locally; Gradle APK compilation runs via GitHub Actions (`android-apk.yml`), and physical OEM runtime verification must be executed on real hardware or cloud device farms.

| Device / OEM Family | Android 10–12 | Android 13–14 | Android 15–16+ | Key Verification Focus |
| --- | --- | --- | --- | --- |
| **Google Pixel** | Automated logic + Pending physical | Pending physical | Pending physical | AOSP Accessibility bind, Edge-to-Edge insets, Exact Alarm permission, Pin Widget |
| **Samsung (One UI)** | Pending physical | Pending physical | Pending physical | One UI BAL fallback, Restricted Settings 3-dot unlock, One UI Launcher widget pinning |
| **Xiaomi / Redmi / POCO (MIUI / HyperOS)** | Pending physical | Pending physical | Pending physical | Dynamic MIUI Settings/Security exempt resolution, UsageStats backup when service hibernated |
| **OnePlus (OxygenOS)** | Pending physical | Pending physical | Pending physical | Background FGS restriction fallback in `FocusAlarmReceiver`, battery guide honesty |
| **OPPO / Realme (ColorOS / Realme UI)** | Pending physical | Pending physical | Pending physical | Dynamic Settings/Dialer exemptions, launcher package query fallback |
| **Vivo (Funtouch OS / OriginOS)** | Pending physical | Pending physical | Pending physical | App discovery `<queries>` check, Accessibility service reconnect reconciliation |
| **Motorola (MyUX / Hello UI)** | Pending physical | Pending physical | Pending physical | Stock-like notifications, chronometer FGS stability, tablet/foldable scaling |
| **Nothing (Nothing OS)** | N/A | Pending physical | Pending physical | Gesture navigation insets, Monochrome/Dark surface contrast, Strict 5s hold |
