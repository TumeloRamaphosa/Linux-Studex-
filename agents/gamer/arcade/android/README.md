# Studex Arcade — Android (offline WebView)

Minimal Gradle wrapper that bundles the static Studex Arcade hub and games under `app/src/main/assets/www/` for fully offline play.

## Prerequisites

- Android SDK (API 34+) with `ANDROID_HOME` set
- JDK 17+
- Android SDK Build-Tools and Platform-Tools on `PATH`

This cloud agent image ships Java only; a debug APK was **not** built here because `ANDROID_HOME` / the Android SDK are not installed.

## Sync web assets

From this directory:

```bash
./sync-assets.sh
```

Copies everything needed from `../` (hub + `games/` + shared assets) into `app/src/main/assets/www/`.

## Build debug APK

```bash
./sync-assets.sh
./gradlew assembleDebug
```

Output: `app/build/outputs/apk/debug/app-debug.apk`

Install on a device (USB debugging):

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The app loads `file:///android_asset/www/index.html` in a WebView with JavaScript and DOM storage enabled. No Play Store signing is configured.

## Package id

`com.studex.arcade` — debug-only wrapper for local / sideload use.