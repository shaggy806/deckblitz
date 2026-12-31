// Where the full bot does other than its own scores say (2026-12-30). Whole games of four full bots with real decks, and
// at every move the search made, the score of what it did beside the best score it gave. Rules hold a card back, plans
// are followed, guards refuse: nearly all of it is meant. What isn't shows in five lists:
//
//   a win passed over      its best move won the game on the spot, and it did something else
//   a way out not taken    what it did loses the game by its own reading, and another move didn't
//   worse than passing     a move 3 points or more under a pass, with no plan behind it (Doomsday, cast for a tutor)
//   waited, and never came a pass 12 points or more under a cast that wasn't made within a round either
//   a lesser play made     the same of another play, with no plan behind it: often the better one's mana
//
//   npm run bot:own-scores -w engine -- [--minutes 20] [--parallel 6] [--decks "A,B,C,D[;…]"] [--from 1] [--top 14]
//     [--budget work] [--out .scratch/own-scores.ndjson] [--read] [--save DIR] [--dist DIR] [--watch-port 4023 | --no-watch]
//
// `--save` writes the position before each move listed (`{ seat, state, did, best }`), to ask it again without the game;
// `--dist` plays another build, one kept beside the working one being the way to go on changing it meanwhile.
// It found an overloaded Cyclonic Rift held through a turn that lost the game (`nowOrNever` in `eval-bot.ts`), and the mana
// of a held Infernal Grasp spent on next to nothing (`spendsInstantMana`). A line is a place to read, not a verdict:
// `bot:watch` with the game's decks and seed plays it again. The score is the bot's own, so what it values wrongly isn't
// here. A game takes two or three minutes and 1.3 GB a process.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { clockOf } from "./bot-clock.mjs";
import { seatBot } from "./combo-table.mjs";
import { describeAnswer } from "./describe-answer.mjs";
import { serveJudgePage } from "./judge-page.mjs";
import { finishGame, keepGame } from "./keep-game.mjs";
import { runForks } from "./process-pool.mjs";
import { rng } from "./redeal.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, flag("out", ".scratch/own-scores.ndjson"));
const MINUTES = Number(flag("minutes", "20")), TOP = Number(flag("top", "14"));
const SAVE = args.includes("--save") ? join(ROOT, flag("save")) : null;
/** A game won, and one lost, as the evaluation scores them; a seat out or about to be (`outcomeOf`'s `doomed`); a guard's verdict. */
const WON = 9e5, LOST = -9e5, DOOMED = -4000, GUARD = 4e5, UNSAFE = -5e7;
const losing = (score) => score <= LOST || (score <= DOOMED && score > LOST / 10);
/** The card a move casts, as `describeAnswer` words it. */
const castIn = (words) => /^Cast (.+?)(?: →| \(|$)/.exec(words)?.[1];
/** Whether that cast came within a round of `row`. */
const came = (row, game) =>
  game.casts.some(([turn, seat, card]) => seat === row.seat && card === castIn(row.best) && turn >= row.turn && turn <= row.turn + game.out.length);
/** Whether `row`'s seat won the game that very turn. */
const wonThen = (row, game) => game.win === row.seat && game.turns === row.turn;
/** The lists a move is on. */
const LISTS = [
  // Not where it won that turn all the same: a plan may put another card ahead of the one that wins.
  ["a win passed over", (r, game) => r.score >= WON && r.got < WON && !wonThen(r, game)],
  // Not where it was kept for the attack, and came in time; nor a guard's verdict on the first move of a plan that ends safe.
  ["a way out not taken", (r, game) => losing(r.got) && r.score > DOOMED && r.score < WON && !(r.passed && came(r, game)) && !(r.got <= UNSAFE && r.plan > 0)],
  ["worse than passing, with no plan and in time", (r, game) => !r.passed && r.plan === 0 && !r.late && r.pass !== null && r.pass > DOOMED && r.pass - r.got >= 3 && !wonThen(r, game)],
  ["waited, and never came", (r, game) => r.passed && waits(r) && !came(r, game)],
  ["a lesser play made, and the better one never came", (r, game) => !r.passed && r.plan === 0 && waits(r) && !came(r, game)],
];
const waits = (r) => castIn(r.best) !== undefined && r.score - r.got >= 12 && r.score <= GUARD;
/** One line a turn for a move and what was better, however many windows it was asked at. */
const keyOf = (r) => [r.g, r.seat, r.turn, r.did.slice(0, 30), r.best.slice(0, 40)].join("|");
const lineOf = (r, game) => {
  const ending = game.win === r.seat ? "won" : game.out[r.seat] > 0 ? `out on ${game.out[r.seat]}` : `lost, over on ${game.turns}`;
  const when = `turn ${r.turn}${r.own ? "" : " (another's)"}, ${r.step}`;
  return `game ${r.g}, ${r.deck.slice(0, 24)}, ${when}, ${r.life} life${r.late ? ", out of time" : ""}: ${r.did.slice(0, 60)} ${r.got.toFixed(0)}  <  ${r.best.slice(0, 70)} ${r.score.toFixed(0)}  (pass ${r.pass?.toFixed(0) ?? "-"}; ${ending})`;
};

if (process.send !== undefined) await worker();
else await main();

async function worker() {
  const E = await import(pathToFileURL(join(ROOT, flag("dist", "engine/dist"), "index.js")).href);
  const { TOOL_DECKS, findDeck } = await import("./tool-decks.mjs");
  const registry = E.createDefaultRegistry();
  const seats = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  process.on("message", ({ g, names, until }) => {
    const began = Date.now(), roll = rng(g * 7919 + 101);
    for (let i = 0; i < 5; i += 1) roll();
    const left = [...TOOL_DECKS];
    const decks = names?.map(findDeck) ?? seats.map(() => left.splice(Math.floor(roll() * left.length), 1)[0]);
    const rows = [], casts = [], positions = new Map();
    let game = null, asked = 0, read = 0;
    const watched = (seat) => {
      const me = seats[seat];
      let seen = [];
      const onScore = (action, score) => {
        if (score !== null && Number.isFinite(score)) seen.push([action, score]);
      };
      const bot = seatBot(E, me, registry, { ...clockOf(E, flag("budget", "work")), onScore });
      const act = bot.act.bind(bot);
      bot.act = (view) => {
        seen = [];
        const earlier = bot.turnPlan;
        const did = act(view), s = game.state;
        const scores = did ? seen.filter(([a]) => same(a, did)).map(([, score]) => score) : [];
        if (seen.length < 2 || scores.length === 0) return did;
        asked += 1;
        // Each move's first score is its own. What comes after is a planned line's that begins with it, and one that begins
        // by passing to combat to wipe the board after, refused for leaving us dead, isn't what a pass is worth.
        // Nor is one a rule turned down whatever it scored (a counterspell at our own spell, for what casting it triggers).
        const own = seen.filter(([a], i) => seen.findIndex(([b]) => same(a, b)) === i && !bot.lastHeldForTriggers.some((b) => same(a, b)));
        const best = own.reduce((a, b) => (b[1] > a[1] ? b : a)), got = Math.max(...scores);
        const pass = own.find(([a]) => a.type === "pass-priority")?.[1] ?? null;
        if (best[1] - got < 6 && (did.type === "pass-priority" || pass === null || pass - got < 3)) return did;
        // The moves of the plan it is on, this one with them. A line of one move leaves none to come, and is a plan all the
        // same: what says so is that the plan is new.
        const on = bot.turnPlan?.turn === s.turn.number && (bot.turnPlan !== earlier || bot.turnPlan.steps.length > 0);
        const plan = on ? bot.turnPlan.steps.length + 1 : 0;
        const words = (action) => describeAnswer(E, s, action, registry).slice(0, 200);
        const row = {
          g, seat, deck: decks[seat].name, turn: s.turn.number, step: s.turn.step, own: s.turnOrder[s.turn.activePlayerIndex] === me,
          life: s.players[me].life, plan, late: bot.lastDecision?.expired === true, passed: did.type === "pass-priority",
          did: words(did), got: +got.toFixed(1), best: words(best[0]), score: +best[1].toFixed(1), pass: pass === null ? null : +pass.toFixed(1),
        };
        rows.push(row);
        // One a turn for a move and what was better, as the report has them.
        if (SAVE !== null && !positions.has(keyOf(row))) positions.set(keyOf(row), { row, state: game.snapshot() });
        return did;
      };
      return bot;
    };
    let error;
    try {
      game = keepGame(E, "bot:own-scores", {
        seed: g, registry, mulligans: true, rules: E.COMMANDER_RULES,
        decks: decks.map((d, i) => ({ player: seats[i], commanders: d.commanders, cards: d.cards })),
        controllers: Object.fromEntries(seats.map((p, i) => [p, watched(i)])),
      });
      game.advanceUntil((s) => {
        for (; read < game.events.length; read += 1) {
          const e = game.events[read];
          if (e.type === "spell-cast") casts.push([s.turn.number, seats.indexOf(e.player), s.objects[e.object]?.cardName]);
        }
        return s.turn.number > 100 || Date.now() > until;
      });
      finishGame();
    } catch (e) {
      error = String(e?.message ?? e).slice(0, 200);
    }
    const s = game?.state;
    const ended = s === undefined ? null : { over: s.result.over, win: s.result.winner === null ? -1 : seats.indexOf(s.result.winner), turns: s.turn.number, out: seats.map((p) => (s.players[p].hasLost ? (s.players[p].lostOnTurn ?? 0) : 0)) };
    if (SAVE !== null && ended?.over) {
      for (const { row, state } of positions.values()) {
        if (!LISTS.some(([, on]) => on(row, { casts, ...ended }))) continue;
        const card = (castIn(row.best) ?? "pass").replace(/[^A-Za-z0-9]+/g, "-");
        writeFileSync(join(SAVE, `g${g}-t${row.turn}-s${row.seat}-${card}.json`), JSON.stringify({ seat: row.seat, state, did: row.did, best: row.best }));
      }
    }
    process.send({ g, decks: decks.map((d) => d.name), asked, rows, casts, ...ended, error, seconds: Math.round((Date.now() - began) / 1000) });
  });
}

async function main() {
  if (!args.includes("--read")) {
    const until = Date.now() + MINUTES * 60_000, from = Number(flag("from", "1")), atOnce = Number(flag("parallel", "6"));
    const tables = flag("decks", null)?.split(";").map((four) => four.split(",").map((name) => name.trim()));
    // More games than there is time for: one begun past the end is over at once, and isn't kept.
    const jobs = Array.from({ length: Math.ceil(MINUTES * atOnce) }, (_, i) => ({ g: from + i, names: tables?.[i % tables.length], until }));
    if (SAVE !== null) mkdirSync(SAVE, { recursive: true });
    const done = [], games = [], startedAt = Date.now();
    if (!args.includes("--no-watch")) {
      const page = await serveJudgePage(Number(flag("watch-port", "4023")), () => ({
        title: "bot:own-scores — where the full bots do other than their own scores say",
        about: `Whole games of four full bots with real decks, ${atOnce} at a time, for ${MINUTES} minutes (the count of games is a guess). A line is a place to read, not a verdict.`,
        startedAt, total: Math.max(jobs.length, done.length + 1), parallel: atOnce, done, running: [], totals: games.length === 0 ? "" : reportOf(games).join("\n"),
      }));
      console.log(page === null ? "(no page to follow it on: the port is taken, --watch-port N for another)" : `follow it at ${page}`);
    }
    await runForks({
      url: import.meta.url, heapMb: 2400, jobs, atOnce, timeoutMs: (MINUTES + 4) * 60_000,
      onEnd: ({ g }, { result, lost }) => {
        if (lost !== undefined || result.error !== undefined) return console.log(`game ${g} stopped: ${lost ?? result.error}`);
        if (!result.over) return;
        appendFileSync(OUT, `${JSON.stringify(result)}\n`);
        games.push(result);
        const found = [...new Map(result.rows.map((r) => [keyOf(r), r])).values()].flatMap((r) => LISTS.filter(([, on]) => on(r, result)).map(([title]) => `${title}: ${lineOf(r, result)}`));
        done.push({ name: `game ${g}: ${result.decks.join(", ")}`, seconds: result.seconds, text: found.join("\n") || "nothing" });
      },
    });
  }
  report(existsSync(OUT) ? readFileSync(OUT, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
}

function report(games) {
  for (const line of reportOf(games)) console.log(line);
}

function reportOf(games) {
  const said = [`${games.length} games, ${games.reduce((n, r) => n + r.asked, 0)} moves searched`];
  const first = new Map();
  for (const game of games) for (const r of game.rows) if (!first.has(keyOf(r))) first.set(keyOf(r), { r, game });
  const rows = [...first.values()];
  for (const [title, on] of LISTS) {
    const found = rows.filter(({ r, game }) => on(r, game)).sort((a, b) => b.r.score - b.r.got - (a.r.score - a.r.got));
    if (title === "waited, and never came") {
      const held = rows.filter(({ r }) => r.passed && waits(r));
      said.push("", `${held.length} passes on a cast 12 points or more better; it came within a round ${held.filter(({ r, game }) => came(r, game)).length} times`);
    }
    said.push("", `${title}: ${found.length}`, ...found.slice(0, TOP).map(({ r, game }) => `  ${lineOf(r, game)}`));
  }
  return said;
}
