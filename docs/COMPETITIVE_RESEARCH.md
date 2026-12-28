# Competitive Research — Software Arranger & Yamaha Style Tools

This document summarizes technical research into established Yamaha Style playback and editing software to guide the original engineering of **GENDEV Worship Arranger**. No proprietary source code, assets, or protected algorithms are copied.

## 1. Reference Software Comparison Matrix

| Software | Primary Role | Yamaha Formats | Chord Recognition | Arranger Sections | Audio Engine & Routing | Key Strengths | Observed Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **One Man Band** (`1manband.nl`) | Virtual arranger & Style Maker | Standard Yamaha `.STY` (SFF1 focus; broad PSR/DGX/Tyros library) | Single Finger, Full Fingered (34+ types + slash inversions), Free Form, Full Keyboard + Chord Fixation pedal, MIDI Guitar/Accordion/Pedal modes | Intro, Main A/B/C/D, Fill, Break, Ending; glitch-free seamless live style switching | MIDI Out / Windows soft synth routing; track voice & FX editing | Mature Style Maker & MIDI-to-Style converter; low resource footprint; clear live workflow | Legacy UI; does not natively host modern low-latency SF2/DSP workstations out of the box |
| **vArranger 2** (`varranger.com`) | Multi-brand live software arranger | **Yamaha SFF1 & SFF2 (GE)**, Korg PA, Ketron SD/XD/X, Roland, Technics | Split/Full Keyboard, Fingered, Single Finger, Guitar/Accordion MIDI modes | Full Intro 1–3, Main A–D, Fill, Break, Ending 1–3, Song Chord Sequencing | Built-in synth with **SF2/SFZ SoundFonts**, up to **16 VSTi**, ASIO/WASAPI/DirectSound | Benchmark **multi-brand style architecture**; real-time NTR/NTT chord fidelity; robust MIDI routing | Commercial closed-source; Windows-only; steep cost and complex configuration for worship operators |
| **StyPlayer** (`styplayer.com`) | Live Windows arranger player | Yamaha `.STY`/`.PRS` & Roland styles | Fingered & Fingered On Bass | Intro, Main, Fill, Break, Ending, **One Touch Setting (OTS)**, Registrations | Built-in low-latency **ASIO** engine with optional **SoundFont** support & reverb | Live-friendly workflow; **MIDI Learn** for knobs/faders/split/SysEx; MP3 live recording | Focused on playback/registrations rather than deep CASM inspection or worship lyrics/chord anchoring |
| **SFM Style Studio** (`styleformusician.com`) | Specialized Yamaha `.STY` editor | Yamaha `.STY` (SFF1/SFF2) + `.sfmstyle` project format | Hardware-oriented chord preview through connected Yamaha keyboard | Full section editing (Intro, Main, Fill, Break, Ending) | Hardware MIDI/USB pass-through auditioning to Yamaha arranger | Clean **Piano Roll**, **CASM parameter control**, Drum Setup, and real-time mixer per track | Designed as a style production editor rather than a live church worship performance console |

## 2. Core Architectural Takeaways for GENDEV

1. **Multi-Brand Style Abstraction (`StyleFormatAdapter`)** — Following vArranger's modular separation, GENDEV keeps format-specific parsing (`YamahaStyleAdapter`, future `RolandStyleAdapter` / `KorgStyleAdapter`) strictly decoupled from the universal playback scheduler and internal `ParsedStyleModel`.
2. **Real Binary Event Extraction + CASM Decoding** — Instead of playing `.STY` files as raw SMF Format 0 MIDI, GENDEV extracts actual MIDI events (`Note On/Off`, `Program Change`, `Control Change`, `Pitch Bend`, `Tempo`, `Time Signature`) bucketed by section marker (`Intro A–C`, `Main A–D`, `Fill In`, `Break`, `Ending A–C`), paired with decoded `CASM → CSEG → Sdec + Ctab/Ctb2/Cntt` channel rules.
3. **True Chord Conversion (NTR / NTT / RTR)** — Applying uniform MIDI transposition destroys musicality. GENDEV implements per-channel transposition rules:
   - **NTR**: `Root Fixed` (drums/percussion stay untouched), `Root Transposed` (shift relative to `Source Root`), and `Guitar` (fretboard-constrained voicing).
   - **NTT**: `Bypass`, `Melody`, `Chord`, `Melodic Minor`, `Harmonic Minor`, `Dorian`, plus `Bass On` slash-chord inversion support.
   - **RTR**: `Retrigger`, `Stop`, `Pitch Shift`, `Retrigger to Root`, `Pitch Shift to Root`.
   - **Note Limit (Low/High)** & **High Key** octave folding so bass and accompaniment parts stay inside natural instrument ranges.
4. **Worship-First Live UX & Diagnostics** — Inspired by One Man Band and SFM Style Studio, GENDEV embeds a built-in **Style Analyzer & CASM Diagnostics** view (per-channel event counts, voice program/bank, solo/mute audition, live CASM rule inspector, and honest warnings) alongside live lyrics, anchored chords, Smart ACMP Hybrid mode, and bilingual EN/ID UI.

## 3. Honest Platform Scope (Web Preview vs. Native Windows Desktop)

- **Implemented & Executable Now (Web Workstation)**: Complete `StyleFormatAdapter`, binary `.STY` parser (`MThd`/`MTrk`/`CASM`/`CSEG`/`Sdec`/`Ctab`/`Ctb2`/`Cntt`), full MIDI event extraction per section, NTR/NTT/RTR + Note Limit chord conversion engine, **live Web Audio playback of imported `.STY` files**, interactive per-channel Diagnostics/Solo player, real Web MIDI API input, and offline persistence.
- **Target Native Windows Desktop Enhancements (Tauri 2 + Rust + FluidSynth)**: Low-latency WASAPI/ASIO output, native `.sf2` sample synthesis via FluidSynth (replacing Web Audio synthesis), multi-core background parsing, SQLite library storage, and `.exe` installer targeting Intel Celeron N4020 / 4 GB RAM / Windows 11.
