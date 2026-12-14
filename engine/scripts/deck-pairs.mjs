#!/usr/bin/env node
/**
 * How much two cards of a deck are worth together, measured: the pairs the
 * deck reading nominates (`src/deck-reading.ts`: a payoff and a card that
 * feeds it), each played by the bot on a bare board, and the board it ends on
 * scored by the bots' own evaluation.
 *
 *   npm run deck:pairs -w engine -- "World Shaper"                 the deck's top nominated pairs
 *   npm run deck:pairs -w engine -- "World Shaper" --card Harrow   every pair with one card
 *   npm run deck:pairs -w engine -- --pair "Grand Crescendo|Mass Polymorph" [--deck "Token Triumph"]
 *   npm run deck:pairs -w engine -- --file deck.txt --max 60 --seeds 3 --turns 3 --lands 10 --board "Grizzly Bears" --log
 *
 * A pair's **synergy** is what the two do together beyond what each does
 * alone: V(both) - V(first) - V(second) + V(neither), V the evaluation
 * (`evaluateState`) of the bot's board (v2, count budgets). The pair comes a
 * turn apart, as it would be drawn: one card in hand on the first turn, the
 * other drawn on the second, and each alone arrives when it did in the pair.
 * Both orders are played and the better is the pair's, so the report says
 * which card wants to come first (Grand Crescendo, then Mass Polymorph). The
 * board is scored as each of `--turns` turns ends, so a pair that pays over
 * turns shows its curve: nothing after the first, most after the third.
 *
 * The board starts with `--lands` lands, a land to play each turn and
 * `--board` plain creatures (two Grizzly Bears: a body for a station to tap or
 * an outlet to sacrifice; `--board none`), against opponents who only pass.
 * The library is the deck (so what a Mass Polymorph or a cascade finds is the
 * deck's own), under basic lands so the draws are the same in every run;
 * `--seeds` shuffles it that many ways and the result is the mean.
 *
 * A board with an opponent dead counts as 300, the most any board does.
 *
 * What it can't see: a pair that needs a third card, anything past the turns
 * played, and whatever the bot misplays, which reads as no synergy. `--log`
 * prints what it did in the better order. A deck's forty pairs with two seeds
 * take a few minutes. Needs `engine/dist`.
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const valueOf = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const VALUED = ["--card", "--pair", "--deck", "--file", "--max", "--seeds", "--turns", "--lands", "--board"];
const KNOWN = [...VALUED, "--log", "--json", "--help"];
for (const a of args)
  if (a.startsWith("--") && !KNOWN.includes(a)) {
    console.error(`Unknown flag ${a}. Flags: ${KNOWN.join(" ")}`);
    process.exit(2);
  }
if (flag("--help") || args.length === 0) {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*\n?/, "").replace(/^ \* ?/gm, ""));
  process.exit(0);
}

const E = await import("../dist/index.js");
const { readDeck } = await import("../dist/deck-reading.js");
const { describeAnswer } = await import("./describe-answer.mjs");
const registry = E.createDefaultRegistry();
const decks = [...E.SAMPLE_DECKS, ...E.UPGRADED_DECKS, ...E.STRONG_DECKS];

const SEEDS = Number(valueOf("--seeds", 2));
const TURNS = Number(valueOf("--turns", 3));
/** The plain creatures the board starts with: something for a station to tap,
 * an outlet to sacrifice or an Overrun to pump. `--board none` for none. */
const BOARD = valueOf("--board", "Grizzly Bears,Grizzly Bears") === "none" ? [] : valueOf("--board", "Grizzly Bears,Grizzly Bears").split(",").map((x) => x.trim());
const LANDS = Number(valueOf("--lands", 10));
const MAX = Number(valueOf("--max", 40));

function fromFile(path) {
  const names = [];
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#") || line.startsWith("//")) continue;
    const m = /^(\d+)x?\s+(.+)$/.exec(line);
    for (let i = 0; i < (m ? Number(m[1]) : 1); i++) names.push(m ? m[2] : line);
  }
  return names;
}

// The deck: its library in every run, and where the pairs come from.
const positional = args.find((a, i) => !a.startsWith("--") && !VALUED.includes(args[i - 1]));
const deckName = valueOf("--deck", positional);
let deckCards = null;
let title = "no deck";
if (valueOf("--file")) {
  deckCards = fromFile(valueOf("--file"));
  title = valueOf("--file");
} else if (deckName !== undefined) {
  const deck = decks.find((d) => d.name.toLowerCase() === deckName.toLowerCase());
  if (!deck) {
    console.error(`No deck named "${deckName}" (deck:read --list shows them).`);
    process.exit(2);
  }
  deckCards = [...(deck.commanders ?? []), ...deck.cards];
  title = deck.name;
}
const known = (name) => registry.has(name);

const BASICS = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
/** The lands the bare board has: basics of the colours the cards in play need. */
function landsFor(names) {
  const colors = new Set();
  for (const n of names) for (const c of E.colorIdentityOf(registry.get(n))) colors.add(c);
  const list = [...colors].sort();
  if (list.length === 0) list.push("G");
  return Array.from({ length: Math.max(LANDS, list.length * 2) }, (_, i) => BASICS[list[i % list.length]]);
}

const SEATS = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
const ME = SEATS[0];

/** A controller that is the engine's automatic one until the bot is armed. */
function seat() {
  const holder = { current: new E.AutomaticController(ME) };
  const proxy = new Proxy(
    {},
    {
      get: (_, key) => {
        const value = holder.current[key];
        return typeof value === "function" ? value.bind(holder.current) : value;
      },
      has: (_, key) => key in holder.current,
    },
  );
  return { proxy, arm: (c) => (holder.current = c) };
}

/**
 * One run: `first` in hand on the first turn, `second` drawn on the next
 * (either may be null: a land comes in its place), the bot's turns played, and
 * the board scored as each of its turns ends.
 */
function run(first, second, lands, seed) {
  const me = seat();
  const library = deckCards ?? Array(60).fill("Colossal Dreadmaw");
  const game = E.Game.create({
    seed,
    registry,
    rules: E.COMMANDER_RULES,
    controllers: Object.fromEntries(SEATS.map((p) => [p, p === ME ? me.proxy : new E.AutomaticController(p)])),
    decks: SEATS.map((player) => ({ player, cards: player === ME ? library.filter(known) : Array(60).fill("Forest") })),
  });
  game.advanceUntil(
    (s) => s.turnOrder[s.turn.activePlayerIndex] === ME && s.priority.holder === ME && s.turn.step === "precombat-main",
  );
  const state = game.state;
  for (const player of SEATS) {
    state.zones.perPlayer[player].hand = [];
    state.players[player].landsPlayedThisTurn = 0;
  }
  state.zones.shared.battlefield = [];
  for (const land of lands) game.debugSpawn(land, ME, "battlefield", { summoningSick: false, tapped: false });
  for (const name of BOARD) game.debugSpawn(name, ME, "battlefield", { summoningSick: false, tapped: false });
  // A land to play each turn, the same in every run, and the turn-two draw:
  // the second card, or one more land where there is none.
  game.debugSpawn(first ?? lands[0], ME, "hand");
  for (let i = 0; i < TURNS; i++) game.debugSpawn(lands[i % lands.length], ME, "hand");
  for (let i = 0; i < TURNS + 1; i++) game.debugSpawn(lands[0], ME, "library");
  game.debugSpawn(second ?? lands[0], ME, "library");

  const moves = [];
  const values = [];
  let own = 1;
  const bot = new E.EvalBotController(ME, registry, {});
  const act = bot.act.bind(bot);
  bot.act = (view) => {
    const action = act(view);
    if (action.type === "cast-spell" || action.type === "activate-ability")
      moves.push(`turn ${own}: ${describeAnswer(E, view.state, action, registry)}`);
    return action;
  };
  me.arm(bot);
  const active = (s) => s.turnOrder[s.turn.activePlayerIndex];
  let error = null;
  let kill = null;
  try {
    for (; own <= TURNS && !game.state.result.over; own++) {
      // Its turn, to the moment the next player's begins: scored there, before
      // anything it draws next.
      game.advanceUntil((s) => active(s) !== ME);
      const value = E.evaluateState(game.state, registry, ME, E.DEFAULT_WEIGHTS);
      // An opponent dead is worth more than any board: counted as the cap, and said.
      if (value > CAP && kill === null) kill = own;
      values.push(Math.max(-CAP, Math.min(CAP, value)));
      if (own < TURNS) game.advanceUntil((s) => active(s) === ME);
    }
  } catch (e) {
    error = String(e?.message ?? e).split("\n")[0];
  }
  // A game that ended early (somebody died) keeps its last score.
  while (values.length < TURNS) values.push(values.at(-1) ?? E.evaluateState(game.state, registry, ME, E.DEFAULT_WEIGHTS));
  return { values, moves, error, kill };
}

/** The most one board is counted as: the evaluation of a dead opponent is in the hundreds of thousands. */
const CAP = 300;

const cache = new Map();
function cached(first, second, lands, seed) {
  const key = `${seed}|${lands.join(",")}|${first}|${second}`;
  if (!cache.has(key)) cache.set(key, run(first, second, lands, seed));
  return cache.get(key);
}

/** One order of a pair, `first` a turn ahead of `second`: the synergy as each
 * turn ends, both together less each alone arriving when it did. */
function ordered(first, second, lands) {
  const curve = Array(TURNS).fill(0);
  const parts = { both: 0, first: 0, second: 0 };
  const errors = [];
  let moves = [];
  let kill = null;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const ab = cached(first, second, lands, seed);
    const a = cached(first, null, lands, seed);
    const b = cached(null, second, lands, seed);
    const none = cached(null, null, lands, seed);
    for (let t = 0; t < TURNS; t++) curve[t] += ab.values[t] - a.values[t] - b.values[t] + none.values[t];
    const last = TURNS - 1;
    parts.both += ab.values[last] - none.values[last];
    parts.first += a.values[last] - none.values[last];
    parts.second += b.values[last] - none.values[last];
    for (const r of [ab, a, b, none]) if (r.error) errors.push(r.error);
    if (seed === 1) moves = ab.moves;
    if (ab.kill !== null && a.kill === null && b.kill === null) kill = Math.min(kill ?? ab.kill, ab.kill);
  }
  const mean = (x) => Math.round((x / SEEDS) * 10) / 10;
  return {
    first, second,
    curve: curve.map(mean),
    synergy: mean(curve[TURNS - 1]),
    both: mean(parts.both), firstAlone: mean(parts.first), secondAlone: mean(parts.second),
    moves,
    ...(kill !== null ? { kill } : {}),
    ...(errors.length ? { error: errors[0] } : {}),
  };
}

/** A pair, each card a turn ahead of the other: the better order is the pair's. */
function measure(a, b) {
  const lands = landsFor([a, b]);
  const orders = [ordered(a, b, lands), ordered(b, a, lands)].sort((x, y) => y.synergy - x.synergy);
  return { a, b, synergy: orders[0].synergy, best: orders[0], other: orders[1] };
}

// The pairs: one named, or those the reading nominates.
let pairs = [];
if (valueOf("--pair")) {
  const [a, b] = valueOf("--pair").split("|").map((x) => x.trim());
  if (!a || !b || !known(a) || !known(b)) {
    console.error(`--pair wants "Card A|Card B", both in the pool.`);
    process.exit(2);
  }
  pairs = [{ a, b, why: "named" }];
} else {
  if (deckCards === null) {
    console.error("Name a deck, a --file, or a --pair.");
    process.exit(2);
  }
  const reading = readDeck(registry, deckCards);
  const only = valueOf("--card");
  const seen = new Map();
  for (const t of reading.themes) {
    const label = `${t.channels.join("+")}: ${t.subject}`;
    for (const p of t.payoffs)
      for (const e of t.enablers) {
        if (p.card === e.card) continue;
        if (only !== undefined && p.card.toLowerCase() !== only.toLowerCase() && e.card.toLowerCase() !== only.toLowerCase()) continue;
        const key = [p.card, e.card].sort().join("|");
        // A pair in several themes is one pair: its biggest payoff ranks it.
        const had = seen.get(key);
        if (had === undefined || p.size > had.size) seen.set(key, { a: e.card, b: p.card, why: label, size: p.size, themes: (had?.themes ?? 0) + 1 });
        else had.themes += 1;
      }
  }
  pairs = [...seen.values()].sort((x, y) => y.size * y.themes - x.size * x.themes || (x.a + x.b < y.a + y.b ? -1 : 1));
  if (pairs.length > MAX) {
    console.error(`${pairs.length} pairs nominated; measuring the first ${MAX} (--max).`);
    pairs = pairs.slice(0, MAX);
  }
}

const started = Date.now();
const results = [];
for (const p of pairs) {
  const r = { ...measure(p.a, p.b), why: p.why };
  results.push(r);
  if (!flag("--json")) process.stderr.write(".");
}
if (!flag("--json")) process.stderr.write("\n");
results.sort((x, y) => y.synergy - x.synergy);

if (flag("--json")) console.log(JSON.stringify({ deck: title, seeds: SEEDS, turns: TURNS, lands: LANDS, board: BOARD, pairs: results }, null, 2));
else {
  const sign = (x) => (x > 0 ? `+${x}` : `${x}`);
  const curve = (o) => o.curve.map((v, t) => `t${t + 1} ${sign(v)}`).join(", ");
  console.log(`== ${title} ==  ${results.length} pair${results.length === 1 ? "" : "s"}, ${SEEDS} seed${SEEDS === 1 ? "" : "s"}, ${TURNS} turns, ${LANDS} lands, board: ${BOARD.join(", ") || "none"}  (${Math.round((Date.now() - started) / 1000)} s)`);
  console.log("synergy after the last turn, the first card a turn ahead of the second; then turn by turn, and the other order\n");
  for (const r of results) {
    const o = r.best;
    console.log(`${sign(r.synergy).padStart(7)}   ${o.first}, then ${o.second}   [${r.why}]`);
    console.log(`          ${curve(o)}   (both ${o.both}; alone ${o.firstAlone} and ${o.secondAlone})${o.kill ? `   kills an opponent on turn ${o.kill}, which neither does alone` : ""}${o.error ? `   ERROR ${o.error}` : ""}`);
    console.log(`          ${r.other.first} first: ${curve(r.other)}${r.other.error ? `   ERROR ${r.other.error}` : ""}`);
    if (flag("--log")) for (const m of o.moves) console.log(`            ${m}`);
  }
}
