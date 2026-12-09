import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, cleanChat, cleanName, cleanSettings, gameOrder, GAMES, COUNTDOWN, FORFEIT, RESULT_TIME } from "./room.js";

// A room with a clock we move by hand.
function setup(settings = { game: "chain", rounds: 3 }) {
  let time = 1000;
  let timers = [];
  let closed = false;
  const inbox = [[], []];
  const room = new Room({
    code: "ABCDE", settings, send: (slot, m) => inbox[slot].push(m), onClose: () => { closed = true; },
    now: () => time,
    setTimer: (fn, ms) => { const t = { fn, at: time + ms }; timers.push(t); return t; },
    clearTimer: (t) => { timers = timers.filter((x) => x !== t); },
  });
  room.add("Ali", "a");
  room.add("Veli", "b");
  const pass = (ms) => {
    const end = time + ms;
    for (;;) {
      const t = timers.filter((x) => x.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!t) break;
      timers = timers.filter((x) => x !== t);
      time = t.at;
      t.fn();
    }
    time = end;
  };
  const say = (slot, t, more = {}) => room.handle(slot, { t, round: room.round?.n, ...more });
  const begin = (more = {}) => { say(0, "puzzle", { puzzle: { x: 1 }, ...more }); pass(COUNTDOWN); };
  return { room, inbox, pass, say, begin, isClosed: () => closed };
}

test("only the host starts, and the host's puzzle opens the round", () => {
  const { room, say, begin } = setup();
  say(1, "start");
  assert.equal(room.phase, "lobby");
  say(0, "start");
  assert.equal(room.phase, "prepare");
  say(1, "puzzle", { puzzle: { x: 2 } });
  assert.equal(room.phase, "prepare");
  begin();
  assert.equal(room.phase, "play");
  assert.deepEqual(room.round.puzzle, { x: 1 });
});

test("nothing counts before the countdown is over", () => {
  const { room, say } = setup({ game: "career", rounds: 3 });
  say(0, "start");
  say(0, "puzzle", { puzzle: {} });
  say(1, "finish", { value: 1 });
  assert.equal(room.phase, "play");
  assert.deepEqual(room.round.finished, [null, null]);
});

test("first: the first right answer takes the round, a wrong one waits for the other", () => {
  const { room, say, begin } = setup({ game: "quiz", rounds: 3 });
  say(0, "start"); begin();
  say(0, "finish", { value: null });
  assert.equal(room.phase, "play");
  say(0, "finish", { value: 1 }); // one answer each
  assert.equal(room.phase, "play");
  say(1, "finish", { value: 1 });
  assert.equal(room.round.winner, 1);
  assert.deepEqual(room.players.map((p) => p.score), [0, 1]);
});

test("first: nobody knows it", () => {
  const { room, say, begin } = setup({ game: "career", rounds: 3 });
  say(0, "start"); begin();
  say(0, "finish", { value: null });
  say(1, "finish", { value: null });
  assert.equal(room.phase, "result");
  assert.equal(room.round.winner, null);
});

test("best: the second player has 30 seconds to beat the first", () => {
  const { room, say, begin, pass } = setup();
  say(0, "start"); begin();
  say(0, "finish", { value: 5 });
  pass(29e3);
  assert.equal(room.phase, "play");
  say(1, "finish", { value: 6 });
  assert.equal(room.round.winner, 1);
});

test("best: grace runs out, ties go to the earlier, perfect ends at once", () => {
  let s = setup();
  s.say(0, "start"); s.begin(); s.say(0, "finish", { value: 5 }); s.pass(30e3);
  assert.equal(s.room.round.winner, 0);
  s = setup();
  s.say(0, "start"); s.begin(); s.say(1, "finish", { value: 5 }); s.pass(1000); s.say(0, "finish", { value: 5 });
  assert.equal(s.room.round.winner, 1);
  s = setup();
  s.say(0, "start"); s.begin(); s.say(1, "finish", { value: 5, perfect: true });
  assert.equal(s.room.phase, "result");
});

test("claims: first come, first served; a majority ends the round", () => {
  const { room, say, begin } = setup({ game: "lineup", rounds: 3 });
  say(0, "start"); begin({ need: 3 });
  say(0, "claim", { key: 7 });
  say(1, "claim", { key: 7 });
  assert.deepEqual(room.round.claims, [{ key: 7, by: 0 }]);
  say(1, "claim", { key: 8 });
  assert.equal(room.phase, "play");
  say(1, "claim", { key: 9 });
  assert.equal(room.round.winner, 1);
});

test("claims: one each at the whistle is a draw", () => {
  const { room, say, begin, pass } = setup({ game: "lineup", rounds: 3 });
  say(0, "start"); begin({ need: 3 });
  say(0, "claim", { key: 7 }); say(1, "claim", { key: 8 });
  pass(121e3);
  assert.equal(room.round.winner, null);
});

test("a whole duel and the rematch", () => {
  const { room, say, begin, pass } = setup({ game: "career", rounds: 3 });
  say(0, "start");
  for (let i = 0; i < 3; i++) {
    assert.equal(room.round.n, i);
    begin();
    say(i % 2, "finish", { value: 1 });
    if (i < 2) { say(0, "ready"); say(1, "ready"); } else pass(RESULT_TIME);
  }
  assert.equal(room.phase, "over");
  assert.deepEqual(room.players.map((p) => p.score), [2, 1]);
  say(0, "ready"); say(1, "ready");
  assert.equal(room.phase, "prepare");
  assert.deepEqual(room.players.map((p) => p.score), [0, 0]);
});

test("a late message from the last round doesn't touch this one", () => {
  const { room, say, begin } = setup({ game: "career", rounds: 3 });
  say(0, "start"); begin(); say(0, "finish", { value: 1 });
  say(0, "ready"); say(1, "ready"); begin();
  room.handle(1, { t: "finish", round: 0, value: 1 });
  assert.equal(room.phase, "play");
});

test("away for a minute loses; back in time doesn't", () => {
  const { room, say, begin, pass } = setup({ game: "chain", rounds: 3 });
  say(0, "start"); begin();
  room.away(1); pass(FORFEIT - 1000);
  assert.equal(room.rejoin("b"), 1);
  pass(5000);
  assert.equal(room.phase, "play");
  room.away(1); pass(FORFEIT);
  assert.equal(room.phase, "over");
  assert.equal(room.forfeit, 1);
});

test("lobby: an away guest gives up the seat, an away host keeps the room", () => {
  const { room, pass, isClosed } = setup();
  room.away(0); room.away(1); pass(FORFEIT);
  assert.equal(room.players[1], null);
  assert.equal(isClosed(), false);
  assert.equal(room.rejoin("a"), 0);
});

test("leaving: the host closes the lobby; mid-duel it is a forfeit, no rematch", () => {
  let s = setup();
  s.room.leave(0);
  assert.equal(s.isClosed(), true);
  s = setup();
  s.say(0, "start"); s.room.leave(0);
  assert.equal(s.room.phase, "over");
  assert.equal(s.room.forfeit, 0);
  s.say(1, "ready");
  assert.equal(s.room.phase, "over");
});

test("what players type is cleaned up", () => {
  assert.equal(cleanName("  <b>Şevval</b>  "), "bŞevvalb");
  assert.equal(cleanName("\u0000"), "?");
  assert.equal([...cleanName("x".repeat(50))].length, 16);
  assert.deepEqual(cleanSettings({ game: "__proto__", rounds: 99, scope: { kind: "team", id: "<x>" } }), { game: "mix", rounds: 3, scope: { kind: "all" } });
});

test("chat: both hear it, in any phase, and a reload gets it all", () => {
  const { room, inbox, say } = setup();
  say(0, "chat", { text: "  selam  " });
  say(0, "start");
  say(1, "chat", { text: "kolay gelsin" });
  const lines = [{ by: 0, text: "selam" }, { by: 1, text: "kolay gelsin" }];
  for (const box of inbox) assert.deepEqual(box.filter((m) => m.t === "chat").map((m) => m.add), lines);
  room.shareChat(1);
  assert.deepEqual(inbox[1].at(-1), { t: "chat", log: lines });
  assert.equal(inbox[0].at(-1).log, undefined);
});

test("chat: not to an empty seat, not in a flood, not from somebody who left", () => {
  const { room, pass, say } = setup();
  for (let i = 0; i < 20; i++) say(0, "chat", { text: `${i}` });
  assert.equal(room.chat.length, 8);
  pass(5000);
  say(0, "chat", { text: "geldim" });
  assert.equal(room.chat.length, 9);
  room.leave(1);
  say(1, "chat", { text: "hey" });
  say(0, "chat", { text: "kimse var mı" });
  assert.equal(room.chat.length, 9);
  room.add("Can", "c"); // a new guest doesn't read what the last one was told
  assert.deepEqual(room.chat, []);
});

test("chat: text is cleaned up", () => {
  assert.equal(cleanChat(" a\n\tb\u0000 c\u202E "), "a b c");
  assert.equal(cleanChat({}), "");
  assert.equal([...cleanChat("😀".repeat(300))].length, 200);
});

test("a mixed duel uses every game before repeating, never twice in a row", () => {
  for (let i = 0; i < 200; i++) {
    const order = gameOrder({ game: "mix", rounds: 5 });
    assert.equal(order.length, 5);
    assert.deepEqual([...order.slice(0, 4)].sort(), [...GAMES].sort());
    assert.notEqual(order[4], order[3]);
  }
});
