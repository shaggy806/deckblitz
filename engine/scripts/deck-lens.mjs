// A survey of how often a bot's play turns on knowing its deck, and how often
// it gets that wrong: bot games on decks nobody tuned the bots for, read
// through the deck reading (`src/deck-reading.ts`).
//
//   npm run deck:lens -w engine -- --from 201 --pods 4 [--max-turns 40] [--parallel 3] [--budget work|live|count|MS] [--game-minutes 30]
//   npm run deck:lens -w engine -- --decks "random:7,random:8,random:9,random:10[;…]" [--seed 1] [--log]
//
// A pod is four `random:N` decks (`themed-decks.mjs`), each seat v2 on count
// budgets. For every seat the reading names the deck's themes, and for each
// theme that isn't most of the deck, its payoffs and enablers. The lens then
// watches three things:
//
// - **an enabler cast**: where a payoff for it was — on the battlefield (the
//   pair is live), in hand and castable at that moment (a choice the bot made),
//   in hand and not castable, or nowhere. The first share is how much the
//   deck's pairs happen at all; the second is every decision deck knowledge
//   could have changed.
// - **the order**, where both were castable at one decision: the payoff that
//   stays on the battlefield goes down before what feeds it, and a spell that
//   counts or uses up what the enabler makes comes after it. "Wrong, both
//   cast" is the plain mistake (the same turn, the other way round); "wrong,
//   the other held" may have been the mana.
// - **a payoff held**: a permanent payoff castable on three of the seat's own
//   turns while it cast that payoff's enablers instead.
//
// A count, not a verdict: the reading is on paper, and whether both cards fit
// the turn's mana isn't checked. `--log` prints each order decision to read.
// It plays `dist/`: build first.

import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { clockOf, surveyBudget } from "./bot-clock.mjs";
import { comboTable } from "./combo-table.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const MARK = "@@lens ";

if (args.includes("--one")) await playOne();
else await survey();

async function playOne() {
  const { COMMANDER_RULES, EvalBotController, Game, LIVE_BOT_BUDGET_MS, asPlayerId, createDefaultRegistry, workClock } = await import("../dist/index.js");
  const { readDeck } = await import("../dist/deck-reading.js");
  const { findDeck } = await import("./tool-decks.mjs");
  const decks = flag("decks", "").split(",").map(findDeck);
  const seed = Number(flag("seed", "1"));
  const maxTurns = Number(flag("max-turns", "40"));
  // One game can run past an hour on count budgets; it is stopped and its turns so far counted.
  const gameMinutes = Number(flag("game-minutes", "30"));
  const deadline = Date.now() + gameMinutes * 60_000;
  const clock = clockOf({ LIVE_BOT_BUDGET_MS, workClock }, surveyBudget(flag("budget", null)));
  const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(asPlayerId);
  const registry = createDefaultRegistry();
  const isPermanent = (name) => {
    const t = registry.get(name).types;
    return !t.includes("instant") && !t.includes("sorcery");
  };

  /** Per seat: enabler -> [{ payoff, theme, first }], `first` the card that goes down first. */
  const pairs = {};
  const counts = () => ({ enablerCasts: 0, live: 0, choice: 0, stuck: 0, none: 0, right: 0, wrongBoth: 0, wrongHeld: 0, held: 0 });
  /** `narrow`: themes that are less than half the deck; `broad`: the rest ("whenever a creature enters" in a creature deck). */
  const tally = { games: 1, turns: 0, casts: 0, seats: [], narrow: counts(), broad: counts(), orderDecisions: [] };
  for (const [i, seat] of seats.entries()) {
    const names = [...decks[i].cards, ...decks[i].commanders].filter((n) => registry.has(n));
    const reading = readDeck(registry, names);
    const mine = new Map();
    let themes = 0;
    for (const t of reading.themes) {
      if (t.payoffs.length === 0 || t.enablers.length === 0) continue;
      // A card that wants its own death is fed by a sacrifice outlet only once it
      // is out: no order of casting the two is the wrong one.
      if (t.subject === "its own death") continue;
      const broad = t.members >= reading.size / 2;
      if (!broad) themes += 1;
      for (const e of t.enablers) {
        for (const p of t.payoffs) {
          if (p.card === e.card) continue;
          const list = mine.get(e.card) ?? [];
          const seen = list.find((x) => x.payoff === p.card);
          if (seen !== undefined) {
            if (!broad) seen.broad = false;
            continue;
          }
          list.push({ broad, payoff: p.card, theme: `${t.channels.join("+")}: ${t.subject}`, first: isPermanent(p.card) ? p.card : e.card, rate: e.rate });
          mine.set(e.card, list);
        }
      }
    }
    pairs[seat] = mine;
    tally.seats.push({ deck: decks[i].name, themes, enablers: mine.size });
  }

  const controllers = {};
  /** Per seat, this turn: pairs whose order is settled, and those waiting on the turn's end. */
  const turn = Object.fromEntries(seats.map((s) => [s, { number: -1, cast: [], pending: [], settled: new Set() }]));
  /** Per seat: payoff -> own turns it was castable while an enabler of its was cast instead. */
  const sat = Object.fromEntries(seats.map((s) => [s, new Map()]));
  const closeTurn = (seat) => {
    const t = turn[seat];
    for (const w of t.pending) {
      const both = t.cast.includes(w.first);
      const c = tally[w.broad ? "broad" : "narrow"];
      if (both) c.wrongBoth += 1;
      else c.wrongHeld += 1;
      tally.orderDecisions.push({ ...w, verdict: both ? "wrong, both cast" : "wrong, the other held" });
      if (!both && isPermanent(w.first)) {
        const n = (sat[seat].get(w.first) ?? 0) + 1;
        sat[seat].set(w.first, n);
        if (n === 3) c.held += 1;
      }
    }
  };
  for (const [i, seat] of seats.entries()) {
    // The Spellbook table as a live room gives it (`bot:watch` too, whose game this is).
    const bot = new EvalBotController(seat, registry, { comboTable, ...clock });
    const act = bot.act.bind(bot);
    bot.act = (view) => {
      const s = view.state;
      const action = act(view);
      if (s.turnOrder[s.turn.activePlayerIndex] !== seat) return action;
      if (turn[seat].number !== s.turn.number) {
        closeTurn(seat);
        turn[seat] = { number: s.turn.number, cast: [], pending: [], settled: new Set() };
        tally.turns += 1;
      }
      if (action.type !== "cast-spell") return action;
      const offers = view.legalActions();
      const chosen = s.objects[action.card]?.cardName;
      if (chosen === undefined) return action;
      const t = turn[seat];
      t.cast.push(chosen);
      tally.casts += 1;
      const hand = new Set(s.zones.perPlayer[seat].hand.map((id) => s.objects[id]?.cardName));
      // A commander under tax isn't a card held beside the one cast: what it
      // costs now is the reason it waits.
      const taxed = (name) => decks[i].commanders.includes(name) && !hand.has(name) && (s.players[seat]?.commanderCastCounts?.[name] ?? 0) > 0;
      const castable = new Set(offers.filter((o) => o.kind === "cast-spell" && !taxed(o.cardName)).map((o) => o.cardName));
      const board = new Set(s.zones.shared.battlefield.filter((id) => s.objects[id]?.controller === seat).map((id) => s.objects[id].cardName));
      const where = { deck: decks[i].name, turn: s.turn.number, step: s.turn.step };
      // The chosen card as an enabler: where its payoffs are.
      const fed = pairs[seat].get(chosen);
      if (fed !== undefined) {
        for (const kind of ["narrow", "broad"]) {
          const of = fed.filter((x) => x.broad === (kind === "broad"));
          if (of.length === 0) continue;
          const c = tally[kind];
          c.enablerCasts += 1;
          if (of.some((x) => board.has(x.payoff))) c.live += 1;
          else if (of.some((x) => castable.has(x.payoff))) c.choice += 1;
          else if (of.some((x) => hand.has(x.payoff))) c.stuck += 1;
          else c.none += 1;
        }
        for (const x of fed) {
          const key = `${chosen}|${x.payoff}`;
          if (!castable.has(x.payoff) || t.settled.has(key)) continue;
          t.settled.add(key);
          const d = { ...where, broad: x.broad, enabler: chosen, payoff: x.payoff, theme: x.theme, rate: x.rate, first: x.first, chose: chosen };
          if (x.first === chosen) {
            tally[x.broad ? "broad" : "narrow"].right += 1;
            tally.orderDecisions.push({ ...d, verdict: "right" });
          } else t.pending.push(d);
        }
      }
      // The chosen card as a payoff, with an enabler of its castable beside it.
      for (const [enabler, list] of pairs[seat]) {
        if (enabler === chosen || !castable.has(enabler)) continue;
        for (const x of list) {
          const key = `${enabler}|${x.payoff}`;
          if (x.payoff !== chosen || t.settled.has(key)) continue;
          t.settled.add(key);
          const d = { ...where, broad: x.broad, enabler, payoff: chosen, theme: x.theme, rate: x.rate, first: x.first, chose: chosen };
          if (x.first === chosen) {
            tally[x.broad ? "broad" : "narrow"].right += 1;
            tally.orderDecisions.push({ ...d, verdict: "right" });
          } else t.pending.push(d);
        }
      }
      return action;
    };
    controllers[seat] = bot;
  }

  let error = null;
  try {
    const game = Game.create({
      seed,
      registry,
      controllers,
      mulligans: true,
      rules: COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    let late = false;
    game.advanceUntil((s) => s.result.over || s.turn.number > maxTurns || (late = Date.now() > deadline));
    for (const seat of seats) closeTurn(seat);
    if (late) error = `stopped at ${gameMinutes} minutes, turn ${game.state.turn.number}`;
  } catch (e) {
    error = String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ");
  }
  if (error !== null) tally.error = error;
  console.log(`${MARK}${JSON.stringify(tally)}`);
  process.exit(0);
}

async function survey() {
  const from = Number(flag("from", "201"));
  const pods = Number(flag("pods", "4"));
  const parallel = Number(flag("parallel", "3"));
  const one = flag("decks", null);
  const jobs = one !== null ? one.split(";") : Array.from({ length: pods }, (_, p) => [0, 1, 2, 3].map((k) => `random:${from + p * 4 + k}`).join(","));
  const pass = ["seed", "max-turns", "budget", "game-minutes"].flatMap((n) => (flag(n, null) === null ? [] : [`--${n}`, flag(n, null)]));
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const decks = jobs[next++];
      const started = Date.now();
      const out = await new Promise((resolve) => {
        const child = fork(fileURLToPath(import.meta.url), ["--one", "--decks", decks, ...pass], { stdio: ["ignore", "pipe", "inherit", "ipc"] });
        let text = "";
        child.stdout.on("data", (d) => (text += d));
        child.on("exit", () => resolve(text));
      });
      const line = out.split("\n").find((l) => l.startsWith(MARK));
      if (line === undefined) {
        console.log(`${decks}: no result`);
        continue;
      }
      const t = JSON.parse(line.slice(MARK.length));
      results.push(t);
      const n = t.narrow;
      const b = t.broad;
      console.log(
        `${decks} (${Math.round((Date.now() - started) / 1000)} s, ${t.turns} seat-turns, ${t.casts} casts${t.error ? `, stopped: ${t.error}` : ""}): narrow ${n.enablerCasts} enabler casts, ${n.live} live, order ${n.right}/${n.wrongBoth}/${n.wrongHeld}; broad ${b.enablerCasts}, ${b.live} live, order ${b.right}/${b.wrongBoth}/${b.wrongHeld}`,
      );
      if (args.includes("--log")) {
        for (const d of t.orderDecisions) {
          if (!args.includes("--all") && d.verdict === "right") continue;
          console.log(`  [${d.broad ? "broad" : "narrow"}; ${d.verdict}] ${d.deck} t${d.turn} ${d.step}: cast ${d.chose}; ${d.first} goes first (${d.enabler} feeds ${d.payoff}, ${d.rate}; ${d.theme})`);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, jobs.length) }, worker));
  const total = (k) => results.reduce((a, t) => a + t[k], 0);
  console.log(`\ndeck:lens — ${results.length} games, ${total("turns")} seat-turns, ${total("casts")} casts on a seat's own turn`);
  for (const kind of ["narrow", "broad"]) {
    const sum = (k) => results.reduce((a, t) => a + t[kind][k], 0);
    const casts = sum("enablerCasts");
    const pct = (x) => (casts === 0 ? "-" : `${Math.round((100 * x) / casts)}%`);
    console.log(`  ${kind} themes (${kind === "narrow" ? "under half the deck" : "half the deck or more"}):`);
    console.log(`    enabler casts: ${casts} — payoff on the battlefield ${sum("live")} (${pct(sum("live"))}), castable beside it ${sum("choice")} (${pct(sum("choice"))}), in hand out of reach ${sum("stuck")} (${pct(sum("stuck"))}), nowhere ${sum("none")} (${pct(sum("none"))})`);
    console.log(`    order, both castable: ${sum("right")} right, ${sum("wrongBoth")} wrong with both cast that turn, ${sum("wrongHeld")} wrong with the other held`);
    console.log(`    payoffs held three turns for their own enablers: ${sum("held")}`);
  }

}
