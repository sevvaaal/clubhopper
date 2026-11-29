import { buildGraph, teamSeasons, squad, makePuzzle, rng, pathLength, dailyChainOptions } from "./chain.js";
import { puzzleDate, getLang, el, esc, avatar, playCols } from "./common.js";
import { initLayout } from "./layout.js";
import { getDaily, recordDaily, resultCard, wireResultCard } from "./daily.js";
import { famous, scopePlayers, scopeMinutes, scopeController, homeLeague, LEAGUES } from "./scope.js";
import { initModes } from "./modes.js";

const TEXT = {
  tr: {
    daily: "Günün zinciri", free: "Serbest",
    goal: (a, b) => `<b>${a}</b> oyuncusundan <b>${b}</b> oyuncusuna ulaş.`,
    best: (n) => `En kısa zincir ${n} adım.`,
    pickTeam: (p) => `${p} ile hangi takıma gitmek istersin?`,
    pickMate: (team) => `${team} kadrosundan bir takım arkadaşı seç:`,
    back: "← Takımlara dön", undo: "Geri al", giveUp: "Pes et", again: "Yeni bulmaca",
    won: (n, best) => `Tebrikler! ${n} adımda ulaştın (en kısa: ${best}).`,
    solution: "En kısa zincir:",
    about: "Bir oyuncu, ligde ya da Avrupa kupalarında en az 1 dakika oynadığı takım-sezona sayılır.",
  },
  en: {
    daily: "Daily chain", free: "Free play",
    goal: (a, b) => `Get from <b>${a}</b> to <b>${b}</b>.`,
    best: (n) => `The shortest chain has ${n} links.`,
    pickTeam: (p) => `Which of ${p}'s teams do you want to go to?`,
    pickMate: (team) => `Pick a teammate from ${team}:`,
    back: "← Back to teams", undo: "Undo", giveUp: "Give up", again: "New puzzle",
    won: (n, best) => `Well done! You made it in ${n} links (shortest: ${best}).`,
    solution: "Shortest chain:",
    about: "A player counts for a team-season if they played at least 1 minute for that club in the league or a European cup.",
  },
};

// chain: [player, teamSeason, player, ...]; team: the team-season picked
// from the current player, whose squad is being shown.
const state = { lang: getLang(), mode: "daily", puzzle: null, chain: [], team: null, gaveUp: false };
let graph, scope, modes;

const t = () => TEXT[state.lang];

function nodeLabel(id) {
  const n = graph.nodes.get(id);
  return `${graph.data.teams[n.team].name} ${n.season}/${String(n.season + 1).slice(2)}`;
}
const playerName = (pid) => graph.data.players[pid].name;
const playerPic = (pid) => avatar(graph.data, "players", pid);
const teamPic = (nodeId) => avatar(graph.data, "teams", graph.nodes.get(nodeId).team);
const here = () => state.chain[state.chain.length - 1];

// Free play by scope:
// - team (easy): one end is a regular of that club, the other a well-known player; 2+ links
// - league (medium): one end is a regular of that league, the other a well-known player; 3+ links
// - all (hard): any of the 1000 best-known players; 3+ links
function puzzleOptions() {
  if (state.mode === "daily") return dailyChainOptions(graph);
  const s = scope.get();
  if (s.kind === "team") return { first: scopePlayers(graph, s, 30), second: famous(graph, 300), minLinks: 2 };
  if (s.kind === "league") return { first: scopePlayers(graph, s, 150), second: famous(graph, 300), minLinks: 3 };
  const known = famous(graph, 1000);
  return { first: known, second: known, minLinks: 3 };
}

function newPuzzle() {
  if (modes.setupPending()) return modes.showSetup(t());
  const seed = state.mode === "daily" ? puzzleDate() : Math.random();
  state.already = state.mode === "daily" && !!getDaily("chain");
  state.puzzle = makePuzzle(graph, rng(seed), puzzleOptions());
  state.chain = [state.puzzle.start];
  state.team = null;
  state.gaveUp = false;
  render();
}

function chainHtml(path, markLast = false) {
  return `<ol class="chain">${path
    .map((x, i) => {
      if (i % 2) return `<li class="via">↳ ${teamPic(x)} ${esc(nodeLabel(x))}</li>`;
      const cls = markLast && i === path.length - 1 ? ' class="current"' : "";
      return `<li${cls}>${playerPic(x)} ${esc(playerName(x))}</li>`;
    })
    .join("")}</ol>`;
}

const buttons = (items, attr, label, pic) =>
  `<div class="choices">${items.map((x) => `<button data-${attr}="${x}">${pic(x)} ${esc(label(x))}</button>`).join("")}</div>`;

function render() {
  const T = t();
  el("about").textContent = T.about;
  modes.render(T);
  if (state.mode === "daily" && state.already) {
    el("app").innerHTML = resultCard("chain", state.lang, { already: true });
    el("app").removeAttribute("aria-busy");
    return wireResultCard(el("app"), "chain", state.lang);
  }

  const { start, target, solution } = state.puzzle;
  const best = pathLength(solution);
  const won = here() === target;
  const done = won || state.gaveUp;

  const who = (pid) => `${playerPic(pid)} ${esc(playerName(pid))}`;
  const left = `<div class="goal">${T.goal(who(start), who(target))}<br><small>${T.best(best)}</small></div>` + chainHtml(state.chain, true);
  let html = "";

  if (won) {
    html += `<p class="won">${T.won(pathLength(state.chain), best)}</p><p>${T.solution}</p>${chainHtml(solution)}`;
  } else if (state.gaveUp) {
    html += `<p>${T.solution}</p>${chainHtml(solution)}`;
  } else if (state.team) {
    html += `<p>${T.pickMate(esc(nodeLabel(state.team)))}</p>`;
    html += buttons(squad(graph, state.team, here()), "player", playerName, playerPic);
    html += `<p><button id="back">${T.back}</button></p>`;
  } else {
    html += `<p>${T.pickTeam(esc(playerName(here())))}</p>`;
    html += buttons(teamSeasons(graph, here()), "team", nodeLabel, teamPic);
  }

  html += `<p>`;
  if (!done && state.chain.length > 1) html += `<button id="undo">${T.undo}</button> `;
  if (!done) html += `<button id="give-up">${T.giveUp}</button> `;
  if (done && state.mode === "free") html += `<button id="again">${T.again}</button>`;
  html += `</p>`;
  html = playCols(left, html);
  const finishedDaily = done && state.mode === "daily";
  if (finishedDaily) {
    recordDaily("chain", { won, links: pathLength(state.chain), best });
    layout.refresh();
    html += resultCard("chain", state.lang);
  }

  el("app").innerHTML = html;
  el("app").removeAttribute("aria-busy");
  if (finishedDaily) wireResultCard(el("app"), "chain", state.lang);
}

el("app").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.team) state.team = b.dataset.team;
  else if (b.dataset.player) {
    state.chain.push(state.team, Number(b.dataset.player));
    state.team = null;
  } else if (b.id === "back") state.team = null;
  else if (b.id === "undo") {
    state.chain.splice(-2);
    state.team = null;
  } else if (b.id === "give-up") state.gaveUp = true;
  else if (b.id === "again") return newPuzzle();
  else if (b.id === "go-free") return modes.set("free");
  else if (b.dataset.share !== undefined) return;
  render();
});
const layout = initLayout((lang) => { state.lang = lang; if (modes?.setupPending()) return modes.showSetup(t()); if (state.puzzle) { scope.render(); render(); } });

graph = buildGraph(await (await fetch("data/game.json")).json());
// Clubs from our eight leagues with a real squad history; European-cup-only clubs are left out.
const teams = [...new Set([...graph.nodes.values()].map((n) => n.team))]
  .filter((id) => homeLeague(graph, id) && scopeMinutes(graph, { kind: "team", id }).size >= 40);
scope = scopeController("chain", {
  container: el("scope"), data: graph.data, getTeams: () => teams, getLeagues: () => LEAGUES.filter((lg) => graph.data.leagues[lg]),
  homeLeague: (id) => homeLeague(graph, id), getLang: () => state.lang, onChange: () => newPuzzle(),
  onEdit: () => modes.edit(), hints: { tr: { team: "Oyunculardan biri o takımdan.", league: "Oyunculardan biri o ligden.", all: "Her kulüpten tanınmış oyuncular." }, en: { team: "One of the players is from that team.", league: "One of the players is from that league.", all: "Well-known players from any club." } },
});
modes = initModes({ state, scope, layout, onChange: newPuzzle });
scope.render();
newPuzzle();
