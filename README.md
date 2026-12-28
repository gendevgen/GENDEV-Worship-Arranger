# GENDEV Worship Arranger

A bilingual (**English & Bahasa Indonesia**) virtual worship arranger workstation inspired by the **Yamaha PSR-S670**.

- **Primary Default Target**: Windows x64 Desktop (`.exe` — NSIS Installer + Portable EXE) via Tauri 2 + Rust.
- **Explicit Companion Target**: Android ARM64 (`.apk` — Release APK + Debug APK) sharing the exact same codebase and arranger core.
- **Live Preview**: Strictly renders the Windows Desktop (`.exe`) workstation layout by default.

## Core Features

- **Play Mode**: Large readable lyrics with anchored chords, active chord highlighting, auto-scroll, section navigation, **Smart ACMP** (`Manual`, `Smart Hold`, `Auto Progression`, `Hybrid`), Intro 1–3, Main A–D, Auto Fill, Break, Ending 1–3, Sync Start/Stop, Tap Tempo, Transpose, Console Mixer, and collapsible 2-octave Virtual Keyboard.
- **Song Library & Smart Chord Editor**: Offline storage (`localStorage` + JSON backup/restore), inline `[G]lyrics`, chords-above-lyrics, ChordPro, and plain lyrics parsing, section detection (`Verse`, `Bait`, `Chorus`, `Reff`, `Bridge`), character-offset chord anchors, and instant transposition.
- **Style & Sound**: 6 built-in worship styles + multi-brand `StyleFormatAdapter` + real binary **Yamaha `.STY` (SFF1/SFF2) parser**, `CASM`/`CSEG`/`Sdec`/`Ctab`/`Ctb2`/`Cntt` decoder, **NTR / NTT / RTR** chord conversion engine, live `.STY` playback, **Style Analyzer & CASM Diagnostics** (Solo/Mute + Chord Conversion Simulator + JSON export), SoundFont `.sf2` preset registry, Audio Output selector, and Web MIDI input.
- **Melody Studio**: Music-theory-based generator for Intro, Interlude, Melody Fill, Bridge Transition, and Ending Melody with interactive Piano Roll editor, Hybrid Intro preview, Unlimited Intro Library, and binary `.mid` export.

## Automated Versioning, Git Tags & Dual Release CI/CD

The single source of truth for the semantic version is `/VERSION` (`1.0.0`).

Every push to `main` or `master` (or manual `workflow_dispatch`) triggers `.github/workflows/release.yml`:

1. **Automatic Versioning & Unique Tag**
   - Reads `/VERSION`, scans existing git tags, increments build number automatically (`v1.0.0-build.001`, `v1.0.0-build.002`, ...), guarantees uniqueness, and pushes the annotated Git tag with `permissions: contents: write` and `concurrency` protection.
2. **Windows x64 Build (Default Target — `windows-latest`)**
   - Builds both **NSIS Installer** (`GENDEV-Worship-Arranger-<tag>-win-x64-setup.exe`) and **Portable EXE** (`GENDEV-Worship-Arranger-<tag>-win-x64-portable.exe`).
   - Generates `.sha256` checksum files for both executables.
3. **Android ARM64 Build (`ubuntu-latest`)**
   - Uses **JDK 21 (Temurin)** via `actions/setup-java@v4`.
   - Uses preinstalled Android SDK at `/usr/local/lib/android/sdk` with official license hashes written and accepted (does **not** use `android-actions/setup-android@v3`).
   - Uses `gradle/actions/setup-gradle@v4` (`gradle-version: '8.7'`) and runs `gradle ... --no-daemon` when `gradlew`/`gradle-wrapper.jar` is absent.
   - Injects Robolectric Maven mirror into `app/build.gradle.kts`.
   - Signs Release APK using GitHub Secrets (`SIGNING_KEYSTORE_BASE64`, `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_PASSWORD`), or safely creates a clearly warned fallback `my-upload-key.jks` + `debug.keystore` when secrets are absent.
   - Outputs both **Release APK** and **Debug APK** with `.sha256` checksums.
4. **GitHub Releases & Artifacts**
   - Uploads every artifact and `.sha256` checksum via `actions/upload-artifact@v4` and publishes them automatically via `softprops/action-gh-release@v2` with auto-generated release notes and commit changes.

### Optional Production Android Signing Secrets

Add these repository secrets in GitHub Settings → Secrets and variables → Actions:
- `SIGNING_KEYSTORE_BASE64`
- `SIGNING_STORE_PASSWORD`
- `SIGNING_KEY_PASSWORD`

## Installation & Verification

- **Windows**: Download `*-win-x64-setup.exe` (installer with English & Indonesian language selector) or run `*-win-x64-portable.exe` directly. Verify with `certutil -hashfile <file.exe> SHA256`.
- **Android**: Download `*-android-arm64-release.apk` (or `*-debug.apk`) and install on Android 8.1+. Connect USB MIDI keyboards via USB OTG cable. Verify with `sha256sum -c <file.apk>.sha256`.

## Documentation

- `docs/COMPETITIVE_RESEARCH.md` — Technical research comparing One Man Band, vArranger 2, StyPlayer, and SFM Style Studio.
- `docs/YAMAHA_COMPATIBILITY_BENCHMARK.md` — Honest compatibility benchmark & Comparative Test Lab guide.
- `docs/ANDROID_ARRANGER_RESEARCH.md` — Android `.STY` arranger analysis (Arranger Keyboard, Sofeh ORG, FluidSynth + Google Oboe/AAudio) and dual-target parity plan.
