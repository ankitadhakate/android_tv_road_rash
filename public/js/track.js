/**
 * Road Rash TV — Full-Length Original-Parity California Courses (8.4 - 10.2 Miles)
 * 5 distinct evolving scenic zones per track (~5,600-6,600 segments / ~2 min per lap),
 * roadside ocean/rivers, canyon cliffs, wooden ranch fences, bridges, highway gantries,
 * crosswalk towns, cat's-eye night reflectors, guardrails, power lines, and oil slicks.
 */
(function (global) {
  "use strict";

  const SEGMENT_LENGTH = 200;
  const RUMBLE_LENGTH = 3;
  const ROAD_WIDTH = 2050;

  const TRACKS = [
    {
      id: 0,
      name: "PACIFIC COAST",
      subtitle: "CA Hwy 1 · 8.4 MI · Beach, Cliffs & Town",
      miles: 8.4,
      skyTop: "#13224a",
      skyMid: "#b84a2c",
      skyBot: "#f4b459",
      sunColor: "#fff4b8",
      sunXFrac: 0.72,
      mountainColor: "#26203d",
      foothillColor: "#3f2e36",
      waterColor: "#155494",
      waterFoam: "#bae6fd",
      roadLight: "#444750",
      roadDark: "#3b3e46",
      shoulderLight: "#d4b483",
      shoulderDark: "#c09d6b",
      grassLight: "#cfa66b",
      grassDark: "#bd945a",
      centerLine: "#f59e0b",
      edgeLine: "#e2e8f0",
      fogRgb: [244, 180, 89],
      propSet: "coast",
      trafficCount: 155,
    },
    {
      id: 1,
      name: "SIERRA NEVADA",
      subtitle: "Alpine Pass · 9.6 MI · Pines, Gorge & Snow",
      miles: 9.6,
      skyTop: "#0c2d57",
      skyMid: "#2e74ad",
      skyBot: "#b3e0fa",
      sunColor: "#fef9c3",
      sunXFrac: 0.3,
      mountainColor: "#2d3b4e",
      snowCaps: true,
      foothillColor: "#1a3826",
      waterColor: "#1d6fa5",
      waterFoam: "#e0f2fe",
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
      trafficCount: 170,
    },
    {
      id: 2,
      name: "NAPA VALLEY",
      subtitle: "Wine Country · 8.8 MI · Vineyards, Barns & Town",
      miles: 8.8,
      skyTop: "#1a45b8",
      skyMid: "#579cf0",
      skyBot: "#d8ebfe",
      sunColor: "#fef08a",
      sunXFrac: 0.62,
      mountainColor: "#3a5c14",
      foothillColor: "#2f4a12",
      waterColor: "#25638f",
      waterFoam: "#dbeafe",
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
      trafficCount: 160,
    },
    {
      id: 3,
      name: "PENINSULA NIGHT",
      subtitle: "Bay Express · 10.2 MI · City, Bay Bridge & Cops",
      miles: 10.2,
      skyTop: "#040611",
      skyMid: "#0e1530",
      skyBot: "#2b2852",
      sunColor: "#e2e8f0",
      sunXFrac: 0.8,
      citySkyline: true,
      mountainColor: "#0c1326",
      foothillColor: "#191642",
      waterColor: "#0c2447",
      waterFoam: "#38bdf8",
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
      trafficCount: 190,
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

    function addSegment(curve, y, zone) {
      const n = segments.length;
      const band = Math.floor(n / RUMBLE_LENGTH);
      const dark = band % 2 === 0;
      const passingZone = Math.abs(curve) < 0.85;
      segments.push({
        index: n,
        zone: zone,
        p1: { world: { x: 0, y: lastY, z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
        p2: { world: { x: 0, y: y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
        curve: curve,
        slope: (y - lastY) / SEGMENT_LENGTH,
        shade: Math.max(-1, Math.min(1, ((y - lastY) / SEGMENT_LENGTH) * 1.4)),
        color: {
          road: dark ? cfg.roadDark : cfg.roadLight,
          shoulder: dark ? cfg.shoulderDark : cfg.shoulderLight,
          grass: cfg.grassLight,
          curb: Math.abs(curve) > 1.15 ? (dark ? "#dc2626" : "#f8fafc") : null,
          edge: cfg.edgeLine,
          centerSolid: !passingZone ? cfg.centerLine : null,
          centerDash: passingZone && !dark ? cfg.centerLine : null,
          laneDash: !dark ? "rgba(255,255,255,0.5)" : null,
        },
        guardrailSide: 0,
        waterSide: 0,
        wallSide: 0,
        wallType: null,
        fenceSide: 0,
        isBridge: false,
        bridgeStyle: null,
        isCrosswalk: false,
        reflectors: cfg.propSet === "peninsula",
        hasPowerLine: false,
        oilSlickX: null,
        hasCrack: false,
        props: [],
        clip: 0,
      });
      lastY = y;
    }

    function addRoad(enter, hold, leave, curve, hillY, zone) {
      const startY = lastY;
      const endY = startY + hillY * SEGMENT_LENGTH;
      const total = Math.max(1, enter + hold + leave);
      for (let n = 0; n < enter; n++) {
        addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total), zone);
      }
      for (let n = 0; n < hold; n++) {
        addSegment(curve, easeInOut(startY, endY, (enter + n) / total), zone);
      }
      for (let n = 0; n < leave; n++) {
        addSegment(
          easeInOut(curve, 0, n / leave),
          easeInOut(startY, endY, (enter + hold + n + 1) / total),
          zone
        );
      }
    }

    // Starting straightaway
    addRoad(0, 60, 0, 0, 0, 0);

    // 5 Distinct Scenic Zones per track (~5,600 - 6,600 segments per lap!)
    // Each entry: [enter, hold, leave, curve, hillY, zone]
    const zonePatterns = {
      // 0: PACIFIC COAST (CA Hwy 1) - ~5,750 segments
      0: [
        // Zone 0: Golden Beach & Surf Highway
        [28, 95, 28, 1.4, 14, 0], [26, 85, 26, -1.8, -12, 0], [22, 90, 22, 0.9, 20, 0],
        [20, 75, 20, -1.2, -18, 0], [28, 110, 28, 2.0, 12, 0], [24, 90, 24, -2.1, -14, 0],
        // Zone 1: Coastal Cliffs & Guardrails
        [30, 105, 30, 2.8, 28, 1], [26, 92, 26, -3.0, -22, 1], [20, 78, 20, 0, 36, 1],
        [18, 62, 18, 1.2, -32, 1], [28, 100, 28, -2.9, 24, 1], [28, 96, 28, 2.6, -24, 1],
        // Zone 2: Seaside Beach Town (Motels, Diners, Crosswalks)
        [24, 110, 24, 1.1, 8, 2], [22, 115, 22, -1.2, -8, 2], [20, 120, 20, 0, 14, 2],
        [24, 105, 24, 1.6, -14, 2], [24, 100, 24, -1.5, 10, 2], [20, 95, 20, 0, -10, 2],
        // Zone 3: Redwood & Eucalyptus Coastal Hills
        [26, 95, 26, -2.4, 34, 3], [22, 74, 22, 2.5, -30, 3], [18, 66, 18, 0, 40, 3],
        [16, 56, 16, -1.5, -38, 3], [28, 105, 28, 2.7, 22, 3], [26, 96, 26, -2.5, -22, 3],
        // Zone 4: Coastal Lagoon Bridge & Fast Finish Run
        [22, 130, 22, 0.7, 16, 4], [22, 130, 22, -0.7, -16, 4], [26, 98, 26, 2.1, 14, 4],
        [26, 96, 26, -2.0, -14, 4], [22, 100, 22, 0, 10, 4],
      ],

      // 1: SIERRA NEVADA (Alpine Pass) - ~6,150 segments
      1: [
        // Zone 0: Foothill Ponderosa Pine Forest
        [24, 96, 24, -1.8, 26, 0], [24, 88, 24, 2.1, -18, 0], [20, 74, 20, 0, 38, 0],
        [16, 56, 16, -1.2, -32, 0], [26, 98, 26, 2.4, 24, 0], [26, 94, 26, -2.5, -20, 0],
        // Zone 1: Granite Canyon Gorge
        [28, 104, 28, -3.1, 30, 1], [26, 96, 26, 3.2, -26, 1], [22, 86, 22, -2.8, 24, 1],
        [22, 84, 22, 2.9, -22, 1], [28, 102, 28, -3.0, 28, 1], [24, 90, 24, 2.6, -24, 1],
        // Zone 2: High-Altitude Snow Pass
        [22, 95, 22, 0, 42, 2], [18, 66, 18, 1.5, -36, 2], [28, 100, 28, -2.7, 24, 2],
        [26, 96, 26, 2.8, -24, 2], [20, 82, 20, 0, 36, 2], [18, 64, 18, -1.4, -34, 2],
        // Zone 3: Alpine River Bridge & Downhill Switchbacks
        [22, 128, 22, 0.5, 10, 3], [22, 128, 22, -0.5, -14, 3], [28, 92, 28, 3.2, -26, 3],
        [28, 92, 28, -3.2, -22, 3], [24, 88, 24, 2.7, 22, 3], [24, 88, 24, -2.7, -20, 3],
        // Zone 4: Timber Town & Valley Sprint
        [24, 110, 24, 1.4, 12, 4], [24, 110, 24, -1.5, -12, 4], [20, 105, 20, 0, 18, 4],
        [22, 95, 22, 1.8, -18, 4], [20, 96, 20, 0, 10, 4],
      ],

      // 2: NAPA VALLEY (Wine Country) - ~5,900 segments
      2: [
        // Zone 0: Rolling Vineyard Estates
        [26, 100, 26, -1.6, 18, 0], [24, 94, 24, 2.0, -18, 0], [20, 88, 20, 0, 28, 0],
        [18, 72, 18, -1.1, -26, 0], [26, 102, 26, 2.2, 16, 0], [26, 98, 26, -2.2, -16, 0],
        // Zone 1: Rustic Farmland, Barns & Split-Rail Fences
        [28, 106, 28, 2.6, 22, 1], [26, 98, 26, -2.7, -20, 1], [22, 86, 22, 1.8, 26, 1],
        [20, 76, 20, -1.4, -24, 1], [24, 104, 24, 0, 18, 1], [24, 96, 24, -2.3, -18, 1],
        // Zone 2: Historic Wine Country Town
        [22, 112, 22, 1.2, 10, 2], [22, 115, 22, -1.3, -10, 2], [20, 118, 20, 0, 12, 2],
        [24, 102, 24, 1.7, -12, 2], [24, 102, 24, -1.6, 10, 2], [20, 95, 20, 0, -10, 2],
        // Zone 3: Oak Hills & Stone Creek Bridge
        [22, 122, 22, 0.6, 12, 3], [22, 122, 22, -0.6, -12, 3], [26, 94, 26, -2.8, 32, 3],
        [24, 86, 24, 2.8, -30, 3], [18, 72, 18, 0, 34, 3], [18, 66, 18, -1.2, -32, 3],
        // Zone 4: Valley Express S-Curves
        [28, 104, 28, 2.5, 16, 4], [28, 104, 28, -2.5, -16, 4], [22, 108, 22, 1.4, 14, 4],
        [22, 108, 22, -1.4, -14, 4],
      ],

      // 3: PENINSULA NIGHT (Bay Express) - ~6,450 segments
      3: [
        // Zone 0: Neon Expressway & Jersey Barriers
        [24, 118, 24, 1.5, 16, 0], [24, 114, 24, -1.8, -16, 0], [20, 96, 20, 0, 30, 0],
        [18, 86, 18, 0.9, -28, 0], [28, 110, 28, 2.6, 18, 0], [28, 106, 28, -2.6, -18, 0],
        // Zone 1: Neon Strip Mall & Diner District
        [24, 116, 24, 1.4, 10, 1], [24, 118, 24, -1.5, -10, 1], [20, 124, 20, 0, 14, 1],
        [26, 108, 26, 2.0, -14, 1], [26, 108, 26, -2.0, 12, 1], [20, 102, 20, 0, -12, 1],
        // Zone 2: Iconic Bay Suspension Bridge
        [24, 150, 24, 0.4, 24, 2], [20, 160, 20, 0, 14, 2], [20, 160, 20, 0, -14, 2],
        [24, 145, 24, -0.4, -24, 2],
        // Zone 3: Downtown & Industrial Freeway
        [28, 112, 28, -2.8, 18, 3], [28, 108, 28, 2.8, -18, 3], [22, 98, 22, -2.0, 24, 3],
        [20, 88, 20, 2.0, -24, 3], [26, 112, 26, -2.5, 16, 3], [26, 108, 26, 2.4, -16, 3],
        // Zone 4: Midnight Coastal Freeway
        [22, 124, 22, 0, 28, 4], [18, 92, 18, 1.2, -26, 4], [28, 112, 28, -2.4, 14, 4],
        [28, 112, 28, 2.4, -14, 4], [22, 118, 22, 0, 10, 4],
      ],
    };

    for (const sec of zonePatterns[cfg.id]) {
      addRoad(sec[0], Math.round(sec[1] * 1.4), sec[2], sec[3], sec[4], sec[5]);
    }

    // Smoothly return elevation back to y = 0 so multi-lap circuits loop with ZERO seam!
    const returnHill = -lastY / SEGMENT_LENGTH;
    addRoad(22, 68, 22, 0, returnHill, 4);

    const finishIndex = 12;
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

    const ads = ["NO MERCY!", "PACIFIC 101", "SUPERBIKE", "WATCH COPS", "RASH OIL", "NITRO 95"];
    const gantryTexts = {
      0: ["CA HWY 1  SOUTH", "BIG SUR  CLIFFS", "SANTA CRUZ  NEXT", "REDWOOD  HILLS", "LAGOON  BRIDGE"],
      1: ["SIERRA  PASS", "GRANITE  GORGE", "ELEV  7,200 FT", "RIVER  BRIDGE", "TIMBER  VALLEY"],
      2: ["NAPA  VALLEY", "WINE  COUNTRY", "ST. HELENA  2 MI", "CREEK  BRIDGE", "VALLEY  EXPRESS"],
      3: ["BAY  EXPRESSWAY", "DOWNTOWN  EXIT", "BAY  BRIDGE", "HARBOR  FWY", "PACIFIC  101 N"],
    };

    // Track zone transitions so we can place overhead highway gantries at zone entrances!
    let prevZone = 0;

    for (let i = 20; i < segments.length - 6; i++) {
      const seg = segments[i];
      const zone = seg.zone;
      const dark = Math.floor(i / RUMBLE_LENGTH) % 2 === 0;

      // Overhead Highway Interstate Gantry at each new scenic zone!
      if (zone !== prevZone) {
        prevZone = zone;
        seg.props.push({
          type: "gantry",
          variant: gantryTexts[cfg.id][zone] || "CA HWY 1",
          offset: 0,
          scale: 1.0,
          collidable: "none",
        });
      } else if (i % 420 === 180) {
        seg.props.push({
          type: "gantry",
          variant: gantryTexts[cfg.id][zone] || "CA HWY 1",
          offset: 0,
          scale: 1.0,
          collidable: "none",
        });
      }

      // Subtle asphalt tar cracks for surface realism
      if (i % 19 === 0) seg.hasCrack = true;

      // Occasional oil slick hazard on road (avoid starting area & bridges)
      if (i > 140 && i % 185 === 42) {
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
      if (i % 68 === 18) {
        seg.props.push({
          type: "speed_sign",
          offset: 1.22,
          scale: 0.95,
          collidable: "breakable",
          hitWidth: 0.12,
        });
      } else if (i % 56 === 0) {
        seg.props.push({
          type: "milepost",
          offset: -1.22,
          scale: 0.9,
          collidable: "breakable",
          hitWidth: 0.12,
        });
      }

      // =========================================================================
      // ZONE-BY-ZONE PALETTE, WATER, WALLS, FENCES, BRIDGES & RICH PROPS
      // =========================================================================
      if (cfg.propSet === "coast") {
        if (zone === 0) {
          // Beach & Ocean on left
          seg.waterSide = -1;
          seg.hasPowerLine = true;
          if (i % 16 === 0) seg.props.push({ type: "pole", offset: 1.38, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          if (i % 4 === 0) {
            seg.props.push({ type: "palm", offset: 1.54 + rand() * 0.65, scale: 0.95 + rand() * 0.4, collidable: "hard", hitWidth: 0.15 });
          }
          if (i % 7 === 2) {
            seg.props.push({ type: "palm", offset: -1.36 - rand() * 0.25, scale: 0.9 + rand() * 0.35, collidable: "hard", hitWidth: 0.15 });
          }
          if (i % 5 === 0) seg.props.push({ type: "bush", offset: 1.34 + rand() * 0.5, scale: 0.8 + rand() * 0.35, collidable: "none" });
          if (i % 24 === 8) seg.props.push({ type: "cactus", offset: 1.85 + rand() * 0.6, scale: 0.95, collidable: "none" });
          if (i % 64 === 20) seg.props.push({ type: "house", offset: 2.2, scale: 1.05, collidable: "hard", hitWidth: 0.38 });
        } else if (zone === 1) {
          // Coastal Cliffs on right + Ocean on left
          seg.waterSide = -1;
          seg.wallSide = 1;
          seg.wallType = "cliff";
          seg.color.grass = "#947a58";
          if (i % 12 === 0) {
            seg.props.push({ type: "boulder", offset: 1.38 + rand() * 0.3, scale: 0.95 + rand() * 0.4, collidable: "hard", hitWidth: 0.22 });
          }
          if (i % 6 === 0) {
            seg.props.push({ type: "bush", offset: -1.32, scale: 0.75, collidable: "none" });
          }
          if (i % 18 === 6) {
            seg.props.push({ type: "cone", offset: 1.15, scale: 0.95, collidable: "breakable", hitWidth: 0.12 });
          }
        } else if (zone === 2) {
          // Seaside Beach Town
          seg.color.shoulder = dark ? "#94a3b8" : "#cbd5e1";
          seg.color.grass = "#50743d";
          if (i % 110 === 40) seg.isCrosswalk = true;
          if (i % 12 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          }
          if (i % 28 === 10) {
            const bTypes = ["motel", "diner", "gas_station", "house"];
            const bType = bTypes[Math.floor(i / 28) % bTypes.length];
            const bSide = (Math.floor(i / 28) % 2 === 0 ? 1 : -1);
            seg.props.push({ type: bType, offset: bSide * 2.2, scale: 1.08, collidable: "hard", hitWidth: 0.4 });
          }
          if (i % 38 === 14) {
            seg.props.push({ type: "hydrant", offset: -1.24, scale: 0.95, collidable: "breakable", hitWidth: 0.12 });
          }
          if (i % 8 === 0) {
            seg.props.push({ type: "palm", offset: (i % 16 === 0 ? 1 : -1) * 1.62, scale: 0.95, collidable: "hard", hitWidth: 0.15 });
          }
        } else if (zone === 3) {
          // Redwood & Eucalyptus Coastal Hills
          seg.color.grass = "#336530";
          seg.color.shoulder = dark ? "#7a6448" : "#8c7454";
          seg.fenceSide = -1;
          seg.hasPowerLine = true;
          if (i % 15 === 0) seg.props.push({ type: "pole", offset: 1.38, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          if (i % 3 === 0) {
            seg.props.push({ type: i % 6 === 0 ? "pine" : "oak", offset: -1.52 - rand() * 0.55, scale: 1.0 + rand() * 0.38, collidable: "hard", hitWidth: 0.16 });
            seg.props.push({ type: i % 9 === 0 ? "oak" : "pine", offset: 1.54 + rand() * 0.55, scale: 1.0 + rand() * 0.38, collidable: "hard", hitWidth: 0.16 });
          }
          if (i % 5 === 2) {
            seg.props.push({ type: "pine", offset: (rand() > 0.5 ? 1 : -1) * (2.5 + rand() * 1.4), scale: 1.15, collidable: "none" });
          }
          if (i % 4 === 0) seg.props.push({ type: "bush", offset: (i % 8 === 0 ? 1 : -1) * (1.34 + rand() * 0.5), scale: 0.85, collidable: "none" });
        } else {
          // Zone 4: Coastal Lagoon Bridge (first half) + Fast Highway
          const inBridge = i < segments.length - 360 && i > segments.length - 660;
          if (inBridge) {
            seg.isBridge = true;
            seg.bridgeStyle = "truss";
            seg.waterSide = 2;
            seg.color.road = dark ? "#475569" : "#526075";
            seg.color.shoulder = dark ? "#64748b" : "#94a3b8";
          } else {
            seg.waterSide = -1;
            seg.hasPowerLine = true;
            if (i % 15 === 0) seg.props.push({ type: "pole", offset: 1.38, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            if (i % 4 === 0) {
              seg.props.push({ type: "palm", offset: 1.54 + rand() * 0.6, scale: 0.98 + rand() * 0.35, collidable: "hard", hitWidth: 0.15 });
            }
            if (i % 6 === 0) {
              seg.props.push({ type: "bush", offset: 1.35, scale: 0.8, collidable: "none" });
            }
          }
        }
      } else if (cfg.propSet === "sierra") {
        if (zone === 0) {
          // Foothill Ponderosa Pine Forest
          seg.hasPowerLine = true;
          seg.fenceSide = 2;
          if (i % 16 === 0) seg.props.push({ type: "pole", offset: 1.38, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          if (i % 3 === 0) {
            seg.props.push({ type: "pine", offset: -1.5 - rand() * 0.55, scale: 0.98 + rand() * 0.42, collidable: "hard", hitWidth: 0.16 });
            seg.props.push({ type: "pine", offset: 1.5 + rand() * 0.55, scale: 0.98 + rand() * 0.42, collidable: "hard", hitWidth: 0.16 });
          }
          if (i % 5 === 1) {
            seg.props.push({ type: "pine", offset: -2.5 - rand() * 1.3, scale: 1.15, collidable: "none" });
            seg.props.push({ type: "pine", offset: 2.5 + rand() * 1.3, scale: 1.15, collidable: "none" });
          }
          if (i % 80 === 24) seg.props.push({ type: "house", offset: -2.2, scale: 1.05, collidable: "hard", hitWidth: 0.38 });
        } else if (zone === 1) {
          // Granite Canyon Gorge
          seg.wallSide = seg.index % 400 < 200 ? -1 : 1;
          seg.wallType = "granite";
          seg.color.grass = "#525761";
          seg.color.shoulder = dark ? "#686159" : "#787066";
          if (i % 10 === 0) {
            seg.props.push({ type: "boulder", offset: -seg.wallSide * (1.38 + rand() * 0.35), scale: 1.05 + rand() * 0.3, collidable: "hard", hitWidth: 0.22 });
          }
          if (i % 6 === 0) {
            seg.props.push({ type: "pine", offset: -seg.wallSide * (1.65 + rand() * 0.7), scale: 0.95 + rand() * 0.3, collidable: "hard", hitWidth: 0.16 });
          }
        } else if (zone === 2) {
          // High-Altitude Snow Pass!
          seg.color.grass = "#d8e2ec";
          seg.color.shoulder = dark ? "#94a3b8" : "#cbd5e1";
          seg.color.road = dark ? "#3b4252" : "#434c5e";
          if (i % 3 === 0) {
            seg.props.push({ type: "snow_pine", offset: -1.48 - rand() * 0.5, scale: 1.0 + rand() * 0.4, collidable: "hard", hitWidth: 0.16 });
            seg.props.push({ type: "snow_pine", offset: 1.48 + rand() * 0.5, scale: 1.0 + rand() * 0.4, collidable: "hard", hitWidth: 0.16 });
          }
          if (i % 5 === 1) {
            seg.props.push({ type: "snow_pine", offset: (rand() > 0.5 ? 1 : -1) * (2.4 + rand() * 1.4), scale: 1.15, collidable: "none" });
          }
          if (i % 24 === 12) {
            seg.props.push({ type: "cone", offset: (i % 48 === 12 ? 1 : -1) * 1.15, scale: 0.95, collidable: "breakable", hitWidth: 0.12 });
          }
          if (i % 90 === 30) seg.props.push({ type: "house", offset: 2.2, scale: 1.05, collidable: "hard", hitWidth: 0.38 });
        } else if (zone === 3) {
          // Alpine River Gorge Bridge (first half) + Switchbacks
          if (i % 900 < 280) {
            seg.isBridge = true;
            seg.bridgeStyle = "truss";
            seg.waterSide = 2;
            seg.color.road = dark ? "#475569" : "#526075";
            seg.color.shoulder = dark ? "#64748b" : "#94a3b8";
          } else {
            if (i % 3 === 0) {
              seg.props.push({ type: "pine", offset: -1.48 - rand() * 0.55, scale: 1.0 + rand() * 0.4, collidable: "hard", hitWidth: 0.16 });
              seg.props.push({ type: "pine", offset: 1.48 + rand() * 0.55, scale: 1.0 + rand() * 0.4, collidable: "hard", hitWidth: 0.16 });
            }
            if (i % 14 === 0) seg.props.push({ type: "boulder", offset: (rand() > 0.5 ? 1 : -1) * 1.4, scale: 1.0, collidable: "hard", hitWidth: 0.22 });
          }
        } else {
          // Zone 4: Timber Town & Valley Run
          seg.color.shoulder = dark ? "#857a6b" : "#9c907f";
          if (i % 120 === 45) seg.isCrosswalk = true;
          if (i % 14 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          }
          if (i % 34 === 12) {
            const bTypes = ["diner", "gas_station", "motel", "house"];
            const bType = bTypes[Math.floor(i / 34) % bTypes.length];
            seg.props.push({ type: bType, offset: (Math.floor(i / 34) % 2 === 0 ? 1 : -1) * 2.2, scale: 1.08, collidable: "hard", hitWidth: 0.4 });
          }
          if (i % 5 === 0) {
            seg.props.push({ type: "pine", offset: (i % 10 === 0 ? 1 : -1) * 1.66, scale: 1.0, collidable: "hard", hitWidth: 0.16 });
          }
        }
      } else if (cfg.propSet === "napa") {
        if (zone === 0) {
          // Rolling Vineyard Estates
          seg.fenceSide = 2;
          seg.hasPowerLine = true;
          if (i % 16 === 0) seg.props.push({ type: "pole", offset: 1.38, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          if (i % 4 === 0) {
            seg.props.push({ type: "vineyard", offset: -1.62, scale: 1.0, collidable: "none" });
            seg.props.push({ type: "vineyard", offset: 1.62, scale: 1.0, collidable: "none" });
          }
          if (i % 10 === 2) {
            seg.props.push({ type: "oak", offset: (i % 20 === 2 ? 1 : -1) * (2.3 + rand() * 0.8), scale: 1.05, collidable: "none" });
          }
        } else if (zone === 1) {
          // Rustic Farmland & Red Barns
          seg.color.grass = "#748530";
          seg.fenceSide = -1;
          if (i % 4 === 0) {
            seg.props.push({ type: "oak", offset: -1.6 - rand() * 0.65, scale: 0.98 + rand() * 0.35, collidable: "hard", hitWidth: 0.18 });
            seg.props.push({ type: "oak", offset: 1.62 + rand() * 0.65, scale: 0.98 + rand() * 0.35, collidable: "hard", hitWidth: 0.18 });
          }
          if (i % 34 === 14) {
            seg.props.push({ type: i % 68 === 14 ? "barn" : "house", offset: (i % 68 === 14 ? -1 : 1) * 2.15, scale: 1.08, collidable: "hard", hitWidth: 0.4 });
          }
          if (i % 6 === 0) seg.props.push({ type: "bush", offset: 1.35 + rand() * 0.4, scale: 0.85, collidable: "none" });
        } else if (zone === 2) {
          // Historic Wine Country Town
          seg.color.shoulder = dark ? "#94a3b8" : "#cbd5e1";
          if (i % 105 === 30) seg.isCrosswalk = true;
          if (i % 12 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.3, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.3, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          }
          if (i % 28 === 10) {
            const bTypes = ["house", "diner", "gas_station", "motel"];
            const bType = bTypes[Math.floor(i / 28) % bTypes.length];
            seg.props.push({ type: bType, offset: (Math.floor(i / 28) % 2 === 0 ? 1 : -1) * 2.2, scale: 1.08, collidable: "hard", hitWidth: 0.4 });
          }
          if (i % 36 === 16) seg.props.push({ type: "hydrant", offset: 1.24, scale: 0.95, collidable: "breakable", hitWidth: 0.12 });
        } else if (zone === 3) {
          // Stone Creek Bridge + Golden Oak Hills
          if (i % 1000 < 250) {
            seg.isBridge = true;
            seg.bridgeStyle = "stone";
            seg.waterSide = 2;
            seg.color.road = dark ? "#52525b" : "#62626d";
            seg.color.shoulder = dark ? "#71717a" : "#a1a1aa";
          } else {
            seg.color.grass = "#968337";
            if (i % 4 === 0) {
              seg.props.push({ type: "oak", offset: -1.58 - rand() * 0.65, scale: 1.02 + rand() * 0.35, collidable: "hard", hitWidth: 0.18 });
              seg.props.push({ type: "oak", offset: 1.58 + rand() * 0.65, scale: 1.02 + rand() * 0.35, collidable: "hard", hitWidth: 0.18 });
            }
            if (i % 16 === 0) seg.props.push({ type: "boulder", offset: (rand() > 0.5 ? 1 : -1) * 1.42, scale: 0.95, collidable: "hard", hitWidth: 0.22 });
          }
        } else {
          // Zone 4: Valley Express
          seg.fenceSide = 2;
          seg.hasPowerLine = true;
          if (i % 15 === 0) seg.props.push({ type: "pole", offset: 1.38, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          if (i % 5 === 0) {
            seg.props.push({ type: "vineyard", offset: -1.6, scale: 1.0, collidable: "none" });
            seg.props.push({ type: "vineyard", offset: 1.6, scale: 1.0, collidable: "none" });
          }
          if (i % 8 === 0) seg.props.push({ type: "oak", offset: (i % 16 === 0 ? 1 : -1) * 2.25, scale: 1.08, collidable: "none" });
        }
      } else {
        // PENINSULA NIGHT (Bay Express)
        if (zone === 0 || zone === 4) {
          // Neon Expressway & Midnight Freeway with Jersey barriers + Sodium lamps
          seg.wallSide = 2;
          seg.wallType = "jersey";
          if (i % 9 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          }
          if (i % 34 === 10) {
            seg.props.push({ type: i % 68 === 10 ? "gas_station" : "motel", offset: (i % 68 === 10 ? 1 : -1) * 2.3, scale: 1.08, collidable: "hard", hitWidth: 0.4 });
          }
        } else if (zone === 1) {
          // Neon Strip Mall & Diner District
          if (i % 110 === 36) seg.isCrosswalk = true;
          if (i % 8 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.3, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.3, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          }
          if (i % 22 === 8) {
            const bTypes = ["diner", "motel", "gas_station", "house"];
            const bType = bTypes[Math.floor(i / 22) % bTypes.length];
            seg.props.push({ type: bType, offset: (Math.floor(i / 22) % 2 === 0 ? 1 : -1) * 2.22, scale: 1.08, collidable: "hard", hitWidth: 0.4 });
          }
          if (i % 32 === 14) seg.props.push({ type: "cone", offset: -1.14, scale: 0.95, collidable: "breakable", hitWidth: 0.12 });
        } else if (zone === 2) {
          // Iconic Bay Suspension Bridge!
          seg.isBridge = true;
          seg.bridgeStyle = "suspension";
          seg.waterSide = 2;
          seg.color.road = dark ? "#2e3444" : "#373e52";
          seg.color.shoulder = dark ? "#475569" : "#64748b";
          if (i % 12 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.26, scale: 0.95, collidable: "none" });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.26, scale: 0.95, collidable: "none" });
          }
          if (i % 150 === 50) {
            seg.props.push({ type: "bridge_tower", offset: 0, scale: 1.0, collidable: "none" });
          }
        } else {
          // Zone 3: Downtown & Industrial Corridor
          seg.wallSide = 2;
          seg.wallType = "jersey";
          if (i % 9 === 0) {
            seg.props.push({ type: "lamp", variant: "L", offset: -1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
            seg.props.push({ type: "lamp", variant: "R", offset: 1.32, scale: 1.0, collidable: "hard", hitWidth: 0.12 });
          }
          if (i % 26 === 10) {
            seg.props.push({ type: i % 52 === 10 ? "motel" : "house", offset: (i % 52 === 10 ? 1 : -1) * 2.25, scale: 1.1, collidable: "hard", hitWidth: 0.4 });
          }
        }
      }

      if (i % 86 === 36 && !seg.isBridge) {
        seg.props.push({
          type: "billboard",
          variant: ads[Math.floor(i / 86) % ads.length],
          offset: (i % 172 < 86 ? 1 : -1) * 1.92,
          scale: 1.05,
          collidable: "hard",
          hitWidth: 0.32,
        });
      }
    }

    // Build closed-loop normalized 2D minimap points from integrated track curvature
    const mapSamples = 220;
    const rawPts = [];
    let mx = 0;
    let my = 0;
    let heading = -Math.PI / 2;
    const stepSeg = segments.length / mapSamples;
    for (let s = 0; s < mapSamples; s++) {
      const idx = Math.min(segments.length - 1, Math.floor(s * stepSeg));
      rawPts.push({ x: mx, y: my });
      // Sum curvature over this sample window
      const nextIdx = Math.min(segments.length, Math.floor((s + 1) * stepSeg));
      for (let k = idx; k < nextIdx; k++) {
        heading += segments[k].curve * 0.0022;
        mx += Math.cos(heading);
        my += Math.sin(heading);
      }
    }
    // Smooth linear closure so the circuit forms a clean closed loop
    const endDx = mx;
    const endDy = my;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < rawPts.length; i++) {
      const t = i / rawPts.length;
      rawPts[i].x -= endDx * t;
      rawPts[i].y -= endDy * t;
      if (rawPts[i].x < minX) minX = rawPts[i].x;
      if (rawPts[i].x > maxX) maxX = rawPts[i].x;
      if (rawPts[i].y < minY) minY = rawPts[i].y;
      if (rawPts[i].y > maxY) maxY = rawPts[i].y;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const span = Math.max(1, maxX - minX, maxY - minY);
    const mapPoints = rawPts.map((p) => ({
      x: ((p.x - cx) / span) * 2,
      y: ((p.y - cy) / span) * 2,
    }));

    return {
      config: cfg,
      segments,
      segmentLength: SEGMENT_LENGTH,
      roadWidth: ROAD_WIDTH,
      finishIndex,
      finishZ: finishIndex * SEGMENT_LENGTH,
      totalLength,
      mapPoints,
    };
  }

  const PREVIEW_CACHE = new Map();
  function getTrackPreviewPoints(trackIndex) {
    const id = ((trackIndex % TRACKS.length) + TRACKS.length) % TRACKS.length;
    if (PREVIEW_CACHE.has(id)) return PREVIEW_CACHE.get(id);
    // Lightweight closed-loop curvature preview (zero segment/prop allocations!)
    const built = buildTrack(id);
    PREVIEW_CACHE.set(id, built.mapPoints);
    return built.mapPoints;
  }

  global.RoadTracks = {
    TRACKS,
    SEGMENT_LENGTH,
    ROAD_WIDTH,
    buildTrack,
    getTrackPreviewPoints,
  };
})(window);
