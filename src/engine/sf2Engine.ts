/**
 * Pure TypeScript SoundFont 2 (RIFF `sfbk`) binary parser & lazy PCM sample resolver.
 * Keeps memory footprint low (ideal for 4 GB desktop & Android WebView) by indexing
 * `pdta` headers lazily and decoding only the active zone's 16-bit PCM slice into
 * Web Audio `AudioBuffer`s on demand (with bounded LRU caching).
 */

export interface Sf2PresetInfo {
  index: number;
  name: string;
  bank: number;
  program: number;
  bagIndex: number;
  bagEnd: number;
}

export interface Sf2SampleHeader {
  name: string;
  start: number;
  end: number;
  startLoop: number;
  endLoop: number;
  sampleRate: number;
  originalPitch: number;
  pitchCorrection: number;
  sampleLink: number;
  sampleType: number;
}

export interface Sf2SampleZone {
  presetIndex: number;
  sample: Sf2SampleHeader;
  sampleIndex: number;
  keyLow: number;
  keyHigh: number;
  velLow: number;
  velHigh: number;
  rootKey: number;
  coarseTune: number;
  fineTune: number;
  loopEnabled: boolean;
  attackSec: number;
  releaseSec: number;
}

export interface LoadedSf2Bank {
  id: string;
  fileName: string;
  bankName: string;
  soundEngine: string;
  sizeBytes: number;
  presets: Sf2PresetInfo[];
  samples: Sf2SampleHeader[];
  zonesByPreset: Map<number, Sf2SampleZone[]>;
  smplByteOffset: number;
  smplByteLength: number;
  rawBuffer: ArrayBuffer;
  parsedAt: string;
}

interface RawBag {
  genNdx: number;
  modNdx: number;
}

interface RawGen {
  oper: number;
  amountU16: number;
  amountI16: number;
  lo: number;
  hi: number;
}

interface RawInst {
  name: string;
  bagNdx: number;
}

const MAX_CACHED_BUFFERS = 48;
const bufferCache = new Map<string, AudioBuffer>();

function readFourCC(view: DataView, offset: number): string {
  if (offset + 4 > view.byteLength) return '';
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function readAsciiZ(bytes: Uint8Array, offset: number, maxLen: number): string {
  let end = offset;
  const limit = Math.min(bytes.length, offset + maxLen);
  while (end < limit && bytes[end] !== 0) {
    end += 1;
  }
  let out = '';
  for (let i = offset; i < end; i += 1) {
    const ch = bytes[i];
    if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
  }
  return out.trim();
}

function timecentsToSec(tc: number, fallback: number): number {
  if (!Number.isFinite(tc) || tc <= -12000) return Math.min(0.004, fallback);
  const val = Math.pow(2, tc / 1200);
  return Math.max(0.003, Math.min(4.5, val));
}

function readBags(view: DataView, offset: number, length: number): RawBag[] {
  const count = Math.floor(length / 4);
  const bags: RawBag[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = offset + i * 4;
    bags.push({
      genNdx: view.getUint16(p, true),
      modNdx: view.getUint16(p + 2, true),
    });
  }
  return bags;
}

function readGens(view: DataView, offset: number, length: number): RawGen[] {
  const count = Math.floor(length / 4);
  const gens: RawGen[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = offset + i * 4;
    gens.push({
      oper: view.getUint16(p, true),
      amountU16: view.getUint16(p + 2, true),
      amountI16: view.getInt16(p + 2, true),
      lo: view.getUint8(p + 2),
      hi: view.getUint8(p + 3),
    });
  }
  return gens;
}

function readInsts(bytes: Uint8Array, view: DataView, offset: number, length: number): RawInst[] {
  const count = Math.floor(length / 22);
  const insts: RawInst[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = offset + i * 22;
    insts.push({
      name: readAsciiZ(bytes, p, 20),
      bagNdx: view.getUint16(p + 20, true),
    });
  }
  return insts;
}

function readSampleHeaders(bytes: Uint8Array, view: DataView, offset: number, length: number): Sf2SampleHeader[] {
  const count = Math.floor(length / 46);
  const headers: Sf2SampleHeader[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = offset + i * 46;
    headers.push({
      name: readAsciiZ(bytes, p, 20),
      start: view.getUint32(p + 20, true),
      end: view.getUint32(p + 24, true),
      startLoop: view.getUint32(p + 28, true),
      endLoop: view.getUint32(p + 32, true),
      sampleRate: view.getUint32(p + 36, true),
      originalPitch: view.getUint8(p + 40),
      pitchCorrection: view.getInt8(p + 41),
      sampleLink: view.getUint16(p + 42, true),
      sampleType: view.getUint16(p + 44, true),
    });
  }
  return headers;
}

interface SubChunkRange {
  offset: number;
  length: number;
}

/**
 * Parse a SoundFont 2 (.sf2) ArrayBuffer and extract presets + lazy sample zones.
 * Throws a descriptive Error if the file is not a valid RIFF `sfbk` archive.
 */
export function parseSf2Buffer(fileName: string, buffer: ArrayBuffer): LoadedSf2Bank {
  if (buffer.byteLength < 24) {
    throw new Error('File is too small to be a valid SoundFont 2 (.sf2) bank.');
  }

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const riffTag = readFourCC(view, 0);
  const formType = readFourCC(view, 8);
  if (riffTag !== 'RIFF' || formType !== 'sfbk') {
    throw new Error(`Invalid SoundFont header (${riffTag}/${formType}). Expected RIFF/sfbk (.sf2).`);
  }

  let bankName = fileName.replace(/\.(sf2|sf3)$/i, '');
  let soundEngine = 'EMU8000';
  let smplByteOffset = 0;
  let smplByteLength = 0;

  const pdtaChunks = new Map<string, SubChunkRange>();

  let pos = 12;
  const endLimit = buffer.byteLength;
  while (pos + 8 <= endLimit) {
    const chunkId = readFourCC(view, pos);
    const chunkSize = view.getUint32(pos + 4, true);
    const dataStart = pos + 8;
    const nextPos = dataStart + chunkSize + (chunkSize & 1);

    if (chunkId === 'LIST' && dataStart + 4 <= endLimit) {
      const listType = readFourCC(view, dataStart);
      let subPos = dataStart + 4;
      const listEnd = Math.min(endLimit, dataStart + chunkSize);

      while (subPos + 8 <= listEnd) {
        const subId = readFourCC(view, subPos);
        const subSize = view.getUint32(subPos + 4, true);
        const subStart = subPos + 8;
        const subEnd = Math.min(listEnd, subStart + subSize);

        if (listType === 'INFO') {
          if (subId === 'INAM') {
            const parsed = readAsciiZ(bytes, subStart, subEnd - subStart);
            if (parsed) bankName = parsed;
          } else if (subId === 'isng') {
            const parsed = readAsciiZ(bytes, subStart, subEnd - subStart);
            if (parsed) soundEngine = parsed;
          }
        } else if (listType === 'sdta') {
          if (subId === 'smpl') {
            smplByteOffset = subStart;
            smplByteLength = subEnd - subStart;
          }
        } else if (listType === 'pdta') {
          pdtaChunks.set(subId, { offset: subStart, length: subEnd - subStart });
        }

        subPos = subStart + subSize + (subSize & 1);
      }
    }

    if (nextPos <= pos) break;
    pos = nextPos;
  }

  const phdrRange = pdtaChunks.get('phdr');
  const pbagRange = pdtaChunks.get('pbag');
  const pgenRange = pdtaChunks.get('pgen');
  const instRange = pdtaChunks.get('inst');
  const ibagRange = pdtaChunks.get('ibag');
  const igenRange = pdtaChunks.get('igen');
  const shdrRange = pdtaChunks.get('shdr');

  if (!phdrRange || !pbagRange || !pgenRange || !instRange || !ibagRange || !igenRange || !shdrRange) {
    throw new Error('SoundFont archive is missing required pdta preset/sample tables.');
  }
  if (smplByteLength === 0) {
    throw new Error('SoundFont archive contains no 16-bit PCM sample data (sdta/smpl).');
  }

  const rawPhdrCount = Math.floor(phdrRange.length / 38);
  const pbags = readBags(view, pbagRange.offset, pbagRange.length);
  const pgens = readGens(view, pgenRange.offset, pgenRange.length);
  const insts = readInsts(bytes, view, instRange.offset, instRange.length);
  const ibags = readBags(view, ibagRange.offset, ibagRange.length);
  const igens = readGens(view, igenRange.offset, igenRange.length);
  const samples = readSampleHeaders(bytes, view, shdrRange.offset, shdrRange.length);

  const presets: Sf2PresetInfo[] = [];
  for (let i = 0; i < Math.max(0, rawPhdrCount - 1); i += 1) {
    const p = phdrRange.offset + i * 38;
    const nextP = phdrRange.offset + (i + 1) * 38;
    presets.push({
      index: i,
      name: readAsciiZ(bytes, p, 20) || `Preset ${i}`,
      program: view.getUint16(p + 20, true),
      bank: view.getUint16(p + 22, true),
      bagIndex: view.getUint16(p + 24, true),
      bagEnd: view.getUint16(nextP + 24, true),
    });
  }

  presets.sort((a, b) => (a.bank - b.bank) || (a.program - b.program));

  // Build preset -> sample zone index (excluding terminal EOS sample header)
  const zonesByPreset = new Map<number, Sf2SampleZone[]>();
  const validSampleCount = Math.max(0, samples.length - 1);
  const validInstCount = Math.max(0, insts.length - 1);

  for (const preset of presets) {
    const zones: Sf2SampleZone[] = [];
    const pBagStart = Math.min(preset.bagIndex, pbags.length);
    const pBagEnd = Math.min(preset.bagEnd, pbags.length - 1);

    let pGlobalKeyLo = 0;
    let pGlobalKeyHi = 127;
    let pGlobalVelLo = 0;
    let pGlobalVelHi = 127;

    for (let bi = pBagStart; bi < pBagEnd; bi += 1) {
      const gStart = pbags[bi].genNdx;
      const gEnd = pbags[bi + 1]?.genNdx ?? pgens.length;

      let keyLo = pGlobalKeyLo;
      let keyHi = pGlobalKeyHi;
      let velLo = pGlobalVelLo;
      let velHi = pGlobalVelHi;
      let instId: number | null = null;
      let pCoarse = 0;
      let pFine = 0;

      for (let gi = gStart; gi < Math.min(gEnd, pgens.length); gi += 1) {
        const g = pgens[gi];
        if (g.oper === 43) {
          keyLo = g.lo;
          keyHi = g.hi;
        } else if (g.oper === 44) {
          velLo = g.lo;
          velHi = g.hi;
        } else if (g.oper === 51) {
          pCoarse = g.amountI16;
        } else if (g.oper === 52) {
          pFine = g.amountI16;
        } else if (g.oper === 41) {
          instId = g.amountU16;
        }
      }

      if (instId === null) {
        // Preset global zone
        if (bi === pBagStart) {
          pGlobalKeyLo = keyLo;
          pGlobalKeyHi = keyHi;
          pGlobalVelLo = velLo;
          pGlobalVelHi = velHi;
        }
        continue;
      }

      if (instId >= validInstCount) continue;
      const inst = insts[instId];
      const nextInst = insts[instId + 1];
      const iBagStart = Math.min(inst.bagNdx, ibags.length);
      const iBagEnd = Math.min(nextInst?.bagNdx ?? ibags.length - 1, ibags.length - 1);

      let iGlobalKeyLo = 0;
      let iGlobalKeyHi = 127;
      let iGlobalVelLo = 0;
      let iGlobalVelHi = 127;
      let iGlobalAttack = 0.006;
      let iGlobalRelease = 0.25;
      let iGlobalLoop = false;

      for (let ibi = iBagStart; ibi < iBagEnd; ibi += 1) {
        const igStart = ibags[ibi].genNdx;
        const igEnd = ibags[ibi + 1]?.genNdx ?? igens.length;

        let zKeyLo = iGlobalKeyLo;
        let zKeyHi = iGlobalKeyHi;
        let zVelLo = iGlobalVelLo;
        let zVelHi = iGlobalVelHi;
        let sampleId: number | null = null;
        let rootKeyOverride: number | null = null;
        let coarseTune = pCoarse;
        let fineTune = pFine;
        let loopEnabled: boolean = iGlobalLoop;
        let attackSec: number = iGlobalAttack;
        let releaseSec: number = iGlobalRelease;

        for (let gi = igStart; gi < Math.min(igEnd, igens.length); gi += 1) {
          const g = igens[gi];
          if (g.oper === 43) {
            zKeyLo = g.lo;
            zKeyHi = g.hi;
          } else if (g.oper === 44) {
            zVelLo = g.lo;
            zVelHi = g.hi;
          } else if (g.oper === 51) {
            coarseTune += g.amountI16;
          } else if (g.oper === 52) {
            fineTune += g.amountI16;
          } else if (g.oper === 54) {
            loopEnabled = (g.amountU16 & 1) === 1;
          } else if (g.oper === 58) {
            rootKeyOverride = g.amountU16;
          } else if (g.oper === 34) {
            attackSec = timecentsToSec(g.amountI16, 0.006);
          } else if (g.oper === 38) {
            releaseSec = timecentsToSec(g.amountI16, 0.25);
          } else if (g.oper === 53) {
            sampleId = g.amountU16;
          }
        }

        if (sampleId === null) {
          if (ibi === iBagStart) {
            iGlobalKeyLo = zKeyLo;
            iGlobalKeyHi = zKeyHi;
            iGlobalVelLo = zVelLo;
            iGlobalVelHi = zVelHi;
            iGlobalLoop = loopEnabled;
            iGlobalAttack = attackSec;
            iGlobalRelease = releaseSec;
          }
          continue;
        }

        if (sampleId >= validSampleCount) continue;
        const sample = samples[sampleId];
        if (sample.end <= sample.start || sample.sampleRate <= 0) continue;

        const mergedKeyLo = Math.max(keyLo, zKeyLo);
        const mergedKeyHi = Math.min(keyHi, zKeyHi);
        const mergedVelLo = Math.max(velLo, zVelLo);
        const mergedVelHi = Math.min(velHi, zVelHi);
        if (mergedKeyLo > mergedKeyHi || mergedVelLo > mergedVelHi) continue;

        const rootKey =
          rootKeyOverride !== null && rootKeyOverride <= 127
            ? rootKeyOverride
            : sample.originalPitch <= 127
            ? sample.originalPitch
            : 60;

        zones.push({
          presetIndex: preset.index,
          sample,
          sampleIndex: sampleId,
          keyLow: mergedKeyLo,
          keyHigh: mergedKeyHi,
          velLow: mergedVelLo,
          velHigh: mergedVelHi,
          rootKey,
          coarseTune,
          fineTune: fineTune + sample.pitchCorrection,
          loopEnabled: loopEnabled && sample.endLoop > sample.startLoop && sample.endLoop <= sample.end,
          attackSec,
          releaseSec,
        });
      }
    }

    zonesByPreset.set(preset.index, zones);
  }

  return {
    id: `sf2_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    fileName,
    bankName,
    soundEngine,
    sizeBytes: buffer.byteLength,
    presets,
    samples: samples.slice(0, validSampleCount),
    zonesByPreset,
    smplByteOffset,
    smplByteLength,
    rawBuffer: buffer,
    parsedAt: new Date().toISOString(),
  };
}

/**
 * Find the best matching sample zone inside a preset for a MIDI note & velocity.
 */
export function findSf2Zone(
  bank: LoadedSf2Bank,
  presetIndex: number,
  midiNote: number,
  velocity127: number
): Sf2SampleZone | null {
  const zones = bank.zonesByPreset.get(presetIndex);
  if (!zones || zones.length === 0) return null;

  const exact = zones.find(
    (z) =>
      midiNote >= z.keyLow &&
      midiNote <= z.keyHigh &&
      velocity127 >= z.velLow &&
      velocity127 <= z.velHigh
  );
  if (exact) return exact;

  // Fallback to key-range match ignoring velocity, then nearest root key
  const keyMatch = zones.find((z) => midiNote >= z.keyLow && midiNote <= z.keyHigh);
  if (keyMatch) return keyMatch;

  return zones.reduce((best, z) =>
    Math.abs(z.rootKey - midiNote) < Math.abs(best.rootKey - midiNote) ? z : best
  );
}

/**
 * Lazily decode a single sample zone's 16-bit PCM slice into a Web Audio `AudioBuffer`.
 * Bounded LRU cache prevents runaway RAM usage on low-spec hardware.
 */
export function getDecodedSf2Buffer(
  ctx: AudioContext,
  bank: LoadedSf2Bank,
  zone: Sf2SampleZone
): AudioBuffer | null {
  const cacheKey = `${bank.id}:${zone.sampleIndex}`;
  const cached = bufferCache.get(cacheKey);
  if (cached) {
    // Refresh LRU position
    bufferCache.delete(cacheKey);
    bufferCache.set(cacheKey, cached);
    return cached;
  }

  const totalSamples = Math.floor(bank.smplByteLength / 2);
  const start = Math.max(0, Math.min(totalSamples, zone.sample.start));
  const end = Math.max(start + 1, Math.min(totalSamples, zone.sample.end));
  const frameCount = end - start;
  if (frameCount <= 4) return null;

  const sr = Math.max(8000, Math.min(96000, zone.sample.sampleRate || 44100));
  const audioBuffer = ctx.createBuffer(1, frameCount, sr);
  const channel = audioBuffer.getChannelData(0);
  const view = new DataView(bank.rawBuffer, bank.smplByteOffset + start * 2, frameCount * 2);

  for (let i = 0; i < frameCount; i += 1) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }

  if (bufferCache.size >= MAX_CACHED_BUFFERS) {
    const oldestKey = bufferCache.keys().next().value;
    if (oldestKey) bufferCache.delete(oldestKey);
  }
  bufferCache.set(cacheKey, audioBuffer);
  return audioBuffer;
}

export function clearSf2BankCache(bankId: string): void {
  const prefix = `${bankId}:`;
  for (const k of Array.from(bufferCache.keys())) {
    if (k.startsWith(prefix)) bufferCache.delete(k);
  }
}

/**
 * Helper to create a tiny, spec-valid RIFF `sfbk` buffer in memory for automated parser testing.
 */
export function buildMinimalTestSf2Fixture(): ArrayBuffer {
  const enc = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));
  const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
  const u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff];
  const pad20 = (s: string) => {
    const out = new Array(20).fill(0);
    for (let i = 0; i < Math.min(20, s.length); i += 1) out[i] = s.charCodeAt(i);
    return out;
  };
  const chunk = (id: string, data: number[]) => {
    const out = [...enc(id), ...u32(data.length), ...data];
    if (data.length & 1) out.push(0);
    return out;
  };
  const list = (type: string, body: number[]) => chunk('LIST', [...enc(type), ...body]);

  // 1-second 261.63Hz sine wave @ 8000 Hz (small & valid)
  const sr = 8000;
  const numFrames = 800;
  const smplBytes: number[] = [];
  for (let i = 0; i < numFrames; i += 1) {
    const s = Math.round(Math.sin((2 * Math.PI * 261.63 * i) / sr) * 16000);
    smplBytes.push(s & 0xff, (s >> 8) & 0xff);
  }

  const info = list('INFO', [
    ...chunk('ifil', [...u16(2), ...u16(4)]),
    ...chunk('isng', [...enc('EMU8000'), 0]),
    ...chunk('INAM', [...enc('GENDEV Test Grand'), 0]),
  ]);

  const sdta = list('sdta', chunk('smpl', smplBytes));

  const phdr = chunk('phdr', [
    ...pad20('Warm Piano'), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(0),
    ...pad20('EOP'), ...u16(0), ...u16(0), ...u16(1), ...u32(0), ...u32(0), ...u32(0),
  ]);
  const pbag = chunk('pbag', [...u16(0), ...u16(0), ...u16(1), ...u16(0)]);
  const pmod = chunk('pmod', new Array(10).fill(0));
  const pgen = chunk('pgen', [...u16(41), ...u16(0), ...u16(0), ...u16(0)]);

  const inst = chunk('inst', [
    ...pad20('PianoInst'), ...u16(0),
    ...pad20('EOI'), ...u16(1),
  ]);
  const ibag = chunk('ibag', [...u16(0), ...u16(0), ...u16(2), ...u16(0)]);
  const imod = chunk('imod', new Array(10).fill(0));
  const igen = chunk('igen', [
    ...u16(54), ...u16(1), // sampleModes = loop continuous
    ...u16(53), ...u16(0), // sampleID = 0
    ...u16(0), ...u16(0),
  ]);

  const shdr = chunk('shdr', [
    ...pad20('TestSineC4'), ...u32(0), ...u32(numFrames), ...u32(100), ...u32(numFrames - 100), ...u32(sr), 60, 0, ...u16(0), ...u16(1),
    ...pad20('EOS'), ...new Array(26).fill(0),
  ]);

  const pdta = list('pdta', [...phdr, ...pbag, ...pmod, ...pgen, ...inst, ...ibag, ...imod, ...igen, ...shdr]);
  const body = [...enc('sfbk'), ...info, ...sdta, ...pdta];
  const riff = [...enc('RIFF'), ...u32(body.length), ...body];
  return new Uint8Array(riff).buffer;
}
