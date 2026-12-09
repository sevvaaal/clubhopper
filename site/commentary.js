// The live text commentary of a match, shared by the match quiz and the duel.
// The feed itself (what happens when) comes from matchFeed in matches.js.

import { esc } from "./common.js";

const SIDE = { tr: ["ev sahibi", "deplasman"], en: ["home", "away"] };

const REASONS = {
  tr: { foul: "faul", argument: "itiraz", time: "zaman geçirme", handball: "elle oynama", simulation: "simülasyon",
    violent: "sert hareket", persistent: "sürekli faul", lastman: "son adam faulü", offball: "topsuz alanda faul", dangerous: "tehlikeli oyun" },
  en: { foul: "foul", argument: "dissent", time: "time wasting", handball: "handball", simulation: "simulation",
    violent: "violent conduct", persistent: "persistent fouling", lastman: "last-man foul", offball: "off-the-ball foul", dangerous: "dangerous play" },
};

const LINE = {
  tr: {
    kickoff: () => "Hakem başlama düdüğünü çaldı.",
    half: (s) => `İlk yarı sona erdi. Skor ${s[0]}-${s[1]}.`,
    extra: (s) => `Normal süre ${s[0]}-${s[1]} bitti, uzatmalara gidiliyor.`,
    full: (s) => `Maç sona erdi! Skor ${s[0]}-${s[1]}.`,
    pens: (p) => `Penaltı atışları ${p[0]}-${p[1]} bitti.`,
    goal: (x) => `GOL! ${x.who} (${x.side}) skoru ${x.score[0]}-${x.score[1]} yaptı.${x.other ? ` Asist: ${x.other}.` : ""}`,
    pen: (x) => `GOL! ${x.who} (${x.side}) penaltıyı gole çevirdi. Skor ${x.score[0]}-${x.score[1]}.`,
    og: (x) => `${x.who} topu kendi ağlarına gönderdi! Skor ${x.score[0]}-${x.score[1]}.`,
    misspen: (x) => `${x.who} (${x.side}) penaltıdan yararlanamadı.`,
    yellow: (x) => `${x.who} (${x.side}) sarı kart gördü${x.reason ? `: ${x.reason}` : ""}.`,
    red: (x) => `${x.who} (${x.side}) ${x.second ? "ikinci sarıdan" : "doğrudan"} kırmızı kart gördü${x.reason ? `: ${x.reason}` : ""}!`,
    sub: (x) => `Oyuncu değişikliği (${x.side}): ${x.other || "?"} girdi, ${x.who} çıktı.`,
    "var-nogoal": (x) => `VAR incelemesi sonrası gol iptal edildi${x.who ? `: ${x.who} (${x.side})` : ""}.`,
    "var-goal": (x) => `VAR golü onayladı${x.who ? `: ${x.who} (${x.side})` : ""}.`,
    "var-pen": () => "VAR incelemesi sonrası penaltı noktası gösterildi.",
    "var-nopen": () => "VAR incelemesi sonrası penaltı kararı kaldırıldı.",
    "var-red": (x) => `VAR incelemesi: ${x.who || "oyuncu"} (${x.side}) için kart kırmızıya çevrildi.`,
    "var-nored": (x) => `VAR kırmızı kartı geri aldı${x.who ? `: ${x.who} (${x.side})` : ""}.`,
    stats: (st) => `İstatistikler: ${statParts(st, ["topla oynama", "şut", "isabetli şut", "korner"])}.`,
    info: (m) => `Maç bilgisi: ${[m.round, formatDate(m.date), m.venue].filter(Boolean).join(", ")}.`,
    coaches: (c) => `Teknik direktörler: ${c[0] || "?"} (ev sahibi), ${c[1] || "?"} (deplasman).`,
  },
  en: {
    kickoff: () => "The referee blows the whistle and we're under way.",
    half: (s) => `Half-time. It's ${s[0]}-${s[1]}.`,
    extra: (s) => `${s[0]}-${s[1]} after 90 minutes, so we go to extra time.`,
    full: (s) => `Full-time! It finishes ${s[0]}-${s[1]}.`,
    pens: (p) => `The penalty shootout ends ${p[0]}-${p[1]}.`,
    goal: (x) => `GOAL! ${x.who} (${x.side}) makes it ${x.score[0]}-${x.score[1]}.${x.other ? ` Assist: ${x.other}.` : ""}`,
    pen: (x) => `GOAL! ${x.who} (${x.side}) scores from the spot. ${x.score[0]}-${x.score[1]}.`,
    og: (x) => `Own goal by ${x.who}! ${x.score[0]}-${x.score[1]}.`,
    misspen: (x) => `${x.who} (${x.side}) misses a penalty.`,
    yellow: (x) => `${x.who} (${x.side}) is booked${x.reason ? ` for ${x.reason}` : ""}.`,
    red: (x) => `${x.who} (${x.side}) is sent off${x.second ? " for a second yellow" : ""}${x.reason ? ` (${x.reason})` : ""}!`,
    sub: (x) => `Substitution (${x.side}): ${x.other || "?"} on, ${x.who} off.`,
    "var-nogoal": (x) => `VAR rules out the goal${x.who ? ` by ${x.who} (${x.side})` : ""}.`,
    "var-goal": (x) => `VAR confirms the goal${x.who ? ` by ${x.who} (${x.side})` : ""}.`,
    "var-pen": () => "After a VAR review, the referee points to the spot.",
    "var-nopen": () => "After a VAR review, the penalty is overturned.",
    "var-red": (x) => `After a VAR review, ${x.who || "a player"} (${x.side}) is shown a red card instead.`,
    "var-nored": (x) => `VAR overturns the red card${x.who ? ` for ${x.who} (${x.side})` : ""}.`,
    stats: (st) => `Stats: ${statParts(st, ["possession", "shots", "on target", "corners"])}.`,
    info: (m) => `Match details: ${[m.round, formatDate(m.date), m.venue].filter(Boolean).join(", ")}.`,
    coaches: (c) => `Managers: ${c[0] || "?"} (home), ${c[1] || "?"} (away).`,
  },
};

function statParts(st, names) {
  return names.map((name, i) => {
    const [a, b] = [st[0][i], st[1][i]];
    if (a == null || b == null) return null;
    return i === 0 ? `${name} %${a}-%${b}` : `${name} ${a}-${b}`;
  }).filter(Boolean).join(", ");
}
const formatDate = (iso) => iso.split("-").reverse().join(".");

// One feed item as a sentence.
export function lineText(item, { graph, match, lang }) {
  const line = LINE[lang][item.kind];
  const person = (x) => (typeof x === "number" ? graph.data.players[x]?.name : x) || "";
  if (["kickoff", "half", "extra", "full"].includes(item.kind)) return line(item.score);
  if (item.kind === "pens") return line(item.pens);
  if (item.kind === "stats") return line(item.stats);
  if (item.kind === "info") return line(match);
  if (item.kind === "coaches") return line(match.coaches);
  return line({
    who: person(item.who), other: person(item.other),
    side: SIDE[lang][item.side ? 1 : 0], score: item.score, second: item.second,
    reason: item.note ? REASONS[lang][item.note] : "",
  });
}

export const lineHtml = (item, i, text) =>
  `<li class="ev k-${item.kind}${item.second ? " k-red2" : ""}" data-i="${i}"><span class="min">${item.label}</span><span class="txt">${esc(text)}</span></li>`;
