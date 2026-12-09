import { el, esc, getLang, setLang, loadGraph, loadJson, avatar, seasonLabel, dailySeed, rng, playCols } from "./common.js";
import { initLayout } from "./layout.js";
import { getDaily, recordDaily, resultCard, wireResultCard } from "./daily.js";
import { quizPool, quizOptions, matchFeed, quizPoints, matchesInScope, scopeChoices, famousMatches } from "./matches.js";
import { lineText as commentaryLine, lineHtml } from "./commentary.js";
import { dailyFame, scopeController, homeLeague } from "./scope.js";
import { initModes } from "./modes.js";

// The match is told as a live text commentary: the clock runs, each event is
// typed out as it happens, and the player picks the match from four options
// whenever they think they know it. Earlier answers score more.

const TEXT = {
  tr: {
    daily: "Günün maçı", free: "Serbest", lang: "EN",
    ask: "Bu hangi maç?",
    home: "ev sahibi", away: "deplasman",
    live: "Canlı", ht: "Devre arası", ft: "Maç sonu",
    pause: "Duraklat", resume: "Devam et", fast: "Hızlandır", slow: "Normal hız",
    points: (n) => `Puan: ${n}`,
    rule: "Erken bilene çok puan: 30. ve 60. dakikada ve maç bitince 1 puan düşer. Her yanlış şık da 1 puan götürür.",
    won: (n) => `Doğru! ${n} puan aldın.`,
    lost: "Bilemedin. Doğru cevap:",
    again: "Yeni maç",
  },
  en: {
    daily: "Daily match", free: "Free play", lang: "TR",
    ask: "Which match is this?",
    home: "home", away: "away",
    live: "Live", ht: "Half-time", ft: "Full-time",
    pause: "Pause", resume: "Resume", fast: "Speed up", slow: "Normal speed",
    points: (n) => `Points: ${n}`,
    rule: "Answer early for more points: you lose 1 at the 30th and 60th minute and at full-time, and 1 for every wrong pick.",
    won: (n) => `Correct! You scored ${n}.`,
    lost: "Not this time. The answer:",
    again: "New match",
  },
};

// Pace of the commentary, in milliseconds.
const PACE = {
  normal: { minute: 45, char: 22, pause: 1100 },
  fast: { minute: 12, char: 6, pause: 350 },
};
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  lang: getLang(), mode: "daily", match: null, options: [], feed: [],
  shown: 0,       // feed items fully on screen
  typing: -1,     // index of the item being typed, or -1
  clock: 0, score: [0, 0], finished: false,
  wrong: new Set(), done: false, won: false, paused: false, fast: false,
};
let graph, pool, daily, scope, modes, run = 0;
const T = () => TEXT[state.lang];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const teamName = (id) => esc(graph.data.teams[id].name);

const lineText = (item) => commentaryLine(item, { graph, match: state.match, lang: state.lang });

const status = () => {
  const t = T();
  if (state.finished || state.done) return t.ft;
  const last = state.feed[state.shown - 1];
  return last?.kind === "half" && state.clock <= 45 ? t.ht : t.live;
};
const points = () => quizPoints(state.clock, state.finished, state.wrong.size);

function renderBoard() {
  const t = T();
  el("clock").textContent = state.finished || state.done ? "" : `${state.clock}'`;
  el("state").textContent = status();
  el("score").textContent = `${state.score[0]} - ${state.score[1]}`;
  el("points").textContent = t.points(points());
}

function render() {
  const t = T();
  modes.render(t);
  el("about").textContent = t.rule;
  if (state.mode === "daily" && state.already) {
    el("app").innerHTML = resultCard("quiz", state.lang, { already: true });
    el("app").removeAttribute("aria-busy");
    return wireResultCard(el("app"), "quiz", state.lang);
  }

  const m = state.match;
  const upto = state.done ? state.feed.length : state.shown + (state.typing >= 0 ? 1 : 0);
  let html = `<div class="board">
      <p class="comp">${esc(graph.data.leagues[m.comp])} ${seasonLabel(m.season)}</p>
      <div class="scoreline"><span>${t.home}</span><b id="score"></b><span>${t.away}</span></div>
      <p class="clockline"><span id="state" class="live"></span> <b id="clock"></b> <span id="points" class="pts"></span></p>
    </div>
    <ol class="feed" id="feed" aria-live="polite">${state.feed.slice(0, upto).map((item, i) => lineHtml(item, i, lineText(item))).join("")}</ol>`;
  if (!state.done) {
    html += `<p class="feed-controls"><button id="pause">${state.paused ? t.resume : t.pause}</button> <button id="speed">${state.fast ? t.slow : t.fast}</button></p>`;
  }
  let move = `<p><b>${t.ask}</b></p><div class="options">${state.options.map((o) => {
    const cls = state.wrong.has(o.id) ? "wrong" : state.done && o === m ? "right" : "";
    const off = state.done || state.wrong.has(o.id) ? " disabled" : "";
    return `<button class="${cls}" data-pick="${o.id}"${off}>${avatar(graph.data, "teams", o.teams[0])} ${teamName(o.teams[0])} – ${teamName(o.teams[1])} ${avatar(graph.data, "teams", o.teams[1])}</button>`;
  }).join("")}</div>`;
  if (state.done && state.won) move += `<p class="won">${t.won(points())}</p>`;
  else if (state.done) move += `<p>${t.lost} <b>${teamName(m.teams[0])} ${m.goals[0]}–${m.goals[1]} ${teamName(m.teams[1])}</b></p>`;
  if (state.done && state.mode === "free") move += `<p><button id="again">${t.again}</button></p>`;
  html = playCols(html, move);
  const finishedDaily = state.done && state.mode === "daily";
  if (finishedDaily) {
    recordDaily("quiz", { won: state.won, points: state.won ? points() : 0, wrong: state.wrong.size });
    layout.refresh();
    html += resultCard("quiz", state.lang);
  }
  el("app").innerHTML = html;
  el("app").removeAttribute("aria-busy");
  if (finishedDaily) wireResultCard(el("app"), "quiz", state.lang);
  renderBoard();
  scrollFeed();
}

function scrollFeed() {
  const feed = el("feed");
  if (feed) feed.scrollTop = feed.scrollHeight;
}

async function waitWhilePaused(id) {
  while (state.paused && id === run) await sleep(120);
}

// Runs the commentary until the feed ends, the player answers, or a new match starts.
async function stream(id) {
  const live = () => id === run && !state.done;
  while (live() && state.shown < state.feed.length) {
    const item = state.feed[state.shown];
    const pace = state.fast ? PACE.fast : PACE.normal;
    // run the clock up to this event
    while (live() && state.clock < item.minute) {
      await waitWhilePaused(id);
      state.clock = reducedMotion ? item.minute : state.clock + 1;
      renderBoard();
      if (!reducedMotion) await sleep(state.fast ? PACE.fast.minute : PACE.normal.minute);
    }
    if (!live()) return;
    // type the line out
    state.typing = state.shown;
    const i = state.shown;
    el("feed").insertAdjacentHTML("beforeend", lineHtml(item, i, ""));
    const text = lineText(item);
    for (let k = 1; k <= text.length && live() && !reducedMotion; k++) {
      await waitWhilePaused(id);
      const node = document.querySelector(`#feed li[data-i="${i}"] .txt`);
      if (!node) break;
      node.textContent = lineText(item).slice(0, k);
      scrollFeed();
      await sleep(state.fast ? PACE.fast.char : PACE.normal.char);
    }
    if (!live()) return;
    const node = document.querySelector(`#feed li[data-i="${i}"] .txt`);
    if (node) node.textContent = lineText(item);
    state.typing = -1;
    state.shown++;
    state.score = item.score;
    if (item.kind === "full") state.finished = true;
    renderBoard();
    scrollFeed();
    await sleep(pace.pause);
    await waitWhilePaused(id);
  }
}

function finish(won) {
  Object.assign(state, { done: true, won, typing: -1, shown: state.feed.length, score: [...state.match.goals] });
  render();
}

function newPuzzle() {
  run++; // the commentary of a match left behind stops
  if (modes.setupPending()) return modes.showSetup(T());
  const random = rng(state.mode === "daily" ? dailySeed("quiz") : Math.random());
  // The wrong options come from the same scope: in team mode all four are that club's matches.
  const from = state.mode === "daily" ? daily : matchesInScope(pool, scope.get());
  state.match = from[Math.floor(random() * from.length)];
  state.options = quizOptions(state.mode === "daily" ? pool : from, state.match, random);
  state.feed = matchFeed(state.match);
  Object.assign(state, { shown: 0, typing: -1, clock: 0, score: [0, 0], finished: false, wrong: new Set(), done: false, won: false, paused: false });
  state.already = state.mode === "daily" && !!getDaily("quiz");
  run++; // stops any commentary still running from the previous match
  render();
  if (!state.already) stream(run);
}

el("app").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.pick) {
    const id = Number(b.dataset.pick);
    if (id === state.match.id) return finish(true);
    state.wrong.add(id);
    if (state.wrong.size === 3 || points() === 0) return finish(false);
    b.disabled = true;
    b.classList.add("wrong");
    renderBoard();
  } else if (b.id === "pause") {
    state.paused = !state.paused;
    b.textContent = state.paused ? T().resume : T().pause;
  } else if (b.id === "speed") {
    state.fast = !state.fast;
    b.textContent = state.fast ? T().slow : T().fast;
  } else if (b.id === "again") newPuzzle();
  else if (b.id === "go-free") modes.set("free");
});
// the line being typed is redrawn and keeps typing in the new language
const layout = initLayout((lang) => { state.lang = lang; if (modes?.setupPending()) return modes.showSetup(T()); if (state.match) { scope.render(); render(); } });

graph = await loadGraph();
pool = quizPool((await loadJson("matches")).matches);
// Daily: matches with the best-known players. Free: by scope.
daily = famousMatches(pool, dailyFame(graph));
const choices = scopeChoices(pool);
scope = scopeController("quiz", {
  container: el("scope"), data: graph.data, getTeams: () => choices.teams, getLeagues: () => choices.leagues,
  homeLeague: (id) => homeLeague(graph, id), getLang: () => state.lang, onChange: () => newPuzzle(),
  onEdit: () => modes.edit(), hints: { tr: { team: "Seçtiğin takımın maçlarından.", league: "Seçtiğin ligin maçlarından.", all: "Her ligden büyük maçlar." }, en: { team: "That team's matches.", league: "That league's matches.", all: "Big matches from every league." } },
});
modes = initModes({ state, scope, layout, onChange: newPuzzle });
scope.render();
newPuzzle();
