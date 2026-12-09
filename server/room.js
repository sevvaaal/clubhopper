// One duel: two players, the same puzzles, the first to think of it wins.
// No sockets in here, so it can be tested with node (room.test.js); server.js
// gives it a way to send and a clock.
//
// The server knows no football. The host's browser draws each puzzle from the
// game data and sends it; the server passes it on, keeps the time and the
// score, and decides who won the round from what the two browsers report.
//
// Phases:
//   lobby    waiting for the second player, then for the host to start
//   prepare  the host's browser is drawing the next puzzle
//   play     the round, from startAt (a few seconds ahead) to endAt
//   result   who won the round; on to the next when both are ready or at nextAt
//   over     the final score; a rematch when both are ready

export const GAMES = ["chain", "quiz", "lineup", "career"];

// How a round of each game is decided:
// - first:  the first to finish with an answer wins at once
// - best:   the higher value wins (a tie goes to the earlier one); once one
//           player has finished, the other has `grace` left
// - claims: things are claimed one by one; more claims win
const RULES = {
  chain: { kind: "best", limit: 180e3, grace: 30e3 },
  quiz: { kind: "first", limit: 150e3 },
  lineup: { kind: "claims", limit: 120e3 },
  career: { kind: "first", limit: 120e3 },
};

export const COUNTDOWN = 5000; // "3, 2, 1" before a round, with its rule on screen
export const RESULT_TIME = 15000; // the round's result, unless both are ready sooner
export const FORFEIT = 60000; // away this long during a duel and it is lost
const MAX_LIMIT = 240e3;
const CHAT_LENGTH = 200;
const CHAT_KEPT = 50; // lines, for a page that reloads
const CHAT_BURST = 8; // lines from one player in five seconds

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const small = (x, max) => isObject(x) && JSON.stringify(x).length <= max;

// Letters, digits and everyday punctuation, 16 characters at most.
export function cleanName(name) {
  const s = [...String(name ?? "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, "").replace(/\s+/g, " ").trim()]
    .slice(0, 16).join("").trim();
  return s || "?";
}

export function cleanSettings(s) {
  const game = s?.game === "mix" || GAMES.includes(s?.game) ? s.game : "mix";
  const rounds = [3, 5].includes(s?.rounds) ? s.rounds : 3;
  let scope = { kind: "all" };
  if (s?.scope?.kind === "team" && Number.isInteger(s.scope.id)) scope = { kind: "team", id: s.scope.id };
  if (s?.scope?.kind === "league" && /^[a-z0-9-]{1,30}$/.test(s.scope.id)) scope = { kind: "league", id: s.scope.id };
  return { game, rounds, scope };
}

// A chat line: one line of text, 200 characters at most. Control characters go,
// and so do the marks that flip the direction of the text around them.
export function cleanChat(text) {
  if (typeof text !== "string") return "";
  const s = text.normalize("NFC").replace(/[\u202A-\u202E\u2066-\u2069]/g, "").replace(/[\p{Cc}\s]+/gu, " ").trim();
  return [...s].slice(0, CHAT_LENGTH).join("");
}

// The games of a mixed duel: all four in random order before any repeats.
export function gameOrder(settings, random = Math.random) {
  if (settings.game !== "mix") return Array(settings.rounds).fill(settings.game);
  const out = [];
  while (out.length < settings.rounds) {
    const bag = [...GAMES];
    while (bag.length) {
      const g = bag.splice(Math.floor(random() * bag.length), 1)[0];
      if (bag.length === 3 && g === out.at(-1)) { bag.push(g); continue; }
      out.push(g);
    }
  }
  return out.slice(0, settings.rounds);
}

export class Room {
  // send(slot, message); onClose() once the room is finished with.
  constructor({ code, settings, send, onClose = () => {}, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random }) {
    Object.assign(this, { code, send, onClose, now, setTimer, clearTimer, random });
    this.settings = cleanSettings(settings);
    this.players = [null, null]; // slot 0 is the host
    this.phase = "lobby";
    this.games = [];
    this.round = null;
    this.forfeit = null; // the slot that left
    this.nextAt = null;
    this.timer = null;
    this.awayTimers = [null, null];
    this.chat = []; // { by, text }
    this.touched = now();
  }

  // ---------- coming and going ----------

  // The free slot taken, or -1 when the room is full.
  add(name, token) {
    const slot = this.players.findIndex((p) => !p);
    if (slot < 0) return -1;
    this.players[slot] = { name: cleanName(name), token, online: true, ready: false, score: 0, left: false, said: [] };
    // What was said to somebody who sat here before is not for the new one.
    if (this.chat.length) { this.chat = []; this.shareChat(); }
    this.share();
    return slot;
  }

  // Back after a reload or a lost connection: the slot, or -1.
  rejoin(token) {
    const slot = this.players.findIndex((p) => p && !p.left && p.token === token);
    if (slot < 0) return -1;
    this.players[slot].online = true;
    this.clearTimer(this.awayTimers[slot]);
    this.share();
    return slot;
  }

  // Connection lost. In the lobby only the guest's seat is given up (the host
  // is probably sending the link to a friend); during a duel being away too
  // long loses it.
  away(slot) {
    const p = this.players[slot];
    if (!p) return;
    p.online = false;
    this.clearTimer(this.awayTimers[slot]);
    this.awayTimers[slot] = this.setTimer(() => {
      if (this.players[slot] !== p || p.online) return;
      if (this.phase === "lobby") { if (slot === 1) { this.players[1] = null; this.share(); } }
      else if (this.phase !== "over") this.end(slot);
    }, FORFEIT);
    this.share();
  }

  // Left on purpose.
  leave(slot) {
    const p = this.players[slot];
    if (!p) return;
    if (this.phase === "lobby" && slot === 1) { this.players[1] = null; return this.share(); }
    p.left = true;
    p.online = false;
    const other = this.players[1 - slot];
    if (this.phase === "lobby" || !other || other.left) return this.close();
    if (this.phase !== "over") this.end(slot);
    else this.share();
  }

  close() {
    this.clearTimer(this.timer);
    this.awayTimers.forEach((t) => this.clearTimer(t));
    this.players.forEach((p, slot) => { if (p?.online) this.send(slot, { t: "closed" }); });
    this.onClose();
  }

  get empty() { return !this.players.some((p) => p?.online); }

  // ---------- messages ----------

  handle(slot, m) {
    this.touched = this.now();
    const me = this.players[slot];
    if (!me || me.left) return;
    if (m.t === "leave") return this.leave(slot);
    if (m.t === "chat") return this.say(slot, m.text);
    if (m.t === "settings" && slot === 0 && (this.phase === "lobby" || this.phase === "over")) {
      this.settings = cleanSettings(m.settings);
      if (this.phase === "over" && !this.players[1]?.left) this.lobby();
      return this.share();
    }
    if (m.t === "start" && slot === 0 && this.phase === "lobby" && this.players[1]?.online) return this.startDuel();
    if (m.t === "puzzle" && slot === 0 && this.phase === "prepare" && m.round === this.round.n) return this.startRound(m);
    if (m.t === "ready" && (this.phase === "result" || this.phase === "over")) {
      if (this.phase === "over" && this.players.some((p) => !p || p.left)) return;
      me.ready = true;
      if (!this.players.every((p) => p.ready)) return this.share();
      return this.phase === "result" ? this.next() : this.startDuel();
    }

    // The rest only counts while the round is on and you are still in it.
    const r = this.round;
    const now = this.now();
    if (this.phase !== "play" || m.round !== r.n || now < r.startAt || r.finished[slot]) return;
    if (m.t === "progress" && small(m.data, 2000)) {
      r.progress[slot] = m.data;
      this.share();
    } else if (m.t === "claim" && r.kind === "claims" && (typeof m.key === "number") && !r.claims.some((c) => c.key === m.key)) {
      if (r.claims.length >= r.need) return;
      r.claims.push({ key: m.key, by: slot });
      const mine = r.claims.filter((c) => c.by === slot).length;
      if (mine > r.need / 2 || r.claims.length >= r.need) this.endRound();
      else this.share();
    } else if (m.t === "finish") this.finish(slot, m);
  }

  // value: the player's result, higher is better; null for giving up or getting it wrong.
  finish(slot, m) {
    const r = this.round;
    const value = Number.isFinite(m.value) ? m.value : null;
    if (small(m.data, 2000)) r.progress[slot] = m.data;
    r.finished[slot] = { value, at: this.now() };
    // A perfect result can't be beaten, and a tie goes to the earlier one.
    if (value !== null && (r.kind === "first" || (r.kind === "best" && m.perfect === true))) return this.endRound();
    if (r.finished.every(Boolean)) return this.endRound();
    if (value !== null && r.kind === "best") this.until(Math.min(r.endAt, this.now() + RULES[r.game].grace));
    this.share();
  }

  // ---------- the duel ----------

  lobby() {
    this.clearTimer(this.timer);
    this.phase = "lobby";
    this.round = null;
    this.forfeit = null;
    this.nextAt = null;
    for (const p of this.players) if (p) { p.score = 0; p.ready = false; }
  }

  startDuel() {
    this.lobby();
    this.games = gameOrder(this.settings, this.random);
    this.prepare(0);
  }

  prepare(n) {
    this.clearTimer(this.timer);
    this.phase = "prepare";
    this.nextAt = null;
    for (const p of this.players) p.ready = false;
    this.round = { n, game: this.games[n], kind: RULES[this.games[n]].kind, claims: [], progress: [null, null], finished: [null, null] };
    this.share();
  }

  startRound(m) {
    const r = this.round;
    if (!small(m.puzzle, 2000)) return;
    const limit = Number.isFinite(m.limit) ? Math.min(MAX_LIMIT, Math.max(30e3, m.limit)) : RULES[r.game].limit;
    r.puzzle = m.puzzle;
    r.need = Number.isInteger(m.need) ? Math.min(11, Math.max(1, m.need)) : 1;
    r.startAt = this.now() + COUNTDOWN;
    this.phase = "play";
    this.until(r.startAt + limit);
    this.share();
  }

  until(endAt) {
    this.round.endAt = endAt;
    this.clearTimer(this.timer);
    this.timer = this.setTimer(() => this.endRound(), endAt - this.now());
  }

  // 0 or 1, or null when nobody won it.
  roundWinner() {
    const r = this.round;
    const score = r.kind === "claims"
      ? [0, 1].map((slot) => r.claims.filter((c) => c.by === slot).length || null)
      : r.finished.map((f) => f?.value ?? null);
    const [a, b] = score;
    if (a === null && b === null) return null;
    if (a === null || b === null) return a === null ? 1 : 0;
    if (a !== b) return a > b ? 0 : 1;
    if (r.kind === "claims") return null;
    return r.finished[0].at <= r.finished[1].at ? 0 : 1;
  }

  endRound() {
    if (this.phase !== "play") return;
    this.clearTimer(this.timer);
    const winner = this.roundWinner();
    if (winner !== null) this.players[winner].score++;
    this.round.winner = winner;
    this.phase = "result";
    for (const p of this.players) p.ready = false;
    this.nextAt = this.now() + RESULT_TIME;
    this.timer = this.setTimer(() => this.next(), RESULT_TIME);
    this.share();
  }

  next() {
    if (this.phase !== "result") return;
    if (this.round.n + 1 < this.games.length) this.prepare(this.round.n + 1);
    else this.end();
  }

  // The duel is over; `forfeit` is the slot that walked away, if any.
  end(forfeit = null) {
    this.clearTimer(this.timer);
    this.phase = "over";
    this.forfeit = forfeit;
    this.nextAt = null;
    for (const p of this.players) if (p) p.ready = false;
    this.share();
  }

  // ---------- chat ----------

  say(slot, text) {
    const me = this.players[slot];
    const line = { by: slot, text: cleanChat(text) };
    me.said = me.said.filter((at) => at > this.now() - 5000);
    if (!line.text || !this.players[1 - slot] || me.said.length >= CHAT_BURST) return;
    me.said.push(this.now());
    this.chat = [...this.chat, line].slice(-CHAT_KEPT);
    this.players.forEach((p, to) => { if (p?.online) this.send(to, { t: "chat", add: line }); });
  }

  // Everything said so far, for one player or for both.
  shareChat(slot = null) {
    this.players.forEach((p, to) => { if (p?.online && (slot === null || slot === to)) this.send(to, { t: "chat", log: this.chat }); });
  }

  // ---------- telling the players ----------

  // Everything there is to know, every time: a page that reloads or reconnects
  // needs only the latest one.
  view(slot) {
    return {
      t: "room", now: this.now(), you: slot, code: this.code, phase: this.phase, settings: this.settings,
      players: this.players.map((p) => p && { name: p.name, online: p.online, ready: p.ready, score: p.score, left: p.left }),
      round: this.round, rounds: this.games.length, forfeit: this.forfeit, nextAt: this.nextAt,
    };
  }
  share() {
    this.players.forEach((p, slot) => { if (p?.online) this.send(slot, this.view(slot)); });
  }
}
