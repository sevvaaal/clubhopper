// What a free game is drawn from: one club ("team"), one competition
// ("league") or everything ("all"). Daily puzzles always use "all" and the
// best-known players, so everyone gets the same, fair puzzle.
//
// Also the "fame" score that decides who counts as a well-known player:
// minutes played, weighted by how big the club was that season (European
// nights count double), so a regular at a big club beats a regular at a small one.

export const LEAGUES = ["super-lig", "premier-league", "la-liga", "serie-a", "bundesliga", "ligue-1", "eredivisie", "primeira-liga"];
export const CUPS = ["champions-league", "europa-league"];
// Shown first in the team list.
export const POPULAR = [645, 611, 549, 998, 541, 529, 530, 50, 40, 33, 42, 49, 157, 165, 496, 505, 489, 85, 194, 197, 209, 211, 212, 228];

const EURO = new Set(CUPS);

// fame: player id -> score. Computed once per graph.
export function fame(graph) {
  if (graph.fame) return graph.fame;
  // A club-season is "big" when the club plays in Europe that season.
  const out = new Map();
  for (const n of graph.nodes.values()) {
    const weight = n.comps.some((c) => EURO.has(c)) ? 2 : 1;
    for (const [id, , mins] of n.players) out.set(id, (out.get(id) || 0) + mins * weight);
  }
  graph.fame = out;
  return out;
}

// The best-known players, most famous first.
export function famous(graph, size) {
  const f = fame(graph);
  return [...f.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, size).map(([id]) => id);
}

// The biggest names of one league: minutes in that league, with seasons in
// Europe counting three times, so the big clubs' stars come first.
export function leagueStars(graph, league, size) {
  const out = new Map();
  for (const n of graph.nodes.values()) {
    if (!n.comps.includes(league)) continue;
    const weight = n.comps.some((c) => EURO.has(c)) ? 3 : 1;
    for (const [id, , mins] of n.players) out.set(id, (out.get(id) || 0) + mins * weight);
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, size).map(([id]) => id);
}

// Who the daily puzzles are built from: the 300 best-known players overall
// plus the 80 biggest names of the Süper Lig, who would rarely make the
// overall list. player id -> score; the Süper Lig stars score at least as
// high as the 300th, so a derby counts as a big match too.
export function dailyFame(graph) {
  if (graph.dailyFame) return graph.dailyFame;
  const f = fame(graph);
  const top = famous(graph, 300);
  const floor = f.get(top[top.length - 1]);
  const out = new Map(top.map((id) => [id, f.get(id)]));
  for (const id of leagueStars(graph, "super-lig", 80)) if (!out.has(id)) out.set(id, Math.max(f.get(id), floor));
  graph.dailyFame = out;
  return out;
}
export const dailyPlayers = (graph) => [...dailyFame(graph).keys()];

// A club's home league: the domestic league it played most seasons in, or null
// for clubs we only see in European cups.
export function homeLeague(graph, team) {
  graph.homeLeagues ??= (() => {
    const counts = new Map();
    for (const n of graph.nodes.values()) {
      for (const c of n.comps) {
        if (!LEAGUES.includes(c)) continue;
        const k = `${n.team}|${c}`;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    const best = new Map();
    for (const [k, v] of counts) {
      const [t, c] = k.split("|");
      if (!best.has(+t) || v > best.get(+t)[1]) best.set(+t, [c, v]);
    }
    return new Map([...best].map(([t, [c]]) => [t, c]));
  })();
  return graph.homeLeagues.get(Number(team)) || null;
}

// Does a team-season count for the scope?
export function nodeInScope(node, scope) {
  if (!scope || scope.kind === "all") return true;
  if (scope.kind === "team") return node.team === Number(scope.id);
  return node.comps.includes(scope.id);
}

// Minutes per player inside the scope: player id -> minutes.
export function scopeMinutes(graph, scope) {
  const out = new Map();
  for (const n of graph.nodes.values()) {
    if (!nodeInScope(n, scope)) continue;
    for (const [id, , mins] of n.players) out.set(id, (out.get(id) || 0) + mins);
  }
  return out;
}

// Players of a scope, most minutes inside it first.
export function scopePlayers(graph, scope, size) {
  return [...scopeMinutes(graph, scope).entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, size)
    .map(([id]) => id);
}

// ---------- remembering the choice ----------

const key = (game) => `clubhopper:scope:v1:${game}`;
export function loadScope(game) {
  try {
    const s = JSON.parse(localStorage.getItem(key(game)) || "null");
    if (s && ["all", "league", "team"].includes(s.kind)) return s;
  } catch {}
  return { kind: "all" };
}
export function saveScope(game, scope) {
  try { localStorage.setItem(key(game), JSON.stringify(scope)); } catch {}
}

// ---------- the setup card and the line above the game ----------
//
// Free play opens on a setup card, like Starlinked's: three levels as cards
// (team / league / all football), a drop-down for the team or league, and a
// Start button. While playing, one short line above the table says what was
// picked, with a button back to the card.

const TEXT = {
  tr: {
    label: "Kapsam", team: "Takım", league: "Lig", all: "Tüm futbol",
    level: { team: "Kolay", league: "Orta", all: "Zor" },
    pickTeam: "Takım seç", pickLeague: "Lig seç", popular: "Popüler", other: "Diğer kulüpler",
    title: "Nereden sorulsun?", lead: "Bu seçim, hangi oyuncu ve maçların geleceğini belirler.",
    start: "Başla", edit: "Değiştir",
    hint: { team: "Sorular seçtiğin takımdan gelir.", league: "Sorular seçtiğin ligden gelir.", all: "Her kulüpten, her ligden." },
  },
  en: {
    label: "Scope", team: "Team", league: "League", all: "All football",
    level: { team: "Easy", league: "Medium", all: "Hard" },
    pickTeam: "Pick a team", pickLeague: "Pick a league", popular: "Popular", other: "Other clubs",
    title: "Where should the puzzle come from?", lead: "This decides which players and matches you'll get.",
    start: "Start", edit: "Change",
    hint: { team: "The puzzle comes from your team.", league: "The puzzle comes from your league.", all: "Any club, any league." },
  },
};
const KINDS = ["team", "league", "all"];
const STARS = { team: "★☆☆", league: "★★☆", all: "★★★" };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// The three levels as cards. hint(kind) says what each one means in this game.
export function levelsHtml(scope, lang, hint = (kind) => TEXT[lang].hint[kind]) {
  const t = TEXT[lang];
  return `<div class="setup-levels" role="radiogroup" aria-label="${t.label}">${KINDS.map((k) => `
            <button type="button" class="setup-level" role="radio" aria-checked="${scope.kind === k}" data-kind="${k}">
              <span class="stars" aria-hidden="true">${STARS[k]}</span>
              <b>${t[k]}</b>
              <small><em>${t.level[k]}</em> · ${esc(hint(k))}</small>
            </button>`).join("")}
          </div>`;
}

// The labelled drop-down under the levels; nothing for all football.
export function pickHtml(scope, ctx) {
  if (scope.kind === "all") return "";
  const t = TEXT[ctx.lang];
  return `<label class="setup-pick"><span>${scope.kind === "team" ? t.pickTeam : t.pickLeague}</span>${pickerHtml(scope, ctx)}</label>`;
}

// The drop-down for a team (grouped: popular clubs, then by home league) or a league.
function pickerHtml(scope, { data, teams, leagues, homeLeague, lang }) {
  const t = TEXT[lang];
  const name = (id) => data.teams[id].name;
  if (scope.kind === "team") {
    const allowed = new Set(teams.map(Number));
    const popular = POPULAR.filter((id) => allowed.has(id));
    const groups = new Map();
    for (const id of teams) {
      const lg = homeLeague(id) || "";
      if (!groups.has(lg)) groups.set(lg, []);
      groups.get(lg).push(Number(id));
    }
    const opt = (id) => `<option value="${id}"${Number(scope.id) === id ? " selected" : ""}>${esc(name(id))}</option>`;
    const order = [...LEAGUES, ""].filter((lg) => groups.has(lg));
    return `<select data-scope-pick aria-label="${t.pickTeam}">
      ${popular.length ? `<optgroup label="${t.popular}">${popular.map(opt).join("")}</optgroup>` : ""}
      ${order.map((lg) => `<optgroup label="${esc(lg ? data.leagues[lg] : t.other)}">${groups.get(lg).sort((a, b) => name(a).localeCompare(name(b), "tr")).map(opt).join("")}</optgroup>`).join("")}
    </select>`;
  }
  if (scope.kind === "league") {
    return `<select data-scope-pick aria-label="${t.pickLeague}">${leagues.map((lg) =>
      `<option value="${lg}"${scope.id === lg ? " selected" : ""}>${esc(data.leagues[lg])}</option>`).join("")}</select>`;
  }
  return "";
}

// Keeps the choice per game, remembers the last team and league so switching
// back keeps them, draws the setup card and the line above the game.
// hints: optional { tr: {team, league, all}, en: {...} } saying what each level means in this game.
export function scopeController(game, { container, data, getTeams, getLeagues, homeLeague: home, getLang, onChange, onEdit, hints }) {
  let scope = loadScope(game);
  let lastTeam = scope.kind === "team" ? scope.id : null;
  let lastLeague = scope.kind === "league" ? scope.id : null;
  // A saved team or league that no longer qualifies falls back to "all".
  const valid = (s) => s.kind === "all"
    || (s.kind === "team" && getTeams().map(Number).includes(Number(s.id)))
    || (s.kind === "league" && getLeagues().includes(s.id));
  if (!valid(scope)) scope = { kind: "all" };
  const hint = (kind) => hints?.[getLang()]?.[kind] || TEXT[getLang()].hint[kind];
  const ctx = () => ({ data, teams: getTeams(), leagues: getLeagues(), homeLeague: home, lang: getLang() });
  // The scope a level starts on: the last team or league picked, else the first popular club / first league.
  const startOf = (kind) => {
    if (kind === "team") return { kind, id: lastTeam ?? POPULAR.find((id) => getTeams().map(Number).includes(id)) ?? Number(getTeams()[0]) };
    if (kind === "league") return { kind, id: lastLeague ?? getLeagues()[0] };
    return { kind: "all" };
  };
  const keep = (next) => {
    scope = next;
    if (next.kind === "team") lastTeam = next.id;
    if (next.kind === "league") lastLeague = next.id;
    saveScope(game, scope);
  };

  const api = {
    get: () => scope,
    // The line above the game: "★★☆ Lig · Süper Lig  [Değiştir]".
    render() {
      const t = TEXT[getLang()];
      const label = scope.kind === "all" ? "" : ` · ${esc(scopeLabel(data, scope, getLang()))}`;
      container.innerHTML = `<div class="scope-now" role="group" aria-label="${t.label}">
          <span class="stars" aria-hidden="true">${STARS[scope.kind]}</span>
          <span><b>${t[scope.kind]}</b>${label}</span>
          <button type="button" data-scope-edit>${t.edit}</button>
        </div>`;
      container.onclick = (e) => { if (e.target.closest("[data-scope-edit]")) onEdit?.(); };
    },
    show(on) { container.hidden = !on; },
    // The setup card, drawn into `target` (the table). onStart runs once the player presses Start.
    setup(target, onStart) {
      let draft = { ...scope };
      const draw = () => {
        const t = TEXT[getLang()];
        target.innerHTML = `<section class="setup" aria-labelledby="setup-title">
          <h2 id="setup-title">${t.title}</h2>
          <p class="setup-lead">${t.lead}</p>
          ${levelsHtml(draft, getLang(), hint)}
          ${pickHtml(draft, ctx())}
          <button type="button" class="setup-start">${t.start}</button>
        </section>`;
        target.removeAttribute("aria-busy");
        const card = target.querySelector(".setup");
        // The game pages listen for clicks on the table; the card keeps its clicks to itself.
        card.addEventListener("click", (e) => {
          e.stopPropagation();
          const level = e.target.closest("[data-kind]");
          if (level && level.dataset.kind !== draft.kind) { draft = startOf(level.dataset.kind); draw(); target.querySelector(`[data-kind="${draft.kind}"]`)?.focus(); }
          else if (e.target.closest(".setup-start")) { keep(draft); api.render(); onStart(); }
        });
        const sel = card.querySelector("[data-scope-pick]");
        if (sel) sel.onchange = () => { draft = { kind: draft.kind, id: draft.kind === "team" ? Number(sel.value) : sel.value }; };
      };
      draw();
    },
  };
  return api;
}

// The short label of a scope, for result lines: "Galatasaray", "Süper Lig".
export function scopeLabel(data, scope, lang) {
  if (!scope || scope.kind === "all") return TEXT[lang].all;
  return scope.kind === "team" ? data.teams[scope.id].name : data.leagues[scope.id];
}
