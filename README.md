# 🏍️ Road Rash TV — Multiplayer Android TV + Mobile Controllers

Authentic 32-bit era 2.5D **Road Rash** split-screen multiplayer racing & combat for **Android TV**, where **1–4 players** connect from their mobile phones over Wi-Fi by scanning a QR code — **zero app installs** and **zero external dependencies**.

## Highlights
- **32-Bit Era Pre-Rendered Shaded Graphics**:
  - 7 true perspective motorcycle lean frames (including inside knee-drag posture), brake-light glow, dual exhaust nitro jets, crash skids, and the iconic **rider sprinting back to remount their bike**.
  - Detailed front & rear 90s highway traffic (sports coupes, sedans, pickups, 18-wheeler semis) and **Officer O'Connor** on a police patrol bike with strobes & siren wail.
  - Classic **Road Rash Bottom Cockpit Instrument Cluster** with analog RPM/MPH dials, 6-speed gear indicator, weapon badge, and **live Opponent Duel Stamina Meter**.
  - Smooth sub-segment 3D road & entity interpolation, hill-crest **airborne jumps**, atmospheric horizon fog, breakable curve signs, and double-yellow California highway markings.
- **Smooth Mobile Handlebar Controls (`/controller`)**:
  - **Continuous Analog Touch-Slider Steering** (slide smoothly for precision lane holding, or tap left/right) + optional **Tilt-to-Steer**.
  - **Auto-Aim Melee & Weapon Stealing**: Press **PUNCH** next to an armed rival (`CLUB` or `CHAIN`) while they swing or are weakened to **steal their weapon**!
  - **Heavy Side Kick**: Boot rival bikers sideways across lanes into oncoming traffic or roadside trees.
  - Automatic slot reconnection if a phone screen locks or refreshes.
- **4 California Courses**: *Pacific Coast (3.4 MI)*, *Sierra Nevada (3.8 MI)*, *Napa Valley (3.6 MI)*, and *Peninsula Night (4.0 MI)*.

---

## Quick Start

### 1. Start the Local Wi-Fi Server
```bash
./start.sh
```
*(Or `python3 server.py`.)*

### 2. Open on Android TV
Open your Android TV browser (**TV Bro**, **BrowseHere**, or **Chrome**) on the same Wi-Fi network and visit the `Android TV URL` printed in the terminal (e.g., `http://192.168.1.53:8080`). Refresh the page if it was already open.

### 3. Join from Mobile Phones
Scan the **QR Code** on the TV with 1–4 phones, pick your Rider & Livery, hold your phone in **landscape**, and tap **START RACE ON TV**!

---

## Desktop Keyboard Test Controls
Click **⌨️ SOLO KEYBOARD TEST** on the TV lobby screen:
- **◀ / ▶**: Smooth progressive lean steering
- **▼**: Brake (auto-throttle is active)
- **W / C**: Auto-aim Punch / Swing Weapon
- **S / V**: Auto-aim Heavy Side Kick
- **A / D** (or **Z / X**): Punch Left / Right
- **Space / Shift**: Nitro Boost
- **M**: Mute / Unmute Audio · **Esc**: Return to Lobby
