// How much a card adds to its player's chance of winning, asked of the shuffle:
// thousands of whole four-player games between quick bots with random decks from
// one pool of cards, and for each card the seats dealt it early against the
// seats that weren't (`docs/plans/card-strength.md`).
//
//   npm run bot:strength -w engine -- --ranks 1172-5000 --spells 300-1100 --games 18000 --dir screen
//   npm run bot:strength -w engine -- --ends screen --best 100 --worst 50 --games 7000 --dir ends
//   npm run bot:strength -w engine -- --pool cards.txt --games 4000 --dir mine
//   npm run bot:strength -w engine -- --decks .scratch/edhrec-average --minutes 60 --dir real
//   npm run bot:strength -w engine -- --report --dir next [--top 40] [--card "A|B"]
//
// Counting wins when a card is *cast* says little: whoever lived to cast it was
// doing well, and by that count every seven-drop is a bomb. The deal is the
// shuffle's alone.
//
// A run carries on where its folder (`.scratch/card-strength/<dir>/`) left off,
// so a pool can be measured over several nights. A game takes the quick bots
// about four seconds. About 21,000 put ±2.4 points on each of 460 cards, but
// finding the outliers takes an eighth of that: after 2,600 games the best
// fifth of the list holds 96-98% of its 20 strongest cards (2026-12-29). So
// screen a wide pool first, some five games a card, then play the two ends of
// it again among themselves (`--ends DIR`).
//
// Read what the games that were dropped go with before the list: the report
// begins with the errors by kind, the games cut short and the draws.
//
// What is dealt: each seat gets 61 different cards of the pool, a Blank Page
// and 37 basics, under a commander that is a plain 5/5. The cards cost generic
// mana alone, so a random deck can cast them. That leaves out what a card does
// for the deck built around it: a card that wants its colour's symbols
// (devotion), a type or a combo piece reads low here. With `--fleeting` one
// permanent in four is exiled as soon as all it does on arriving is done,
// listed as "leaves at once": the gap to the card itself is what its staying is
// worth, which is what removing it takes away. Of 669 such copies nearly every
// one was worth a blank, so they are left out unless asked for: without them a
// card is dealt a third more often. `--decks DIR` plays real decks as they are
// instead (JSON files of `cards` and `commanders`), each seat set against the
// others of its own deck. A card is worth about half as much there.
//
// Being dealt a card favours the cheap ones: a seven-drop dealt early is cast
// little more than half the time. So the report leads with what a card adds
// once it is cast, over a blank (the user's question, 2026-12-29).
//
// Read a card against the Blank Page, which nobody can cast: one below it loses
// games in its player's hands, so the bots play it badly. A Plain 4 is a 4/4
// for four without a word of text. The report's last list is the same question
// asked another way: of the seats dealt a card, those that cast it nearly
// always win more (they lived to), so one where they win less is worth reading.
// That is how One with Nothing cast with a full hand came up (2026-12-29); a
// board wipe is there for being cast from behind.
//
// Flags: --parallel N (14), --players 2-4 (4), --player light|v1|work:MS (light, the quick
// stand-in the search plays games out with; work:25 is the real bot on a short
// clock, about ten times slower, and out of time it plays v1's pick), --spells
// N or A-B (150: the most played instants and sorceries in a --ranks pool, so
// that things get removed; 150-300 for the next ones).
// It plays `dist/`, or with `--frozen` a copy of it (a minute or two to make),
// so that a run of hours isn't disturbed by a build; with no build, `npm run
// quick -w engine -- run scripts/card-strength.mjs …`. Its games aren't kept as other tools' are
// (`keep-game.mjs`): cards made for the test can't be played again from a record.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { workingDist } from "./baseline-build.mjs";
import { clockOf } from "./bot-clock.mjs";
import { castAgainstHeld, effects, goesWith, onceCast, placed, repeats, shrunk } from "./card-strength-stats.mjs";
import { seatBot } from "./combo-table.mjs";
import { runForks } from "./process-pool.mjs";
import { rng } from "./redeal.mjs";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(ENGINE, "..");
const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const flag = (name, otherwise) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : otherwise;
};

// A flag it doesn't know stops it, where it once began a run of something else (`--help` did, 2026-12-29).
const FLAGS = ["dir", "games", "minutes", "parallel", "player", "players", "ranks", "spells", "pool", "ends", "best", "worst", "decks", "fleeting", "frozen", "report", "top", "card"];
const unknown = args.filter((a) => a.startsWith("--") && !FLAGS.includes(a.slice(2)));
if (unknown.length > 0) {
  const about = readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/);
  console.log(about.slice(0, about.findIndex((l) => !l.startsWith("//"))).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  if (!has("help")) console.error(`\nno such flag: ${unknown.join(", ")}`);
  process.exit(has("help") ? 0 : 1);
}

const RUNS = join(ROOT, ".scratch", "card-strength");
const DIR = join(RUNS, flag("dir", "run"));
const RUN = join(DIR, "run.json");
const GAMES = join(DIR, "games.ndjson");
const PLAYER = flag("player", "light");

/** In every run: the zero, the plain creatures, and cards of the first run, to set one pool beside another. */
const YARDSTICKS = ["Plain 2", "Plain 4", "Plain 6", "Grizzly Bears", "Hill Giant", "Craw Wurm", "Serra Angel", "Baneslayer Angel", "Sheoldred, the Apocalypse", "Koma, Cosmos Serpent", "Soul's Attendant", "Adeline, Resplendent Cathar", "Rhystic Study", "Sol Ring", "Solemn Simulacrum"];
const BLANK = "Blank Page";
const CAPTAIN = "Plain Captain";
/** A card's name with this after it is the same card for generic mana, with both, the fleeting one. */
const GENERIC = "\u00a7";
const FLEETING = "~";
/** How many of the permanents are fleeting with `--fleeting`, and in the runs from before it was a choice. */
const FLEETING_SHARE = 0.25;
const DECK = { cards: 61, lands: ["Plains", "Island", "Swamp", "Mountain", "Forest"], landCount: 37 };
const SEATS = ["alice", "bob", "carol", "dave"];
const PLAYERS = Number(flag("players", "4"));
/** Games a process is given at a time, and where one is stopped: a turn, and seconds. */
const BATCH = 8;
const LAST_TURN = 100;
const LONGEST = PLAYER === "light" || PLAYER === "v1" ? 90 : 360;
/** What a card nobody can cast came to, dealt 9,000 times (-2.1 ± 0.8), for a run with too few of them. */
const USUAL_BLANK = -2.1;
/** Costs past this are left out of a pool: a random deck never casts them. */
const DEAREST = 12;

const engineOf = async () => {
  const from = (file) => import(pathToFileURL(join(process.env.CARD_STRENGTH_DIST ?? join(ENGINE, "dist"), file)).href);
  const E = await from("index.js");
  return { E, S: await from("bot/simulate.js"), define: (await from("cards/define.js")).defineCard, rankOf: (await from("cards/edhrec-rank.js")).edhrecRankOf };
};

/** The registry with the test's own cards in it, and the card a pool's name stands for. */
function cardsOf({ E, define }) {
  const registry = E.createDefaultRegistry();
  const plain = (name, manaCost, size, more = {}) =>
    registry.register(define({ name, manaCost, colors: [], types: ["creature"], subtypes: ["Construct"], power: size, toughness: size, text: "", ...more }));
  for (const n of [2, 4, 6]) plain(`Plain ${n}`, `{${n}}`, n);
  plain(BLANK, "{30}", 1);
  plain(CAPTAIN, "{W}{U}{B}{R}{G}", 5, { colors: ["W", "U", "B", "R", "G"], supertypes: ["legendary"] });
  const forGeneric = (cost) => {
    if (cost === null) return null;
    const value = E.manaValue(E.parseManaCost(cost));
    const xs = (cost.match(/\{X\}/g) ?? []).length;
    return "{X}".repeat(xs) + (value > 0 || xs === 0 ? `{${value}}` : "");
  };
  /**
   * `card` with `mark` after its name and every face's, all for generic mana. A card with faces is cast as one
   * of them, by its own definition: with the first renamed alone, a two-faced card kept its coloured cost and
   * its old name, was cast one time in five and found by no one who named it (146 cards, until 2026-12-30).
   */
  const copied = (card, mark) => {
    const faces = card.faces?.map((face) => face + mark) ?? null;
    for (const name of new Set([card.name, ...(card.faces ?? [])])) {
      const face = registry.get(name);
      if (!registry.has(name + mark)) registry.register({ ...face, name: name + mark, manaCost: forGeneric(face.manaCost), ...(faces === null ? {} : { faces }) });
    }
    return card.name + mark;
  };
  /** `name` for generic mana, or `null` for one that can't be cast from the hand that way. */
  const generic = (name) => {
    if (registry.has(name + GENERIC)) return name + GENERIC;
    if (!registry.has(name)) return null;
    const card = registry.get(name);
    return card.manaCost === null || card.types.includes("land") ? null : copied(card, GENERIC);
  };
  const fleeting = (name) => (registry.has(name + GENERIC + FLEETING) ? name + GENERIC + FLEETING : copied(registry.get(name), GENERIC + FLEETING));
  const isPermanent = (name) => !["instant", "sorcery"].some((type) => registry.get(name).types.includes(type));
  return { registry, generic, fleeting, isPermanent };
}

if (process.send !== undefined) await worker();
else if (has("report")) report();
else await main();

/**
 * The two ends of another run's list: its strongest cards and its weakest, by
 * the seats' places, which say more than their wins do after so few games.
 */
function endsOf(dir) {
  const { entries } = JSON.parse(readFileSync(join(RUNS, dir, "run.json"), "utf8"));
  const list = effects(entries, finished(readRows(dir)), { by: placed })
    .filter((x) => !x.name.endsWith(FLEETING) && x.name !== BLANK && x.n >= 20)
    .sort((a, b) => b.points - a.points)
    .map((x) => x.name);
  return [...list.slice(0, Number(flag("best", "100"))), ...list.slice(-Number(flag("worst", "50")))];
}

/** The pool a run plays with: a file of names, the ends of another run's list, or the permanents of some EDHREC ranks among the most played spells. */
async function poolOf(engine) {
  const { E } = engine;
  const { registry, generic, isPermanent } = cardsOf(engine);
  const asked = (name) => registry.has(name) && generic(name) !== null && E.manaValue(E.parseManaCost(registry.get(name).manaCost)) <= DEAREST;
  const file = flag("pool", null);
  const ends = flag("ends", null);
  if (file !== null || ends !== null) {
    const names = ends !== null ? endsOf(ends) : readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter((l) => l !== "" && !l.startsWith("#"));
    const left = names.filter((name) => !asked(name));
    if (left.length > 0) console.log(`left out (not in the pool, a land, or past ${DEAREST} mana): ${left.join(", ")}`);
    return [...new Set([...YARDSTICKS, ...names.filter(asked)])];
  }
  const [from, to] = flag("ranks", "1-600").split("-").map(Number);
  const ranked = [...registry.definitions()].map((card) => ({ name: card.name, rank: engine.rankOf(card.name) ?? Infinity })).filter((card) => card.rank < Infinity && asked(card.name)).sort((a, b) => a.rank - b.rank);
  const spans = flag("spells", "150").split("-").map(Number);
  const spells = ranked.filter((card) => !isPermanent(card.name)).slice(...(spans.length > 1 ? spans : [0, spans[0]]));
  const permanents = ranked.filter((card) => isPermanent(card.name) && card.rank >= from && card.rank <= to);
  return [...new Set([...YARDSTICKS, ...permanents.map((card) => card.name), ...spells.map((card) => card.name)])];
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  if (!existsSync(RUN)) {
    const decks = flag("decks", null);
    const engine = await engineOf();
    const run = { player: PLAYER, players: PLAYERS, began: new Date().toISOString() };
    if (decks !== null) {
      const { registry } = cardsOf(engine);
      run.decks = resolve(ROOT, decks);
      const nonland = (name) => registry.has(name) && !registry.get(name).types.includes("land");
      run.entries = [...new Set(decksIn(run.decks).flatMap((deck) => deck.cards))].filter(nonland).sort();
    } else {
      run.pool = await poolOf(engine);
      run.fleeting = has("fleeting") ? FLEETING_SHARE : 0;
      const { isPermanent } = cardsOf(engine);
      run.entries = [BLANK, ...run.pool.flatMap((name) => (run.fleeting > 0 && isPermanent(name) ? [name, name + FLEETING] : [name]))];
    }
    writeFileSync(RUN, JSON.stringify(run));
  }
  const run = JSON.parse(readFileSync(RUN, "utf8"));
  if (run.player !== PLAYER) throw new Error(`${DIR} was played by ${run.player}: give --player ${run.player}, or another --dir`);
  if ((run.players ?? 4) !== PLAYERS) throw new Error(`${DIR} is of ${run.players ?? 4}-player games: give --players ${run.players ?? 4}, or another --dir`);
  const rows = readRows();
  const next = rows.reduce((most, row) => Math.max(most, row.g + 1), 0);
  // Which build played which games: a card the bots are taught to play better is another card from then on.
  const commit = commitNow();
  if (run.builds?.at(-1)?.commit !== commit) {
    (run.builds ??= []).push({ from: next, commit });
    writeFileSync(RUN, JSON.stringify(run));
  }
  const until = has("minutes") ? Date.now() + Number(flag("minutes")) * 60_000 : null;
  const games = until === null ? Number(flag("games", "4000")) : 1_000_000;
  console.log(`${run.decks ? `${decksIn(run.decks).length} decks` : `${run.pool.length} cards`}, ${rows.length} games so far${until === null ? `, ${games} more` : `; to ${new Date(until).toLocaleTimeString("en-US")}`}`);
  const parallel = Number(flag("parallel", "14"));
  if (has("frozen")) process.env.CARD_STRENGTH_DIST = workingDist().dist;
  // Handed out a few at a time, and none once the time is up.
  const jobs = Array.from({ length: Math.ceil(games / BATCH) }, (_, i) => ({ from: next + i * BATCH, count: BATCH, until }));
  let played = 0;
  const errors = new Map();
  await runForks({
    url: import.meta.url, heapMb: 1800, jobs, atOnce: parallel, timeoutMs: (LONGEST * BATCH + 120) * 1000,
    onEnd: (job, { result, lost, err }) => {
      if (lost !== undefined) return console.log(`games ${job.from}-${job.from + job.count - 1} lost (${lost}): ${(err ?? "").slice(0, 200)}`);
      for (const row of result) {
        appendFileSync(GAMES, `${JSON.stringify(row)}\n`);
        played += 1;
        if (row.error === undefined) continue;
        const kind = kindOf(row);
        if (!errors.has(kind)) console.log(`game ${row.g}: ${row.error}`);
        errors.set(kind, (errors.get(kind) ?? 0) + 1);
      }
      if (played > 0 && Math.floor(played / 500) > Math.floor((played - result.length) / 500)) console.log(`${played} games`);
    },
  });
  console.log(`${played} games played`);
  report();
}

/** The commit `dist/` was built from, as near as can be told: what is checked out, marked where the engine has changes of its own. */
function commitNow() {
  const git = (...what) => execFileSync("git", what, { cwd: ROOT, encoding: "utf8" }).trim();
  try {
    return git("rev-parse", "--short=9", "HEAD") + (git("status", "--porcelain", "--", "engine/src") === "" ? "" : "+");
  } catch {
    return "unknown";
  }
}

function kindOf(row) {
  return row.error.split("\n")[0];
}

function finished(rows) {
  return rows.filter((row) => row.error === undefined && row.unfinished === undefined);
}

function decksIn(dir) {
  return readdirSync(dir).filter((file) => file.endsWith(".json")).sort().map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));
}

async function worker() {
  // It runs for hours beside whatever else the machine is for.
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // at the usual one, then
  }
  const engine = await engineOf();
  const { E, S } = engine;
  const { registry, generic, fleeting, isPermanent } = cardsOf(engine);
  const run = JSON.parse(readFileSync(RUN, "utf8"));
  const decks = run.decks === undefined ? null : decksIn(run.decks);
  const place = new Map(run.entries.map((name, i) => [decks !== null ? name : name === BLANK ? generic(BLANK) : name.endsWith(FLEETING) ? fleeting(name.slice(0, -1)) : generic(name), i]));
  const seats = SEATS.slice(0, PLAYERS).map(E.asPlayerId);
  const seat = (player) =>
    PLAYER === "light" ? new S.LightActingController(player, registry)
      : PLAYER === "v1" ? new E.HeuristicBotController(player, registry)
        : seatBot(E, player, registry, clockOf(E, PLAYER));

  /** `count` different members of `from`. */
  const draw = (from, count, roll) => {
    const left = [...from];
    const drawn = [];
    while (drawn.length < count && left.length > 0) {
      const at = Math.floor(roll() * left.length);
      drawn.push(left[at]);
      left[at] = left.at(-1);
      left.pop();
    }
    return drawn;
  };
  const randomDeck = (player, roll) => ({
    player,
    commanders: [CAPTAIN],
    cards: [
      ...draw(run.pool, DECK.cards, roll).map((name) => (isPermanent(name) && roll() < (run.fleeting ?? FLEETING_SHARE) ? fleeting(name) : generic(name))),
      generic(BLANK),
      ...Array.from({ length: DECK.landCount }, (_, i) => DECK.lands[i % DECK.lands.length]),
    ],
  });

  const play = (g) => {
    const began = Date.now();
    const roll = rng(g * 15485863 + 11);
    for (let i = 0; i < 5; i += 1) roll();
    const four = decks === null ? null : draw(decks.map((_, i) => i), PLAYERS, roll);
    const game = E.Game.create({
      seed: g + 1, registry, mulligans: true, rules: E.COMMANDER_RULES,
      controllers: Object.fromEntries(seats.map((player) => [player, seat(player)])),
      decks: seats.map((player, i) => (four === null ? randomDeck(player, roll) : { player, cards: decks[four[i]].cards, commanders: decks[four[i]].commanders })),
    });
    game.advanceUntil((s) => s.awaiting?.kind !== "mulligan" && s.turn.number >= 1 && s.turn.step !== "untap" && s.priority.holder !== null);
    const at = (id) => place.get(game.state.objects[id]?.cardName) ?? -1;
    const deal = seats.map((player) => {
      const { hand, library } = game.state.zones.perPlayer[player];
      return { h: hand.map(at).filter((i) => i >= 0), l: library.slice(0, 14).map(at) };
    });
    const over = (s) => s.turn.number > LAST_TURN || Date.now() - began > LONGEST * 1000;
    // A fleeting permanent goes once the stack is empty again: all it did on arriving is done.
    const leaving = [];
    /** For each seat, the turn it first cast each entry. */
    const cast = seats.map(() => ({}));
    let read = 0;
    const watch = () => {
      for (; read < game.events.length; read += 1) {
        const event = game.events[read];
        if (event.type === "spell-cast") {
          const i = at(event.object);
          if (i >= 0) cast[seats.indexOf(event.player)][i] ??= game.state.turn.number;
        } else if (event.type === "permanent-entered-battlefield") {
          const object = game.state.objects[event.object];
          if (object?.cardName.endsWith(FLEETING) && !object.isToken) leaving.push([object.id, object.zoneChangeCount]);
        }
      }
    };
    for (;;) {
      game.advanceUntil((s) => {
        watch();
        return over(s) || (leaving.length > 0 && s.awaiting === null && s.zones.shared.stack.length === 0);
      });
      if (game.state.result.over || over(game.state) || leaving.length === 0) break;
      for (const [id, stint] of leaving.splice(0)) {
        const object = game.state.objects[id];
        if (object?.zone === "battlefield" && object.zoneChangeCount === stint) game.debugMove(id, "exile");
      }
    }
    const { result, players, turn } = game.state;
    return {
      g, win: result.over && result.winner !== null ? seats.indexOf(result.winner) : -1, turns: turn.number,
      out: seats.map((player) => (players[player].hasLost ? (players[player].lostOnTurn ?? 0) : 0)),
      ...(result.over ? {} : { unfinished: true }), ...(four === null ? {} : { decks: four }), deal, cast,
    };
  };

  process.on("message", ({ from, count, until }) => {
    const rows = [];
    for (let g = from; g < from + count; g += 1) {
      if (until !== null && Date.now() > until) break;
      try {
        rows.push(play(g));
      } catch (error) {
        rows.push({ g, error: String(error?.stack ?? error).slice(0, 300) });
      }
    }
    process.send(rows);
  });
}

function readRows(dir = null) {
  const file = dir === null ? GAMES : join(RUNS, dir, "games.ndjson");
  return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
}

/** What isn't in the list, first: a card that stops games, or has nobody win them, is a fault to look into. */
function dropped(entries, all) {
  const failed = new Map();
  for (const row of all) if (row.error !== undefined) failed.set(kindOf(row), [...(failed.get(kindOf(row)) ?? []), row.g]);
  for (const [kind, games] of failed) console.log(`${games.length} stopped by "${kind}": game ${games.slice(0, 5).join(", ")}${games.length > 5 ? "…" : ""}`);
  const ended = all.filter((row) => row.error === undefined);
  for (const [what, is] of [["cut short, left out", (row) => row.unfinished === true], ["drawn, a loss for everyone", (row) => row.unfinished === undefined && row.win < 0]]) {
    const n = ended.filter(is).length;
    if (n === 0) continue;
    const cards = goesWith(entries, ended, is).slice(0, 4).map((x) => `${x.name} (${x.share.toFixed(1)}% of the ${x.n} it was cast in)`);
    console.log(`${n} ${what} (${((100 * n) / ended.length).toFixed(1)}%)${cards.length > 0 ? `; most with ${cards.join(", ")}` : ""}`);
  }
}

function report() {
  const { entries, decks, players = 4 } = JSON.parse(readFileSync(RUN, "utf8"));
  const all = readRows();
  const rows = finished(all);
  dropped(entries, all);
  const card = (name) => !name.endsWith(FLEETING);
  const dealtEarly = effects(entries, rows);
  // A blank card too little dealt to go by (a run without one, or its first games) is put where the first runs had it.
  const zero = dealtEarly.find((x) => x.name === BLANK && x.n >= 1000)?.points ?? USUAL_BLANK;
  const list = onceCast(dealtEarly, rows, zero);
  const at = new Map(list.map((x) => [x.name, x]));
  const cards = shrunk(list.filter((x) => card(x.name) && x.name !== BLANK && x.n >= (decks === undefined ? 20 : 100))).sort((a, b) => b.best - a.best);
  if (cards.length === 0) return console.log(`${rows.length} games so far: too few to say anything`);
  const signed = (x) => `${x >= 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(1)}`;
  const blank = at.get(BLANK);
  const dealt = cards.reduce((sum, x) => sum + x.n, 0) / cards.length;
  console.log(`${rows.length} games (${all.length - rows.length} stopped or unfinished, left out), ${cards.length} cards dealt early ${dealt.toFixed(0)} times each; played again, the list would match itself ${repeats(entries, rows, card).toFixed(2)}`);
  if (blank !== undefined) console.log(`a card nobody can cast: ${signed(blank.points)} ± ${blank.error.toFixed(1)}. A card below that loses games in its player's hands`);
  const line = (x) => {
    const gone = at.get(x.name + FLEETING);
    const once = x.cast === null ? "seldom cast" : `${signed(x.cast).padStart(6)} ± ${x.castError.toFixed(1)}`;
    return `  ${x.name.padEnd(36)} ${once.padEnd(14)} ${signed(x.points).padStart(6)} ± ${x.error.toFixed(1)}   cast ${(100 * x.share).toFixed(0).padStart(3)}%${gone !== undefined && gone.n >= 20 ? `   leaves at once ${signed(gone.points).padStart(6)} ± ${gone.error.toFixed(1)}` : ""}`;
  };
  const asked = flag("card", null);
  if (asked !== null) {
    for (const name of asked.split("|")) console.log(cards.some((x) => x.name === name) ? line(cards.find((x) => x.name === name)) : `  ${name}: not measured`);
    return;
  }
  const top = Number(flag("top", "30"));
  console.log(`\npoints of win chance: once cast, over a card that does nothing; and for being dealt it early, which favours the cheap ones (even is ${Math.round(100 / players)}%)`);
  for (const x of cards.filter((c) => c.cast !== null).sort((a, b) => b.cast - a.cast).slice(0, top)) console.log(line(x));
  console.log("  the worst to be dealt:");
  for (const x of cards.slice(Math.max(0, cards.length - Math.ceil(top / 2)))) console.log(line(x));

  const hurts = castAgainstHeld(entries, rows).filter((x) => card(x.name) && x.points < -x.error).sort((a, b) => a.points - b.points);
  if (hurts.length === 0) return;
  console.log("\ndealt early, won less often by those who cast it than by those who didn't");
  for (const x of hurts.slice(0, top)) console.log(`  ${x.name.padEnd(36)} ${x.cast.toFixed(0).padStart(3)}% against ${x.held.toFixed(0).padStart(2)}%   ${signed(x.points)} ± ${x.error.toFixed(1)}`);
}
