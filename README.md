# PyStudio

**A mobile Python IDE for Android.** Write Python in a VS Code–inspired dark editor and run it locally on your phone with real CPython compiled to WebAssembly. The interface is in Persian (RTL); Python code stays in English.

[![Android CI](https://github.com/amirtaha13899/pystudio-android/actions/workflows/android.yml/badge.svg)](https://github.com/amirtaha13899/pystudio-android/actions/workflows/android.yml)

**Download:** [PyStudio v1.0.0 APK](https://github.com/amirtaha13899/pystudio-android/releases/download/v1.0.0/PyStudio-1.0.0.apk)
**Package:** `com.pystudio.ide` · **Android:** 10+ (API 29+) · **Version:** 1.0.0 · **License:** MIT

| Editor and terminal | Files | History | Landscape |
| --- | --- | --- | --- |
| ![Editor and terminal](https://github.com/amirtaha13899/pystudio-android/releases/download/v1.0.0/main.jpg) | ![Files](https://github.com/amirtaha13899/pystudio-android/releases/download/v1.0.0/files.jpg) | ![History](https://github.com/amirtaha13899/pystudio-android/releases/download/v1.0.0/history.jpg) | ![Landscape](https://github.com/amirtaha13899/pystudio-android/releases/download/v1.0.0/landscape.jpg) |

## What it is

PyStudio is a complete, installable Android app. It does not wrap a remote service and it does not simulate Python.

- **Real Python execution:** CPython 3.14.2 (Pyodide 314.0.8, WebAssembly) runs in a dedicated Web Worker. `print()`, expressions, functions, loops, exceptions, f-strings, and standard-library modules such as `math`, `random`, `json`, `collections`, `datetime`, and `re` work offline.
- **No network:** Pyodide, the Python standard library, fonts, editor, and app code are packed into the APK. The manifest requests **no `INTERNET` permission** and no external API is used.
- **Real editor:** CodeMirror 6 with Python parsing, syntax colors, line numbers, autocomplete, copy/paste, undo/redo, find, 4-space auto-indent, and adjustable font size.
- **Terminal:** streamed stdout/stderr, real tracebacks, top-level expression results, Stop for long-running code, Clear, and persistent execution history.
- **Files:** create, open, save, rename, delete, and recent `.py` files stored on the device. A beginner-friendly `main.py` ships on first launch.
- **Persian RTL interface** designed for portrait phones and small screens.

## Features

- **Editor:** keywords purple, strings orange, numbers yellow, functions blue, comments green, variables light cyan, booleans pink. Enter always adds a newline; after `:` it indents 4 spaces. Autocomplete suggestions open while typing and are inserted by tapping (or Tab on a hardware keyboard). Find with `Ctrl/Cmd+F`; undo/redo with `Ctrl/Cmd+Z` / `Ctrl/Cmd+Y`; save with `Ctrl/Cmd+S`; run with `Ctrl/Cmd+Enter`. Font size 12–24 px is remembered.
- **Run and stop:** Run is green when ready and orange while a program runs. Stop terminates the worker and restarts Python, which reliably cancels infinite loops. Each run gets a fresh namespace. Output streams live and is flushed at the end. A loading overlay and disabled Run cover runtime startup.
- **Errors:** real Python tracebacks and `SyntaxError` messages with the file name and line. `input()` is not supported (no stdin terminal) and raises a clear `RuntimeError` instead of hanging.
- **Terminal panel:** collapsible, with status (`آماده • Python 3.14.2`, running, error), Clear, and History. Focusing the editor collapses the terminal to make room for the keyboard; Run opens it again. Output and history survive restarts; Clear affects only current output.
- **Files:** new file names are validated and get `.py` automatically. Save clears the unsaved dot. Switching files auto-saves the current one. Unsaved edits are kept as a draft and restored after the app is killed. Delete asks for confirmation and the last remaining file cannot be deleted. File list shows Persian-calendar modification time and size.
- **Layout:** fixed top bar, editor, terminal, and bottom run bar. Works at 320 px wide, in landscape, and with the keyboard open; the Run button stays visible.

## Install on your phone

1. Open [Releases](https://github.com/amirtaha13899/pystudio-android/releases/latest) on the phone and download `PyStudio-1.0.0.apk`.
2. Allow "Install unknown apps" for the browser or file manager when Android asks.
3. Install and open **PyStudio**.

Or with ADB: `adb install -r PyStudio-1.0.0.apk`.

**Device requirements:** Android 10+, an updated **Android System WebView** (Chromium 112+ recommended for modern WebAssembly features), ~60 MB free storage, ~200 MB free RAM. With an older WebView the app shows an initialization error instead of running code.

## Build from source

**Prerequisites**

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 24.x | Capacitor CLI requires Node 22+; CI uses 24 |
| npm | 11.x | Dependencies are pinned to exact versions in `package.json` |
| JDK | 21 | Required by the Capacitor 8 Android project |
| Gradle | 8.14.3 | Installed on `PATH`; CI installs this version |
| Android SDK | Platform 36, Build-Tools 36.0.0, Platform-Tools | `compileSdk`/`targetSdk` 36 |
| Android Gradle Plugin | 8.13.0 | From the Capacitor 8 template |

Set `JAVA_HOME` and `ANDROID_HOME`, and put `$JAVA_HOME/bin`, Gradle, and SDK `platform-tools` on `PATH`.

```bash
git clone https://github.com/amirtaha13899/pystudio-android.git
cd pystudio-android

npm install --no-audit --no-fund   # includes Pyodide, CodeMirror, Playwright, Capacitor
npm run build                      # copies offline Pyodide runtime, builds dist/
npx cap sync android               # syncs web build and plugins into android/

cd android
gradle assembleDebug               # app/build/outputs/apk/debug/app-debug.apk
gradle testDebugUnitTest           # Android host-side test
```

The Gradle wrapper is not committed. To use it, generate it once with `gradle wrapper --gradle-version 8.14.3`, then run `./gradlew ...`.

**Signed release build.** Signing material is read only from environment variables; `.toolchain/`, keystores, and `*.apk` are git-ignored.

```bash
keytool -genkeypair -v -keystore /secure/path/pystudio-release.jks \
  -alias pystudio -keyalg RSA -keysize 3072 -validity 10000

export PYSTUDIO_KEYSTORE_FILE=/secure/path/pystudio-release.jks
export PYSTUDIO_KEYSTORE_PASSWORD='…'
export PYSTUDIO_KEY_ALIAS='pystudio'
export PYSTUDIO_KEY_PASSWORD='…'

cd android
gradle assembleRelease             # app/build/outputs/apk/release/app-release.apk
```

If `PYSTUDIO_KEYSTORE_FILE` is not set, `assembleRelease` produces an unsigned APK; use `assembleDebug` for a directly installable debug-signed build.

**Pyodide runtime.** `public/pyodide/` is generated and not committed. `npm run build` copies this minimal set from `node_modules/pyodide`: `pyodide.mjs`, `pyodide.asm.mjs`, `pyodide.asm.wasm` (9.6 MB CPython 3.14.2), `python_stdlib.zip` (2.5 MB), and `pyodide-lock.json`. The Pyodide version is pinned in `package.json`.

## Testing

```bash
npm run test:unit      # Vitest, 21 tests
npm run test:e2e       # builds, then Playwright against vite preview (13 tests)
```

`npm run test:e2e` requires Playwright Chromium (`npx playwright install chromium`; on a fresh Linux machine add `--with-deps`).

**Vitest — 21 tests** (`tests/unit/`): file-name validation and `.py` handling, duplicates, Persian names; create/save/open/rename/delete/recent files and last-file protection; draft persistence and clearing on save; terminal and history persistence, trimming and clearing; font-size clamping; corrupted storage recovery and local write failures; Persian number, duration, and byte formatting.

**Playwright — 13 tests** (`tests/e2e/`, 390×844 mobile viewport):

- Real Python runs: `print()`, expressions, variables/functions, `for`, `if/else`, stdlib, fresh namespaces.
- `SyntaxError` and runtime tracebacks with `File "main.py", line 2`.
- Infinite-loop stop, worker restart, and a new run after restart.
- Offline execution after runtime load, with zero external requests.
- Syntax colors for all six token classes, line numbers, auto-indent and nested indentation.
- Undo, redo, find, font size persisted after reload.
- Terminal collapse/expand, preserved output, clear, history, reload persistence, draft restoration.
- New/save/open/rename/delete files, automatic `.py`, invalid and duplicate names, recent files, reload persistence, unsaved-edit handling on switch.
- Layouts at 320/360/390/412 px wide, landscape 844×390, and a keyboard-sized viewport.
- Loading indicator and disabled Run while Pyodide initializes.

**What was verified for v1.0.0:** unit tests 21/21, Playwright 13/13, Android `testDebugUnitTest` 1/1, and an `assembleRelease` build. The final APK was checked with `aapt2` (`com.pystudio.ide`, versionName `1.0.0`, minSdk 29, targetSdk 36, no `INTERNET` permission) and `apksigner` (valid v2 signature, `CN=PyStudio, OU=Mobile, O=PyStudio, C=IR`).

**Not verified:** the build environment had no KVM, Android emulator, or physical device. UI flows were exercised in mobile Chromium and full Python execution was verified there, **not inside an Android WebView on a phone**. Before store publication, install the APK on a real Android 10+ device with WebView 112+ and check: install/open; loading indicator then green Run; sample runs offline in airplane mode; keyboard opens while typing and Run stays visible; copy/paste via long-press; save/new/rename/delete then kill and reopen; rotation keeps content.

## GitHub Actions

Workflow: [`.github/workflows/android.yml`](.github/workflows/android.yml). Triggers: pushes to `main`, pull requests, tags `v*`, and manual `workflow_dispatch` (optional `create_release`).

1. **web-tests:** Node 24, `npm install`, Playwright Chromium, build, Vitest, Playwright.
2. **android:** JDK 21, Gradle 8.14.3, Android SDK 36, `npm install`, build, `npx cap sync android`, `gradle assembleDebug testDebugUnitTest`.
3. If signing secrets exist, `gradle assembleRelease` produces the signed APK; otherwise the debug APK is used.
4. Uploads the APK as the **`pystudio-apk`** artifact (30 days).
5. On a `v*` tag or when `create_release` is enabled, creates or updates a GitHub Release and attaches the APK.

**Optional signing secrets** (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_BASE64` (`base64 -w0 pystudio-release.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Without them CI still produces an installable debug-signed APK. Never commit keys or passwords.

## Architecture

```
index.html                  RTL Persian shell (top bar, editor, terminal, run bar)
src/
  main.js                   App controller: UI state, files, terminal, dialogs, keyboard
  editor.js                 CodeMirror 6 setup, highlight theme, keymap, Python indentation
  python.worker.js          Web Worker: loads Pyodide, streams output, executes code
  runtime.js                Main-thread worker client: status, run, stop/terminate, retry
  storage.js                localStorage-backed file/history/terminal/draft store
  constants.js              Sample code, validation, Persian formatting, limits
  style.css                 Dark VS Code-inspired responsive theme
  icons.js                  Inline SVG icons
scripts/copy-pyodide.mjs    Copies the minimal offline Pyodide runtime
tests/unit/                 Vitest tests
tests/e2e/                  Playwright tests
android/                    Capacitor 8 Android project (Java 21, SDK 36, minSdk 29)
public/favicon.svg
```

Execution flow: `Editor (CodeMirror 6) → Run → main.js → PythonRuntime → postMessage → python.worker.js → Pyodide → stdout/stderr/done → Terminal + History`.

- A fresh `dict` namespace is created per run. Pyodide stdout/stderr callbacks restore newlines for line-buffered output and flush partial final lines; top-level expression values are printed.
- Terminating the worker cancels any running Python loop and a fresh runtime boots automatically. The UI thread never blocks.
- Capacitor's local server serves `index.html` and `/pyodide/*` from the APK at `https://localhost`, mapping `.mjs` to JavaScript and `.wasm` to `application/wasm`.
- Fonts are bundled variable WOFF2 files: Vazirmatn (UI) and JetBrains Mono (code). No network fonts.
- Palette: `#080b12` app, `#0d1117` editor, `#111827` panels; syntax purple `#c586ff`, orange `#ffa657`, yellow `#facc15`, blue `#58a6ff`, green `#6f9f78`, light cyan `#a5d6ff`.

## Why Pyodide?

| Option | Verdict |
| --- | --- |
| **Pyodide 314 (chosen)** | Real CPython 3.14 with a large stdlib, pure WebAssembly, works in Android WebView, bundles cleanly with Capacitor + CodeMirror, runs in a Web Worker. |
| Chaquopy | Real CPython, but adds a Gradle/Python build pipeline and native libraries for little benefit in a single-file mobile IDE. |
| MicroPython / RustPython | Smaller, but not CPython-compatible enough for stdlib examples, tracebacks, f-strings, and Python 3.14 behavior. |
| Remote execution API | Rejected: fails offline and sends user code to a server. |

**Trade-offs:** APK is about 14 MB; first runtime initialization takes roughly 1–3 seconds; no `pip install` UI (bundled stdlib only); modules needing sockets, subprocesses, threads, or native displays are unavailable or limited in WebAssembly; `input()` is unsupported; memory-heavy programs are limited by WebView memory.

## Privacy and security

- Files, settings, drafts, terminal output, and history live in private WebView `localStorage` under `pystudio:data:v1`. No accounts, analytics, ads, trackers, or remote APIs. Uninstalling or clearing app storage removes the data; there is no cloud sync.
- The release APK requests no network permission; the only permission is AndroidX's internal `com.pystudio.ide.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`.
- Signing keys stay outside the repository (environment variables for local builds, Actions secrets for CI). The original release keystore for v1.0.0 was generated outside the repo and is not included; configure your own key before publishing updates. If a key is exposed, rotate it and publish a new release.

## Limitations and roadmap

Single-file scripts only (no importing other saved PyStudio files); no package manager, debugger, formatter, `input()`, or share/export sheet; terminal is plain text with simple color classes, not an ANSI/VT100 emulator; file list is ordered by most recently opened. Roadmap ideas: multi-file imports, installing local wheels, share-sheet export, line/column status, additional themes.

## Tech stack

- Runtime: Pyodide 314.0.8 (CPython 3.14.2), Capacitor 8.7.2, `@capacitor/android` 8.7.2, `@capacitor/keyboard` 8.0.7.
- Editor: `@codemirror/view` 6.44.5, `state` 6.7.6, `commands` 6.11.2, `language` 6.13.1, `lang-python` 6.2.1, `search` 6.7.3, `autocomplete` 6.20.4, `@lezer/highlight` 1.2.5.
- Fonts: `@fontsource-variable/vazirmatn` 6.0.0, `@fontsource-variable/jetbrains-mono` 6.0.0.
- Dev: Vite 7.3.8, Vitest 3.2.7, Playwright 1.66.1, `@capacitor/cli` 8.7.2.
- Android: Gradle 8.14.3, AGP 8.13.0, `compileSdk`/`targetSdk` 36, `minSdk` 29, versionCode 1, versionName `1.0.0`, Java 21; AppCompat 1.7.1, Core 1.17.0, WebKit 1.14.0, SplashScreen 1.2.0, CoordinatorLayout 1.3.0, Fragment 1.8.9, JUnit 4.13.2, AndroidX Test JUnit 1.3.0, Espresso 3.7.0.

## License

[MIT](LICENSE) © 2026 PyStudio contributors
