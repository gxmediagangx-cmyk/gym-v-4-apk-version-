# Osama the best — Offline-First Gym, Boxing, Routines & Nutrition Tracker

Private, offline-first fitness tracker built with **Next.js 15 (Static Export)**, **React 19**, **Tailwind CSS v4**, **IndexedDB (`idb-keyval`)**, **Firebase Auth & Offline Firestore**, and **Capacitor** for standalone Android APK builds.

## Key Features
- **100% Offline-First Gym Mode:** Instant `0ms` local edits backed by IndexedDB and Firestore local cache. Queued sets, weights, reps, notes, cues, disabled exercises, meals, walks, and routines upload automatically when connectivity returns—without ever wiping local data.
- **Multi-User Cloud Accounts:** Isolated per-user storage (`users/{uid}/...`) with Google Sign-In and Email/Password login, safe first-time local-to-cloud migration, and one-tap recovery on a new device.
- **Standalone Android APK & Browser PWA:** Runs cleanly in desktop/mobile browsers and installs directly on Android via an automated GitHub Actions APK build.

---

## Firebase Auth Setup Note
- **Google Sign-In** works right away with the provisioned Firebase project (`bamboo-medium-zc43l`).
- **Email / Password Sign-In:** If users want Email & Password accounts, open the [Firebase Console](https://console.firebase.google.com/) -> project `bamboo-medium-zc43l` -> **Authentication -> Sign-in method**, and enable **Email/Password**.

---

## Run Locally (Browser)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Build the static bundle (`out/`):
   ```bash
   npm run build
   ```
4. Run unit & security rules tests:
   ```bash
   npm test
   ```

---

## Build & Download Standalone Android APK

This repository includes `.github/workflows/build-apk.yml`, which automatically builds a standalone Android `.apk` using Capacitor and Gradle:

1. Push your code to `main` (or trigger **Actions -> Build Android APK -> Run workflow** manually in GitHub).
2. Wait for the **Build Standalone Debug APK** job to finish (~3–5 minutes).
3. Download the **`osama-the-best-debug-apk`** zip from the workflow **Artifacts** section, extract `app-debug.apk`, and install it directly on any Android phone.

To build locally with Android Studio installed:
```bash
npm run build
npx cap add android   # first time only
npm run cap:sync
npm run cap:android
```
