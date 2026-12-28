# Yamaha Style Compatibility Benchmark & Test Lab

This benchmark tracks **verified** capabilities vs. **pending real-hardware fixture checks** for GENDEV Worship Arranger against Yamaha PSR-S670 reference behavior and competitor arrangers (One Man Band, vArranger 2, StyPlayer).

> **Honesty Policy**: No test against a physical Yamaha PSR-S670 or proprietary `.STY` library is claimed as "Passed" until executed with real user-supplied `.STY` fixture files and compared event-by-event.

## 1. Benchmark Matrix (Test Protocol)

| # | Test Dimension | Method | GENDEV Status (Current Build) | Yamaha PSR-S670 Reference | One Man Band / vArranger 2 |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | `.STY` File Loading (`MThd`/`MTrk`) | Parse real SMF Format 0 header, TPQ (480 / 1920), tracks | Implemented (binary DataView parser) | Native | Supported |
| 2 | SFF1 / SFF2 Detection | Detect meta markers `SFF1`, `SFF2`, `SInt`, `Ctb2` | Implemented | Native (SFF2/GE) | Supported (vArranger 2 SFF1+2) |
| 3 | Section Marker Extraction | Split events into `Intro A–C`, `Main A–D`, `Fill In`, `Break`, `Ending A–C` | Implemented | Native | Supported |
| 4 | CASM / CSEG / Sdec / Ctab / Ctb2 Parsing | Decode channel mapping, Source Root/Chord, NTR, NTT, RTR, High Key, Note Limit | Implemented (SFF1 `Ctab` + SFF2 `Ctb2` + `Cntt` bass flag) | Native | Supported |
| 5 | Real-Time Chord Recognition | Single Finger, Fingered, Fingered On Bass, 30+ qualities + slash chords | Implemented | Native | Supported |
| 6 | NTR / NTT / RTR Chord Conversion | Per-track conversion honoring Source Root/Chord, Root Fixed vs Transposed, Bass On, Note Limits | Implemented (`chordConversion.ts`) | Native | Supported |
| 7 | Drum Playback (`Root Fixed` Ch 9/10) | Drums never transpose; GM perc mapping (kick/snare/rim/hats/toms/crashes/ride) | Implemented (Web Audio GM drum kit) | Native MegaVoice/Kit | Supported |
| 8 | Bass Transposition & Range Folding | Bass tracks follow slash bass when `NTT Bass` enabled, folded into Low/High Note Limit | Implemented | Native | Supported |
| 9 | Intro → Main A Transition | Intro plays once then auto-advances at exact bar boundary | Implemented (lookahead scheduler) | Native | Supported |
| 10 | Auto Fill & Break Transitions | Fill plays 1 bar and lands on target Main; Break preserves bar clock | Implemented | Native | Supported |
| 11 | Ending Playback & Stop | Ending plays full bar length then cleanly stops transport | Implemented | Native | Supported |
| 12 | Tempo Changes & Time Signature | Live BPM scaling preserving tick ratio in 4/4 and 6/8 | Implemented | Native | Supported |
| 13 | SoundFont `.sf2` / MegaVoice Realism | Authentic acoustic instrument timbre & articulation switches | **Pending Native FluidSynth** (browser uses Web Audio polyphonic synth + GM drum kit) | Native XG/SuperArticulation | vArranger 2 SF2/VSTi |
| 14 | Real PSR-S670 `.STY` Side-by-Side Diff | Run same `.STY` fixture through PSR-S670, OMB, vArranger 2, and GENDEV | **Pending User `.STY` Fixture Upload** | Hardware baseline | Reference comparison |

## 2. How to Run the Built-in Comparative Test Lab

1. Open **Style & Sound → Import Yamaha .STY** and upload any real PSR-S670 `.STY` (SFF1 or SFF2) file.
2. Open the **Style Analyzer & CASM Diagnostics** drawer for that imported style.
3. Inspect:
   - Detected **SFF version**, **TPQ**, **Tempo**, **Time Signature**, and **CASM chunks** (`CSEG`, `Sdec`, `Ctab`, `Ctb2`, `Cntt`).
   - Per-channel table showing **Track Role** (Drums / Bass / Chord / Pad / Phrase), **GM Program**, **Note Count**, **Source Root/Chord**, **NTR**, **NTT**, **RTR**, **High Key**, and **Note Limits**.
   - **Live Chord Conversion Simulator**: change target chord (`C → G → Am → F → G/B`) and inspect exact input MIDI pitch vs. converted output MIDI pitch per channel.
   - **Channel Solo / Mute** and live **Play Imported Style** audition to confirm musical balance and rhythm timing.
4. Click **Export Diagnostic Report (JSON)** to record findings for side-by-side comparison against Yamaha PSR-S670 or vArranger 2.

## 3. Known Limitations (Honest Assessment)

- **Audio Engine**: Browser Web Audio synthesizer approximates GM instruments (Piano, EP, Guitar, Bass, Strings, Pad, Brass, Organ, Flute, Bells, GM Drums) without sampling Yamaha MegaVoices or velocity-switched guitar slides.
- **SFF2 Guitar Mode (`NTR = Guitar`)**: Uses a clean string-range chord-voicing fallback rather than Yamaha's proprietary fretboard fingering lookup table.
- **SysEx & DSP Effects**: Style-embedded Yamaha XG SysEx EQ/reverb parameters are logged in diagnostics for visibility and not fully emulated in Web Audio.
