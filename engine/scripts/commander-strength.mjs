// How strong the most played commanders are, and how much of it is the
// commander: whole four-player games between their own average decks (EDHREC's),
// each seat's commander the real one or a blank of the same colours that nobody
// can cast (2026-12-30, `docs/plans/card-strength.md`, "The commanders").
//   npm run decks:average -w engine -- --from 1 --count 100 --all        # the decks, once
//   npm run bot:commanders -w engine -- [--top 100] [--minutes 60 | --games N] --dir NAME [--parallel 14]
//   npm run bot:commanders -w engine -- --only "Edgar Markov|Krenko, Mob Boss" --player work:300 --dir full
//   npm run bot:commanders -w engine -- --report --dir NAME[,NAME] [--json FILE]
// A deck's wins say how good its hundred cards are together. The same ninety-nine
// with a commander nobody can cast say what is left without it, and the gap is
// the commander's: what it adds to the deck built around it, body and all. Two
// decks of one strength can be a commander carrying a pile and a pile that
// needs none.
// Every deck plays once in each round of deals, and each deal is played twice,
// the seats that had their commander with the blank and the others with theirs:
// a deck is set against itself on the same cards. Who finished ahead of whom is
// read from every game, not the winner alone, and each deck is set against the
// decks it met (a Plackett-Luce fit): about half again as many games' worth.
// Each number is drawn towards the average as far as chance could have made it
// (`commander-strength-fit.mjs`), with its 95% error.
// The deals are numbered from `--first` (0): two runs with the same one play the
// same deals, which compares two builds or two players, and is no second
// opinion on a commander. Give a run that is to be one a number far on.
// A commander the quick bots can't work reads low here, and that is what it is
// worth in their hands: `--player work:300` asks the live bots, some thirty
// times slower. A run carries on where its folder left off
// (`.scratch/commander-strength/<dir>/`).
// Each game also keeps what every seat did to the others and what put it out:
// `--report --how` says how each deck wins and loses with its commander.
// Flags: --top N (100, by decks run as commander), --only "A|B", --first DEAL,
// --player light|v1|work:MS (light), --dist DIR (a build kept aside),
// --watch-port 4024 | --no-watch. It plays `dist/`.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { clockOf } from "./bot-clock.mjs";
import { seatBot } from "./combo-table.mjs";
import { fitOrder, winShare } from "./commander-strength-fit.mjs";
import { serveJudgePage } from "./judge-page.mjs";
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
const FLAGS = ["dir", "games", "minutes", "parallel", "player", "top", "only", "first", "report", "how", "json", "dist", "watch-port", "no-watch"];
const unknown = args.filter((a) => a.startsWith("--") && !FLAGS.includes(a.slice(2)));
if (unknown.length > 0) {
  const about = readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/);
  console.log(about.slice(0, about.findIndex((l) => !l.startsWith("//"))).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  if (!has("help")) console.error(`\nno such flag: ${unknown.join(", ")}`);
  process.exit(has("help") ? 0 : 1);
}

const DECKS = join(ROOT, ".scratch", "edhrec-average");
/** The run's folder, or for a report several, of the same decks and other deals. */
const DIRS = flag("dir", "run").split(",").map((name) => join(ROOT, ".scratch", "commander-strength", name));
const [DIR] = DIRS;
const RUN = join(DIR, "run.json");
const GAMES = join(DIR, "games.ndjson");
const PLAYER = flag("player", "light");
const QUICK = PLAYER === "light" || PLAYER === "v1";
const SEATS = ["alice", "bob", "carol", "dave"];

/** Games a process is given at a time, and where one is stopped: a turn, and seconds. */
const BATCH = QUICK ? 8 : 1;
const LAST_TURN = 100;
const LONGEST = QUICK ? 120 : 600;

/** The commanders by decks run, `{ rank, name, decks }`. */
const ranked = () =>
  readFileSync(join(ENGINE, "src", "cards", "top-commanders.txt"), "utf8")
    .split("\n")
    .map((line) => /^\[.\]\s+(\d+)\s+(.+?)\s{2,}(\d+) decks/.exec(line))
    .filter((m) => m !== null)
    .map((m) => ({ rank: Number(m[1]), name: m[2], decks: Number(m[3]) }));
const rowsIn = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
const finished = (rows) => rows.filter((row) => row.error === undefined && row.unfinished === undefined && row.win >= 0);

if (process.send !== undefined) await worker();
else if (has("report")) report();
else await main();

async function main() {
  if (DIRS.length > 1) throw new Error("one --dir to play into; several are for --report");
  mkdirSync(DIR, { recursive: true });
  if (!existsSync(RUN)) {
    const files = new Map(
      readdirSync(DECKS)
        .filter((file) => file.endsWith(".json"))
        .map((file) => [JSON.parse(readFileSync(join(DECKS, file), "utf8")).commanders[0], file]),
    );
    const only = flag("only", null)?.split("|").map((name) => name.trim());
    const wanted = ranked().filter(({ name, rank }) => (only === undefined || only === null ? rank <= Number(flag("top", "100")) : only.includes(name)));
    const missing = wanted.filter(({ name }) => !files.has(name));
    if (missing.length > 0) console.log(`no average deck for ${missing.map(({ name }) => name).join(", ")} (decks:average -- --all)`);
    const decks = wanted.filter(({ name }) => files.has(name)).map((it) => ({ ...it, file: files.get(it.name) }));
    // Each round deals every deck once, four to a table.
    decks.length -= decks.length % SEATS.length;
    writeFileSync(RUN, JSON.stringify({ player: PLAYER, first: Number(flag("first", "0")), began: new Date().toISOString(), dist: flag("dist", "engine/dist"), decks }));
  }
  const run = JSON.parse(readFileSync(RUN, "utf8"));
  if (run.player !== PLAYER) throw new Error(`${DIR} was played by ${run.player}: give --player ${run.player}, or another --dir`);
  const rows = rowsIn(GAMES);
  const next = rows.reduce((most, row) => Math.max(most, row.g + 1), 0);
  const before = rows.length;
  const until = has("minutes") ? Date.now() + Number(flag("minutes")) * 60_000 : null;
  const games = until === null ? Number(flag("games", "2000")) : 1_000_000;
  console.log(`${run.decks.length} commanders, ${rows.length} games so far${until === null ? `, ${games} more` : `; to ${new Date(until).toLocaleTimeString("en-US")}`}`);
  const startedAt = Date.now();
  let totals = { at: 0, text: "the first list comes after 200 games" };
  if (!has("no-watch")) {
    const url = await serveJudgePage(Number(flag("watch-port", "4024")), () => {
      if (rows.length >= 200 && rows.length >= totals.at + 200) totals = { at: rows.length, text: listed(run, rows, 15) };
      const played = rows.length - before;
      const pace = played / Math.max(1, Date.now() - startedAt);
      const total = until === null ? games : Math.max(played, Math.round(pace * (until - startedAt)));
      return {
        title: "How strong are the most played commanders?",
        about: `${run.decks.length} commanders in their own average decks, four to a table, each seat's commander real or a blank nobody can cast; ${run.player} bots`,
        startedAt, total, parallel: Number(flag("parallel", "14")),
        done: rows.slice(-12).reverse().map((row) => ({ name: `game ${row.g}`, seconds: row.s ?? 0, text: row.error ?? tableOf(run, row) })), running: [], totals: totals.text,
      };
    });
    if (url !== null) console.log(`follow it at ${url}`);
  }
  const jobs = Array.from({ length: Math.ceil(games / BATCH) }, (_, i) => ({ from: next + i * BATCH, count: BATCH, until }));
  const errors = new Map();
  await runForks({
    url: import.meta.url, heapMb: 1800, jobs, atOnce: Number(flag("parallel", "14")), timeoutMs: (LONGEST * BATCH + 120) * 1000,
    onEnd: (job, { result, lost, err }) => {
      if (lost !== undefined) return console.log(`games ${job.from}-${job.from + job.count - 1} lost (${lost}): ${(err ?? "").slice(0, 200)}`);
      for (const row of result) {
        appendFileSync(GAMES, `${JSON.stringify(row)}\n`);
        rows.push(row);
        if (row.error === undefined) continue;
        const kind = row.error.split("\n")[0];
        if (!errors.has(kind)) console.log(`game ${row.g}: ${row.error}`);
        errors.set(kind, (errors.get(kind) ?? 0) + 1);
      }
    },
  });
  report();
}

function tableOf(run, row) {
  return row.decks.map((d, seat) => `${run.decks[d].name.split(",")[0]}${row.on[seat] ? "" : " (blank)"}${row.win === seat ? " won" : row.out[seat] > 0 ? ` out on ${row.out[seat]}` : ""}`).join(", ");
}

async function worker() {
  // It runs for an hour beside whatever else the machine is for.
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // at the usual one, then
  }
  const from = (file) => import(pathToFileURL(join(resolve(ROOT, flag("dist", "engine/dist")), file)).href);
  const E = await from("index.js");
  const S = await from("bot/simulate.js");
  const { defineCard } = await from("cards/define.js");
  const registry = E.createDefaultRegistry();
  const run = JSON.parse(readFileSync(RUN, "utf8"));
  const decks = run.decks.map(({ file }) => JSON.parse(readFileSync(join(DECKS, file), "utf8")));
  /** A commander of `name`'s colours that nobody can cast. */
  const blankFor = (name) => {
    const colors = [...E.colorIdentityOf(registry.get(name), registry)];
    const blank = `Nobody (${["W", "U", "B", "R", "G"].filter((c) => colors.includes(c)).join("") || "C"})`;
    if (!registry.has(blank)) {
      registry.register(defineCard({ name: blank, manaCost: `{30}${colors.map((c) => `{${c}}`).join("")}`, colors, types: ["creature"], supertypes: ["legendary"], subtypes: ["Construct"], power: 1, toughness: 1, text: "" }));
    }
    return blank;
  };
  const blanks = decks.map((deck) => blankFor(deck.commanders[0]));
  const seats = SEATS.map(E.asPlayerId);
  const seat = (player) =>
    PLAYER === "light" ? new S.LightActingController(player, registry)
      : PLAYER === "v1" ? new E.HeuristicBotController(player, registry)
        : seatBot(E, player, registry, clockOf(E, PLAYER));

  /** The decks at table `g`, and which have their commander: each round of
   * deals a shuffle of them all, each deal played both ways round. */
  const tableAt = (g) => {
    const deal = run.first + Math.floor(g / 2);
    const tables = decks.length / SEATS.length;
    const round = Math.floor(deal / tables);
    const roll = rng(round * 7919 + 17);
    for (let i = 0; i < 5; i += 1) roll();
    const order = decks.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(roll() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const real = order.map(() => roll() < 0.5);
    const table = (deal % tables) * SEATS.length;
    return { deal, four: order.slice(table, table + SEATS.length), on: real.slice(table, table + SEATS.length).map((it) => it === (g % 2 === 0)) };
  };

  const play = (g) => {
    const began = Date.now();
    const { deal, four, on } = tableAt(g);
    const game = E.Game.create({
      seed: deal + 1, registry, mulligans: true, rules: E.COMMANDER_RULES,
      controllers: Object.fromEntries(seats.map((player) => [player, seat(player)])),
      decks: seats.map((player, i) => ({ player, cards: decks[four[i]].cards, commanders: on[i] ? decks[four[i]].commanders : [blanks[four[i]]] })),
    });
    const casts = seats.map(() => 0);
    const first = seats.map(() => null);
    const tally = accountOf(game, seats);
    let read = 0;
    const watch = () => {
      for (; read < game.events.length; read += 1) {
        const event = game.events[read];
        tally.read(event);
        if (event.type !== "spell-cast" || game.state.objects[event.object]?.isCommander !== true) continue;
        const i = seats.indexOf(event.player);
        casts[i] += 1;
        first[i] ??= game.state.turn.number;
      }
    };
    game.advanceUntil((s) => {
      watch();
      return s.turn.number > LAST_TURN || Date.now() - began > LONGEST * 1000;
    });
    watch();
    const { result, players, turn } = game.state;
    return {
      g, deal, decks: four, on: on.map(Number), win: result.over && result.winner !== null ? seats.indexOf(result.winner) : -1, turns: turn.number,
      out: seats.map((player) => (players[player].hasLost ? (players[player].lostOnTurn ?? 0) : 0)), casts, first,
      did: tally.did, end: tally.end,
      s: Math.round((Date.now() - began) / 1000), ...(result.over ? {} : { unfinished: true }),
    };
  };

  process.on("message", ({ from: start, count, until }) => {
    const rows = [];
    for (let g = start; g < start + count; g += 1) {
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

/** What each seat of `game` does to the others' life and what puts it out, read
 * event by event. `did`: life taken by combat damage, by other damage and by
 * loss, how much of the three its commander dealt itself, life it cost itself
 * and life it gained, players it put out, its own turns, and those that began
 * with its commander in play. `end`: why it lost, by whose hand (a seat, or
 * null) and by which of those means. */
function accountOf(game, seats) {
  const did = seats.map(() => ({ combat: 0, damage: 0, loss: 0, commander: 0, own: 0, gained: 0, kills: 0, turns: 0, up: 0, used: 0, fired: 0 }));
  const end = seats.map(() => null);
  const last = seats.map(() => null);
  const at = (player) => seats.indexOf(player);
  const hurt = (victim, by, means, amount, commander) => {
    if (victim < 0) return;
    last[victim] = { by: by < 0 ? null : by, means };
    if (by === victim) did[by].own += amount;
    else if (by >= 0) {
      did[by][means] += amount;
      if (commander) did[by].commander += amount;
    }
  };
  return {
    did,
    end,
    read(event) {
      if (event.type === "damage-dealt" && event.target.kind === "player") {
        hurt(at(event.target.player), at(event.by), event.combat ? "combat" : "damage", event.amount, game.state.objects[event.source]?.isCommander === true);
      } else if (event.type === "life-changed") {
        if (event.delta > 0) did[at(event.player)].gained += event.delta;
        else if (event.byEffectOf !== undefined) hurt(at(event.player), at(event.byEffectOf), "loss", -event.delta, false);
      } else if (event.type === "ability-activated" || event.type === "ability-triggered") {
        const source = game.state.objects[event.source];
        const seat = source?.isCommander === true ? at(source.owner) : -1;
        if (seat >= 0) did[seat][event.type === "ability-activated" ? "used" : "fired"] += 1;
      } else if (event.type === "life-paid") {
        hurt(at(event.player), at(event.player), "own", event.amount, false);
      } else if (event.type === "turn-began") {
        const seat = at(event.activePlayer);
        did[seat].turns += 1;
        if (Object.values(game.state.objects).some((object) => object.isCommander === true && object.zone === "battlefield" && object.owner === event.activePlayer)) did[seat].up += 1;
      } else if (event.type === "player-lost") {
        const seat = at(event.player);
        const drew = /library/.test(event.reason);
        const { by, means } = drew ? { by: null, means: null } : (last[seat] ?? { by: null, means: null });
        end[seat] = { why: event.reason, by, means };
        if (by !== null && by !== seat) did[by].kills += 1;
      }
    },
  };
}

/** What the games say of each commander, the most it adds first. */
function standings(run, rows) {
  const played = finished(rows);
  const n = run.decks.length;
  const fit = fitOrder(played, n);
  return run.decks
    .map(({ name, rank, decks }, d) => {
      const seats = played.flatMap((row) => row.decks.flatMap((deck, seat) => (deck === d ? [{ row, seat }] : [])));
      const withIt = seats.filter(({ row, seat }) => row.on[seat] === 1);
      const without = seats.filter(({ row, seat }) => row.on[seat] === 0);
      const wins = (list) => list.filter(({ row, seat }) => row.win === seat).length;
      const cast = withIt.filter(({ row, seat }) => row.casts[seat] > 0);
      return {
        name, rank, decks, n: withIt.length, wins: wins(withIt), nOff: without.length, winsOff: wins(without),
        ...winShare(fit, d),
        cast: cast.length / Math.max(1, withIt.length),
        firstRound: cast.reduce((sum, { row, seat }) => sum + Math.ceil(row.first[seat] / 4), 0) / Math.max(1, cast.length),
        how: howOf(withIt),
      };
    })
    .sort((a, b) => b.adds - a.adds);
}

/** What `seats` (each a game's row and a place in it) did and what put them out, a game; null where the games don't say. */
function howOf(seats) {
  const kept = seats.filter(({ row }) => row.did !== undefined);
  if (kept.length === 0) return null;
  const mean = (of) => kept.reduce((sum, it) => sum + of(it), 0) / kept.length;
  const a = (field) => mean(({ row, seat }) => row.did[seat][field] ?? 0);
  const lost = kept.filter(({ row, seat }) => row.end[seat] !== null);
  const byItself = lost.filter(({ row, seat }) => row.end[seat].by === seat || /library/.test(row.end[seat].why)).length / Math.max(1, lost.length);
  return { combat: a("combat"), damage: a("damage"), loss: a("loss"), commander: a("commander"), own: a("own"), gained: a("gained"), kills: a("kills"), up: a("up") / Math.max(1e-9, a("turns")), used: a("used"), fired: a("fired"), byItself };
}

function lineOf(x) {
  const pct = (share) => `${(100 * share).toFixed(1)}%`.padStart(5);
  return `${ptsOf(x.adds).padStart(6)} ± ${(100 * x.addsError).toFixed(1).padStart(4)}   wins ${pct(x.on)} with it, ${pct(x.off)} without   (${x.wins}/${x.n}, ${x.winsOff}/${x.nOff})   cast in ${pct(x.cast)}, round ${x.firstRound.toFixed(1)}   #${x.rank} ${x.name}`;
}

function ptsOf(x) {
  return `${x >= 0 ? "+" : ""}${(100 * x).toFixed(1)}`;
}

function listed(run, rows, most) {
  const list = standings(run, rows);
  return [
    `What each adds to its own deck, in points of win chance (an even seat wins 25%); ${finished(rows).length} games`,
    ...list.slice(0, most).map(lineOf), "…", ...list.slice(-Math.min(most, list.length - most)).map(lineOf),
  ].join("\n");
}

function report() {
  const runs = DIRS.map((dir) => JSON.parse(readFileSync(join(dir, "run.json"), "utf8")));
  const [run] = runs;
  const decksOf = ({ player, decks }) => `${player} ${decks.map(({ file }) => file).join()}`;
  if (runs.some((other) => decksOf(other) !== decksOf(run))) throw new Error("those folders are of other decks, or other players");
  const rows = DIRS.flatMap((dir) => rowsIn(join(dir, "games.ndjson")));
  const deals = new Set(rows.map((row) => `${row.deal ?? row.g} ${row.on}`));
  if (deals.size < rows.length) console.log(`${rows.length - deals.size} of the deals are in more than one folder: give a run of its own a --first`);
  const failed = new Map();
  for (const row of rows) if (row.error !== undefined) failed.set(row.error.split("\n")[0], [...(failed.get(row.error.split("\n")[0]) ?? []), row.g]);
  for (const [kind, games] of failed) console.log(`${games.length} stopped by "${kind}": game ${games.slice(0, 5).join(", ")}`);
  const cut = rows.filter((row) => row.unfinished === true);
  const drawn = rows.filter((row) => row.error === undefined && row.unfinished === undefined && row.win < 0);
  console.log(`${rows.length} games, ${finished(rows).length} finished; ${cut.length} cut short, ${drawn.length} drawn`);
  // Those are left out, so a deck that they go with is worth more or less than it reads.
  const often = run.decks.map(({ name }, d) => ({ name, n: cut.filter((row) => row.decks.includes(d)).length })).filter(({ n }) => n >= 3 && n > (3 * cut.length * SEATS.length) / run.decks.length);
  if (often.length > 0) console.log(`  cut short most with ${often.sort((a, b) => b.n - a.n).map(({ name, n }) => `${name} (${n})`).join(", ")}`);
  if (finished(rows).length < 10 * run.decks.length / SEATS.length) return console.log("too few games for a list yet");
  const list = standings(run, rows);
  console.log("\nWhat each commander adds to its own average deck, in points of win chance, each drawn towards the average as far as chance could have made it:");
  for (const x of list) console.log(lineOf(x));
  console.log("\nThe strongest decks, commander and all:");
  for (const x of [...list].sort((a, b) => b.on - a.on).slice(0, 25)) console.log(`${(100 * x.on).toFixed(1).padStart(5)}% ± ${(100 * x.onError).toFixed(1)}   adds ${ptsOf(x.adds)}   #${x.rank} ${x.name}`);
  if (has("how")) {
    console.log("\nHow each deck plays with its commander, a game (life taken: by combat, other damage and loss; the share of it the commander dealt itself; its own life spent and gained; players put out; own turns begun with the commander in play; its abilities activated and triggered a game; and of the games it lost, those by its own hand or an empty library):");
    for (const x of [...list].sort((a, b) => b.on - a.on)) console.log(howLine(x));
  }
  if (has("json")) writeFileSync(flag("json"), JSON.stringify({ run: { ...run, games: finished(rows).length }, list }));
}

function howLine({ name, on, how }) {
  if (how === null) return `${name}: not kept`;
  const share = (x) => `${Math.round(100 * x)}%`.padStart(4);
  const taken = how.combat + how.damage + how.loss;
  const by = (x) => share(x / Math.max(1e-9, taken));
  return `${(100 * on).toFixed(0).padStart(3)}%  life taken ${taken.toFixed(0).padStart(3)} (${by(how.combat)}${by(how.damage)}${by(how.loss)}), commander ${by(how.commander)}; spent ${how.own.toFixed(0).padStart(3)} gained ${how.gained.toFixed(0).padStart(3)}; put out ${how.kills.toFixed(2)}; out ${share(how.up)} of turns; used ${how.used.toFixed(1)} triggered ${how.fired.toFixed(1)}; lost by itself ${share(how.byItself)}  ${name}`;
}
