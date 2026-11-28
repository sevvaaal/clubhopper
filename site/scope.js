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

// ---------- the picker ----------

const TEXT = {
  tr: {
    label: "Kapsam", team: "Takım", league: "Lig", all: "Tüm futbol",
    pickTeam: "Takım seç", pickLeague: "Lig seç", popular: "Popüler", other: "Diğer kulüpler",
    hint: { team: "<b>Kolay</b> · soru seçtiğin takımdan gelir.", league: "<b>Orta</b> · soru seçtiğin ligden gelir.", all: "<b>Zor</b> · her kulüpten, her ligden." },
  },
  en: {
    label: "Scope", team: "Team", league: "League", all: "All football",
    pickTeam: "Pick a team", pickLeague: "Pick a league", popular: "Popular", other: "Other clubs",
    hint: { team: "<b>Easy</b> · the puzzle comes from your team.", league: "<b>Medium</b> · the puzzle comes from your league.", all: "<b>Hard</b> · any club, any league." },
  },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Renders the three-way switch and, for team and league, a drop-down.
// opts: { data (game.json), teams: [team ids allowed], leagues: [league ids allowed],
//         homeLeague: (team) => league|null, scope, lang, onChange(scope) }
export function renderScopeBar(container, opts) {
  const { data, teams, leagues, scope, lang } = opts;
  const t = TEXT[lang];
  const name = (id) => data.teams[id].name;
  let select = "";
  if (scope.kind === "team") {
    const allowed = new Set(teams.map(Number));
    const popular = POPULAR.filter((id) => allowed.has(id));
    const groups = new Map();
    for (const id of teams) {
      const lg = opts.homeLeague(id) || "";
      if (!groups.has(lg)) groups.set(lg, []);
      groups.get(lg).push(Number(id));
    }
    const opt = (id) => `<option value="${id}"${Number(scope.id) === id ? " selected" : ""}>${esc(name(id))}</option>`;
    const order = [...LEAGUES, ""].filter((lg) => groups.has(lg));
    select = `<select data-scope-pick aria-label="${t.pickTeam}">
      ${popular.length ? `<optgroup label="${t.popular}">${popular.map(opt).join("")}</optgroup>` : ""}
      ${order.map((lg) => `<optgroup label="${esc(lg ? data.leagues[lg] : t.other)}">${groups.get(lg).sort((a, b) => name(a).localeCompare(name(b), "tr")).map(opt).join("")}</optgroup>`).join("")}
    </select>`;
  } else if (scope.kind === "league") {
    select = `<select data-scope-pick aria-label="${t.pickLeague}">${leagues.map((lg) =>
      `<option value="${lg}"${scope.id === lg ? " selected" : ""}>${esc(data.leagues[lg])}</option>`).join("")}</select>`;
  }
  container.innerHTML = `<div class="scope" role="group" aria-label="${t.label}">
      <div class="scope-kinds">${["team", "league", "all"].map((k) =>
        `<button type="button" data-scope-kind="${k}" aria-pressed="${scope.kind === k}">${t[k]}</button>`).join("")}</div>
      ${select}
    </div>
    <p class="scope-hint">${t.hint[scope.kind]}</p>`;
  container.onclick = (e) => {
    const b = e.target.closest("[data-scope-kind]");
    if (!b || b.dataset.scopeKind === scope.kind) return;
    const kind = b.dataset.scopeKind;
    let next = { kind: "all" };
    if (kind === "team") {
      const first = POPULAR.find((id) => teams.map(Number).includes(id)) ?? Number(teams[0]);
      next = { kind, id: opts.lastTeam ?? first };
    } else if (kind === "league") next = { kind, id: opts.lastLeague ?? leagues[0] };
    opts.onChange(next);
  };
  const sel = container.querySelector("[data-scope-pick]");
  if (sel) sel.onchange = () => opts.onChange({ kind: scope.kind, id: scope.kind === "team" ? Number(sel.value) : sel.value });
}

// A small helper the game pages share: keeps the choice per game, remembers
// the last team and league so switching back keeps them, and re-renders.
export function scopeController(game, { container, data, getTeams, getLeagues, homeLeague: home, getLang, onChange }) {
  let scope = loadScope(game);
  let lastTeam = scope.kind === "team" ? scope.id : null;
  let lastLeague = scope.kind === "league" ? scope.id : null;
  // A saved team or league that no longer qualifies falls back to "all".
  const valid = (s) => s.kind === "all"
    || (s.kind === "team" && getTeams().map(Number).includes(Number(s.id)))
    || (s.kind === "league" && getLeagues().includes(s.id));
  if (!valid(scope)) scope = { kind: "all" };
  const api = {
    get: () => scope,
    render() {
      renderScopeBar(container, {
        data, teams: getTeams(), leagues: getLeagues(), homeLeague: home, scope, lang: getLang(), lastTeam, lastLeague,
        onChange(next) {
          scope = next;
          if (next.kind === "team") lastTeam = next.id;
          if (next.kind === "league") lastLeague = next.id;
          saveScope(game, scope);
          api.render();
          onChange(scope);
        },
      });
    },
    show(on) { container.hidden = !on; },
  };
  return api;
}

// The short label of a scope, for result lines: "Galatasaray", "Süper Lig".
export function scopeLabel(data, scope, lang) {
  if (!scope || scope.kind === "all") return TEXT[lang].all;
  return scope.kind === "team" ? data.teams[scope.id].name : data.leagues[scope.id];
}
