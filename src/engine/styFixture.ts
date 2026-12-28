/**
 * Generates a real, spec-compliant Yamaha SFF1/CASM test .STY binary in memory
 * strictly for unit testing & verifying GENDEV's binary parser, CASM decoder,
 * NTR/NTT/RTR conversion engine, and live playback pipeline.
 * Clearly labeled as a "Test Fixture" — never represented as a genuine PSR-S670 factory file.
 */
function writeU32(arr: number[], val: number): void {
  arr.push((val >> 24) & 0xff, (val >> 16) & 0xff, (val >> 8) & 0xff, val & 0xff);
}
function writeU16(arr: number[], val: number): void {
  arr.push((val >> 8) & 0xff, val & 0xff);
}
function writeVarLen(arr: number[], val: number): void {
  const bytes = [val & 0x7f];
  let v = val >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  arr.push(...bytes);
}
function writeAscii(arr: number[], str: string, padTo?: number): void {
  for (let i = 0; i < (padTo ?? str.length); i += 1) {
    arr.push(i < str.length ? str.charCodeAt(i) : 0x20);
  }
}
function metaEvent(delta: number, type: number, data: number[]): number[] {
  const out: number[] = [];
  writeVarLen(out, delta);
  out.push(0xff, type);
  writeVarLen(out, data.length);
  out.push(...data);
  return out;
}
function asciiBytes(s: string): number[] {
  return Array.from(s).map((c) => c.charCodeAt(0));
}

export function buildTestYamahaStyFixture(): ArrayBuffer {
  const tpq = 480;
  const bar = tpq * 4;
  const track: number[] = [];

  // SFF1 init + Tempo 74 BPM + 4/4
  const tempoUs = Math.round(60_000_000 / 74);
  track.push(...metaEvent(0, 0x06, asciiBytes('SFF1')));
  track.push(...metaEvent(0, 0x51, [(tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff]));
  track.push(...metaEvent(0, 0x58, [4, 2, 24, 8]));

  // Program Changes: Ch 11 (idx 10) Electric Bass (33), Ch 12 (idx 11) Piano (0), Ch 14 (idx 13) Warm Pad (89)
  track.push(0x00, 0xc0 | 10, 33);
  track.push(0x00, 0xc0 | 11, 0);
  track.push(0x00, 0xc0 | 13, 89);

  // Schedule helper collecting absolute ticks
  const evts: Array<{ tick: number; bytes: number[] }> = [];
  const addNote = (tick: number, dur: number, ch: number, note: number, vel: number) => {
    evts.push({ tick, bytes: [0x90 | ch, note, vel] });
    evts.push({ tick: tick + dur, bytes: [0x80 | ch, note, 0] });
  };
  const addMarker = (tick: number, name: string) => {
    evts.push({ tick, bytes: [0xff, 0x06, name.length, ...asciiBytes(name)] });
  };

  // Intro A (2 bars)
  addMarker(0, 'Intro A');
  addNote(0, bar, 13, 60, 72); // C4 pad
  addNote(0, bar, 13, 64, 72); // E4 pad
  addNote(0, bar, 13, 67, 72); // G4 pad
  addNote(0, bar, 13, 71, 68); // B4 pad
  addNote(0, 400, 10, 36, 92); // C2 bass
  addNote(bar, 400, 10, 43, 84); // G2 bass
  addNote(bar, bar - 60, 11, 60, 82);
  addNote(bar, bar - 60, 11, 64, 82);
  addNote(bar, bar - 60, 11, 67, 82);
  addNote(bar + 480, 380, 11, 71, 76);

  // Main A (1 bar — Worship Ballad pattern recorded in C Maj7)
  const mainA = bar * 2;
  addMarker(mainA, 'Main A');
  [0, 480, 960, 1440].forEach((off, i) => {
    addNote(mainA + off, 120, 9, 42, i % 2 === 0 ? 78 : 54); // hi-hat closed
  });
  addNote(mainA + 0, 160, 9, 36, 108); // kick
  addNote(mainA + 480, 120, 9, 37, 76); // rimshot
  addNote(mainA + 960, 160, 9, 36, 92); // kick
  addNote(mainA + 1440, 120, 9, 37, 82); // rimshot
  addNote(mainA + 0, 900, 10, 36, 102); // bass C2
  addNote(mainA + 960, 900, 10, 43, 86); // bass G2
  [0, 480, 960, 1440].forEach((off) => {
    addNote(mainA + off, 420, 11, 60, 80); // C4
    addNote(mainA + off, 420, 11, 64, 78); // E4
    addNote(mainA + off, 420, 11, 67, 76); // G4
  });
  addNote(mainA + 0, bar - 40, 13, 60, 68);
  addNote(mainA + 0, bar - 40, 13, 64, 68);
  addNote(mainA + 0, bar - 40, 13, 67, 68);
  addNote(mainA + 0, bar - 40, 13, 71, 64);

  // Main B (1 bar — full snare & crash feel)
  const mainB = bar * 3;
  addMarker(mainB, 'Main B');
  addNote(mainB, 400, 9, 49, 88); // crash
  [0, 240, 480, 720, 960, 1200, 1440, 1680].forEach((off, i) => {
    addNote(mainB + off, 100, 9, 42, i % 2 === 0 ? 84 : 52);
  });
  addNote(mainB + 0, 160, 9, 36, 114);
  addNote(mainB + 480, 160, 9, 38, 102); // snare
  addNote(mainB + 960, 160, 9, 36, 104);
  addNote(mainB + 1440, 160, 9, 38, 106); // snare
  addNote(mainB + 0, 700, 10, 36, 108);
  addNote(mainB + 720, 220, 10, 43, 82);
  addNote(mainB + 960, 700, 10, 36, 98);
  addNote(mainB + 1680, 220, 10, 43, 86);
  [0, 480, 960, 1440].forEach((off) => {
    addNote(mainB + off, 380, 11, 60, 92);
    addNote(mainB + off, 380, 11, 64, 90);
    addNote(mainB + off, 380, 11, 67, 88);
    addNote(mainB + off, 380, 11, 71, 80);
  });
  addNote(mainB + 0, bar - 40, 13, 60, 76);
  addNote(mainB + 0, bar - 40, 13, 64, 76);
  addNote(mainB + 0, bar - 40, 13, 67, 76);

  // Fill In AA (1 bar)
  const fillA = bar * 4;
  addMarker(fillA, 'Fill In AA');
  addNote(fillA + 0, 150, 9, 36, 110);
  addNote(fillA + 480, 150, 9, 38, 95);
  addNote(fillA + 960, 150, 9, 48, 102); // hi tom
  addNote(fillA + 1200, 150, 9, 47, 104);
  addNote(fillA + 1440, 150, 9, 43, 108); // low tom
  addNote(fillA + 1680, 150, 9, 38, 112); // snare lead-in
  addNote(fillA + 0, bar - 40, 10, 36, 100);
  addNote(fillA + 0, bar - 40, 13, 60, 78);

  // Ending A (1 bar)
  const endA = bar * 5;
  addMarker(endA, 'Ending A');
  addNote(endA, 600, 9, 49, 98);
  addNote(endA, 300, 9, 36, 105);
  addNote(endA, bar - 40, 10, 36, 98);
  addNote(endA, bar - 40, 11, 60, 92);
  addNote(endA, bar - 40, 11, 64, 90);
  addNote(endA, bar - 40, 11, 67, 88);
  addNote(endA, bar - 40, 13, 60, 82);
  addNote(endA, bar - 40, 13, 64, 82);
  addNote(endA, bar - 40, 13, 67, 82);

  evts.sort((a, b) => a.tick - b.tick);
  let lastTick = 0;
  for (const e of evts) {
    writeVarLen(track, Math.max(0, e.tick - lastTick));
    lastTick = e.tick;
    track.push(...e.bytes);
  }
  track.push(0x00, 0xff, 0x2f, 0x00); // EOT

  // Build authentic CASM -> CSEG -> Sdec + Ctab blocks
  const makeCtab = (
    ch: number,
    name: string,
    ntr: number,
    ntt: number,
    highKey: number,
    lowLimit: number,
    highLimit: number,
    rtr: number
  ): number[] => {
    const body: number[] = [ch];
    writeAscii(body, name, 8);
    body.push(ch); // dest ch
    body.push(1); // editable
    body.push(0x0f, 0xff); // note mute bits
    body.push(0xff, 0xff, 0xff, 0xff, 0xff); // chord mute (5 bytes)
    body.push(0); // Source Root: C
    body.push(1); // Source Chord: Maj7
    body.push(ntr); // NTR
    body.push(ntt); // NTT
    body.push(highKey); // High Key (F=5)
    body.push(lowLimit); // Note Limit Low
    body.push(highLimit); // Note Limit High
    body.push(rtr); // RTR
    body.push(0); // special

    const chunk: number[] = [];
    writeAscii(chunk, 'Ctab');
    writeU32(chunk, body.length);
    chunk.push(...body);
    return chunk;
  };

  const sdecText = 'Intro A,Main A,Main B,Fill In AA,Ending A';
  const sdecChunk: number[] = [];
  writeAscii(sdecChunk, 'Sdec');
  writeU32(sdecChunk, sdecText.length);
  writeAscii(sdecChunk, sdecText);

  const csegBody: number[] = [
    ...sdecChunk,
    ...makeCtab(9, 'Rhythm', 1, 0, 5, 0, 127, 3),        // Root Fixed, Bypass, Retrigger
    ...makeCtab(10, 'Bass', 0, 0x81, 5, 28, 52, 4),      // Root Transposed, Melody + Bass On, Retrig to Root
    ...makeCtab(11, 'Piano', 0, 2, 5, 52, 81, 1),        // Root Transposed, Chord, Pitch Shift
    ...makeCtab(13, 'WarmPad', 0, 2, 5, 55, 79, 1),      // Root Transposed, Chord, Pitch Shift
  ];

  const csegChunk: number[] = [];
  writeAscii(csegChunk, 'CSEG');
  writeU32(csegChunk, csegBody.length);
  csegChunk.push(...csegBody);

  const casmChunk: number[] = [];
  writeAscii(casmChunk, 'CASM');
  writeU32(casmChunk, csegChunk.length);
  casmChunk.push(...csegChunk);

  const file: number[] = [];
  writeAscii(file, 'MThd');
  writeU32(file, 6);
  writeU16(file, 0); // Format 0
  writeU16(file, 1); // 1 track
  writeU16(file, tpq);
  writeAscii(file, 'MTrk');
  writeU32(file, track.length);
  file.push(...track);
  file.push(...casmChunk);

  return new Uint8Array(file).buffer;
}
