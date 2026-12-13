/**
 * Road Rash TV — Android TV Host Controller
 * Manages WebSocket connection, QR Lobby, Android TV D-Pad & Smooth Keyboard controls, and Race Loop.
 */
(function () {
  "use strict";

  const lobbyScreen = document.getElementById("lobby-screen");
  const raceScreen = document.getElementById("race-screen");
  const resultsScreen = document.getElementById("results-screen");

  const qrCanvas = document.getElementById("qr-canvas");
  const urlBox = document.getElementById("controller-url");
  const connPill = document.getElementById("conn-pill");
  const playerSlotsEl = document.getElementById("player-slots");
  const riderCountEl = document.getElementById("rider-count");
  const trackListEl = document.getElementById("track-list");

  const btnStart = document.getElementById("btn-start");
  const btnSolo = document.getElementById("btn-solo");
  const btnMute = document.getElementById("btn-mute");
  const btnRematch = document.getElementById("btn-rematch");
  const btnBackLobby = document.getElementById("btn-back-lobby");

  const winnerBanner = document.getElementById("winner-banner");
  const resultsBody = document.getElementById("results-body");
  const gameCanvas = document.getElementById("game-canvas");
  const lapsSelectorEl = document.getElementById("laps-selector");

  const audio = new window.RetroAudio();
  let ws = null;
  let gameState = "lobby";
  let selectedTrack = 0;
  let selectedLaps = 2;
  let connectedPlayers = [];
  let soloKeyboardMode = false;
  let lastFrameTime = 0;
  let rafId = null;

  const keys = {
    left: false,
    right: false,
    down: false,
    attack: false,
    kick: false,
    atkL: false,
    atkR: false,
    nitro: false,
  };
  let smoothKbSteer = 0;

  const engine = new window.RoadRashEngine(gameCanvas, audio, {
    onTelemetry(playersTelemetry) {
      sendWS({ type: "telemetry", players: playersTelemetry });
    },
    onHaptic(slot, pattern) {
      sendWS({ type: "haptic", slot, pattern });
    },
    onFinish(results) {
      showResults(results);
    },
  });

  function sendWS(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function showScreen(name) {
    gameState = name;
    lobbyScreen.classList.toggle("active", name === "lobby");
    raceScreen.classList.toggle("active", name === "racing");
    resultsScreen.classList.toggle("active", name === "results");
    sendWS({ type: "state_change", gameState: name, track: selectedTrack });
  }

  function renderQR(url) {
    urlBox.textContent = url;
    try {
      window.MiniQR.renderToCanvas(qrCanvas, url, { fg: "#0e0c1d", bg: "#ffffff", margin: 3 });
    } catch (e) {
      console.error("QR render error:", e);
    }
  }

  function renderSlots() {
    playerSlotsEl.innerHTML = "";
    const bySlot = new Map(connectedPlayers.map((p) => [p.slot, p]));
    for (let i = 0; i < 4; i++) {
      const p = bySlot.get(i);
      const box = document.createElement("div");
      box.className = "slot-box" + (p ? " joined" : "");
      if (p) box.style.borderColor = p.color;

      const num = document.createElement("div");
      num.className = "slot-num";
      num.textContent = `P${i + 1}`;
      if (p) num.style.background = p.color;

      const info = document.createElement("div");
      info.className = "slot-info";
      const nm = document.createElement("div");
      nm.className = "slot-name";
      nm.textContent = p ? p.name : "OPEN SLOT";
      if (!p) nm.style.color = "#5c6680";

      const st = document.createElement("div");
      st.className = "slot-status";
      st.textContent = p ? "● PHONE READY" : "Scan QR code to join";

      info.appendChild(nm);
      info.appendChild(st);
      box.appendChild(num);
      box.appendChild(info);
      playerSlotsEl.appendChild(box);
    }

    riderCountEl.textContent = `${connectedPlayers.length} / 4 READY`;
    btnStart.disabled = connectedPlayers.length === 0;
    btnStart.textContent =
      connectedPlayers.length > 0
        ? `🏁 START ${connectedPlayers.length}-PLAYER RACE`
        : "WAITING FOR PHONES...";
  }

  function renderLaps() {
    if (!lapsSelectorEl) return;
    lapsSelectorEl.querySelectorAll(".lap-pill").forEach((btn) => {
      btn.classList.toggle("selected", Number(btn.dataset.laps) === selectedLaps);
    });
  }

  function selectLaps(laps) {
    selectedLaps = Math.max(1, Math.min(5, Number(laps) || 2));
    renderLaps();
    renderTracks();
    sendWS({ type: "state_change", gameState, track: selectedTrack, laps: selectedLaps });
  }

  if (lapsSelectorEl) {
    lapsSelectorEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".lap-pill");
      if (!btn) return;
      audio.unlock();
      selectLaps(Number(btn.dataset.laps));
    });
  }

  const trackMapCache = new Map();
  function drawTrackMapAsync(cv, idx, isSelected) {
    const draw = (pts) => {
      if (!cv || !pts || pts.length < 4) return;
      const c = cv.getContext("2d");
      c.clearRect(0, 0, 46, 46);
      const cx = 23, cy = 23, rad = 17;
      c.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = cx + pts[i].x * rad;
        const py = cy + pts[i].y * rad;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.strokeStyle = isSelected ? "#fde047" : "#94a3b8";
      c.lineWidth = 2.4;
      c.stroke();
      c.fillStyle = "#ef4444";
      c.fillRect(cx + pts[0].x * rad - 2, cy + pts[0].y * rad - 2, 4, 4);
    };
    if (trackMapCache.has(idx)) {
      draw(trackMapCache.get(idx));
    } else {
      setTimeout(() => {
        const pts = window.RoadTracks.getTrackPreviewPoints(idx);
        trackMapCache.set(idx, pts);
        draw(pts);
      }, 20 + idx * 35);
    }
  }

  function renderTracks() {
    trackListEl.innerHTML = "";
    window.RoadTracks.TRACKS.forEach((tr, idx) => {
      const btn = document.createElement("button");
      btn.className = "track-btn" + (idx === selectedTrack ? " selected" : "");
      btn.style.display = "flex";
      btn.style.alignItems = "center";
      btn.style.justifyContent = "space-between";
      btn.style.gap = "10px";
      const totalMi = (tr.miles * selectedLaps).toFixed(1);
      btn.innerHTML = `<div><div class="track-title">${tr.name} <span style="color:#ffe066;font-size:0.82rem">· ${totalMi} MI</span></div><div class="track-sub">${tr.subtitle}</div></div><canvas width="46" height="46" style="flex:0 0 46px;border-radius:6px;background:rgba(6,10,20,0.65);border:1px solid rgba(148,163,184,0.28)"></canvas>`;
      const cv = btn.querySelector("canvas");
      drawTrackMapAsync(cv, idx, idx === selectedTrack);
      btn.addEventListener("click", () => {
        audio.unlock();
        selectTrack(idx);
      });
      trackListEl.appendChild(btn);
    });
  }

  function selectTrack(idx) {
    const n = window.RoadTracks.TRACKS.length;
    selectedTrack = ((idx % n) + n) % n;
    renderTracks();
    sendWS({ type: "state_change", gameState, track: selectedTrack, laps: selectedLaps });
  }

  function startRace(useSoloKeyboard) {
    audio.unlock();
    soloKeyboardMode = !!useSoloKeyboard;
    let roster = connectedPlayers;
    if (soloKeyboardMode) {
      roster = [{ slot: 0, name: "AXEL", color: "#e62e3d", accent: "#ff9aa2" }];
    }
    if (!roster.length) return;

    smoothKbSteer = 0;
    showScreen("racing");
    engine.startRace(selectedTrack, roster, selectedLaps);
    lastFrameTime = performance.now();
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  function returnToLobby() {
    engine.stop();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    soloKeyboardMode = false;
    showScreen("lobby");
    renderSlots();
  }

  function showResults(results) {
    const winner = results[0];
    winnerBanner.textContent = `🏆 ${winner.name} WINS!`;
    resultsBody.innerHTML = "";
    results.forEach((r) => {
      const tr = document.createElement("tr");
      if (r.isHuman) tr.className = "is-human";
      const timeStr =
        r.finishTime != null ? `${r.finishTime.toFixed(2)}s` : `${r.progress}%`;
      tr.innerHTML = `
        <td>#${r.rank}</td>
        <td><span class="rider-dot" style="background:${r.color}"></span>${r.name}${r.isHuman ? " ★" : ""}</td>
        <td>${timeStr}</td>
        <td>${r.kos}</td>
        <td>${r.topSpeedMph} MPH</td>
      `;
      resultsBody.appendChild(tr);
    });
    showScreen("results");
    btnRematch.focus();
  }

  function loop(now) {
    if (gameState !== "racing") {
      rafId = null;
      return;
    }
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (soloKeyboardMode) {
      const desired = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const rate = desired === 0 ? 11.0 : 6.5;
      smoothKbSteer += (desired - smoothKbSteer) * Math.min(1, rate * dt);
      if (Math.abs(smoothKbSteer) < 0.01 && desired === 0) smoothKbSteer = 0;

      engine.setPlayerInput(0, {
        steer: smoothKbSteer,
        gas: keys.down ? 0 : 1,
        brake: keys.down ? 1 : 0,
        attack: keys.attack ? 1 : 0,
        kick: keys.kick ? 1 : 0,
        attackLeft: keys.atkL ? 1 : 0,
        attackRight: keys.atkR ? 1 : 0,
        nitro: keys.nitro ? 1 : 0,
      });
    }

    engine.update(dt);
    engine.render();
    rafId = requestAnimationFrame(loop);
  }

  function connectWS() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws?role=tv`);

    ws.onopen = () => {
      connPill.textContent = "● SERVER ONLINE";
      connPill.className = "pill online";
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === "tv_welcome") {
        renderQR(msg.controllerUrl);
        connectedPlayers = msg.players || [];
        selectedTrack = msg.track || 0;
        if (typeof msg.laps === "number") selectedLaps = msg.laps;
        renderSlots();
        renderLaps();
        renderTracks();
      } else if (msg.type === "roster") {
        connectedPlayers = msg.players || [];
        if (typeof msg.track === "number") selectedTrack = msg.track;
        if (typeof msg.laps === "number") selectedLaps = msg.laps;
        renderSlots();
        renderLaps();
        renderTracks();
      } else if (msg.type === "input") {
        if (gameState === "racing" && !soloKeyboardMode) {
          engine.setPlayerInput(msg.slot, msg);
        }
      } else if (msg.type === "cmd") {
        audio.unlock();
        if (msg.action === "track") {
          selectedTrack = msg.track;
          renderTracks();
        } else if (msg.action === "laps") {
          selectedLaps = msg.laps;
          renderLaps();
          renderTracks();
        } else if (msg.action === "start" && gameState === "lobby") {
          startRace(false);
        } else if (msg.action === "restart" && (gameState === "results" || gameState === "racing")) {
          startRace(soloKeyboardMode);
        } else if (msg.action === "lobby") {
          returnToLobby();
        }
      }
    };

    ws.onclose = () => {
      connPill.textContent = "RECONNECTING...";
      connPill.className = "pill connecting";
      setTimeout(connectWS, 1500);
    };
  }

  btnStart.addEventListener("click", () => startRace(false));
  btnSolo.addEventListener("click", () => startRace(true));
  btnRematch.addEventListener("click", () => startRace(soloKeyboardMode));
  btnBackLobby.addEventListener("click", returnToLobby);
  btnMute.addEventListener("click", () => {
    audio.unlock();
    const muted = audio.toggleMute();
    btnMute.textContent = muted ? "🔇 MUTED" : "🔊 SOUND ON";
  });

  window.addEventListener("keydown", (e) => {
    audio.unlock();
    if (e.key === "m" || e.key === "M") {
      const muted = audio.toggleMute();
      btnMute.textContent = muted ? "🔇 MUTED" : "🔊 SOUND ON";
      return;
    }

    if (gameState === "lobby") {
      if (e.key === "ArrowLeft") selectTrack(selectedTrack - 1);
      else if (e.key === "ArrowRight") selectTrack(selectedTrack + 1);
      else if (e.key === "ArrowUp") selectLaps(selectedLaps + 1);
      else if (e.key === "ArrowDown") selectLaps(selectedLaps - 1);
      else if (e.key === "Enter") {
        if (connectedPlayers.length > 0) startRace(false);
        else startRace(true);
      }
      return;
    }

    if (gameState === "results") {
      if (e.key === "Enter") startRace(soloKeyboardMode);
      else if (e.key === "Escape" || e.key === "Backspace") returnToLobby();
      return;
    }

    if (e.key === "Escape") {
      returnToLobby();
      return;
    }
    if (e.key === "ArrowLeft") keys.left = true;
    if (e.key === "ArrowRight") keys.right = true;
    if (e.key === "ArrowDown") keys.down = true;
    if (e.key === "w" || e.key === "W" || e.key === "c" || e.key === "C") keys.attack = true;
    if (e.key === "s" || e.key === "S" || e.key === "v" || e.key === "V") keys.kick = true;
    if (e.key === "a" || e.key === "A" || e.key === "z" || e.key === "Z") keys.atkL = true;
    if (e.key === "d" || e.key === "D" || e.key === "x" || e.key === "X") keys.atkR = true;
    if (e.key === " " || e.key === "Shift") keys.nitro = true;
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft") keys.left = false;
    if (e.key === "ArrowRight") keys.right = false;
    if (e.key === "ArrowDown") keys.down = false;
    if (e.key === "w" || e.key === "W" || e.key === "c" || e.key === "C") keys.attack = false;
    if (e.key === "s" || e.key === "S" || e.key === "v" || e.key === "V") keys.kick = false;
    if (e.key === "a" || e.key === "A" || e.key === "z" || e.key === "Z") keys.atkL = false;
    if (e.key === "d" || e.key === "D" || e.key === "x" || e.key === "X") keys.atkR = false;
    if (e.key === " " || e.key === "Shift") keys.nitro = false;
  });

  renderSlots();
  renderTracks();
  connectWS();
})();
