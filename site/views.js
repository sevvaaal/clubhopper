// The pieces of a puzzle as HTML, shared by the game pages and the duel.

import { esc, avatar, flag, dottedInitials, seasonLabel } from "./common.js";
import { career, HINTS } from "./career.js";

const POS = {
  tr: { G: "Kaleci", D: "Defans", M: "Orta saha", F: "Forvet" },
  en: { G: "Goalkeeper", D: "Defender", M: "Midfielder", F: "Forward" },
};
const TEXT = {
  tr: {
    gap: "… başka bir lig", apps: (n) => `${n} maç`,
    hint: { position: "Mevki", nat: "Uyruk", born: "Doğum yılı", initials: "Baş harfler", photo: "Fotoğraf" }, zoom: "Fotoğrafı büyüt",
    pens: (a, b) => `(penaltılar ${a}-${b})`,
  },
  en: {
    gap: "… another league", apps: (n) => `${n} apps`,
    hint: { position: "Position", nat: "Nationality", born: "Born", initials: "Initials", photo: "Photo" }, zoom: "Enlarge the photo",
    pens: (a, b) => `(${a}-${b} on penalties)`,
  },
};

// ---------- chain ----------

// "Galatasaray 2023/24"
export function teamSeasonLabel(graph, id) {
  const n = graph.nodes.get(id);
  return `${graph.data.teams[n.team].name} ${seasonLabel(n.season)}`;
}

// A path [player, teamSeason, player, ...] as a list.
export function chainList(graph, path, markLast = false) {
  return `<ol class="chain">${path
    .map((x, i) => {
      if (i % 2) return `<li class="via">↳ ${avatar(graph.data, "teams", graph.nodes.get(x).team)} ${esc(teamSeasonLabel(graph, x))}</li>`;
      const cls = markLast && i === path.length - 1 ? ' class="current"' : "";
      return `<li${cls}>${avatar(graph.data, "players", x)} ${esc(graph.data.players[x].name)}</li>`;
    })
    .join("")}</ol>`;
}

export const choiceButtons = (items, attr, label, pic) =>
  `<div class="choices">${items.map((x) => `<button data-${attr}="${x}">${pic(x)} ${esc(label(x))}</button>`).join("")}</div>`;

// ---------- career ----------

// A player's clubs and seasons, oldest first.
export function careerList(graph, pid, lang) {
  const t = TEXT[lang];
  const spells = career(graph, pid);
  let html = `<ol class="career">`;
  spells.forEach((s, i) => {
    if (i && s.from - spells[i - 1].to > 1) html += `<li class="gap">${t.gap}</li>`;
    const team = graph.data.teams[s.team];
    const years = s.from === s.to ? seasonLabel(s.from) : `${seasonLabel(s.from)}–${seasonLabel(s.to).slice(-2)}`;
    html += `<li><span class="years">${years}</span>${avatar(graph.data, "teams", s.team)} ${esc(team.name)} <small>${t.apps(s.apps)}</small></li>`;
  });
  return html + `</ol>`;
}

// The first `shown` hints about a player.
export function hintList(graph, positions, pid, shown, lang) {
  const p = graph.data.players[pid];
  const value = {
    position: () => POS[lang][positions[pid]] || "?",
    nat: () => (p.nat?.trim() ? flag(p.nat, { withName: true }) : "?"),
    born: () => p.born?.slice(0, 4) || "?",
    initials: () => dottedInitials(p.name),
    // a real photo opens large (photo.js); initials have nothing more to show
    photo: () => (p.img
      ? `<button type="button" class="photo-hint" data-zoom="img/players/${pid}.webp" aria-label="${TEXT[lang].zoom}" title="${TEXT[lang].zoom}">${avatar(graph.data, "players", pid, 96)}</button>`
      : avatar(graph.data, "players", pid)),
  };
  return `<ul class="hints">${HINTS.slice(0, shown).map((h) => `<li>${TEXT[lang].hint[h]}: <b>${value[h]()}</b></li>`).join("")}</ul>`;
}

// ---------- lineup ----------

export function matchHeader(graph, m, lang) {
  const team = (i) => `${avatar(graph.data, "teams", m.teams[i])} ${esc(graph.data.teams[m.teams[i]].name)}`;
  const pens = m.pens ? ` ${TEXT[lang].pens(...m.pens)}` : "";
  return `<div class="goal">${team(0)} <b>${m.goals[0]}–${m.goals[1]}</b> ${team(1)}${pens}<br>
    <small>${[`${esc(graph.data.leagues[m.comp])} ${seasonLabel(m.season)}`, esc(m.round), m.date.split("-").reverse().join(".")].map((x) => `<span class="nowrap">${x}</span>`).join(" · ")}</small></div>`;
}

// An XI on the pitch. spot(pid) says how each player is drawn:
// { cls } for one who is shown, or { empty, hint, button } for an empty shirt
// (with nationality and initials under it; clickable).
export function pitchHtml(graph, rows, spot) {
  return `<div class="pitch">${rows.map((row) => `<div class="row">${row.map(([pid, num]) => {
    const p = graph.data.players[pid];
    const s = spot(pid);
    if (!s.empty) return `<div class="spot ${s.cls}">${avatar(graph.data, "players", pid)}<span class="name">${esc(p.name)}</span></div>`;
    const hint = s.hint ? `${flag(p.nat) || "?"} ${esc(dottedInitials(p.name))}` : "&nbsp;";
    const tag = s.button ? `button class="spot" data-hint="${pid}"` : `div class="spot"`;
    return `<${tag}><span class="shirt">${num ?? "?"}</span><span class="name">${hint}</span></${s.button ? "button" : "div"}>`;
  }).join("")}</div>`).join("")}</div>`;
}
