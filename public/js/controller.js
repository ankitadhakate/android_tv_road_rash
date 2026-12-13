/**
 * Road Rash TV — Mobile Handlebar Web Controller (v3)
 * Supports 3 steering modes (Analog Slider / Smooth Progressive Buttons / Tilt),
 * configurable laps, auto-aim weapon/kick combat with in-range glow, haptics, and slot reclaim.
 */
(function () {
  "use strict";

  const DEFAULT_NAMES = ["AXEL", "NATASHA", "SLATER", "RHONDA", "VIPER", "IKIRA", "PEARL", "BOSE"];

  const joinView = document.getElementById("join-view");
  const lobbyView = document.getElementById("lobby-view");
  const padView = document.getElementById("pad-view");
  const resultsView = document.getElementById("results-view");

  const nameInput = document.getElementById("rider-name");
  const colorPicker = document.getElementById("color-picker");
  const btnJoin = document.getElementById("btn-join");
  const joinError = document.getElementById("join-error");

  const lobbyBadge = document.getElementById("lobby-badge");
  const phoneTracks = document.getElementById("phone-tracks");
  const phoneLaps = document.getElementById("phone-laps");
  const btnPhoneStart = document.getElementById("btn-phone-start");
  const btnPhoneRematch = document.getElementById("btn-phone-rematch");
  const btnPhoneLobby = document.getElementById("btn-phone-lobby");
  const phoneResultRank = document.getElementById("phone-result-rank");

  const hudTag = document.getElementById("hud-tag");
  const hudRank = document.getElementById("hud-rank");
  const hudLap = document.getElementById("hud-lap");
  const hudMph = document.getElementById("hud-mph");
  const hudWeapon = document.getElementById("hud-weapon");
  const barHp = document.getElementById("bar-hp");
  const barNitro = document.getElementById("bar-nitro");
  const btnAutoGas = document.getElementById("btn-autogas");
  const btnSteerMode = document.getElementById("btn-steer-mode");
  const btnGas = document.getElementById("btn-gas");

  const steerPad = document.getElementById("steer-pad");
  const steerButtons = document.getElementById("steer-buttons");
  const steerKnob = document.getElementById("steer-knob");
  const steerFill = document.getElementById("steer-fill");
  const steerLabel = document.getElementById("steer-label");
  const atkIco = document.getElementById("atk-ico");
  const atkLbl = document.getElementById("atk-lbl");

  const padButtons = Array.from(document.querySelectorAll(".pad-btn"));

  let clientId = "";
  try {
    clientId = sessionStorage.getItem("rr_cid") || "";
    if (!clientId) {
      clientId = "c_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      sessionStorage.setItem("rr_cid", clientId);
    }
  } catch (_) {
    clientId = "c_" + Math.random().toString(36).slice(2, 10);
  }

  let savedName = "";
  try {
    savedName = sessionStorage.getItem("rr_name") || "";
  } catch (_) {}
  nameInput.value = savedName || DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];

  let selectedColorIdx = Math.floor(Math.random() * 4);
  updateSwatchUI();

  let ws = null;
  let mySlot = null;
  let myColor = "#e62e3d";
  let myName = nameInput.value;
  let autoGas = true;
  let steerMode = "slider"; // slider | buttons | tilt
  try {
    const savedGas = localStorage.getItem("rr_autogas");
    if (savedGas === "0") autoGas = false;
    const savedMode = localStorage.getItem("rr_steermode");
    if (savedMode === "slider" || savedMode === "buttons") steerMode = savedMode;
  } catch (_) {}
  let lastRank = null;

  let analogSteer = 0;
  let steerAnchorOffset = 0;
  let steerTouchId = null;

  const pressed = {
    steerLeft: false,
    steerRight: false,
    gas: false,
    brake: false,
    attack: false,
    kick: false,
    nitro: false,
  };

  let lastSentPayload = "";
  let lastSteerSendAt = 0;

  function showView(viewEl) {
    [joinView, lobbyView, padView, resultsView].forEach((v) =>
      v.classList.toggle("active", v === viewEl)
    );
  }

  function updateSwatchUI() {
    colorPicker.querySelectorAll(".swatch").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.idx) === selectedColorIdx);
    });
  }

  colorPicker.addEventListener("click", (e) => {
    const sw = e.target.closest(".swatch");
    if (!sw) return;
    selectedColorIdx = Number(sw.dataset.idx);
    updateSwatchUI();
  });

  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator) {
        await navigator.wakeLock.request("screen");
      }
    } catch (_) {}
  }

  function vibrate(pattern) {
    if (!navigator.vibrate) return;
    try {
      if (pattern === "hit") navigator.vibrate(40);
      else if (pattern === "hurt") navigator.vibrate([35, 25, 55]);
      else if (pattern === "crash") navigator.vibrate([110, 35, 130]);
      else if (pattern === "nitro") navigator.vibrate(22);
      else if (pattern === "finish") navigator.vibrate([60, 40, 60, 40, 120]);
    } catch (_) {}
  }

  function sendWS(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function setSteerVisual(val) {
    analogSteer = Math.max(-1, Math.min(1, val));
    const pct = 50 + analogSteer * 44;
    steerKnob.style.left = `${pct}%`;
    if (analogSteer >= 0) {
      steerFill.style.left = "50%";
      steerFill.style.width = `${analogSteer * 44}%`;
    } else {
      steerFill.style.left = `${50 + analogSteer * 44}%`;
      steerFill.style.width = `${Math.abs(analogSteer) * 44}%`;
    }
  }

  function syncInput(forceButtonChange) {
    const now = performance.now();
    let steerVal = analogSteer;
    if (steerMode === "buttons") {
      steerVal = (pressed.steerRight ? 0.85 : 0) - (pressed.steerLeft ? 0.85 : 0);
    }

    const qSteer = Math.round(steerVal * 40) / 40;
    const gas = pressed.brake ? 0 : autoGas ? 1 : pressed.gas ? 1 : 0;
    const brake = pressed.brake ? 1 : 0;
    const attack = pressed.attack ? 1 : 0;
    const kick = pressed.kick ? 1 : 0;
    const nitro = pressed.nitro ? 1 : 0;

    const btnSig = `${gas}|${brake}|${attack}|${kick}|${nitro}`;
    const fullSig = `${qSteer}|${btnSig}`;

    if (!forceButtonChange) {
      if (fullSig === lastSentPayload) return;
      if (now - lastSteerSendAt < 24 && lastSentPayload.endsWith(`|${btnSig}`)) {
        return;
      }
    }

    lastSentPayload = fullSig;
    lastSteerSendAt = now;

    sendWS({
      type: "input",
      steer: qSteer,
      gas,
      brake,
      attack,
      kick,
      nitro,
    });
  }

  function updateWeaponUI(weapon) {
    if (weapon === "chain") {
      hudWeapon.textContent = "⛓ CHAIN";
      atkIco.textContent = "⛓";
      atkLbl.textContent = "WHIP CHAIN";
    } else if (weapon === "club") {
      hudWeapon.textContent = "🏏 CLUB";
      atkIco.textContent = "🏏";
      atkLbl.textContent = "SWING CLUB";
    } else {
      hudWeapon.textContent = "👊 FISTS";
      atkIco.textContent = "👊";
      atkLbl.textContent = "PUNCH";
    }
  }

  function setTrackHighlight(trackIdx) {
    phoneTracks.querySelectorAll(".track-pill").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.track) === trackIdx);
    });
  }

  function setLapsHighlight(laps) {
    if (!phoneLaps) return;
    phoneLaps.querySelectorAll(".lap-pill-m").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.laps) === laps);
    });
  }

  function connectAndJoin() {
    joinError.textContent = "";
    myName = (nameInput.value || "RIDER").trim().toUpperCase().slice(0, 10) || "RIDER";
    try {
      sessionStorage.setItem("rr_name", myName);
    } catch (_) {}
    requestWakeLock();

    const proto = location.protocol === "https:" ? "wss" : "ws";
    const qs = new URLSearchParams({
      role: "player",
      cid: clientId,
      name: myName,
      colorIdx: String(selectedColorIdx),
    });

    ws = new WebSocket(`${proto}://${location.host}/ws?${qs.toString()}`);

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === "error") {
        joinError.textContent = msg.message || "Unable to join race.";
        return;
      }

      if (msg.type === "joined") {
        mySlot = msg.slot;
        myColor = msg.color;
        myName = msg.name;

        lobbyBadge.textContent = `P${mySlot + 1} · ${myName}`;
        lobbyBadge.style.background = myColor;
        hudTag.textContent = `P${mySlot + 1}`;
        hudTag.style.background = myColor;

        setTrackHighlight(msg.track || 0);
        setLapsHighlight(msg.laps || 2);
        applyGameState(msg.gameState || "lobby");
        syncInput(true);
      } else if (msg.type === "roster") {
        if (typeof msg.track === "number") setTrackHighlight(msg.track);
        if (typeof msg.laps === "number") setLapsHighlight(msg.laps);
      } else if (msg.type === "state_change") {
        if (typeof msg.track === "number") setTrackHighlight(msg.track);
        if (typeof msg.laps === "number") setLapsHighlight(msg.laps);
        applyGameState(msg.gameState);
      } else if (msg.type === "hud") {
        const suffix =
          msg.rank === 1 ? "ST" : msg.rank === 2 ? "ND" : msg.rank === 3 ? "RD" : "TH";
        lastRank = `${msg.rank}${suffix}`;
        hudRank.textContent = lastRank;
        if (hudLap && msg.lap && msg.totalLaps) {
          hudLap.textContent = `L${msg.lap}/${msg.totalLaps}`;
        }
        hudMph.textContent = `${msg.mph} MPH`;
        barHp.style.width = `${Math.max(0, Math.min(100, msg.hp))}%`;
        barHp.style.background =
          msg.hp > 50 ? "#22c55e" : msg.hp > 25 ? "#eab308" : "#ef4444";
        barNitro.style.width = `${Math.max(0, Math.min(100, msg.nitro))}%`;
        if (msg.weapon) updateWeaponUI(msg.weapon);
        const btnAtk = document.getElementById("btn-attack");
        const btnKick = document.getElementById("btn-kick");
        if (btnAtk) btnAtk.classList.toggle("in-range", !!msg.inRange);
        if (btnKick) btnKick.classList.toggle("in-range", !!msg.inRange);
      } else if (msg.type === "haptic") {
        vibrate(msg.pattern);
      }
    };

    ws.onclose = () => {
      if (mySlot !== null) {
        // Seamless background auto-reconnect so Wi-Fi blips or wake-from-lock never kick players off their bike!
        if (hudTag) hudTag.textContent = `P${mySlot + 1} · RECONNECTING...`;
        setTimeout(() => {
          if (!ws || ws.readyState === WebSocket.CLOSED) {
            connectAndJoin();
          }
        }, 800);
      }
    };
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      requestWakeLock();
      if (mySlot !== null && (!ws || ws.readyState === WebSocket.CLOSED)) {
        connectAndJoin();
      }
    }
  });

  function applyGameState(state) {
    if (state === "racing") {
      showView(padView);
      setSteerVisual(0);
      updateWeaponUI("fist");
      syncInput(true);
    } else if (state === "results") {
      phoneResultRank.textContent = lastRank
        ? `YOU FINISHED ${lastRank}!`
        : "CHECK THE TV PODIUM!";
      showView(resultsView);
    } else {
      showView(lobbyView);
    }
  }

  // ===== LOBBY & HUD BUTTONS =====
  btnJoin.addEventListener("click", connectAndJoin);
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") connectAndJoin();
  });

  phoneTracks.addEventListener("click", (e) => {
    const pill = e.target.closest(".track-pill");
    if (!pill) return;
    const trackIdx = Number(pill.dataset.track);
    setTrackHighlight(trackIdx);
    sendWS({ type: "cmd", action: "track", track: trackIdx });
  });

  if (phoneLaps) {
    phoneLaps.addEventListener("click", (e) => {
      const pill = e.target.closest(".lap-pill-m");
      if (!pill) return;
      const laps = Number(pill.dataset.laps);
      setLapsHighlight(laps);
      sendWS({ type: "cmd", action: "laps", laps });
    });
  }

  btnPhoneStart.addEventListener("click", () => {
    vibrate("nitro");
    sendWS({ type: "cmd", action: "start" });
  });

  btnPhoneRematch.addEventListener("click", () => {
    vibrate("nitro");
    sendWS({ type: "cmd", action: "restart" });
  });

  btnPhoneLobby.addEventListener("click", () => {
    sendWS({ type: "cmd", action: "lobby" });
  });

  if (!autoGas) {
    btnAutoGas.textContent = "MANUAL";
    btnAutoGas.classList.remove("on");
    btnGas.classList.remove("hidden");
  }
  if (steerMode === "buttons") {
    btnSteerMode.textContent = "STEER: BUTTONS";
    steerPad.classList.add("hidden");
    steerButtons.classList.remove("hidden");
  }

  btnAutoGas.addEventListener("click", () => {
    autoGas = !autoGas;
    try { localStorage.setItem("rr_autogas", autoGas ? "1" : "0"); } catch (_) {}
    btnAutoGas.textContent = autoGas ? "AUTO-GAS" : "MANUAL";
    btnAutoGas.classList.toggle("on", autoGas);
    btnGas.classList.toggle("hidden", autoGas);
    syncInput(true);
  });

  // ===== 3-MODE STEERING SWITCHER (SLIDER -> BUTTONS -> TILT) =====
  btnSteerMode.addEventListener("click", async () => {
    if (steerMode === "slider") {
      steerMode = "buttons";
      btnSteerMode.textContent = "STEER: BUTTONS";
      steerPad.classList.add("hidden");
      steerButtons.classList.remove("hidden");
    } else if (steerMode === "buttons") {
      if (
        typeof DeviceOrientationEvent !== "undefined" &&
        typeof DeviceOrientationEvent.requestPermission === "function"
      ) {
        try {
          const perm = await DeviceOrientationEvent.requestPermission();
          if (perm !== "granted") {
            steerMode = "slider";
            btnSteerMode.textContent = "STEER: SLIDER";
            steerPad.classList.remove("hidden");
            steerButtons.classList.add("hidden");
            return;
          }
        } catch (_) {
          steerMode = "slider";
          btnSteerMode.textContent = "STEER: SLIDER";
          steerPad.classList.remove("hidden");
          steerButtons.classList.add("hidden");
          return;
        }
      }
      steerMode = "tilt";
      btnSteerMode.textContent = "STEER: TILT";
      steerPad.classList.remove("hidden");
      steerButtons.classList.add("hidden");
      steerLabel.textContent = "TILT PHONE TO STEER";
    } else {
      steerMode = "slider";
      btnSteerMode.textContent = "STEER: SLIDER";
      steerPad.classList.remove("hidden");
      steerButtons.classList.add("hidden");
      steerLabel.textContent = "SLIDE OR TAP TO STEER";
    }
    try { localStorage.setItem("rr_steermode", steerMode); } catch (_) {}
    setSteerVisual(0);
    pressed.steerLeft = false;
    pressed.steerRight = false;
    syncInput(true);
  });

  window.addEventListener("deviceorientation", (e) => {
    if (steerMode !== "tilt" || steerTouchId !== null) return;
    if (e.beta == null && e.gamma == null) return;
    const angle =
      (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let tiltDeg = 0;
    if (angle === 90) tiltDeg = e.beta || 0;
    else if (angle === -90 || angle === 270) tiltDeg = -(e.beta || 0);
    else tiltDeg = e.gamma || 0;

    if (Math.abs(tiltDeg) < 2.5) tiltDeg = 0;
    const norm = Math.max(-1, Math.min(1, tiltDeg / 26));
    setSteerVisual(norm);
    syncInput(false);
  });

  function rawNormFromClientX(clientX) {
    const rect = steerPad.getBoundingClientRect();
    if (rect.width <= 10) return 0;
    const center = rect.left + rect.width * 0.5;
    return (clientX - center) / (rect.width * 0.39);
  }

  function computeAnalogFromClientX(clientX) {
    const raw = rawNormFromClientX(clientX) - steerAnchorOffset;
    if (Math.abs(raw) < 0.05) return 0;
    const rescaled = (Math.abs(raw) - 0.05) / 0.85;
    return Math.sign(raw) * Math.min(1, rescaled);
  }

  function handlePadTouches(e) {
    if (e.target.closest(".toggle-chip")) return;
    e.preventDefault();

    const touches = e.touches;
    let foundSteerTouch = null;

    const nextActions = {
      steerLeft: false,
      steerRight: false,
      gas: false,
      brake: false,
      attack: false,
      kick: false,
      nitro: false,
    };

    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      if (steerMode !== "buttons" && steerTouchId !== null && t.identifier === steerTouchId) {
        foundSteerTouch = t;
        continue;
      }
      const el = document.elementFromPoint(t.clientX, t.clientY);
      if (!el) continue;

      if (steerMode !== "buttons" && steerTouchId === null && el.closest("#steer-pad")) {
        steerTouchId = t.identifier;
        const initRaw = rawNormFromClientX(t.clientX);
        steerAnchorOffset = Math.abs(initRaw) < 0.32 ? initRaw : 0;
        foundSteerTouch = t;
        continue;
      }

      const btn = el.closest(".pad-btn");
      if (btn && btn.dataset.key) {
        nextActions[btn.dataset.key] = true;
      }
    }

    if (steerMode !== "buttons") {
      if (foundSteerTouch) {
        steerPad.classList.add("active");
        setSteerVisual(computeAnalogFromClientX(foundSteerTouch.clientX));
      } else if (steerTouchId !== null) {
        steerTouchId = null;
        steerAnchorOffset = 0;
        steerPad.classList.remove("active");
        setSteerVisual(0);
      }
    }

    let buttonChanged = false;
    for (const k of Object.keys(nextActions)) {
      if (pressed[k] !== nextActions[k]) {
        pressed[k] = nextActions[k];
        buttonChanged = true;
      }
    }

    for (const btn of padButtons) {
      btn.classList.toggle("pressed", !!pressed[btn.dataset.key]);
    }

    syncInput(buttonChanged || foundSteerTouch === null);
  }

  padView.addEventListener("touchstart", handlePadTouches, { passive: false });
  padView.addEventListener("touchmove", handlePadTouches, { passive: false });
  padView.addEventListener("touchend", handlePadTouches, { passive: false });
  padView.addEventListener("touchcancel", handlePadTouches, { passive: false });

  // Desktop mouse testing support
  let mouseSteering = false;
  steerPad.addEventListener("mousedown", (e) => {
    if (steerMode === "buttons") return;
    mouseSteering = true;
    steerPad.classList.add("active");
    setSteerVisual(computeAnalogFromClientX(e.clientX));
    syncInput(true);
  });
  window.addEventListener("mousemove", (e) => {
    if (!mouseSteering) return;
    setSteerVisual(computeAnalogFromClientX(e.clientX));
    syncInput(false);
  });
  window.addEventListener("mouseup", () => {
    if (mouseSteering) {
      mouseSteering = false;
      steerPad.classList.remove("active");
      setSteerVisual(0);
      syncInput(true);
    }
  });

  padButtons.forEach((btn) => {
    const k = btn.dataset.key;
    btn.addEventListener("mousedown", () => {
      pressed[k] = true;
      btn.classList.add("pressed");
      syncInput(true);
    });
    const release = () => {
      if (pressed[k]) {
        pressed[k] = false;
        btn.classList.remove("pressed");
        syncInput(true);
      }
    };
    btn.addEventListener("mouseup", release);
    btn.addEventListener("mouseleave", release);
  });
})();
