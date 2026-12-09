// The duel server: rooms for two over WebSocket. Everything lives in memory;
// nothing is stored, and a restart ends the duels that were on.
//
//   npm install && npm start        (listens on 8787, or on PORT)
//
// Messages are JSON with a type `t`. A browser opens with "create" or "join"
// and gets "joined" (its seat's token, for coming back after a reload), then a
// "room" message on every change. See room.js for the rest.

import { createServer } from "node:http";
import { randomBytes, randomInt } from "node:crypto";
import { WebSocketServer } from "ws";
import { Room } from "./room.js";

const PORT = Number(process.env.PORT) || 8787;
// Sites allowed to play, comma separated. Empty (as on your own computer): any.
const ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
const MAX_ROOMS = 500;
const MAX_PER_IP = 12;
const EMPTY_FOR = 10 * 60e3; // nobody connected: the host may be off sending the link
const IDLE_FOR = 60 * 60e3; // connected, but nothing happening

const rooms = new Map(); // code -> Room
const sockets = new Map(); // code -> [socket of slot 0, socket of slot 1]
const perIp = new Map();

// No I, O, 0 or 1: codes get read out loud.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode() {
  for (;;) {
    const code = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
    if (!rooms.has(code)) return code;
  }
}

const tell = (ws, m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

function openRoom(settings) {
  const code = newCode();
  const seats = [null, null];
  const room = new Room({
    code, settings,
    send: (slot, m) => tell(seats[slot], m),
    onClose: () => { rooms.delete(code); sockets.delete(code); },
  });
  rooms.set(code, room);
  sockets.set(code, seats);
  return room;
}

// Seats a socket and tells it so before the room's own news reaches it.
function sit(ws, room, slot, token) {
  const seats = sockets.get(room.code);
  const old = seats[slot];
  if (old && old !== ws) { old.seat = null; tell(old, { t: "error", code: "replaced" }); old.close(); }
  seats[slot] = ws;
  ws.seat = { room, slot };
  tell(ws, { t: "joined", code: room.code, you: slot, token });
  room.share();
  room.shareChat(slot);
}

function unseat(ws, { onPurpose = false } = {}) {
  if (!ws.seat) return;
  const { room, slot } = ws.seat;
  ws.seat = null;
  const seats = sockets.get(room.code);
  if (seats?.[slot] === ws) seats[slot] = null;
  if (onPurpose) room.leave(slot);
  else room.away(slot);
}

function receive(ws, m) {
  if (m.t === "ping") return tell(ws, { t: "pong" });
  if (m.t === "create" || m.t === "join") {
    if (m.t === "create") {
      if (rooms.size >= MAX_ROOMS) return tell(ws, { t: "error", code: "busy" });
      unseat(ws, { onPurpose: true });
      const room = openRoom(m.settings);
      const token = randomBytes(16).toString("hex");
      return sit(ws, room, room.add(m.name, token), token);
    }
    const room = rooms.get(String(m.code || "").toUpperCase());
    if (!room) return tell(ws, { t: "error", code: "no-room" });
    if (ws.seat?.room === room) return;
    unseat(ws, { onPurpose: true });
    if (typeof m.token === "string") {
      const slot = room.rejoin(m.token);
      if (slot >= 0) return sit(ws, room, slot, m.token);
    }
    const token = randomBytes(16).toString("hex");
    const slot = room.add(m.name, token);
    if (slot < 0) return tell(ws, { t: "error", code: "full" });
    return sit(ws, room, slot, token);
  }
  if (!ws.seat) return;
  if (m.t === "leave") return unseat(ws, { onPurpose: true });
  ws.seat.room.handle(ws.seat.slot, m);
}

const http = createServer((req, res) => {
  // Render's health check, and the page's knock to wake a sleeping server.
  const ok = req.url === "/" || req.url === "/health";
  res.writeHead(ok ? 200 : 404, { "content-type": "text/plain", "access-control-allow-origin": "*" });
  res.end(ok ? "clubhopper duel" : "not found");
});

const ipOf = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

const wss = new WebSocketServer({
  server: http,
  maxPayload: 8 * 1024,
  verifyClient: ({ origin, req }) => (!ORIGINS.length || ORIGINS.includes(origin)) && (perIp.get(ipOf(req)) || 0) < MAX_PER_IP,
});

wss.on("connection", (ws, req) => {
  const ip = ipOf(req);
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  ws.alive = true;
  let budget = 40; // messages, refilled by 10 a second
  let last = Date.now();
  ws.on("pong", () => { ws.alive = true; });
  ws.on("message", (raw) => {
    const now = Date.now();
    budget = Math.min(40, budget + (now - last) / 100);
    last = now;
    if (--budget < 0) return ws.close(1008, "too many messages");
    ws.alive = true;
    try {
      const m = JSON.parse(raw);
      if (m && typeof m === "object") receive(ws, m);
    } catch (err) {
      if (!(err instanceof SyntaxError)) console.error(err);
    }
  });
  ws.on("error", () => {});
  ws.on("close", () => {
    const n = perIp.get(ip) - 1;
    if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    unseat(ws);
  });
});

// Every half minute: drop connections that went quiet, sweep old rooms.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
  const now = Date.now();
  for (const room of rooms.values()) {
    room.emptySince = room.empty ? room.emptySince ?? now : null;
    if ((room.emptySince && now - room.emptySince > EMPTY_FOR) || now - room.touched > IDLE_FOR) room.close();
  }
}, 30e3).unref();

http.listen(PORT, () => console.log(`duel server on ${PORT}`));
