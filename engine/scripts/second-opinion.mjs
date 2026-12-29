// A second opinion on one bot game: every seat v2 on count budgets (the game
// `bot:watch --count`, `bot:losses` and `bot:hunt` play for that seed), and at
// each decision a second v2 for that seat, given far more thinking than a
// room allows, is asked the same question on the same board. Where the two
// differ is a place to read, sorted by how often that kind has been a real
// misplay: a pass where the second opinion plays something first.
//
//   npm run bot:second -w engine -- --decks "random:117,random:118,random:119,random:120" [--seed 1] [--max-turns 40]
//   npm run bot:second -w engine -- --decks "Krenko,Giada,Y'shtola,Liesa" --think more --all
//
// For picking the turns worth reading in a game no screen flagged. The
// screens (`bot:losses`, `bot:flags`, the hunt's idle screen) see a death, a
// wasted cast and three idle turns; this sees a seat that passed with a
// creature it could cast (random pod 117, 2026-12-11: Sauron's seat sat on
// Vaultbreaker for two turns, one short of the idle screen).
//
// **What it can't see.** The second opinion is the same bot with the same
// evaluation, so a play both value wrongly is never flagged (a land that
// makes no mana played first; lands sacrificed for life), and where they
// differ the second is sometimes the one that is wrong (it exiled Plaza of
// Heroes to protect a commander nothing threatened). A flag is a reason to
// read, not a verdict; about a quarter were worth it on the first pod.
//
// Flags: --decks "A,B,C,D" (`tool-decks.mjs` names, `random:N`), --seed N
// (default 1), --max-turns N (default 40: the game stops there), --think
// deep|more|next (default deep: next turn planned too, five times the
// simulations, our attack searched in rollouts; `more` is the simulations
// alone, `next` the next-turn plan alone), --all (every disagreement; by
// default the kinds that are mostly taste, one cast over another and one
// target over another, are only counted). About four times a plain game's
// time at `deep` (30 turns: 6 minutes). It plays `dist/`: build first.

import * as E from "../dist/index.js";
import { describeAnswer } from "./describe-answer.mjs";
import { findDeck } from "./tool-decks.mjs";
import { seatBot } from "./combo-table.mjs";
import { keepGame } from "./keep-game.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const THINK = {
  deep: { plan: "next-turn", maxSimulations: 1000, planSimulations: 240, rolloutAttacks: "v2-full" },
  more: { maxSimulations: 1000, planSimulations: 240 },
  next: { plan: "next-turn" },
};
const deckArg = flag("decks", null);
if (deckArg === null) throw new Error('--decks "A,B,C,D" is required');
const think = flag("think", "deep");
if (!(think in THINK)) throw new Error(`--think ${think}: one of ${Object.keys(THINK).join(", ")}`);
const decks = deckArg.split(",").map((name) => findDeck(name.trim()));
const seed = Number(flag("seed", "1"));
const maxTurns = Number(flag("max-turns", "40"));
const all = args.includes("--all");

/** The kinds of disagreement, most worth reading first. */
const KINDS = [
  ["passed", "passed where the second opinion plays something"],
  ["acted", "played something where the second opinion passes"],
  ["land", "a different land"],
  ["combat", "a different attack or block"],
  ["answer", "a different answer to a question (a may, a mode, a choice)"],
  ["other", "one play over another"],
];
const QUIET = new Set(["other"]);

function kindOf(played, second, awaiting) {
  if (played.type === "pass-priority") return "passed";
  if (second.type === "pass-priority") return "acted";
  if (played.type === "play-land" || second.type === "play-land") return "land";
  if (played.type === "declare-attackers" || played.type === "declare-blockers") return "combat";
  if (awaiting !== undefined && awaiting !== null) return "answer";
  return "other";
}

const registry = E.createDefaultRegistry();
const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(E.asPlayerId);
const label = Object.fromEntries(seats.map((s, i) => [s, decks[i].name]));
const found = Object.fromEntries(KINDS.map(([key]) => [key, []]));
let decisions = 0;
let lastTurn = 0;
class Stop extends Error {}

const controllers = {};
for (const seat of seats) {
  const playing = seatBot(E, seat, registry);
  const second = seatBot(E, seat, registry, THINK[think]);
  const act = playing.act.bind(playing);
  playing.act = (view) => {
    const s = view.state;
    if (s.turn.number > maxTurns) throw new Stop();
    if (s.turn.number !== lastTurn) {
      lastTurn = s.turn.number;
      if (lastTurn % 5 === 0) process.stderr.write(`turn ${lastTurn}\n`);
    }
    const action = act(view);
    let theirs = null;
    try {
      theirs = second.act(view);
    } catch (error) {
      process.stderr.write(`the second opinion threw on turn ${s.turn.number}: ${String(error?.message ?? error).slice(0, 160)}\n`);
    }
    decisions += 1;
    if (theirs !== null && !E.sameMove(action, theirs)) {
      found[kindOf(action, theirs, s.awaiting)].push({
        turn: s.turn.number,
        step: s.turn.step,
        seat,
        life: s.players[seat].life,
        asking: s.awaiting?.source !== undefined ? s.objects[s.awaiting.source]?.cardName : undefined,
        played: describeAnswer(E, s, action, registry),
        second: describeAnswer(E, s, theirs, registry),
      });
    }
    return action;
  };
  controllers[seat] = playing;
}

const started = Date.now();
let ended = "the turn cap";
try {
  const game = keepGame(E, "bot:second", {
    seed,
    registry,
    controllers,
    mulligans: true,
    rules: E.COMMANDER_RULES,
    decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
  });
  game.advance();
  ended = "the game's end";
} catch (error) {
  if (!(error instanceof Stop)) throw error;
}

const total = KINDS.reduce((n, [key]) => n + found[key].length, 0);
console.log(
  `bot:second — seed ${seed}, ${seats.map((s) => `${s} = ${label[s]}`).join("; ")}\n` +
    `${total} disagreements in ${decisions} decisions over ${lastTurn > maxTurns ? maxTurns : lastTurn} turns (to ${ended}), ` +
    `${Math.round((Date.now() - started) / 1000)} s, thinking "${think}"`,
);
const turns = new Set();
for (const [key, title] of KINDS) {
  const rows = found[key];
  if (rows.length === 0) continue;
  if (QUIET.has(key) && !all) {
    console.log(`\n${title}: ${rows.length} (mostly taste; --all lists them)`);
    continue;
  }
  console.log(`\n${title}: ${rows.length}`);
  // One line a seat's turn and step: the same disagreement is asked again
  // at each priority the seat holds there.
  const seen = new Set();
  for (const row of rows) {
    const where = `${row.turn}|${row.step}|${row.seat}|${row.played}|${row.second}`;
    if (seen.has(where)) continue;
    seen.add(where);
    turns.add(row.turn);
    console.log(
      `  t${row.turn} ${row.step}, ${label[row.seat]} (${row.seat}, life ${row.life})${row.asking ? `, asked by ${row.asking}` : ""}\n` +
        `      played: ${row.played}\n      second: ${row.second}`,
    );
  }
}
if (turns.size > 0) {
  const sorted = [...turns].sort((a, b) => a - b);
  console.log(
    `\nTo read a turn: npm run -s bot:watch -w engine -- --decks "${deckArg}" --seed ${seed} --count --turns ${sorted[0]}-${sorted[sorted.length - 1]}`,
  );
}
