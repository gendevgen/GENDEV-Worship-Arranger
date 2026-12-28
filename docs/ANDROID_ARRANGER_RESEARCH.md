# Android Arranger & `.STY` Architecture Research (Dual EXE + APK Plan)

This document details how existing Android arranger and `.STY` apps work, and how **GENDEV Worship Arranger** achieves **feature parity between Windows `.exe` (primary default) and Android `.apk`** from a single Tauri 2 + Rust + TypeScript codebase.

## 1. How Existing Android Arranger & `.STY` Apps Work

| App / Stack | Style Format Approach | Audio Engine | MIDI Connectivity | Key Lessons for GENDEV APK |
| :--- | :--- | :--- | :--- | :--- |
| **Arranger Keyboard (Android)** | Loads Yamaha `.STY` directly with real-time split-keyboard accompaniment and track mixer | Embedded native synthesizer | USB OTG MIDI keyboard input | Direct `.STY` playback + split ACMP zone works well on tablets/phones when audio thread is separated from UI |
| **Sofeh ORG Series (ORG 24 / 2025)** | Native `.SET` packs; users convert/import Yamaha styles via companion tools | Ultra-low-latency native C++ audio pipeline (OpenSL ES / Oboe) | **USB OTG + Bluetooth MIDI (BLE)** with velocity, pitch bend, modulation | Landscape-first performance layout with instant variation buttons and touch-friendly chord strip is critical for live worship |
| **FluidSynth + Google Oboe** | Pure sound synthesis engine driven by parsed MIDI events | **AAudio (Android 8.1+ / API 27+)** via **Oboe** with OpenSL ES fallback, `SharingMode::Exclusive`, `PerformanceMode::LowLatency`, 2×128–256 frame buffers | Android `MidiManager` (native USB & BLE MIDI) forwarded via lock-free ring buffer | Best open-source path for true `.sf2`/`.sf3` realism without JNI GC pauses on the audio callback |

## 2. GENDEV Dual-Target Architecture (Windows `.exe` Default + Android `.apk`)

Both **Windows `.exe`** and **Android `.apk`** share **100% of the same frontend (`dist/`) and core arranger logic** (Play Mode, Song Library, Smart Lyrics & Chord Editor, Style & Sound, full Yamaha `.STY` SFF1/SFF2 binary parser, CASM/CSEG/Sdec/Ctab/Ctb2 decoder, NTR/NTT/RTR chord conversion engine, Melody Studio, and EN/ID bilingual UI):

```text
Shared Core (TypeScript + Future Rust Shared Crate)
├── Yamaha .STY Binary Parser (MThd/MTrk/CASM/CSEG/Sdec/Ctab/Ctb2/Cntt)
├── Chord Recognition (Single Finger, Fingered, Fingered On Bass, 30+ types)
├── Chord Conversion Engine (NTR, NTT, RTR, Source Root/Chord, Note Limits)
├── Smart ACMP Scheduler (Manual, Smart Hold, Auto Progression, Hybrid)
├── Smart Lyrics & Chord Anchor Editor (EN/ID, ChordPro, Transpose)
└── Melody Studio (Intro/Interlude/Fill/Bridge/Ending + .mid Export)
         │
         ├──► Windows 11/10 (.exe — Primary Default Target)
         │      • Tauri 2 Desktop (WebView2)
         │      • Native Rust Audio Target: FluidSynth + WASAPI / ASIO
         │      • Target Spec: Intel Celeron N4020, 4 GB RAM, offline SQLite
         │
         └──► Android 8.1+ (.apk — Companion Release Target)
                • Tauri 2 Mobile (same UI & engine bundle via mobile_entry_point)
                • Native Audio Target: FluidSynth + Google Oboe (AAudio / OpenSL ES)
                • MIDI Bridge: Android MidiManager (USB OTG & BLE MIDI)
                • File Storage: Scoped Storage / SAF picker for .STY & .SF2 files
                • Safeguards: AudioFocus pause/allNotesOff & 64–96 voice thermal cap
```

## 3. Practical Genius Optimizations for the Android APK

1. **Zero Feature Drift**: Every new Yamaha `.STY` rule, worship song feature, chord quality, or Melody Studio improvement written once immediately ships to **both** `.exe` and `.apk`.
2. **Android Low-Latency Audio Pipeline (Future Native Plugin Phase)**:
   - Configure Oboe with `PerformanceMode::LowLatency`, `SharingMode::Exclusive`, and device-native sample rate (`48000 Hz`).
   - Cap mobile polyphony at `64–96` voices to prevent thermal throttling during long worship sets.
   - Use a lock-free FIFO queue between the arranger MIDI scheduler and the FluidSynth render thread (never allocate or call JNI inside the audio callback).
3. **USB OTG + Bluetooth MIDI Plug-and-Play**:
   - Declare `android.hardware.usb.host` and `android.software.midi` in the generated Android manifest after `tauri android init`.
   - Route incoming `MidiManager` note/CC messages directly to the same `midiEngine` interface used by Web MIDI on desktop.
4. **Offline Worship Reliability**:
   - Songs, `.STY` metadata, Melody Studio variations, and EN/ID preferences stay fully offline.
   - Landscape tablet layout mirrors the Windows `.exe` PSR-S670 workstation 1-to-1; phone users can swipe sections cleanly while keeping large chord-over-lyric readability.
5. **Dual GitHub Release Artifacts**:
   - Pushing a git tag (`v1.0.0`, `v1.1.0`, etc.) triggers `.github/workflows/release.yml`, producing **both** the Windows NSIS `.exe` installer and the Android `.apk` inside a single GitHub Release page.
