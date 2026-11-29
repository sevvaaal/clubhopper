import { el, esc, getLang, setLang, loadGraph, loadJson, avatar, flag, initials, dottedInitials, seasonLabel, dailySeed, rng, playerIndex, playerSearch, playCols } from "./common.js";
import { initLayout } from "./layout.js";
import { getDaily, recordDaily, resultCard, wireResultCard } from "./daily.js";
import { career, careerPool, pickPlayer, MAX_GUESSES, HINTS } from "./career.js";
import { dailyFame, scopeMinutes, scopeController, homeLeague, LEAGUES } from "./scope.js";
import { initModes } from "./modes.js";

const POS = {
  tr: { G: "Kaleci", D: "Defans", M: "Orta saha", F: "Forvet" },
  en: { G: "Goalkeeper", D: "Defender", M: "Midfielder", F: "Forward" },
};
const TEXT = {
  tr: {
    daily: "Günün kariyeri", free: "Serbest", lang: "EN",
    intro: "Bu kariyer kimin? Kulüpleri ve sezonları en eskiden yeniye.",
    note: "Yalnızca kapsadığımız ligler ve Avrupa kupaları görünür (2010'dan beri). Aradaki boşluk başka bir ligde oynadığı anlamına gelebilir.",
    gap: "… başka bir lig",
    apps: (n) => `${n} maç`,
    search: "Oyuncu adı yaz…",
    left: (n) => `${n} tahmin hakkın kaldı.`,
    wrongs: "Yanlış tahminler:",
    hint: { position: "Mevki", nat: "Uyruk", born: "Doğum yılı", initials: "Baş harfler", photo: "Fotoğraf" },
    won: (n) => `Tebrikler! ${n}. tahminde bildin.`,
    lost: "Bu sefer olmadı. Cevap:",
    giveUp: "Pes et", again: "Yeni oyuncu",
  },
  en: {
    daily: "Daily career", free: "Free play", lang: "TR",
    intro: "Whose career is this? Clubs and seasons, oldest first.",
    note: "Only the leagues and European cups we cover are shown (since 2010). A gap may mean they played in another league.",
    gap: "… another league",
    apps: (n) => `${n} apps`,
    search: "Type a player's name…",
    left: (n) => `${n} guesses left.`,
    wrongs: "Wrong guesses:",
    hint: { position: "Position", nat: "Nationality", born: "Born", initials: "Initials", photo: "Photo" },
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

function hintValue(kind) {
  const p = graph.data.players[state.answer];
  if (kind === "position") return POS[state.lang][positions[state.answer]] || "?";
  if (kind === "nat") return p.nat?.trim() ? flag(p.nat, { withName: true }) : "?";
  if (kind === "born") return p.born?.slice(0, 4) || "?";
  if (kind === "initials") return dottedInitials(p.name);
  return avatar(graph.data, "players", state.answer);
}

function careerHtml() {
  const spells = career(graph, state.answer);
  let html = `<ol class="career">`;
  spells.forEach((s, i) => {
    if (i && s.from - spells[i - 1].to > 1) html += `<li class="gap">${T().gap}</li>`;
    const team = graph.data.teams[s.team];
    const years = s.from === s.to ? seasonLabel(s.from) : `${seasonLabel(s.from)}–${seasonLabel(s.to).slice(-2)}`;
    html += `<li><span class="years">${years}</span>${avatar(graph.data, "teams", s.team)} ${esc(team.name)} <small>${T().apps(s.apps)}</small></li>`;
  });
  return html + `</ol>`;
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

  let html = `<p>${t.intro}</p>${careerHtml()}`;
  if (shown) {
    html += `<ul class="hints">${HINTS.slice(0, shown).map((h) => `<li>${t.hint[h]}: <b>${hintValue(h)}</b></li>`).join("")}</ul>`;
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

// Who can be the answer. Everyone in a pool played for at least 3 clubs.
// - daily: the daily players (best-known overall plus Süper Lig stars)
// - team (easy): played for that club; its 60 biggest names there
// - league (medium): played in that league; its 300 biggest names there
// - all (hard): the 1500 with the most minutes
const pools = new Map();
function currentPool() {
  const s = state.mode === "daily" ? { kind: "daily" } : scope.get();
  const key = `${s.kind}:${s.id ?? ""}`;
  if (!pools.has(key)) {
    if (s.kind === "daily") pools.set(key, careerPool(graph, { size: 400, rank: dailyFame(graph) }));
    else if (s.kind === "all") pools.set(key, careerPool(graph));
    else pools.set(key, careerPool(graph, { size: s.kind === "team" ? 60 : 300, rank: scopeMinutes(graph, s) }));
  }
  return pools.get(key);
}
// Clubs with at least 15 possible answers.
const answersAt = new Map(); // team -> players with 3+ clubs who played there
for (const nodeIds of graph.playerNodes.values()) {
  const clubs = new Set(nodeIds.map((id) => graph.nodes.get(id).team));
  if (clubs.size >= 3) for (const t of clubs) answersAt.set(t, (answersAt.get(t) || 0) + 1);
}
const teams = [...answersAt].filter(([id, n]) => n >= 15 && homeLeague(graph, id)).map(([id]) => id);
scope = scopeController("career", {
  container: el("scope"), data: graph.data, getTeams: () => teams, getLeagues: () => LEAGUES.filter((lg) => graph.data.leagues[lg]),
  homeLeague: (id) => homeLeague(graph, id), getLang: () => state.lang, onChange: () => newPuzzle(),
  onEdit: () => modes.edit(), hints: { tr: { team: "Oyuncu o takımda oynamış.", league: "Oyuncu o ligde oynamış.", all: "Her kulüpten, her ligden." }, en: { team: "The player played for that team.", league: "The player played in that league.", all: "Any club, any league." } },
});
modes = initModes({ state, scope, layout, onChange: newPuzzle });
scope.render();
newPuzzle();
