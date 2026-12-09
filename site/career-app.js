import { el, esc, getLang, setLang, loadGraph, loadJson, avatar, dailySeed, rng, playerIndex, playerSearch, playCols } from "./common.js";
import { initLayout } from "./layout.js";
import { getDaily, recordDaily, resultCard, wireResultCard } from "./daily.js";
import { careerPool, scopeCareerPool, careerTeams, pickPlayer, MAX_GUESSES, HINTS } from "./career.js";
import { dailyFame, scopeController, homeLeague, LEAGUES } from "./scope.js";
import { initModes } from "./modes.js";
import { careerList, hintList } from "./views.js";
import "./photo.js"; // the photo hint opens large

const TEXT = {
  tr: {
    daily: "Günün kariyeri", free: "Serbest", lang: "EN",
    intro: "Bu kariyer kimin? Kulüpleri ve sezonları en eskiden yeniye.",
    note: "Yalnızca kapsadığımız ligler ve Avrupa kupaları görünür (2010'dan beri). Aradaki boşluk başka bir ligde oynadığı anlamına gelebilir.",
    search: "Oyuncu adı yaz…",
    left: (n) => `${n} tahmin hakkın kaldı.`,
    wrongs: "Yanlış tahminler:",
    won: (n) => `Tebrikler! ${n}. tahminde bildin.`,
    lost: "Bu sefer olmadı. Cevap:",
    giveUp: "Pes et", again: "Yeni oyuncu",
  },
  en: {
    daily: "Daily career", free: "Free play", lang: "TR",
    intro: "Whose career is this? Clubs and seasons, oldest first.",
    note: "Only the leagues and European cups we cover are shown (since 2010). A gap may mean they played in another league.",
    search: "Type a player's name…",
    left: (n) => `${n} guesses left.`,
    wrongs: "Wrong guesses:",
    won: (n) => `Well done! You got it on guess ${n}.`,
    lost: "Not this time. The answer:",
    giveUp: "Give up", again: "New player",
  },
};

const state = { lang: getLang(), mode: "daily", answer: null, guesses: [], done: false };
let graph, index, positions, scope, modes;
const T = () => TEXT[state.lang];

function newPuzzle() {
  if (modes.setupPending()) return modes.showSetup(T());
  const random = rng(state.mode === "daily" ? dailySeed("career") : Math.random());
  state.answer = pickPlayer(currentPool(), random);
  state.guesses = [];
  state.done = false;
  state.already = state.mode === "daily" && !!getDaily("career");
  render();
}

function render() {
  const t = T();
  modes.render(t);
  el("about").textContent = t.note;
  if (state.mode === "daily" && state.already) {
    el("app").innerHTML = resultCard("career", state.lang, { already: true });
    el("app").removeAttribute("aria-busy");
    return wireResultCard(el("app"), "career", state.lang);
  }

  const won = state.guesses.includes(state.answer);
  const wrong = state.guesses.filter((g) => g !== state.answer);
  const shown = state.done ? HINTS.length : Math.min(wrong.length, HINTS.length);

  let html = `<p>${t.intro}</p>${careerList(graph, state.answer, state.lang)}`;
  if (shown) {
    html += hintList(graph, positions, state.answer, shown, state.lang);
  }
  let move = "";
  if (wrong.length) {
    move += `<p class="guesses">${t.wrongs} ${wrong.map((g) => esc(graph.data.players[g].name)).join(", ")}</p>`;
  }
  const who = `${avatar(graph.data, "players", state.answer)} <b>${esc(graph.data.players[state.answer].name)}</b>`;
  if (won) move += `<p class="won">${t.won(state.guesses.length)}</p><p>${who}</p>`;
  else if (state.done) move += `<p>${t.lost} ${who}</p>`;
  else move += `<div id="search"></div><p><small>${t.left(MAX_GUESSES - state.guesses.length)}</small> <button id="give-up">${t.giveUp}</button></p>`;
  if (state.done && state.mode === "free") move += `<p><button id="again">${t.again}</button></p>`;
  html = playCols(html, move);
  const finishedDaily = state.done && state.mode === "daily";
  if (finishedDaily) {
    recordDaily("career", { won, guesses: state.guesses.length });
    layout.refresh();
    html += resultCard("career", state.lang);
  }
  el("app").innerHTML = html;
  el("app").removeAttribute("aria-busy");
  if (finishedDaily) wireResultCard(el("app"), "career", state.lang);

  if (!state.done) playerSearch(el("search"), graph, index, guess, t.search);
}

function guess(pid) {
  if (state.guesses.includes(pid)) return;
  state.guesses.push(pid);
  if (pid === state.answer || state.guesses.length >= MAX_GUESSES) state.done = true;
  render();
}

el("app").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b?.id === "give-up") { state.done = true; render(); }
  else if (b?.id === "again") newPuzzle();
  else if (b?.id === "go-free") modes.set("free");
});
const layout = initLayout((lang) => { state.lang = lang; if (modes?.setupPending()) return modes.showSetup(T()); if (state.answer) { scope.render(); render(); } });

graph = await loadGraph();
positions = (await loadJson("matches")).positions;
index = playerIndex(graph);

const pools = new Map();
function currentPool() {
  const s = state.mode === "daily" ? { kind: "daily" } : scope.get();
  const key = `${s.kind}:${s.id ?? ""}`;
  if (!pools.has(key)) pools.set(key, s.kind === "daily" ? careerPool(graph, { size: 400, rank: dailyFame(graph) }) : scopeCareerPool(graph, s));
  return pools.get(key);
}
const teams = careerTeams(graph);
scope = scopeController("career", {
  container: el("scope"), data: graph.data, getTeams: () => teams, getLeagues: () => LEAGUES.filter((lg) => graph.data.leagues[lg]),
  homeLeague: (id) => homeLeague(graph, id), getLang: () => state.lang, onChange: () => newPuzzle(),
  onEdit: () => modes.edit(), hints: { tr: { team: "Oyuncu o takımda oynamış.", league: "Oyuncu o ligde oynamış.", all: "Her kulüpten, her ligden." }, en: { team: "The player played for that team.", league: "The player played in that league.", all: "Any club, any league." } },
});
modes = initModes({ state, scope, layout, onChange: newPuzzle });
scope.render();
newPuzzle();
