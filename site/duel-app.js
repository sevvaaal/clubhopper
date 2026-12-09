// The duel page: two people on the same puzzles at the same time. You open a
// room and send its link to a friend (duel.html#CODE); the server
// (server/room.js) keeps the time and the score and sends the whole room on
// every change, and this page draws it. The rounds are in duel-games.js.

import { el, esc, getLang, loadGraph, loadJson, playerIndex, playCols } from "./common.js";
import { initLayout } from "./layout.js";
import { gameName } from "./daily.js";
import { quizPool, scopeChoices } from "./matches.js";
import { careerTeams } from "./career.js";
import { homeLeague, scopeLabel, levelsHtml, pickHtml, LEAGUES, POPULAR } from "./scope.js";
import { connect, wakeServer } from "./duel-net.js";
import { DUEL_GAMES } from "./duel-games.js";
import { initChat } from "./duel-chat.js";
import { closePhoto } from "./photo.js";

const GAMES = ["mix", "chain", "quiz", "lineup", "career"];

const TEXT = {
  tr: {
    docTitle: "Clubhopper · Düello", title: "Düello", lead: "Arkadaşınla aynı anda, aynı bulmaca. Önce bilen turu alır.",
    name: "Adın", game: "Oyun", mix: "Karışık", level: "Nereden sorulsun?", length: "Kaç tur?", rounds: (n) => `${n} tur`,
    create: "Oda kur", save: "Kaydet", cancel: "Vazgeç",
    haveCode: "Arkadaşın oda kurduysa", codePh: "Kod", join: "Katıl",
    invited: "Düelloya çağrıldın", joinRoom: "Odaya katıl", ownRoom: "Kendi odanı kur",
    lobby: "Oda hazır", lobbyLead: "Linki arkadaşına gönder. Katılınca başlatabilirsin.", lobbyGuest: "Odadasın",
    lobbyBoth: "İki oyuncu da burada.", code: "Oda kodu",
    copy: "Linki kopyala", copied: "Link kopyalandı", copyFail: "Kopyalanamadı, kodu söyleyebilirsin", share: "Paylaş",
    shareText: (name) => `${name} seni Clubhopper'da futbol düellosuna çağırıyor!`,
    you: "sen", empty: "Rakip bekleniyor…", offline: "bağlantısı koptu", gone: "ayrıldı", start: "Başlat", hostStarts: (name) => `${name} başlatınca başlıyoruz.`,
    edit: "Ayarları değiştir", leave: "Odadan çık", leaveSure: "Düellodan çıkarsan kaybetmiş sayılırsın. Çıkılsın mı?",
    connecting: "Sunucuya bağlanılıyor…", slow: "Sunucu uyanıyor. İlk bağlantı bir dakikayı bulabilir.",
    preparing: "Bulmaca hazırlanıyor…", round: (n, of) => `Tur ${n}/${of}`, go: "Başla!",
    rule: {
      chain: "Hedef oyuncuya en kısa zincirle ulaş. İlk bitirenden sonra rakibin 30 saniyesi kalır; eşitlikte önce bitiren alır.",
      quiz: "Maçı ilk bilen turu alır. Tek hakkın var, yanlış şık seçersen tur rakibine kalabilir.",
      lineup: "3 eksik oyuncu var; kim bulursa onun olur. Çok bulan turu alır. Yanlış isim 3 saniye bekletir.",
      career: "Oyuncuyu ilk bilen turu alır. 6 tahmin hakkın var, her 20 saniyede bir ipucu gelir.",
    },
    waiting: "Rakibin hâlâ oynuyor…", giveUp: "Pes et",
    won: "Turu sen aldın!", lost: (name) => `Turu ${name} aldı`, nobody: "Bu turu kimse alamadı", answer: "Cevap",
    ready: "Hazırım", rivalReady: "Rakibin hazır.", waitRival: "Rakibin bekleniyor…",
    overWon: "Düelloyu kazandın!", overLost: (name) => `${name} kazandı`, overDraw: "Berabere!",
    forfeitYou: "Uzun süre bağlantın koptuğu için düello bitti.", forfeitRival: (name) => `${name} oyundan ayrıldı.`,
    rematch: "Rövanş", newRoom: "Yeni oda kur",
    error: {
      "no-room": "Bu oda artık yok. Yeni bir oda kurabilirsin.", full: "Bu odada zaten iki kişi var.", busy: "Şu an çok fazla oda açık, birazdan tekrar dene.",
      replaced: "Bu oda başka bir sekmede açıldı.", closed: "Oda kapandı.",
    },
    // the games
    chainGoal: (a, b) => `<b>${a}</b> oyuncusundan <b>${b}</b> oyuncusuna ulaş.`, chainBest: (n) => `En kısa zincir ${n} adım.`, chainDone: (n) => `${n} adımda ulaştın.`,
    pickTeam: (p) => `${p} ile hangi takıma gitmek istersin?`, pickMate: (team) => `${team} kadrosundan bir takım arkadaşı seç:`,
    back: "← Takımlara dön", undo: "Geri al", links: (n) => `${n} adım`, gaveUp: "pes etti",
    ask: "Bu hangi maç?", oneTry: "Tek hakkın var.", home: "ev sahibi", away: "deplasman", live: "Canlı", fullTime: "Maç sonu",
    wrong: "yanlış şık", wrongPick: "Yanlış şık.", gotIt: "bildi", missed: "bilemedi",
    careerIntro: "Bu kariyer kimin? Kulüpleri ve sezonları en eskiden yeniye.", wrongs: "Yanlış tahminler:", left: (n) => `${n} tahmin hakkın kaldı.`, guesses: (n) => `${n} tahmin`, search: "Oyuncu adı yaz…",
    lineupTask: (team, n) => `<b>${team}</b> bu maça hangi 11'le çıktı? ${n} oyuncu eksik.`, notHere: (name) => `${name} bu ilk 11'de yok.`, already: (name) => `${name} zaten sahada.`, found: (n) => `${n} buldu`,
  },
  en: {
    docTitle: "Clubhopper · Duel", title: "Duel", lead: "You and a friend, the same puzzle at the same time. First to get it takes the round.",
    name: "Your name", game: "Game", mix: "Mixed", level: "Where should the puzzles come from?", length: "How many rounds?", rounds: (n) => `${n} rounds`,
    create: "Create a room", save: "Save", cancel: "Cancel",
    haveCode: "If your friend has a room", codePh: "Code", join: "Join",
    invited: "You've been challenged", joinRoom: "Join the room", ownRoom: "Create your own room",
    lobby: "The room is ready", lobbyLead: "Send the link to a friend. You can start once they join.", lobbyGuest: "You're in",
    lobbyBoth: "Both players are here.", code: "Room code",
    copy: "Copy the link", copied: "Link copied", copyFail: "Couldn't copy, but you can read out the code", share: "Share",
    shareText: (name) => `${name} challenges you to a football duel on Clubhopper!`,
    you: "you", empty: "Waiting for an opponent…", offline: "lost connection", gone: "left", start: "Start", hostStarts: (name) => `We start when ${name} does.`,
    edit: "Change settings", leave: "Leave the room", leaveSure: "If you leave now you lose the duel. Leave?",
    connecting: "Connecting to the server…", slow: "The server is waking up. The first connection can take a minute.",
    preparing: "Preparing the puzzle…", round: (n, of) => `Round ${n}/${of}`, go: "Go!",
    rule: {
      chain: "Reach the target with the shortest chain. Once one of you finishes, the other has 30 seconds; a tie goes to the first.",
      quiz: "The first to name the match takes the round. You get one try, so a wrong pick can hand it over.",
      lineup: "3 players are missing, and whoever finds one keeps it. More finds take the round. A wrong name costs 3 seconds.",
      career: "The first to name the player takes the round. 6 guesses, and a hint every 20 seconds.",
    },
    waiting: "Your opponent is still playing…", giveUp: "Give up",
    won: "You take the round!", lost: (name) => `${name} takes the round`, nobody: "Nobody takes this round", answer: "Answer",
    ready: "Ready", rivalReady: "Your opponent is ready.", waitRival: "Waiting for your opponent…",
    overWon: "You win the duel!", overLost: (name) => `${name} wins`, overDraw: "It's a draw!",
    forfeitYou: "You were away too long, so the duel ended.", forfeitRival: (name) => `${name} left the duel.`,
    rematch: "Rematch", newRoom: "Create a new room",
    error: {
      "no-room": "That room is gone. You can create a new one.", full: "There are already two players in that room.", busy: "Too many rooms are open right now, try again shortly.",
      replaced: "This room was opened in another tab.", closed: "The room was closed.",
    },
    chainGoal: (a, b) => `Get from <b>${a}</b> to <b>${b}</b>.`, chainBest: (n) => `The shortest chain has ${n} links.`, chainDone: (n) => `You made it in ${n} links.`,
    pickTeam: (p) => `Which of ${p}'s teams do you want to go to?`, pickMate: (team) => `Pick a teammate from ${team}:`,
    back: "← Back to teams", undo: "Undo", links: (n) => `${n} link${n === 1 ? "" : "s"}`, gaveUp: "gave up",
    ask: "Which match is this?", oneTry: "You get one try.", home: "home", away: "away", live: "Live", fullTime: "Full-time",
    wrong: "wrong pick", wrongPick: "Wrong pick.", gotIt: "got it", missed: "missed it",
    careerIntro: "Whose career is this? Clubs and seasons, oldest first.", wrongs: "Wrong guesses:", left: (n) => `${n} guesses left.`, guesses: (n) => `${n} guess${n === 1 ? "" : "es"}`, search: "Type a player's name…",
    lineupTask: (team, n) => `Which XI did <b>${team}</b> start with? ${n} players are missing.`, notHere: (name) => `${name} isn't in this XI.`, already: (name) => `${name} is already on the pitch.`, found: (n) => `${n} found`,
  },
};

// ---------- what this browser remembers ----------

const PREFS = "clubhopper:duel:v1"; // name and last settings
const SEAT = "clubhopper:duel:seat"; // the room this tab sits in, for a reload
const load = (store, key) => { try { return JSON.parse(store().getItem(key)); } catch { return null; } };
const save = (store, key, value) => { try { value ? store().setItem(key, JSON.stringify(value)) : store().removeItem(key); } catch {} };
const local = () => localStorage;
const tab = () => sessionStorage;

const prefs = { name: "", game: "mix", rounds: 3, scope: { kind: "league", id: "super-lig" }, ...load(local, PREFS) };
let seat = load(tab, SEAT);

// ---------- state ----------

let lang = getLang();
let net = null; // the line to the server, once you create or join a room
let online = false;
let room = null; // the server's latest word
let offset = null; // server clock minus ours
let editing = false; // the host is changing the settings
let error = null;
let drawn = ""; // what the table shows now, so it is only redrawn when that changes
let view = null; // the round being played
let finished = false; // your own round is over, even before the server says so
let prepared = null; // the round whose puzzle we have drawn
let graph, ctxBase, teams, leagues, ready = false;

const t = () => TEXT[lang];
const app = el("app");
const chat = initChat(el("duel-chat"), { send: (text) => net?.send({ t: "chat", text }) });
const now = () => Date.now() + (offset ?? 0);
const codeInUrl = () => /^#([A-Za-z0-9]{5})$/.exec(location.hash)?.[1].toUpperCase() ?? null;
const label = (game) => (game === "mix" ? t().mix : gameName(game, lang));
const roomUrl = () => `${location.origin}${location.pathname}#${room.code}`;
const rival = () => room.players[1 - room.you];
const name = (p) => esc(p?.name ?? "");

// ---------- the line to the server ----------

function enter(hello) {
  net?.close();
  error = null;
  room = null;
  let first = hello;
  let slowTimer = null;
  net = connect({
    // Once seated, every reconnection asks for the same seat.
    hello: () => (seat ? { t: "join", name: prefs.name, ...seat } : first),
    onStatus(s) {
      online = s === "open";
      clearTimeout(slowTimer);
      if (!online) slowTimer = setTimeout(() => drawStatus(true), 4000);
      drawStatus(false);
      draw();
    },
    onMessage,
  });
}

function exit(err = null) {
  net?.close();
  net = null;
  room = null;
  editing = false;
  online = false;
  error = err;
  seat = null;
  save(tab, SEAT, null);
  if (location.hash) history.replaceState(null, "", location.pathname);
  drawStatus(false);
  draw();
}

function onMessage(m) {
  if (m.t === "joined") {
    seat = { code: m.code, token: m.token };
    save(tab, SEAT, seat);
    history.replaceState(null, "", `#${m.code}`);
    prepared = null;
    offset = null;
  } else if (m.t === "room") {
    // The quickest message so far tells the time best; a slow one must not
    // pull the clock, and the commentary with it, back.
    offset = Math.max(offset ?? -Infinity, m.now - Date.now());
    room = m;
    draw();
    prepare();
  } else if (m.t === "chat") chat.receive(m);
  else if (m.t === "error") exit(m.code);
  else if (m.t === "closed") exit("closed");
}

// The host draws every round's puzzle and sends it to both through the server.
function prepare() {
  if (room.phase !== "prepare") { prepared = null; return; }
  if (room.you !== 0 || prepared === room.round.n) return;
  prepared = room.round.n;
  const { game, n } = room.round;
  // A beat first, so the "preparing" line is on screen while this works.
  setTimeout(() => net?.send({ t: "puzzle", round: n, ...DUEL_GAMES[game].make(ctx(), playable(room.settings.scope)) }), 50);
}

const ctx = () => ({ ...ctxBase, lang, t: t(), you: room.you });

// A team or league this game has no puzzles for falls back to all football.
function playable(scope) {
  if (scope.kind === "team" && teams.includes(scope.id)) return scope;
  if (scope.kind === "league" && leagues.includes(scope.id)) return scope;
  return { kind: "all" };
}

// ---------- drawing ----------

// What is on the table now. It is redrawn only when this changes, so your
// opponent's moves never wipe out what you are typing.
function screen() {
  if (!ready) return "loading";
  if (!room) return net ? "connecting" : codeInUrl() ? `join:${error}` : `home:${error}`;
  if (editing) return "edit";
  if (room.phase === "lobby") return `lobby:${JSON.stringify([room.players, room.settings])}`;
  if (room.phase === "prepare") return "prepare";
  if (room.phase === "play") return `${now() < room.round.startAt ? "countdown" : "play"}:${room.round.n}:${room.round.startAt}`;
  if (room.phase === "result") return `result:${room.round.n}:${room.players.map((p) => p.ready)}`;
  return `over:${JSON.stringify(room.players)}`;
}

function draw() {
  if (!ready) return;
  const which = `${lang}|${screen()}`;
  drawBoard();
  // There is a chat as soon as there are two of you; it stays through a lost connection.
  if (room || !net) chat.show(room?.players.every(Boolean) ? room : null, lang);
  if (which === drawn) { if (view) view.update?.(room.round); return; }
  drawn = which;
  view = null;
  closePhoto();
  app.removeAttribute("aria-busy");
  const kind = which.split("|")[1].split(":")[0];
  ({ connecting: drawConnecting, join: drawJoin, home: drawForm, edit: drawForm, lobby: drawLobby, prepare: drawPrepare, countdown: drawCountdown, play: drawRound, result: drawResult, over: drawOver })[kind]();
  tick();
}

// The scoreboard above the table: you on the left in red, your opponent in blue.
function drawBoard() {
  const board = el("duel-board");
  const on = room && ["prepare", "play", "result", "over"].includes(room.phase) && !editing;
  board.hidden = !on;
  // Leaving in the middle of a duel; the lobby and the final score have their own button.
  el("duel-quit").hidden = !on || room.phase === "over";
  el("duel-leave").textContent = t().leave;
  if (!on) return;
  const T = t();
  const side = (slot) => {
    const p = room.players[slot];
    const r = room.round;
    const doing = p.left ? T.gone : !p.online ? T.offline : r && room.phase !== "over" && r.puzzle ? DUEL_GAMES[r.game].progress(T, r, slot) : "";
    return `<div class="db-side ${slot === room.you ? "is-you" : "is-rival"}${p.online ? "" : " is-off"}"><b>${name(p)}</b><small>${esc(doing)}</small></div>`;
  };
  const score = [room.players[room.you].score, rival().score];
  board.innerHTML = `${side(room.you)}<div class="db-mid"><span class="db-score">${score[0]} - ${score[1]}</span><span class="db-clock" data-clock></span>
    <small>${room.phase === "over" ? T.title : `${T.round(room.round.n + 1, room.rounds)} · ${esc(label(room.round.game))}`}</small></div>${side(1 - room.you)}`;
  drawClock();
}

function drawClock() {
  const clock = document.querySelector("[data-clock]");
  if (!clock || clock.closest("main")) return;
  const r = room?.round;
  const left = room?.phase === "play" && now() >= r.startAt ? Math.max(0, Math.ceil((r.endAt - now()) / 1000)) : null;
  const text = left === null ? "" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  if (clock.textContent !== text) clock.textContent = text;
  clock.classList.toggle("is-late", left !== null && left <= 10);
}

// The line over the table while the connection is down.
function drawStatus(slow) {
  const box = el("duel-status");
  box.hidden = !net || online;
  box.textContent = slow ? t().slow : t().connecting;
}

const drawConnecting = () => { app.innerHTML = `<p class="loading">${t().connecting}</p>`; };
const errorHtml = () => (error ? `<p class="duel-error" role="alert">${t().error[error] || error}</p>` : "");
const nameField = () => `<label class="duel-field"><span>${t().name}</span><input id="duel-name" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}"></label>`;

// The name is asked for once; without one the box is pointed out.
function takeName() {
  const input = el("duel-name");
  const value = input.value.trim();
  if (!value) { input.focus(); input.classList.add("is-missing"); return false; }
  prefs.name = value;
  save(local, PREFS, prefs);
  return true;
}

// The setup card: opening a room, or the host changing one.
function drawForm() {
  const T = t();
  const draft = editing ? structuredClone(room.settings) : { game: prefs.game, rounds: prefs.rounds, scope: playable(prefs.scope) };
  const chips = (key, values, text) => `<div class="duel-chips" role="radiogroup">${values.map((v) => `<button type="button" role="radio" aria-checked="${draft[key] === v}" data-set="${key}" data-value="${v}">${esc(text(v))}</button>`).join("")}</div>`;
  const pickCtx = () => ({ data: graph.data, teams, leagues, homeLeague: (id) => homeLeague(graph, id), lang });
  const startOf = { team: () => ({ kind: "team", id: POPULAR.find((id) => teams.includes(id)) ?? teams[0] }), league: () => ({ kind: "league", id: leagues[0] }), all: () => ({ kind: "all" }) };

  const paint = () => {
    const typed = el("duel-name")?.value;
    app.innerHTML = `<section class="setup duel-form">
      <h2>${editing ? T.edit : T.title}</h2>
      ${editing ? "" : `<p class="setup-lead">${T.lead}</p>${errorHtml()}${nameField()}`}
      <h3>${T.game}</h3>${chips("game", GAMES, label)}
      <h3>${T.level}</h3>${levelsHtml(draft.scope, lang)}${pickHtml(draft.scope, pickCtx())}
      <h3>${T.length}</h3>${chips("rounds", [3, 5], T.rounds)}
      <button type="button" class="setup-start" data-go>${editing ? T.save : T.create}</button>
      ${editing ? `<p><button type="button" data-cancel>${T.cancel}</button></p>` : `<form class="duel-code"><span>${T.haveCode}</span><input name="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${T.codePh}" aria-label="${T.code}"><button>${T.join}</button></form>`}
    </section>`;
    if (typed !== undefined && el("duel-name")) el("duel-name").value = typed;
  };
  paint();

  app.onchange = (e) => {
    if (e.target.matches("[data-scope-pick]")) draft.scope = { kind: draft.scope.kind, id: draft.scope.kind === "team" ? Number(e.target.value) : e.target.value };
  };
  app.onsubmit = (e) => {
    e.preventDefault();
    const code = e.target.code.value.trim().toUpperCase();
    if (code.length === 5 && takeName()) enter({ t: "join", code, name: prefs.name });
  };
  app.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.set) { draft[b.dataset.set] = b.dataset.set === "rounds" ? Number(b.dataset.value) : b.dataset.value; paint(); }
    else if (b.dataset.kind) { if (b.dataset.kind !== draft.scope.kind) { draft.scope = startOf[b.dataset.kind](); paint(); } }
    else if (b.dataset.cancel !== undefined) { editing = false; draw(); }
    else if (b.dataset.go !== undefined) {
      if (!editing && !takeName()) return;
      Object.assign(prefs, draft);
      save(local, PREFS, prefs);
      if (editing) { editing = false; net.send({ t: "settings", settings: draft }); draw(); }
      else enter({ t: "create", name: prefs.name, settings: draft });
    }
  };
}

// Opened from a friend's link.
function drawJoin() {
  const T = t();
  app.innerHTML = `<section class="setup duel-form"><h2>${T.invited}</h2><p class="setup-lead">${T.lead}</p>${errorHtml()}
    <form class="duel-join">${nameField()}<button class="setup-start">${T.joinRoom}</button></form>
    <p><button type="button" data-own>${T.ownRoom}</button></p></section>`;
  app.onsubmit = (e) => {
    e.preventDefault();
    if (takeName()) enter({ t: "join", code: codeInUrl(), name: prefs.name });
  };
  app.onclick = (e) => { if (e.target.closest("[data-own]")) exit(); };
}

const settingsLine = () => {
  const s = room.settings;
  return [label(s.game), scopeLabel(graph.data, playable(s.scope), lang), t().rounds(s.rounds)].map(esc).join(" · ");
};

function drawLobby() {
  const T = t();
  const host = room.you === 0;
  const both = room.players.every(Boolean);
  const seatHtml = (slot) => {
    const p = room.players[slot];
    if (!p) return `<li class="is-empty">${T.empty}</li>`;
    return `<li class="${slot === room.you ? "is-you" : "is-rival"}"><b>${name(p)}</b> <small>${slot === room.you ? T.you : p.online ? "" : T.offline}</small></li>`;
  };
  app.innerHTML = `<section class="setup duel-lobby">
    <h2>${host ? T.lobby : T.lobbyGuest}</h2>
    <p class="setup-lead">${both ? (host ? T.lobbyBoth : T.hostStarts(name(room.players[0]))) : T.lobbyLead}</p>
    <div class="duel-ticket led"><span>${T.code}</span><b>${room.code}</b></div>
    ${both ? "" : `<p class="duel-invite"><button type="button" data-copy>${T.copy}</button>${navigator.share ? ` <button type="button" data-send>${T.share}</button>` : ""}</p><p class="share-note" role="status"></p>`}
    <ul class="duel-seats">${seatHtml(0)}${seatHtml(1)}</ul>
    <p class="duel-settings">${settingsLine()}${host ? ` <button type="button" data-edit>${T.edit}</button>` : ""}</p>
    ${host ? `<button type="button" class="setup-start" data-start${both && room.players[1].online ? "" : " disabled"}>${T.start}</button>` : ""}
    <p><button type="button" data-leave>${T.leave}</button></p>
  </section>`;
  app.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.start !== undefined) net.send({ t: "start" });
    else if (b.dataset.edit !== undefined) { editing = true; draw(); }
    else if (b.dataset.leave !== undefined) leave();
    else if (b.dataset.send !== undefined) navigator.share({ text: T.shareText(prefs.name), url: roomUrl() }).catch(() => {});
    else if (b.dataset.copy !== undefined) {
      const note = app.querySelector(".share-note");
      try { await navigator.clipboard.writeText(roomUrl()); note.textContent = T.copied; }
      catch { note.textContent = `${T.copyFail}: ${room.code}`; }
    }
  };
}

el("duel-leave").onclick = () => { if (confirm(t().leaveSure)) leave(); };

function leave() {
  net.send({ t: "leave" });
  exit();
}

function drawPrepare() {
  app.onclick = null;
  finished = false;
  app.innerHTML = `<p class="loading">${t().preparing}</p>`;
}

// "3, 2, 1" with the rule of the game on screen.
function drawCountdown() {
  app.onclick = null;
  finished = false;
  const { game } = room.round;
  app.innerHTML = `<section class="duel-count"><h2>${esc(label(game))}</h2><p>${t().rule[game]}</p><b data-count aria-live="assertive"></b></section>`;
}

function drawRound() {
  app.onclick = null;
  const r = room.round;
  const n = r.n;
  finished = !!r.finished[room.you];
  app.innerHTML = playCols("", "");
  view = DUEL_GAMES[r.game].view({
    ...ctx(), puzzle: r.puzzle, saved: r.progress[room.you],
    done: () => finished,
    progress: (data) => net.send({ t: "progress", round: n, data }),
    claim: (key) => net.send({ t: "claim", round: n, key }),
    finish(value, data, perfect = false) {
      if (finished) return;
      finished = true;
      net.send({ t: "finish", round: n, value, data, perfect });
    },
  });
  // The search box takes the focus, unless you are in the middle of a message.
  const typing = chat.typing();
  view.mount(app.querySelector(".play-state"), app.querySelector(".play-move"));
  if (typing) chat.focus();
  view.update?.(r);
  // On phones the table's top may be off screen after the last round's card.
  el("duel-board").scrollIntoView({ block: "nearest" });
}

function resultHead(kicker, title, cls, text = "") {
  return `<header class="result-head"><p class="result-kicker">${kicker}</p><h2>${title}</h2>${text ? `<p class="result-summary">${text}</p>` : ""}</header>`;
}

function drawResult() {
  const T = t();
  const r = room.round;
  const mine = r.winner === room.you;
  const me = room.players[room.you];
  const title = r.winner === null ? T.nobody : mine ? T.won : T.lost(name(rival()));
  app.innerHTML = `<section class="result-card duel-result ${mine ? "is-won" : "is-lost"}">
      ${resultHead(`${T.round(r.n + 1, room.rounds)} · ${esc(label(r.game))}`, title)}
      <p class="duel-ready">${me.ready ? T.waitRival : `<button type="button" data-ready>${T.ready}</button>`} <b data-next></b>${rival().ready && !me.ready ? `<br><small>${T.rivalReady}</small>` : ""}</p>
    </section>
    <div class="duel-reveal"><h3>${T.answer}</h3>${DUEL_GAMES[r.game].answer(ctx(), r)}</div>`;
  app.onclick = (e) => { if (e.target.closest("[data-ready]")) net.send({ t: "ready" }); };
}

function drawOver() {
  const T = t();
  const me = room.players[room.you];
  const other = rival();
  const left = room.forfeit;
  const won = left !== null ? left !== room.you : me.score > other.score;
  const title = won ? T.overWon : left === null && me.score === other.score ? T.overDraw : T.overLost(name(other));
  const text = left === null ? "" : left === room.you ? T.forfeitYou : T.forfeitRival(name(other));
  const again = !other.left;
  app.innerHTML = `<section class="result-card duel-result ${won ? "is-won" : "is-lost"}">
      ${resultHead(T.title, title, "", text)}
      <p class="duel-final">${me.score} - ${other.score}</p>
      <div class="result-actions">
        ${again ? (me.ready ? `<p>${T.waitRival}</p>` : `<button type="button" data-ready>${T.rematch}</button>`) : `<button type="button" data-new>${T.newRoom}</button>`}
        ${again && room.you === 0 ? `<button type="button" data-edit>${T.edit}</button>` : ""}
      </div>
      <p class="duel-ready">${again && other.ready && !me.ready ? `<small>${T.rivalReady}</small><br>` : ""}<button type="button" data-leave>${T.leave}</button></p>
    </section>`;
  app.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.ready !== undefined) net.send({ t: "ready" });
    else if (b.dataset.edit !== undefined) { editing = true; draw(); }
    else if (b.dataset.leave !== undefined || b.dataset.new !== undefined) leave();
  };
}

// Ten times a second: the clocks, and the round's own time.
function tick() {
  if (!room || !ready) return;
  drawClock();
  if (room.phase === "play") {
    const ms = now() - room.round.startAt;
    if (ms >= 0 && !view) return draw(); // the countdown is over
    if (ms < 0) {
      const count = app.querySelector("[data-count]");
      const text = String(Math.ceil(-ms / 1000));
      if (count && count.textContent !== text) count.textContent = text;
    } else view.tick?.(ms);
  } else if (room.phase === "result") {
    const next = app.querySelector("[data-next]");
    if (next) next.textContent = `0:${String(Math.max(0, Math.ceil((room.nextAt - now()) / 1000))).padStart(2, "0")}`;
  }
}
setInterval(tick, 100);

// A view that moves all the time (the quiz's commentary) goes frame by frame.
// The ten a second above keep it going in a tab that is out of sight.
requestAnimationFrame(function frame() {
  requestAnimationFrame(frame);
  if (view?.smooth && room?.phase === "play") view.tick(now() - room.round.startAt);
});

// ---------- start ----------

initLayout((next) => { lang = next; document.title = t().docTitle; drawStatus(false); draw(); });
document.title = t().docTitle;
// Walking away from a duel on a link is easy to do by accident.
window.addEventListener("beforeunload", (e) => { if (room && ["prepare", "play"].includes(room.phase)) e.preventDefault(); });
window.addEventListener("hashchange", () => {
  if (codeInUrl() && codeInUrl() !== room?.code) { net?.close(); net = null; room = null; seat = null; error = null; draw(); }
});

wakeServer();
const [g, data] = await Promise.all([loadGraph(), loadJson("matches")]);
graph = g;
ctxBase = { graph, matches: data.matches, positions: data.positions, index: playerIndex(graph) };
// Teams and leagues every one of the four games has puzzles for.
const choices = scopeChoices(quizPool(data.matches));
const inCareer = new Set(careerTeams(graph));
teams = choices.teams.filter((id) => inCareer.has(id));
leagues = choices.leagues.filter((id) => LEAGUES.includes(id));
ready = true;
// A reload in the middle of a duel goes straight back to it.
if (seat && seat.code === codeInUrl()) enter({ t: "join", name: prefs.name, ...seat });
else { seat = null; draw(); }
