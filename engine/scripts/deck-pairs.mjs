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
 *   npm run deck:pairs -w engine -- --file deck.txt --max 60 --seeds 3 --turns 2 --lands 10 --log
 *
 * A pair's **synergy** is what the two do together beyond what each does
 * alone: V(both) - V(first) - V(second) + V(neither), V the evaluation
 * (`evaluateState`) after the bot (v2, count budgets) has played `--turns` of
 * its own turns from a board of `--lands` lands, the named cards in hand, and
 * opponents who only pass. Its library is the deck (so what a Mass Polymorph
 * or a cascade finds is the deck's own), under a few basic lands so its draws
 * are the same in every run; `--seeds` shuffles it that many ways and the
 * result is the mean. Above zero the cards are better together; below, worse.
 *
 * Both cards are paid for from the same lands, so two dear cards the turns
 * can't both afford read as worse together: raise `--lands` or `--turns`.
 *
 * What it can't see: a pair that needs a third card or a board (the bare
 * board is the point, and the limit), anything past the turns played, and
 * whatever the bot misplays, which reads as no synergy. `--log` prints what it
 * did with both cards in hand. A run is a second or so; a deck's forty pairs
 * with three seeds a few minutes. Needs `engine/dist`.
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const valueOf = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const VALUED = ["--card", "--pair", "--deck", "--file", "--max", "--seeds", "--turns", "--lands"];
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
const TURNS = Number(valueOf("--turns", 2));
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
class Stop extends Error {}

/** One run: the cards in hand, the bot's turns played, the board scored. */
function run(hand, lands, seed) {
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
  const library = deckCards ?? Array(60).fill("Colossal Dreadmaw");
  const game = E.Game.create({
    seed,
    registry,
    rules: E.COMMANDER_RULES,
    controllers: Object.fromEntries(SEATS.map((p) => [p, p === ME ? proxy : new E.AutomaticController(p)])),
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
  for (const name of hand) game.debugSpawn(name, ME, "hand");
  // The same draws whatever is in hand: a basic land on top for each turn.
  for (let i = 0; i < TURNS + 1; i++) game.debugSpawn(lands[0], ME, "library");

  const moves = [];
  let own = 0;
  let lastOwnTurn = -1;
  const bot = new E.EvalBotController(ME, registry, {});
  const act = bot.act.bind(bot);
  bot.act = (view) => {
    const s = view.state;
    if (s.turnOrder[s.turn.activePlayerIndex] === ME && s.turn.number !== lastOwnTurn) {
      lastOwnTurn = s.turn.number;
      own += 1;
      if (own > TURNS) throw new Stop();
    }
    const action = act(view);
    if (action.type === "cast-spell" || action.type === "activate-ability") moves.push(describeAnswer(E, s, action, registry));
    return action;
  };
  holder.current = bot;
  let error = null;
  try {
    game.advance();
  } catch (e) {
    if (!(e instanceof Stop)) error = String(e?.message ?? e).split("\n")[0];
  }
  return { value: E.evaluateState(game.state, registry, ME, E.DEFAULT_WEIGHTS), moves, error };
}

const cache = new Map();
function valueOfHand(hand, lands, seed) {
  const key = `${seed}|${lands.join(",")}|${[...hand].sort().join("|")}`;
  if (!cache.has(key)) cache.set(key, run(hand, lands, seed));
  return cache.get(key);
}

/** A pair measured over the seeds. */
function measure(a, b) {
  const lands = landsFor([a, b]);
  let both = 0, first = 0, second = 0, none = 0;
  const errors = [];
  let moves = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const ab = valueOfHand([a, b], lands, seed);
    const ra = valueOfHand([a], lands, seed);
    const rb = valueOfHand([b], lands, seed);
    const r0 = valueOfHand([], lands, seed);
    both += ab.value; first += ra.value; second += rb.value; none += r0.value;
    for (const r of [ab, ra, rb, r0]) if (r.error) errors.push(r.error);
    if (seed === 1) moves = ab.moves;
  }
  const mean = (x) => Math.round((x / SEEDS) * 10) / 10;
  return {
    a, b,
    synergy: mean(both - first - second + none),
    both: mean(both - none), first: mean(first - none), second: mean(second - none),
    moves,
    ...(errors.length ? { error: errors[0] } : {}),
  };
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

if (flag("--json")) console.log(JSON.stringify({ deck: title, seeds: SEEDS, turns: TURNS, lands: LANDS, pairs: results }, null, 2));
else {
  console.log(`== ${title} ==  ${results.length} pair${results.length === 1 ? "" : "s"}, ${SEEDS} seed${SEEDS === 1 ? "" : "s"}, ${TURNS} turns, ${LANDS} lands  (${Math.round((Date.now() - started) / 1000)} s)`);
  console.log("synergy   both = first + second + synergy   (evaluation points over the bare board)\n");
  const sign = (x) => (x > 0 ? `+${x}` : `${x}`);
  for (const r of results) {
    console.log(`${sign(r.synergy).padStart(7)}   ${r.a} + ${r.b}   [${r.why}]`);
    console.log(`          both ${r.both}, ${r.a} alone ${r.first}, ${r.b} alone ${r.second}${r.error ? `   ERROR ${r.error}` : ""}`);
    if (flag("--log")) for (const m of r.moves) console.log(`            ${m}`);
  }
}
