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

  // ==================== PRE-RENDERED PANORAMA BACKDROPS ====================
  function getPanorama(cfg) {
    const key = `pano_${cfg.id}`;
    if (panoCache.has(key)) return panoCache.get(key);

    const W = 1280;
    const H = 300;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");

    // 1. Rich Multi-Stop Atmospheric Sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0, cfg.skyTop);
    skyGrad.addColorStop(0.58, cfg.skyMid);
    skyGrad.addColorStop(1, cfg.skyBot);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Soft Painted Cloud Bands (or Night Stars)
    if (cfg.citySkyline) {
      for (let i = 0; i < 85; i++) {
        const sx = (i * 197) % W;
        const sy = (i * 73) % (H * 0.58);
        ctx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.75)" : "rgba(186,230,253,0.45)";
        ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1.5, i % 5 === 0 ? 2 : 1.5);
      }
    } else {
      // Seamless tileable 32-bit sunlit cumulus cloud clusters (merged offscreen so zero overlap rings!)
      const cloudCanvas = makeCanvas(160, 76);
      const cctx = cloudCanvas.getContext("2d");
      const drawCloud = (cx, cy, sc) => {
        cctx.clearRect(0, 0, 160, 76);
        const puffs = [
          { dx: -44, dy: 8, r: 20 },
          { dx: 44, dy: 9, r: 19 },
          { dx: -22, dy: 2, r: 26 },
          { dx: 24, dy: 3, r: 25 },
          { dx: 0, dy: -4, r: 32 },
        ];
        cctx.fillStyle = "#b8b4c8";
        for (const pf of puffs) {
          cctx.beginPath();
          cctx.arc(80 + pf.dx, 40 + pf.dy + 4, pf.r, 0, Math.PI * 2);
          cctx.fill();
        }
        cctx.fillStyle = "#fff8ec";
        for (const pf of puffs) {
          cctx.beginPath();
          cctx.arc(80 + pf.dx, 40 + pf.dy, pf.r * 0.93, 0, Math.PI * 2);
          cctx.fill();
        }
        ctx.save();
        ctx.globalAlpha = 0.38;
        ctx.drawImage(cloudCanvas, cx - 80 * sc, cy - 40 * sc, 160 * sc, 76 * sc);
        ctx.restore();
      };
      for (let i = 0; i < 8; i++) {
        const cx = ((i * 165 + cfg.id * 97 + 60) % W);
        const cy = 42 + (i % 3) * 30;
        const sc = 0.85 + (i % 3) * 0.28;
        drawCloud(cx, cy, sc);
        if (cx < 120) drawCloud(cx + W, cy, sc);
        if (cx > W - 120) drawCloud(cx - W, cy, sc);
      }
    }

    // 3. Sun / Moon + Atmospheric Glow
    const sunX = W * (cfg.sunXFrac || 0.68);
    const sunY = H * 0.66;
    const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 170);
    halo.addColorStop(0, cfg.sunColor);
    halo.addColorStop(0.22, "rgba(255, 242, 185, 0.55)");
    halo.addColorStop(0.55, "rgba(255, 190, 110, 0.18)");
    halo.addColorStop(1, "rgba(255, 160, 80, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 170, 0, Math.PI * 2);
    ctx.fill();

    // 4. Distant Layered Mountain Ridges with Faceted Sunlit/Shadowed Slopes!
    if (cfg.citySkyline) {
      const bW = 28;
      for (let bx = 0; bx < W; bx += bW) {
        const idx = Math.floor(bx / bW);
        const bh = 28 + Math.abs(Math.sin(idx * 2.7 + 1.1) * 78) + (idx % 7 === 0 ? 35 : 0);
        ctx.fillStyle = idx % 2 === 0 ? "#0c1226" : "#111936";
        ctx.fillRect(bx, H - bh, bW - 2, bh);
        ctx.fillStyle = "rgba(253, 224, 71, 0.55)";
        for (let wy = H - bh + 6; wy < H - 8; wy += 8) {
          for (let wx = bx + 4; wx < bx + bW - 7; wx += 7) {
            if (((wx * 3 + wy + idx) % 5) === 0) ctx.fillRect(wx, wy, 3, 4);
          }
        }
      }
    } else {
      const drawRidge = (baseH, amp, colTop, colBot, seed, snow, treeLine) => {
        const pts = [];
        const rGrad = ctx.createLinearGradient(0, H - baseH - amp, 0, H);
        rGrad.addColorStop(0, colTop);
        rGrad.addColorStop(1, colBot);
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 8) {
          const a = (x / W) * Math.PI * 2;
          const n =
            Math.sin(a * 2 + seed) * 0.42 +
            Math.sin(a * 5 + seed * 2.1) * 0.28 +
            Math.cos(a * 9 + seed * 0.7) * 0.16 +
            Math.sin(a * 17 + seed) * 0.08;
          const y = H - baseH - (n * 0.5 + 0.5) * amp;
          pts.push({ x, y });
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fill();

        // Faceted ridge shading: slopes facing sun get warm highlight, away get cool shadow
        ctx.save();
        ctx.clip();
        for (let i = 0; i < pts.length - 1; i++) {
          const pA = pts[i];
          const pB = pts[i + 1];
          const slope = pB.y - pA.y;
          if (Math.abs(slope) > 0.35) {
            ctx.fillStyle = slope < 0
              ? "rgba(255, 245, 210, 0.11)"
              : "rgba(10, 14, 30, 0.18)";
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.lineTo(pB.x + 18, H);
            ctx.lineTo(pA.x - 10, H);
            ctx.closePath();
            ctx.fill();
          }
        }

        if (snow) {
          const snowLineY = H - baseH - amp * 0.58;
          const sGrad = ctx.createLinearGradient(0, H - baseH - amp, 0, snowLineY + 14);
          sGrad.addColorStop(0, "rgba(248, 250, 252, 0.94)");
          sGrad.addColorStop(0.7, "rgba(226, 232, 240, 0.76)");
          sGrad.addColorStop(1, "rgba(226, 232, 240, 0)");
          ctx.fillStyle = sGrad;
          ctx.fillRect(0, 0, W, snowLineY + 14);
        }
        ctx.restore();

        // Distant foothill tree-line silhouette
        if (treeLine) {
          ctx.fillStyle = shadeHex(colBot, -16);
          for (let i = 0; i < pts.length; i += 2) {
            const p = pts[i];
            const th = 4 + ((i * 7) % 5);
            ctx.beginPath();
            ctx.moveTo(p.x - 3, p.y + 2);
            ctx.lineTo(p.x, p.y - th);
            ctx.lineTo(p.x + 3, p.y + 2);
            ctx.fill();
          }
        }
      };

      drawRidge(
        42,
        105,
        shadeHex(cfg.mountainColor, 18),
        cfg.mountainColor,
        cfg.id * 1.9 + 0.4,
        !!cfg.snowCaps,
        false
      );
      drawRidge(
        18,
        58,
        shadeHex(cfg.foothillColor, 14),
        cfg.foothillColor,
        cfg.id * 3.1 + 2.2,
        false,
        cfg.propSet !== "coast"
      );
    }

    // 5. Subtle Horizon Atmospheric Haze Band
    const [fr, fg, fb] = cfg.fogRgb;
    const haze = ctx.createLinearGradient(0, H - 36, 0, H);
    haze.addColorStop(0, `rgba(${fr},${fg},${fb},0)`);
    haze.addColorStop(1, `rgba(${fr},${fg},${fb},0.55)`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, H - 36, W, 36);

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
    const bikeDark = shadeHex(bikeCol, -55);
    ctx.save();
    ctx.translate(x, y);

    // 1. Detailed Fallen Superbike skidding on its side
    const slideX = -52 * scale * Math.min(1, crashTime * 1.45);
    ctx.save();
    ctx.translate(slideX, -18 * scale);
    ctx.rotate(1.42);
    // Two wheels with silver rims
    for (const wy of [-32, 22]) {
      ctx.fillStyle = "#0b0c10";
      ctx.beginPath();
      ctx.arc(0, wy * scale, 16 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2.5 * scale;
      ctx.beginPath();
      ctx.arc(0, wy * scale, 9 * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Engine block & chrome pipe
    ctx.fillStyle = "#475569";
    ctx.fillRect(-10 * scale, -18 * scale, 20 * scale, 30 * scale);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(8 * scale, -12 * scale, 5 * scale, 30 * scale);
    // Shaded bike fairing
    const fg = ctx.createLinearGradient(-15 * scale, 0, 15 * scale, 0);
    fg.addColorStop(0, bikeDark);
    fg.addColorStop(0.5, bikeCol);
    fg.addColorStop(1, bikeDark);
    ctx.fillStyle = fg;
    roundRect(ctx, -14 * scale, -26 * scale, 28 * scale, 46 * scale, 7 * scale);
    ctx.fill();
    ctx.restore();

    // Sparks & skid smoke
    if (crashTime < 0.95) {
      ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
      ctx.beginPath();
      ctx.arc(slideX - 10 * scale, -14 * scale, (14 + crashTime * 18) * scale, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#fde047" : "#fb923c";
        const sx = slideX + Math.sin(time * 38 + i * 1.7) * 28 * scale;
        const sy = -Math.abs(Math.cos(time * 31 + i)) * 22 * scale;
        ctx.fillRect(sx, sy, Math.max(2, 4.5 * scale), Math.max(2, 2.5 * scale));
      }
    }

    // 2. Anatomically Proportioned Rider: Tumble (0..0.9s) -> Sprint Back to Bike (0.9..1.8s)
    if (crashTime < 0.9) {
      const rx = 56 * scale * (crashTime / 0.9);
      const bounce = Math.abs(Math.sin(crashTime * 9.5)) * 34 * scale;
      ctx.save();
      ctx.translate(rx, -20 * scale - bounce);
      ctx.rotate(crashTime * 10);
      // Tucked leather body
      ctx.fillStyle = isCop ? "#172554" : "#1c1f29";
      roundRect(ctx, -11 * scale, -18 * scale, 22 * scale, 32 * scale, 6 * scale);
      ctx.fill();
      ctx.fillStyle = "#1e3a5f";
      ctx.fillRect(-9 * scale, 10 * scale, 7 * scale, 14 * scale);
      ctx.fillRect(2 * scale, 10 * scale, 7 * scale, 14 * scale);
      // Compact shaded helmet
      ctx.fillStyle = bikeCol;
      ctx.beginPath();
      ctx.arc(0, -24 * scale, 10.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const runFrac = Math.min(1, (crashTime - 0.9) / 0.85);
      const rx = 56 * scale * (1 - runFrac) + slideX * runFrac;
      const stride = Math.sin(time * 24);
      const bob = Math.abs(Math.cos(time * 24)) * 5 * scale;

      ctx.save();
      ctx.translate(rx, -bob);
      // Running shadow
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.ellipse(0, bob - 2 * scale, 16 * scale, 4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Athletic sprinting legs & boots
      ctx.strokeStyle = "#1e3557";
      ctx.lineWidth = Math.max(2, 8.5 * scale);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-4 * scale, -32 * scale);
      ctx.lineTo((-5 + stride * 14) * scale, -5 * scale);
      ctx.moveTo(4 * scale, -32 * scale);
      ctx.lineTo((5 - stride * 14) * scale, -5 * scale);
      ctx.stroke();

      // Leather jacket torso leaning forward into sprint
      ctx.fillStyle = isCop ? "#172554" : "#1c1f29";
      ctx.beginPath();
      ctx.moveTo(-12 * scale, -30 * scale);
      ctx.lineTo(12 * scale, -30 * scale);
      ctx.lineTo(15 * scale, -64 * scale);
      ctx.lineTo(-15 * scale, -64 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bikeCol;
      ctx.fillRect(-4 * scale, -60 * scale, 8 * scale, 22 * scale);

      // Pumping arms
      ctx.strokeStyle = "#1c1f29";
      ctx.lineWidth = Math.max(2, 6.5 * scale);
      ctx.beginPath();
      ctx.moveTo(-13 * scale, -58 * scale);
      ctx.lineTo((-21 - stride * 10) * scale, -40 * scale);
      ctx.moveTo(13 * scale, -58 * scale);
      ctx.lineTo((21 + stride * 10) * scale, -40 * scale);
      ctx.stroke();

      // Compact helmet with highlight
      ctx.fillStyle = bikeCol;
      ctx.beginPath();
      ctx.arc(0, -74 * scale, 10.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.arc(-3 * scale, -77 * scale, 3 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // ==================== REALISTIC 90s TRAFFIC VEHICLES (PROPER PROPORTIONS) ====================
  function getCarSprite(kind, color, oncoming) {
    const key = `${kind}_${color}_${oncoming ? "F" : "R"}`;
    if (carCache.has(key)) return carCache.get(key);

    const isSemi = kind === "semi";
    const isPickup = kind === "pickup";
    // Realistic scale relative to 178px wide biker! A car is ~2.2x wider than a bike.
    const W = isSemi ? 330 : 280;
    const H = isSemi ? 310 : 195;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");

    const cx = W / 2;
    const by = H - 12;
    const dark = shadeHex(color, -68);
    const light = shadeHex(color, 52);

    ctx.save();
    ctx.translate(cx, by);

    if (isSemi) {
      // Wide Heavy 18-Wheeler Highway Semi
      ctx.fillStyle = "#0b0c10";
      roundRect(ctx, -118, -42, 34, 42, 5);
      ctx.fill();
      roundRect(ctx, 84, -42, 34, 42, 5);
      ctx.fill();

      const boxGrad = ctx.createLinearGradient(-126, -270, 126, -38);
      boxGrad.addColorStop(0, "#94a3b8");
      boxGrad.addColorStop(0.25, "#f8fafc");
      boxGrad.addColorStop(0.75, "#e2e8f0");
      boxGrad.addColorStop(1, "#64748b");
      ctx.fillStyle = boxGrad;
      roundRect(ctx, -124, -274, 248, 238, 6);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.fillRect(-124, -172, 248, 30);

      if (oncoming) {
        // Cab front
        ctx.fillStyle = dark;
        roundRect(ctx, -98, -158, 196, 120, 10);
        ctx.fill();
        ctx.fillStyle = "#e2e8f0";
        roundRect(ctx, -46, -112, 92, 62, 5);
        ctx.fill();
        ctx.fillStyle = "#1e293b";
        for (let gx = -38; gx <= 38; gx += 11) ctx.fillRect(gx, -106, 5, 50);
        ctx.fillStyle = "#0f172a";
        roundRect(ctx, -80, -148, 160, 32, 4);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-90, -76, 30, 18);
        ctx.fillRect(60, -76, 30, 18);
      } else {
        // Rear cargo doors + steel underride guard + mudflaps
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 3;
        ctx.strokeRect(-114, -264, 112, 214);
        ctx.strokeRect(2, -264, 112, 214);
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(-120, -44, 240, 15);
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(-110, -41, 32, 10);
        ctx.fillRect(78, -41, 32, 10);
        for (let mx = -84; mx <= 84; mx += 42) {
          ctx.beginPath();
          ctx.arc(mx, -267, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Wide, Low-Slung 90s Sports Coupe / Sedan / Pickup
      const bw = isPickup ? 236 : 244;
      const lowerH = isPickup ? 70 : 62;
      const cabH = isPickup ? 58 : 48;

      // Wide rubber tires
      ctx.fillStyle = "#090a0d";
      roundRect(ctx, -bw * 0.46, -34, 38, 34, 6);
      ctx.fill();
      roundRect(ctx, bw * 0.46 - 38, -34, 38, 34, 6);
      ctx.fill();

      // Cabin greenhouse with slanted pillars
      const cabGrad = ctx.createLinearGradient(0, -lowerH - cabH - 18, 0, -lowerH);
      cabGrad.addColorStop(0, light);
      cabGrad.addColorStop(1, color);
      ctx.fillStyle = cabGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.40, -lowerH - 14);
      ctx.lineTo(bw * 0.40, -lowerH - 14);
      ctx.lineTo(bw * 0.30, -lowerH - cabH - 14);
      ctx.lineTo(-bw * 0.30, -lowerH - cabH - 14);
      ctx.closePath();
      ctx.fill();

      // Reflective tinted glass
      const glassGrad = ctx.createLinearGradient(-60, -lowerH - cabH, 60, -lowerH - 14);
      glassGrad.addColorStop(0, "#0f172a");
      glassGrad.addColorStop(0.45, "#334155");
      glassGrad.addColorStop(0.55, "#64748b");
      glassGrad.addColorStop(1, "#0f172a");
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.35, -lowerH - 18);
      ctx.lineTo(bw * 0.35, -lowerH - 18);
      ctx.lineTo(bw * 0.26, -lowerH - cabH - 9);
      ctx.lineTo(-bw * 0.26, -lowerH - cabH - 9);
      ctx.closePath();
      ctx.fill();

      // Sculpted lower body with metallic horizon specular highlight
      const bodyGrad = ctx.createLinearGradient(0, -lowerH - 18, 0, -14);
      bodyGrad.addColorStop(0, light);
      bodyGrad.addColorStop(0.28, color);
      bodyGrad.addColorStop(0.55, light);
      bodyGrad.addColorStop(1, dark);
      ctx.fillStyle = bodyGrad;
      roundRect(ctx, -bw / 2, -lowerH - 18, bw, lowerH, 12);
      ctx.fill();

      if (kind === "sports" && !oncoming) {
        ctx.fillStyle = dark;
        ctx.fillRect(-bw * 0.44, -lowerH - 29, 12, 12);
        ctx.fillRect(bw * 0.44 - 12, -lowerH - 29, 12, 12);
        ctx.fillStyle = color;
        roundRect(ctx, -bw * 0.48, -lowerH - 35, bw * 0.96, 8, 3);
        ctx.fill();
      }

      // Molded bumper + chrome strip
      ctx.fillStyle = "#181b22";
      roundRect(ctx, -bw * 0.51, -34, bw * 1.02, 18, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
      ctx.fillRect(-bw * 0.48, -32, bw * 0.96, 2.5);

      if (oncoming) {
        ctx.fillStyle = "#0f1117";
        roundRect(ctx, -bw * 0.22, -56, bw * 0.44, 18, 4);
        ctx.fill();
        for (const s of [-1, 1]) {
          const hx = s * bw * 0.35;
          ctx.fillStyle = "#fef9c3";
          roundRect(ctx, hx - 22, -60, 44, 18, 4);
          ctx.fill();
          const hGlow = ctx.createRadialGradient(hx, -50, 2, hx, -50, 34);
          hGlow.addColorStop(0, "rgba(255, 252, 200, 0.85)");
          hGlow.addColorStop(1, "rgba(255, 240, 150, 0)");
          ctx.fillStyle = hGlow;
          ctx.beginPath();
          ctx.arc(hx, -50, 34, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        for (const s of [-1, 1]) {
          const tx = s > 0 ? bw * 0.5 - 52 : -bw * 0.5 + 8;
          ctx.fillStyle = "#dc2626";
          roundRect(ctx, tx, -62, 44, 18, 3);
          ctx.fill();
          ctx.fillStyle = "#f59e0b";
          ctx.fillRect(s > 0 ? tx + 30 : tx, -62, 14, 7);
          ctx.fillStyle = "#fca5a5";
          ctx.fillRect(tx + 9, -54, 16, 6);
        }
        ctx.fillStyle = "#f1f5f9";
        roundRect(ctx, -22, -56, 44, 19, 3);
        ctx.fill();
        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(-16, -50, 32, 6);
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

    ctx.fillStyle = "rgba(0,0,0,0.44)";
    ctx.beginPath();
    ctx.ellipse(x, y - 3 * scale, w * 0.46, h * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();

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
    } else if (type === "pine") {
      c = makeCanvas(260, 420);
      ctx = c.getContext("2d");
      ctx.translate(130, 410);
      const tGrad = ctx.createLinearGradient(-16, 0, 16, 0);
      tGrad.addColorStop(0, "#3b2314");
      tGrad.addColorStop(0.5, "#6b4226");
      tGrad.addColorStop(1, "#261409");
      ctx.fillStyle = tGrad;
      ctx.fillRect(-15, -105, 30, 105);

      for (let layer = 0; layer < 6; layer++) {
        const y0 = -72 - layer * 52;
        const w0 = 104 - layer * 14;
        const h0 = 92 - layer * 6;
        const g = ctx.createLinearGradient(-w0, y0, w0, y0 - h0);
        g.addColorStop(0, "#092616");
        g.addColorStop(0.55, "#165232");
        g.addColorStop(1, "#2f8556");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-w0, y0);
        ctx.lineTo(-w0 * 0.38, y0 - h0 * 0.42);
        ctx.lineTo(-w0 * 0.65, y0 - h0 * 0.38);
        ctx.lineTo(0, y0 - h0);
        ctx.lineTo(w0 * 0.65, y0 - h0 * 0.38);
        ctx.lineTo(w0 * 0.38, y0 - h0 * 0.42);
        ctx.lineTo(w0, y0);
        ctx.closePath();
        ctx.fill();
      }
    } else if (type === "oak") {
      c = makeCanvas(300, 360);
      ctx = c.getContext("2d");
      ctx.translate(150, 350);
      ctx.fillStyle = "#4a3222";
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(-14, -135);
      ctx.lineTo(14, -135);
      ctx.lineTo(24, 0);
      ctx.fill();
      const puffs = [
        { x: -58, y: -170, r: 60, c: "#16421a" },
        { x: 58, y: -166, r: 58, c: "#133816" },
        { x: 0, y: -222, r: 72, c: "#236b28" },
        { x: -30, y: -198, r: 56, c: "#348a39" },
        { x: 32, y: -190, r: 54, c: "#1f5e24" },
      ];
      for (const p of puffs) {
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "barn") {
      c = makeCanvas(340, 290);
      ctx = c.getContext("2d");
      ctx.translate(170, 280);
      ctx.fillStyle = "#7f1d1d";
      ctx.fillRect(-125, -155, 250, 155);
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(-138, -155);
      ctx.lineTo(-85, -230);
      ctx.lineTo(0, -264);
      ctx.lineTo(85, -230);
      ctx.lineTo(138, -155);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = 7;
      ctx.strokeRect(-48, -104, 96, 102);
      ctx.beginPath();
      ctx.moveTo(-48, -104);
      ctx.lineTo(48, -2);
      ctx.moveTo(48, -104);
      ctx.lineTo(-48, -2);
      ctx.stroke();
    } else if (type === "boulder") {
      c = makeCanvas(200, 145);
      ctx = c.getContext("2d");
      ctx.translate(100, 136);
      const g = ctx.createLinearGradient(-80, -108, 80, 0);
      g.addColorStop(0, "#9ca3af");
      g.addColorStop(0.5, "#6b7280");
      g.addColorStop(1, "#374151");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-82, 0);
      ctx.lineTo(-68, -68);
      ctx.lineTo(-20, -108);
      ctx.lineTo(42, -92);
      ctx.lineTo(80, -40);
      ctx.lineTo(74, 0);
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
      ctx.fillStyle = "#4a3525";
      ctx.fillRect(-7, -340, 14, 340);
      ctx.fillRect(-48, -318, 96, 9);
      ctx.fillRect(-38, -284, 76, 8);
      ctx.fillStyle = "#93c5fd";
      for (const ix of [-42, -20, 20, 42]) ctx.fillRect(ix - 3, -326, 6, 8);
    } else if (type === "lamp") {
      c = makeCanvas(170, 380);
      ctx = c.getContext("2d");
      const dir = variant === "L" ? 1 : -1;
      ctx.translate(85, 372);
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -330);
      ctx.quadraticCurveTo(0, -352, dir * 64, -352);
      ctx.stroke();
      const glow = ctx.createRadialGradient(dir * 64, -346, 2, dir * 64, -346, 36);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(0.35, "rgba(253, 224, 71, 0.85)");
      glow.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(dir * 64, -346, 36, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === "billboard") {
      c = makeCanvas(310, 270);
      ctx = c.getContext("2d");
      ctx.translate(155, 262);
      ctx.fillStyle = "#475569";
      ctx.fillRect(-94, -120, 14, 120);
      ctx.fillRect(80, -120, 14, 120);
      ctx.fillStyle = "#0f172a";
      roundRect(ctx, -142, -250, 284, 140, 6);
      ctx.fill();
      ctx.strokeStyle = "#eab308";
      ctx.lineWidth = 7;
      ctx.strokeRect(-135, -243, 270, 126);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-128, -236, 256, 38);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ROAD RASH", 0, -208);
      ctx.fillStyle = "#fde047";
      ctx.font = "900 29px system-ui, sans-serif";
      ctx.fillText(variant || "NO MERCY!", 0, -150);
    } else if (type === "bush") {
      c = makeCanvas(160, 100);
      ctx = c.getContext("2d");
      ctx.translate(80, 92);
      const puffs = [
        { x: -34, y: -24, r: 28, c: "#2e4c28" },
        { x: 34, y: -22, r: 26, c: "#264021" },
        { x: 0, y: -38, r: 34, c: "#3b6332" },
        { x: -16, y: -32, r: 24, c: "#4d7c40" },
        { x: 18, y: -28, r: 22, c: "#3f6935" },
      ];
      for (const p of puffs) {
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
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
      c = makeCanvas(340, 270);
      ctx = c.getContext("2d");
      ctx.translate(170, 260);
      // California clapboard cottage with shingled roof & glowing windows
      const wGrad = ctx.createLinearGradient(-120, -150, 120, 0);
      wGrad.addColorStop(0, "#d6cbb8");
      wGrad.addColorStop(0.5, "#f0e7d8");
      wGrad.addColorStop(1, "#bfb29c");
      ctx.fillStyle = wGrad;
      ctx.fillRect(-124, -148, 248, 148);
      // Horizontal clapboard siding lines
      ctx.strokeStyle = "rgba(0,0,0,0.08)";
      ctx.lineWidth = 2;
      for (let sy = -136; sy < 0; sy += 14) {
        ctx.beginPath();
        ctx.moveTo(-124, sy);
        ctx.lineTo(124, sy);
        ctx.stroke();
      }
      // Brick chimney
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(62, -238, 26, 70);
      // Pitched shingled roof
      ctx.fillStyle = "#3f3832";
      ctx.beginPath();
      ctx.moveTo(-142, -145);
      ctx.lineTo(0, -242);
      ctx.lineTo(142, -145);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-142, -145);
      ctx.lineTo(0, -242);
      ctx.lineTo(142, -145);
      ctx.stroke();
      // Front door & glowing porch windows
      ctx.fillStyle = "#5c3a21";
      ctx.fillRect(-20, -86, 40, 86);
      for (const wx of [-84, 44]) {
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(wx, -110, 42, 46);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4;
        ctx.strokeRect(wx, -110, 42, 46);
        ctx.beginPath();
        ctx.moveTo(wx + 21, -110);
        ctx.lineTo(wx + 21, -64);
        ctx.moveTo(wx, -87);
        ctx.lineTo(wx + 42, -87);
        ctx.stroke();
      }
    } else if (type === "gas_station") {
      c = makeCanvas(380, 260);
      ctx = c.getContext("2d");
      ctx.translate(190, 250);
      // Back store building
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-150, -130, 300, 130);
      ctx.fillStyle = "#0ea5e9";
      ctx.fillRect(-130, -96, 100, 62);
      // Canopy pillars
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-146, -182, 16, 182);
      ctx.fillRect(130, -182, 16, 182);
      // Red & white illuminated 90s gas canopy fascia
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-172, -234, 344, 54);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-172, -196, 344, 16);
      ctx.fillStyle = "#fde047";
      ctx.font = "900 28px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("GAS  99¢  MART", 0, -200);
      // Fuel pumps
      for (const px of [-65, 35]) {
        ctx.fillStyle = "#b91c1c";
        roundRect(ctx, px, -72, 30, 72, 4);
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(px + 5, -62, 20, 18);
      }
    } else if (type === "motel") {
      c = makeCanvas(400, 240);
      ctx = c.getContext("2d");
      ctx.translate(200, 232);
      // 2-story California retro motel
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(-170, -165, 340, 165);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-176, -176, 352, 16);
      // Balcony & railing
      ctx.fillStyle = "#92400e";
      ctx.fillRect(-170, -88, 340, 10);
      ctx.fillStyle = "#0f172a";
      for (let rx = -160; rx <= 160; rx += 22) {
        ctx.fillRect(rx, -108, 3, 20);
      }
      ctx.fillRect(-170, -108, 340, 3);
      // Doors & glowing room windows
      for (const wx of [-130, -45, 40, 115]) {
        ctx.fillStyle = "#0ea5e9";
        ctx.fillRect(wx, -68, 28, 68);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(wx + 32, -62, 26, 34);
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(wx, -154, 26, 46);
      }
      // Neon MOTEL sign on roof
      ctx.fillStyle = "#1e293b";
      roundRect(ctx, -78, -222, 156, 42, 6);
      ctx.fill();
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.font = "900 26px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("MOTEL", 0, -192);
    } else if (type === "diner") {
      c = makeCanvas(380, 230);
      ctx = c.getContext("2d");
      ctx.translate(190, 222);
      // Chrome & red neon highway diner
      ctx.fillStyle = "#cbd5e1";
      roundRect(ctx, -165, -135, 330, 135, 10);
      ctx.fill();
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-165, -142, 330, 22);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(-165, -118, 330, 8);
      // Big glass front windows
      for (const wx of [-140, -52, 36, 110]) {
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(wx, -96, 56, 54);
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 3;
        ctx.strokeRect(wx, -96, 56, 54);
      }
      // Neon DINER roof sign
      ctx.fillStyle = "#0f172a";
      roundRect(ctx, -84, -202, 168, 48, 8);
      ctx.fill();
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#f43f5e";
      ctx.font = "900 30px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DINER", 0, -168);
    } else if (type === "vineyard") {
      c = makeCanvas(190, 130);
      ctx = c.getContext("2d");
      ctx.translate(95, 122);
      // Wooden trellis posts & crossbars
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-68, -78, 10, 78);
      ctx.fillRect(58, -78, 10, 78);
      ctx.fillRect(-72, -64, 144, 6);
      ctx.fillRect(-72, -38, 144, 5);
      // Lush grapevine foliage
      for (let vx = -60; vx <= 60; vx += 24) {
        ctx.fillStyle = "#15803d";
        ctx.beginPath();
        ctx.arc(vx, -56, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#22c55e";
        ctx.beginPath();
        ctx.arc(vx - 5, -62, 14, 0, Math.PI * 2);
        ctx.fill();
        // Purple grape cluster
        ctx.fillStyle = "#6b21a8";
        ctx.beginPath();
        ctx.arc(vx + 4, -36, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "cactus") {
      c = makeCanvas(120, 170);
      ctx = c.getContext("2d");
      ctx.translate(60, 164);
      ctx.fillStyle = "#15803d";
      roundRect(ctx, -11, -136, 22, 136, 10);
      ctx.fill();
      // Left & right arms
      roundRect(ctx, -40, -104, 16, 46, 7);
      ctx.fill();
      roundRect(ctx, -40, -72, 32, 16, 6);
      ctx.fill();
      roundRect(ctx, 24, -88, 16, 42, 7);
      ctx.fill();
      roundRect(ctx, 8, -60, 32, 16, 6);
      ctx.fill();
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(-4, -128, 6, 118);
    } else if (type === "snow_pine") {
      c = makeCanvas(170, 290);
      ctx = c.getContext("2d");
      ctx.translate(85, 282);
      ctx.fillStyle = "#4a2c18";
      ctx.fillRect(-13, -46, 26, 46);
      const tiers = [
        { y: -40, w: 72, h: 86, col: "#14532d" },
        { y: -102, w: 60, h: 80, col: "#166534" },
        { y: -162, w: 46, h: 72, col: "#15803d" },
        { y: -214, w: 30, h: 60, col: "#16a34a" },
      ];
      for (const t of tiers) {
        ctx.fillStyle = t.col;
        ctx.beginPath();
        ctx.moveTo(0, t.y - t.h);
        ctx.lineTo(-t.w, t.y);
        ctx.lineTo(t.w, t.y);
        ctx.closePath();
        ctx.fill();
        // Snow cap on top half of each bough
        ctx.fillStyle = "#f1f5f9";
        ctx.beginPath();
        ctx.moveTo(0, t.y - t.h);
        ctx.lineTo(-t.w * 0.56, t.y - t.h * 0.44);
        ctx.lineTo(0, t.y - t.h * 0.54);
        ctx.lineTo(t.w * 0.56, t.y - t.h * 0.44);
        ctx.closePath();
        ctx.fill();
      }
    } else if (type === "cone") {
      c = makeCanvas(56, 72);
      ctx = c.getContext("2d");
      ctx.translate(28, 68);
      ctx.fillStyle = "#ea580c";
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
      ctx.fillStyle = "#b91c1c";
      ctx.fillRect(-13, -10, 26, 10);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-10, -48, 20, 38);
      ctx.fillRect(-16, -40, 32, 12);
      ctx.beginPath();
      ctx.arc(0, -48, 11, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-4, -64, 8, 6);
    } else if (type === "bridge_tower") {
      c = makeCanvas(240, 440);
      ctx = c.getContext("2d");
      ctx.translate(120, 434);
      // Steel suspension bridge tower (San Francisco / Bay style)
      ctx.fillStyle = "#c2410c";
      ctx.fillRect(-74, -410, 24, 410);
      ctx.fillRect(50, -410, 24, 410);
      // Cross braces
      for (const by of [-110, -210, -310, -395]) {
        ctx.fillRect(-74, by, 148, 20);
      }
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(-62, -416, 6, 0, Math.PI * 2);
      ctx.arc(62, -416, 6, 0, Math.PI * 2);
      ctx.fill();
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
      ctx.fillStyle = "#c2410c";
      ctx.fillRect(-span / 2 - legW, -towerH, legW, towerH);
      ctx.fillRect(span / 2, -towerH, legW, towerH);
      // Horizontal steel crossbeams above traffic
      for (const frac of [0.58, 0.78, 0.96]) {
        const by = -towerH * frac;
        ctx.fillRect(-span / 2 - legW, by, span + legW * 2, Math.max(3, 20 * scale));
      }
      // Aviation warning beacons on top
      if (towerH > 35) {
        ctx.fillStyle = "#facc15";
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
      // Galvanized steel truss legs & overhead beam
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(-span / 2 - pillarW, -pillarH, pillarW, pillarH);
      ctx.fillRect(span / 2, -pillarH, pillarW, pillarH);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-span / 2 - pillarW, -pillarH + 10 * scale, span + pillarW * 2, Math.max(3, 18 * scale));
      // Classic Interstate Green Highway Signboard
      const signW = span * 0.78;
      const signH = Math.max(10, 82 * scale);
      ctx.fillStyle = "#15803d";
      ctx.fillRect(-signW / 2, -pillarH - signH * 0.15, signW, signH);
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = Math.max(1, 4 * scale);
      ctx.strokeRect(-signW / 2 + 4 * scale, -pillarH - signH * 0.15 + 4 * scale, signW - 8 * scale, signH - 8 * scale);
      if (signH > 20) {
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 ${Math.round(signH * 0.42)}px system-ui, sans-serif`;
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
    ctx.drawImage(sprite, x - w / 2, y - h + 6 * s, w, h);
  }

  global.RoadSprites = {
    getPanorama,
    drawBiker,
    drawCar,
    drawProp,
  };
})(window);
