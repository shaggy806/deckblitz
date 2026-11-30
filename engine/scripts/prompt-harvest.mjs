#!/usr/bin/env node
// Collects the decisions a game puts to its players — every time a seat is
// asked something other than plain priority (a target, a card to discard, a
// mode, a pile, a number, attackers…) — with the asked seat's view and the
// offers it was given, exactly what a room pushes to that seat's screen
// (`Game.viewFor`, `Game.offersFor`). The first half of the prompt review
// (`scripts/prompts.mjs`): the client then draws each one on the real game
// screen and reads off what a player is shown (`client/e2e/prompt-render.mjs`).
//
//   node scripts/prompt-harvest.mjs --out <dir> [kept game files…] [--list games.txt]
//       [--decks "A,B,C,D" --seeds 1-4] [--per 2] [--max-turns 30] [--seen <earlier snapshots.jsonl>]
//
// Two sources, either or both:
//   - kept games from the live site (`npm run games:pull`, `games/<day>/*.json.gz`),
//     replayed on this build: the decisions real people were asked, and the
//     bots' too. A record follows exactly only on its own build; where this
//     build refuses an input, that game stops there. Needs `server/dist`.
//   - fresh games, every seat v1 (`--decks`, `tool-decks.mjs` names; `--seeds`
//     a number or a range), stopped at `--max-turns`.
//
// Decisions are grouped by a signature: the decision's kind, the card asking
// (`decisionSource`), and the offer's shape with object ids and long lists
// blurred out. `--per` keeps that many of each (2 by default), so a thousand
// declare-attackers windows come down to a few. Writes `<dir>/snapshots.jsonl`,
// one decision a line, and prints a count by kind.

import { createWriteStream, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { gunzipSync } from "node:zlib";

import {
  COMMANDER_RULES,
  Game,
  HeuristicBotController,
  answeringPlayer,
  asPlayerId,
  askedPlayer,
  createDefaultRegistry,
} from "../dist/index.js";
import { findDeck } from "./tool-decks.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const files = [];
const opts = { out: null, decks: null, seeds: null, per: 2, maxTurns: 30, events: 150, seen: [] };
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === "--out") opts.out = args[++i];
  // A file of kept game paths, one a line (`scripts/prompts.mjs` passes them so).
  else if (a === "--list") files.push(...readFileSync(args[++i], "utf8").split(/\r?\n/).filter((l) => l.trim() !== ""));
  else if (a === "--decks") opts.decks = args[++i];
  else if (a === "--seeds") opts.seeds = args[++i];
  else if (a === "--per") opts.per = Number(args[++i]);
  else if (a === "--max-turns") opts.maxTurns = Number(args[++i]);
  else if (a === "--events") opts.events = Number(args[++i]);
  // An earlier run's snapshots: shapes it kept aren't kept again.
  else if (a === "--seen") opts.seen.push(args[++i]);
  else if (a === "--help" || a === "-h") {
    console.log("node scripts/prompt-harvest.mjs --out <dir> [kept game files…] [--decks \"A,B\" --seeds 1-4] [--per 2] [--max-turns 30]");
    process.exit(0);
  } else if (a.startsWith("--")) {
    console.error(`unknown flag ${a}`);
    process.exit(2);
  } else files.push(a);
}
if (opts.out === null || (files.length === 0 && opts.decks === null)) {
  console.error("prompt-harvest: give --out and kept game files, --decks, or both (--help)");
  process.exit(2);
}

const registry = createDefaultRegistry();
// `npm run -w engine` runs here, in engine/: a path is the caller's.
const callerDir = process.env.INIT_CWD ?? process.cwd();
const outDir = resolve(callerDir, opts.out);
mkdirSync(outDir, { recursive: true });
const out = createWriteStream(join(outDir, "snapshots.jsonl"));

/** Signature → how many kept. */
const kept = new Map();
// What earlier runs drew counts as kept in full (`--seen`), so a run over
// more games saves only shapes not drawn before.
let alreadySeen = 0;
for (const file of opts.seen) {
  for (const line of readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), "utf8").split("\n")) {
    const m = /"signature":("(?:[^"\\]|\\.)*")/.exec(line);
    if (m === null) continue;
    const signature = JSON.parse(m[1]);
    if (!kept.has(signature)) alreadySeen += 1;
    kept.set(signature, Number.POSITIVE_INFINITY);
  }
}
if (opts.seen.length > 0) console.log(`${alreadySeen} shapes drawn by earlier runs, skipped`);
/** Signature → how many seen in all. */
const seen = new Map();
const byKind = new Map();
let written = 0;

/** An object id ("obj-138") or a player's. */
const ID = /^[a-z]+-\d+$|^\d+$/i;
/** How many, as far as wording goes: none, one, several. */
const many = (n) => (n === 0 ? "0" : n === 1 ? "1" : "2+");
/** The offer's shape: ids blurred, lists cut to their length (none, one,
 * several), so the same question about different cards on a different board
 * matches. */
function shape(value, depth = 0) {
  if (value === null || typeof value !== "object") {
    return typeof value === "string" && (ID.test(value) || value.length > 60) ? "#" : value;
  }
  if (Array.isArray(value)) return `[${many(value.length)}]`;
  if (depth > 3) return "{…}";
  const keys = Object.keys(value);
  // A table keyed by object ids (`defendersFor`): how many rows, not which.
  if (keys.length > 0 && keys.every((k) => ID.test(k))) return `{${many(keys.length)} by id}`;
  const outObj = {};
  for (const key of keys.sort()) {
    // Who's asked, and which object asks, are the board's, not the question's.
    if (key === "player" || key === "source" || key === "worth" || key === "whose") continue;
    outObj[key] = shape(value[key], depth + 1);
  }
  return outObj;
}

/** The card a decision is asked for, as the view names it. */
function sourceName(view) {
  const ds = view.decisionSource;
  if (ds == null) return null;
  if (typeof ds.cardName === "string") return ds.cardName;
  const obj = ds.object !== undefined ? view.objects?.[ds.object] : undefined;
  return obj?.copyOf ?? obj?.cardName ?? null;
}

/** Saves the decision `asked` is being put, as `seat` (who answers for it)
 * sees it, if its signature hasn't been kept `--per` times yet. */
function capture(game, asked, origin, person) {
  const state = game.state;
  const awaiting = state.awaiting;
  if (awaiting === null) return;
  const seat = awaiting.kind === "mulligan" ? asked : answeringPlayer(state, asked);
  let view;
  let actions;
  try {
    view = game.viewFor(seat);
    actions = game.offersFor(asked);
  } catch (error) {
    console.error(`  ${origin}: couldn't read the view (${error instanceof Error ? error.message : error})`);
    return;
  }
  if (actions.length === 0) return;
  const source = sourceName(view);
  const decision = actions.find((a) => a.kind !== "pass-priority" && a.kind !== "concede") ?? actions[0];
  const prompt = typeof decision.prompt === "string" ? decision.prompt : null;
  const signature = JSON.stringify([awaiting.kind, source, prompt, shape(decision)]);
  seen.set(signature, (seen.get(signature) ?? 0) + 1);
  const n = kept.get(signature) ?? 0;
  if (n >= opts.per) return;
  kept.set(signature, n + 1);
  byKind.set(awaiting.kind, (byKind.get(awaiting.kind) ?? 0) + 1);
  // The log, cut to its last lines: the screen draws its newest events; the
  // whole of a long game's is megabytes.
  const events = view.events.length > opts.events ? view.events.slice(-opts.events) : view.events;
  written += 1;
  out.write(
    `${JSON.stringify({
      id: written,
      origin,
      seat,
      asked,
      person,
      turn: state.turn.number,
      step: state.turn.step,
      kind: awaiting.kind,
      source,
      prompt,
      signature,
      view: { ...view, events },
      actions,
    })}\n`,
  );
}

/** Every seat a mulligan asks, else the one asked. */
function captureAll(game, origin, personOf) {
  const state = game.state;
  if (state.awaiting === null) return;
  if (state.awaiting.kind === "mulligan") {
    for (const p of state.turnOrder) capture(game, p, origin, personOf(p));
    return;
  }
  const asked = askedPlayer(state);
  if (asked !== null) capture(game, asked, origin, personOf(asked));
}

async function keptGames() {
  const { replayRecord } = await import(pathToFileURL(join(here, "..", "..", "server", "dist", "game-record.js")).href);
  let games = 0;
  let refused = 0;
  for (const file of files) {
    let record;
    try {
      const raw = readFileSync(resolve(callerDir, file));
      record = JSON.parse((file.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"));
    } catch {
      continue;
    }
    if (record.version !== 1) continue;
    games += 1;
    const short = file.replace(/^.*games[\\/]/, "").replace(/\\/g, "/");
    // Who answered each input: a person's seat is one whose inputs a person made.
    const people = new Set(record.inputs.filter((i) => i.by === "person" && i.input.kind === "action").map((i) => i.input.action.player));
    const personOf = (p) => people.has(p);
    try {
      const result = replayRecord(record, registry, {
        start: (game) => captureAll(game, `kept ${short} #0`, personOf),
        stop: (game, applied) => {
          captureAll(game, `kept ${short} #${applied}`, personOf);
          return false;
        },
      });
      if (result.refused !== null) refused += 1;
    } catch (error) {
      refused += 1;
      console.error(`  ${short}: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    }
  }
  console.log(`kept games: ${games} replayed (${refused} stopped early, the build having changed since)`);
}

function seedList(spec) {
  const [a, b] = spec.split("-").map(Number);
  return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

function freshGames() {
  const decks = opts.decks.split(",").map(findDeck);
  const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(asPlayerId);
  for (const seed of seedList(opts.seeds ?? "1")) {
    let game = null;
    const controllers = {};
    for (const seat of seats) {
      const bot = new HeuristicBotController(seat, registry);
      const act = bot.act.bind(bot);
      bot.act = (view) => {
        if (game !== null && view.state.awaiting !== null) captureAll(game, `seed ${seed}`, () => false);
        return act(view);
      };
      controllers[seat] = bot;
    }
    game = Game.create({
      seed,
      registry,
      controllers,
      mulligans: true,
      rules: COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    try {
      game.advanceUntil((s) => s.result.over || s.turn.number > opts.maxTurns);
    } catch (error) {
      console.error(`  seed ${seed}: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    }
    console.log(`seed ${seed}: to turn ${game.state.turn.number}`);
  }
}

if (files.length > 0) await keptGames();
if (opts.decks !== null) freshGames();
await new Promise((done) => out.end(done));

const total = [...seen.values()].reduce((a, b) => a + b, 0);
console.log(`${total} decisions seen, ${seen.size} different, ${written} kept → ${join(outDir, "snapshots.jsonl")}`);
console.log(
  [...byKind]
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}`)
    .join(", "),
);
