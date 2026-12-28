# Indian Railways: The Ultimate Journey: build the APK (Android) and EXE (Windows)

## Platform stopping guide

Press **G** or tap the rail icon in the upper right to show or hide the guide. The game remembers this setting. Scroll the coach strip from the front of the train and select a vehicle to check its position, class and length.

- **Yellow** means approach with caution. The HUD shows current speed and an advisory speed in km/h. Obey the signal even if the platform is clear.
- **Green** marks alignment. Hold the train still for 0.45 seconds to register a stop. Stay stopped until the dwell finishes and the starter clears.
- **Red** warns of an overshoot, alignment problem or short platform. A short platform allows an operational halt without boarding or accuracy points.

The default error bands are 0.5 m for Perfect, 1.5 m for Good and 3 m for Acceptable. Boarding also requires the entire train and its passenger doors to be alongside the assigned platform.

### Route and service configuration

The defaults live in [stopping.js](www/js/game/stopping.js). Pass overrides in the session's `stopping` option. A station or service may use `stopConvention` of `centre` or `end`. To designate exact targets, put `stopMarkers` on the station, most specific first. The first matching entry wins, subject to the available platform space.

```js
// Example for a station spanning track coordinates 1000 to 1640 metres
stopMarkers: [
  { dir: 1, coaches: 4, s: 1380 },
  { dir: -1, maxLength: 120, s: 1260 },
  { service: '12951', coach: 'H1', s: 1550 }
]
```

`s` is metres along the game track, measured from the start of the route. It locates the leading end unless a coach code is supplied, in which case it locates that coach's centre. Direction follows increasing or decreasing track coordinates. Backing up to correct a stop keeps the same target.

## Quick Start (Zero-Command Windows Launchers)

- **Double-click `Play Indian Railways.bat`** (runs [`scripts/launch.mjs`](scripts/launch.mjs)): automatically installs dependencies if needed, picks a free local port (starting at `http://localhost:8080`), starts the local server, and opens the simulator in your browser.
- **Double-click `Test Indian Railways.bat`** (runs `node scripts/test-network.mjs`): runs automated verification across the 150-station India rail graph, multi-leg Journey Planner, dispatcher safety audits, bilingual announcements, and 3D major station builds.
- **Live Browser Preview**: When running via the local dev server, open `http://localhost:8080/`.

The game runs fully offline from the `www/` folder: three.js and all fonts are bundled, and it needs no internet. The same folder is wrapped two ways:

- **Windows EXE:** Electron, configured in `electron/main.cjs` and `package.json` → `build`
- **Android APK:** Capacitor, configured in `capacitor.config.json` and `scripts/android-setup.cjs`

## What you need

| For | Install |
|---|---|
| Everything | **Node.js 22 or newer**, from nodejs.org (LTS). Capacitor 8 requires 22+. |
| Windows EXE | A Windows PC. Nothing else is needed; Electron downloads itself. |
| Android APK | **Android Studio 2025.2.1 or newer**. Its installer adds the Android SDK and Java; no separate JDK is needed. |

## 1. First time: install the build tools

Open a terminal (on Windows: PowerShell or Command Prompt) **inside this folder**:

```
npm install
```

Try the game in your browser: `npm run serve`, then open http://localhost:8080
Try it as a desktop app: `npm start`

## 2. Build the Windows EXE

```
npm run exe
```

The results land in the `release/` folder:
- `IndianRailways-Setup-1.0.0.exe`: an installer with a desktop shortcut.
- `IndianRailways-Portable-1.0.0.exe`: a single file that runs without installing.

If you only want the portable file, run `npm run exe:portable`.

The EXE is not code-signed. Windows SmartScreen may show "Windows protected your PC": click **More info**, then **Run anyway**.

In the game: **F11** toggles full screen, and **F2** shows the performance monitor.

## 3. Build the Android APK

First time only (creates the `android/` project, then sets landscape, full screen and keep-screen-on, and the app icons):

```
npm run android:init
```

Then build the APK whenever you want one:

```
npm run apk
```

The APK appears at `android/app/build/outputs/apk/debug/app-debug.apk`.
1. Copy it to your phone.
2. Open it, and allow "install unknown apps" when asked.

The first build downloads Gradle and takes a few minutes.

**Alternative: build with Android Studio**
1. Run `npm run android:open`.
2. In Android Studio choose **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.

**Signed release (Play Store or sharing)**
1. Run `npm run android:open`.
2. In Android Studio choose **Build → Generate Signed App Bundle / APK…**.
3. Create a keystore and **keep it safe**: you need the same one for every update.

## Changing the game later

- Game files are in `www/` (`www/js/...`). After editing them:
  - **APK:** run `npm run apk` again; it copies `www/` into the Android project first.
  - **EXE:** run `npm run exe` again.
- **Dev build** (everything unlocked, separate save slot): run `npm run dev-build` before building. Run `npm run public-build` to switch back.
- **Version number:** change `"version"` in `package.json` (EXE). For Android, change `versionCode` and `versionName` in `android/app/build.gradle`.

## Notes

- **Requirements:** WebGL 2 and an Android System WebView from the last few years. Android 7.0 (API 24) or newer.
- **Phones and tablets:** the game auto-detects them and picks the Low, Medium or Mobile graphics preset. Settings → Graphics and Settings → Railway traffic can lower the load further on weak devices.
- **Saves:** stored inside each app (EXE and APK separately). Saves from the browser version don't carry over.
- **OpenStreetMap import:** Settings → Real map data works offline with a file you have downloaded. Only the openstreetmap.org export page itself needs internet.
- **Building the EXE on macOS or Linux:** this needs Wine. Building on Windows is simplest.

## Troubleshooting

| Problem | Fix |
|---|---|
| `SDK location not found` | Open the `android` folder once in Android Studio (`npm run android:open`) and let it finish syncing. It writes `android/local.properties`. |
| `JAVA_HOME is not set` / wrong Java | Use Android Studio's bundled Java: set `JAVA_HOME` to `C:\Program Files\Android\Android Studio\jbr` (Windows) or `/Applications/Android Studio.app/Contents/jbr/Contents/Home` (Mac). Or build from inside Android Studio. |
| `npx cap add android` says android exists | It's already initialised. Just run `npm run apk`. |
| Black screen on an old phone | Update **Android System WebView** and **Chrome** from the Play Store. |
| Low frame rate | Choose the **Mobile performance** or **Low** preset, and set Railway traffic to Low. |

## Folder layout

```
www/                 the game (index.html, js/, vendor/three/, fonts/, icon.png)
electron/main.cjs    Windows/desktop wrapper (serves www/ offline via app://)
capacitor.config.json  Android wrapper settings (app id com.sonam.indianrailways)
scripts/             android-setup, build-apk, set-dev helpers
assets/              icon and splash sources for Android (used by @capacitor/assets)
build/               icon.png / icon.ico for the EXE
```

three.js is MIT-licensed (`www/vendor/three/LICENSE`). The picture on High and Ultra also uses postprocessing (Zlib, `www/vendor/postprocessing/LICENSE.md`) and N8AO (CC0 1.0, `www/vendor/n8ao/LICENSE`). The fonts are Barlow, Barlow Condensed, Noto Sans Devanagari and Noto Sans Gurmukhi, under the SIL Open Font License (`www/fonts/OFL-LICENSE.txt`).
