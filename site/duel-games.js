// The four games as duel rounds. Each has:
//   make(ctx, scope)        the host draws a puzzle: { puzzle, need?, limit? }
//   view(ctx)               a player's side of the round, see below
//   progress(t, r, slot)    what the scoreboard says under a name
//   answer(ctx, round)      the answer, for the result card
//
// A view gets two boxes, `state` (the puzzle) and `move` (what you do about it),
// and has mount(), update(round) when the server has news, and tick(ms) ten
// times a second with the time since the round began (on every frame of the
// screen if the view says it is smooth).
//
// ctx: { graph, matches, positions, index, lang, t, you, puzzle, saved, done,
//        progress(data), claim(key), finish(value, data, perfect) }
// saved is the player's own last progress, so a reload picks up where it was.

import { esc, avatar, seasonLabel, playerSearch, rng } from "./common.js";
import { makePuzzle, scopeChainOptions, shortestPath, pathLength, squad, teamSeasons } from "./chain.js";
import { scopeCareerPool, pickPlayer, MAX_GUESSES, HINTS } from "./career.js";
import { quizPool, quizOptions, matchFeed, matchesInScope, pickLineup, hiddenPlayers, formationRows } from "./matches.js";
import { teamSeasonLabel, chainList, choiceButtons, careerList, hintList, matchHeader, pitchHtml } from "./views.js";
import { lineText, lineHtml } from "./commentary.js";

const dice = () => rng(Math.random());
const matchOf = (ctx, id) => ctx.matches.find((m) => m.id === id);
const waiting = (ctx) => `<p class="duel-wait">${ctx.t.waiting}</p>`;
const giveUpButton = (ctx) => `<p><button id="give-up">${ctx.t.giveUp}</button></p>`;

// ---------- chain ----------

const chain = {
  make(ctx, scope) {
    const { start, target } = makePuzzle(ctx.graph, dice(), scopeChainOptions(ctx.graph, scope));
    return { puzzle: { start, target } };
  },
  view(ctx) {
    const { graph, t } = ctx;
    const { start, target } = ctx.puzzle;
    const best = pathLength(shortestPath(graph, start, target));
    const path = ctx.saved?.path || [start];
    let team = null;
    const here = () => path[path.length - 1];
    const name = (pid) => graph.data.players[pid].name;
    const pic = (pid) => avatar(graph.data, "players", pid);
    const who = (pid) => `${pic(pid)} ${esc(name(pid))}`;
    let state, move;

    const draw = () => {
      state.innerHTML = `<div class="goal">${t.chainGoal(who(start), who(target))}<br><small>${t.chainBest(best)}</small></div>${chainList(graph, path, true)}`;
      if (ctx.done()) { move.innerHTML = (here() === target ? `<p class="won">${t.chainDone(pathLength(path))}</p>` : "") + waiting(ctx); return; }
      if (team) {
        move.innerHTML = `<p>${t.pickMate(esc(teamSeasonLabel(graph, team)))}</p>${choiceButtons(squad(graph, team, here()), "player", name, pic)}<p><button id="back">${t.back}</button></p>`;
      } else {
        move.innerHTML = `<p>${t.pickTeam(esc(name(here())))}</p>${choiceButtons(teamSeasons(graph, here()), "team", (id) => teamSeasonLabel(graph, id), (id) => avatar(graph.data, "teams", graph.nodes.get(id).team))}
          <p>${path.length > 1 ? `<button id="undo">${t.undo}</button> ` : ""}<button id="give-up">${t.giveUp}</button></p>`;
      }
    };
    const data = () => ({ path, links: pathLength(path) });

    return {
      mount(s, m) {
        [state, move] = [s, m];
        move.addEventListener("click", (e) => {
          const b = e.target.closest("button");
          if (!b || ctx.done()) return;
          if (b.dataset.team) team = b.dataset.team;
          else if (b.dataset.player) {
            path.push(team, Number(b.dataset.player));
            team = null;
            if (here() === target) ctx.finish(-pathLength(path), data(), pathLength(path) === best);
            else ctx.progress(data());
          } else if (b.id === "back") team = null;
          else if (b.id === "undo") { path.splice(-2); ctx.progress(data()); }
          else if (b.id === "give-up") ctx.finish(null, data());
          else return;
          draw();
        });
        draw();
      },
    };
  },
  progress(t, r, slot) {
    const links = Number(r.progress[slot]?.links) || 0;
    const f = r.finished[slot];
    if (f) return f.value === null ? t.gaveUp : `✓ ${t.links(links)}`;
    return links ? t.links(links) : "";
  },
  answer: (ctx, r) => chainList(ctx.graph, shortestPath(ctx.graph, r.puzzle.start, r.puzzle.target)),
};

// ---------- match quiz ----------

// The commentary runs by the clock on the wall, not line by line as on the quiz
// page, so both players see the same thing at the same moment. The pace is the
// quiz page's. A line lasts as long as it is in the longer of the two
// languages, so a duel in both stays in step.
const PACE = { minute: 45, char: 22, pause: 1100 };
function timeline(ctx, match, feed) {
  let at = 0, clock = 0;
  const length = (item, lang) => lineText(item, { graph: ctx.graph, match, lang }).length;
  const starts = feed.map((item) => {
    at += Math.max(0, item.minute - clock) * PACE.minute;
    clock = Math.max(clock, item.minute);
    const start = at;
    at += Math.max(length(item, "tr"), length(item, "en")) * PACE.char + PACE.pause;
    return start;
  });
  return { starts, end: at };
}
// The match clock at `ms`: running up to the next line, still while one is told.
function clockAt(feed, starts, ms) {
  let clock = 0;
  for (let i = 0; i < feed.length; i++) {
    if (ms >= starts[i]) { clock = Math.max(clock, feed[i].minute); continue; }
    return Math.max(clock, feed[i].minute - Math.ceil((starts[i] - ms) / PACE.minute));
  }
  return clock;
}

const quiz = {
  make(ctx, scope) {
    const random = dice();
    const pool = matchesInScope(quizPool(ctx.matches), scope);
    const match = pool[Math.floor(random() * pool.length)];
    return {
      puzzle: { match: match.id, options: quizOptions(pool, match, random).map((m) => m.id) },
      limit: timeline(ctx, match, matchFeed(match)).end + 15e3,
    };
  },
  view(ctx) {
    const { graph, t, lang } = ctx;
    const match = matchOf(ctx, ctx.puzzle.match);
    const feed = matchFeed(match);
    const { starts } = timeline(ctx, match, feed);
    const texts = feed.map((item) => lineText(item, { graph, match, lang }));
    const full = feed.findIndex((x) => x.kind === "full");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let picked = ctx.saved?.pick ?? null;
    let state, move, shown = 0;
    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    const team = (id) => esc(graph.data.teams[id].name);

    const drawMove = () => {
      move.innerHTML = `<p><b>${t.ask}</b> <small>${t.oneTry}</small></p><div class="options">${ctx.puzzle.options.map((id) => {
        const o = matchOf(ctx, id);
        const cls = id === picked && id !== match.id ? "wrong" : "";
        return `<button class="${cls}" data-pick="${id}"${ctx.done() ? " disabled" : ""}>${avatar(graph.data, "teams", o.teams[0])} ${team(o.teams[0])} – ${team(o.teams[1])} ${avatar(graph.data, "teams", o.teams[1])}</button>`;
      }).join("")}</div>${ctx.done() ? `<p class="msg">${t.wrongPick}</p>${waiting(ctx)}` : ""}`;
    };

    return {
      smooth: true,
      mount(s, m) {
        [state, move] = [s, m];
        state.innerHTML = `<div class="board">
            <p class="comp">${esc(graph.data.leagues[match.comp])} ${seasonLabel(match.season)}</p>
            <div class="scoreline"><span>${t.home}</span><b data-score>0 - 0</b><span>${t.away}</span></div>
            <p class="clockline"><span class="live">${t.live}</span> <b data-clock></b></p>
          </div><ol class="feed" aria-live="polite"></ol>`;
        move.addEventListener("click", (e) => {
          const b = e.target.closest("[data-pick]");
          if (!b || ctx.done()) return;
          picked = Number(b.dataset.pick);
          ctx.finish(picked === match.id ? 1 : null, { pick: picked });
          drawMove();
        });
        drawMove();
      },
      tick(ms) {
        const list = state.querySelector(".feed");
        // all the lines that have begun; the last one may still be being typed
        while (shown < feed.length && ms >= starts[shown]) {
          const prev = shown && list.querySelector(`[data-i="${shown - 1}"] .txt`);
          if (prev) prev.textContent = texts[shown - 1];
          list.insertAdjacentHTML("beforeend", lineHtml(feed[shown], shown, ""));
          shown++;
        }
        const i = shown - 1;
        if (i >= 0) {
          const chars = still ? Infinity : Math.floor((ms - starts[i]) / PACE.char) + 1;
          const node = list.querySelector(`[data-i="${i}"] .txt`);
          const upto = texts[i].slice(0, Math.max(0, chars));
          if (node.textContent !== upto) { node.textContent = upto; list.scrollTop = list.scrollHeight; }
          // the score changes once the goal has been told
          const told = chars >= texts[i].length ? feed[i] : feed[i - 1];
          put(state.querySelector("[data-score]"), told ? `${told.score[0]} - ${told.score[1]}` : "0 - 0");
        }
        const over = full >= 0 && ms >= starts[full];
        put(state.querySelector(".live"), over ? t.fullTime : t.live);
        put(state.querySelector("[data-clock]"), over ? "" : `${clockAt(feed, starts, ms)}'`);
      },
    };
  },
  progress: (t, r, slot) => (r.finished[slot] ? (r.finished[slot].value === null ? t.wrong : `✓ ${t.gotIt}`) : ""),
  answer: (ctx, r) => matchHeader(ctx.graph, matchOf(ctx, r.puzzle.match), ctx.lang),
};

// ---------- career ----------

const HINT_EVERY = 20e3; // a hint for both, on top of one for each wrong guess

const careerGame = {
  make: (ctx, scope) => ({ puzzle: { player: pickPlayer(scopeCareerPool(ctx.graph, scope), dice()) } }),
  view(ctx) {
    const { graph, t, lang, index } = ctx;
    const answer = ctx.puzzle.player;
    const guesses = ctx.saved?.guesses || [];
    let state, move, hints = 0, list;

    const drawHints = () => {
      state.querySelector("[data-hints]").innerHTML = hints ? hintList(graph, ctx.positions, answer, hints, lang) : "";
    };
    const drawGuesses = () => {
      list.innerHTML = (guesses.length ? `${t.wrongs} ${guesses.map((g) => esc(graph.data.players[g].name)).join(", ")}<br>` : "") + `<small>${t.left(MAX_GUESSES - guesses.length)}</small>`;
    };
    const stop = () => { move.innerHTML = waiting(ctx); };
    const guess = (pid) => {
      if (ctx.done() || guesses.includes(pid)) return;
      if (pid === answer) { ctx.finish(1, { guesses }); return stop(); }
      guesses.push(pid);
      if (guesses.length >= MAX_GUESSES) { ctx.finish(null, { guesses }); return stop(); }
      ctx.progress({ guesses });
      drawGuesses();
    };

    return {
      mount(s, m) {
        [state, move] = [s, m];
        state.innerHTML = `<p>${t.careerIntro}</p>${careerList(graph, answer, lang)}<div data-hints></div>`;
        if (ctx.done()) return stop();
        move.innerHTML = `<div data-search></div><p class="guesses" data-guesses></p>${giveUpButton(ctx)}`;
        list = move.querySelector("[data-guesses]");
        drawGuesses();
        move.querySelector("#give-up").onclick = () => { ctx.finish(null, { guesses }); stop(); };
        playerSearch(move.querySelector("[data-search]"), graph, index, guess, t.search);
      },
      tick(ms) {
        const n = Math.min(HINTS.length, guesses.length + Math.floor(ms / HINT_EVERY));
        if (n !== hints) { hints = n; drawHints(); }
      },
    };
  },
  progress(t, r, slot) {
    const f = r.finished[slot];
    if (f) return f.value === null ? t.missed : `✓ ${t.gotIt}`;
    const n = r.progress[slot]?.guesses?.length;
    return Number.isInteger(n) && n ? t.guesses(n) : "";
  },
  answer(ctx, r) {
    const pid = r.puzzle.player;
    return `<p class="duel-answer">${avatar(ctx.graph.data, "players", pid)} <b>${esc(ctx.graph.data.players[pid].name)}</b></p>`;
  },
};

// ---------- lineup ----------

const LOCK = 3000; // after a wrong name
const SHIRT_HINT = 40e3; // then nationality and initials under the empty shirts

// The pitch, with who found whom; `all` shows everyone.
function duelPitch(ctx, puzzle, claims, { hint = false, all = false } = {}) {
  const m = matchOf(ctx, puzzle.match);
  const by = new Map(claims.map((c) => [c.key, c.by]));
  return pitchHtml(ctx.graph, formationRows(m.xi[puzzle.side], ctx.positions), (pid) => {
    if (!puzzle.hidden.includes(pid)) return { cls: "given" };
    if (by.has(pid)) return { cls: by.get(pid) === ctx.you ? "found" : "rival" };
    return all ? { cls: "missed" } : { empty: true, hint };
  });
}

const lineup = {
  make(ctx, scope) {
    const random = dice();
    const { match, side } = pickLineup(matchesInScope(ctx.matches, scope), random, scope.kind === "team" ? scope.id : null);
    const hidden = [...hiddenPlayers(formationRows(match.xi[side], ctx.positions), random)];
    return { puzzle: { match: match.id, side, hidden }, need: hidden.length };
  },
  view(ctx) {
    const { graph, t, lang, index, puzzle } = ctx;
    const match = matchOf(ctx, puzzle.match);
    const xi = match.xi[puzzle.side].map(([pid]) => pid);
    const team = esc(graph.data.teams[match.teams[puzzle.side]].name);
    let state, move, claims = [], hint = false, unlock = null;

    const drawPitch = () => { state.querySelector("[data-pitch]").innerHTML = duelPitch(ctx, puzzle, claims, { hint }); };
    const stop = () => { move.innerHTML = waiting(ctx); };
    const say = (text) => { move.querySelector(".msg").textContent = text; };
    const guess = (pid) => {
      if (ctx.done()) return;
      const name = graph.data.players[pid].name;
      if (claims.some((c) => c.key === pid) || (xi.includes(pid) && !puzzle.hidden.includes(pid))) return say(t.already(name));
      if (puzzle.hidden.includes(pid)) { say(""); return ctx.claim(pid); }
      say(t.notHere(name));
      const input = move.querySelector("input");
      input.disabled = true;
      clearTimeout(unlock);
      unlock = setTimeout(() => { input.disabled = false; if (!document.activeElement?.closest(".duel-chat")) input.focus(); }, LOCK);
    };

    return {
      mount(s, m) {
        [state, move] = [s, m];
        state.innerHTML = `${matchHeader(graph, match, lang)}<p>${t.lineupTask(team, puzzle.hidden.length)}</p><div data-pitch></div>`;
        drawPitch();
        if (ctx.done()) return stop();
        move.innerHTML = `<div data-search></div><p class="msg" role="status"></p>${giveUpButton(ctx)}`;
        move.querySelector("#give-up").onclick = () => { ctx.finish(null); stop(); };
        playerSearch(move.querySelector("[data-search]"), graph, index, guess, t.search);
      },
      update(round) {
        if (round.claims.length === claims.length) return;
        claims = round.claims;
        drawPitch();
      },
      tick(ms) {
        if (ms >= SHIRT_HINT && !hint) { hint = true; drawPitch(); }
      },
    };
  },
  progress(t, r, slot) {
    const n = r.claims.filter((c) => c.by === slot).length;
    return [n ? t.found(n) : "", r.finished[slot] ? t.gaveUp : ""].filter(Boolean).join(" · ");
  },
  answer: (ctx, r) => `${matchHeader(ctx.graph, matchOf(ctx, r.puzzle.match), ctx.lang)}${duelPitch(ctx, r.puzzle, r.claims, { all: true })}`,
};

export const DUEL_GAMES = { chain, quiz, lineup, career: careerGame };
