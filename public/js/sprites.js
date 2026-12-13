/**
 * Road Rash TV — High-Detail 32-Bit Era Sprite & Panorama Renderer
 * Features anatomically proportioned sportbike + tucked leather rider across 7 lean frames,
 * detailed crash + sprinting run-back, realistic 90s front/rear traffic vehicles,
 * lush organic California scenery, and pre-rendered parallax sky/mountain panoramas.
 */
(function (global) {
  "use strict";

  const bikeCache = new Map();
  const carCache = new Map();
  const propCache = new Map();
  const panoCache = new Map();

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function shadeHex(hex, amt) {
    let col = (hex || "#888888").replace("#", "");
    if (col.length === 3) {
      col = col[0] + col[0] + col[1] + col[1] + col[2] + col[2];
    }
    const num = parseInt(col, 16) || 0;
    const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amt));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (num & 255) + amt));
    return `rgb(${r},${g},${b})`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  // ==================== PROCEDURAL FBM & 3D NORMAL-LIT PANORAMA SHADER ====================
  let NOISE_LUT = null;
  function ensureNoiseLut() {
    if (NOISE_LUT) return NOISE_LUT;
    NOISE_LUT = new Float32Array(256 * 256);
    let s = 13371337;
    for (let i = 0; i < 65536; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      NOISE_LUT[i] = (s >>> 8) / 16777216;
    }
    return NOISE_LUT;
  }

  function hexToRgb(hex) {
    let col = (hex || "#888888").replace("#", "");
    if (col.length === 3) col = col[0] + col[0] + col[1] + col[1] + col[2] + col[2];
    const n = parseInt(col, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function sampleNoise(lut, x, y, periodMask) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & periodMask;
    const x1 = (xi + 1) & periodMask;
    const y0 = (yi & 255) << 8;
    const y1 = ((yi + 1) & 255) << 8;
    const a = lut[y0 + x0];
    const b = lut[y0 + x1];
    const c = lut[y1 + x0];
    const d = lut[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbm2(lut, x, y, octaves, basePeriod) {
    let sum = 0;
    let amp = 0.5;
    let fx = x;
    let fy = y;
    let per = basePeriod || 256;
    for (let i = 0; i < octaves; i++) {
      sum += sampleNoise(lut, fx, fy, (per - 1) & 255) * amp;
      fx *= 2;
      fy *= 2;
      per *= 2;
      amp *= 0.5;
    }
    return sum;
  }

  function ridged2(lut, x, y, octaves, basePeriod) {
    let sum = 0;
    let amp = 0.55;
    let weight = 1.0;
    let fx = x;
    let fy = y;
    let per = basePeriod || 256;
    for (let i = 0; i < octaves; i++) {
      let n = 1.0 - Math.abs(sampleNoise(lut, fx, fy, (per - 1) & 255) * 2.0 - 1.0);
      n = n * n * weight;
      weight = Math.max(0.25, Math.min(1.0, n * 1.8));
      sum += n * amp;
      fx *= 2;
      fy *= 2;
      per *= 2;
      amp *= 0.48;
    }
    return sum;
  }

  function getPanorama(cfg) {
    const key = `pano_hd2_${cfg.id}`;
    if (panoCache.has(key)) return panoCache.get(key);

    const W = 1280;
    const H = 320;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");
    if (!ctx.createImageData) {
      panoCache.set(key, c);
      return c;
    }

    const lut = ensureNoiseLut();
    const img = ctx.createImageData(W, H);
    const data = img.data;

    const topRgb = hexToRgb(cfg.skyTop);
    const midRgb = hexToRgb(cfg.skyMid);
    const botRgb = hexToRgb(cfg.skyBot);
    const sunRgb = hexToRgb(cfg.sunColor);
    const mtnRgb = hexToRgb(cfg.mountainColor);
    const footRgb = hexToRgb(cfg.foothillColor);
    const [fogR, fogG, fogB] = cfg.fogRgb;

    const sunX = W * (cfg.sunXFrac || 0.68);
    const sunY = H * (cfg.citySkyline ? 0.30 : 0.63);
    const isNight = !!cfg.citySkyline;
    const hasSnow = !!cfg.snowCaps;
    const seedOff = cfg.id * 32;

    // Precompute 3 layered 100% seamless mountain silhouette heights across W
    const farRidgeY = new Float32Array(W);
    const midRidgeY = new Float32Array(W);
    const nearRidgeY = new Float32Array(W);

    if (!isNight) {
      for (let x = 0; x < W; x++) {
        const uFar = (x / W) * 8;
        const uMid = (x / W) * 16;
        const uNear = (x / W) * 32;
        const hFar = ridged2(lut, uFar, 11.3 + seedOff, 5, 8);
        const hMid = ridged2(lut, uMid, 47.7 + seedOff, 4, 16);
        const hNear = fbm2(lut, uNear, 93.1 + seedOff, 4, 32);
        farRidgeY[x] = H - 36 - hFar * (hasSnow ? 148 : 124);
        midRidgeY[x] = H - 22 - hMid * 82;
        nearRidgeY[x] = H - 10 - hNear * 46;
      }
    }

    const sunDirX = (cfg.sunXFrac || 0.68) > 0.5 ? 0.68 : -0.68;
    const sunDirY = -0.45;
    const sunDirZ = 0.58;

    for (let y = 0; y < H; y++) {
      const ty = y / (H - 1);
      let baseR, baseG, baseB;
      if (ty < 0.58) {
        const k = Math.pow(ty / 0.58, 0.9);
        baseR = topRgb[0] + (midRgb[0] - topRgb[0]) * k;
        baseG = topRgb[1] + (midRgb[1] - topRgb[1]) * k;
        baseB = topRgb[2] + (midRgb[2] - topRgb[2]) * k;
      } else {
        const k = (ty - 0.58) / 0.42;
        baseR = midRgb[0] + (botRgb[0] - midRgb[0]) * k;
        baseG = midRgb[1] + (botRgb[1] - midRgb[1]) * k;
        baseB = midRgb[2] + (botRgb[2] - midRgb[2]) * k;
      }

      for (let x = 0; x < W; x++) {
        let r = baseR;
        let g = baseG;
        let b = baseB;

        let dxSun = Math.abs(x - sunX);
        if (dxSun > W * 0.5) dxSun = W - dxSun;
        const dyRaw = y - sunY;
        const distDisc = Math.sqrt(dxSun * dxSun + dyRaw * dyRaw);
        const distCorona = Math.sqrt(dxSun * dxSun + dyRaw * dyRaw * 1.45);

        // Perfectly circular Sun / Moon disc + atmospheric Mie corona
        const discRad = isNight ? 14 : 21;
        const sunCorona = Math.max(0, 1 - (distCorona - discRad) / 260);
        if (distDisc < discRad) {
          r = sunRgb[0];
          g = sunRgb[1];
          b = sunRgb[2];
        } else if (sunCorona > 0) {
          const glow = Math.pow(sunCorona, isNight ? 3.4 : 2.3) * (isNight ? 0.42 : 0.78);
          r += (sunRgb[0] - r) * glow;
          g += (sunRgb[1] - g) * glow;
          b += (sunRgb[2] - b) * glow;
        }

        // Seamless Volumetric Ray-Lit FBM Clouds
        if (!isNight && y < H - 18) {
          const skyDepth = 1.0 / (0.18 + ty * 0.95);
          const cu = (x / W) * 16;
          const cv = skyDepth * 2.8 + seedOff * 0.5;
          const dens = fbm2(lut, cu, cv, 5, 16);
          const thresh = 0.47 + ty * 0.09;
          if (dens > thresh) {
            const cAlpha = Math.min(0.92, (dens - thresh) * 3.4) * Math.max(0, 1 - Math.pow(ty, 3.2));
            const sunShift = Math.sin(((sunX - x) / W) * Math.PI * 2) * 0.34;
            const densSun = fbm2(lut, cu + sunShift, cv - 0.28, 4, 16);
            const lit = Math.max(0, Math.min(1, 0.58 + (dens - densSun) * 2.8));
            const mieRim = Math.pow(Math.max(0, 1 - distCorona / 340), 2.0) * 0.45;

            const shadowR = fogR * 0.48 + midRgb[0] * 0.28;
            const shadowG = fogG * 0.46 + midRgb[1] * 0.25;
            const shadowB = fogB * 0.52 + topRgb[2] * 0.32;
            const hiR = Math.min(255, sunRgb[0] * 0.72 + 75);
            const hiG = Math.min(255, sunRgb[1] * 0.68 + 70);
            const hiB = Math.min(255, fogB * 0.45 + 145);

            const kLit = Math.min(1, lit + mieRim);
            const cr = shadowR + (hiR - shadowR) * kLit;
            const cg = shadowG + (hiG - shadowG) * kLit;
            const cb = shadowB + (hiB - shadowB) * kLit;

            r += (cr - r) * cAlpha;
            g += (cg - g) * cAlpha;
            b += (cb - b) * cAlpha;
          }
        } else if (isNight && y < H * 0.72) {
          const cu = (x / W) * 16;
          const cv = ty * 6.0 + 12;
          const nCloud = fbm2(lut, cu, cv, 4, 16);
          if (nCloud > 0.56) {
            const ca = (nCloud - 0.56) * 0.85;
            r += (58 - r) * ca;
            g += (44 - g) * ca;
            b += (96 - b) * ca;
          }
        }

        // Seamless 3D Normal-Mapped Multifractal Mountain Ranges
        if (!isNight) {
          let layer = -1;
          let topY = H;
          if (y >= nearRidgeY[x]) {
            layer = 2;
            topY = nearRidgeY[x];
          } else if (y >= midRidgeY[x]) {
            layer = 1;
            topY = midRidgeY[x];
          } else if (y >= farRidgeY[x]) {
            layer = 0;
            topY = farRidgeY[x];
          }

          if (layer >= 0) {
            const freqX = layer === 0 ? 16 : layer === 1 ? 32 : 64;
            const u = (x / W) * freqX;
            const v = (y / H) * (freqX * 0.55) + seedOff + layer * 19;
            const eps = 0.14;
            const h0 = layer === 2 ? fbm2(lut, u, v, 4, freqX) : ridged2(lut, u, v, 4, freqX);
            const hx = layer === 2 ? fbm2(lut, u + eps, v, 4, freqX) : ridged2(lut, u + eps, v, 4, freqX);
            const hy = layer === 2 ? fbm2(lut, u, v + eps, 4, freqX) : ridged2(lut, u, v + eps, 4, freqX);

            // Macro ridge slope + micro rock facet normal
            const xPrev = (x - 2 + W) % W;
            const xNext = (x + 2) % W;
            const ridgeArr = layer === 0 ? farRidgeY : layer === 1 ? midRidgeY : nearRidgeY;
            const macroDx = (ridgeArr[xNext] - ridgeArr[xPrev]) * 0.18;

            let nx = -((hx - h0) / eps) * 1.35 - macroDx;
            let ny = -((hy - h0) / eps) * 1.1 - 0.35;
            let nz = 1.0;
            const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
            nx *= invLen;
            ny *= invLen;
            nz *= invLen;

            const ndotl = Math.max(0, nx * sunDirX + ny * sunDirY + nz * sunDirZ);
            const baseCol = layer === 2 ? footRgb : mtnRgb;

            // Rock / Forest albedo with altitude variation
            const relDepth = (y - topY) / Math.max(1, H - topY);
            let mr = baseCol[0] * (0.72 + h0 * 0.55);
            let mg = baseCol[1] * (0.72 + h0 * 0.55);
            let mb = baseCol[2] * (0.76 + h0 * 0.50);

            // Realistic snowpack on high alpine peaks (avoiding sheer vertical cliff faces!)
            if (hasSnow && layer === 0) {
              const altSnow = 1.0 - relDepth * 1.55 + (h0 - 0.45) * 0.55;
              const slopeFlat = Math.max(0, 1.0 - Math.abs(nx) * 1.15);
              const snowMask = Math.max(0, Math.min(1, (altSnow * slopeFlat - 0.22) * 3.2));
              mr += (242 - mr) * snowMask;
              mg += (247 - mg) * snowMask;
              mb += (255 - mb) * snowMask;
            }

            // Direct warm sun + cool sky ambient bounce lighting
            const sunIntensity = 0.32 + Math.pow(ndotl, 1.25) * 0.95;
            const ambSky = 0.22;
            mr = mr * sunIntensity * (sunRgb[0] / 255) + topRgb[0] * ambSky;
            mg = mg * sunIntensity * (sunRgb[1] / 255) + topRgb[1] * ambSky;
            mb = mb * sunIntensity * (sunRgb[2] / 255) + topRgb[2] * ambSky;

            // Aerial perspective depth haze (far peaks blend more into horizon scatter)
            const hazeAmt = layer === 0 ? 0.46 : layer === 1 ? 0.26 : 0.10;
            r = mr + (fogR - mr) * hazeAmt;
            g = mg + (fogG - mg) * hazeAmt;
            b = mb + (fogB - mb) * hazeAmt;
          }
        }

        // Smooth bottom horizon atmospheric scattering blend
        if (y > H - 40) {
          const hk = Math.pow((y - (H - 40)) / 40, 1.5) * (isNight ? 0.42 : 0.58);
          r += (fogR - r) * hk;
          g += (fogG - g) * hk;
          b += (fogB - b) * hk;
        }

        const idx = (y * W + x) * 4;
        data[idx] = Math.max(0, Math.min(255, r));
        data[idx + 1] = Math.max(0, Math.min(255, g));
        data[idx + 2] = Math.max(0, Math.min(255, b));
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);

    // Night Stars & Detailed Multi-Depth Illuminated Downtown Skyscraper Skyline
    if (isNight) {
      for (let i = 0; i < 140; i++) {
        const sx = (i * 197 + 13) % W;
        const sy = (i * 73 + 7) % Math.floor(H * 0.62);
        const br = i % 7 === 0 ? 0.92 : i % 3 === 0 ? 0.65 : 0.35;
        ctx.fillStyle = i % 5 === 0 ? `rgba(186,230,253,${br})` : `rgba(255,255,255,${br})`;
        ctx.fillRect(sx, sy, i % 7 === 0 ? 2 : 1.3, i % 7 === 0 ? 2 : 1.3);
      }
      // Background silhouette layer
      for (let bx = 0; bx < W; bx += 22) {
        const idx = Math.floor(bx / 22);
        const bh = 38 + Math.abs(Math.sin(idx * 1.9 + 0.5) * 84);
        ctx.fillStyle = "#080d1f";
        ctx.fillRect(bx, H - bh, 21, bh);
      }
      // Foreground glass skyscrapers with neon penthouse trim & warm/cyan lit window grids
      const bW = 32;
      for (let bx = 0; bx < W; bx += bW) {
        const idx = Math.floor(bx / bW);
        const bh = 36 + Math.abs(Math.sin(idx * 2.7 + 1.1) * 96) + (idx % 6 === 0 ? 44 : 0);
        const bGrad = ctx.createLinearGradient(bx, H - bh, bx + bW, H);
        bGrad.addColorStop(0, "#131c38");
        bGrad.addColorStop(1, "#090d1c");
        ctx.fillStyle = bGrad;
        ctx.fillRect(bx, H - bh, bW - 3, bh);

        // Neon roof crown + red aviation beacon on tall towers
        if (bh > 95) {
          ctx.fillStyle = idx % 2 === 0 ? "rgba(56, 189, 248, 0.75)" : "rgba(244, 63, 94, 0.75)";
          ctx.fillRect(bx, H - bh, bW - 3, 2);
          ctx.fillStyle = "#ef4444";
          ctx.fillRect(bx + (bW - 3) * 0.5 - 1, H - bh - 7, 2, 7);
        }

        for (let wy = H - bh + 7; wy < H - 8; wy += 7) {
          for (let wx = bx + 4; wx < bx + bW - 7; wx += 6) {
            const hval = (wx * 7 + wy * 13 + idx * 19) % 11;
            if (hval < 4) {
              ctx.fillStyle = hval === 0 ? "rgba(125, 211, 252, 0.75)" : "rgba(254, 240, 138, 0.72)";
              ctx.fillRect(wx, wy, 3.2, 3.8);
            }
          }
        }
      }
    }

    panoCache.set(key, c);
    return c;
  }

  // ==================== ANATOMICALLY PROPORTIONED 32-BIT MOTORCYCLE + RIDER ====================
  // 7 perspective lean frames (-3..+3) with realistic tucked superbike silhouette!
  function getBikeBaseSprite(color, accent, isCop, leanIdx) {
    const key = `${color}_${accent}_${isCop ? 1 : 0}_${leanIdx}`;
    if (bikeCache.has(key)) return bikeCache.get(key);

    const W = 200;
    const H = 220;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");

    const cx = W / 2;
    const baseY = H - 14;
    const leanFrac = leanIdx / 3; // -1..+1

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.rotate(leanFrac * 0.30);

    const paintMain = isCop ? "#f1f5f9" : color;
    const paintDark = shadeHex(paintMain, -75);
    const paintMid = shadeHex(paintMain, -20);
    const paintLight = shadeHex(paintMain, 50);

    const leathersDark = isCop ? "#0c172e" : "#12131a";
    const leathersMid = isCop ? "#1b2e54" : "#222530";
    const leathersHi = isCop ? "#2e4a80" : "#3a3f52";

    const barShift = leanFrac * 9;
    const hipShift = leanFrac * 10;
    const torsoShift = leanFrac * 15;

    // 1. Front Fairing Nose / Windscreen peeking over bars
    ctx.fillStyle = paintDark;
    ctx.beginPath();
    ctx.moveTo(-26 + barShift * 0.7, -96);
    ctx.quadraticCurveTo(barShift * 0.8, -124, 26 + barShift * 0.7, -96);
    ctx.closePath();
    ctx.fill();

    const screenGrad = ctx.createLinearGradient(0, -128, 0, -96);
    screenGrad.addColorStop(0, "rgba(190, 230, 255, 0.55)");
    screenGrad.addColorStop(1, "rgba(15, 23, 42, 0.88)");
    ctx.fillStyle = screenGrad;
    ctx.beginPath();
    ctx.moveTo(-18 + barShift * 0.7, -102);
    ctx.quadraticCurveTo(barShift * 0.8, -130, 18 + barShift * 0.7, -102);
    ctx.closePath();
    ctx.fill();

    // Clip-on handlebars + mirrors
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-40 + barShift, -103);
    ctx.lineTo(40 + barShift, -103);
    ctx.stroke();

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-42 + barShift, -103);
    ctx.lineTo(-28 + barShift, -101);
    ctx.moveTo(28 + barShift, -101);
    ctx.lineTo(42 + barShift, -103);
    ctx.stroke();

    // 2. Rider Boots, Calves & Tucked Knee-Drag Legs
    const leftKneeOut = leanIdx < 0 ? Math.abs(leanFrac) * 19 : 0;
    const rightKneeOut = leanIdx > 0 ? Math.abs(leanFrac) * 19 : 0;

    // Footpegs & riding boots
    ctx.fillStyle = "#0b0c10";
    roundRect(ctx, -33, -46, 12, 20, 4);
    ctx.fill();
    roundRect(ctx, 21, -46, 12, 20, 4);
    ctx.fill();
    // Silver heel guards
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(-31, -36, 4, 7);
    ctx.fillRect(27, -36, 4, 7);

    // Muscular riding pants / leather chaps
    const legGrad = ctx.createLinearGradient(-38, -88, 38, -45);
    legGrad.addColorStop(0, isCop ? "#10203d" : "#182438");
    legGrad.addColorStop(0.5, isCop ? "#233c6e" : "#2b3f63");
    legGrad.addColorStop(1, isCop ? "#0d1930" : "#121b2b");
    ctx.fillStyle = legGrad;

    // Left thigh & shin
    ctx.beginPath();
    ctx.moveTo(-19 + hipShift, -88);
    ctx.quadraticCurveTo(-38 - leftKneeOut, -72, -33 - leftKneeOut * 0.85, -64);
    ctx.lineTo(-27, -42);
    ctx.lineTo(-17, -46);
    ctx.lineTo(-10 + hipShift, -78);
    ctx.closePath();
    ctx.fill();

    // Right thigh & shin
    ctx.beginPath();
    ctx.moveTo(19 + hipShift, -88);
    ctx.quadraticCurveTo(38 + rightKneeOut, -72, 33 + rightKneeOut * 0.85, -64);
    ctx.lineTo(27, -42);
    ctx.lineTo(17, -46);
    ctx.lineTo(10 + hipShift, -78);
    ctx.closePath();
    ctx.fill();

    // Knee slider pucks
    ctx.fillStyle = "#181a22";
    ctx.beginPath();
    ctx.ellipse(-33 - leftKneeOut * 0.85, -65, 5, 7, 0.25, 0, Math.PI * 2);
    ctx.ellipse(33 + rightKneeOut * 0.85, -65, 5, 7, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // 3. Superbike Mechanical Rear End: Swingarm, Rotor, Chain, Twin Exhausts, Fat Slick Tire
    // Aluminum swingarm & rear monoshock
    ctx.fillStyle = "#64748b";
    ctx.fillRect(-23, -42, 46, 11);
    ctx.fillStyle = "#e11d48"; // Red coil shock spring peeking above tire!
    ctx.fillRect(-5, -66, 10, 12);

    // Dual angled titanium/chrome mufflers
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * 24, -44);
      ctx.rotate(s * -0.14);
      const exGrad = ctx.createLinearGradient(-7, 0, 7, 0);
      exGrad.addColorStop(0, "#334155");
      exGrad.addColorStop(0.42, "#e2e8f0");
      exGrad.addColorStop(0.7, "#94a3b8");
      exGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = exGrad;
      roundRect(ctx, -6.5, -18, 13, 30, 4);
      ctx.fill();
      ctx.fillStyle = "#090a0e";
      ctx.beginPath();
      ctx.ellipse(0, -15, 4, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fat 190-section Superbike Rear Tire with realistic cylindrical 3D shading
    const tireGrad = ctx.createLinearGradient(-20, 0, 20, 0);
    tireGrad.addColorStop(0, "#050608");
    tireGrad.addColorStop(0.22, "#1c1f26");
    tireGrad.addColorStop(0.48, "#2e323d");
    tireGrad.addColorStop(0.75, "#191c22");
    tireGrad.addColorStop(1, "#050608");
    ctx.fillStyle = tireGrad;
    roundRect(ctx, -20, -60, 40, 60, 16);
    ctx.fill();

    // Subtle sportbike water-sipes on tire
    ctx.strokeStyle = "rgba(8, 9, 12, 0.72)";
    ctx.lineWidth = 2;
    for (let ty = -50; ty <= -10; ty += 9) {
      ctx.beginPath();
      ctx.moveTo(-14, ty + 3);
      ctx.lineTo(-3, ty);
      ctx.moveTo(14, ty + 3);
      ctx.lineTo(3, ty);
      ctx.stroke();
    }

    // 4. Aggressive Sculpted Sportbike Tail Cowl & Fairings
    const cowlGrad = ctx.createLinearGradient(-32, -92, 32, -56);
    cowlGrad.addColorStop(0, paintDark);
    cowlGrad.addColorStop(0.32, paintMain);
    cowlGrad.addColorStop(0.55, paintLight);
    cowlGrad.addColorStop(0.8, paintMid);
    cowlGrad.addColorStop(1, paintDark);
    ctx.fillStyle = cowlGrad;
    ctx.beginPath();
    ctx.moveTo(-29, -58);
    ctx.lineTo(-33, -72);
    ctx.lineTo(-25, -94);
    ctx.lineTo(25, -94);
    ctx.lineTo(33, -72);
    ctx.lineTo(29, -58);
    ctx.lineTo(17, -54);
    ctx.lineTo(-17, -54);
    ctx.closePath();
    ctx.fill();

    // Recessed matte undertail + twin brake lamp cluster
    ctx.fillStyle = "#0e1017";
    roundRect(ctx, -17, -77, 34, 15, 4);
    ctx.fill();
    ctx.fillStyle = "#b91c1c";
    roundRect(ctx, -14, -74, 12, 9, 2);
    ctx.fill();
    roundRect(ctx, 2, -74, 12, 9, 2);
    ctx.fill();
    ctx.fillStyle = "#f87171";
    ctx.fillRect(-11, -72, 6, 4);
    ctx.fillRect(5, -72, 6, 4);

    // Amber turn signals + rear plate
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(-23, -71, 5, 4);
    ctx.fillRect(18, -71, 5, 4);

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(-9, -57, 18, 9);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(-7, -54, 14, 3);

    // Police cruiser saddlebags & radio whip antenna
    if (isCop) {
      ctx.fillStyle = "#111827";
      roundRect(ctx, -39, -76, 12, 27, 3);
      ctx.fill();
      roundRect(ctx, 27, -76, 12, 27, 3);
      ctx.fill();
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-37, -64, 8, 3);
      ctx.fillRect(29, -64, 8, 3);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-31, -76);
      ctx.lineTo(-33, -138);
      ctx.stroke();
    }

    // 5. Realistic Tucked Leather Rider Torso (Broader shoulders, athletic taper!)
    const jGrad = ctx.createLinearGradient(-34 + torsoShift, -135, 34 + torsoShift, -85);
    jGrad.addColorStop(0, leathersDark);
    jGrad.addColorStop(0.35, leathersHi);
    jGrad.addColorStop(0.65, leathersMid);
    jGrad.addColorStop(1, leathersDark);
    ctx.fillStyle = jGrad;

    ctx.beginPath();
    ctx.moveTo(-21 + hipShift, -84);
    ctx.lineTo(21 + hipShift, -84);
    ctx.quadraticCurveTo(34 + torsoShift, -110, 32 + torsoShift, -128);
    ctx.quadraticCurveTo(torsoShift, -139, -32 + torsoShift, -128);
    ctx.quadraticCurveTo(-34 + torsoShift, -110, -21 + hipShift, -84);
    ctx.closePath();
    ctx.fill();

    // Subtle leather jacket seams & back crease shading
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18 + torsoShift * 0.9, -126);
    ctx.lineTo(-12 + hipShift * 0.9, -90);
    ctx.moveTo(18 + torsoShift * 0.9, -126);
    ctx.lineTo(12 + hipShift * 0.9, -90);
    ctx.stroke();

    // Shoulder pads & back V-stripe / POLICE patch
    if (isCop) {
      ctx.fillStyle = "#facc15";
      roundRect(ctx, -18 + torsoShift * 0.85, -122, 36, 12, 2);
      ctx.fill();
      ctx.fillStyle = "#0b132b";
      ctx.font = "900 8px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("POLICE", torsoShift * 0.85, -113);
    } else {
      // Realistic sculpted leather shoulder pads & matte racing panels
      ctx.fillStyle = paintDark;
      ctx.beginPath();
      ctx.moveTo(-28 + torsoShift, -125);
      ctx.lineTo(-17 + torsoShift, -127);
      ctx.lineTo(-11 + hipShift * 0.9, -92);
      ctx.lineTo(-20 + hipShift * 0.9, -92);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(28 + torsoShift, -125);
      ctx.lineTo(17 + torsoShift, -127);
      ctx.lineTo(11 + hipShift * 0.9, -92);
      ctx.lineTo(20 + hipShift * 0.9, -92);
      ctx.closePath();
      ctx.fill();
      // Subtle sculpted aerodynamic spine hump (dark leather with thin trim)
      ctx.fillStyle = "#161820";
      roundRect(ctx, -7 + torsoShift * 0.85, -130, 14, 26, 6);
      ctx.fill();
      ctx.strokeStyle = paintMain;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Crisp 32-bit outer torso outline for figure-ground pop on TV!
    ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-21 + hipShift, -84);
    ctx.quadraticCurveTo(-34 + torsoShift, -110, -32 + torsoShift, -128);
    ctx.quadraticCurveTo(torsoShift, -139, 32 + torsoShift, -128);
    ctx.quadraticCurveTo(34 + torsoShift, -110, 21 + hipShift, -84);
    ctx.stroke();

    // 6. Realistic Aerodynamic Full-Face Superbike Helmet (with rear spoiler & vents!)
    const headX = torsoShift * 1.1;
    const headY = -142;
    const helmGrad = ctx.createRadialGradient(
      headX - 5, headY - 7, 2,
      headX, headY, 17
    );
    helmGrad.addColorStop(0, "#ffffff");
    helmGrad.addColorStop(0.2, paintLight);
    helmGrad.addColorStop(0.62, paintMain);
    helmGrad.addColorStop(1, paintDark);
    ctx.fillStyle = helmGrad;
    ctx.beginPath();
    ctx.ellipse(headX, headY, 14.2, 15.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp helmet outline
    ctx.strokeStyle = "rgba(0, 0, 0, 0.78)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Dark rear aerodynamic spoiler & air exhaust vents (classic Shoei/Arai look!)
    ctx.fillStyle = "#11131a";
    ctx.beginPath();
    ctx.moveTo(headX - 11, headY + 4);
    ctx.quadraticCurveTo(headX, headY + 10, headX + 11, headY + 4);
    ctx.lineTo(headX + 9, headY + 13);
    ctx.quadraticCurveTo(headX, headY + 16, headX - 9, headY + 13);
    ctx.closePath();
    ctx.fill();

    // Side dark visor temple wrap
    ctx.fillStyle = "#0a0c12";
    ctx.fillRect(headX - 14, headY - 4, 3.5, 7);
    ctx.fillRect(headX + 10.5, headY - 4, 3.5, 7);

    // Subtle sunlit gloss arc
    ctx.strokeStyle = "rgba(255,255,255,0.68)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(headX, headY, 10.5, -Math.PI * 0.82, -Math.PI * 0.35);
    ctx.stroke();

    ctx.restore();
    bikeCache.set(key, c);
    return c;
  }

  // ==================== BIKER RENDER WITH COMBAT, BRAKING & REALISTIC RUN-BACK ====================
  function drawBiker(ctx, x, y, scale, opts) {
    if (scale <= 0.01) return;
    const {
      color = "#e62e3d",
      accent = "#ffffff",
      lean = 0,
      braking = false,
      airHeight = 0,
      attackSide = 0,
      attackType = "punch",
      attackProgress = 0,
      weapon = "fist",
      nitro = false,
      crashed = false,
      crashTime = 0,
      isCop = false,
      label = null,
      hp = 100,
      flash = false,
      inStrikeRange = false,
      time = 0,
    } = opts || {};

    const drawW = 178 * scale;
    const drawH = 196 * scale;
    if (drawW < 3) return;

    const airOffsetPx = airHeight * scale * 0.45;

    // Soft grounded shadow under rear tire
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
    ctx.beginPath();
    const shScale = Math.max(0.55, 1 - airHeight * 0.002);
    ctx.ellipse(
      x + lean * 12 * scale,
      y - 2 * scale,
      drawW * 0.24 * shScale,
      drawH * 0.048 * shScale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    if (crashed) {
      drawCrashAndRunBack(ctx, x, y, scale, color, accent, isCop, crashTime, time);
      return;
    }

    const bikeY = y - airOffsetPx;
    const leanIdx = Math.max(-3, Math.min(3, Math.round(lean * 3)));
    const sprite = getBikeBaseSprite(
      flash ? "#ffffff" : color,
      accent,
      isCop,
      leanIdx
    );

    ctx.save();
    ctx.translate(x, bikeY);

    ctx.drawImage(sprite, -drawW / 2, -drawH + 12 * scale, drawW, drawH);

    const rot = (leanIdx / 3) * 0.30;
    ctx.save();
    ctx.rotate(rot);

    // Braking ruby tail-lamp flare
    if (braking) {
      const glow = ctx.createRadialGradient(0, -68 * scale, 2 * scale, 0, -68 * scale, 26 * scale);
      glow.addColorStop(0, "rgba(255, 240, 240, 0.95)");
      glow.addColorStop(0.35, "rgba(239, 68, 68, 0.85)");
      glow.addColorStop(1, "rgba(220, 38, 38, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -68 * scale, 26 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cop flashing red/blue strobes
    if (isCop) {
      const redPhase = Math.floor(time * 14) % 2 === 0;
      const lx = (redPhase ? -30 : 30) * scale;
      const ly = -74 * scale;
      const sGrad = ctx.createRadialGradient(lx, ly, 1, lx, ly, 24 * scale);
      sGrad.addColorStop(0, "#ffffff");
      sGrad.addColorStop(0.35, redPhase ? "rgba(239,68,68,0.92)" : "rgba(56,189,248,0.92)");
      sGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(lx, ly, 24 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Twin Nitro exhaust flames
    if (nitro) {
      const flick = 0.82 + Math.sin(time * 60) * 0.24;
      for (const side of [-1, 1]) {
        const exX = side * 23 * scale;
        const exY = -36 * scale;
        ctx.fillStyle = "rgba(56, 189, 248, 0.88)";
        ctx.beginPath();
        ctx.moveTo(exX - 5 * scale, exY);
        ctx.lineTo(exX, exY + 42 * scale * flick);
        ctx.lineTo(exX + 5 * scale, exY);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.moveTo(exX - 2.5 * scale, exY);
        ctx.lineTo(exX, exY + 22 * scale * flick);
        ctx.lineTo(exX + 2.5 * scale, exY);
        ctx.fill();
      }
    }

    // Dynamic Rider Arms & Melee / Kick Overlay
    const torsoShift = (leanIdx / 3) * 15 * scale;
    const barShift = (leanIdx / 3) * 9 * scale;
    const armCol = isCop ? "#17294a" : "#1f222c";
    const swing = attackSide !== 0 ? Math.sin(attackProgress * Math.PI) : 0;

    ctx.strokeStyle = armCol;
    ctx.lineWidth = Math.max(2, 10.5 * scale);
    ctx.lineCap = "round";

    if (!(attackSide === -1 && attackType !== "kick")) {
      // Bent elbow gripping left clip-on bar
      ctx.beginPath();
      ctx.moveTo(-27 * scale + torsoShift, -120 * scale);
      ctx.quadraticCurveTo(-39 * scale + torsoShift * 0.6, -110 * scale, -35 * scale + barShift, -98 * scale);
      ctx.stroke();
    } else {
      drawMeleeSwing(ctx, -1, attackType, swing, scale, torsoShift, armCol);
    }

    if (!(attackSide === 1 && attackType !== "kick")) {
      ctx.beginPath();
      ctx.moveTo(27 * scale + torsoShift, -120 * scale);
      ctx.quadraticCurveTo(39 * scale + torsoShift * 0.6, -110 * scale, 35 * scale + barShift, -98 * scale);
      ctx.stroke();
    } else {
      drawMeleeSwing(ctx, 1, attackType, swing, scale, torsoShift, armCol);
    }

    // Idle held weapon (club or chain)
    if (attackSide === 0 && weapon !== "fist") {
      const wx = 33 * scale + torsoShift;
      const wy = -108 * scale;
      if (weapon === "club") {
        ctx.strokeStyle = isCop ? "#111827" : "#8b5a2b";
        ctx.lineWidth = Math.max(2, 5.5 * scale);
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 12 * scale, wy - 28 * scale);
        ctx.stroke();
      } else if (weapon === "chain") {
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = Math.max(1.5, 3.8 * scale);
        ctx.setLineDash([4 * scale, 3 * scale]);
        ctx.beginPath();
        ctx.arc(wx + 4 * scale, wy - 5 * scale, 9 * scale, 0, Math.PI * 1.45);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Side Kick leg thrust
    if (attackSide !== 0 && attackType === "kick") {
      const dir = attackSide;
      const hipX = dir * 15 * scale + torsoShift * 0.7;
      const hipY = -80 * scale;
      const footX = hipX + dir * (28 + swing * 54) * scale;
      const footY = hipY - (4 + swing * 10) * scale;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
      ctx.lineWidth = Math.max(2, 12 * scale);
      ctx.beginPath();
      ctx.moveTo(hipX + dir * 20 * scale, hipY + 8 * scale);
      ctx.quadraticCurveTo(footX, hipY - 18 * scale, footX, footY);
      ctx.stroke();

      ctx.strokeStyle = isCop ? "#1e3a6e" : "#263c63";
      ctx.lineWidth = Math.max(2.5, 11.5 * scale);
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      ctx.fillStyle = "#0e0f14";
      ctx.beginPath();
      ctx.ellipse(footX + dir * 4 * scale, footY, 6 * scale, 10 * scale, dir * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    ctx.restore();

    // Opponent Floating Nameplate + Strike-Range Cue!
    if (label && drawW > 24) {
      ctx.save();
      const fs = Math.max(9, Math.min(13, Math.round(11.5 * scale)));
      ctx.font = `900 ${fs}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      const tagY = bikeY - drawH * 0.89;
      const wIco = weapon === "chain" ? " ⛓" : weapon === "club" ? " 🏏" : "";
      const txt = inStrikeRange ? `⚔ ${label}${wIco}` : `${label}${wIco}`;
      const tw = ctx.measureText(txt).width + 12;

      ctx.fillStyle = inStrikeRange ? "rgba(185, 28, 28, 0.88)" : "rgba(9, 11, 20, 0.78)";
      roundRect(ctx, x - tw / 2, tagY - fs, tw, fs + 10, 4);
      ctx.fill();
      if (inStrikeRange) {
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.fillStyle = inStrikeRange ? "#fde047" : isCop ? "#60a5fa" : "#f8fafc";
      ctx.fillText(txt, x, tagY - 1);

      const bw = tw - 10;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x - bw / 2, tagY + 3, bw, 3.5);
      ctx.fillStyle = hp > 50 ? "#22c55e" : hp > 25 ? "#eab308" : "#ef4444";
      ctx.fillRect(x - bw / 2, tagY + 3, bw * Math.max(0, hp / 100), 3.5);
      ctx.restore();
    }
  }

  function drawMeleeSwing(ctx, dir, attackType, swing, scale, torsoShift, armCol) {
    const shX = dir * 26 * scale + torsoShift;
    const shY = -120 * scale;
    const handX = shX + dir * (20 + swing * 44) * scale;
    const handY = shY + (5 - swing * 15) * scale;

    if (swing > 0.25) {
      ctx.save();
      ctx.strokeStyle =
        attackType === "chain"
          ? "rgba(226, 232, 240, 0.58)"
          : attackType === "club"
          ? "rgba(251, 191, 36, 0.45)"
          : "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = Math.max(3, (attackType === "punch" ? 9 : 16) * scale);
      ctx.beginPath();
      ctx.arc(
        shX,
        shY,
        (attackType === "punch" ? 50 : 78) * scale,
        dir > 0 ? -0.65 : Math.PI - 0.5,
        dir > 0 ? 0.5 : Math.PI + 0.65
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = armCol;
    ctx.lineWidth = Math.max(2, 10.5 * scale);
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.fillStyle = "#0e0f14";
    ctx.beginPath();
    ctx.arc(handX, handY, 6 * scale, 0, Math.PI * 2);
    ctx.fill();

    if (attackType === "club") {
      const tipX = handX + dir * (35 * swing + 12) * scale;
      const tipY = handY - (20 * (1 - swing) - 7) * scale;
      ctx.strokeStyle = "#9c6631";
      ctx.lineWidth = Math.max(2.5, 7 * scale);
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    } else if (attackType === "chain") {
      const tipX = handX + dir * (46 * swing + 14) * scale;
      const tipY = handY + Math.sin(swing * 6) * 9 * scale;
      ctx.save();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = Math.max(2, 4.5 * scale);
      ctx.setLineDash([5 * scale, 3 * scale]);
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.quadraticCurveTo((handX + tipX) / 2, handY - 16 * scale, tipX, tipY);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawCrashAndRunBack(ctx, x, y, scale, color, accent, isCop, crashTime, time) {
    const bikeCol = isCop ? "#e2e8f0" : color;
    const bikeDark = shadeHex(bikeCol, -68);
    const bikeLight = shadeHex(bikeCol, 55);
    ctx.save();
    ctx.translate(x, y);

    // 1. High-Detail Lowsided Superbike Skidding Horizontally on Asphalt
    const slideX = -56 * scale * Math.min(1, crashTime * 1.4);
    ctx.save();
    ctx.translate(slideX, -14 * scale);

    // Grounded contact shadow under downed bike
    ctx.fillStyle = "rgba(0, 0, 0, 0.52)";
    ctx.beginPath();
    ctx.ellipse(0, 10 * scale, 54 * scale, 11 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(1.36);
    // Front & rear fat superbike slick tires + ventilated steel brake rotors + alloy spokes
    for (const wy of [-36, 26]) {
      const rOuter = (wy > 0 ? 18 : 16.5) * scale;
      const tGrad = ctx.createRadialGradient(-3 * scale, (wy - 3) * scale, 2 * scale, 0, wy * scale, rOuter);
      tGrad.addColorStop(0, "#334155");
      tGrad.addColorStop(0.55, "#111318");
      tGrad.addColorStop(1, "#050608");
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.arc(0, wy * scale, rOuter, 0, Math.PI * 2);
      ctx.fill();

      // Alloy wheel rim & brake disc
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.2, 2.6 * scale);
      ctx.beginPath();
      ctx.arc(0, wy * scale, rOuter * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = Math.max(1, 1.6 * scale);
      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2 + crashTime * 8;
        ctx.beginPath();
        ctx.moveTo(0, wy * scale);
        ctx.lineTo(Math.cos(a) * rOuter * 0.6, wy * scale + Math.sin(a) * rOuter * 0.6);
        ctx.stroke();
      }
    }

    // Twin-spar aluminum frame, engine casing & forks
    ctx.fillStyle = "#64748b";
    ctx.fillRect(-5 * scale, -34 * scale, 10 * scale, 20 * scale);
    ctx.fillStyle = "#334155";
    roundRect(ctx, -11 * scale, -14 * scale, 22 * scale, 28 * scale, 4 * scale);
    ctx.fill();

    // Titanium exhaust header + brushed muffler canister
    const exG = ctx.createLinearGradient(6 * scale, 0, 16 * scale, 0);
    exG.addColorStop(0, "#475569");
    exG.addColorStop(0.5, "#f1f5f9");
    exG.addColorStop(1, "#334155");
    ctx.fillStyle = exG;
    roundRect(ctx, 7 * scale, -4 * scale, 8 * scale, 30 * scale, 3 * scale);
    ctx.fill();

    // Sculpted aerodynamic sportbike fairing, fuel tank, dark windscreen & tail cowl
    const fg = ctx.createLinearGradient(-18 * scale, -24 * scale, 16 * scale, 18 * scale);
    fg.addColorStop(0, bikeDark);
    fg.addColorStop(0.38, bikeCol);
    fg.addColorStop(0.58, bikeLight);
    fg.addColorStop(1, bikeDark);
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -40 * scale);
    ctx.quadraticCurveTo(17 * scale, -24 * scale, 14 * scale, -2 * scale);
    ctx.lineTo(11 * scale, 28 * scale);
    ctx.lineTo(-9 * scale, 24 * scale);
    ctx.quadraticCurveTo(-16 * scale, -6 * scale, 0, -40 * scale);
    ctx.closePath();
    ctx.fill();

    // Tinted bubble windscreen + black rider saddle
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.beginPath();
    ctx.ellipse(-4 * scale, -24 * scale, 6 * scale, 11 * scale, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#11131a";
    roundRect(ctx, -10 * scale, -2 * scale, 11 * scale, 18 * scale, 3 * scale);
    ctx.fill();

    // Clip-on handlebar + headlight glow
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = Math.max(1.2, 3 * scale);
    ctx.beginPath();
    ctx.moveTo(-18 * scale, -22 * scale);
    ctx.lineTo(14 * scale, -22 * scale);
    ctx.stroke();
    ctx.restore();

    // Billowing tire/fairing friction smoke & white-hot titanium spark streaks
    if (crashTime < 1.05) {
      for (let p = 0; p < 3; p++) {
        const smR = (12 + crashTime * 22 + p * 8) * scale;
        const smG = ctx.createRadialGradient(
          slideX - p * 12 * scale, -14 * scale - p * 5 * scale, 2 * scale,
          slideX - p * 12 * scale, -14 * scale - p * 5 * scale, smR
        );
        smG.addColorStop(0, "rgba(226, 232, 240, 0.34)");
        smG.addColorStop(1, "rgba(148, 163, 184, 0)");
        ctx.fillStyle = smG;
        ctx.beginPath();
        ctx.arc(slideX - p * 12 * scale, -14 * scale - p * 5 * scale, smR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineCap = "round";
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? "#fde047" : "#f97316";
        ctx.lineWidth = Math.max(1.2, 2.4 * scale);
        const sx = slideX + Math.sin(time * 42 + i * 1.9) * 32 * scale;
        const sy = -4 * scale - Math.abs(Math.cos(time * 34 + i * 1.3)) * 26 * scale;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 10 * scale, sy - 5 * scale);
        ctx.stroke();
      }
    }

    // 2. Full Armored Leather Racing Rider: Dynamic Tumble (0..0.9s) -> Athletic Sprint Back (0.9..1.8s)
    const suitDark = isCop ? "#0f1d3a" : "#14161f";
    const suitMid = isCop ? "#1e3a6e" : "#262a38";
    const suitTrim = isCop ? "#facc15" : bikeCol;

    if (crashTime < 0.9) {
      const rx = 58 * scale * (crashTime / 0.9);
      const bounce = Math.abs(Math.sin(crashTime * 9.5)) * 32 * scale;
      ctx.save();
      ctx.translate(rx, -24 * scale - bounce);

      // Ground shadow below tumbling rider
      ctx.save();
      ctx.translate(0, 22 * scale + bounce);
      ctx.fillStyle = "rgba(0,0,0,0.36)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.rotate(crashTime * 9.2);
      // Articulated limbs in armored leather suit
      ctx.strokeStyle = suitMid;
      ctx.lineWidth = Math.max(2, 7.5 * scale);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-6 * scale, 8 * scale);
      ctx.lineTo(-14 * scale, 24 * scale);
      ctx.moveTo(6 * scale, 8 * scale);
      ctx.lineTo(15 * scale, 22 * scale);
      ctx.moveTo(-10 * scale, -10 * scale);
      ctx.lineTo(-22 * scale, -2 * scale);
      ctx.moveTo(10 * scale, -10 * scale);
      ctx.lineTo(22 * scale, -4 * scale);
      ctx.stroke();

      // Sculpted armored leather torso
      const tg = ctx.createLinearGradient(-13 * scale, -18 * scale, 13 * scale, 12 * scale);
      tg.addColorStop(0, suitDark);
      tg.addColorStop(0.5, suitMid);
      tg.addColorStop(1, suitDark);
      ctx.fillStyle = tg;
      roundRect(ctx, -12 * scale, -16 * scale, 24 * scale, 28 * scale, 7 * scale);
      ctx.fill();
      ctx.fillStyle = suitTrim;
      roundRect(ctx, -11 * scale, -14 * scale, 6 * scale, 14 * scale, 2 * scale);
      ctx.fill();
      roundRect(ctx, 5 * scale, -14 * scale, 6 * scale, 14 * scale, 2 * scale);
      ctx.fill();

      // 3D-shaded full-face helmet + dark visor
      const hg = ctx.createRadialGradient(-3 * scale, -26 * scale, 1.5 * scale, 0, -23 * scale, 12 * scale);
      hg.addColorStop(0, "#ffffff");
      hg.addColorStop(0.28, bikeLight);
      hg.addColorStop(0.7, bikeCol);
      hg.addColorStop(1, bikeDark);
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, -23 * scale, 11 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-8 * scale, -26 * scale, 16 * scale, 6 * scale);
      ctx.restore();
    } else {
      const runFrac = Math.min(1, (crashTime - 0.9) / 0.85);
      const rx = 58 * scale * (1 - runFrac) + slideX * runFrac;
      const phase = time * 23;
      const stride = Math.sin(phase);
      const opp = -stride;
      const bob = Math.abs(Math.cos(phase)) * 5.5 * scale;

      ctx.save();
      ctx.translate(rx, -bob);

      // Grounded sprinting shadow
      ctx.fillStyle = "rgba(0,0,0,0.46)";
      ctx.beginPath();
      ctx.ellipse(0, bob - 2 * scale, 20 * scale, 5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Two-segment articulated sprinting legs (thigh -> knee -> calf -> racing boot!)
      for (const leg of [
        { hipX: -5.5, s: stride },
        { hipX: 5.5, s: opp },
      ]) {
        const kneeX = (leg.hipX + leg.s * 6) * scale;
        const kneeY = (-24 + Math.max(0, -leg.s) * 4) * scale;
        const footX = (leg.hipX + leg.s * 12) * scale;
        const footY = (-4 - Math.max(0, leg.s) * 8) * scale;

        ctx.strokeStyle = suitMid;
        ctx.lineWidth = Math.max(2, 8.5 * scale);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(leg.hipX * scale, -40 * scale);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(footX, footY);
        ctx.stroke();

        // Knee slider puck & black armored boot
        ctx.fillStyle = "#0f1117";
        ctx.beginPath();
        ctx.arc(kneeX, kneeY, 3.2 * scale, 0, Math.PI * 2);
        ctx.fill();
        roundRect(ctx, footX - 4.5 * scale, footY - 4 * scale, 9 * scale, 8 * scale, 2.5 * scale);
        ctx.fill();
      }

      // Pumping two-segment leather arms + gauntlets (drawn behind/beside leaned torso)
      for (const arm of [
        { shX: -14, s: opp },
        { shX: 14, s: stride },
      ]) {
        const elbX = (arm.shX + (arm.shX < 0 ? -4 : 4)) * scale;
        const elbY = (-52 + arm.s * 6) * scale;
        const handX = (arm.shX + (arm.shX < 0 ? -2 : 2) + arm.s * 4) * scale;
        const handY = (-40 + arm.s * 9) * scale;
        ctx.strokeStyle = suitDark;
        ctx.lineWidth = Math.max(2, 7 * scale);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(arm.shX * scale, -66 * scale);
        ctx.lineTo(elbX, elbY);
        ctx.lineTo(handX, handY);
        ctx.stroke();
      }

      // Athletic V-taper armored leather racing jacket with shoulder armor & aero spine hump
      const jg = ctx.createLinearGradient(-16 * scale, -72 * scale, 16 * scale, -38 * scale);
      jg.addColorStop(0, suitDark);
      jg.addColorStop(0.45, suitMid);
      jg.addColorStop(1, suitDark);
      ctx.fillStyle = jg;
      ctx.beginPath();
      ctx.moveTo(-10 * scale, -38 * scale);
      ctx.lineTo(10 * scale, -38 * scale);
      ctx.quadraticCurveTo(17 * scale, -56 * scale, 15 * scale, -70 * scale);
      ctx.quadraticCurveTo(0, -75 * scale, -15 * scale, -70 * scale);
      ctx.quadraticCurveTo(-17 * scale, -56 * scale, -10 * scale, -38 * scale);
      ctx.closePath();
      ctx.fill();

      // Colored leather shoulder armor panels + dark aerodynamic spine protector
      ctx.fillStyle = suitTrim;
      ctx.beginPath();
      ctx.ellipse(-13 * scale, -66 * scale, 4 * scale, 7 * scale, 0.25, 0, Math.PI * 2);
      ctx.ellipse(13 * scale, -66 * scale, 4 * scale, 7 * scale, -0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0e1017";
      roundRect(ctx, -4.5 * scale, -68 * scale, 9 * scale, 18 * scale, 4 * scale);
      ctx.fill();
      ctx.strokeStyle = suitTrim;
      ctx.lineWidth = Math.max(1, 1.4 * scale);
      ctx.stroke();

      // Full-face 3D radial-shaded superbike helmet with rear spoiler & specular highlight
      const hg = ctx.createRadialGradient(-3.5 * scale, -84 * scale, 1.5 * scale, 0, -80 * scale, 13 * scale);
      hg.addColorStop(0, "#ffffff");
      hg.addColorStop(0.22, bikeLight);
      hg.addColorStop(0.68, bikeCol);
      hg.addColorStop(1, bikeDark);
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.ellipse(0, -80 * scale, 11.5 * scale, 12.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Neck collar / helmet base trim
      ctx.fillStyle = "#090b10";
      ctx.fillRect(-8 * scale, -71 * scale, 16 * scale, 3.5 * scale);
      ctx.restore();
    }

    ctx.restore();
  }

  // ==================== SHOWROOM-SHADED HIGHWAY TRAFFIC VEHICLES ====================
  function getCarSprite(kind, color, oncoming) {
    const key = `hd_${kind}_${color}_${oncoming ? "F" : "R"}`;
    if (carCache.has(key)) return carCache.get(key);

    const isSemi = kind === "semi";
    const isPickup = kind === "pickup";
    const isSports = kind === "sports";
    const W = isSemi ? 340 : 290;
    const H = isSemi ? 320 : 205;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");

    const cx = W / 2;
    const by = H - 14;
    const dark = shadeHex(color, -75);
    const midDark = shadeHex(color, -32);
    const light = shadeHex(color, 58);
    const spec = shadeHex(color, 105);

    ctx.save();
    ctx.translate(cx, by);

    if (isSemi) {
      // Heavy Dual-Tandem 18-Wheeler Highway Freightliner / Peterbilt
      for (const tx of [-120, -88, 86, 118]) {
        const tg = ctx.createLinearGradient(tx - 14, 0, tx + 14, 0);
        tg.addColorStop(0, "#050608");
        tg.addColorStop(0.5, "#1e222b");
        tg.addColorStop(1, "#050608");
        ctx.fillStyle = tg;
        roundRect(ctx, tx - 14, -46, 28, 46, 5);
        ctx.fill();
      }
      // Mudflaps with chrome bottom weights
      ctx.fillStyle = "#0b0d12";
      ctx.fillRect(-130, -28, 52, 24);
      ctx.fillRect(78, -28, 52, 24);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-128, -8, 48, 3);
      ctx.fillRect(80, -8, 48, 3);

      // Chrome vertical dual exhaust smoke stacks peeking beside cab
      for (const sx of [-114, 104]) {
        const sg = ctx.createLinearGradient(sx, 0, sx + 10, 0);
        sg.addColorStop(0, "#475569");
        sg.addColorStop(0.45, "#f8fafc");
        sg.addColorStop(1, "#334155");
        ctx.fillStyle = sg;
        roundRect(ctx, sx, -262, 10, 140, 3);
        ctx.fill();
      }

      // Ribbed brushed-aluminum box trailer with 3D corner bevel shading
      const boxGrad = ctx.createLinearGradient(-128, -280, 128, -42);
      boxGrad.addColorStop(0, "#7c899b");
      boxGrad.addColorStop(0.14, "#f1f5f9");
      boxGrad.addColorStop(0.5, "#e2e8f0");
      boxGrad.addColorStop(0.86, "#cbd5e1");
      boxGrad.addColorStop(1, "#556173");
      ctx.fillStyle = boxGrad;
      roundRect(ctx, -126, -282, 252, 242, 7);
      ctx.fill();

      // Subtle vertical aluminum trailer ribbing
      ctx.strokeStyle = "rgba(71, 85, 105, 0.18)";
      ctx.lineWidth = 1.5;
      for (let rx = -114; rx <= 114; rx += 12) {
        ctx.beginPath();
        ctx.moveTo(rx, -276);
        ctx.lineTo(rx, -44);
        ctx.stroke();
      }

      // Bold metallic livery stripe along trailer
      const stG = ctx.createLinearGradient(0, -186, 0, -146);
      stG.addColorStop(0, light);
      stG.addColorStop(0.5, color);
      stG.addColorStop(1, dark);
      ctx.fillStyle = stG;
      ctx.fillRect(-126, -184, 252, 34);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(-126, -150, 252, 4);

      if (oncoming) {
        // Muscular Peterbilt/Kenworth Tractor Cab Front
        const cabG = ctx.createLinearGradient(-104, -172, 104, -36);
        cabG.addColorStop(0, dark);
        cabG.addColorStop(0.3, color);
        cabG.addColorStop(0.55, light);
        cabG.addColorStop(1, dark);
        ctx.fillStyle = cabG;
        roundRect(ctx, -104, -168, 208, 130, 12);
        ctx.fill();

        // Split tinted truck windshield with sky reflection + sun visor
        const wg = ctx.createLinearGradient(0, -160, 0, -118);
        wg.addColorStop(0, "#090d16");
        wg.addColorStop(0.5, "#334155");
        wg.addColorStop(1, "#0f172a");
        ctx.fillStyle = wg;
        roundRect(ctx, -84, -156, 80, 36, 4);
        ctx.fill();
        roundRect(ctx, 4, -156, 80, 36, 4);
        ctx.fill();

        // Towering chrome radiator grille with vertical slats
        const grG = ctx.createLinearGradient(-48, -116, 48, -44);
        grG.addColorStop(0, "#94a3b8");
        grG.addColorStop(0.4, "#ffffff");
        grG.addColorStop(1, "#64748b");
        ctx.fillStyle = grG;
        roundRect(ctx, -50, -114, 100, 72, 6);
        ctx.fill();
        ctx.fillStyle = "#111827";
        for (let gx = -40; gx <= 36; gx += 9.5) ctx.fillRect(gx, -107, 5, 58);

        // Heavy chrome front bumper + dual quad halogen headlights with bloom
        ctx.fillStyle = "#cbd5e1";
        roundRect(ctx, -108, -48, 216, 18, 4);
        ctx.fill();
        for (const s of [-1, 1]) {
          const hx = s * 78;
          ctx.fillStyle = "#fef9c3";
          roundRect(ctx, hx - 18, -82, 36, 20, 4);
          ctx.fill();
          const hg = ctx.createRadialGradient(hx, -72, 2, hx, -72, 34);
          hg.addColorStop(0, "rgba(255, 253, 215, 0.92)");
          hg.addColorStop(1, "rgba(255, 240, 150, 0)");
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(hx, -72, 34, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Rear Barn Doors with Vertical Chrome Locking Bars + DOT Red/White Reflective Strip
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-116, -272, 114, 222);
        ctx.strokeRect(2, -272, 114, 222);

        // Chrome vertical locking rods & hinges
        ctx.fillStyle = "#94a3b8";
        for (const lx of [-36, -16, 14, 34]) {
          ctx.fillRect(lx, -270, 4, 218);
        }
        // DOT red-and-white conspicuity safety tape
        for (let dx = -120; dx < 120; dx += 24) {
          ctx.fillStyle = (Math.floor((dx + 120) / 24) % 2 === 0) ? "#ef4444" : "#f8fafc";
          ctx.fillRect(dx, -52, 24, 6);
        }
        // Steel Mansfield underride bumper + LED brake clusters
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(-122, -44, 244, 16);
        for (const tx of [-110, -82, 82, 110]) {
          ctx.fillStyle = "#ef4444";
          roundRect(ctx, tx - 11, -42, 22, 11, 3);
          ctx.fill();
          ctx.fillStyle = "#fecaca";
          ctx.fillRect(tx - 6, -39, 12, 5);
        }
        // 5 Amber/Red top DOT clearance marker lamps
        ctx.fillStyle = "#f97316";
        for (let mx = -96; mx <= 96; mx += 48) {
          ctx.beginPath();
          ctx.arc(mx, -275, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Showroom Clearcoat Supercar / Luxury Sedan / Pickup Truck
      const bw = isSports ? 252 : isPickup ? 240 : 244;
      const lowerH = isSports ? 56 : isPickup ? 72 : 62;
      const cabH = isSports ? 42 : isPickup ? 58 : 48;

      // Deep shadowed wheel wells + wide performance tires with tread shoulder
      for (const s of [-1, 1]) {
        const tx = s < 0 ? -bw * 0.47 : bw * 0.47 - 42;
        const tg = ctx.createLinearGradient(tx, 0, tx + 42, 0);
        tg.addColorStop(0, "#040507");
        tg.addColorStop(0.45, "#1f242d");
        tg.addColorStop(1, "#040507");
        ctx.fillStyle = tg;
        roundRect(ctx, tx, -36, 42, 36, 7);
        ctx.fill();
      }

      // Underbody shadow valence / rear diffuser
      ctx.fillStyle = "#090b10";
      roundRect(ctx, -bw * 0.42, -26, bw * 0.84, 16, 4);
      ctx.fill();

      // Aerodynamic Side Mirrors
      ctx.fillStyle = midDark;
      roundRect(ctx, -bw * 0.46, -lowerH - 30, 18, 11, 4);
      ctx.fill();
      roundRect(ctx, bw * 0.46 - 18, -lowerH - 30, 18, 11, 4);
      ctx.fill();

      // Sculpted Cabin Roof & A/C-Pillars with Clearcoat Sky Specular
      const cabGrad = ctx.createLinearGradient(0, -lowerH - cabH - 18, 0, -lowerH - 10);
      cabGrad.addColorStop(0, spec);
      cabGrad.addColorStop(0.22, light);
      cabGrad.addColorStop(1, color);
      ctx.fillStyle = cabGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.41, -lowerH - 13);
      ctx.lineTo(bw * 0.41, -lowerH - 13);
      ctx.quadraticCurveTo(bw * 0.34, -lowerH - cabH - 14, bw * 0.28, -lowerH - cabH - 15);
      ctx.lineTo(-bw * 0.28, -lowerH - cabH - 15);
      ctx.quadraticCurveTo(-bw * 0.34, -lowerH - cabH - 14, -bw * 0.41, -lowerH - 13);
      ctx.closePath();
      ctx.fill();

      // Curved Tinted Automotive Glass + Interior Headrests + Diagonal Sky Reflection Sheen
      const glassGrad = ctx.createLinearGradient(-70, -lowerH - cabH - 10, 70, -lowerH - 14);
      glassGrad.addColorStop(0, "#090f1d");
      glassGrad.addColorStop(0.38, "#1e293b");
      glassGrad.addColorStop(0.52, "#64748b");
      glassGrad.addColorStop(0.68, "#1e293b");
      glassGrad.addColorStop(1, "#090f1d");
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.36, -lowerH - 17);
      ctx.lineTo(bw * 0.36, -lowerH - 17);
      ctx.lineTo(bw * 0.25, -lowerH - cabH - 10);
      ctx.lineTo(-bw * 0.25, -lowerH - cabH - 10);
      ctx.closePath();
      ctx.fill();

      // Interior seats/headrests visible inside glass
      ctx.fillStyle = "rgba(9, 11, 17, 0.72)";
      roundRect(ctx, -bw * 0.20, -lowerH - 34, 24, 16, 4);
      ctx.fill();
      roundRect(ctx, bw * 0.20 - 24, -lowerH - 34, 24, 16, 4);
      ctx.fill();

      // Crisp diagonal glass sky highlight
      ctx.fillStyle = "rgba(226, 232, 240, 0.20)";
      ctx.beginPath();
      ctx.moveTo(-bw * 0.22, -lowerH - 17);
      ctx.lineTo(-bw * 0.08, -lowerH - 17);
      ctx.lineTo(bw * 0.06, -lowerH - cabH - 10);
      ctx.lineTo(-bw * 0.08, -lowerH - cabH - 10);
      ctx.closePath();
      ctx.fill();

      // Wide Flared Fenders & Multi-Stop Clearcoat Metallic Lower Body
      const bodyGrad = ctx.createLinearGradient(0, -lowerH - 18, 0, -14);
      bodyGrad.addColorStop(0, spec);
      bodyGrad.addColorStop(0.14, light);
      bodyGrad.addColorStop(0.36, color);
      bodyGrad.addColorStop(0.52, midDark);
      bodyGrad.addColorStop(0.68, light);
      bodyGrad.addColorStop(1, dark);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.46, -lowerH - 17);
      ctx.lineTo(bw * 0.46, -lowerH - 17);
      ctx.quadraticCurveTo(bw * 0.52, -lowerH * 0.55, bw * 0.50, -18);
      ctx.lineTo(-bw * 0.50, -18);
      ctx.quadraticCurveTo(-bw * 0.52, -lowerH * 0.55, -bw * 0.46, -lowerH - 17);
      ctx.closePath();
      ctx.fill();

      // Supercar Elevated Wing & Louvered Rear Deck
      if (isSports && !oncoming) {
        ctx.fillStyle = dark;
        ctx.fillRect(-bw * 0.43, -lowerH - 31, 11, 14);
        ctx.fillRect(bw * 0.43 - 11, -lowerH - 31, 11, 14);
        const wg = ctx.createLinearGradient(0, -lowerH - 39, 0, -lowerH - 30);
        wg.addColorStop(0, spec);
        wg.addColorStop(1, color);
        ctx.fillStyle = wg;
        roundRect(ctx, -bw * 0.48, -lowerH - 38, bw * 0.96, 9, 4);
        ctx.fill();
      }

      // Sculpted Lower Bumper & Chrome/Carbon Trim
      ctx.fillStyle = "#14171f";
      roundRect(ctx, -bw * 0.51, -33, bw * 1.02, 17, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(241, 245, 249, 0.32)";
      ctx.fillRect(-bw * 0.47, -31, bw * 0.94, 2);

      if (oncoming) {
        // Recessed Honeycomb Front Intake Grille + Dual Projector Xenon/LED Headlights
        ctx.fillStyle = "#090b10";
        roundRect(ctx, -bw * 0.24, -56, bw * 0.48, 19, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(148,163,184,0.35)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-bw * 0.22, -54, bw * 0.44, 15);

        for (const s of [-1, 1]) {
          const hx = s * bw * 0.35;
          ctx.fillStyle = "#0f172a";
          roundRect(ctx, hx - 24, -61, 48, 20, 5);
          ctx.fill();
          // Twin projector lenses + LED DRL brow
          ctx.fillStyle = "#fef9c3";
          ctx.beginPath();
          ctx.arc(hx - 9, -51, 6.5, 0, Math.PI * 2);
          ctx.arc(hx + 9, -51, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(hx - 21, -59, 42, 2.5);

          const hGlow = ctx.createRadialGradient(hx, -50, 2, hx, -50, 38);
          hGlow.addColorStop(0, "rgba(255, 253, 220, 0.90)");
          hGlow.addColorStop(0.5, "rgba(186, 230, 253, 0.32)");
          hGlow.addColorStop(1, "rgba(255, 240, 150, 0)");
          ctx.fillStyle = hGlow;
          ctx.beginPath();
          ctx.arc(hx, -50, 38, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Rear LED Lightbar / Jewel Taillights + Chrome Exhaust Tips + California License Plate
        if (isSports) {
          // Continuous glowing GTA-style supercar LED lightbar across rear fascia
          ctx.fillStyle = "#450a0a";
          roundRect(ctx, -bw * 0.45, -62, bw * 0.90, 16, 4);
          ctx.fill();
          ctx.fillStyle = "#ef4444";
          roundRect(ctx, -bw * 0.43, -58, bw * 0.86, 8, 3);
          ctx.fill();
          ctx.fillStyle = "#fecaca";
          ctx.fillRect(-bw * 0.41, -56, bw * 0.26, 3.5);
          ctx.fillRect(bw * 0.15, -56, bw * 0.26, 3.5);
        } else {
          for (const s of [-1, 1]) {
            const tx = s > 0 ? bw * 0.5 - 56 : -bw * 0.5 + 8;
            ctx.fillStyle = "#7f1d1d";
            roundRect(ctx, tx, -63, 48, 20, 4);
            ctx.fill();
            ctx.fillStyle = "#ef4444";
            roundRect(ctx, tx + 2, -61, 32, 16, 3);
            ctx.fill();
            ctx.fillStyle = "#f59e0b";
            ctx.fillRect(s > 0 ? tx + 34 : tx + 2, -61, 12, 8);
            ctx.fillStyle = "#fecaca";
            ctx.fillRect(tx + 7, -56, 18, 6);
          }
        }

        // Dual/Quad Chrome Exhaust Pipes
        for (const ex of isSports ? [-bw * 0.32, -bw * 0.25, bw * 0.25, bw * 0.32] : [-bw * 0.30, bw * 0.30]) {
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.arc(ex, -21, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#090a0f";
          ctx.beginPath();
          ctx.arc(ex, -21, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Recessed California Plate
        ctx.fillStyle = "#f8fafc";
        roundRect(ctx, -21, -48, 42, 18, 3);
        ctx.fill();
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(-15, -45, 30, 3);
        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(-14, -39, 28, 5);
      }
    }

    ctx.restore();
    carCache.set(key, c);
    return c;
  }

  function drawCar(ctx, x, y, scale, car) {
    if (scale <= 0.01) return;
    const sprite = getCarSprite(car.kind, car.color, car.oncoming);
    const w = sprite.width * scale;
    const h = sprite.height * scale;
    if (w < 3) return;

    // Soft multi-layered ambient occlusion vehicle shadow + headlight/taillight asphalt reflection!
    ctx.fillStyle = "rgba(0, 0, 0, 0.52)";
    ctx.beginPath();
    ctx.ellipse(x, y - 3 * scale, w * 0.47, h * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();

    if (w > 18) {
      const glowY = car.oncoming ? y + 6 * scale : y + 3 * scale;
      const glowR = w * (car.oncoming ? 0.52 : 0.38);
      const g = ctx.createRadialGradient(x, glowY, 2, x, glowY, glowR);
      if (car.oncoming) {
        g.addColorStop(0, "rgba(254, 249, 195, 0.26)");
        g.addColorStop(1, "rgba(254, 249, 195, 0)");
      } else {
        g.addColorStop(0, "rgba(239, 68, 68, 0.22)");
        g.addColorStop(1, "rgba(239, 68, 68, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, glowY, glowR, glowR * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.drawImage(sprite, x - w / 2, y - h + 10 * scale, w, h);
  }

  // ==================== LUSH ORGANIC CALIFORNIA ROADSIDE SCENERY ====================
  function getPropSprite(type, variant) {
    const key = `${type}_${variant || ""}`;
    if (propCache.has(key)) return propCache.get(key);

    let c, ctx;
    if (type === "palm") {
      c = makeCanvas(280, 420);
      ctx = c.getContext("2d");
      ctx.translate(140, 410);
      for (let i = 0; i < 22; i++) {
        const t = i / 22;
        const tx = Math.sin(t * 1.6) * 26;
        const ty = -t * 310;
        const r = 15 - t * 6.5;
        ctx.fillStyle = i % 2 === 0 ? "#573a25" : "#734e33";
        ctx.beginPath();
        ctx.ellipse(tx, ty, r, 11, 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
      const topX = Math.sin(1.6) * 26;
      const topY = -312;
      // Layered drooping California palm fronds with serrated leaflets
      const angles = [-2.4, -1.85, -1.25, -0.65, -0.1, 0.55, 1.15, 1.75, 2.35];
      angles.forEach((ang, idx) => {
        ctx.save();
        ctx.translate(topX, topY);
        ctx.rotate(ang);
        const len = 105 + (idx % 3) * 14;
        ctx.strokeStyle = "#166534";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(22, -len * 0.55, 10, -len);
        ctx.stroke();

        ctx.fillStyle = idx % 2 === 0 ? "#15803d" : "#22c55e";
        for (let l = 16; l < len - 6; l += 9) {
          const frac = l / len;
          const lw = (1 - Math.abs(frac - 0.45)) * 22;
          ctx.beginPath();
          ctx.ellipse(10 * frac, -l, lw, 4, 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    } else if (type === "pine" || type === "snow_pine") {
      const isSnow = type === "snow_pine";
      c = makeCanvas(280, 430);
      ctx = c.getContext("2d");
      ctx.translate(140, 418);

      // Textured Ponderosa pine bark trunk with 3D cylindrical shading
      const tGrad = ctx.createLinearGradient(-16, 0, 16, 0);
      tGrad.addColorStop(0, "#241309");
      tGrad.addColorStop(0.42, "#6e4427");
      tGrad.addColorStop(0.75, "#472915");
      tGrad.addColorStop(1, "#1c0e06");
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.moveTo(-17, 0);
      ctx.lineTo(-9, -320);
      ctx.lineTo(9, -320);
      ctx.lineTo(18, 0);
      ctx.closePath();
      ctx.fill();

      // Organic layered conifer bough clusters (deep core AO -> mid pine -> sunlit needle tips -> snow cushions)
      for (let tier = 0; tier < 9; tier++) {
        const tf = tier / 8;
        const cy = -72 - tier * 36;
        const span = 106 * (1 - tf * 0.78) + 14;
        const tufts = Math.max(3, Math.round(9 - tf * 5));

        // 1. Deep interior shadow boughs
        for (let k = 0; k < tufts; k++) {
          const kf = tufts === 1 ? 0 : (k / (tufts - 1)) * 2 - 1;
          const bx = kf * span * 0.85 + Math.sin(tier * 2.3 + k) * 6;
          const by = cy + Math.abs(kf) * 14;
          const rw = 26 * (1 - tf * 0.42);
          const rh = 19 * (1 - tf * 0.35);
          ctx.fillStyle = isSnow ? "#0d2e1d" : "#082213";
          ctx.beginPath();
          ctx.ellipse(bx, by + 5, rw, rh, kf * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Mid-tone & sunlit upper needle clusters
        for (let k = 0; k < tufts; k++) {
          const kf = tufts === 1 ? 0 : (k / (tufts - 1)) * 2 - 1;
          const bx = kf * span * 0.82 + Math.cos(tier * 1.7 + k) * 5;
          const by = cy + Math.abs(kf) * 12;
          const rw = 23 * (1 - tf * 0.42);
          const rh = 16 * (1 - tf * 0.35);
          const ng = ctx.createLinearGradient(bx - rw, by - rh, bx + rw, by + rh);
          ng.addColorStop(0, isSnow ? "#1e5638" : "#287547");
          ng.addColorStop(0.55, isSnow ? "#143f28" : "#185230");
          ng.addColorStop(1, "#0b2917");
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.ellipse(bx, by, rw, rh, kf * 0.22, 0, Math.PI * 2);
          ctx.fill();

          // 3. Draped alpine snow cushions resting on upper boughs
          if (isSnow) {
            const sg = ctx.createLinearGradient(bx, by - rh, bx, by + 2);
            sg.addColorStop(0, "#ffffff");
            sg.addColorStop(0.65, "#e2e8f0");
            sg.addColorStop(1, "rgba(148, 163, 184, 0.85)");
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.ellipse(bx - 1, by - rh * 0.34, rw * 0.86, rh * 0.52, kf * 0.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      // Crown spire tip
      ctx.fillStyle = isSnow ? "#f8fafc" : "#226b3f";
      ctx.beginPath();
      ctx.ellipse(0, -392, 9, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === "oak") {
      c = makeCanvas(320, 370);
      ctx = c.getContext("2d");
      ctx.translate(160, 358);
      // Gnarled multi-branch California live-oak trunk
      const tg = ctx.createLinearGradient(-24, 0, 24, 0);
      tg.addColorStop(0, "#291a10");
      tg.addColorStop(0.45, "#5c3d28");
      tg.addColorStop(1, "#21140b");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.quadraticCurveTo(-14, -70, -16, -135);
      ctx.lineTo(-56, -188);
      ctx.lineTo(-42, -195);
      ctx.lineTo(-4, -146);
      ctx.lineTo(38, -194);
      ctx.lineTo(52, -185);
      ctx.lineTo(15, -132);
      ctx.quadraticCurveTo(15, -68, 26, 0);
      ctx.closePath();
      ctx.fill();

      // Rich 3D shaded canopy clusters (shadow base -> mid -> warm sunlit crown)
      const clusters = [
        [-78, -172, 48], [76, -168, 46], [-42, -162, 52], [42, -160, 50],
        [-92, -202, 42], [88, -198, 40], [-54, -218, 56], [52, -214, 54],
        [0, -186, 60], [-24, -248, 54], [26, -244, 52], [0, -268, 50],
      ];
      for (const [ox, oy, r] of clusters) {
        ctx.fillStyle = "#102e14";
        ctx.beginPath();
        ctx.arc(ox + 4, oy + 7, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const [ox, oy, r] of clusters) {
        const fg = ctx.createRadialGradient(ox - r * 0.3, oy - r * 0.35, r * 0.1, ox, oy, r);
        fg.addColorStop(0, "#4d9e3e");
        fg.addColorStop(0.55, "#276926");
        fg.addColorStop(1, "#143b17");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(ox, oy, r * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "barn") {
      c = makeCanvas(400, 300);
      ctx = c.getContext("2d");
      ctx.translate(185, 288);
      // 3D Perspective Side Wall + cylindrical grain silo!
      const siloG = ctx.createLinearGradient(122, 0, 178, 0);
      siloG.addColorStop(0, "#64748b");
      siloG.addColorStop(0.45, "#e2e8f0");
      siloG.addColorStop(1, "#475569");
      ctx.fillStyle = siloG;
      ctx.fillRect(122, -215, 54, 215);
      ctx.beginPath();
      ctx.arc(149, -215, 27, Math.PI, 0);
      ctx.fill();

      // Shaded 3D right side wall of barn
      ctx.fillStyle = "#4c1111";
      ctx.beginPath();
      ctx.moveTo(110, -155);
      ctx.lineTo(148, -135);
      ctx.lineTo(148, -8);
      ctx.lineTo(110, 0);
      ctx.closePath();
      ctx.fill();

      // Main weathered red plank front facade
      const bg = ctx.createLinearGradient(-115, -160, 110, 0);
      bg.addColorStop(0, "#991b1b");
      bg.addColorStop(0.5, "#7f1d1d");
      bg.addColorStop(1, "#5c1313");
      ctx.fillStyle = bg;
      ctx.fillRect(-115, -155, 225, 155);
      ctx.strokeStyle = "rgba(0,0,0,0.18)";
      ctx.lineWidth = 2;
      for (let px = -100; px < 110; px += 16) {
        ctx.beginPath();
        ctx.moveTo(px, -155);
        ctx.lineTo(px, 0);
        ctx.stroke();
      }

      // Gambrel shingled roof + 3D side roof slope
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.moveTo(0, -266);
      ctx.lineTo(80, -230);
      ctx.lineTo(154, -135);
      ctx.lineTo(122, -155);
      ctx.closePath();
      ctx.fill();

      const rg = ctx.createLinearGradient(0, -266, 0, -155);
      rg.addColorStop(0, "#475569");
      rg.addColorStop(1, "#1e293b");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(-128, -155);
      ctx.lineTo(-80, -230);
      ctx.lineTo(0, -266);
      ctx.lineTo(80, -230);
      ctx.lineTo(124, -155);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = 4;
      ctx.stroke();

      // Hayloft window + white X-braced double barn doors
      ctx.fillStyle = "#111827";
      ctx.fillRect(-22, -214, 44, 38);
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 4;
      ctx.strokeRect(-22, -214, 44, 38);

      ctx.fillStyle = "#5c1313";
      ctx.fillRect(-48, -106, 96, 104);
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 6;
      ctx.strokeRect(-48, -106, 96, 104);
      ctx.beginPath();
      ctx.moveTo(0, -106);
      ctx.lineTo(0, -2);
      ctx.moveTo(-48, -106);
      ctx.lineTo(0, -2);
      ctx.moveTo(0, -106);
      ctx.lineTo(-48, -2);
      ctx.moveTo(0, -106);
      ctx.lineTo(48, -2);
      ctx.moveTo(48, -106);
      ctx.lineTo(0, -2);
      ctx.stroke();
    } else if (type === "boulder") {
      c = makeCanvas(210, 155);
      ctx = c.getContext("2d");
      ctx.translate(105, 144);
      // Multi-faceted 3D granite/coastal crag boulder
      ctx.fillStyle = "#272b33";
      ctx.beginPath();
      ctx.moveTo(-88, 0);
      ctx.lineTo(-74, -68);
      ctx.lineTo(-22, -116);
      ctx.lineTo(38, -102);
      ctx.lineTo(84, -48);
      ctx.lineTo(78, 0);
      ctx.closePath();
      ctx.fill();
      // Sunlit upper-left rock facet
      const g1 = ctx.createLinearGradient(-74, -116, 20, -10);
      g1.addColorStop(0, "#cbd5e1");
      g1.addColorStop(0.55, "#94a3b8");
      g1.addColorStop(1, "#64748b");
      ctx.fillStyle = g1;
      ctx.beginPath();
      ctx.moveTo(-86, 0);
      ctx.lineTo(-74, -68);
      ctx.lineTo(-22, -116);
      ctx.lineTo(14, -64);
      ctx.lineTo(-12, 0);
      ctx.closePath();
      ctx.fill();
      // Mid-lit central ridge facet
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.moveTo(-22, -116);
      ctx.lineTo(38, -102);
      ctx.lineTo(46, -42);
      ctx.lineTo(-12, 0);
      ctx.lineTo(14, -64);
      ctx.closePath();
      ctx.fill();
    } else if (type === "chevron") {
      c = makeCanvas(100, 175);
      ctx = c.getContext("2d");
      ctx.translate(50, 168);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-4, -115, 8, 115);
      ctx.fillStyle = "#facc15";
      roundRect(ctx, -34, -160, 68, 58, 5);
      ctx.fill();
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 4;
      ctx.strokeRect(-30, -156, 60, 50);
      const dir = variant === "L" ? -1 : 1;
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-dir * 10, -145);
      ctx.lineTo(dir * 12, -131);
      ctx.lineTo(-dir * 10, -117);
      ctx.stroke();
    } else if (type === "milepost") {
      c = makeCanvas(64, 130);
      ctx = c.getContext("2d");
      ctx.translate(32, 124);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-3, -70, 6, 70);
      ctx.fillStyle = "#15803d";
      roundRect(ctx, -19, -114, 38, 52, 3);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.strokeRect(-16, -111, 32, 46);
      ctx.fillStyle = "#fff";
      ctx.font = "900 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CA", 0, -94);
      ctx.fillText("1", 0, -76);
    } else if (type === "pole") {
      c = makeCanvas(130, 380);
      ctx = c.getContext("2d");
      ctx.translate(65, 372);
      const pg = ctx.createLinearGradient(-7, 0, 7, 0);
      pg.addColorStop(0, "#2b1d12");
      pg.addColorStop(0.45, "#5c402b");
      pg.addColorStop(1, "#24170e");
      ctx.fillStyle = pg;
      ctx.fillRect(-7, -340, 14, 340);
      ctx.fillRect(-48, -318, 96, 9);
      ctx.fillRect(-38, -284, 76, 8);
      ctx.fillStyle = "#93c5fd";
      for (const ix of [-42, -20, 20, 42]) ctx.fillRect(ix - 3, -326, 6, 8);
    } else if (type === "lamp") {
      c = makeCanvas(180, 380);
      ctx = c.getContext("2d");
      const dir = variant === "L" ? 1 : -1;
      ctx.translate(90, 372);
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -330);
      ctx.quadraticCurveTo(0, -352, dir * 64, -352);
      ctx.stroke();
      // Cobra-head streetlamp fixture
      ctx.fillStyle = "#334155";
      roundRect(ctx, dir * 64 - 14, -358, 28, 10, 4);
      ctx.fill();
      const glow = ctx.createRadialGradient(dir * 64, -346, 2, dir * 64, -346, 44);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(0.32, "rgba(253, 224, 71, 0.90)");
      glow.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(dir * 64, -346, 44, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === "billboard") {
      c = makeCanvas(320, 280);
      ctx = c.getContext("2d");
      ctx.translate(160, 270);
      // Steel I-beam legs + catwalk + floodlights
      ctx.fillStyle = "#334155";
      ctx.fillRect(-94, -124, 16, 124);
      ctx.fillRect(78, -124, 16, 124);
      ctx.fillStyle = "#0f172a";
      roundRect(ctx, -146, -256, 292, 142, 6);
      ctx.fill();
      ctx.strokeStyle = "#eab308";
      ctx.lineWidth = 6;
      ctx.strokeRect(-139, -249, 278, 128);
      const bg = ctx.createLinearGradient(-135, -245, 135, -120);
      bg.addColorStop(0, "#1e1b4b");
      bg.addColorStop(1, "#0f172a");
      ctx.fillStyle = bg;
      ctx.fillRect(-135, -245, 270, 120);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-135, -245, 270, 38);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CALIFORNIA HWY", 0, -218);
      ctx.fillStyle = "#fde047";
      ctx.font = "900 30px system-ui, sans-serif";
      ctx.fillText(variant || "NO MERCY!", 0, -156);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-148, -114, 296, 7);
    } else if (type === "bush") {
      c = makeCanvas(170, 110);
      ctx = c.getContext("2d");
      ctx.translate(85, 100);
      const puffs = [
        [-40, -22, 26], [40, -20, 25], [-18, -26, 30], [18, -25, 28], [0, -40, 34], [-24, -36, 24], [22, -34, 23],
      ];
      for (const [bx, by, r] of puffs) {
        const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, 2, bx, by, r);
        g.addColorStop(0, "#5c9449");
        g.addColorStop(0.6, "#355e2b");
        g.addColorStop(1, "#1b3315");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "speed_sign") {
      c = makeCanvas(86, 170);
      ctx = c.getContext("2d");
      ctx.translate(43, 164);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-4, -95, 8, 95);
      ctx.fillStyle = "#f8fafc";
      roundRect(ctx, -30, -158, 60, 74, 4);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3.5;
      ctx.strokeRect(-26, -154, 52, 66);
      ctx.fillStyle = "#0f172a";
      ctx.font = "900 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SPEED", 0, -138);
      ctx.fillText("LIMIT", 0, -126);
      ctx.font = "900 30px system-ui, sans-serif";
      ctx.fillText("55", 0, -96);
    } else if (type === "house") {
      c = makeCanvas(390, 280);
      ctx = c.getContext("2d");
      ctx.translate(180, 268);
      // 3D Perspective Side Wall
      ctx.fillStyle = "#a89b87";
      ctx.beginPath();
      ctx.moveTo(118, -148);
      ctx.lineTo(166, -128);
      ctx.lineTo(166, -10);
      ctx.lineTo(118, 0);
      ctx.closePath();
      ctx.fill();
      // Main Stucco / Clapboard California Villa Facade
      const wGrad = ctx.createLinearGradient(-122, -150, 118, 0);
      wGrad.addColorStop(0, "#e7dfd3");
      wGrad.addColorStop(0.55, "#f5efe6");
      wGrad.addColorStop(1, "#cfc4b2");
      ctx.fillStyle = wGrad;
      ctx.fillRect(-122, -148, 240, 148);
      // Roof overhang drop shadow
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(-122, -148, 240, 12);
      // Horizontal siding texture
      ctx.strokeStyle = "rgba(0,0,0,0.07)";
      ctx.lineWidth = 2;
      for (let sy = -132; sy < 0; sy += 13) {
        ctx.beginPath();
        ctx.moveTo(-122, sy);
        ctx.lineTo(118, sy);
        ctx.stroke();
      }
      // Brick chimney
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(62, -242, 26, 74);
      // 3D terracotta/slate pitched roof + side slope
      ctx.fillStyle = "#29231e";
      ctx.beginPath();
      ctx.moveTo(0, -244);
      ctx.lineTo(134, -145);
      ctx.lineTo(176, -126);
      ctx.lineTo(54, -220);
      ctx.closePath();
      ctx.fill();
      const rg = ctx.createLinearGradient(0, -244, 0, -145);
      rg.addColorStop(0, "#57493f");
      rg.addColorStop(1, "#332b25");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(-140, -145);
      ctx.lineTo(0, -244);
      ctx.lineTo(136, -145);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 4.5;
      ctx.stroke();
      // Porch steps, wood door & warm lit mullioned windows
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(-28, -10, 56, 10);
      ctx.fillStyle = "#5c3a21";
      roundRect(ctx, -19, -88, 38, 78, 3);
      ctx.fill();
      for (const wx of [-88, 46]) {
        const wg = ctx.createLinearGradient(wx, -114, wx, -64);
        wg.addColorStop(0, "#fef9c3");
        wg.addColorStop(1, "#f59e0b");
        ctx.fillStyle = wg;
        ctx.fillRect(wx, -112, 44, 48);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3.5;
        ctx.strokeRect(wx, -112, 44, 48);
        ctx.beginPath();
        ctx.moveTo(wx + 22, -112);
        ctx.lineTo(wx + 22, -64);
        ctx.moveTo(wx, -88);
        ctx.lineTo(wx + 44, -88);
        ctx.stroke();
      }
    } else if (type === "gas_station") {
      c = makeCanvas(430, 280);
      ctx = c.getContext("2d");
      ctx.translate(205, 268);
      // Rear convenience mart with 3D side wall & lit glass storefront
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(128, -126);
      ctx.lineTo(166, -112);
      ctx.lineTo(166, -8);
      ctx.lineTo(128, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-138, -126, 266, 126);
      const sg = ctx.createLinearGradient(-120, -94, -10, -20);
      sg.addColorStop(0, "#fef08a");
      sg.addColorStop(1, "#38bdf8");
      ctx.fillStyle = sg;
      ctx.fillRect(-122, -92, 130, 68);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.strokeRect(-122, -92, 130, 68);

      // Under-canopy bright ceiling bounce glow
      const cg = ctx.createLinearGradient(0, -186, 0, -40);
      cg.addColorStop(0, "rgba(254, 249, 195, 0.42)");
      cg.addColorStop(1, "rgba(254, 249, 195, 0)");
      ctx.fillStyle = cg;
      ctx.fillRect(-162, -186, 324, 146);

      // Brushed steel canopy columns + concrete island
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-144, -186, 16, 186);
      ctx.fillRect(128, -186, 16, 186);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-105, -10, 210, 10);

      // 3D Illuminated Gas Canopy Fascia (front + angled 3D side return)
      ctx.fillStyle = "#991b1b";
      ctx.beginPath();
      ctx.moveTo(174, -242);
      ctx.lineTo(202, -226);
      ctx.lineTo(202, -176);
      ctx.lineTo(174, -186);
      ctx.closePath();
      ctx.fill();

      const fg = ctx.createLinearGradient(0, -242, 0, -186);
      fg.addColorStop(0, "#ef4444");
      fg.addColorStop(0.68, "#b91c1c");
      fg.addColorStop(0.70, "#ffffff");
      fg.addColorStop(1, "#e2e8f0");
      ctx.fillStyle = fg;
      roundRect(ctx, -176, -242, 352, 56, 4);
      ctx.fill();
      ctx.fillStyle = "#fde047";
      ctx.font = "900 26px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PACIFIC  FUEL  24H", 0, -206);

      // Modern dual-hose fuel dispensers
      for (const px of [-72, 40]) {
        ctx.fillStyle = "#1e293b";
        roundRect(ctx, px, -80, 34, 72, 4);
        ctx.fill();
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(px + 2, -78, 30, 18);
        ctx.fillStyle = "#e0f2fe";
        ctx.fillRect(px + 5, -56, 24, 18);
      }
    } else if (type === "motel") {
      c = makeCanvas(440, 260);
      ctx = c.getContext("2d");
      ctx.translate(210, 248);
      // 3D side wing depth wall
      ctx.fillStyle = "#c2a36b";
      ctx.beginPath();
      ctx.moveTo(164, -168);
      ctx.lineTo(204, -148);
      ctx.lineTo(204, -10);
      ctx.lineTo(164, 0);
      ctx.closePath();
      ctx.fill();

      // 2-story California Sunset Motel stucco building
      const mg = ctx.createLinearGradient(-168, -168, 164, 0);
      mg.addColorStop(0, "#fef3c7");
      mg.addColorStop(1, "#e5c88e");
      ctx.fillStyle = mg;
      ctx.fillRect(-168, -168, 332, 168);
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(-176, -180, 348, 15);
      // Overhang shadows
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(-168, -165, 332, 10);
      ctx.fillRect(-168, -78, 332, 10);

      // Second-floor walkway & wrought-iron balustrade
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-170, -88, 336, 10);
      ctx.fillStyle = "#1e293b";
      for (let rx = -160; rx <= 156; rx += 18) ctx.fillRect(rx, -110, 2.5, 22);
      ctx.fillRect(-168, -110, 332, 3);

      // Room doors & warm/cool backlit curtains
      for (const wx of [-136, -54, 28, 106]) {
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(wx, -68, 26, 68);
        ctx.fillStyle = "#fde047";
        ctx.fillRect(wx + 30, -60, 26, 34);
        ctx.fillStyle = "#0ea5e9";
        ctx.fillRect(wx, -156, 24, 46);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(wx + 28, -150, 26, 32);
      }

      // Glowing Vice-pink/gold Neon MOTEL rooftop sign with bloom
      const ng = ctx.createRadialGradient(0, -206, 8, 0, -206, 95);
      ng.addColorStop(0, "rgba(244, 63, 94, 0.42)");
      ng.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(0, -206, 95, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0f172a";
      roundRect(ctx, -84, -228, 168, 44, 7);
      ctx.fill();
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.font = "900 26px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PALM MOTEL", 0, -197);
    } else if (type === "diner") {
      c = makeCanvas(420, 250);
      ctx = c.getContext("2d");
      ctx.translate(200, 238);
      // 3D curved stainless-steel side endcap
      ctx.fillStyle = "#64748b";
      roundRect(ctx, 146, -126, 44, 122, 12);
      ctx.fill();

      // Streamliner Art-Deco Chrome & Neon Diner Body
      const dg = ctx.createLinearGradient(0, -138, 0, 0);
      dg.addColorStop(0, "#f8fafc");
      dg.addColorStop(0.35, "#cbd5e1");
      dg.addColorStop(0.7, "#e2e8f0");
      dg.addColorStop(1, "#64748b");
      ctx.fillStyle = dg;
      roundRect(ctx, -166, -136, 332, 136, 14);
      ctx.fill();

      // Red & cyan neon trim bands + checkerboard tile frieze
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-164, -142, 328, 20);
      ctx.fillStyle = "#22d3ee";
      ctx.fillRect(-164, -120, 328, 6);
      for (let cx0 = -156; cx0 < 156; cx0 += 16) {
        ctx.fillStyle = (Math.floor((cx0 + 156) / 16) % 2 === 0) ? "#0f172a" : "#f8fafc";
        ctx.fillRect(cx0, -26, 16, 8);
      }

      // Warm lit panoramic diner booths visible inside windows
      for (const wx of [-144, -58, 28, 104]) {
        const wg = ctx.createLinearGradient(wx, -98, wx, -42);
        wg.addColorStop(0, "#fef9c3");
        wg.addColorStop(1, "#fb923c");
        ctx.fillStyle = wg;
        roundRect(ctx, wx, -98, 54, 54, 4);
        ctx.fill();
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Neon DINER roof sign with cyan/rose halo bloom
      const ng = ctx.createRadialGradient(0, -184, 8, 0, -184, 96);
      ng.addColorStop(0, "rgba(34, 211, 238, 0.42)");
      ng.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(0, -184, 96, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#090d16";
      roundRect(ctx, -90, -208, 180, 50, 9);
      ctx.fill();
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#fb7185";
      ctx.font = "900 30px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DINER 24H", 0, -173);
    } else if (type === "vineyard") {
      c = makeCanvas(190, 130);
      ctx = c.getContext("2d");
      ctx.translate(95, 122);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-68, -78, 10, 78);
      ctx.fillRect(58, -78, 10, 78);
      ctx.fillRect(-72, -64, 144, 6);
      ctx.fillRect(-72, -38, 144, 5);
      for (let vx = -60; vx <= 60; vx += 24) {
        const vg = ctx.createRadialGradient(vx - 5, -62, 2, vx, -54, 22);
        vg.addColorStop(0, "#4ade80");
        vg.addColorStop(0.6, "#16a34a");
        vg.addColorStop(1, "#14532d");
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(vx, -56, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#581c87";
        ctx.beginPath();
        ctx.arc(vx + 4, -35, 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "cactus") {
      c = makeCanvas(120, 170);
      ctx = c.getContext("2d");
      ctx.translate(60, 164);
      const cg = ctx.createLinearGradient(-12, 0, 12, 0);
      cg.addColorStop(0, "#14532d");
      cg.addColorStop(0.45, "#22c55e");
      cg.addColorStop(1, "#14532d");
      ctx.fillStyle = cg;
      roundRect(ctx, -11, -136, 22, 136, 10);
      ctx.fill();
      roundRect(ctx, -40, -104, 16, 46, 7);
      ctx.fill();
      roundRect(ctx, -40, -72, 32, 16, 6);
      ctx.fill();
      roundRect(ctx, 24, -88, 16, 42, 7);
      ctx.fill();
      roundRect(ctx, 8, -60, 32, 16, 6);
      ctx.fill();
    } else if (type === "cone") {
      c = makeCanvas(56, 72);
      ctx = c.getContext("2d");
      ctx.translate(28, 68);
      ctx.fillStyle = "#c2410c";
      ctx.fillRect(-20, -8, 40, 8);
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.moveTo(-6, -58);
      ctx.lineTo(6, -58);
      ctx.lineTo(15, -8);
      ctx.lineTo(-15, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(-9, -40);
      ctx.lineTo(9, -40);
      ctx.lineTo(11, -26);
      ctx.lineTo(-11, -26);
      ctx.closePath();
      ctx.fill();
    } else if (type === "hydrant") {
      c = makeCanvas(56, 78);
      ctx = c.getContext("2d");
      ctx.translate(28, 72);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(-13, -10, 26, 10);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-10, -48, 20, 38);
      ctx.fillRect(-16, -40, 32, 12);
      ctx.beginPath();
      ctx.arc(0, -48, 11, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-4, -64, 8, 6);
    }

    propCache.set(key, c);
    return c;
  }

  function drawProp(ctx, x, y, scale, prop, roadScreenW) {
    if (scale <= 0.008 || prop.broken) return;

    if (prop.type === "finish_arch") {
      const span = roadScreenW * 2.15;
      const pillarH = 380 * scale;
      const pillarW = Math.max(5, 34 * scale);
      if (pillarH < 8) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-span / 2 - pillarW, -pillarH, pillarW, pillarH);
      ctx.fillRect(span / 2, -pillarH, pillarW, pillarH);
      const bannerH = Math.max(8, 76 * scale);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-span / 2 - pillarW, -pillarH, span + pillarW * 2, bannerH);
      const checks = 16;
      const cw = (span + pillarW * 2) / checks;
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < checks; i++) {
        ctx.fillRect(
          -span / 2 - pillarW + i * cw,
          -pillarH + (i % 2 === 0 ? 0 : bannerH / 2),
          cw,
          bannerH / 2
        );
      }
      if (bannerH > 18) {
        ctx.fillStyle = "#dc2626";
        const tagW = span * 0.42;
        ctx.fillRect(-tagW / 2, -pillarH + bannerH * 0.14, tagW, bannerH * 0.72);
        ctx.fillStyle = "#fde047";
        ctx.font = `900 ${Math.round(bannerH * 0.52)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("FINISH", 0, -pillarH + bannerH * 0.52);
      }
      ctx.restore();
      return;
    }

    if (prop.type === "bridge_tower") {
      const span = roadScreenW * 2.38;
      const towerH = 460 * scale;
      const legW = Math.max(4, 28 * scale);
      if (towerH < 8) return;
      ctx.save();
      ctx.translate(x, y);
      const tg = ctx.createLinearGradient(-span / 2 - legW, 0, -span / 2, 0);
      tg.addColorStop(0, "#7c2d12");
      tg.addColorStop(0.5, "#ea580c");
      tg.addColorStop(1, "#9a3412");
      ctx.fillStyle = tg;
      ctx.fillRect(-span / 2 - legW, -towerH, legW, towerH);
      ctx.fillRect(span / 2, -towerH, legW, towerH);
      ctx.fillStyle = "#c2410c";
      for (const frac of [0.58, 0.78, 0.96]) {
        const by = -towerH * frac;
        ctx.fillRect(-span / 2 - legW, by, span + legW * 2, Math.max(3, 20 * scale));
      }
      if (towerH > 35) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(-span / 2 - legW / 2, -towerH - 4 * scale, Math.max(2, 5 * scale), 0, Math.PI * 2);
        ctx.arc(span / 2 + legW / 2, -towerH - 4 * scale, Math.max(2, 5 * scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (prop.type === "gantry") {
      const span = roadScreenW * 2.25;
      const pillarH = 340 * scale;
      const pillarW = Math.max(4, 22 * scale);
      if (pillarH < 8) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(-span / 2 - pillarW, -pillarH, pillarW, pillarH);
      ctx.fillRect(span / 2, -pillarH, pillarW, pillarH);
      ctx.fillStyle = "#475569";
      ctx.fillRect(-span / 2 - pillarW, -pillarH + 10 * scale, span + pillarW * 2, Math.max(3, 18 * scale));
      const signW = span * 0.78;
      const signH = Math.max(10, 82 * scale);
      const sg = ctx.createLinearGradient(0, -pillarH - signH * 0.15, 0, -pillarH + signH * 0.85);
      sg.addColorStop(0, "#166534");
      sg.addColorStop(1, "#14532d");
      ctx.fillStyle = sg;
      roundRect(ctx, -signW / 2, -pillarH - signH * 0.15, signW, signH, Math.max(2, 6 * scale));
      ctx.fill();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = Math.max(1, 3.5 * scale);
      ctx.strokeRect(-signW / 2 + 4 * scale, -pillarH - signH * 0.15 + 4 * scale, signW - 8 * scale, signH - 8 * scale);
      if (signH > 20) {
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 ${Math.round(signH * 0.40)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(prop.variant || "CA HWY 1", 0, -pillarH + signH * 0.35);
      }
      ctx.restore();
      return;
    }

    const sprite = getPropSprite(prop.type, prop.variant);
    if (!sprite) return;
    const s = scale * (prop.scale || 1);
    const w = sprite.width * s;
    const h = sprite.height * s;
    if (h < 4) return;

    // Grounded ambient occlusion shadow under trees, boulders & buildings
    if (w > 10 && prop.type !== "lamp") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      const sw = prop.type === "palm" || prop.type === "pole" ? w * 0.18 : w * 0.38;
      ctx.ellipse(x + sw * 0.18, y + 2 * s, sw, Math.max(2, sw * 0.18), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm sodium/neon light pool cast onto the highway shoulder & asphalt from streetlamps & roadside diners/motels!
    if (w > 18 && (prop.type === "lamp" || prop.type === "diner" || prop.type === "motel" || prop.type === "gas_station")) {
      const dir = prop.type === "lamp" ? (prop.variant === "L" ? 1 : -1) : (prop.offset < 0 ? 1 : -1);
      const lx = x + dir * (prop.type === "lamp" ? 68 * s : w * 0.38);
      const lr = prop.type === "lamp" ? 130 * s : w * 0.55;
      const lg = ctx.createRadialGradient(lx, y + 3 * s, 2, lx, y + 3 * s, lr);
      lg.addColorStop(0, prop.type === "diner" ? "rgba(56, 189, 248, 0.22)" : "rgba(254, 240, 138, 0.24)");
      lg.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(lx, y + 3 * s, lr, lr * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.drawImage(sprite, x - w / 2, y - h + 6 * s, w, h);
  }

  global.RoadSprites = {
    getPanorama,
    drawBiker,
    drawCar,
    drawProp,
  };
})(window);
