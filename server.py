#!/usr/bin/env python3
"""
Road Rash TV - Zero-Dependency Local Wi-Fi Game Server
Serves the Android TV display, Mobile Web Controllers, and low-latency WebSockets
on a single port using only Python 3 standard library.
"""

import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import socket
import struct
import sys
import urllib.parse
from pathlib import Path

HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", "8080"))
PUBLIC_DIR = Path(__file__).parent / "public"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

PLAYER_COLORS = [
    {"name": "CRIMSON", "hex": "#e62e3d", "accent": "#ff9aa2"},
    {"name": "COBALT", "hex": "#1e88e5", "accent": "#90caf9"},
    {"name": "EMERALD", "hex": "#2ebd59", "accent": "#a5f2bc"},
    {"name": "AMBER", "hex": "#f59e0b", "accent": "#fde68a"},
]

DEFAULT_RIDER_NAMES = ["AXEL", "NATASHA", "SLATER", "RHONDA"]


def get_lan_ip() -> str:
    """Detect the machine's local Wi-Fi/LAN IP address."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    try:
        ip = socket.gethostbyname(socket.gethostname())
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    return "127.0.0.1"


class WebSocketConn:
    """Minimal RFC 6455 WebSocket connection over asyncio streams."""

    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.reader = reader
        self.writer = writer
        self.closed = False
        self._send_lock = asyncio.Lock()

        sock = writer.get_extra_info("socket")
        if sock is not None:
            try:
                sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            except Exception:
                pass

    async def send_text(self, text: str):
        if self.closed:
            return
        await self._send_frame(0x1, text.encode("utf-8"))

    async def send_json(self, obj: dict):
        await self.send_text(json.dumps(obj, separators=(",", ":")))

    async def _send_frame(self, opcode: int, payload: bytes):
        if self.closed:
            return
        length = len(payload)
        header = bytearray([0x80 | opcode])
        if length < 126:
            header.append(length)
        elif length < 65536:
            header.append(126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(127)
            header.extend(struct.pack("!Q", length))
        try:
            async with self._send_lock:
                self.writer.write(bytes(header) + payload)
                await self.writer.drain()
        except Exception:
            self.closed = True

    async def recv_text(self):
        """Read next text message, handling ping/pong/close/fragmentation."""
        fragments = []
        while not self.closed:
            try:
                hdr = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionResetError, OSError):
                self.closed = True
                return None

            b1, b2 = hdr[0], hdr[1]
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F

            try:
                if length == 126:
                    length = struct.unpack("!H", await self.reader.readexactly(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", await self.reader.readexactly(8))[0]

                if length > 2_000_000:
                    self.closed = True
                    return None

                mask_key = await self.reader.readexactly(4) if masked else None
                data = await self.reader.readexactly(length) if length > 0 else b""
            except (asyncio.IncompleteReadError, ConnectionResetError, OSError):
                self.closed = True
                return None

            if masked and mask_key:
                data = bytes(b ^ mask_key[i & 3] for i, b in enumerate(data))

            if opcode == 0x8:
                await self._send_frame(0x8, b"")
                self.closed = True
                return None
            elif opcode == 0x9:
                await self._send_frame(0xA, data)
                continue
            elif opcode == 0xA:
                continue
            elif opcode in (0x1, 0x0):
                fragments.append(data)
                if fin:
                    return b"".join(fragments).decode("utf-8", errors="replace")
        return None

    async def close(self):
        if not self.closed:
            self.closed = True
            try:
                self.writer.close()
                await self.writer.wait_closed()
            except Exception:
                pass


class GameHub:
    """Routes messages between the Android TV host(s) and up to 4 mobile controllers."""

    def __init__(self, lan_ip: str, port: int):
        self.lan_ip = lan_ip
        self.port = port
        self.tvs: set[WebSocketConn] = set()
        self.players: dict[int, dict] = {}
        self.client_slot_history: dict[str, int] = {}
        self.conn_to_slot: dict[WebSocketConn, int] = {}
        self.game_state = "lobby"
        self.selected_track = 0
        self.selected_laps = 2

    def public_players_list(self) -> list[dict]:
        res = []
        for slot in sorted(self.players.keys()):
            p = self.players[slot]
            res.append(
                {
                    "slot": slot,
                    "name": p["name"],
                    "color": p["color"],
                    "accent": p["accent"],
                    "ready": p["ready"],
                }
            )
        return res

    async def broadcast_tvs(self, msg: dict):
        dead = []
        for tv in list(self.tvs):
            if tv.closed:
                dead.append(tv)
            else:
                await tv.send_json(msg)
        for tv in dead:
            self.tvs.discard(tv)

    async def broadcast_players(self, msg: dict):
        for p in list(self.players.values()):
            ws = p["ws"]
            if not ws.closed:
                await ws.send_json(msg)

    async def sync_roster(self):
        roster = {
            "type": "roster",
            "players": self.public_players_list(),
            "gameState": self.game_state,
            "track": self.selected_track,
            "laps": self.selected_laps,
        }
        await self.broadcast_tvs(roster)
        await self.broadcast_players(roster)

    async def handle_tv(self, ws: WebSocketConn):
        self.tvs.add(ws)
        print(f"[TV] Connected ({len(self.tvs)} TV display(s) active)", flush=True)
        await ws.send_json(
            {
                "type": "tv_welcome",
                "ip": self.lan_ip,
                "port": self.port,
                "controllerUrl": f"http://{self.lan_ip}:{self.port}/controller",
                "players": self.public_players_list(),
                "gameState": self.game_state,
                "track": self.selected_track,
                "laps": self.selected_laps,
            }
        )
        try:
            while True:
                raw = await ws.recv_text()
                if raw is None:
                    break
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue

                mtype = msg.get("type")
                if mtype == "telemetry":
                    updates = msg.get("players", {})
                    for slot_str, pdata in updates.items():
                        slot = int(slot_str)
                        if slot in self.players:
                            pws = self.players[slot]["ws"]
                            if not pws.closed:
                                await pws.send_json({"type": "hud", **pdata})
                elif mtype == "haptic":
                    slot = msg.get("slot")
                    if slot in self.players:
                        pws = self.players[slot]["ws"]
                        if not pws.closed:
                            await pws.send_json(
                                {"type": "haptic", "pattern": msg.get("pattern", "hit")}
                            )
                elif mtype == "state_change":
                    self.game_state = msg.get("gameState", "lobby")
                    if "track" in msg:
                        self.selected_track = int(msg["track"])
                    if "laps" in msg:
                        self.selected_laps = max(1, min(5, int(msg["laps"])))
                    await self.broadcast_players(
                        {
                            "type": "state_change",
                            "gameState": self.game_state,
                            "track": self.selected_track,
                            "laps": self.selected_laps,
                        }
                    )
        finally:
            self.tvs.discard(ws)
            await ws.close()
            print(f"[TV] Disconnected ({len(self.tvs)} TV display(s) active)", flush=True)

    def _dedupe_name(self, desired: str, my_slot: int) -> str:
        existing = {
            p["name"] for s, p in self.players.items() if s != my_slot
        }
        if desired not in existing:
            return desired
        for suffix in range(2, 6):
            cand = f"{desired[:8]} {suffix}"
            if cand not in existing:
                return cand
        return f"RIDER {my_slot + 1}"

    async def handle_player(self, ws: WebSocketConn, params: dict):
        client_id = (params.get("cid") or "").strip()[:36]
        slot = None

        # Reclaim previous slot if reconnecting with same clientId
        if client_id and client_id in self.client_slot_history:
            prev_slot = self.client_slot_history[client_id]
            if prev_slot not in self.players:
                slot = prev_slot
            elif self.players[prev_slot].get("cid") == client_id:
                old_ws = self.players[prev_slot]["ws"]
                await old_ws.close()
                slot = prev_slot

        if slot is None:
            for i in range(4):
                if i not in self.players:
                    slot = i
                    break

        if slot is None:
            await ws.send_json(
                {"type": "error", "message": "Race is full (4/4 riders connected)."}
            )
            await ws.close()
            return

        if client_id:
            self.client_slot_history[client_id] = slot

        default_name = DEFAULT_RIDER_NAMES[slot % len(DEFAULT_RIDER_NAMES)]
        raw_name = (params.get("name") or default_name).strip().upper()[:10]
        if not raw_name:
            raw_name = default_name
        raw_name = self._dedupe_name(raw_name, slot)

        color_idx = slot
        if "colorIdx" in params:
            try:
                color_idx = int(params["colorIdx"]) % len(PLAYER_COLORS)
            except ValueError:
                color_idx = slot

        palette = PLAYER_COLORS[color_idx]
        self.players[slot] = {
            "ws": ws,
            "cid": client_id,
            "name": raw_name,
            "color": palette["hex"],
            "accent": palette["accent"],
            "ready": True,
        }
        self.conn_to_slot[ws] = slot
        print(f"[P{slot + 1}] {raw_name} joined", flush=True)

        await ws.send_json(
            {
                "type": "joined",
                "slot": slot,
                "name": raw_name,
                "color": palette["hex"],
                "accent": palette["accent"],
                "gameState": self.game_state,
                "track": self.selected_track,
                "laps": self.selected_laps,
                "isHost": slot == 0,
            }
        )
        await self.sync_roster()

        try:
            while True:
                raw = await ws.recv_text()
                if raw is None:
                    break
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue

                mtype = msg.get("type")
                if mtype == "input":
                    msg["slot"] = slot
                    await self.broadcast_tvs(msg)
                elif mtype == "ping":
                    await ws.send_json({"type": "pong", "t": msg.get("t", 0)})
                elif mtype == "update_profile":
                    p = self.players.get(slot)
                    if p:
                        new_name = str(msg.get("name", p["name"])).strip().upper()[:10]
                        if new_name:
                            p["name"] = self._dedupe_name(new_name, slot)
                        if "colorIdx" in msg:
                            c = PLAYER_COLORS[int(msg["colorIdx"]) % len(PLAYER_COLORS)]
                            p["color"] = c["hex"]
                            p["accent"] = c["accent"]
                        await self.sync_roster()
                elif mtype == "cmd":
                    action = msg.get("action")
                    if action == "track":
                        self.selected_track = int(msg.get("track", 0)) % 4
                        await self.broadcast_tvs(
                            {"type": "cmd", "action": "track", "track": self.selected_track}
                        )
                        await self.sync_roster()
                    elif action == "laps":
                        self.selected_laps = max(1, min(5, int(msg.get("laps", 2))))
                        await self.broadcast_tvs(
                            {"type": "cmd", "action": "laps", "laps": self.selected_laps}
                        )
                        await self.sync_roster()
                    elif action in ("start", "restart", "lobby"):
                        await self.broadcast_tvs(
                            {"type": "cmd", "action": action, "slot": slot}
                        )
        finally:
            if self.conn_to_slot.get(ws) == slot:
                del self.conn_to_slot[ws]
            if slot in self.players and self.players[slot]["ws"] is ws:
                name = self.players[slot]["name"]
                del self.players[slot]
                print(f"[P{slot + 1}] {name} disconnected", flush=True)
            await ws.close()
            await self.sync_roster()


def build_http_response(status: str, content_type: str, body: bytes) -> bytes:
    headers = [
        f"HTTP/1.1 {status}",
        f"Content-Type: {content_type}",
        f"Content-Length: {len(body)}",
        "Cache-Control: no-cache, no-store, must-revalidate",
        "Access-Control-Allow-Origin: *",
        "Connection: close",
        "",
        "",
    ]
    return "\r\n".join(headers).encode("utf-8") + body


async def handle_client(
    hub: GameHub, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
):
    try:
        request_line = await asyncio.wait_for(reader.readline(), timeout=10.0)
        if not request_line:
            writer.close()
            return

        parts = request_line.decode("utf-8", errors="replace").strip().split(" ")
        if len(parts) < 2:
            writer.close()
            return
        method, raw_target = parts[0], parts[1]

        headers = {}
        while True:
            line = await asyncio.wait_for(reader.readline(), timeout=10.0)
            if not line or line in (b"\r\n", b"\n"):
                break
            decoded = line.decode("utf-8", errors="replace").strip()
            if ":" in decoded:
                k, v = decoded.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        parsed = urllib.parse.urlparse(raw_target)
        path = parsed.path
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}

        if (
            path == "/ws"
            and headers.get("upgrade", "").lower() == "websocket"
            and "sec-websocket-key" in headers
        ):
            ws_key = headers["sec-websocket-key"]
            accept = base64.b64encode(
                hashlib.sha1((ws_key + WS_GUID).encode("utf-8")).digest()
            ).decode("utf-8")
            handshake = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
            )
            writer.write(handshake.encode("utf-8"))
            await writer.drain()

            ws = WebSocketConn(reader, writer)
            role = query.get("role", "player")
            if role == "tv":
                await hub.handle_tv(ws)
            else:
                await hub.handle_player(ws, query)
            return

        if path == "/api/info":
            info = {
                "ip": hub.lan_ip,
                "port": hub.port,
                "tvUrl": f"http://{hub.lan_ip}:{hub.port}/",
                "controllerUrl": f"http://{hub.lan_ip}:{hub.port}/controller",
                "players": hub.public_players_list(),
            }
            body = json.dumps(info).encode("utf-8")
            writer.write(build_http_response("200 OK", "application/json", body))
            await writer.drain()
            writer.close()
            return

        if path in ("/", "/tv"):
            rel_path = "index.html"
        elif path in ("/controller", "/play", "/join"):
            rel_path = "controller.html"
        else:
            rel_path = path.lstrip("/")

        file_path = (PUBLIC_DIR / rel_path).resolve()
        if not str(file_path).startswith(str(PUBLIC_DIR.resolve())) or not file_path.is_file():
            body = b"404 Not Found"
            writer.write(build_http_response("404 Not Found", "text/plain", body))
            await writer.drain()
            writer.close()
            return

        mime, _ = mimetypes.guess_type(str(file_path))
        if not mime:
            mime = "application/octet-stream"
        if mime.startswith("text/") or mime in ("application/javascript", "application/json"):
            mime += "; charset=utf-8"

        body = file_path.read_bytes()
        writer.write(build_http_response("200 OK", mime, body))
        await writer.drain()
        writer.close()
    except Exception:
        try:
            writer.close()
        except Exception:
            pass


async def main():
    lan_ip = get_lan_ip()
    hub = GameHub(lan_ip, PORT)
    server = await asyncio.start_server(
        lambda r, w: handle_client(hub, r, w), HOST, PORT
    )

    banner = f"""
╔══════════════════════════════════════════════════════════════╗
║              ROAD RASH TV  —  MULTIPLAYER SERVER             ║
╠══════════════════════════════════════════════════════════════╣
║  Android TV URL :  http://{lan_ip}:{PORT:<5}                      ║
║  Mobile URL     :  http://{lan_ip}:{PORT}/controller            ║
║  Local Test URL :  http://localhost:{PORT:<5}                    ║
╠══════════════════════════════════════════════════════════════╣
║  1. Open the Android TV URL on your TV browser (same Wi-Fi)  ║
║  2. Scan the QR code on the TV with up to 4 mobile phones    ║
║  3. Press START on any phone or TV remote to race!           ║
╚══════════════════════════════════════════════════════════════╝
"""
    print(banner, flush=True)

    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nServer stopped.")
