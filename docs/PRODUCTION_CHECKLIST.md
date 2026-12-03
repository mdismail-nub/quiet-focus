# Quiet Focus — Production Readiness & Deployment Checklist

This checklist documents every **external** console, deployment, and native-build step required outside the repository so Google Sign-In, Firestore leaderboards, Web Push, Vercel hosting, and Android Deep Focus work reliably in production.

## 1. Firebase Console — Authentication & OAuth Origins

Frontend code cannot authorize production domains. Configure these in **Firebase Console** and **Google Cloud Console** for Firebase project `gen-lang-client-0370921259`:

1. **Firebase Console → Authentication → Settings → Authorized domains**:
   - Ensure all production, staging, and local origins are listed:
     - `quiet-focus.vercel.app`
     - `localhost` (and `127.0.0.1` for local verification)
     - Any custom domain (e.g. `focus.yourdomain.com`)
     - `<project-id>.firebaseapp.com` and `<project-id>.web.app` (for redirect fallback `/__/auth/handler`)
2. **Firebase Console → Authentication → Sign-in method**:
   - Confirm **Google** provider is **Enabled** with a valid support email.
3. **Google Cloud Console → APIs & Services → Credentials → Web client (auto-created by Firebase)**:
   - **Authorized JavaScript origins**:
     - `https://quiet-focus.vercel.app`
     - `https://gen-lang-client-0370921259.firebaseapp.com`
     - `http://localhost:3000`
   - **Authorized redirect URIs**:
     - `https://quiet-focus.vercel.app/__/auth/handler`
     - `https://gen-lang-client-0370921259.firebaseapp.com/__/auth/handler`

## 2. Firestore Rules & Composite Indexes

Daily/weekly leaderboards (`dailyKey` + `dailyMinutes desc`, `weeklyKey` + `weeklyMinutes desc`), all-time rankings (`privacy` + `totalMinutes desc`), and cloud session history (`userId` + `endedAt desc`) rely on the security rules and composite indexes in this repository.

Deploy them with the Firebase CLI targeting project `gen-lang-client-0370921259`:

```bash
npx firebase-tools login
npx firebase-tools deploy --project gen-lang-client-0370921259 --only firestore:rules,firestore:indexes
```

If using named Firestore database `ai-studio-quietfocus-3865610a-1ce2-4bd5-a04e-ac1ab3aa6dcb`, verify `firebase.json` points to the target database before deploying.

## 3. Optional Firebase App Check & Push Notifications

Set these optional environment variables in Vercel Project Settings (and `.env` locally if needed; never commit secrets):

- `VITE_FIREBASE_APP_CHECK_SITE_KEY`: reCAPTCHA v3 site key from **Firebase Console → App Check** (enables client App Check initialization automatically when non-empty).
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`: Required on the server if Web Push companion notifications are enabled in production (`npx web-push generate-vapid-keys`).
- `CRON_SECRET`: Required if an external cron triggers `/api/push/dispatch`.

## 4. Vercel Web Deployment

- **Build command**: `npm run build`
- **Node version**: 20.x or 22.x
- Verify `https://quiet-focus.vercel.app/api/health` responds `{ "ok": true }` and headers allow Firebase Google Auth popups cleanly (`Cross-Origin-Opener-Policy: same-origin-allow-popups` where applicable).

## 5. Android Capacitor Build & Physical Device Verification

Before building an APK or AAB after web changes:

```bash
npm run build
npx cap sync android
cd android
./gradlew testDebugUnitTest assembleDebug
```

For Google Play / release builds (`android-release.yml`):

1. Configure signing keystore secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_PASSWORD`).
2. Test on a physical Android device (Android 13–15):
   - Accessibility Service prominent disclosure + Restricted Settings flow (`Open App Info`).
   - Standard, Strict, and Custom Mode (`allowPause`, `allowEndEarly`, `allowEmergencyExit`) lock enforcement from both the app UI and notification action buttons.
   - Battery optimization exemption (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) and exact alarm scheduling (`SCHEDULE_EXACT_ALARM`).
   - Google Sign-In SHA-1 / SHA-256 fingerprints registered in Firebase Console → Project Settings → Android App (`dev.mdismail.quietfocus`).
