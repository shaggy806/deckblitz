// Every whole game the bots play in a tool, kept (the user, 2026-12-28: "store
// every game the bots play, even in our testing"): what a permanent does for
// its side can only be asked of games, and a bench's were thrown away
// (`docs/plans/threat-plus-minus.md`).
//
// A tool makes a game with `keepGame(E, "bot:field", options)` in place of
// `E.Game.create(options)`. Its actions are noted as they are made, and once
// the game is done with it is written to `.scratch/bot-games/<day>/`, outside
// git, as one gzipped file:
//
//   the live site's own record (`server/src/game-record.ts`): the deal and
//   every action, so `npm run game:replay -- <file>` plays it again on the
//   build it names (`build`; `dirty` when the sources had changes of their own);
//   `tool` and `seatedBy`, what played each seat; and `turns`, a row for each turn as it began: every seat's score,
//   life, cards in hand and lands, and its other permanents as `[name, kind,
//   turn it came]`, `kind` "c" for a commander, "t" for a token, "" otherwise.
//
// Nothing is asked of the game while it is played: a look at a score between
// two decisions warms the engine's caches, and on the work clock the next
// decision would come out otherwise. The rows are read off the record played
// again, which checks it too (`exact`). A hunt plays one game through several
// screens, a file each, alike in `end.digest`: count such a game once.
//
// A game ends up written when the tool says so (`finishGame`: a worker thread,
// which may be stopped without a word, or a tool that times its games), when
// its next game begins, or as the process exits. One killed for its time isn't
// kept. `KEEP_GAMES=0` keeps none.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Where they go. */
export const BOT_GAMES = join(ROOT, ".scratch", "bot-games");
/** Fewer actions than this and the game hardly began. */
const FEWEST = 60;

let current = null;
let built;

/** The commit the sources are at, and whether they differ from it. */
function build() {
  if (built !== undefined) return built;
  const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    built = { build: git("rev-parse", "HEAD"), ...(git("status", "--porcelain", "-uno", "--", "engine/src") === "" ? {} : { dirty: true }) };
  } catch {
    built = { build: null };
  }
  return built;
}

/**
 * The record's game played again: a row a turn, and how it came out (its
 * events, its state's digest). `E` is the engine it was played on, `registry`
 * its cards.
 */
export function turnRows(E, record, registry) {
  const turns = [];
  let seen = 0;
  const look = (s) => {
    if (s.turn.number === seen || s.result.over || s.awaiting?.kind === "mulligan") return;
    seen = s.turn.number;
    const seats = {};
    for (const p of s.turnOrder) {
      if (s.players[p].hasLost) continue;
      const has = [];
      let lands = 0;
      for (const id of s.zones.shared.battlefield) {
        const o = s.objects[id];
        if (o.controller !== p) continue;
        if (registry.has(o.cardName) && registry.get(o.cardName).types.includes("land")) lands += o.stackCount ?? 1;
        else has.push([o.cardName, o.isToken ? "t" : o.isCommander === true ? "c" : "", o.enteredBattlefieldOnTurn ?? 0]);
      }
      seats[p] = { score: Number(E.evaluateState(s, registry, p, E.DEFAULT_WEIGHTS).toFixed(1)), life: s.players[p].life, hand: s.zones.perPlayer[p].hand.length, lands, has };
    }
    turns.push({ turn: seen, active: s.turnOrder[s.turn.activePlayerIndex], seats });
  };
  const game = E.Game.create({ ...record.config, registry });
  game.advanceUntil(E.isSettled);
  look(game.state);
  for (const { input } of record.inputs) {
    game.dispatch(input.action);
    game.advanceUntil(E.isSettled);
    look(game.state);
  }
  return { turns, events: game.events.length, digest: E.stateDigest(game.state) };
}

/** Writes the game being kept, if there is one, under `into`, and returns its
 * file. */
export function finishGame(into = BOT_GAMES) {
  const kept = current;
  current = null;
  if (kept === null || kept.inputs.length < FEWEST) return null;
  const { E, game, registry, config, tool, seatedBy, inputs, startedAt } = kept;
  try {
    const s = game.state;
    const record = {
      version: 1,
      ...build(),
      where: "server",
      tool,
      seatedBy,
      roomId: tool,
      gameNumber: 1,
      seats: config.decks.map((d) => ({ player: d.player, name: (d.commanders ?? []).join(" + ") || null, bot: true })),
      config,
      startedAt,
      endedAt: Date.now(),
      inputs,
      end: {
        reason: s.result.over ? "over" : "left",
        winner: s.result.over ? (s.result.winner ?? null) : null,
        turn: s.turn.number,
        events: game.events.length,
        digest: E.stateDigest(s),
      },
    };
    // As it will be read back: JSON has no `undefined`.
    const plain = JSON.parse(JSON.stringify(record));
    const rows = { turns: [], exact: false };
    try {
      const { turns, events, digest } = turnRows(E, plain, registry);
      rows.turns = turns;
      // One stopped at a tool's turn cap stops between two decisions, and
      // played again goes on to the next: that is the end it is given.
      rows.exact = s.result.over ? events === plain.end.events && digest === plain.end.digest : events >= plain.end.events;
      if (rows.exact) Object.assign(plain.end, { events, digest });
    } catch (error) {
      rows.why = String(error?.message ?? error).slice(0, 200);
    }
    const dir = join(into, new Date(startedAt).toLocaleDateString("sv"));
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${tool.replaceAll(/[^a-z]+/gi, "-")}-${config.seed}-${startedAt.toString(36)}-${process.pid}.json.gz`);
    writeFileSync(file, gzipSync(JSON.stringify({ ...plain, ...rows })));
    return file;
  } catch (error) {
    // Keeping a game is never worth the run it is from.
    console.error(`keep-game: ${String(error?.message ?? error).slice(0, 200)}`);
    return null;
  }
}

/** What plays a seat, and what it may think a decision: "EvalBotController work:1000". */
function whatPlays(bot) {
  const name = bot?.constructor?.name;
  if (name === undefined || name === "Object") return bot === undefined ? "engine" : "a tool's own";
  const ms = bot.timeBudgetMs;
  if (ms === undefined) return name;
  return `${name} ${Number.isFinite(ms) ? `${bot.now?.name === "workClock" ? "work" : "wall"}:${ms}` : "count"}`;
}

let hooked = false;
/**
 * `E.Game.create(options)`, the game kept as `tool`'s. For a whole game with
 * bots in its seats: not a position played on, nor a board built for a test.
 */
export function keepGame(E, tool, options) {
  finishGame();
  const game = E.Game.create(options);
  if (process.env.KEEP_GAMES === "0") return game;
  if (!hooked) {
    hooked = true;
    process.once("exit", () => finishGame());
  }
  const { registry, controllers = {}, ...config } = options;
  const inputs = [];
  const { dispatch } = game;
  // An action the engine makes inside another is that one's doing.
  let inside = false;
  game.dispatch = function kept(action) {
    if (inside) return dispatch.call(this, action);
    inside = true;
    try {
      const events = dispatch.call(this, action);
      inputs.push({ input: { kind: "action", action }, by: "bot" });
      return events;
    } finally {
      inside = false;
    }
  };
  const seatedBy = Object.fromEntries(config.decks.map((d) => [d.player, whatPlays(controllers[d.player])]));
  current = { E, game, registry: registry ?? E.createDefaultRegistry(), config, tool, seatedBy, inputs, startedAt: Date.now() };
  return game;
}
