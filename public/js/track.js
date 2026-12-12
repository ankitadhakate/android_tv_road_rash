/**
 * Road Rash TV — Full-Length Original-Parity California Courses (5.0 - 6.8 Miles)
 * Multi-zone scenery progression, dense multi-depth roadside forests & buildings,
 * continuous curve guardrails, telephone pole power lines, breakable signs, and oil slicks.
 */
(function (global) {
  "use strict";

  const SEGMENT_LENGTH = 200;
  const RUMBLE_LENGTH = 3;
  const ROAD_WIDTH = 2350;

  const TRACKS = [
    {
      id: 0,
      name: "PACIFIC COAST",
      subtitle: "CA Hwy 1 · 5.4 MI · Beach, Cliffs & Town",
      miles: 5.4,
      skyTop: "#13224a",
      skyMid: "#b84a2c",
      skyBot: "#f4b459",
      sunColor: "#fff4b8",
      sunXFrac: 0.72,
      mountainColor: "#26203d",
      foothillColor: "#3f2e36",
      waterColor: "#154375",
      roadLight: "#444750",
      roadDark: "#3b3e46",
      shoulderLight: "#b49164",
      shoulderDark: "#9f7d52",
      grassLight: "#c49b62",
      grassDark: "#b28950",
      centerLine: "#f59e0b",
      edgeLine: "#e2e8f0",
      fogRgb: [244, 180, 89],
      propSet: "coast",
      trafficCount: 68,
    },
    {
      id: 1,
      name: "SIERRA NEVADA",
      subtitle: "Alpine Pass · 6.0 MI · Pines, Jumps & Canyon",
      miles: 6.0,
      skyTop: "#0c2d57",
      skyMid: "#2e74ad",
      skyBot: "#b3e0fa",
      sunColor: "#fef9c3",
      sunXFrac: 0.3,
      mountainColor: "#2d3b4e",
      snowCaps: true,
      foothillColor: "#1a3826",
      roadLight: "#494d57",
      roadDark: "#40444d",
      shoulderLight: "#82715e",
      shoulderDark: "#70604f",
      grassLight: "#33613c",
      grassDark: "#295031",
      centerLine: "#eab308",
      edgeLine: "#f1f5f9",
      fogRgb: [179, 224, 250],
      propSet: "sierra",
      trafficCount: 74,
    },
    {
      id: 2,
      name: "NAPA VALLEY",
      subtitle: "Wine Country · 5.8 MI · Oaks, Barns & Hills",
      miles: 5.8,
      skyTop: "#1a45b8",
      skyMid: "#579cf0",
      skyBot: "#d8ebfe",
      sunColor: "#fef08a",
      sunXFrac: 0.62,
      mountainColor: "#3a5c14",
      foothillColor: "#2f4a12",
      roadLight: "#4e5159",
      roadDark: "#44474f",
      shoulderLight: "#987954",
      shoulderDark: "#846744",
      grassLight: "#4f842c",
      grassDark: "#416f22",
      centerLine: "#f59e0b",
      edgeLine: "#e5e7eb",
      fogRgb: [216, 235, 254],
      propSet: "napa",
      trafficCount: 70,
    },
    {
      id: 3,
      name: "PENINSULA NIGHT",
      subtitle: "Bay Express · 6.5 MI · City, Bridges & Cops",
      miles: 6.5,
      skyTop: "#040611",
      skyMid: "#0e1530",
      skyBot: "#2b2852",
      sunColor: "#e2e8f0",
      sunXFrac: 0.8,
      citySkyline: true,
      mountainColor: "#0c1326",
      foothillColor: "#191642",
      roadLight: "#2a2d3a",
      roadDark: "#232632",
      shoulderLight: "#353846",
      shoulderDark: "#2c2f3b",
      grassLight: "#141d26",
      grassDark: "#0f171f",
      centerLine: "#facc15",
      edgeLine: "#cbd5e1",
      fogRgb: [43, 40, 82],
      propSet: "peninsula",
      trafficCount: 86,
    },
  ];

  function easeIn(a, b, pct) {
    return a + (b - a) * Math.pow(pct, 2);
  }
  function easeInOut(a, b, pct) {
    return a + (b - a) * (-Math.cos(pct * Math.PI) / 2 + 0.5);
  }

  function buildTrack(trackIndex) {
    const cfg = TRACKS[((trackIndex % TRACKS.length) + TRACKS.length) % TRACKS.length];
    const segments = [];
    let lastY = 0;

    function addSegment(curve, y) {
      const n = segments.length;
      const band = Math.floor(n / RUMBLE_LENGTH);
      const dark = band % 2 === 0;
      const passingZone = Math.abs(curve) < 0.85;
      segments.push({
        index: n,
        p1: { world: { x: 0, y: lastY, z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
        p2: { world: { x: 0, y: y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
        curve: curve,
        slope: (y - lastY) / SEGMENT_LENGTH,
        shade: Math.max(-1, Math.min(1, ((y - lastY) / SEGMENT_LENGTH) * 1.4)),
        color: {
          road: dark ? cfg.roadDark : cfg.roadLight,
          shoulder: dark ? cfg.shoulderDark : cfg.shoulderLight,
          grass: dark ? cfg.grassDark : cfg.grassLight,
          edge: cfg.edgeLine,
          centerSolid: !passingZone ? cfg.centerLine : null,
          centerDash: passingZone && !dark ? cfg.centerLine : null,
          laneDash: !dark ? "rgba(255,255,255,0.5)" : null,
        },
        guardrailSide: 0,
        hasPowerLine: false,
        oilSlickX: null,
        hasCrack: false,
        props: [],
        clip: 0,
      });
      lastY = y;
    }

    function addRoad(enter, hold, leave, curve, hillY) {
      const startY = lastY;
      const endY = startY + hillY * SEGMENT_LENGTH;
      const total = Math.max(1, enter + hold + leave);
      for (let n = 0; n < enter; n++) {
        addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
      }
      for (let n = 0; n < hold; n++) {
        addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
      }
      for (let n = 0; n < leave; n++) {
        addSegment(
          easeInOut(curve, 0, n / leave),
          easeInOut(startY, endY, (enter + hold + n) / total)
        );
      }
    }

    // Starting straight
    addRoad(0, 48, 0, 0, 0);

    // Full-length California highway circuits (~2,500+ segments per lap!)
    const sectionPatterns = {
      0: [
        [24, 65, 24, 1.8, 18], [22, 56, 22, -2.1, -14], [18, 52, 18, 0, 30], [14, 38, 14, 0.7, -28],
        [26, 68, 26, 2.9, 22], [22, 60, 22, -3.0, -18], [20, 56, 20, 2.3, -14], [16, 48, 16, 0, 32],
        [16, 52, 16, -1.6, -28], [24, 72, 24, 2.5, 18], [22, 62, 22, -2.7, -16], [18, 58, 18, 1.5, 24],
        [15, 42, 15, -0.8, -24], [24, 68, 24, -2.9, 16], [24, 64, 24, 2.8, -16], [20, 62, 20, -1.8, 12],
        [22, 68, 22, 2.2, -12], [18, 65, 18, -1.5, 14], [18, 65, 18, 0, -14],
      ],
      1: [
        [18, 48, 18, 0, 38], [13, 34, 13, -1.5, -36], [24, 62, 24, -3.0, 24], [22, 58, 22, 3.1, -20],
        [16, 42, 16, 0, 40], [12, 32, 12, 1.2, -38], [24, 64, 24, -3.2, 26], [24, 60, 24, 3.2, -24],
        [20, 54, 20, -2.8, 18], [20, 54, 20, 2.8, -18], [15, 40, 15, 0, 36], [12, 34, 12, -1.1, -34],
        [24, 66, 24, 3.0, -22], [22, 62, 22, -2.7, 20], [20, 58, 20, 2.1, -16], [20, 64, 20, -2.0, 16],
        [18, 65, 18, 0, -16],
      ],
      2: [
        [22, 64, 22, -1.7, 20], [20, 58, 20, 2.2, -20], [16, 48, 16, 0, 30], [15, 42, 15, -1.2, -28],
        [24, 70, 24, 2.7, 18], [24, 64, 24, -2.8, -18], [18, 56, 18, 1.9, 26], [16, 44, 16, -0.9, -24],
        [20, 74, 20, 0, 16], [24, 66, 24, -2.9, -16], [22, 62, 22, 3.0, 22], [16, 48, 16, 0, -22],
        [24, 64, 24, -2.5, 18], [22, 60, 22, 2.4, -18], [18, 66, 18, -1.4, 14], [18, 66, 18, 1.4, -14],
      ],
      3: [
        [20, 76, 20, 1.7, 16], [22, 70, 22, -2.2, -16], [16, 54, 16, 0, 30], [15, 50, 15, 0, -28],
        [26, 72, 26, 2.9, 18], [24, 68, 24, -3.0, -18], [20, 72, 20, 2.1, 14], [20, 66, 20, -2.1, -14],
        [15, 48, 15, 0, 32], [14, 44, 14, 1.3, -30], [24, 72, 24, -3.0, 16], [24, 68, 24, 2.8, -16],
        [20, 74, 20, -2.0, 14], [20, 70, 20, 2.2, -14], [18, 74, 18, -1.5, 12], [18, 74, 18, 0, -12],
      ],
    };

    for (const sec of sectionPatterns[cfg.id]) {
      addRoad(sec[0], sec[1], sec[2], sec[3], sec[4]);
    }

    // Smoothly return elevation back to y = 0 so multi-lap circuits loop with ZERO seam!
    const returnHill = -lastY / SEGMENT_LENGTH;
    addRoad(18, 40, 18, 0, returnHill);

    const finishIndex = 12; // Start/Finish gantry right at the start of every lap!
    const totalLength = segments.length * SEGMENT_LENGTH;

    for (let i = 0; i < 4; i++) {
      const seg = segments[finishIndex + i];
      if (seg) {
        seg.color.road = i % 2 === 0 ? "#f1f5f9" : "#1e293b";
        seg.isFinish = true;
      }
    }
    if (segments[finishIndex]) {
      segments[finishIndex].props.push({
        type: "finish_arch",
        offset: 0,
        scale: 1.0,
        collidable: "none",
      });
    }

    let seed = (cfg.id + 1) * 7919;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    const ads = ["NO MERCY!", "PACIFIC 101", "SUPERBIKE", "WATCH COPS", "RASH OIL"];

    // Dense, multi-depth roadside scenery + guardrails + power lines + oil slicks!
    for (let i = 20; i < segments.length - 6; i++) {
      const seg = segments[i];
      const zone = Math.floor((i / segments.length) * 4); // 4 evolving California zones per lap!

      // Subtle asphalt tar cracks for visual texture
      if (i % 17 === 0) seg.hasCrack = true;

      // Occasional oil slick hazard on road (avoid starting area)
      if (i > 120 && i % 165 === 42) {
        seg.oilSlickX = (rand() > 0.5 ? 1 : -1) * (0.2 + rand() * 0.48);
      }

      // Continuous steel highway guardrails on sharp curves!
      if (Math.abs(seg.curve) > 1.55) {
        seg.guardrailSide = seg.curve > 0 ? -1 : 1;
      }

      // Curve warning chevrons on outer edge of sharp bends (breakable!)
      if (Math.abs(seg.curve) > 1.75 && i % 10 === 0) {
        const outerSide = seg.curve > 0 ? -1 : 1;
        seg.props.push({
          type: "chevron",
          variant: seg.curve > 0 ? "R" : "L",
          offset: outerSide * 1.24,
          scale: 0.95,
          collidable: "breakable",
          hitWidth: 0.14,
        });
      }

      // Speed limit 55 & milepost signs (breakable!)
      if (i % 54 === 18) {
        seg.props.push({
          type: "speed_sign",
          offset: 1.22,
          scale: 0.95,
          collidable: "breakable",
          hitWidth: 0.12,
        });
      } else if (i % 46 === 0) {
        seg.props.push({
          type: "milepost",
          offset: -1.22,
          scale: 0.9,
          collidable: "breakable",
          hitWidth: 0.12,
        });
      }

      // Telephone poles with overhead power lines running along right shoulder!
      if (cfg.propSet !== "peninsula") {
        seg.hasPowerLine = true;
        if (i % 14 === 0) {
          seg.props.push({
            type: "pole",
            offset: 1.38,
            scale: 1.0,
            collidable: "hard",
            hitWidth: 0.12,
          });
        }
      }

      // Dense roadside bushes/chaparral for rich foreground speed sensation!
      if (i % 4 === 0 && cfg.propSet !== "peninsula") {
        const bSide = i % 8 === 0 ? -1 : 1;
        seg.props.push({
          type: "bush",
          offset: bSide * (1.32 + rand() * 0.65),
          scale: 0.75 + rand() * 0.45,
          collidable: "none",
        });
      }

      // Track & Zone-specific dense multi-depth forests, buildings & landmarks!
      if (cfg.propSet === "coast") {
        // Dense California palm & coastal shrub corridor (near + far depth!)
        if (i % 4 === 0) {
          seg.props.push({
            type: "palm",
            offset: -1.52 - rand() * 0.65,
            scale: 0.95 + rand() * 0.4,
            collidable: "hard",
            hitWidth: 0.15,
          });
          seg.props.push({
            type: "palm",
            offset: 1.56 + rand() * 0.7,
            scale: 0.92 + rand() * 0.4,
            collidable: "hard",
            hitWidth: 0.15,
          });
        }
        // Background depth trees
        if (i % 6 === 2) {
          seg.props.push({
            type: zone === 2 ? "oak" : "palm",
            offset: (rand() > 0.5 ? 1 : -1) * (2.5 + rand() * 1.4),
            scale: 1.05 + rand() * 0.35,
            collidable: "none",
          });
        }
        if (i % 16 === 0) {
          seg.props.push({
            type: "boulder",
            offset: -1.42 - rand() * 0.45,
            scale: 0.9 + rand() * 0.35,
            collidable: "hard",
            hitWidth: 0.22,
          });
        }
        // Zone 2 (Seaside Town): beach houses & gas stations!
        if ((zone === 1 || zone === 2) && i % 34 === 12) {
          seg.props.push({
            type: i % 68 === 12 ? "house" : "gas_station",
            offset: (i % 68 === 12 ? 1 : -1) * 2.15,
            scale: 1.05,
            collidable: "hard",
            hitWidth: 0.38,
          });
        }
      } else if (cfg.propSet === "sierra") {
        // Thick Sierra Nevada Ponderosa pine forest corridor!
        if (i % 3 === 0) {
          seg.props.push({
            type: "pine",
            offset: -1.48 - rand() * 0.55,
            scale: 0.95 + rand() * 0.45,
            collidable: "hard",
            hitWidth: 0.16,
          });
          seg.props.push({
            type: "pine",
            offset: 1.48 + rand() * 0.55,
            scale: 0.95 + rand() * 0.45,
            collidable: "hard",
            hitWidth: 0.16,
          });
        }
        if (i % 5 === 1) {
          seg.props.push({
            type: "pine",
            offset: -2.4 - rand() * 1.4,
            scale: 1.1 + rand() * 0.4,
            collidable: "none",
          });
          seg.props.push({
            type: "pine",
            offset: 2.4 + rand() * 1.4,
            scale: 1.1 + rand() * 0.4,
            collidable: "none",
          });
        }
        if (i % 18 === 0) {
          seg.props.push({
            type: "boulder",
            offset: (rand() > 0.5 ? 1 : -1) * (1.38 + rand() * 0.35),
            scale: 1.05,
            collidable: "hard",
            hitWidth: 0.22,
          });
        }
        if (i % 78 === 30) {
          seg.props.push({
            type: "house",
            offset: -2.2,
            scale: 1.05,
            collidable: "hard",
            hitWidth: 0.38,
          });
        }
      } else if (cfg.propSet === "napa") {
        // Napa Valley oak groves, wooden fences, red barns & country houses!
        if (i % 4 === 0) {
          seg.props.push({
            type: "oak",
            offset: -1.62 - rand() * 0.7,
            scale: 0.95 + rand() * 0.35,
            collidable: "hard",
            hitWidth: 0.18,
          });
          seg.props.push({
            type: "oak",
            offset: 1.66 + rand() * 0.7,
            scale: 0.92 + rand() * 0.35,
            collidable: "hard",
            hitWidth: 0.18,
          });
        }
        if (i % 6 === 3) {
          seg.props.push({
            type: "oak",
            offset: (rand() > 0.5 ? 1 : -1) * (2.6 + rand() * 1.4),
            scale: 1.1,
            collidable: "none",
          });
        }
        if (i % 42 === 14) {
          seg.props.push({
            type: i % 84 === 14 ? "barn" : "house",
            offset: (i % 84 === 14 ? -1 : 1) * 2.15,
            scale: 1.08,
            collidable: "hard",
            hitWidth: 0.4,
          });
        }
      } else {
        // Peninsula Night: dense sodium highway lamps + roadside buildings & gas stations
        if (i % 8 === 0) {
          seg.props.push({
            type: "lamp",
            variant: "L",
            offset: -1.3,
            scale: 1.0,
            collidable: "hard",
            hitWidth: 0.12,
          });
          seg.props.push({
            type: "lamp",
            variant: "R",
            offset: 1.3,
            scale: 1.0,
            collidable: "hard",
            hitWidth: 0.12,
          });
        }
        if (i % 26 === 10) {
          seg.props.push({
            type: i % 52 === 10 ? "gas_station" : "house",
            offset: (i % 52 === 10 ? 1 : -1) * 2.25,
            scale: 1.08,
            collidable: "hard",
            hitWidth: 0.4,
          });
        }
      }

      if (i % 72 === 36) {
        seg.props.push({
          type: "billboard",
          variant: ads[Math.floor(i / 72) % ads.length],
          offset: (i % 144 < 72 ? 1 : -1) * 1.92,
          scale: 1.05,
          collidable: "hard",
          hitWidth: 0.32,
        });
      }
    }

    return {
      config: cfg,
      segments,
      segmentLength: SEGMENT_LENGTH,
      roadWidth: ROAD_WIDTH,
      finishIndex,
      finishZ: finishIndex * SEGMENT_LENGTH,
      totalLength,
    };
  }

  global.RoadTracks = {
    TRACKS,
    SEGMENT_LENGTH,
    ROAD_WIDTH,
    buildTrack,
  };
})(window);
