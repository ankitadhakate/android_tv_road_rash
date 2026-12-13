/**
 * Road Rash TV — Authentic 60fps Sub-Segment 2.5D Engine (v3 Polished)
 * - Zero-crack seamless highway asphalt with tire-wear tracks & atmospheric fog
 * - Unified viewH-based real-world sprite proportions (exact 1:1 player/rival parity across 1P-4P)
 * - Side-by-side 720p 2-Player split-screen + 2x2 3P/4P split-screen
 * - Pre-rendered scrolling California panoramas & working Rear-View Mirrors
 * - Clean zero-overlap classic cockpit dashboard + live strike-range cues
 */
(function (global) {
  "use strict";

  const AI_ROSTER = [
    { name: "VIPER", hex: "#ea580c", accent: "#fed7aa", weapon: "chain" },
    { name: "B. CONNOR", hex: "#9333ea", accent: "#e9d5ff", weapon: "club" },
    { name: "NATASHA", hex: "#0d9488", accent: "#99f6e4", weapon: "fist" },
    { name: "SLATER", hex: "#e11d48", accent: "#fecdd3", weapon: "club" },
    { name: "IKIRA", hex: "#ca8a04", accent: "#fef08a", weapon: "chain" },
    { name: "BOSE", hex: "#2563eb", accent: "#bfdbfe", weapon: "fist" },
  ];

  const CAR_COLORS = ["#b91c1c", "#1d4ed8", "#0f766e", "#d97706", "#475569", "#6d28d9", "#cbd5e1"];
  const CAR_KINDS = ["sedan", "sports", "pickup", "sedan", "semi"];
  const HIT_WORDS = ["WHACK!", "CRACK!", "POW!", "SMASH!"];

  const PLAYER_CAM_DIST = 540;
  const SPRITE_SCALE_MULT = 1.04; // Bold original Road Rash hero & traffic proportions

  const ZONE_TITLES = {
    0: ["GOLDEN BEACH HWY 1", "BIG SUR COASTAL CLIFFS", "SANTA CRUZ SEASIDE", "REDWOOD COASTAL HILLS", "PACIFIC LAGOON BRIDGE"],
    1: ["PONDEROSA FOOTHILLS", "GRANITE CANYON GORGE", "HIGH SIERRA SNOW PASS", "ALPINE GORGE BRIDGE", "TIMBER VALLEY SPRINT"],
    2: ["NAPA VINEYARD ESTATES", "SILVERADO BARNS", "ST. HELENA HISTORIC TOWN", "OAK CREEK STONE BRIDGE", "NAPA VALLEY EXPRESS"],
    3: ["BAYSHORE NEON FREEWAY", "MIDNIGHT DINER STRIP", "SAN FRANCISCO BAY BRIDGE", "HARBOR INDUSTRIAL CORRIDOR", "PENINSULA COASTAL EXPRESS"],
  };

  const SHADE_UP_LUT = Array.from({ length: 16 }, (_, i) => `rgba(255,245,210,${((i / 15) * 0.14).toFixed(3)})`);
  const SHADE_DN_LUT = Array.from({ length: 16 }, (_, i) => `rgba(10,16,38,${((i / 15) * 0.18).toFixed(3)})`);
  const ROAD_UP_LUT = Array.from({ length: 16 }, (_, i) => `rgba(255,248,220,${((i / 15) * 0.09).toFixed(3)})`);
  const ROAD_DN_LUT = Array.from({ length: 16 }, (_, i) => `rgba(8,12,28,${((i / 15) * 0.15).toFixed(3)})`);

  class RoadRashEngine {
    constructor(canvas, audio, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false, desynchronized: true }) || canvas.getContext("2d");
      this.audio = audio;
      this.callbacks = callbacks || {};

      this.width = 1280;
      this.height = 720;
      this.canvas.width = this.width;
      this.canvas.height = this.height;

      this.track = null;
      this.racers = [];
      this.humanRacers = [];
      this.cars = [];
      this.popups = [];
      this.fx = [];
      this._minimapCache = new Map();
      this._fogLut = [];

      this.running = false;
      this.countdown = 3.2;
      this.lastBeep = 4;
      this.raceTime = 0;
      this.firstHumanFinishTime = null;
      this.finished = false;
      this.time = 0;
      this.telemetryAccum = 0;
    }

    startRace(trackIndex, playersList, totalLaps) {
      this.track = global.RoadTracks.buildTrack(trackIndex);
      this._minimapCache.clear();
      const [fr, fg, fb] = this.track.config.fogRgb;
      this._fogLut = Array.from({ length: 16 }, (_, i) => `rgba(${fr},${fg},${fb},${((i / 15) * 0.65).toFixed(3)})`);
      this.totalLaps = Math.max(1, Math.min(5, Number(totalLaps) || 2));
      this.totalRaceDist = this.track.totalLength * this.totalLaps;
      this.racers = [];
      this.humanRacers = [];
      this.cars = [];
      this.popups = [];
      this.fx = [];
      this.raceTime = 0;
      this.firstHumanFinishTime = null;
      this.finished = false;
      this.countdown = 3.2;
      this.lastBeep = 4;
      this.time = 0;
      this.running = true;

      const count = playersList.length;
      playersList.forEach((p, idx) => {
        const laneX = count === 1 ? 0.28 : -0.45 + (idx / Math.max(1, count - 1)) * 0.9;
        const startZ = 2800 + idx * 140;
        const racer = this._createRacer({
          id: `p_${p.slot}`,
          slot: p.slot,
          isHuman: true,
          isCop: false,
          name: p.name,
          color: p.color,
          accent: p.accent,
          weapon: "fist",
          x: laneX,
          z: startZ,
        });
        this.racers.push(racer);
        this.humanRacers.push(racer);
      });

      const humanNames = new Set(playersList.map((p) => p.name));
      const filteredAI = AI_ROSTER.filter((a) => !humanNames.has(a.name));
      const aiNeeded = Math.max(4, 7 - count);
      for (let i = 0; i < aiNeeded; i++) {
        const prof = filteredAI[i % filteredAI.length];
        const ai = this._createRacer({
          id: `ai_${i}`,
          slot: -1,
          isHuman: false,
          isCop: false,
          name: prof.name,
          color: prof.hex,
          accent: prof.accent,
          weapon: prof.weapon,
          x: -0.55 + (i % 4) * 0.38,
          z: 3300 + i * 580,
          aiSkill: 0.8 + (i / aiNeeded) * 0.2,
        });
        this.racers.push(ai);
      }

      // Officer O'Connor Police Patrol Biker
      const cop = this._createRacer({
        id: "cop_0",
        slot: -1,
        isHuman: false,
        isCop: true,
        name: "O'CONNOR",
        color: "#eef3f9",
        accent: "#38bdf8",
        weapon: "club",
        x: 0.55,
        z: 7000,
        aiSkill: 0.92,
      });
      this.racers.push(cop);

      // Well-spaced, readable two-way highway traffic across the entire loop
      const totalCars = this.track.config.trafficCount;
      for (let i = 0; i < totalCars; i++) {
        const z = 7500 + (i / totalCars) * (this.track.totalLength - 11000);
        const oncoming = i % 3 === 0;
        const lane = oncoming ? -0.62 : i % 2 === 0 ? 0.34 : 0.68;
        const kind = CAR_KINDS[i % CAR_KINDS.length];
        this.cars.push({
          z,
          x: lane,
          speed: oncoming ? -(2300 + (i % 3) * 320) : 2400 + (i % 4) * 340,
          oncoming,
          kind,
          color: CAR_COLORS[i % CAR_COLORS.length],
        });
      }

      this.audio.startEngine();
      this.audio.startMusic();
    }

    _createRacer(cfg) {
      return {
        id: cfg.id,
        slot: cfg.slot,
        isHuman: cfg.isHuman,
        isCop: cfg.isCop,
        name: cfg.name,
        color: cfg.color,
        accent: cfg.accent,
        weapon: cfg.weapon || "fist",
        x: cfg.x,
        vx: 0,
        z: cfg.z,
        lap: 1,
        totalDist: cfg.z,
        skyOffset: 0,
        speed: 0,
        maxSpeed: 11200,
        lean: 0,
        leanVel: 0,
        airY: 0,
        airVy: 0,
        suspY: 0,
        suspVy: 0,
        prevRoadVy: 0,
        hp: 100,
        nitro: 65,
        nitroActive: false,
        attackSide: 0,
        attackType: "punch",
        attackTimer: 0,
        attackHitDone: false,
        attackCooldown: 0,
        crashed: false,
        crashTimer: 0,
        invulnTimer: 0,
        flashTimer: 0,
        shakeTimer: 0,
        scrapeCooldown: 0,
        nearMissCooldown: 0,
        lastGear: 1,
        currentZone: 0,
        zoneBannerTimer: 3.0,
        zoneBannerText: (ZONE_TITLES[this.track.config.id] || ZONE_TITLES[0])[0],
        nearestRival: null,
        strikeTarget: null,
        kos: 0,
        topSpeedMph: 0,
        rank: 1,
        finished: false,
        finishTime: null,
        aiSkill: cfg.aiSkill || 0.85,
        aiTargetX: cfg.x,
        aiDecisionTimer: 0.4,
        input: {
          steer: 0,
          gas: 1,
          brake: 0,
          attack: 0,
          kick: 0,
          attackLeft: 0,
          attackRight: 0,
          nitro: 0,
        },
      };
    }

    setPlayerInput(slot, input) {
      const r = this.humanRacers.find((p) => p.slot === slot);
      if (!r) return;
      r.input.steer = Math.max(-1, Math.min(1, Number(input.steer) || 0));
      r.input.gas = input.gas ? 1 : 0;
      r.input.brake = input.brake ? 1 : 0;
      r.input.attack = input.attack ? 1 : 0;
      r.input.kick = input.kick ? 1 : 0;
      r.input.attackLeft = input.attackLeft ? 1 : 0;
      r.input.attackRight = input.attackRight ? 1 : 0;
      r.input.nitro = input.nitro ? 1 : 0;
    }

    stop() {
      this.running = false;
      this.audio.stopEngine();
      this.audio.stopMusic();
    }

    update(dt) {
      if (!this.running || !this.track) return;
      const clampedDt = Math.min(dt, 0.05);
      this.time += clampedDt;

      if (this.countdown > 0) {
        this.countdown -= clampedDt;
        const sec = Math.ceil(this.countdown);
        if (sec < this.lastBeep && sec > 0) {
          this.lastBeep = sec;
          this.audio.playBeep(false);
        }
        if (this.countdown <= 0) {
          this.countdown = 0;
          this.audio.playBeep(true);
        }
        return;
      }

      this.raceTime += clampedDt;

      const trackLen = this.track.totalLength;
      for (const car of this.cars) {
        car.z = (car.z + car.speed * clampedDt) % trackLen;
        if (car.z < 0) car.z += trackLen;
      }

      let maxSpeedRatio = 0;
      let anyNitro = false;
      let anyAir = false;
      let maxCopProx = 0;
      const cop = this.racers.find((r) => r.isCop);

      for (const r of this.racers) {
        this._updateRacer(r, clampedDt);
        if (r.isHuman) {
          maxSpeedRatio = Math.max(maxSpeedRatio, r.speed / r.maxSpeed);
          if (r.nitroActive) anyNitro = true;
          if (r.airY > 8) anyAir = true;
          if (cop && !cop.crashed) {
            const dCop = Math.abs(loopDeltaZ(cop.z, r.z, trackLen));
            if (dCop < 3600) {
              maxCopProx = Math.max(maxCopProx, 1 - dCop / 3600);
            }
          }
        }
      }

      const sorted = [...this.racers].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.totalDist - a.totalDist;
      });
      sorted.forEach((r, idx) => {
        r.rank = idx + 1;
      });

      for (let i = this.popups.length - 1; i >= 0; i--) {
        this.popups[i].life -= clampedDt;
        if (this.popups[i].life <= 0) this.popups.splice(i, 1);
      }
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const p = this.fx[i];
        p.rx += p.vx * clampedDt;
        p.ry += p.vy * clampedDt;
        p.vy += 1.4 * clampedDt;
        p.life -= clampedDt;
        if (p.life <= 0) this.fx.splice(i, 1);
      }

      this.audio.updateEngine(maxSpeedRatio, anyNitro, maxCopProx, anyAir);

      const allHumansFinished = this.humanRacers.every((h) => h.finished);
      if (
        !this.finished &&
        (allHumansFinished ||
          (this.firstHumanFinishTime !== null &&
            this.raceTime - this.firstHumanFinishTime > 12))
      ) {
        this.finished = true;
        this.audio.stopEngine();
        this.audio.stopMusic();
        this.audio.playFinish();
        if (this.callbacks.onFinish) {
          const results = sorted.map((r) => ({
            id: r.id,
            slot: r.slot,
            isHuman: r.isHuman,
            name: r.name,
            color: r.color,
            rank: r.rank,
            finishTime: r.finishTime,
            kos: r.kos,
            topSpeedMph: Math.round(r.topSpeedMph),
            progress: Math.min(100, Math.round((r.totalDist / this.totalRaceDist) * 100)),
          }));
          this.callbacks.onFinish(results);
        }
      }

      this.telemetryAccum += clampedDt;
      if (this.telemetryAccum >= 0.1 && this.callbacks.onTelemetry) {
        this.telemetryAccum = 0;
        const payload = {};
        for (const h of this.humanRacers) {
          payload[h.slot] = {
            mph: Math.round((h.speed / h.maxSpeed) * 165),
            rank: h.rank,
            total: this.racers.length,
            lap: Math.min(this.totalLaps, h.lap),
            totalLaps: this.totalLaps,
            hp: Math.round(h.hp),
            nitro: Math.round(h.nitro),
            weapon: h.weapon,
            inRange: !!h.strikeTarget,
            progress: Math.min(100, Math.round((h.totalDist / this.totalRaceDist) * 100)),
            crashed: h.crashed,
            finished: h.finished,
          };
        }
        this.callbacks.onTelemetry(payload);
      }
    }

    _updateRacer(r, dt) {
      if (r.invulnTimer > 0) r.invulnTimer -= dt;
      if (r.flashTimer > 0) r.flashTimer -= dt;
      if (r.shakeTimer > 0) r.shakeTimer -= dt;
      if (r.attackCooldown > 0) r.attackCooldown -= dt;
      if (r.scrapeCooldown > 0) r.scrapeCooldown -= dt;

      const trackLen = this.track.totalLength;
      // Nearest rival & honest elbow-to-elbow melee strike-range detection
      let bestDist = Infinity;
      let nearest = null;
      let strikeTarget = null;
      for (const other of this.racers) {
        if (other === r || other.crashed) continue;
        const dz = Math.abs(loopDeltaZ(other.z, r.z, trackLen));
        const dx = Math.abs(other.x - r.x);
        if (dz < 1600) {
          const score = dz + dx * 450;
          if (score < bestDist) {
            bestDist = score;
            nearest = other;
          }
        }
        if (dz < 280 && dx < 0.48) {
          strikeTarget = other;
        }
      }
      r.nearestRival = nearest;
      r.strikeTarget = strikeTarget;

      // Crash + Rider Run-Back recovery
      if (r.crashed) {
        r.crashTimer += dt;
        r.speed = Math.max(0, r.speed - 13500 * dt);
        const stepZ = r.speed * dt * 0.25;
        r.z = (r.z + stepZ) % trackLen;
        r.totalDist += stepZ;
        r.airY = 0;
        if (r.crashTimer >= 1.75) {
          r.crashed = false;
          r.crashTimer = 0;
          r.hp = 100;
          r.invulnTimer = 2.2;
          r.vx = 0;
          r.lean = 0;
          r.x = Math.max(-0.65, Math.min(0.65, r.x));
          r.speed = 3200;
        }
        return;
      }

      if (!r.isHuman) {
        this._updateAI(r, dt);
      }

      const inp = r.input;
      const segs = this.track.segments;
      const segLen = this.track.segmentLength;
      const fIdx = r.z / segLen;
      const segIdx = ((Math.floor(fIdx) % segs.length) + segs.length) % segs.length;
      const nextIdx = (segIdx + 1) % segs.length;
      const segPct = fIdx - Math.floor(fIdx);
      const seg = segs[segIdx];
      const nextSeg = segs[nextIdx];

      const smoothCurve = seg.curve + (nextSeg.curve - seg.curve) * segPct;
      const smoothSlope = seg.slope + (nextSeg.slope - seg.slope) * segPct;

      // Scroll parallax panorama smoothly as you carve curves
      r.skyOffset = (r.skyOffset + smoothCurve * (r.speed / r.maxSpeed) * dt * 95) % 1280;

      // Nitro boost
      const wantNitro = inp.nitro && r.nitro > 5 && !r.finished;
      if (wantNitro) {
        if (!r.nitroActive && r.isHuman) {
          this.audio.playNitro();
          this._sendHaptic(r, "nitro");
        }
        r.nitroActive = true;
        r.nitro = Math.max(0, r.nitro - 32 * dt);
      } else {
        r.nitroActive = false;
        if (r.speed > 4500) r.nitro = Math.min(100, r.nitro + 5.2 * dt);
      }

      // Slipstream draft (cuts aerodynamic drag by 35% when tucked behind a car or rival!)
      let drafting = false;
      if (nearest) {
        const dzNear = loopDeltaZ(nearest.z, r.z, trackLen);
        if (dzNear > 0 && dzNear < 1200 && Math.abs(nearest.x - r.x) < 0.32) {
          drafting = true;
        }
      }

      // Realistic Torque Curve + Aerodynamic Drag (v^2) + Slope Gravity + Downhill Overspeed
      const downhillBonus = smoothSlope < -0.02 ? Math.min(1.08, 1 + -smoothSlope * 0.45) : 1.0;
      const effectiveMax = (r.nitroActive ? r.maxSpeed * 1.28 : r.maxSpeed) * (drafting ? 1.07 : 1.0) * downhillBonus;
      const vRatio = r.speed / Math.max(1, r.maxSpeed);
      const aeroDrag = (drafting ? 0.65 : 1.0) * 1950 * vRatio * vRatio;
      const hillGravity = -smoothSlope * 2100;

      if (r.finished) {
        r.speed = Math.max(2800, r.speed - 3800 * dt);
      } else if (inp.brake) {
        // Front/rear brake deceleration + suspension dive
        const brakeGrip = Math.abs(r.x) > 1.05 ? 0.72 : 1.0;
        r.speed = Math.max(0, r.speed - (11200 * brakeGrip + aeroDrag) * dt);
        r.suspVy -= 42 * dt;
      } else if (inp.gas) {
        // 6-speed torque curve: strong low/mid-end pull, tapering at top-end against aero drag
        const torqueMult = r.nitroActive ? 1.68 : 0.78 + 0.55 * Math.sin(Math.min(1, vRatio) * Math.PI * 0.85);
        const engineForce = 6800 * torqueMult;
        r.speed = Math.max(0, Math.min(effectiveMax, r.speed + (engineForce - aeroDrag + hillGravity) * dt));
        if (r.nitroActive) r.suspVy += 28 * dt; // Rear squat under nitro
      } else {
        r.speed = Math.max(0, r.speed - (1400 + aeroDrag - hillGravity * 0.6) * dt);
      }

      // Graded Off-Road Shoulder Friction & Suspension Chatter
      const absX = Math.abs(r.x);
      const offRoad = absX > 1.04 && r.airY <= 2;
      if (offRoad) {
        const drag = absX > 1.26 ? 6800 : 3000;
        const cap = absX > 1.26 ? 5400 : 8100;
        if (r.speed > cap) {
          r.speed = Math.max(cap, r.speed - drag * dt);
        }
        r.suspVy += (Math.random() - 0.5) * 180 * dt;
        if (r.isHuman && r.speed > 3000 && Math.random() < 0.48) {
          this._spawnFx(r.id, 0.5 + (Math.random() - 0.5) * 0.14, 0.85, (Math.random() - 0.5) * 0.4, -0.35, "#c2a378", 5, 0.35);
        }
      }

      // Hill-Crest Airborne Jump Physics + Vertical Suspension Spring-Damper
      const currentRoadVy = smoothSlope * r.speed;
      if (r.airY <= 0) {
        const crestDrop = r.prevRoadVy - currentRoadVy;
        if (crestDrop > 1050 && r.speed > 7400) {
          r.airVy = Math.min(1200, crestDrop * 0.64);
          r.airY = 4;
        }
        // Tar crack subtle bump
        if (seg.hasCrack && r.speed > 4000 && Math.random() < 0.25) {
          r.suspVy -= 18;
        }
      } else {
        r.airY += r.airVy * dt;
        r.airVy -= 3400 * dt;
        if (r.airY <= 0) {
          const impactVy = -r.airVy;
          r.airY = 0;
          r.airVy = 0;
          r.suspVy = -Math.min(190, impactVy * 0.22);
          if (r.isHuman) {
            r.shakeTimer = Math.max(r.shakeTimer, 0.09);
            this._sendHaptic(r, "nitro");
          }
        }
      }
      r.prevRoadVy = currentRoadVy;

      // Spring-damper suspension integration
      const suspAccel = -140 * r.suspY - 14 * r.suspVy;
      r.suspVy += suspAccel * dt;
      r.suspY = Math.max(-14, Math.min(12, r.suspY + r.suspVy * dt));

      // Counter-Steering Lean-Angle Inertia & Traction-Circle Lateral Grip
      const speedRatio = Math.min(1.2, r.speed / r.maxSpeed);
      const rawSteer = inp.steer;
      const shapedSteer =
        Math.sign(rawSteer) * (0.40 * Math.abs(rawSteer) + 0.60 * rawSteer * rawSteer);

      // Gyroscopic stability makes lean build slightly heavier at 160mph, snappier at 70mph
      const leanStiffness = r.airY > 5 ? 28 : 95 - speedRatio * 22;
      const leanDamping = r.airY > 5 ? 7 : 15.5;
      const leanAccel = (shapedSteer - r.lean) * leanStiffness - r.leanVel * leanDamping;
      r.leanVel += leanAccel * dt;
      r.lean = Math.max(-1.05, Math.min(1.05, r.lean + r.leanVel * dt));

      // Traction circle: hard braking while leaned or riding on dirt reduces lateral tire grip
      let tireGrip = 1.0;
      if (offRoad) tireGrip *= 0.72;
      if (inp.brake && Math.abs(r.lean) > 0.45) tireGrip *= 0.76;

      const turnAuthority = 1.50 * tireGrip * Math.max(0.32, Math.min(1.0, speedRatio * 1.15));
      const centrifugal = smoothCurve * (0.26 / Math.max(0.68, tireGrip)) * speedRatio * speedRatio;

      r.x += (r.lean * turnAuthority - centrifugal + r.vx) * dt;
      r.vx *= Math.pow(0.035, dt);
      r.x = Math.max(-1.75, Math.min(1.75, r.x));

      // Steel Guardrail / Bridge Parapet / Cliff & Jersey Wall Deflection (sparks & keeps bike on highway!)
      const barrierSide =
        seg.isBridge ? (r.x < 0 ? -1 : 1) : seg.guardrailSide !== 0 ? seg.guardrailSide : seg.wallSide;
      if (barrierSide !== 0 && r.airY < 18) {
        const hitLeft = (barrierSide === -1 || barrierSide === 2) && r.x < -1.08;
        const hitRight = (barrierSide === 1 || barrierSide === 2) && r.x > 1.08;
        if (hitLeft || hitRight) {
          const gs = hitLeft ? -1 : 1;
          r.x = gs * 1.05;
          r.vx = -gs * 1.1;
          r.speed *= 0.92;
          if (r.isHuman && r.scrapeCooldown <= 0) {
            r.scrapeCooldown = 0.28;
            this.audio.playScrape();
            this._sendHaptic(r, "hit");
            for (let k = 0; k < 5; k++) {
              this._spawnFx(r.id, 0.5 + gs * 0.12, 0.82, -gs * (0.4 + Math.random() * 0.6), -0.5 - Math.random() * 0.5, "#fde047", 4, 0.3);
            }
          }
        }
      }

      // Oil Slick Fishtail Hazard!
      if (seg.oilSlickX !== null && r.airY < 5 && Math.abs(r.x - seg.oilSlickX) < 0.22 && r.scrapeCooldown <= 0) {
        r.scrapeCooldown = 0.45;
        r.vx += (r.lean >= 0 ? 1 : -1) * 1.55;
        r.shakeTimer = 0.2;
        seg.skidX = r.x;
        if (r.isHuman) {
          this.audio.playScrape();
          this._sendHaptic(r, "hurt");
          this._addPopup(r.id, "OIL SLICK!", "#c084fc");
        }
      }

      // Stamp Persistent Rubber Tire Skidmarks on Threshold Braking or Mid-Corner Tire Slip!
      if (
        r.airY <= 1 &&
        !offRoad &&
        ((inp.brake && r.speed > 5600) || (Math.abs(r.lean) > 0.72 && inp.brake && r.speed > 3800))
      ) {
        seg.skidX = r.x;
      }

      // Titanium Knee-Slider Sparks at Extreme High-Speed Lean!
      if (r.isHuman && !offRoad && r.airY <= 1 && Math.abs(r.lean) > 0.86 && r.speed > 7800 && Math.random() < 0.45) {
        const kDir = r.lean > 0 ? 1 : -1;
        this._spawnFx(r.id, 0.5 + kDir * 0.06, 0.88, -kDir * (0.35 + Math.random() * 0.5), -0.3 - Math.random() * 0.35, "#fde047", 3.5, 0.24);
      }

      // Subtle cornering tire-scrub when leaning hard at high speed
      if (Math.abs(r.lean) > 0.65 && r.speed > 6500 && !r.nitroActive) {
        r.speed -= Math.abs(r.lean) * 650 * dt;
      }

      // 6-Speed Gearbox Shift Kick & Exhaust Backfire Pop!
      if (r.nearMissCooldown > 0) r.nearMissCooldown -= dt;
      if (r.zoneBannerTimer > 0) r.zoneBannerTimer = Math.max(0, r.zoneBannerTimer - dt);
      const { gear: curGear } = this.audio.getGearAndRpm(Math.min(1.25, r.speed / r.maxSpeed), r.airY > 8);
      if (curGear !== r.lastGear) {
        if (curGear > r.lastGear && r.speed > 4200 && r.isHuman) {
          r.suspVy += 26; // Crisp upshift squat
          this._spawnFx(r.id, 0.5, 0.90, (Math.random() - 0.5) * 0.3, 0.25, "#38bdf8", 4.5, 0.16);
        }
        r.lastGear = curGear;
      }

      // GTA-Style Scenic Zone Transition Banner!
      if (r.isHuman && seg.zone !== undefined && seg.zone !== r.currentZone) {
        r.currentZone = seg.zone;
        const titles = ZONE_TITLES[this.track.config.id] || ZONE_TITLES[0];
        r.zoneBannerText = titles[seg.zone] || this.track.config.name;
        r.zoneBannerTimer = 3.2;
      }

      // Subtle melee pace-match while swinging next to a rival
      if (r.isHuman && r.attackTimer > 0 && strikeTarget) {
        r.speed += (strikeTarget.speed - r.speed) * Math.min(1, 5.5 * dt);
      }

      const prevZ = r.z;
      const stepZ = r.speed * dt;
      r.z = (r.z + stepZ) % trackLen;
      r.totalDist += stepZ;

      const mph = (r.speed / r.maxSpeed) * 165;
      if (mph > r.topSpeedMph) r.topSpeedMph = mph;

      if (r.hp < 100 && r.hp > 0) {
        r.hp = Math.min(100, r.hp + 1.8 * dt);
      }

      // Multi-Lap Start/Finish Crossing Check!
      const lineZ = this.track.finishZ;
      const crossedFinish =
        (prevZ < lineZ && r.z >= lineZ) || (prevZ > r.z && r.z >= lineZ);
      if (!r.finished && crossedFinish && r.totalDist > trackLen * 0.5) {
        r.lap += 1;
        if (r.lap > this.totalLaps) {
          r.finished = true;
          r.finishTime = this.raceTime;
          if (r.isHuman) {
            if (this.firstHumanFinishTime === null) {
              this.firstHumanFinishTime = this.raceTime;
            }
            this.audio.playFinish();
            this._sendHaptic(r, "finish");
            this._addPopup(r.id, "CHECKERED FLAG!", "#4ade80");
          }
        } else if (r.isHuman) {
          this.audio.playBeep(true);
          this._sendHaptic(r, "nitro");
          this._addPopup(
            r.id,
            r.lap === this.totalLaps ? "FINAL LAP!" : `LAP ${r.lap} / ${this.totalLaps}`,
            "#fde047"
          );
        }
      }

      // Combat System
      if (r.attackTimer > 0) {
        r.attackTimer -= dt;
        if (!r.attackHitDone && r.attackTimer <= 0.18) {
          r.attackHitDone = true;
          this._resolveAttack(r);
        }
        if (r.attackTimer <= 0) {
          r.attackSide = 0;
          r.attackCooldown = 0.14;
        }
      } else if (r.attackCooldown <= 0 && !r.finished) {
        let side = 0;
        let mode = null;

        if (inp.kick) {
          mode = "kick";
          side = this._pickTargetSide(r);
        } else if (inp.attack) {
          mode = r.weapon === "fist" ? "punch" : r.weapon;
          side = this._pickTargetSide(r);
        } else if (inp.attackLeft) {
          mode = r.weapon === "fist" ? "punch" : r.weapon;
          side = -1;
        } else if (inp.attackRight) {
          mode = r.weapon === "fist" ? "punch" : r.weapon;
          side = 1;
        }

        if (side !== 0 && mode) {
          r.attackSide = side;
          r.attackType = mode;
          r.attackTimer = mode === "kick" ? 0.36 : 0.32;
          r.attackHitDone = false;
          if (r.isHuman) this.audio.playAttack(mode, false);
        }
      }

      // Roadside Prop Collisions
      if (r.invulnTimer <= 0 && !r.finished && r.airY < 25) {
        const checkIdxs = [
          (segIdx - 1 + segs.length) % segs.length,
          segIdx,
          nextIdx,
        ];
        for (const checkIdx of checkIdxs) {
          const cSeg = segs[checkIdx];
          for (const prop of cSeg.props) {
            if (prop.broken || prop.collidable === "none") continue;
            const propZ = checkIdx * segLen;
            if (Math.abs(loopDeltaZ(propZ, r.z, trackLen)) < 135) {
              const dxP = Math.abs(prop.offset - r.x);
              const hw = prop.hitWidth || 0.16;
              if (dxP < hw) {
                if (prop.collidable === "breakable") {
                  prop.broken = true;
                  if (r.isHuman) {
                    this.audio.playScrape();
                    this._sendHaptic(r, "hit");
                    for (let k = 0; k < 7; k++) {
                      this._spawnFx(r.id, 0.5 + (prop.offset - r.x) * 0.35, 0.72, (Math.random() - 0.5) * 1.4, -0.8 - Math.random() * 0.7, k % 2 === 0 ? "#facc15" : "#cbd5e1", 7, 0.55);
                    }
                  }
                } else if (r.speed > 4400) {
                  this._triggerCrash(r, "WIPEOUT!");
                  break;
                } else {
                  r.vx += r.x < prop.offset ? -1.2 : 1.2;
                  r.speed *= 0.55;
                }
              }
            }
          }
        }
      }

      // Traffic Car Collisions (Glancing Side-Swipe vs Square Crash)
      if (r.invulnTimer <= 0 && !r.finished && r.airY < 35) {
        for (const car of this.cars) {
          const dz = Math.abs(loopDeltaZ(car.z, r.z, trackLen));
          if (dz < 170) {
            const dxCar = r.x - car.x;
            const absDx = Math.abs(dxCar);
            const halfW = car.kind === "semi" ? 0.29 : 0.24;
            if (absDx < halfW) {
              const penetration = halfW - absDx;
              const relSpeed = Math.abs(r.speed - car.speed);
              if (penetration < 0.10 || (dz < 95 && relSpeed < 6400)) {
                const pushDir = dxCar >= 0 ? 1 : -1;
                r.x = car.x + pushDir * (halfW + 0.035);
                r.vx = pushDir * 1.15;
                r.speed *= 0.88;
                r.hp = Math.max(12, r.hp - 10);
                r.shakeTimer = 0.16;
                if (r.isHuman && r.scrapeCooldown <= 0) {
                  r.scrapeCooldown = 0.25;
                  this.audio.playScrape();
                  this._sendHaptic(r, "hurt");
                  this._addPopup(r.id, "SCRAPE!", "#fb923c");
                  for (let k = 0; k < 6; k++) {
                    this._spawnFx(r.id, 0.5 - pushDir * 0.1, 0.82, pushDir * (0.4 + Math.random() * 0.8), -0.5 - Math.random() * 0.6, "#fde047", 4, 0.35);
                  }
                }
              } else if (relSpeed > 4600) {
                this._triggerCrash(r, car.oncoming ? "HEAD-ON!" : "CRASH!");
              } else {
                r.speed = Math.max(1200, car.speed * 0.8);
                r.vx += (dxCar >= 0 ? 1 : -1) * 0.9;
              }
              break;
            } else if (r.isHuman && absDx < halfW + 0.20 && r.speed > 7400) {
              r.nitro = Math.min(100, r.nitro + 95 * dt);
              if (car.oncoming && dz < 95 && r.nearMissCooldown <= 0) {
                r.nearMissCooldown = 1.6;
                r.nitro = Math.min(100, r.nitro + 9);
                this._sendHaptic(r, "nitro");
                this._addPopup(r.id, "NEAR MISS! +NITRO", "#38bdf8");
              }
            }
          }
        }
      }

      // Smooth Elbow-to-Elbow Bike Rubbing (No violent pinball bounce!)
      for (const other of this.racers) {
        if (other === r || other.crashed) continue;
        const dz = Math.abs(loopDeltaZ(other.z, r.z, trackLen));
        const dxB = r.x - other.x;
        if (dz < 110 && Math.abs(dxB) < 0.15) {
          const dir = dxB >= 0 ? 1 : -1;
          const sep = (0.15 - Math.abs(dxB)) * 0.5;
          r.x += dir * sep;
          other.x -= dir * sep;
          r.vx += dir * 0.24;
          other.vx -= dir * 0.24;
        }
      }
    }

    _pickTargetSide(r) {
      if (r.strikeTarget) return r.strikeTarget.x >= r.x ? 1 : -1;
      if (r.nearestRival && Math.abs(r.nearestRival.z - r.z) < 420 && Math.abs(r.nearestRival.x - r.x) < 0.85) {
        return r.nearestRival.x >= r.x ? 1 : -1;
      }
      if (Math.abs(r.lean) > 0.15) return r.lean > 0 ? 1 : -1;
      return 1;
    }

    _updateAI(r, dt) {
      r.aiDecisionTimer -= dt;
      if (r.aiDecisionTimer <= 0) {
        r.aiDecisionTimer = 0.28 + Math.random() * 0.35;
        let targetX = r.aiTargetX;
        let evading = false;

        for (const car of this.cars) {
          const dz = car.z - r.z;
          const lookAhead = car.oncoming ? 3400 : 2100;
          if (dz > -120 && dz < lookAhead && Math.abs(car.x - r.x) < 0.42) {
            targetX = car.x < 0 ? 0.46 : car.x > 0.5 ? 0.06 : 0.76;
            evading = true;
            break;
          }
        }

        if (!evading) {
          if (r.isCop) {
            let targetHuman = this.humanRacers[0];
            let bestD = Infinity;
            for (const h of this.humanRacers) {
              const d = Math.abs(h.z - r.z);
              if (d < bestD) { bestD = d; targetHuman = h; }
            }
            if (targetHuman) targetX = targetHuman.x + (targetHuman.x > 0 ? -0.24 : 0.24);
          } else {
            targetX = -0.3 + Math.random() * 1.05;
          }
        }
        r.aiTargetX = Math.max(-0.8, Math.min(0.82, targetX));
      }

      const humanDists = this.humanRacers.map((h) => h.totalDist);
      const leadDist = Math.max(...humanDists);
      const trailDist = Math.min(...humanDists);
      const refDist = r.isCop ? leadDist : (leadDist + trailDist) * 0.5;
      const diffZ = refDist - r.totalDist;

      let pace = r.aiSkill;
      if (diffZ > 2600) pace = Math.min(1.1, r.aiSkill + 0.16);
      else if (diffZ < -2600) pace = Math.max(0.68, r.aiSkill - 0.16);

      r.input.gas = r.speed < r.maxSpeed * pace ? 1 : 0;
      r.input.brake = 0;
      r.input.nitro = diffZ > 4200 && r.nitro > 45 ? 1 : 0;
      r.input.steer = Math.max(-1, Math.min(1, (r.aiTargetX - r.x) * 2.2));

      r.input.attack = 0;
      r.input.kick = 0;
      if (r.attackCooldown <= 0 && r.strikeTarget && Math.random() < (r.isCop ? 0.065 : 0.032)) {
        if (Math.random() < 0.3) r.input.kick = 1;
        else r.input.attack = 1;
      }
    }

    _resolveAttack(attacker) {
      const trackLen = this.track.totalLength;
      const side = attacker.attackSide;
      const mode = attacker.attackType;
      const reachX = mode === "chain" ? 0.56 : mode === "club" ? 0.52 : 0.46;
      const reachZ = mode === "chain" ? 320 : 280;

      for (const victim of this.racers) {
        if (victim === attacker || victim.crashed || victim.invulnTimer > 0) continue;
        const dz = Math.abs(loopDeltaZ(victim.z, attacker.z, trackLen));
        const dx = victim.x - attacker.x;
        const inSide = side === 1 ? dx >= -0.06 && dx <= reachX : dx <= 0.06 && dx >= -reachX;

        if (dz < reachZ && inSide) {
          let dmg = 20;
          let shoveVx = side * 0.95;

          if (mode === "kick") {
            dmg = 14;
            shoveVx = side * 2.15;
          } else if (mode === "club") {
            dmg = attacker.isCop ? 32 : 34;
            shoveVx = side * 1.25;
          } else if (mode === "chain") {
            dmg = 38;
            shoveVx = side * 1.15;
          }

          let stoleWeapon = null;
          if (
            mode === "punch" &&
            attacker.weapon === "fist" &&
            victim.weapon !== "fist" &&
            !victim.isCop &&
            (victim.attackTimer > 0 || victim.hp < 55)
          ) {
            stoleWeapon = victim.weapon;
            attacker.weapon = stoleWeapon;
            victim.weapon = "fist";
          }

          victim.hp = Math.max(0, victim.hp - dmg);
          victim.vx += shoveVx;
          victim.speed *= mode === "kick" ? 0.92 : 0.86;
          victim.flashTimer = 0.2;
          victim.shakeTimer = 0.26;
          attacker.nitro = Math.min(100, attacker.nitro + 22);

          this.audio.playAttack(mode, true);
          this._sendHaptic(attacker, "hit");
          this._sendHaptic(victim, "hurt");

          if (attacker.isHuman) {
            for (let k = 0; k < 6; k++) {
              this._spawnFx(attacker.id, 0.5 + side * 0.14, 0.76, side * (0.3 + Math.random() * 0.9), -0.6 - Math.random() * 0.5, mode === "chain" ? "#e2e8f0" : "#fde047", 5, 0.32);
            }
          }

          if (stoleWeapon) {
            this._addPopup(attacker.id, `STOLE ${stoleWeapon.toUpperCase()}!`, "#38bdf8");
          }

          if (victim.hp <= 0) {
            attacker.kos += 1;
            if (attacker.weapon === "fist" && victim.weapon !== "fist" && !victim.isCop) {
              attacker.weapon = victim.weapon;
              victim.weapon = "fist";
            }
            this._triggerCrash(victim, victim.isCop ? "COP DOWN!" : "KNOCKOUT!");
            if (!stoleWeapon) {
              this._addPopup(attacker.id, victim.isCop ? "BUSTED THE COP!" : "KO! +NITRO", "#fde047");
            }
          } else if (!stoleWeapon) {
            const label =
              mode === "kick" ? "BOOTED!" : mode === "chain" ? "WHIPPED!" : HIT_WORDS[Math.floor(Math.random() * HIT_WORDS.length)];
            this._addPopup(attacker.id, label, "#fde047");
            this._addPopup(victim.id, mode === "kick" ? "SHOVED!" : `-${dmg}`, "#ef4444");
          }
          break;
        }
      }
    }

    _triggerCrash(r, label) {
      r.crashed = true;
      r.crashTimer = 0;
      r.shakeTimer = 0.45;
      r.nitroActive = false;
      r.vx = 0;
      if (r.isHuman) {
        this.audio.playCrash();
        this._sendHaptic(r, "crash");
        this._addPopup(r.id, label || "WIPEOUT!", "#ef4444");
      }
    }

    _sendHaptic(r, pattern) {
      if (r.isHuman && this.callbacks.onHaptic) {
        this.callbacks.onHaptic(r.slot, pattern);
      }
    }

    _addPopup(racerId, text, color) {
      this.popups.push({ racerId, text, color, life: 0.95, maxLife: 0.95 });
    }

    _spawnFx(racerId, rx, ry, vx, vy, color, size, life) {
      this.fx.push({ racerId, rx, ry, vx, vy, color, size, life });
    }

    // ==================== RENDERING ====================

    render() {
      if (!this.track) return;
      const ctx = this.ctx;
      ctx.fillStyle = "#08090f";
      ctx.fillRect(0, 0, this.width, this.height);

      const n = this.humanRacers.length;
      const viewports = this._getViewports(n);

      for (let i = 0; i < n; i++) {
        this._renderViewport(ctx, viewports[i], this.humanRacers[i]);
      }

      if (n === 3) {
        this._renderTrackerPanel(ctx, viewports[3]);
      }

      // Crisp split-screen dividers
      // Crisp split-screen dividers
      ctx.strokeStyle = "#05060a";
      ctx.lineWidth = 4;
      if (n === 2) {
        ctx.beginPath();
        ctx.moveTo(0, this.height / 2);
        ctx.lineTo(this.width, this.height / 2);
        ctx.stroke();
      } else if (n >= 3) {
        ctx.beginPath();
        ctx.moveTo(this.width / 2, 0);
        ctx.lineTo(this.width / 2, this.height);
        ctx.moveTo(0, this.height / 2);
        ctx.lineTo(this.width, this.height / 2);
        ctx.stroke();
      }

      if (this.countdown > 0) {
        this._renderCountdown(ctx);
      }
    }

    _getViewports(n) {
      const W = this.width;
      const H = this.height;
      if (n <= 1) return [{ x: 0, y: 0, w: W, h: H }];
      // 2 Players: Full-width Top/Bottom widescreen (1280x358 each) so both players see all 4 lanes & curves!
      if (n === 2) {
        return [
          { x: 0, y: 0, w: W, h: H / 2 - 2 },
          { x: 0, y: H / 2 + 2, w: W, h: H / 2 - 2 },
        ];
      }
      return [
        { x: 0, y: 0, w: W / 2 - 2, h: H / 2 - 2 },
        { x: W / 2 + 2, y: 0, w: W / 2 - 2, h: H / 2 - 2 },
        { x: 0, y: H / 2 + 2, w: W / 2 - 2, h: H / 2 - 2 },
        { x: W / 2 + 2, y: H / 2 + 2, w: W / 2 - 2, h: H / 2 - 2 },
      ];
    }

    _renderViewport(ctx, vp, player) {
      const cfg = this.track.config;
      const segs = this.track.segments;
      const segLen = this.track.segmentLength;
      const roadW = this.track.roadWidth;
      const totalSegs = segs.length;
      const trackLen = this.track.totalLength;

      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.x, vp.y, vp.w, vp.h);
      ctx.clip();

      let shakeX = 0, shakeY = 0;
      if (player.shakeTimer > 0) {
        const mag = player.shakeTimer * 20;
        shakeX = (Math.random() - 0.5) * mag;
        shakeY = (Math.random() - 0.5) * mag;
      }
      ctx.translate(vp.x + shakeX, vp.y + shakeY);

      const W = vp.w;
      const H = vp.h;
      const dashH = Math.round(Math.max(54, Math.min(80, H * 0.145)));
      const viewH = H - dashH;
      const horizonY = Math.round(viewH * 0.44);

      // 1. Pre-Rendered Scrolling Panorama Sky & Mountain Backdrop
      const pano = global.RoadSprites.getPanorama(cfg);
      const panoDrawH = horizonY + 8;
      const panoDrawW = Math.max(W, Math.round(panoDrawH * (pano.width / pano.height)));
      const scrollPx = (((player.skyOffset % panoDrawW) + panoDrawW) % panoDrawW);
      ctx.drawImage(pano, -scrollPx, 0, panoDrawW, panoDrawH);
      if (panoDrawW - scrollPx < W) {
        ctx.drawImage(pano, panoDrawW - scrollPx, 0, panoDrawW, panoDrawH);
      }

      // Ground base fill below horizon
      ctx.fillStyle = cfg.grassDark;
      ctx.fillRect(0, horizonY, W, viewH - horizonY + 4);

      // 2. Unified Aspect-Ratio Projection Math (Natural 16:9 highway proportions in 1P, 2P, 3P & 4P!)
      const speedFovBoost = Math.max(0, player.speed / player.maxSpeed - 0.65) * 18;
      const fov = 95 + speedFovBoost + (player.nitroActive ? 8 : 0);
      const cameraDepth = 1 / Math.tan(((fov / 2) * Math.PI) / 180);
      const cameraHeight = 980 + player.airY * 0.55 + player.suspY * 0.65;
      const drawDistance = this.humanRacers.length > 1 ? 88 : 116;
      const fogStart = Math.round(drawDistance * 0.56);
      const sheenStatic = cfg.citySkyline
        ? "rgba(129,140,248,0.09)"
        : cfg.propSet === "coast"
        ? "rgba(253,186,116,0.10)"
        : "rgba(241,245,249,0.08)";

      const projW = Math.min(W * 1.12, viewH * 1.85);

      let camZ = player.z - PLAYER_CAM_DIST;
      if (camZ < 0) camZ += trackLen;
      const baseFloat = camZ / segLen;
      const baseIndex = ((Math.floor(baseFloat) % totalSegs) + totalSegs) % totalSegs;
      const basePercent = baseFloat - Math.floor(baseFloat);

      const baseSeg = segs[baseIndex];
      const camBaseY =
        baseSeg.p1.world.y + (baseSeg.p2.world.y - baseSeg.p1.world.y) * basePercent;
      const camY = camBaseY + cameraHeight;
      const camX = player.x * roadW;

      let maxy = viewH;
      let x = 0;
      let dx = -(baseSeg.curve * basePercent);

      const visibleSegs = [];

      for (let n = 0; n < drawDistance; n++) {
        const idx = (baseIndex + n) % totalSegs;
        const looped = idx < baseIndex;
        const seg = segs[idx];
        const loopZ = looped ? trackLen : 0;

        project(seg.p1, camX - x, camY, camZ - loopZ, cameraDepth, W, projW, viewH, roadW, horizonY);
        project(seg.p2, camX - x - dx, camY, camZ - loopZ, cameraDepth, W, projW, viewH, roadW, horizonY);

        x += dx;
        dx += seg.curve;

        seg.clip = maxy;

        if (
          seg.p1.camera.z <= cameraDepth ||
          seg.p2.screen.y >= seg.p1.screen.y ||
          seg.p2.screen.y >= maxy
        ) {
          continue;
        }

        // Exact non-overlapping integer Y bounds for grass (ZERO horizontal bleed onto closer road!)
        const yTop = Math.floor(seg.p2.screen.y);
        const yBot = Math.floor(seg.p1.screen.y);
        const bandH = yBot - yTop;

        const x1 = seg.p1.screen.x, y1 = seg.p1.screen.y + 0.6, w1 = seg.p1.screen.w;
        const x2 = seg.p2.screen.x, y2 = seg.p2.screen.y - 0.4, w2 = seg.p2.screen.w;

        // Terrain / Grass / Animated Ocean & Bay Water band (strictly above yBot so ZERO bleed!)
        if (bandH > 0) {
          ctx.fillStyle = seg.color.grass;
          ctx.fillRect(0, yTop, W, bandH);
          // Subtle distance terrain shading for natural depth
          if (n < 70) {
            ctx.fillStyle = seg.index % 2 === 0 ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.025)";
            ctx.fillRect(0, yTop, W, bandH);
          }

          // Animated Ocean / River / Bay Water with Shoreline Surf & Sun-Path Shimmer!
          if (seg.waterSide !== 0) {
            const shEdgeL = Math.max(0, x1 - w1 * 1.25);
            const shEdgeR = Math.min(W, x1 + w1 * 1.25);
            const wavePhase = Math.sin(seg.index * 0.65 - this.time * 4.2);
            const isNightWater = !!cfg.citySkyline;

            if (seg.waterSide === -1 || seg.waterSide === 2) {
              ctx.fillStyle = cfg.waterColor || "#155494";
              ctx.fillRect(0, yTop, shEdgeL, bandH);
              // Subtle alternating deep-ocean wave troughs
              if (wavePhase > 0.15) {
                ctx.fillStyle = isNightWater ? "rgba(56, 189, 248, 0.08)" : "rgba(125, 211, 252, 0.14)";
                ctx.fillRect(0, yTop, shEdgeL * 0.92, Math.max(1, bandH * 0.5));
              }
              // Rolling white shoreline surf foam & wet-sand verge (when not under high bridge)
              if (!seg.isBridge && shEdgeL > 4) {
                const surfOsc = (Math.sin(seg.index * 0.35 - this.time * 3.1) * 0.5 + 0.5) * w1 * 0.08;
                const foamW = Math.max(2, w1 * 0.065);
                ctx.fillStyle = "rgba(240, 249, 255, 0.72)";
                ctx.fillRect(Math.max(0, shEdgeL - foamW - surfOsc), yTop, foamW, bandH);
              }
            }
            if (seg.waterSide === 1 || seg.waterSide === 2) {
              ctx.fillStyle = cfg.waterColor || "#155494";
              ctx.fillRect(shEdgeR, yTop, W - shEdgeR, bandH);
              if (wavePhase < -0.15) {
                ctx.fillStyle = isNightWater ? "rgba(56, 189, 248, 0.08)" : "rgba(125, 211, 252, 0.14)";
                ctx.fillRect(shEdgeR + (W - shEdgeR) * 0.08, yTop, (W - shEdgeR) * 0.92, Math.max(1, bandH * 0.5));
              }
              if (!seg.isBridge && shEdgeR < W - 4) {
                const surfOsc = (Math.cos(seg.index * 0.35 - this.time * 3.1) * 0.5 + 0.5) * w1 * 0.08;
                const foamW = Math.max(2, w1 * 0.065);
                ctx.fillStyle = "rgba(240, 249, 255, 0.72)";
                ctx.fillRect(shEdgeR + surfOsc, yTop, foamW, bandH);
              }
            }
          }
          // Lambert Hill-Slope Lighting via zero-alloc LUT!
          if (Math.abs(seg.shade) > 0.04) {
            const sIdx = Math.min(15, Math.floor(Math.abs(seg.shade) * 15));
            ctx.fillStyle = seg.shade > 0 ? SHADE_UP_LUT[sIdx] : SHADE_DN_LUT[sIdx];
            ctx.fillRect(0, yTop, W, bandH);
          }
        }

        // Soft Feathered Outer Gravel Transition Strip (near LOD) + Graded Highway Shoulders
        const sh1 = w1 * 0.22;
        const sh2 = w2 * 0.22;
        if (n < 52 && bandH > 1) {
          const vg1 = w1 * 0.30;
          const vg2 = w2 * 0.30;
          drawQuad(ctx, x1 - w1 - vg1, y1, x1 - w1 - sh1, y1, x2 - w2 - sh2, y2, x2 - w2 - vg2, y2, "rgba(25,22,18,0.16)");
          drawQuad(ctx, x1 + w1 + sh1, y1, x1 + w1 + vg1, y1, x2 + w2 + vg2, y2, x2 + w2 + sh2, y2, "rgba(25,22,18,0.16)");
        }
        drawQuad(ctx, x1 - w1 - sh1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - sh2, y2, seg.color.shoulder);
        drawQuad(ctx, x1 + w1, y1, x1 + w1 + sh1, y1, x2 + w2 + sh2, y2, x2 + w2, y2, seg.color.shoulder);

        // Red/White Apex Rumble Curbs on sharp curves
        if (seg.color.curb) {
          const cw1 = w1 * 0.065;
          const cw2 = w2 * 0.065;
          drawQuad(ctx, x1 - w1 - cw1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - cw2, y2, seg.color.curb);
          drawQuad(ctx, x1 + w1, y1, x1 + w1 + cw1, y1, x2 + w2 + cw2, y2, x2 + w2, y2, seg.color.curb);
        }

        // Solid Seamless Highway Asphalt
        drawQuad(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, seg.color.road);

        // Fresnel Sun / Sunset / Neon Specular Glint Strip (mid-distance LOD)
        if (!seg.isFinish && n > 6 && n < 64 && bandH > 1) {
          drawQuad(ctx, x1 - w1 * 0.34, y1, x1 + w1 * 0.34, y1, x2 + w2 * 0.34, y2, x2 - w2 * 0.34, y2, sheenStatic);
        }

        // Subtle hill-slope lighting on the road surface via zero-alloc LUT!
        if (Math.abs(seg.shade) > 0.05 && bandH > 1) {
          const rIdx = Math.min(15, Math.floor(Math.abs(seg.shade) * 15));
          drawQuad(
            ctx,
            x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2,
            seg.shade > 0 ? ROAD_UP_LUT[rIdx] : ROAD_DN_LUT[rIdx]
          );
        }

        // Persistent Rubber Tire Skidmarks on Asphalt!
        if (seg.skidX !== undefined && !seg.isFinish && n < 65) {
          const sk1 = x1 + w1 * seg.skidX;
          const sk2 = x2 + w2 * seg.skidX;
          const kw1 = Math.max(1.2, w1 * 0.022);
          const kw2 = Math.max(0.6, w2 * 0.022);
          drawQuad(ctx, sk1 - kw1, y1, sk1 + kw1, y1, sk2 + kw2, y2, sk2 - kw2, y2, "rgba(8,9,12,0.58)");
        }

        // Subtle Darker Tire-Track Wear Grooves (near LOD only)
        if (!seg.isFinish) {
          if (n < 46 && bandH > 1.5) {
            const tw1 = w1 * 0.16;
            const tw2 = w2 * 0.16;
            drawQuad(ctx, x1 - w1 * 0.5 - tw1, y1, x1 - w1 * 0.5 + tw1, y1, x2 - w2 * 0.5 + tw2, y2, x2 - w2 * 0.5 - tw2, y2, "rgba(0,0,0,0.10)");
            drawQuad(ctx, x1 + w1 * 0.5 - tw1, y1, x1 + w1 * 0.5 + tw1, y1, x2 + w2 * 0.5 + tw2, y2, x2 + w2 * 0.5 - tw2, y2, "rgba(0,0,0,0.10)");
          }

          // White Highway Edge Fog Lines
          const e1 = Math.max(1, w1 * 0.02);
          const e2 = Math.max(0.6, w2 * 0.02);
          drawQuad(ctx, x1 - w1 + e1, y1, x1 - w1 + e1 * 2.3, y1, x2 - w2 + e2 * 2.3, y2, x2 - w2 + e2, y2, seg.color.edge);
          drawQuad(ctx, x1 + w1 - e1 * 2.3, y1, x1 + w1 - e1, y1, x2 + w2 - e2, y2, x2 + w2 - e2 * 2.3, y2, seg.color.edge);

          // Double-Yellow Highway Center Divider
          const c1 = Math.max(1, w1 * 0.015);
          const c2 = Math.max(0.5, w2 * 0.015);
          if (seg.color.centerSolid) {
            drawQuad(ctx, x1 - c1 * 2.1, y1, x1 - c1 * 0.55, y1, x2 - c2 * 0.55, y2, x2 - c2 * 2.1, y2, seg.color.centerSolid);
            drawQuad(ctx, x1 + c1 * 0.55, y1, x1 + c1 * 2.1, y1, x2 + c2 * 2.1, y2, x2 + c2 * 0.55, y2, seg.color.centerSolid);
          } else if (seg.color.centerDash) {
            drawQuad(ctx, x1 - c1, y1, x1 + c1, y1, x2 + c2, y2, x2 - c2, y2, seg.color.centerDash);
          }

          // Subtle Outer Passing Dashes
          if (seg.color.laneDash && n < 75) {
            const lx1a = x1 - w1 * 0.5, lx2a = x2 - w2 * 0.5;
            const lx1b = x1 + w1 * 0.5, lx2b = x2 + w2 * 0.5;
            drawQuad(ctx, lx1a - c1 * 0.7, y1, lx1a + c1 * 0.7, y1, lx2a + c2 * 0.7, y2, lx2a - c2 * 0.7, y2, seg.color.laneDash);
            drawQuad(ctx, lx1b - c1 * 0.7, y1, lx1b + c1 * 0.7, y1, lx2b + c2 * 0.7, y2, lx2b - c2 * 0.7, y2, seg.color.laneDash);
          }

          // Town Crosswalk Zebra Stripes
          if (seg.isCrosswalk && bandH > 1) {
            for (let cw = -0.82; cw <= 0.82; cw += 0.24) {
              drawQuad(ctx, x1 + w1 * (cw - 0.06), y1, x1 + w1 * (cw + 0.06), y1, x2 + w2 * (cw + 0.06), y2, x2 + w2 * (cw - 0.06), y2, "rgba(248,250,252,0.88)");
            }
          }

          // Glowing Night Cat's-Eye Lane Reflectors
          if (seg.reflectors && seg.index % 4 === 0 && n < 68 && bandH > 1) {
            const ry = (y1 + y2) * 0.5;
            const rw = Math.max(1.5, w1 * 0.012);
            const rh = Math.max(1.5, bandH * 0.4);
            const mx = (x1 + x2) * 0.5;
            const mw = (w1 + w2) * 0.25;
            ctx.fillStyle = "#fde047";
            ctx.fillRect(mx - rw, ry - 1, rw * 2, rh);
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(mx - mw - rw * 0.7, ry - 1, rw * 1.4, rh);
            ctx.fillRect(mx + mw - rw * 0.7, ry - 1, rw * 1.4, rh);
          }

          // Weathered Asphalt Tar Cracks (near LOD only)
          if (seg.hasCrack && n < 45 && bandH > 1.5) {
            ctx.strokeStyle = "rgba(12,13,18,0.35)";
            ctx.lineWidth = Math.max(1, w1 * 0.008);
            ctx.beginPath();
            ctx.moveTo(x1 - w1 * 0.78, y1);
            ctx.lineTo(x2 + w2 * 0.65, y2);
            ctx.stroke();
          }

          // Iridescent Oil Slick Puddle Hazard
          if (seg.oilSlickX !== null && bandH > 1) {
            const ox = (x1 + x2) * 0.5 + ((w1 + w2) * 0.5) * seg.oilSlickX;
            const oy = (y1 + y2) * 0.5;
            const ow = ((w1 + w2) * 0.5) * 0.22;
            const oh = Math.max(2, (y1 - y2) * 0.8);
            ctx.fillStyle = "rgba(10,12,22,0.85)";
            ctx.beginPath();
            ctx.ellipse(ox, oy, ow, oh, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(168,85,247,0.55)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }

        // Smooth Atmospheric Distance Haze on Far Segments via zero-alloc LUT!
        if (n > fogStart && bandH > 0) {
          const fIdx = Math.min(15, Math.floor(((n - fogStart) / (drawDistance - fogStart)) * 15));
          ctx.fillStyle = this._fogLut[fIdx];
          ctx.fillRect(0, yTop, W, bandH);
        }

        maxy = seg.p2.screen.y;
        visibleSegs.push(seg);
      }

      // 3. Bucket & Sort Dynamic Entities (Cars & Rival Bikers)
      const entityBuckets = new Map();
      const addBucket = (segIdx, item) => {
        if (!entityBuckets.has(segIdx)) entityBuckets.set(segIdx, []);
        entityBuckets.get(segIdx).push(item);
      };

      for (const car of this.cars) {
        const sIdx = ((Math.floor(car.z / segLen) % totalSegs) + totalSegs) % totalSegs;
        const rel = (sIdx - baseIndex + totalSegs) % totalSegs;
        if (rel >= 0 && rel < drawDistance) {
          addBucket(sIdx, { kind: "car", z: car.z, pct: (car.z % segLen) / segLen, obj: car });
        }
      }
      for (const other of this.racers) {
        if (other === player) continue;
        const sIdx = ((Math.floor(other.z / segLen) % totalSegs) + totalSegs) % totalSegs;
        const rel = (sIdx - baseIndex + totalSegs) % totalSegs;
        if (rel >= 0 && rel < drawDistance) {
          addBucket(sIdx, { kind: "biker", z: other.z, pct: (other.z % segLen) / segLen, obj: other });
        }
      }

      // 4. Back-to-Front Painter's Pass (Zero-waste clip culling: skips empty segments & avoids GPU clip flushes!)
      for (let i = visibleSegs.length - 1; i >= 0; i--) {
        const seg = visibleSegs[i];
        const items = entityBuckets.get(seg.index);
        if (
          seg.props.length === 0 &&
          !items &&
          seg.guardrailSide === 0 &&
          seg.wallSide === 0 &&
          seg.fenceSide === 0 &&
          !seg.isBridge &&
          !seg.hasPowerLine
        ) {
          continue;
        }
        const s1 = seg.p1.screen;
        const s2 = seg.p2.screen;
        const propScale = s1.scale * viewH * SPRITE_SCALE_MULT * 1.78;
        const propScale2 = s2.scale * viewH * SPRITE_SCALE_MULT * 1.78;
        const needClip = seg.clip < viewH - 1;

        if (needClip) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W, seg.clip);
          ctx.clip();
        }

        // Continuous Steel Highway Guardrail along sharp curves!
        if (seg.guardrailSide !== 0) {
          const gs = seg.guardrailSide;
          const gx1 = s1.x + s1.w * (gs * 1.16);
          const gx2 = s2.x + s2.w * (gs * 1.16);
          const gh1 = 44 * propScale;
          const gh2 = 44 * propScale2;
          const railH1 = 18 * propScale;
          const railH2 = 18 * propScale2;
          // Galvanized W-beam steel rail
          drawQuad(ctx, gx1, s1.y - gh1, gx1, s1.y - gh1 + railH1, gx2, s2.y - gh2 + railH2, gx2, s2.y - gh2, "#cbd5e1");
          drawQuad(ctx, gx1, s1.y - gh1 + railH1 * 0.45, gx1, s1.y - gh1 + railH1 * 0.65, gx2, s2.y - gh2 + railH2 * 0.65, gx2, s2.y - gh2 + railH2 * 0.45, "#64748b");
          // Support post every 2 segments
          if (seg.index % 2 === 0 && gh1 > 3) {
            const pw = Math.max(1.5, 6 * propScale);
            ctx.fillStyle = "#475569";
            ctx.fillRect(gx1 - pw / 2, s1.y - gh1, pw, gh1);
          }
        }

        // Roadside Cliff / Granite Canyon Walls & Concrete Jersey Barriers!
        if (seg.wallSide !== 0) {
          const sides = seg.wallSide === 2 ? [-1, 1] : [seg.wallSide];
          for (const ws of sides) {
            const wx1 = s1.x + s1.w * (ws * 1.24);
            const wx2 = s2.x + s2.w * (ws * 1.24);
            if (seg.wallType === "jersey") {
              const jh1 = 46 * propScale;
              const jh2 = 46 * propScale2;
              const jcol = seg.index % 2 === 0 ? "#64748b" : "#788598";
              drawQuad(ctx, wx1, s1.y, wx1, s1.y - jh1, wx2, s2.y - jh2, wx2, s2.y, jcol);
              drawQuad(ctx, wx1, s1.y - jh1, wx1 + ws * 10 * propScale, s1.y - jh1, wx2 + ws * 10 * propScale2, s2.y - jh2, wx2, s2.y - jh2, "#94a3b8");
            } else {
              const ch1 = (seg.wallType === "granite" ? 310 : 250) * propScale;
              const ch2 = (seg.wallType === "granite" ? 310 : 250) * propScale2;
              const baseCol = seg.wallType === "granite"
                ? (seg.index % 2 === 0 ? "#4b5563" : "#3f4754")
                : (seg.index % 2 === 0 ? "#7c5c3e" : "#6b4e33");
              const topCol = seg.wallType === "granite" ? "#6b7280" : "#9a7652";
              const outX1 = ws > 0 ? W : 0;
              const outX2 = ws > 0 ? W : 0;
              drawQuad(ctx, wx1, s1.y, outX1, s1.y - ch1 * 0.85, outX2, s2.y - ch2 * 0.85, wx2, s2.y, baseCol);
              drawQuad(ctx, wx1, s1.y - ch1 * 0.72, wx1, s1.y - ch1, wx2, s2.y - ch2, wx2, s2.y - ch2 * 0.72, topCol);
            }
          }
        }

        // Wooden Ranch / Vineyard Split-Rail Fences!
        if (seg.fenceSide !== 0 && propScale > 0.03) {
          const sides = seg.fenceSide === 2 ? [-1, 1] : [seg.fenceSide];
          for (const fs of sides) {
            const fx1 = s1.x + s1.w * (fs * 1.24);
            const fx2 = s2.x + s2.w * (fs * 1.24);
            const fh1 = 52 * propScale;
            const fh2 = 52 * propScale2;
            const rThick1 = Math.max(1, 7 * propScale);
            const rThick2 = Math.max(1, 7 * propScale2);
            drawQuad(ctx, fx1, s1.y - fh1 * 0.85, fx1, s1.y - fh1 * 0.85 + rThick1, fx2, s2.y - fh2 * 0.85 + rThick2, fx2, s2.y - fh2 * 0.85, "#92400e");
            drawQuad(ctx, fx1, s1.y - fh1 * 0.45, fx1, s1.y - fh1 * 0.45 + rThick1, fx2, s2.y - fh2 * 0.45 + rThick2, fx2, s2.y - fh2 * 0.45, "#78350f");
            if (seg.index % 3 === 0 && fh1 > 3) {
              const pw = Math.max(1.5, 7 * propScale);
              ctx.fillStyle = "#5c2d0c";
              ctx.fillRect(fx1 - pw / 2, s1.y - fh1, pw, fh1);
            }
          }
        }

        // Bridge Parapets & Overhead Steel Truss Beams!
        if (seg.isBridge) {
          for (const bs of [-1, 1]) {
            const bx1 = s1.x + s1.w * (bs * 1.18);
            const bx2 = s2.x + s2.w * (bs * 1.18);
            const bh1 = 62 * propScale;
            const bh2 = 62 * propScale2;
            const railCol = seg.bridgeStyle === "suspension" ? "#c2410c" : seg.bridgeStyle === "stone" ? "#9ca3af" : "#64748b";
            drawQuad(ctx, bx1, s1.y, bx1, s1.y - bh1, bx2, s2.y - bh2, bx2, s2.y, railCol);
            if (seg.bridgeStyle === "truss" && seg.index % 4 === 0 && bh1 > 4) {
              const pw = Math.max(2, 10 * propScale);
              const th = 220 * propScale;
              ctx.fillStyle = "#475569";
              ctx.fillRect(bx1 - pw / 2, s1.y - th, pw, th);
            }
          }
          if (seg.bridgeStyle === "truss" && seg.index % 8 === 0 && propScale > 0.04) {
            const lx = s1.x - s1.w * 1.18;
            const rx = s1.x + s1.w * 1.18;
            const th = 220 * propScale;
            ctx.fillStyle = "#334155";
            ctx.fillRect(lx, s1.y - th, rx - lx, Math.max(2, 14 * propScale));
          }
        }

        // Continuous Overhead Telephone Power Lines along right shoulder!
        if (seg.hasPowerLine && propScale > 0.04) {
          const px1 = s1.x + s1.w * 1.38;
          const px2 = s2.x + s2.w * 1.38;
          const py1 = s1.y - 314 * propScale;
          const py2 = s2.y - 314 * propScale2;
          ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
          ctx.lineWidth = Math.max(0.8, 1.8 * propScale);
          ctx.beginPath();
          ctx.moveTo(px1 - 38 * propScale, py1);
          ctx.lineTo(px2 - 38 * propScale2, py2);
          ctx.moveTo(px1 + 38 * propScale, py1);
          ctx.lineTo(px2 + 38 * propScale2, py2);
          ctx.stroke();
        }

        for (const prop of seg.props) {
          const px = s1.x + s1.w * prop.offset;
          global.RoadSprites.drawProp(ctx, px, s1.y, propScale, prop, s1.w);
        }

        if (items) {
          items.sort((a, b) => b.z - a.z);
          for (const item of items) {
            const pct = item.pct;
            const ix = s1.x + (s2.x - s1.x) * pct;
            const iy = s1.y + (s2.y - s1.y) * pct;
            const iw = s1.w + (s2.w - s1.w) * pct;
            // Exact unified scale: matches playerSpriteScale 1:1 when z === player.z!
            const iscale = (s1.scale + (s2.scale - s1.scale) * pct) * viewH * SPRITE_SCALE_MULT;
            const obj = item.obj;
            const px = ix + iw * obj.x;

            if (item.kind === "car") {
              global.RoadSprites.drawCar(ctx, px, iy, iscale, obj);
            } else {
              const dur = obj.attackType === "kick" ? 0.36 : 0.32;
              const atkProg = obj.attackTimer > 0 ? 1 - obj.attackTimer / dur : 0;
              global.RoadSprites.drawBiker(ctx, px, iy, iscale, {
                color: obj.color,
                accent: obj.accent,
                lean: obj.lean,
                braking: obj.input.brake > 0,
                airHeight: obj.airY,
                attackSide: obj.attackSide,
                attackType: obj.attackType,
                attackProgress: atkProg,
                weapon: obj.weapon,
                nitro: obj.nitroActive,
                crashed: obj.crashed,
                crashTime: obj.crashTimer,
                isCop: obj.isCop,
                label: obj.name,
                hp: obj.hp,
                flash: obj.flashTimer > 0,
                inStrikeRange: player.strikeTarget === obj,
                time: this.time,
              });
            }
          }
        }
        if (needClip) ctx.restore();
      }

      // 5. Local Player Motorcycle (Exact Same Scale Formula Evaluated at PLAYER_CAM_DIST!)
      const vib =
        !player.crashed && player.speed > 400 && player.airY <= 0
          ? Math.sin(this.time * (20 + (player.speed / player.maxSpeed) * 26)) *
            (Math.abs(player.x) > 1.05 ? 3.5 : 1.0)
          : 0;
      const playerSpriteScale = (cameraDepth / PLAYER_CAM_DIST) * viewH * SPRITE_SCALE_MULT;
      const dur = player.attackType === "kick" ? 0.36 : 0.32;
      const atkProg = player.attackTimer > 0 ? 1 - player.attackTimer / dur : 0;
      const blinkHide = player.invulnTimer > 0 && Math.floor(this.time * 16) % 2 === 0;

      if (!blinkHide) {
        if (cfg.citySkyline && !player.crashed) {
          ctx.save();
          const hGrad = ctx.createLinearGradient(W * 0.5, viewH * 0.85, W * 0.5, horizonY + 12);
          hGrad.addColorStop(0, "rgba(254, 249, 195, 0.24)");
          hGrad.addColorStop(0.55, "rgba(224, 242, 254, 0.09)");
          hGrad.addColorStop(1, "rgba(224, 242, 254, 0)");
          ctx.fillStyle = hGrad;
          ctx.beginPath();
          ctx.moveTo(W * 0.5 - 24 * playerSpriteScale, viewH * 0.85);
          ctx.lineTo(W * 0.5 + 24 * playerSpriteScale, viewH * 0.85);
          ctx.lineTo(W * 0.5 + W * 0.16 + player.lean * 60, horizonY + 12);
          ctx.lineTo(W * 0.5 - W * 0.16 + player.lean * 60, horizonY + 12);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        global.RoadSprites.drawBiker(ctx, W * 0.5, viewH * 0.96 + vib - player.suspY * 0.9, playerSpriteScale, {
          color: player.color,
          accent: player.accent,
          lean: player.lean,
          braking: player.input.brake > 0,
          airHeight: player.airY,
          attackSide: player.attackSide,
          attackType: player.attackType,
          attackProgress: atkProg,
          weapon: player.weapon,
          nitro: player.nitroActive,
          crashed: player.crashed,
          crashTime: player.crashTimer,
          isCop: false,
          label: null,
          hp: player.hp,
          flash: player.flashTimer > 0,
          time: this.time,
        });
      }

      // Screen Particles (Dust, Sparks, Smashed Sign Debris)
      for (const p of this.fx) {
        if (p.racerId !== player.id) continue;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.rx * W, p.ry * viewH, p.size, p.size);
      }

      // High-speed & Nitro peripheral motion streaks
      const speedRatioVis = player.speed / player.maxSpeed;
      if (player.nitroActive || speedRatioVis > 0.78) {
        const streakAlpha = player.nitroActive ? 0.45 : Math.min(0.24, (speedRatioVis - 0.78) * 0.75);
        ctx.strokeStyle = player.nitroActive
          ? `rgba(56, 189, 248, ${streakAlpha})`
          : `rgba(248, 250, 252, ${streakAlpha.toFixed(2)})`;
        ctx.lineWidth = player.nitroActive ? 2.2 : 1.5;
        const count = player.nitroActive ? 10 : 8;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + this.time * (player.nitroActive ? 3.5 : 2.2);
          ctx.beginPath();
          ctx.moveTo(W * 0.5 + Math.cos(ang) * W * 0.36, viewH * 0.5 + Math.sin(ang) * viewH * 0.36);
          ctx.lineTo(W * 0.5 + Math.cos(ang) * W * 0.65, viewH * 0.5 + Math.sin(ang) * viewH * 0.65);
          ctx.stroke();
        }
      }

      // 6. Iconic Original Road Rash Rear-View Mirrors + GPS Radar Minimap + GTA Scenic Zone Title!
      this._renderRearViewMirror(ctx, W, player);
      this._renderMinimap(ctx, W, viewH, player);

      if (player.zoneBannerTimer > 0 && player.zoneBannerText) {
        const zAlpha = Math.min(1, player.zoneBannerTimer / 0.6, (3.2 - player.zoneBannerTimer + 0.35) / 0.5);
        const compactZ = W < 700 || viewH < 320;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, zAlpha));
        const zFont = compactZ ? 11 : 14;
        ctx.font = `900 ${zFont}px system-ui, sans-serif`;
        const tw = ctx.measureText(player.zoneBannerText).width;
        const bw = tw + (compactZ ? 24 : 34);
        const bh = compactZ ? 26 : 34;
        const bx = W - bw - 12;
        const by = 10;
        ctx.fillStyle = "rgba(9, 13, 26, 0.78)";
        ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 6);
        else ctx.rect(bx, by, bw, bh);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fde047";
        ctx.fillRect(bx, by, 4, bh);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(player.zoneBannerText, bx + bw - (compactZ ? 9 : 13), by + bh * 0.52);
        ctx.restore();
      }

      // 7. Combat & Event Popups
      for (const pop of this.popups) {
        if (pop.racerId !== player.id) continue;
        const alpha = Math.min(1, pop.life / 0.25);
        const rise = (1 - pop.life / pop.maxLife) * 38;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${Math.round(Math.max(18, viewH * 0.075))}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 5;
        ctx.strokeText(pop.text, W * 0.5, viewH * 0.28 - rise);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, W * 0.5, viewH * 0.28 - rise);
        ctx.restore();
      }

      // 8. Spacious, Zero-Overlap Classic Cockpit Instrument Dashboard
      this._renderCockpitDash(ctx, 0, viewH, W, dashH, player);

      ctx.strokeStyle = player.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, W - 2, H - 2);

      ctx.restore();
    }

    _getMinimapBase(box, compact) {
      if (this._minimapCache.has(box)) return this._minimapCache.get(box);
      const pts = this.track.mapPoints;
      const c = document.createElement("canvas");
      c.width = box;
      c.height = box;
      const g = c.getContext("2d");
      const bgG = g.createLinearGradient(0, 0, 0, box);
      bgG.addColorStop(0, "rgba(12, 18, 34, 0.82)");
      bgG.addColorStop(1, "rgba(6, 9, 18, 0.88)");
      g.fillStyle = bgG;
      g.strokeStyle = "rgba(148, 163, 184, 0.52)";
      g.lineWidth = 1.5;
      g.beginPath();
      if (g.roundRect) g.roundRect(1, 1, box - 2, box - 2, 10);
      else g.rect(1, 1, box - 2, box - 2);
      g.fill();
      g.stroke();

      const cx = box * 0.5;
      const cy = box * 0.5;
      const rad = box * 0.37;

      g.strokeStyle = "rgba(148, 163, 184, 0.12)";
      g.lineWidth = 1;
      g.beginPath();
      g.arc(cx, cy, rad * 0.92, 0, Math.PI * 2);
      g.stroke();

      g.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = cx + pts[i].x * rad;
        const py = cy + pts[i].y * rad;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.strokeStyle = "rgba(2, 6, 23, 0.95)";
      g.lineWidth = compact ? 5.5 : 7.5;
      g.stroke();
      g.strokeStyle = "#cbd5e1";
      g.lineWidth = compact ? 2.2 : 3.0;
      g.stroke();

      const fIdx = Math.floor((this.track.finishZ / this.track.totalLength) * pts.length) % pts.length;
      const fp = pts[fIdx];
      g.fillStyle = "#fde047";
      g.fillRect(cx + fp.x * rad - 3, cy + fp.y * rad - 3, 6, 6);

      this._minimapCache.set(box, c);
      return c;
    }

    _renderMinimap(ctx, W, viewH, player) {
      const pts = this.track.mapPoints;
      if (!pts || pts.length < 4) return;
      const compact = W < 700 || viewH < 320;
      const box = compact ? 76 : 116;
      const x0 = 10;
      const y0 = 10;

      ctx.drawImage(this._getMinimapBase(box, compact), x0, y0);

      const cx = x0 + box * 0.5;
      const cy = y0 + box * 0.5;
      const rad = box * 0.37;

      // Rival & Cop radar blips
      for (const r of this.racers) {
        if (r === player) continue;
        const frac = (((r.z % this.track.totalLength) + this.track.totalLength) % this.track.totalLength) / this.track.totalLength;
        const idx = Math.floor(frac * pts.length) % pts.length;
        const pt = pts[idx];
        const rx = cx + pt.x * rad;
        const ry = cy + pt.y * rad;
        ctx.beginPath();
        if (r.isCop) {
          ctx.fillStyle = Math.floor(this.time * 10) % 2 === 0 ? "#ef4444" : "#38bdf8";
          ctx.arc(rx, ry, compact ? 2.8 : 3.6, 0, Math.PI * 2);
        } else if (r.isHuman) {
          ctx.fillStyle = r.color;
          ctx.arc(rx, ry, compact ? 3.2 : 4.0, 0, Math.PI * 2);
        } else {
          ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
          ctx.arc(rx, ry, compact ? 1.9 : 2.4, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      // Directional GTA-style Player Heading Chevron Arrow!
      const pFrac = (((player.z % this.track.totalLength) + this.track.totalLength) % this.track.totalLength) / this.track.totalLength;
      const pIdx = Math.floor(pFrac * pts.length) % pts.length;
      const nextPIdx = (pIdx + 2) % pts.length;
      const pp = pts[pIdx];
      const pn = pts[nextPIdx];
      const px = cx + pp.x * rad;
      const py = cy + pp.y * rad;
      const headAng = Math.atan2(pn.y - pp.y, pn.x - pp.x);
      const aSz = compact ? 5.2 : 6.8;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(headAng);
      ctx.beginPath();
      ctx.moveTo(aSz, 0);
      ctx.lineTo(-aSz * 0.75, -aSz * 0.68);
      ctx.lineTo(-aSz * 0.35, 0);
      ctx.lineTo(-aSz * 0.75, aSz * 0.68);
      ctx.closePath();
      ctx.fillStyle = player.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    }

    _renderRearViewMirror(ctx, W, player) {
      const mw = Math.min(164, W * 0.22);
      const mh = 36;
      const mx = W / 2 - mw / 2;
      const my = 10;

      ctx.save();
      ctx.fillStyle = "#111522";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(mx, my, mw, mh, 6);
      else ctx.rect(mx, my, mw, mh);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#1e293b";
      ctx.fillRect(mx + 2, my + 2, mw - 4, mh * 0.44);
      ctx.fillStyle = "#334155";
      ctx.fillRect(mx + 2, my + 2 + mh * 0.44, mw - 4, mh * 0.50);

      for (const other of this.racers) {
        if (other === player || other.crashed) continue;
        const behind = loopDeltaZ(player.z, other.z, this.track.totalLength);
        if (behind > 40 && behind < 2600) {
          const prox = 1 - behind / 2600;
          const relX = Math.max(-1, Math.min(1, (other.x - player.x) * 0.7));
          const bx = mx + mw * 0.5 + relX * (mw * 0.36);
          const by = my + mh * 0.55 + prox * (mh * 0.32);
          const sz = 3 + prox * 5;
          if (other.isCop) {
            ctx.fillStyle = Math.floor(this.time * 14) % 2 === 0 ? "#ef4444" : "#38bdf8";
          } else {
            ctx.fillStyle = other.color;
          }
          ctx.beginPath();
          ctx.arc(bx, by, sz, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // ==================== NEXT-GEN BRUSHED-CARBON SUPERBIKE INSTRUMENT CLUSTER ====================
    _renderCockpitDash(ctx, x0, y0, W, H, p) {
      ctx.save();
      ctx.translate(x0, y0);

      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, "#2b3040");
      bgGrad.addColorStop(0.10, "#151824");
      bgGrad.addColorStop(0.55, "#0d1018");
      bgGrad.addColorStop(1, "#06080d");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Brushed titanium top bevel rim
      const rimG = ctx.createLinearGradient(0, 0, W, 0);
      rimG.addColorStop(0, "#475569");
      rimG.addColorStop(0.5, "#94a3b8");
      rimG.addColorStop(1, "#475569");
      ctx.fillStyle = rimG;
      ctx.fillRect(0, 0, W, 2.5);

      const compact = W < 680 || H < 62;
      const pad = compact ? 10 : 18;

      // 1. LEFT POD (0% .. 32%): Rider Badge, Weapon, Segmented Armor/Health & Nitro
      ctx.fillStyle = p.color;
      ctx.fillRect(pad, 7, 5, H - 14);

      const fsTitle = compact ? 12 : 15;
      ctx.font = `900 ${fsTitle}px system-ui, sans-serif`;
      ctx.fillStyle = "#f8fafc";
      ctx.textAlign = "left";
      const wName = p.weapon === "chain" ? "⛓ CHAIN" : p.weapon === "club" ? "🏏 CLUB" : "👊 FISTS";
      ctx.fillText(`P${p.slot + 1} ${p.name} · ${wName}`, pad + 11, compact ? 19 : 24);

      const barW = Math.min(compact ? 150 : 225, W * 0.25);
      const barH = compact ? 7 : 10;
      const hpY = compact ? 25 : 33;

      ctx.fillStyle = "#05070c";
      ctx.fillRect(pad + 11, hpY, barW, barH);
      const hpW = barW * Math.max(0, p.hp / 100);
      ctx.fillStyle = p.hp > 50 ? "#22c55e" : p.hp > 25 ? "#eab308" : "#ef4444";
      ctx.fillRect(pad + 11, hpY, hpW, barH);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(pad + 11, hpY, hpW, Math.max(1.5, barH * 0.35));

      const nitY = hpY + barH + 5;
      ctx.fillStyle = "#05070c";
      ctx.fillRect(pad + 11, nitY, barW, barH - 1);
      const nitW = barW * Math.max(0, p.nitro / 100);
      ctx.fillStyle = p.nitroActive ? "#ffffff" : "#38bdf8";
      ctx.fillRect(pad + 11, nitY, nitW, barH - 1);
      ctx.fillStyle = "rgba(255,255,255,0.30)";
      ctx.fillRect(pad + 11, nitY, nitW, Math.max(1.5, (barH - 1) * 0.35));

      // 2. CENTER POD (34% .. 66%): Illuminated RPM Tachometer | Digital MPH & Gear | Speedometer
      const cx = W * 0.5;
      const speedRatio = Math.min(1.25, p.speed / p.maxSpeed);
      const { gear, rpm } = this.audio.getGearAndRpm(speedRatio, p.airY > 8);
      const mph = Math.round((p.speed / p.maxSpeed) * 165);

      const dialR = Math.min(compact ? 19 : 26, H * 0.36);
      const dialOffset = compact ? 94 : 118;
      this._drawDial(ctx, cx - dialOffset, H * 0.56, dialR, rpm, "RPM", "#ef4444");
      this._drawDial(ctx, cx + dialOffset, H * 0.56, dialR, Math.min(1, mph / 180), "MPH", "#facc15");

      // Center Digital Speed + Gear + Miles Remaining
      ctx.textAlign = "center";
      ctx.fillStyle = p.nitroActive ? "#38bdf8" : "#fde047";
      ctx.font = `900 ${compact ? 20 : 27}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(`${mph}`, cx, compact ? 28 : 34);

      const remFrac = Math.max(0, 1 - p.totalDist / this.totalRaceDist);
      const totalMiles = (this.track.config.miles || 5.5) * this.totalLaps;
      const remMiles = (remFrac * totalMiles).toFixed(1);
      const curLap = Math.min(this.totalLaps, p.lap);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = `800 ${compact ? 10 : 12}px ui-monospace, monospace`;
      ctx.fillText(`G${gear} · L${curLap}/${this.totalLaps} · ${remMiles} MI`, cx, compact ? 45 : 54);

      // 3. RIGHT POD (68% .. 100%): Race Position + Rival Lock-On Duel Meter
      const suffix = p.rank === 1 ? "ST" : p.rank === 2 ? "ND" : p.rank === 3 ? "RD" : "TH";
      ctx.textAlign = "right";
      ctx.fillStyle = p.rank === 1 ? "#fde047" : "#f8fafc";
      ctx.font = `900 ${compact ? 17 : 22}px system-ui, sans-serif`;
      ctx.fillText(`${p.rank}${suffix} / ${this.racers.length}`, W - pad, compact ? 21 : 27);

      const rival = p.nearestRival;
      if (rival && Math.abs(loopDeltaZ(rival.z, p.z, this.track.totalLength)) < 1300) {
        const rBarW = Math.min(compact ? 135 : 195, W * 0.23);
        const rX = W - pad - rBarW;
        const rY = compact ? 38 : 46;

        ctx.font = `800 ${compact ? 10 : 12}px system-ui, sans-serif`;
        ctx.fillStyle = p.strikeTarget === rival ? "#fde047" : rival.isCop ? "#60a5fa" : "#cbd5e1";
        ctx.fillText(
          p.strikeTarget === rival ? `⚔ HIT ${rival.name}!` : `VS ${rival.name}`,
          W - pad,
          rY - 4
        );

        ctx.fillStyle = "#05070c";
        ctx.fillRect(rX, rY, rBarW, barH);
        const rw = rBarW * Math.max(0, rival.hp / 100);
        ctx.fillStyle = rival.hp > 50 ? "#22c55e" : rival.hp > 25 ? "#eab308" : "#ef4444";
        ctx.fillRect(rX, rY, rw, barH);
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.fillRect(rX, rY, rw, Math.max(1.5, barH * 0.35));
      } else {
        ctx.font = `700 ${compact ? 10 : 12}px system-ui, sans-serif`;
        ctx.fillStyle = "#64748b";
        ctx.fillText("CLEAR ROAD", W - pad, compact ? 42 : 50);
      }

      ctx.restore();
    }

    _drawDial(ctx, x, y, r, frac, label, needleColor) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#05070d";
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
      ctx.fill();

      // Track ring
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, Math.PI * 0.82, Math.PI * 2.18);
      ctx.stroke();

      // Active illuminated progress arc!
      const clamped = Math.max(0, Math.min(1.05, frac));
      const endAng = Math.PI * 0.82 + clamped * (Math.PI * 1.36);
      ctx.strokeStyle = clamped > 0.85 ? "#ef4444" : needleColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, Math.PI * 0.82, endAng);
      ctx.stroke();

      // Redline danger zone tick
      ctx.strokeStyle = "rgba(239, 68, 68, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r - 3.5, Math.PI * 1.92, Math.PI * 2.18);
      ctx.stroke();

      // Glowing needle + center cap
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(endAng) * (r - 2), Math.sin(endAng) * (r - 2));
      ctx.stroke();
      ctx.fillStyle = needleColor;
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#cbd5e1";
      ctx.font = `800 ${Math.max(8, Math.round(r * 0.38))}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(label, 0, r * 0.68);
      ctx.restore();
    }

    _renderTrackerPanel(ctx, vp) {
      ctx.save();
      ctx.translate(vp.x, vp.y);
      ctx.fillStyle = "#0d101d";
      ctx.fillRect(0, 0, vp.w, vp.h);

      ctx.fillStyle = "#fde047";
      ctx.font = "900 21px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("LIVE HIGHWAY STANDINGS", 24, 36);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.fillText(`${this.track.config.name} · ${this.totalLaps} LAP${this.totalLaps > 1 ? "S" : ""}`, 24, 56);

      const sorted = [...this.racers].sort((a, b) => a.rank - b.rank).slice(0, 8);
      sorted.forEach((r, i) => {
        const y = 88 + i * 32;
        const pct = Math.min(100, Math.round((r.totalDist / this.totalRaceDist) * 100));
        ctx.fillStyle = r.isHuman ? "rgba(255,255,255,0.08)" : "transparent";
        ctx.fillRect(18, y - 19, vp.w - 36, 26);

        ctx.fillStyle = r.color;
        ctx.fillRect(22, y - 13, 8, 15);

        ctx.fillStyle = r.isHuman ? "#ffffff" : "#94a3b8";
        ctx.font = `${r.isHuman ? 900 : 700} 14px system-ui, sans-serif`;
        ctx.textAlign = "left";
        const badge = r.isCop ? " 🚓" : r.weapon === "chain" ? " ⛓" : r.weapon === "club" ? " 🏏" : "";
        ctx.fillText(`#${r.rank}  ${r.name}${badge}`, 38, y);

        const barX = 215;
        const barW = vp.w - barX - 72;
        ctx.fillStyle = "#1e2438";
        ctx.fillRect(barX, y - 9, barW, 7);
        ctx.fillStyle = r.color;
        ctx.fillRect(barX, y - 9, (barW * pct) / 100, 7);

        ctx.textAlign = "right";
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(`${pct}%`, vp.w - 24, y);
      });
      ctx.restore();
    }

    _renderCountdown(ctx) {
      const sec = Math.ceil(this.countdown);
      const label = sec > 0 ? String(sec) : "RASH!";
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(0, 0, this.width, this.height);

      const boxW = 240, boxH = 84;
      const bx = this.width / 2 - boxW / 2;
      const by = this.height * 0.24;
      ctx.fillStyle = "#11131c";
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 4;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      const lights = [
        { on: sec <= 3, c: "#ef4444" },
        { on: sec <= 2, c: "#f59e0b" },
        { on: sec <= 1, c: "#22c55e" },
      ];
      lights.forEach((lt, idx) => {
        ctx.fillStyle = lt.on ? lt.c : "#262936";
        ctx.beginPath();
        ctx.arc(bx + 46 + idx * 74, by + boxH / 2, 22, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.font = "900 135px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 12;
      ctx.strokeText(label, this.width / 2, this.height * 0.54);
      ctx.fillStyle = sec === 1 ? "#22c55e" : sec === 2 ? "#f59e0b" : "#ef4444";
      ctx.fillText(label, this.width / 2, this.height * 0.54);
      ctx.restore();
    }
  }

  function loopDeltaZ(zA, zB, trackLen) {
    let d = zA - zB;
    if (d > trackLen * 0.5) d -= trackLen;
    else if (d < -trackLen * 0.5) d += trackLen;
    return d;
  }

  function project(p, camX, camY, camZ, camDepth, width, projW, height, roadWidth, horizonY) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    const z = Math.max(1, p.camera.z);
    p.screen.scale = camDepth / z;
    p.screen.x = width / 2 + (p.screen.scale * p.camera.x * projW) / 2;
    p.screen.y = horizonY - (p.screen.scale * p.camera.y * height) / 2;
    p.screen.w = (p.screen.scale * roadWidth * projW) / 2;
  }

  function drawQuad(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  global.RoadRashEngine = RoadRashEngine;
})(window);
