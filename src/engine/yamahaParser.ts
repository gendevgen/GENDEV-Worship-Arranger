import { ArrangerSectionId, YamahaParseReport, YamahaSectionInfo } from '../types/music';
import {
  CasmChannelRule,
  createDefaultCasmRule,
  defaultLabelForRole,
  inferTrackRoleFromChannel,
  NtrRule,
  NttRule,
  ParsedStyleModel,
  ParsedStyleSection,
  RtrRule,
  StyleControlEvent,
  StyleFormatAdapter,
  StyleNoteEvent,
  StyleTrackMeta,
} from './styleAdapter';
import { describeCasmChordType, describeSourceRoot } from './chordConversion';

function readAscii(view: DataView, offset: number, length: number): string {
  let s = '';
  for (let i = 0; i < length && offset + i < view.byteLength; i += 1) {
    const code = view.getUint8(offset + i);
    s += code >= 32 && code <= 126 ? String.fromCharCode(code) : '';
  }
  return s;
}

function readVarLen(view: DataView, offset: number): { value: number; next: number } {
  let value = 0;
  let pos = offset;
  for (let i = 0; i < 4 && pos < view.byteLength; i += 1) {
    const byte = view.getUint8(pos);
    pos += 1;
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return { value, next: pos };
}

function mapYamahaSectionName(name: string): ArrangerSectionId | 'unknown' {
  const n = name.trim().toLowerCase();
  if (n.startsWith('intro a') || n === 'intro 1') return 'intro1';
  if (n.startsWith('intro b') || n === 'intro 2') return 'intro2';
  if (n.startsWith('intro c') || n === 'intro 3') return 'intro3';
  if (n.startsWith('main a')) return 'mainA';
  if (n.startsWith('main b')) return 'mainB';
  if (n.startsWith('main c')) return 'mainC';
  if (n.startsWith('main d')) return 'mainD';
  if (n.startsWith('fill in')) return 'fill';
  if (n.includes('break')) return 'break';
  if (n.startsWith('ending a') || n === 'ending 1') return 'ending1';
  if (n.startsWith('ending b') || n === 'ending 2') return 'ending2';
  if (n.startsWith('ending c') || n === 'ending 3') return 'ending3';
  return 'unknown';
}

function decodeNtr(byte: number): NtrRule {
  if (byte === 0) return 'root_transposed';
  if (byte === 1) return 'root_fixed';
  if (byte === 2) return 'guitar';
  return 'root_transposed';
}

function decodeNtt(byte: number): { ntt: NttRule; bassOn: boolean } {
  const bassOn = (byte & 0x80) !== 0;
  const low = byte & 0x7f;
  switch (low) {
    case 0: return { ntt: 'bypass', bassOn };
    case 1: return { ntt: 'melody', bassOn };
    case 2: return { ntt: 'chord', bassOn };
    case 3: return { ntt: 'melodic_minor', bassOn };
    case 4: return { ntt: 'harmonic_minor', bassOn };
    case 5: return { ntt: 'dorian', bassOn };
    default: return { ntt: 'melody', bassOn };
  }
}

function decodeRtr(byte: number): RtrRule {
  switch (byte & 0x0f) {
    case 0: return 'stop';
    case 1: return 'pitch_shift';
    case 2: return 'pitch_shift_root';
    case 3: return 'retrigger';
    case 4: return 'retrigger_root';
    default: return 'pitch_shift';
  }
}

interface RawCsegBlock {
  sectionNames: string[];
  rules: CasmChannelRule[];
}

function parseCasmChunk(view: DataView, start: number, end: number): {
  csegs: RawCsegBlock[];
  csegCount: number;
  ctabCount: number;
} {
  const csegs: RawCsegBlock[] = [];
  let csegCount = 0;
  let ctabCount = 0;
  let p = start;

  while (p + 8 <= end) {
    const tag = readAscii(view, p, 4);
    const len = view.getUint32(p + 4, false);
    const bodyStart = p + 8;
    const bodyEnd = Math.min(bodyStart + len, end);

    if (tag === 'CSEG') {
      csegCount += 1;
      const sectionNames: string[] = [];
      const rules: CasmChannelRule[] = [];
      let sp = bodyStart;

      while (sp + 8 <= bodyEnd) {
        const subTag = readAscii(view, sp, 4);
        const subLen = view.getUint32(sp + 4, false);
        const sbStart = sp + 8;
        const sbEnd = Math.min(sbStart + subLen, bodyEnd);

        if (subTag === 'Sdec') {
          const text = readAscii(view, sbStart, sbEnd - sbStart);
          text.split(',').forEach((s) => {
            const cleaned = s.trim();
            if (cleaned) sectionNames.push(cleaned);
          });
        } else if (subTag === 'Ctab' || subTag === 'Ctb2') {
          ctabCount += 1;
          if (sbEnd - sbStart >= 18) {
            const srcCh = view.getUint8(sbStart) & 0x0f;
            const rawName = readAscii(view, sbStart + 1, 8).trim();
            const destCh = view.getUint8(sbStart + 9) & 0x0f;
            const editable = view.getUint8(sbStart + 10) !== 0;

            const noteMuteBits = view.getUint16(sbStart + 11, false);
            const hasFullLayout = sbEnd - sbStart >= 27;

            let sourceRootByte = 0;
            let sourceChordByte = 1;
            let ntrByte = 0;
            let nttByte = 1;
            let highKeyByte = 5;
            let lowLimit = 0;
            let highLimit = 127;
            let rtrByte = 1;

            if (subTag === 'Ctab' && hasFullLayout) {
              sourceRootByte = view.getUint8(sbStart + 18);
              sourceChordByte = view.getUint8(sbStart + 19);
              ntrByte = view.getUint8(sbStart + 20);
              nttByte = view.getUint8(sbStart + 21);
              highKeyByte = view.getUint8(sbStart + 22);
              lowLimit = view.getUint8(sbStart + 23);
              highLimit = view.getUint8(sbStart + 24);
              rtrByte = view.getUint8(sbStart + 25);
            } else if (subTag === 'Ctb2' && sbEnd - sbStart >= 30) {
              // SFF2 Ctb2 expands middle region with Low/Mid/High range tables
              sourceRootByte = view.getUint8(sbStart + 18);
              sourceChordByte = view.getUint8(sbStart + 19);
              ntrByte = view.getUint8(sbStart + 21);
              nttByte = view.getUint8(sbStart + 22);
              highKeyByte = view.getUint8(sbStart + 23);
              lowLimit = view.getUint8(sbStart + 24);
              highLimit = view.getUint8(sbStart + 25);
              rtrByte = view.getUint8(sbStart + 26);
            }

            const nttDecoded = decodeNtt(nttByte);
            const role = inferTrackRoleFromChannel(destCh);

            rules.push({
              sourceChannel: srcCh,
              destChannel: destCh,
              name: rawName || defaultLabelForRole(role),
              role,
              editable,
              noteMuteBits,
              chordMuteBits: 0xffffffff,
              sourceRootPc: sourceRootByte & 0x0f,
              sourceRootName: describeSourceRoot(sourceRootByte),
              sourceChordType: sourceChordByte,
              sourceChordName: describeCasmChordType(sourceChordByte),
              ntr: decodeNtr(ntrByte),
              ntt: nttDecoded.ntt,
              bassOn: nttDecoded.bassOn || role === 'bass',
              highKeyPc: highKeyByte & 0x0f,
              highKeyName: describeSourceRoot(highKeyByte),
              noteLimitLow: Math.min(lowLimit, highLimit),
              noteLimitHigh: Math.max(lowLimit, highLimit) || 127,
              rtr: decodeRtr(rtrByte),
              rawTableType: subTag,
            });
          }
        } else if (subTag === 'Cntt' && sbEnd - sbStart >= 2) {
          // Optional bass-on override inside SFF2
          const ch = view.getUint8(sbStart) & 0x0f;
          const nttByte = view.getUint8(sbStart + 1);
          const target = rules.find((r) => r.sourceChannel === ch);
          if (target) {
            const dec = decodeNtt(nttByte);
            target.ntt = dec.ntt;
            target.bassOn = target.bassOn || dec.bassOn;
          }
        }

        if (sbEnd <= sp + 8 && subLen > 0) break;
        sp = sbStart + subLen;
      }

      csegs.push({ sectionNames, rules });
    }

    if (bodyEnd <= p + 8 && len > 0) break;
    p = bodyStart + len;
  }

  return { csegs, csegCount, ctabCount };
}

/**
 * Full Yamaha Style Format Adapter (SFF1 & SFF2)
 * Extracts real playable MIDI events per section + decoded CASM/CSEG/Sdec/Ctab/Ctb2 rules.
 */
export const yamahaStyleAdapter: StyleFormatAdapter = {
  brandId: 'yamaha_sff',
  supportedExtensions: ['.sty', '.prs', '.sst', '.bcs', '.mid'],

  canParse(fileName: string, buffer: ArrayBuffer): boolean {
    if (buffer.byteLength < 14) return false;
    const extOk = this.supportedExtensions.some((e) => fileName.toLowerCase().endsWith(e));
    const view = new DataView(buffer);
    return extOk || readAscii(view, 0, 4) === 'MThd';
  },

  parse(fileName: string, buffer: ArrayBuffer): ParsedStyleModel {
    const view = new DataView(buffer);
    const warnings: string[] = [];
    const errors: string[] = [];
    const sectionMarkers: YamahaSectionInfo[] = [];
    const channelsUsed = new Set<number>();

    let isValidMidiHeader = false;
    let smfFormat = 0;
    let trackCount = 0;
    let ticksPerQuarter = 480;
    let detectedSffVersion: YamahaParseReport['detectedSffVersion'] = 'Unknown';
    let hasCasmChunk = false;
    let casmSizeBytes = 0;
    let csegCount = 0;
    let ctabCount = 0;
    let tempoBpm = 72;
    let tempoFound = false;
    let timeSignature = '4/4';
    let timeSigFound = false;
    let beatsPerBar = 4;
    let sysexCount = 0;
    let maxTick = 0;

    // Collect raw MIDI events
    const rawNotes: Array<{ startTick: number; endTick: number; ch: number; note: number; vel: number }> = [];
    const openNotes = new Map<string, { startTick: number; vel: number }>();
    const rawControls: StyleControlEvent[] = [];
    const trackMetaMap = new Map<number, StyleTrackMeta>();
    let rawCsegs: RawCsegBlock[] = [];

    const ensureTrackMeta = (ch: number): StyleTrackMeta => {
      let m = trackMetaMap.get(ch);
      if (!m) {
        const role = inferTrackRoleFromChannel(ch);
        m = {
          channel: ch,
          name: defaultLabelForRole(role),
          role,
          program: ch === 10 ? 33 : ch === 13 ? 89 : 0,
          bankMsb: 0,
          bankLsb: 0,
          volume: 100,
          pan: 64,
          reverb: 48,
          chorus: 16,
          isDrum: ch === 8 || ch === 9,
          noteCount: 0,
        };
        trackMetaMap.set(ch, m);
      }
      return m;
    };

    if (buffer.byteLength >= 14 && readAscii(view, 0, 4) === 'MThd') {
      isValidMidiHeader = true;
      const headerLen = view.getUint32(4, false);
      smfFormat = view.getUint16(8, false);
      trackCount = view.getUint16(10, false);
      ticksPerQuarter = view.getUint16(12, false) || 480;

      if (ticksPerQuarter === 1920) {
        detectedSffVersion = 'SFF2';
      }

      let pos = 8 + headerLen;
      let parsedTracks = 0;

      while (pos + 8 <= view.byteLength) {
        const chunkId = readAscii(view, pos, 4);
        const chunkLen = view.getUint32(pos + 4, false);
        const dataStart = pos + 8;
        const dataEnd = Math.min(dataStart + chunkLen, view.byteLength);

        if (chunkId === 'MTrk') {
          parsedTracks += 1;
          let p = dataStart;
          let tick = 0;
          let runningStatus = 0;

          while (p < dataEnd) {
            const delta = readVarLen(view, p);
            tick += delta.value;
            if (tick > maxTick) maxTick = tick;
            p = delta.next;
            if (p >= dataEnd) break;

            let status = view.getUint8(p);
            if (status < 0x80) {
              status = runningStatus;
            } else {
              p += 1;
              if (status < 0xf0) runningStatus = status;
            }

            if (status === 0xff) {
              if (p >= dataEnd) break;
              const metaType = view.getUint8(p);
              p += 1;
              const lenInfo = readVarLen(view, p);
              const metaLen = lenInfo.value;
              p = lenInfo.next;
              const metaEnd = Math.min(p + metaLen, dataEnd);

              if (metaType === 0x06 || metaType === 0x01 || metaType === 0x03) {
                const txt = readAscii(view, p, metaEnd - p).trim();
                if (txt === 'SFF2') detectedSffVersion = 'SFF2';
                else if (txt === 'SFF1' && detectedSffVersion === 'Unknown') detectedSffVersion = 'SFF1';
                else if (metaType === 0x06 && txt && txt !== 'SInt') {
                  const mapped = mapYamahaSectionName(txt);
                  const barEstimate = Math.floor(tick / (ticksPerQuarter * beatsPerBar)) + 1;
                  sectionMarkers.push({ name: txt, mappedTo: mapped, tick, barEstimate });
                }
              } else if (metaType === 0x51 && metaLen === 3 && p + 3 <= dataEnd) {
                const us = (view.getUint8(p) << 16) | (view.getUint8(p + 1) << 8) | view.getUint8(p + 2);
                if (us > 0 && !tempoFound) {
                  tempoBpm = Math.round(60_000_000 / us);
                  tempoFound = true;
                }
              } else if (metaType === 0x58 && metaLen >= 2 && p + 2 <= dataEnd) {
                const num = view.getUint8(p);
                const den = Math.pow(2, view.getUint8(p + 1));
                if (!timeSigFound) {
                  beatsPerBar = num;
                  timeSignature = `${num}/${den}`;
                  timeSigFound = true;
                }
              }
              p = metaEnd;
            } else if (status === 0xf0 || status === 0xf7) {
              sysexCount += 1;
              const lenInfo = readVarLen(view, p);
              p = Math.min(lenInfo.next + lenInfo.value, dataEnd);
            } else {
              const type = status & 0xf0;
              const ch = status & 0x0f;
              channelsUsed.add(ch + 1);
              const meta = ensureTrackMeta(ch);

              if (type === 0x90) {
                if (p + 1 >= dataEnd) break;
                const note = view.getUint8(p);
                const vel = view.getUint8(p + 1);
                p += 2;
                const key = `${ch}:${note}`;
                if (vel > 0) {
                  openNotes.set(key, { startTick: tick, vel });
                  meta.noteCount += 1;
                } else {
                  const open = openNotes.get(key);
                  if (open) {
                    rawNotes.push({
                      startTick: open.startTick,
                      endTick: Math.max(open.startTick + 30, tick),
                      ch,
                      note,
                      vel: open.vel,
                    });
                    openNotes.delete(key);
                  }
                }
              } else if (type === 0x80) {
                if (p + 1 >= dataEnd) break;
                const note = view.getUint8(p);
                p += 2;
                const key = `${ch}:${note}`;
                const open = openNotes.get(key);
                if (open) {
                  rawNotes.push({
                    startTick: open.startTick,
                    endTick: Math.max(open.startTick + 30, tick),
                    ch,
                    note,
                    vel: open.vel,
                  });
                  openNotes.delete(key);
                }
              } else if (type === 0xb0) {
                if (p + 1 >= dataEnd) break;
                const cc = view.getUint8(p);
                const val = view.getUint8(p + 1);
                p += 2;
                rawControls.push({ tick, channel: ch, controller: cc, value: val });
                if (cc === 0) meta.bankMsb = val;
                else if (cc === 32) meta.bankLsb = val;
                else if (cc === 7) meta.volume = val;
                else if (cc === 10) meta.pan = val;
                else if (cc === 91) meta.reverb = val;
                else if (cc === 93) meta.chorus = val;
              } else if (type === 0xc0) {
                if (p >= dataEnd) break;
                meta.program = view.getUint8(p);
                p += 1;
              } else if (type === 0xd0) {
                p += 1;
              } else if (type === 0xa0 || type === 0xe0) {
                p += 2;
              } else {
                break;
              }
            }
          }
        } else if (chunkId === 'CASM') {
          hasCasmChunk = true;
          casmSizeBytes = chunkLen;
          const res = parseCasmChunk(view, dataStart, dataEnd);
          rawCsegs = res.csegs;
          csegCount = res.csegCount;
          ctabCount = res.ctabCount;
        }

        if (dataEnd <= pos + 8 && chunkLen > 0) break;
        pos = dataStart + chunkLen;
      }

      // Close any hanging notes cleanly at end of file
      openNotes.forEach((open, key) => {
        const [chStr, noteStr] = key.split(':');
        rawNotes.push({
          startTick: open.startTick,
          endTick: Math.max(open.startTick + ticksPerQuarter, maxTick),
          ch: Number(chStr),
          note: Number(noteStr),
          vel: open.vel,
        });
      });

      if (parsedTracks === 0) {
        errors.push('No readable MTrk MIDI track chunks found.');
      }
    } else {
      errors.push('Missing MThd header. File is not a valid Yamaha .STY / MIDI binary.');
    }

    // Build default CASM rules map across channels
    const defaultRules: Record<number, CasmChannelRule> = {};
    trackMetaMap.forEach((_, ch) => {
      defaultRules[ch] = createDefaultCasmRule(ch);
    });
    rawCsegs.forEach((seg) => {
      seg.rules.forEach((rule) => {
        defaultRules[rule.sourceChannel] = rule;
        const meta = trackMetaMap.get(rule.sourceChannel);
        if (meta) {
          meta.name = rule.name || meta.name;
          meta.role = rule.role;
          meta.isDrum = rule.ntr === 'root_fixed' || rule.role === 'rhythm_main' || rule.role === 'rhythm_sub';
        }
      });
    });

    // Slice MIDI events into playable style sections
    const sortedMarkers = [...sectionMarkers].sort((a, b) => a.tick - b.tick);
    const sections: Partial<Record<ArrangerSectionId, ParsedStyleSection>> = {};
    const barTicks = ticksPerQuarter * (timeSignature === '6/8' ? 3 : beatsPerBar);

    const resolveRulesForSection = (originalName: string): Record<number, CasmChannelRule> => {
      const merged: Record<number, CasmChannelRule> = { ...defaultRules };
      for (const cseg of rawCsegs) {
        const hit = cseg.sectionNames.some(
          (n) => n.toLowerCase() === originalName.toLowerCase()
        );
        if (hit) {
          cseg.rules.forEach((r) => {
            merged[r.sourceChannel] = r;
          });
        }
      }
      return merged;
    };

    if (sortedMarkers.length > 0) {
      for (let i = 0; i < sortedMarkers.length; i += 1) {
        const cur = sortedMarkers[i];
        const nextTick = i + 1 < sortedMarkers.length ? sortedMarkers[i + 1].tick : maxTick;
        if (cur.mappedTo === 'unknown') continue;
        // Skip duplicate Fill slots if already populated
        if (sections[cur.mappedTo] && cur.mappedTo === 'fill') continue;

        const rawLen = Math.max(barTicks, nextTick - cur.tick);
        const bars = Math.max(1, Math.round(rawLen / barTicks));
        const lengthTicks = bars * barTicks;

        const notes: StyleNoteEvent[] = rawNotes
          .filter((n) => n.startTick >= cur.tick && n.startTick < cur.tick + lengthTicks)
          .map((n) => ({
            tick: n.startTick - cur.tick,
            durationTicks: Math.min(lengthTicks, n.endTick - n.startTick),
            channel: n.ch,
            midiNote: n.note,
            velocity: n.vel,
          }))
          .sort((a, b) => a.tick - b.tick);

        const controls: StyleControlEvent[] = rawControls
          .filter((c) => c.tick >= cur.tick && c.tick < cur.tick + lengthTicks)
          .map((c) => ({ ...c, tick: c.tick - cur.tick }));

        sections[cur.mappedTo] = {
          id: cur.mappedTo,
          originalName: cur.name,
          startTick: cur.tick,
          endTick: cur.tick + lengthTicks,
          lengthTicks,
          bars,
          notes,
          controls,
          channelRules: resolveRulesForSection(cur.name),
        };
      }
    } else if (rawNotes.length > 0) {
      // Fallback: expose entire MIDI phrase as Main A so user can still audition/diagnose
      const bars = Math.max(1, Math.round(maxTick / barTicks));
      const lengthTicks = bars * barTicks;
      sections.mainA = {
        id: 'mainA',
        originalName: 'Main A (Unmarked)',
        startTick: 0,
        endTick: lengthTicks,
        lengthTicks,
        bars,
        notes: rawNotes.map((n) => ({
          tick: n.startTick,
          durationTicks: n.endTick - n.startTick,
          channel: n.ch,
          midiNote: n.note,
          velocity: n.vel,
        })),
        controls: rawControls,
        channelRules: defaultRules,
      };
    }

    if (isValidMidiHeader && !hasCasmChunk) {
      warnings.push('No CASM chunk detected — default Yamaha channel transposition rules (Root Fixed Ch 9–10, Bass Ch 11) applied.');
    }
    if (isValidMidiHeader && Object.keys(sections).length === 0) {
      warnings.push('No Yamaha section markers found (Intro A, Main A–D, Fill In, Ending).');
    }
    if (detectedSffVersion === 'SFF2') {
      warnings.push('SFF2 style detected (Ctb2 / 1920 TPQ). Guitar tracks use range-constrained chord voicing fallback in browser preview.');
    }
    if (sysexCount > 0) {
      warnings.push(`${sysexCount} Yamaha XG/DSP SysEx messages logged in diagnostics (sound character uses Web Audio synth in browser).`);
    }

    const compatibilityLevel: YamahaParseReport['compatibilityLevel'] =
      !isValidMidiHeader || errors.length > 0
        ? 'unsupported'
        : hasCasmChunk && Object.keys(sections).length >= 3
        ? 'high'
        : 'partial';

    const report: YamahaParseReport = {
      fileName,
      fileSizeBytes: buffer.byteLength,
      isValidMidiHeader,
      smfFormat,
      trackCount,
      ticksPerQuarter,
      detectedSffVersion,
      hasCasmChunk,
      casmSizeBytes,
      csegCount,
      ctabCount,
      tempoBpm: tempoFound ? tempoBpm : null,
      timeSignature: timeSigFound ? timeSignature : null,
      sections: sectionMarkers.slice(0, 32),
      channelsUsed: Array.from(channelsUsed).sort((a, b) => a - b),
      compatibilityLevel,
      warnings,
      errors,
    };

    return {
      id: `sty_imp_${Date.now()}`,
      name: fileName.replace(/\.(sty|prs|sst|bcs|mid)$/i, ''),
      format: detectedSffVersion === 'SFF2' ? 'yamaha_sff2' : 'yamaha_sff1',
      ticksPerQuarter,
      tempoBpm,
      timeSignature: timeSignature === '6/8' ? '6/8' : '4/4',
      beatsPerBar: timeSignature === '6/8' ? 3 : beatsPerBar,
      tracks: Array.from(trackMetaMap.values()).sort((a, b) => a.channel - b.channel),
      sections,
      defaultRules,
      sysexCount,
      totalNotes: rawNotes.length,
      yamahaReport: report,
    };
  },
};

export function parseYamahaStyBuffer(fileName: string, buffer: ArrayBuffer): YamahaParseReport {
  return yamahaStyleAdapter.parse(fileName, buffer).yamahaReport!;
}
