/**
 * Lightweight, zero-dependency, offline QR Code generator (Byte mode, ECC Level M)
 * Supports URLs up to ~100 bytes (Versions 1-6) — ideal for LAN URLs like
 * http://192.168.1.42:8080/controller
 */
(function (global) {
  "use strict";

  // Galois Field GF(256) with primitive polynomial 0x11d
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const buf = new Uint8Array(data.length + ecCount);
    buf.set(data);
    for (let i = 0; i < data.length; i++) {
      const factor = buf[i];
      if (factor !== 0) {
        for (let j = 0; j < gen.length; j++) {
          buf[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return buf.slice(data.length);
  }

  // Version specs for ECC Level L (max capacity, simple 1-block for V1-V5, 2-block for V6)
  // Using ECC Level L gives plenty of room and fast scanning on TV screens.
  const VERSIONS = [
    null,
    { size: 21, totalCodewords: 26, ecPerBlock: 7, blocks: 1, align: [] },
    { size: 25, totalCodewords: 44, ecPerBlock: 10, blocks: 1, align: [6, 18] },
    { size: 29, totalCodewords: 70, ecPerBlock: 15, blocks: 1, align: [6, 22] },
    { size: 33, totalCodewords: 100, ecPerBlock: 20, blocks: 1, align: [6, 26] },
    { size: 37, totalCodewords: 134, ecPerBlock: 26, blocks: 1, align: [6, 30] },
    { size: 41, totalCodewords: 172, ecPerBlock: 18, blocks: 2, align: [6, 34] },
  ];

  function encodeData(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    while (ver <= 6) {
      const spec = VERSIONS[ver];
      const dataCap = spec.totalCodewords - spec.ecPerBlock * spec.blocks;
      // 4 bits mode + 8 bits length + 8*N data + 4 bits terminator
      if (bytes.length + 2 <= dataCap) break;
      ver++;
    }
    if (ver > 6) throw new Error("URL too long for QR");

    const spec = VERSIONS[ver];
    const dataCap = spec.totalCodewords - spec.ecPerBlock * spec.blocks;

    // Bit buffer
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    // Terminator
    const maxBits = dataCap * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }
    const padBytes = [0xec, 0x11];
    let p = 0;
    while (codewords.length < dataCap) {
      codewords.push(padBytes[p++ & 1]);
    }

    // Split into blocks & interleave
    const dataBlocks = [];
    const ecBlocks = [];
    const blockLen = Math.floor(dataCap / spec.blocks);
    for (let b = 0; b < spec.blocks; b++) {
      const slice = codewords.slice(b * blockLen, (b + 1) * blockLen);
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }

    const finalBytes = [];
    for (let i = 0; i < blockLen; i++) {
      for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
    }

    return { ver, spec, finalBytes };
  }

  function buildMatrix(text) {
    const { spec, finalBytes } = encodeData(text);
    const n = spec.size;
    const mat = Array.from({ length: n }, () => new Int8Array(n)); // 0=empty, 1=black, -1=white
    const isFunc = Array.from({ length: n }, () => new Uint8Array(n));

    const setMod = (r, c, dark) => {
      if (r < 0 || c < 0 || r >= n || c >= n) return;
      mat[r][c] = dark ? 1 : -1;
      isFunc[r][c] = 1;
    };

    // Finder patterns + separators
    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || c < 0 || r >= n || c >= n) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark =
            inOuter &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, dark);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    // Alignment patterns
    const align = spec.align;
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        const r0 = align[i], c0 = align[j];
        if (isFunc[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(r0 + dr, c0 + dc, dark);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < n - 8; i++) {
      if (!isFunc[6][i]) setMod(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setMod(i, 6, i % 2 === 0);
    }

    // Reserve format info areas + dark module
    for (let i = 0; i < 9; i++) {
      if (!isFunc[8][i]) isFunc[8][i] = 1;
      if (!isFunc[i][8]) isFunc[i][8] = 1;
    }
    for (let i = n - 8; i < n; i++) {
      isFunc[8][i] = 1;
      isFunc[i][8] = 1;
    }
    setMod(n - 8, 8, true);

    // Place data bits in zig-zag
    let bitIdx = 0;
    const totalBits = finalBytes.length * 8;
    let upward = true;
    for (let col = n - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < n; step++) {
        const r = upward ? n - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!isFunc[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            // Apply mask pattern 0: (r + c) % 2 === 0
            if ((r + c) % 2 === 0) bit ^= 1;
            mat[r][c] = bit ? 1 : -1;
          }
        }
      }
      upward = !upward;
    }

    // Write format info for ECC Level L (01) + Mask 0 (000) -> data = 01000
    // Precomputed BCH(15,5) masked with 101010000010010 -> 0x77C4
    const fmt = 0x77c4;
    for (let i = 0; i <= 5; i++) setMod(8, i, ((fmt >>> (14 - i)) & 1) === 1);
    setMod(8, 7, ((fmt >>> 8) & 1) === 1);
    setMod(8, 8, ((fmt >>> 7) & 1) === 1);
    setMod(7, 8, ((fmt >>> 6) & 1) === 1);
    for (let i = 9; i < 15; i++) setMod(14 - i, 8, ((fmt >>> (14 - i)) & 1) === 1);

    for (let i = 0; i < 8; i++) setMod(8, n - 1 - i, ((fmt >>> i) & 1) === 1);
    for (let i = 8; i < 15; i++) setMod(n - 15 + i, 8, ((fmt >>> i) & 1) === 1);

    return mat;
  }

  function renderToCanvas(canvas, text, opts) {
    const options = Object.assign({ fg: "#111118", bg: "#ffffff", margin: 3 }, opts);
    const mat = buildMatrix(text);
    const n = mat.length;
    const total = n + options.margin * 2;
    const size = canvas.width || 220;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const cell = size / total;

    ctx.fillStyle = options.bg;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = options.fg;

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c] === 1) {
          const x = Math.floor((c + options.margin) * cell);
          const y = Math.floor((r + options.margin) * cell);
          const w = Math.ceil((c + 1 + options.margin) * cell) - x;
          const h = Math.ceil((r + 1 + options.margin) * cell) - y;
          ctx.fillRect(x, y, w, h);
        }
      }
    }
  }

  global.MiniQR = { renderToCanvas, buildMatrix };
})(window);
