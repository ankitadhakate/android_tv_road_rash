/**
 * Road Rash TV — Authentic 90s Superbike, Police Siren & Overdriven Rock Audio Engine
 */
(function (global) {
  "use strict";

  const GEAR_THRESHOLDS = [0, 0.16, 0.32, 0.49, 0.67, 0.84, 1.35];

  class RetroAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.engineFilter = null;
      this.engineGain = null;
      this.sirenOsc = null;
      this.sirenGain = null;
      this.musicTimer = null;
      this.musicStep = 0;
      this.noiseBuffer = null;
      this.driveCurve = null;
      this.lastGear = 1;
    }

    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this._buildBuffers();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    _buildBuffers() {
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 1.2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Guitar/exhaust overdrive waveshaper curve
      const n = 256;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((3 + 14) * x * 20 * (Math.PI / 180)) / (Math.PI + 14 * Math.abs(x));
      }
      this.driveCurve = curve;
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) {
        this.stopEngine();
        this.stopMusic();
      }
      return this.muted;
    }

    startEngine() {
      if (this.muted || !this.ctx || this.engineOsc1) return;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const shaper = this.ctx.createWaveShaper();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc1.type = "sawtooth";
      osc2.type = "triangle";
      osc1.frequency.value = 52;
      osc2.frequency.value = 104;

      if (this.driveCurve) shaper.curve = this.driveCurve;
      filter.type = "lowpass";
      filter.frequency.value = 280;
      filter.Q.value = 2.4;
      gain.gain.value = 0.035;

      osc1.connect(shaper);
      osc2.connect(shaper);
      shaper.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = filter;
      this.engineGain = gain;

      // Police siren oscillator (silent until cop is close)
      const sOsc = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      sOsc.type = "triangle";
      sOsc.frequency.value = 650;
      sGain.gain.value = 0.0;
      sOsc.connect(sGain);
      sGain.connect(this.ctx.destination);
      sOsc.start();
      this.sirenOsc = sOsc;
      this.sirenGain = sGain;
    }

    getGearAndRpm(speedRatio, airborne) {
      let gear = 1;
      for (let g = 1; g < GEAR_THRESHOLDS.length; g++) {
        if (speedRatio >= GEAR_THRESHOLDS[g - 1]) gear = g;
      }
      gear = Math.min(6, gear);
      const lo = GEAR_THRESHOLDS[gear - 1];
      const hi = GEAR_THRESHOLDS[gear];
      let rpm = 0.28 + ((speedRatio - lo) / Math.max(0.1, hi - lo)) * 0.68;
      if (airborne) rpm = Math.min(1.05, rpm + 0.22);
      return { gear, rpm: Math.max(0.18, Math.min(1.05, rpm)) };
    }

    updateEngine(speedRatio, nitroActive, copProximity, airborne) {
      if (this.muted || !this.engineOsc1 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const { gear, rpm } = this.getGearAndRpm(speedRatio, airborne);

      const baseHz = 38 + gear * 9 + rpm * 108 + (nitroActive ? 32 : 0);
      this.engineOsc1.frequency.setTargetAtTime(baseHz, now, 0.035);
      this.engineOsc2.frequency.setTargetAtTime(baseHz * 1.98, now, 0.035);
      this.engineFilter.frequency.setTargetAtTime(
        190 + rpm * 540 + (nitroActive ? 380 : 0),
        now,
        0.04
      );
      this.engineGain.gain.setTargetAtTime(0.022 + speedRatio * 0.034, now, 0.06);
      this.lastGear = gear;

      // Police siren wail if cop is close (copProximity: 0..1)
      if (this.sirenOsc && this.sirenGain) {
        if (copProximity > 0.05) {
          const wail = 640 + Math.sin(now * 7.5) * 240;
          this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.04);
          this.sirenGain.gain.setTargetAtTime(copProximity * 0.038, now, 0.08);
        } else {
          this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
        }
      }
    }

    stopEngine() {
      for (const node of [this.engineOsc1, this.engineOsc2, this.sirenOsc]) {
        if (node) {
          try {
            node.stop();
            node.disconnect();
          } catch (_) {}
        }
      }
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.sirenOsc = null;
      this.sirenGain = null;
      this.engineGain = null;
    }

    startMusic() {
      if (this.muted || !this.ctx || this.musicTimer) return;
      // Gritty 90s Road Rash palm-muted power-chord riff (E5 - G5 - A5 - Bb5 - A5 - G5)
      const riff = [
        82.41, 82.41, 0, 82.41, 98.0, 82.41, 110.0, 116.54,
        110.0, 98.0, 82.41, 82.41, 123.47, 110.0, 98.0, 73.42,
      ];
      this.musicStep = 0;
      this.musicTimer = setInterval(() => {
        if (this.muted || !this.ctx || this.ctx.state !== "running") return;
        const root = riff[this.musicStep % riff.length];
        this.musicStep++;
        if (root <= 0) return;

        const now = this.ctx.currentTime;
        const osc1 = this.ctx.createOscillator();
        const osc5 = this.ctx.createOscillator(); // Fifth for power chord!
        const flt = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc1.type = "sawtooth";
        osc5.type = "square";
        osc1.frequency.setValueAtTime(root, now);
        osc5.frequency.setValueAtTime(root * 1.498, now);

        flt.type = "lowpass";
        flt.frequency.setValueAtTime(720, now);
        flt.frequency.exponentialRampToValueAtTime(240, now + 0.13);

        gain.gain.setValueAtTime(0.026, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

        osc1.connect(flt);
        osc5.connect(flt);
        flt.connect(gain);
        gain.connect(this.ctx.destination);

        osc1.start(now);
        osc5.start(now);
        osc1.stop(now + 0.15);
        osc5.stop(now + 0.15);
      }, 145);
    }

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    playBeep(high) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(high ? 880 : 440, now);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (high ? 0.36 : 0.18));
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + (high ? 0.37 : 0.19));
    }

    playAttack(weapon, connected) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;

      if (connected) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        if (weapon === "chain") {
          // Metallic chain whip clang
          osc.type = "square";
          osc.frequency.setValueAtTime(920, now);
          osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
          g.gain.setValueAtTime(0.18, now);
        } else if (weapon === "club") {
          // Hollow wooden bat/club crack
          osc.type = "triangle";
          osc.frequency.setValueAtTime(360, now);
          osc.frequency.exponentialRampToValueAtTime(75, now + 0.13);
          g.gain.setValueAtTime(0.26, now);
        } else if (weapon === "kick") {
          // Deep heavy boot impact
          osc.type = "sine";
          osc.frequency.setValueAtTime(150, now);
          osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
          g.gain.setValueAtTime(0.32, now);
        } else {
          // Fist punch thud
          osc.type = "triangle";
          osc.frequency.setValueAtTime(210, now);
          osc.frequency.exponentialRampToValueAtTime(48, now + 0.13);
          g.gain.setValueAtTime(0.24, now);
        }
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.19);
      }

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const flt = this.ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.setValueAtTime(
          weapon === "chain" ? 2400 : connected ? 1100 : 650,
          now
        );
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(connected ? 0.17 : 0.055, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + (connected ? 0.13 : 0.07));
        src.connect(flt);
        flt.connect(ng);
        ng.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.15);
      }
    }

    playScrape() {
      if (this.muted || !this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = "bandpass";
      flt.frequency.setValueAtTime(1900, now);
      flt.Q.value = 4.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.23);
    }

    playCrash() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const flt = this.ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(2200, now);
        flt.frequency.exponentialRampToValueAtTime(140, now + 0.55);
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.3, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
        src.connect(flt);
        flt.connect(ng);
        ng.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.6);
      }
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.4);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.43);
    }

    playNitro() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.26);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.31);
    }

    playFinish() {
      if (this.muted || !this.ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        const now = this.ctx.currentTime + idx * 0.11;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.1, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      });
    }
  }

  global.RetroAudio = RetroAudio;
})(window);
