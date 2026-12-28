import {
  AccompStep,
  ArrangerSectionId,
  AudioSettings,
  BassStep,
  DrumInstrument,
  MelodyInstrument,
  MelodyVariation,
  WorshipStyle,
} from '../types/music';
import { chordToMidiNotes } from './chordEngine';
import { convertStyleNote } from './chordConversion';
import { createDefaultCasmRule, ParsedStyleModel } from './styleAdapter';
import {
  findSf2Zone,
  getDecodedSf2Buffer,
  LoadedSf2Bank,
} from './sf2Engine';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Map General MIDI drum note numbers (Yamaha Ch 9/10) to synthesized worship drum kit voices */
function mapGmDrumNote(midiNote: number): DrumInstrument {
  if (midiNote === 35 || midiNote === 36) return 'kick';
  if (midiNote === 37) return 'rim';
  if (midiNote === 38 || midiNote === 40 || midiNote === 39) return 'snare';
  if (midiNote === 42 || midiNote === 44) return 'hat_c';
  if (midiNote === 46) return 'hat_o';
  if (midiNote === 41 || midiNote === 43 || midiNote === 45) return 'tom_l';
  if (midiNote === 47 || midiNote === 48 || midiNote === 50) return 'tom_h';
  if (midiNote === 49 || midiNote === 52 || midiNote === 55 || midiNote === 57) return 'crash';
  if (midiNote === 51 || midiNote === 53 || midiNote === 59) return 'ride';
  return 'hat_c';
}

/** Map GM Program Number (0..127) to best Web Audio synthesis instrument */
function mapGmProgramToSynth(program: number): MelodyInstrument {
  if (program >= 24 && program <= 31) return 'Acoustic Guitar';
  if (program >= 4 && program <= 7) return 'Electric Piano';
  if (program >= 40 && program <= 51) return 'Strings';
  if (program >= 88 && program <= 95) return 'Pad';
  if (program >= 72 && program <= 79) return 'Flute';
  if (program >= 8 && program <= 15) return 'Bells';
  return 'Piano';
}

export interface TransportTickSnapshot {
  isPlaying: boolean;
  section: ArrangerSectionId;
  queuedSection: ArrangerSectionId | null;
  bar: number;
  beat: number;
  beatsPerBar: number;
  step: number;
  activeChord: string;
  queuedChord: string | null;
}

/**
 * Real-time Web Audio worship synthesizer and lookahead arranger clock.
 * Runs off AudioContext.currentTime so rhythm stays tight and immune to UI render pauses.
 * Supports BOTH built-in worship styles AND real imported Yamaha .STY files via NTR/NTT/RTR conversion.
 */
class WorshipAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private drumGain: GainNode | null = null;
  private bassGain: GainNode | null = null;
  private accompGain: GainNode | null = null;
  private melodyGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSendGain: GainNode | null = null;
  private chorusSendGain: GainNode | null = null;
  private chorusDelay: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private meterBufL = new Float32Array(256);
  private meterBufR = new Float32Array(256);

  private activeLiveVoices = new Map<number, { stop: () => void }>();
  private liveVoice: MelodyInstrument = 'Piano';
  private activeSf2Bank: LoadedSf2Bank | null = null;
  private activeSf2PresetIndex: number | null = null;

  // Scheduler state
  private timerId: number | null = null;
  private isPlaying = false;
  private nextStepTime = 0;
  private currentStep = 0;
  private totalBarsPlayed = 0;
  private sectionBarCounter = 0;
  private tempo = 72;
  private transpose = 0;
  private acmpOn = true;
  private autoFill = true;
  private style: WorshipStyle | null = null;
  private activeSection: ArrangerSectionId = 'mainA';
  private queuedSection: ArrangerSectionId | null = null;
  private activeChord = 'C';
  private queuedChord: string | null = null;
  private mutedChannels = new Set<number>();
  private soloChannel: number | null = null;

  private onTick: ((snap: TransportTickSnapshot) => void) | null = null;
  private onSectionComplete: ((section: ArrangerSectionId) => ArrangerSectionId | 'stop' | null) | null = null;
  private onChordBoundary: ((type: 'beat' | 'bar', bar: number, beat: number) => void) | null = null;

  private previewTimerIds: number[] = [];

  public isInitialized(): boolean {
    return this.ctx !== null;
  }

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.drumGain = this.ctx.createGain();
      this.bassGain = this.ctx.createGain();
      this.accompGain = this.ctx.createGain();
      this.melodyGain = this.ctx.createGain();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(this.ctx, 2.4, 2.6);
      this.reverbSendGain = this.ctx.createGain();
      this.reverbSendGain.gain.value = 0.34;

      this.chorusDelay = this.ctx.createDelay(0.08);
      this.chorusDelay.delayTime.value = 0.018;
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.65;
      lfoGain.gain.value = 0.004;
      lfo.connect(lfoGain);
      lfoGain.connect(this.chorusDelay.delayTime);
      lfo.start();
      this.chorusSendGain = this.ctx.createGain();
      this.chorusSendGain.gain.value = 0.22;

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);

      this.drumGain.connect(this.masterGain);
      this.bassGain.connect(this.masterGain);
      this.accompGain.connect(this.masterGain);
      this.melodyGain.connect(this.masterGain);

      this.accompGain.connect(this.reverbSendGain);
      this.melodyGain.connect(this.reverbSendGain);
      this.reverbSendGain.connect(this.reverbNode);
      this.reverbNode.connect(this.masterGain);

      this.accompGain.connect(this.chorusSendGain);
      this.melodyGain.connect(this.chorusSendGain);
      this.chorusSendGain.connect(this.chorusDelay);
      this.chorusDelay.connect(this.masterGain);

      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      // Real stereo output metering via ChannelSplitterNode + dual AnalyserNodes
      const splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = 256;
      this.analyserR.fftSize = 256;
      this.analyserL.smoothingTimeConstant = 0.72;
      this.analyserR.smoothingTimeConstant = 0.72;
      this.meterBufL = new Float32Array(this.analyserL.fftSize);
      this.meterBufR = new Float32Array(this.analyserR.fftSize);
      compressor.connect(splitter);
      splitter.connect(this.analyserL, 0);
      splitter.connect(this.analyserR, 1);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public async setOutputDevice(deviceId: string): Promise<boolean> {
    if (!this.ctx) await this.ensureContext();
    const ctxWithSink = this.ctx as unknown as { setSinkId?: (id: string) => Promise<void> };
    if (typeof ctxWithSink.setSinkId === 'function') {
      try {
        await ctxWithSink.setSinkId(deviceId);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public applySettings(settings: AudioSettings): void {
    if (!this.ctx || !this.masterGain || !this.drumGain || !this.bassGain || !this.accompGain || !this.melodyGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(settings.masterVolume, now, 0.02);
    this.drumGain.gain.setTargetAtTime(settings.drumVolume, now, 0.02);
    this.bassGain.gain.setTargetAtTime(settings.bassVolume, now, 0.02);
    this.accompGain.gain.setTargetAtTime(settings.accompVolume, now, 0.02);
    this.melodyGain.gain.setTargetAtTime(settings.melodyVolume, now, 0.02);
    this.reverbSendGain?.gain.setTargetAtTime(settings.reverbSend * 0.65, now, 0.03);
    this.chorusSendGain?.gain.setTargetAtTime(settings.chorusSend * 0.55, now, 0.03);
  }

  public bindCallbacks(opts: {
    onTick: (snap: TransportTickSnapshot) => void;
    onSectionComplete: (section: ArrangerSectionId) => ArrangerSectionId | 'stop' | null;
    onChordBoundary: (type: 'beat' | 'bar', bar: number, beat: number) => void;
  }): void {
    this.onTick = opts.onTick;
    this.onSectionComplete = opts.onSectionComplete;
    this.onChordBoundary = opts.onChordBoundary;
  }

  public setStyle(style: WorshipStyle): void {
    this.style = style;
  }

  public setTempo(bpm: number): void {
    this.tempo = Math.max(40, Math.min(220, bpm));
  }

  public setTranspose(semitones: number): void {
    this.transpose = Math.max(-12, Math.min(12, semitones));
  }

  public setAcmpOn(on: boolean): void {
    this.acmpOn = on;
  }

  public setAutoFill(on: boolean): void {
    this.autoFill = on;
  }

  public setChordImmediate(symbol: string): void {
    this.activeChord = symbol;
    this.queuedChord = null;
  }

  public queueChord(symbol: string): void {
    this.queuedChord = symbol;
  }

  public setChannelMuteState(muted: Set<number>, solo: number | null): void {
    this.mutedChannels = new Set(muted);
    this.soloChannel = solo;
  }

  public queueSection(section: ArrangerSectionId): void {
    if (!this.isPlaying) {
      this.activeSection = section;
      this.queuedSection = null;
      return;
    }
    if (section === 'break' || section === 'fill') {
      this.activeSection = section;
      this.sectionBarCounter = 0;
      this.queuedSection = null;
      return;
    }
    if (this.autoFill && section.startsWith('main') && this.activeSection.startsWith('main') && section !== this.activeSection) {
      this.queuedSection = section;
      this.activeSection = 'fill';
      this.sectionBarCounter = 0;
    } else {
      this.queuedSection = section;
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public setLiveVoice(voice: MelodyInstrument): void {
    this.liveVoice = voice;
  }

  public setActiveSf2Preset(bank: LoadedSf2Bank | null, presetIndex: number | null): void {
    this.activeSf2Bank = bank;
    this.activeSf2PresetIndex = presetIndex;
  }

  public getActiveSf2Info(): { bankName: string; presetName: string } | null {
    if (!this.activeSf2Bank || this.activeSf2PresetIndex === null) return null;
    const p = this.activeSf2Bank.presets.find((item) => item.index === this.activeSf2PresetIndex);
    if (!p) return null;
    return { bankName: this.activeSf2Bank.bankName, presetName: p.name };
  }

  /** Reads real time-domain output peaks (0..1) from the master stereo AnalyserNodes. */
  public getOutputLevels(): { left: number; right: number; peak: number } {
    if (!this.analyserL || !this.analyserR || !this.ctx || this.ctx.state !== 'running') {
      return { left: 0, right: 0, peak: 0 };
    }
    this.analyserL.getFloatTimeDomainData(this.meterBufL);
    this.analyserR.getFloatTimeDomainData(this.meterBufR);
    let maxL = 0;
    let maxR = 0;
    for (let i = 0; i < this.meterBufL.length; i += 1) {
      const al = Math.abs(this.meterBufL[i]);
      if (al > maxL) maxL = al;
    }
    for (let i = 0; i < this.meterBufR.length; i += 1) {
      const ar = Math.abs(this.meterBufR[i]);
      if (ar > maxR) maxR = ar;
    }
    const left = Math.min(1, maxL * 1.35);
    const right = Math.min(1, maxR * 1.35);
    return { left, right, peak: Math.max(left, right) };
  }

  public async start(initialSection?: ArrangerSectionId, hybridVariation?: MelodyVariation | null): Promise<void> {
    await this.ensureContext();
    if (!this.ctx || !this.style) return;

    if (initialSection) {
      this.activeSection = initialSection;
      this.queuedSection = null;
    }
    this.currentStep = 0;
    this.sectionBarCounter = 0;
    this.totalBarsPlayed = 0;
    this.nextStepTime = this.ctx.currentTime + 0.04;
    this.isPlaying = true;

    if (hybridVariation) {
      this.scheduleVariationNotes(hybridVariation, this.nextStepTime);
    }

    if (this.timerId !== null) window.clearInterval(this.timerId);
    this.timerId = window.setInterval(() => this.scheduler(), 22);
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.queuedSection = null;
    this.emitTick(0, 1, 1);
  }

  private getActiveParsedBars(model: ParsedStyleModel, sectionId: ArrangerSectionId): number {
    const sec = model.sections[sectionId] ?? model.sections.mainA ?? Object.values(model.sections)[0];
    return sec?.bars ?? 1;
  }

  private scheduler(): void {
    if (!this.isPlaying || !this.ctx || !this.style) return;
    const lookahead = 0.11;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.currentStep, this.nextStepTime);
      const stepDurationSec = (60 / this.tempo) / 4; // 16th-note clock resolution
      this.nextStepTime += stepDurationSec;

      this.currentStep += 1;
      if (this.currentStep >= this.style.stepsPerBar) {
        this.currentStep = 0;
        this.totalBarsPlayed += 1;
        this.sectionBarCounter += 1;

        const targetBars = this.style.parsedModel
          ? this.getActiveParsedBars(this.style.parsedModel, this.activeSection)
          : (this.style.sections[this.activeSection]?.bars ?? 1);

        if (this.queuedSection) {
          this.activeSection = this.queuedSection;
          this.queuedSection = null;
          this.sectionBarCounter = 0;
        } else if (this.sectionBarCounter >= targetBars && this.onSectionComplete) {
          const next = this.onSectionComplete(this.activeSection);
          if (next === 'stop') {
            this.stop();
            return;
          }
          if (next && next !== this.activeSection) {
            this.activeSection = next;
            this.sectionBarCounter = 0;
          } else {
            this.sectionBarCounter = 0;
          }
        }
      }
    }
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.style || !this.ctx) return;
    const stepsPerBar = this.style.stepsPerBar;
    const stepsPerBeat = this.style.timeSignature === '6/8' ? 2 : 4;
    const isBeatBoundary = step % stepsPerBeat === 0;
    const beatInBar = Math.floor(step / stepsPerBeat) + 1;
    const barNum = this.totalBarsPlayed + 1;

    if (step === 0) {
      this.onChordBoundary?.('bar', barNum, 1);
      if (this.queuedChord) {
        this.activeChord = this.queuedChord;
        this.queuedChord = null;
      }
    } else if (isBeatBoundary) {
      this.onChordBoundary?.('beat', barNum, beatInBar);
    }

    const stepSec = (60 / this.tempo) / 4;

    // ─── PATH A: Real Imported Yamaha .STY Playback with NTR/NTT/RTR Conversion ───
    if (this.style.parsedModel) {
      this.scheduleParsedYamahaStep(this.style.parsedModel, step, time, stepSec);
    } else {
      // ─── PATH B: Built-in Worship Style Pattern Playback ───
      const pattern = this.style.sections[this.activeSection] ?? this.style.sections.mainA;
      for (const d of pattern.drums) {
        if (d.step === step) {
          this.triggerDrum(d.inst, time, d.vel);
        }
      }

      if (this.acmpOn) {
        const { bassMidi, voicingMidi, rootPc } = chordToMidiNotes(this.activeChord, this.transpose, 4);

        for (const b of pattern.bass) {
          if (b.step === step) {
            const midi = this.resolveBassDegree(b, bassMidi, rootPc, voicingMidi);
            this.triggerBass(midi, time, b.len * stepSec, b.vel);
          }
        }
        for (const p of pattern.piano) {
          if (p.step === step) {
            this.triggerAccompPattern('piano', p, voicingMidi, time, p.len * stepSec);
          }
        }
        for (const g of pattern.guitar) {
          if (g.step === step) {
            this.triggerAccompPattern('guitar', g, voicingMidi, time, g.len * stepSec);
          }
        }
        for (const pd of pattern.pad) {
          if (pd.step === step) {
            this.triggerPad(voicingMidi, time, pd.len * stepSec, pd.vel);
          }
        }
      }
    }

    const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
    window.setTimeout(() => {
      if (this.isPlaying) {
        this.emitTick(step, barNum, beatInBar);
      }
    }, delayMs);

    if (stepsPerBar === 0) return;
  }

  private scheduleParsedYamahaStep(
    model: ParsedStyleModel,
    step: number,
    time: number,
    stepSec: number
  ): void {
    const sec = model.sections[this.activeSection] ?? model.sections.mainA ?? Object.values(model.sections)[0];
    if (!sec || sec.notes.length === 0) return;

    const barTicks = sec.lengthTicks / Math.max(1, sec.bars);
    const barIdx = this.sectionBarCounter % Math.max(1, sec.bars);
    const ticksPerStep = barTicks / Math.max(1, this.style?.stepsPerBar ?? 16);
    const windowStart = barIdx * barTicks + step * ticksPerStep;
    const windowEnd = windowStart + ticksPerStep;
    const secPerTick = (60 / this.tempo) / Math.max(1, model.ticksPerQuarter);

    for (const ev of sec.notes) {
      if (ev.tick < windowStart || ev.tick >= windowEnd) continue;

      // Solo / Mute channel filtering for Diagnostics Lab
      if (this.soloChannel !== null && ev.channel !== this.soloChannel) continue;
      if (this.mutedChannels.has(ev.channel)) continue;

      const trackMeta = model.tracks.find((tr) => tr.channel === ev.channel);
      const rule = sec.channelRules[ev.channel] ?? model.defaultRules[ev.channel] ?? createDefaultCasmRule(ev.channel);
      const isDrum = rule.ntr === 'root_fixed' || trackMeta?.isDrum || ev.channel === 8 || ev.channel === 9;

      const offsetSec = Math.max(0, (ev.tick - windowStart) * secPerTick);
      const evTime = time + offsetSec;
      const durSec = Math.max(0.08, Math.min(2.5, ev.durationTicks * secPerTick));
      const trackVolScale = trackMeta ? trackMeta.volume / 115 : 0.85;
      const vel = Math.max(0.08, Math.min(1, (ev.velocity / 127) * trackVolScale));

      if (isDrum) {
        this.triggerDrum(mapGmDrumNote(ev.midiNote), evTime, vel);
        continue;
      }

      if (!this.acmpOn) continue;

      // Real Yamaha NTR / NTT / RTR / Note Limit conversion!
      const converted = convertStyleNote(ev.midiNote, rule, this.activeChord, this.transpose);
      if (converted.muted) continue;

      if (rule.role === 'bass') {
        this.triggerBass(converted.midiNote, evTime, durSec, vel * 1.05);
      } else {
        const synthVoice = mapGmProgramToSynth(trackMeta?.program ?? 0);
        const dest = rule.role === 'phrase1' || rule.role === 'phrase2' ? this.melodyGain! : this.accompGain!;
        this.playInstrumentNote(synthVoice, converted.midiNote, evTime, Math.max(stepSec, durSec), vel * 0.78, dest);
      }
    }
  }

  private emitTick(step: number, bar: number, beat: number): void {
    const beatsPerBar = this.style?.timeSignature === '6/8' ? 6 : 4;
    this.onTick?.({
      isPlaying: this.isPlaying,
      section: this.activeSection,
      queuedSection: this.queuedSection,
      bar,
      beat,
      beatsPerBar,
      step,
      activeChord: this.activeChord,
      queuedChord: this.queuedChord,
    });
  }

  private resolveBassDegree(b: BassStep, bassMidi: number, rootPc: number, voicing: number[]): number {
    if (b.degree === 'bass') return bassMidi;
    if (b.degree === 'root') return 36 + rootPc < 40 ? 48 + rootPc : 36 + rootPc;
    if (b.degree === 'fifth') return bassMidi + 7 > 55 ? bassMidi - 5 : bassMidi + 7;
    if (b.degree === 'octave') return bassMidi + 12;
    if (b.degree === 'third') {
      const thirdPc = voicing.length > 1 ? voicing[1] % 12 : (rootPc + 4) % 12;
      let m = 36 + thirdPc;
      if (m < 40) m += 12;
      return m;
    }
    return bassMidi + 2;
  }

  private triggerAccompPattern(
    voice: 'piano' | 'guitar',
    step: AccompStep,
    voicing: number[],
    time: number,
    durSec: number
  ): void {
    if (step.pattern === 'block') {
      voicing.forEach((n) => this.playInstrumentNote(voice === 'piano' ? 'Piano' : 'Acoustic Guitar', n, time, durSec, step.vel * 0.72, this.accompGain!));
    } else if (step.pattern === 'top_pair') {
      voicing.slice(-2).forEach((n) => this.playInstrumentNote(voice === 'piano' ? 'Piano' : 'Acoustic Guitar', n, time, durSec, step.vel * 0.65, this.accompGain!));
    } else if (step.pattern === 'pulse') {
      voicing.slice(0, 3).forEach((n) => this.playInstrumentNote('Piano', n, time, durSec * 0.85, step.vel * 0.56, this.accompGain!));
    } else if (step.pattern === 'arpeggio') {
      voicing.forEach((n, i) => this.playInstrumentNote('Piano', n, time + i * 0.055, durSec * 1.15, step.vel * 0.62, this.accompGain!));
    } else if (step.pattern === 'strum_down') {
      voicing.forEach((n, i) => this.playInstrumentNote('Acoustic Guitar', n, time + i * 0.018, durSec * 1.05, step.vel * 0.58, this.accompGain!));
    } else if (step.pattern === 'strum_up') {
      [...voicing].reverse().forEach((n, i) => this.playInstrumentNote('Acoustic Guitar', n, time + i * 0.016, durSec * 0.85, step.vel * 0.48, this.accompGain!));
    }
  }

  public async playLiveNoteOn(midiNote: number, velocity = 0.85, instrument?: MelodyInstrument): Promise<void> {
    await this.ensureContext();
    if (!this.ctx || !this.melodyGain) return;
    this.playLiveNoteOff(midiNote);

    const activeVoice = instrument ?? this.liveVoice;
    const now = this.ctx.currentTime;

    // Try real loaded SoundFont 2 (.sf2) sample playback first
    if (this.activeSf2Bank && this.activeSf2PresetIndex !== null) {
      const vel127 = Math.max(1, Math.min(127, Math.round(velocity * 127)));
      const zone = findSf2Zone(this.activeSf2Bank, this.activeSf2PresetIndex, midiNote, vel127);
      if (zone) {
        const buffer = getDecodedSf2Buffer(this.ctx, this.activeSf2Bank, zone);
        if (buffer) {
          const src = this.ctx.createBufferSource();
          src.buffer = buffer;
          const semitoneDiff = midiNote - zone.rootKey + zone.coarseTune + zone.fineTune / 100;
          src.playbackRate.setValueAtTime(Math.pow(2, semitoneDiff / 12), now);
          if (zone.loopEnabled) {
            src.loop = true;
            src.loopStart = (zone.sample.startLoop - zone.sample.start) / zone.sample.sampleRate;
            src.loopEnd = (zone.sample.endLoop - zone.sample.start) / zone.sample.sampleRate;
          }

          const env = this.ctx.createGain();
          env.gain.setValueAtTime(0.0001, now);
          const atk = Math.min(0.35, Math.max(0.004, zone.attackSec));
          env.gain.linearRampToValueAtTime(Math.max(0.05, velocity * 0.65), now + atk);

          src.connect(env);
          env.connect(this.melodyGain);
          src.start(now);

          const rel = Math.max(0.08, Math.min(1.8, zone.releaseSec));
          this.activeLiveVoices.set(midiNote, {
            stop: () => {
              if (!this.ctx) return;
              const t = this.ctx.currentTime;
              env.gain.cancelScheduledValues(t);
              env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
              env.gain.exponentialRampToValueAtTime(0.0001, t + rel);
              try {
                src.stop(t + rel + 0.04);
              } catch {
                // already stopped
              }
            },
          });
          return;
        }
      }
    }

    const freq = midiToFreq(midiNote);
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    if (activeVoice === 'Electric Piano') {
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, now);
      filter.frequency.setValueAtTime(2400, now);
    } else if (activeVoice === 'Pad' || activeVoice === 'Strings') {
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc2.detune.value = 7;
      filter.frequency.setValueAtTime(1100, now);
    } else if (activeVoice === 'Bells') {
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 3, now);
      filter.frequency.setValueAtTime(4600, now);
    } else if (activeVoice === 'Flute') {
      osc1.type = 'sine';
      osc2.type = 'triangle';
      filter.frequency.setValueAtTime(2100, now);
    } else {
      osc1.type = 'triangle';
      osc2.type = 'sawtooth';
      osc2.detune.value = 3;
      filter.frequency.setValueAtTime(2800, now);
      filter.frequency.exponentialRampToValueAtTime(900, now + 0.8);
    }

    osc1.frequency.setValueAtTime(freq, now);
    if (activeVoice !== 'Electric Piano' && activeVoice !== 'Bells') osc2.frequency.setValueAtTime(freq, now);

    const osc2Mix = this.ctx.createGain();
    osc2Mix.gain.value = 0.24;

    filter.type = 'lowpass';
    env.gain.setValueAtTime(0.0001, now);
    const attack = activeVoice === 'Pad' || activeVoice === 'Strings' ? 0.16 : activeVoice === 'Flute' ? 0.05 : 0.008;
    env.gain.linearRampToValueAtTime(Math.max(0.05, velocity * 0.28), now + attack);
    env.gain.exponentialRampToValueAtTime(Math.max(0.02, velocity * 0.14), now + 1.2);

    osc1.connect(filter);
    osc2.connect(osc2Mix);
    osc2Mix.connect(filter);
    filter.connect(env);
    env.connect(this.melodyGain);

    osc1.start(now);
    osc2.start(now);

    this.activeLiveVoices.set(midiNote, {
      stop: () => {
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        osc1.stop(t + 0.32);
        osc2.stop(t + 0.32);
      },
    });
  }

  public playLiveNoteOff(midiNote: number): void {
    const voice = this.activeLiveVoices.get(midiNote);
    if (voice) {
      voice.stop();
      this.activeLiveVoices.delete(midiNote);
    }
  }

  public async auditionChord(symbol: string, transpose = 0): Promise<void> {
    await this.ensureContext();
    if (!this.ctx || !this.accompGain) return;
    const { bassMidi, voicingMidi } = chordToMidiNotes(symbol, transpose, 4);
    const now = this.ctx.currentTime;
    this.triggerBass(bassMidi, now, 1.3, 0.72);
    voicingMidi.forEach((n, i) => {
      this.playInstrumentNote('Piano', n, now + i * 0.015, 1.4, 0.65, this.accompGain!);
    });
  }

  public async auditionAudioTest(): Promise<void> {
    await this.ensureContext();
    if (!this.ctx || !this.melodyGain) return;
    const now = this.ctx.currentTime;
    this.triggerDrum('kick', now, 0.7);
    [60, 64, 67, 71, 74].forEach((n, i) => {
      this.playInstrumentNote('Piano', n, now + i * 0.11, 1.1, 0.68, this.melodyGain!);
    });
    this.triggerPad([60, 64, 67, 71], now, 1.6, 0.7);
  }

  public async previewVariation(variation: MelodyVariation, onComplete?: () => void): Promise<void> {
    this.stopPreview();
    await this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + 0.04;
    this.scheduleVariationNotes(variation, now);

    const beatsPerBar = variation.timeSignature === '6/8' ? 3 : 4;
    const totalSec = variation.bars * beatsPerBar * (60 / variation.tempo);
    const id = window.setTimeout(() => {
      onComplete?.();
    }, totalSec * 1000 + 180);
    this.previewTimerIds.push(id);
  }

  public stopPreview(): void {
    for (const id of this.previewTimerIds) {
      window.clearTimeout(id);
    }
    this.previewTimerIds = [];
  }

  private scheduleVariationNotes(variation: MelodyVariation, startTime: number): void {
    if (!this.ctx || !this.melodyGain || !this.bassGain || !this.accompGain) return;
    const secPerBeat = 60 / Math.max(40, variation.tempo);
    for (const n of variation.notes) {
      const t = startTime + n.startBeat * secPerBeat;
      const dur = Math.max(0.12, n.durationBeats * secPerBeat);
      const vel = n.velocity / 127;
      if (n.track === 'bass') {
        this.triggerBass(n.midiNote, t, dur, vel);
      } else if (n.track === 'harmony') {
        this.playInstrumentNote(
          variation.instrument === 'Strings' || variation.instrument === 'Pad' ? variation.instrument : 'Piano',
          n.midiNote,
          t,
          dur,
          vel * 0.62,
          this.accompGain
        );
      } else {
        this.playInstrumentNote(variation.instrument, n.midiNote, t, dur, vel * 0.85, this.melodyGain);
      }
    }
  }

  private playInstrumentNote(
    instrument: MelodyInstrument,
    midiNote: number,
    time: number,
    durationSec: number,
    velocity: number,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const freq = midiToFreq(midiNote);
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const subGain = this.ctx.createGain();

    filter.type = 'lowpass';

    switch (instrument) {
      case 'Piano':
        osc.type = 'triangle';
        osc2.type = 'sawtooth';
        osc2.detune.value = 3;
        subGain.gain.value = 0.22;
        filter.frequency.setValueAtTime(2600, time);
        filter.frequency.exponentialRampToValueAtTime(650, time + durationSec + 0.3);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.2, time + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.25, durationSec + 0.45));
        break;
      case 'Electric Piano':
        osc.type = 'sine';
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(freq * 2, time);
        subGain.gain.value = 0.14;
        filter.frequency.setValueAtTime(1900, time);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.22, time + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.35);
        break;
      case 'Acoustic Guitar':
        osc.type = 'sawtooth';
        osc2.type = 'triangle';
        subGain.gain.value = 0.35;
        filter.frequency.setValueAtTime(3200, time);
        filter.frequency.exponentialRampToValueAtTime(700, time + 0.35);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.13, time + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(1.1, durationSec + 0.25));
        break;
      case 'Strings':
        osc.type = 'sawtooth';
        osc2.type = 'sawtooth';
        osc2.detune.value = 8;
        subGain.gain.value = 0.45;
        filter.frequency.setValueAtTime(1450, time);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.1, time + 0.14);
        env.gain.setValueAtTime(velocity * 0.09, time + Math.max(0.16, durationSec - 0.12));
        env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.35);
        break;
      case 'Pad':
        osc.type = 'triangle';
        osc2.type = 'sawtooth';
        osc2.detune.value = -9;
        subGain.gain.value = 0.32;
        filter.frequency.setValueAtTime(920, time);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.1, time + 0.22);
        env.gain.setValueAtTime(velocity * 0.085, time + Math.max(0.24, durationSec - 0.1));
        env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.55);
        break;
      case 'Flute':
        osc.type = 'sine';
        osc2.type = 'triangle';
        subGain.gain.value = 0.12;
        filter.frequency.setValueAtTime(2200, time);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.22, time + 0.06);
        env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.18);
        break;
      case 'Bells':
        osc.type = 'sine';
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 3.0, time);
        subGain.gain.value = 0.25;
        filter.frequency.setValueAtTime(4800, time);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(velocity * 0.2, time + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.5, durationSec + 0.65));
        break;
    }

    osc.frequency.setValueAtTime(freq, time);
    if (instrument !== 'Electric Piano' && instrument !== 'Bells') {
      osc2.frequency.setValueAtTime(freq, time);
    }

    osc.connect(filter);
    osc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const stopAt = time + durationSec + 0.7;
    osc.start(time);
    osc2.start(time);
    osc.stop(stopAt);
    osc2.stop(stopAt);
  }

  private triggerPad(voicing: number[], time: number, durationSec: number, velocity: number): void {
    if (!this.ctx || !this.accompGain) return;
    voicing.slice(0, 4).forEach((n) => {
      this.playInstrumentNote('Pad', n, time, durationSec, velocity * 0.55, this.accompGain!);
    });
  }

  private triggerBass(midiNote: number, time: number, durationSec: number, velocity: number): void {
    if (!this.ctx || !this.bassGain) return;
    const freq = midiToFreq(midiNote);
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity * 0.42, time + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.18, durationSec));
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.bassGain);
    osc.start(time);
    osc.stop(time + durationSec + 0.08);
  }

  private triggerDrum(inst: DrumInstrument, time: number, velocity: number): void {
    if (!this.ctx || !this.drumGain || !this.noiseBuffer) return;

    if (inst === 'kick') {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, time);
      osc.frequency.exponentialRampToValueAtTime(44, time + 0.12);
      env.gain.setValueAtTime(velocity * 0.85, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
      osc.connect(env);
      env.connect(this.drumGain);
      osc.start(time);
      osc.stop(time + 0.3);
      return;
    }

    if (inst === 'tom_h' || inst === 'tom_l') {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const f = inst === 'tom_h' ? 165 : 108;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 1.4, time);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, time + 0.18);
      env.gain.setValueAtTime(velocity * 0.55, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
      osc.connect(env);
      env.connect(this.drumGain);
      osc.start(time);
      osc.stop(time + 0.26);
      return;
    }

    if (inst === 'rim') {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(840, time);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 1400;
      env.gain.setValueAtTime(velocity * 0.25, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      osc.connect(hp);
      hp.connect(env);
      env.connect(this.drumGain);
      osc.start(time);
      osc.stop(time + 0.05);
      return;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    if (inst === 'snare') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, time);
      filter.Q.value = 0.8;
      env.gain.setValueAtTime(velocity * 0.42, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    } else if (inst === 'hat_c') {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(7500, time);
      env.gain.setValueAtTime(velocity * 0.18, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
    } else if (inst === 'hat_o') {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6800, time);
      env.gain.setValueAtTime(velocity * 0.22, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    } else if (inst === 'ride') {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(5200, time);
      env.gain.setValueAtTime(velocity * 0.16, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 0.32);
    } else {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(4200, time);
      env.gain.setValueAtTime(velocity * 0.28, time);
      env.gain.exponentialRampToValueAtTime(0.001, time + 1.15);
    }

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.drumGain);
    noise.start(time);
    noise.stop(time + (inst === 'crash' ? 1.2 : 0.36));
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.4;
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createReverbImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const channelData = impulse.getChannelData(ch);
      for (let i = 0; i < length; i += 1) {
        channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }
}

export const audioEngine = new WorshipAudioEngine();
