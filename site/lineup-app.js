import { el, esc, getLang, setLang, loadGraph, loadJson, avatar, flag, initials, dottedInitials, seasonLabel, dailySeed, rng, playerIndex, playerSearch, playCols } from "./common.js";
import { initLayout } from "./layout.js";
import { getDaily, recordDaily, resultCard, wireResultCard } from "./daily.js";
import { formationRows, pickLineup, hiddenPlayers, HIDDEN, matchesInScope, scopeChoices, famousMatches } from "./matches.js";
import { dailyFame, scopeController, homeLeague } from "./scope.js";
import { initModes } from "./modes.js";

const TEXT = {
  tr: {
    daily: "Günün kadrosu", free: "Serbest", lang: "EN",
    task: (team, n) => `<b>${team}</b> bu maça hangi 11'le çıktı? ${n} oyuncu eksik, onları bul.`,
    search: "Oyuncu adı yaz…",
    found: (n) => `${n}/${HIDDEN} bulundu`,
    stats: (w, h) => `${w} yanlış, ${h} ipucu`,
    notHere: (name) => `${name} bu ilk 11'de yok.`,
    already: (name) => `${name} zaten sahada.`,
    hintTip: "Boş bir yere tıklarsan oyuncunun uyruğu ve baş harfleri görünür.",
    won: "Tebrikler, ilk 11 tamam!",
    giveUp: "Pes et", again: "Yeni maç",
    note: "Önemli maçlar: büyük kulüplerin lig maçları, Şampiyonlar Ligi son 16 ve sonrası, Avrupa Ligi çeyrek final ve sonrası, Türk kulüplerinin Avrupa maçları.",
    pens: (a, b) => `(penaltılar ${a}-${b})`,
  },
  en: {
    daily: "Daily lineup", free: "Free play", lang: "TR",
    task: (team, n) => `Which XI did <b>${team}</b> start with? ${n} players are missing: find them.`,
    search: "Type a player's name…",
    found: (n) => `${n}/${HIDDEN} found`,
    stats: (w, h) => `${w} wrong, ${h} hints`,
    notHere: (name) => `${name} isn't in this XI.`,
    already: (name) => `${name} is already on the pitch.`,
    hintTip: "Click an empty spot to see that player's nationality and initials.",
    won: "Well done, the XI is complete!",
    giveUp: "Give up", again: "New match",
    note: "Notable matches: league games between big clubs, Champions League from the round of 16, Europa League from the quarter-finals, and Turkish clubs in Europe.",
    pens: (a, b) => `(${a}-${b} on penalties)`,
  },
};

const state = { lang: getLang(), mode: "daily", match: null, side: 0, hidden: new Set(), found: new Set(), hinted: new Set(), wrong: 0, msg: "", gaveUp: false };
let graph, index, data, daily, scope, modes;
const T = () => TEXT[state.lang];

function newPuzzle() {
  if (modes.setupPending()) return modes.showSetup(T());
  const random = rng(state.mode === "daily" ? dailySeed("lineup") : Math.random());
  const s = state.mode === "daily" ? null : scope.get();
  const pool = s ? matchesInScope(data.matches, s) : daily;
  Object.assign(state, pickLineup(pool, random, s?.kind === "team" ? Number(s.id) : null), { found: new Set(), hinted: new Set(), wrong: 0, msg: "", gaveUp: false });
  state.hidden = hiddenPlayers(formationRows(state.match.xi[state.side], data.positions), random);
  state.already = state.mode === "daily" && !!getDaily("lineup");
  render();
}

function matchHeader(m, lang) {
  const team = (i) => `${avatar(graph.data, "teams", m.teams[i])} ${esc(graph.data.teams[m.teams[i]].name)}`;
  const pens = m.pens ? ` ${TEXT[lang].pens(...m.pens)}` : "";
  return `<div class="goal">${team(0)} <b>${m.goals[0]}–${m.goals[1]}</b> ${team(1)}${pens}<br>
    <small>${[`${esc(graph.data.leagues[m.comp])} ${seasonLabel(m.season)}`, esc(m.round), m.date.split("-").reverse().join(".")].map((x) => `<span class="nowrap">${x}</span>`).join(" · ")}</small></div>`;
}

function render() {
  const t = T();
  modes.render(t);
  el("about").textContent = t.note;
  if (state.mode === "daily" && state.already) {
    el("app").innerHTML = resultCard("lineup", state.lang, { already: true });
    el("app").removeAttribute("aria-busy");
    return wireResultCard(el("app"), "lineup", state.lang);
  }

  const m = state.match;
  const xi = m.xi[state.side];
  const team = graph.data.teams[m.teams[state.side]].name;
  const won = state.found.size === state.hidden.size;
  const done = state.gaveUp || won;
  const formation = m.formations[state.side];

  let html = matchHeader(m, state.lang);
  html += `<p>${t.task(esc(team), state.hidden.size)}${formation ? ` <small>(${formation})</small>` : ""}</p>`;
  html += `<div class="pitch">${formationRows(xi, data.positions).map((row) => `<div class="row">${row.map(([pid, num]) => {
    const p = graph.data.players[pid];
    if (!state.hidden.has(pid) || state.found.has(pid) || done) {
      const cls = !state.hidden.has(pid) ? " given" : state.found.has(pid) ? " found" : " missed";
      return `<div class="spot${cls}">${avatar(graph.data, "players", pid)}<span class="name">${esc(p.name)}</span></div>`;
    }
    const hint = state.hinted.has(pid) ? `${flag(p.nat) || "?"} ${esc(dottedInitials(p.name))}` : "&nbsp;";
    return `<button class="spot" data-hint="${pid}"><span class="shirt">${num ?? "?"}</span><span class="name">${hint}</span></button>`;
  }).join("")}</div>`).join("")}</div>`;

  let move = `<p><b>${t.found(state.found.size)}</b> · <small>${t.stats(state.wrong, state.hinted.size)}</small></p>`;
  if (won) move += `<p class="won">${t.won}</p>`;
  if (!done) {
    move += `<p class="msg">${state.msg}</p><div id="search"></div><p><small>${t.hintTip}</small></p><p><button id="give-up">${t.giveUp}</button></p>`;
  }
  if (done && state.mode === "free") move += `<p><button id="again">${t.again}</button></p>`;
  html = playCols(html, move);
  const finishedDaily = done && state.mode === "daily";
  if (finishedDaily) {
    recordDaily("lineup", { won, found: state.found.size, of: state.hidden.size, wrong: state.wrong, hints: state.hinted.size });
    layout.refresh();
    html += resultCard("lineup", state.lang);
  }
  el("app").innerHTML = html;
  el("app").removeAttribute("aria-busy");
  if (finishedDaily) wireResultCard(el("app"), "lineup", state.lang);
  if (!done) playerSearch(el("search"), graph, index, guess, t.search);
}

function guess(pid) {
  const xi = state.match.xi[state.side].map(([id]) => id);
  const name = esc(graph.data.players[pid].name);
  if (state.found.has(pid) || (xi.includes(pid) && !state.hidden.has(pid))) state.msg = T().already(name);
  else if (state.hidden.has(pid)) { state.found.add(pid); state.msg = ""; }
  else { state.wrong++; state.msg = T().notHere(name); }
  render();
}

el("app").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.hint) state.hinted.add(Number(b.dataset.hint));
  else if (b.id === "give-up") state.gaveUp = true;
  else if (b.id === "again") return newPuzzle();
  else if (b.id === "go-free") return modes.set("free");
  else return;
  render();
});
const layout = initLayout((lang) => { state.lang = lang; if (modes?.setupPending()) return modes.showSetup(T()); if (state.match) { scope.render(); render(); } });

graph = await loadGraph();
data = await loadJson("matches");
index = playerIndex(graph);
// Daily: the matches with the best-known players. Free: by scope.
daily = famousMatches(data.matches, dailyFame(graph));
const choices = scopeChoices(data.matches);
scope = scopeController("lineup", {
  container: el("scope"), data: graph.data, getTeams: () => choices.teams, getLeagues: () => choices.leagues,
  homeLeague: (id) => homeLeague(graph, id), getLang: () => state.lang, onChange: () => newPuzzle(),
  onEdit: () => modes.edit(), hints: { tr: { team: "Seçtiğin takımın maçlarından.", league: "Seçtiğin ligin maçlarından.", all: "Her ligden büyük maçlar." }, en: { team: "That team's matches.", league: "That league's matches.", all: "Big matches from every league." } },
});
modes = initModes({ state, scope, layout, onChange: newPuzzle });
scope.render();
newPuzzle();
