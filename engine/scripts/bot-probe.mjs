// Concept probes for the bots: small built boards that each ask one thing a
// decent player knows ("a fast land goes down while it still enters
// untapped"), played by v2 for a turn or a few, and checked against what a
// player would do. Where a hunt waits for a game to raise a situation and a
// screen to notice it, a probe builds the situation.
//
//   npm run bot:probe -w engine                    # every probe file
//   npm run bot:probe -w engine -- lands           # files or boards whose name has "lands"
//   npm run bot:probe -w engine -- lands --log     # every board's moves, not only the failures'
//   npm run bot:probe -w engine -- "pod's own" --log --scores   # and what each of her decisions compared
//   npm run bot:probe -w engine -- --list          # the concepts and their boards, unplayed
//   npm run bot:probe -w engine -- payoffs --options '{"payoffReading":true}'   # with a bot option on
//
// A probe file is `engine/scripts/probes/<name>.mjs`, default-exporting
// `{ concept, from?, boards }`: the concept in a sentence, where it came from
// (a `docs/bot-misplays.md` entry it is a sibling of, a question the user
// asked), and its boards. A board:
//
//   {
//     name: "reveal land before the basic it reveals",
//     why: "Forest first leaves the Snarl nothing to reveal: it enters tapped and the Courser waits a turn.",
//     hand: ["Forest", "Necroblossom Snarl", "Llanowar Elves", "Centaur Courser"],
//     board: ["Forest", { name: "Grizzly Bears", tapped: true }],   // Alice's permanents (not summoning sick)
//     graveyard: ["Craw Wurm"],    // hers; an opponent's the same way
//     opponents: { bob: { board: ["Craw Wurm"], hand: ["Lightning Bolt"], life: 12 } },
//     life: 40,                    // Alice's (Commander's 40 by default)
//     commander: "Krenko, Mob Boss", // hers, in the command zone
//     commanderCasts: 1,           // cast that often already
//     draws: ["Island"],           // her next draws, in order; then `library` (default Colossal Dreadmaw)
//     turns: 2,                    // of her own turns to play (default 1), each with the others' turns after it
//     round: 3,                    // the round the board stands in (default 1: bots read the round)
//     players: 4,                  // 2-4 (default 4)
//     expect: [{ cast: "Centaur Courser", by: 2 }],
//     orders: true,                // also played with the hand reversed (default; `false` for one order)
//     known: "BACKLOG title",      // a failure already recorded: reported as known, not as new
//   }
//
// `expect` is a list, all of which must hold. Each is `{ cast | play |
// activate | attack | move: name-or-RegExp, on?: N, by?: N }` (a move of hers
// of that kind on her turn N, or by it; `attack` and `move` match the move's
// words), `{ never: RegExp }` (no move of hers reads so), `{ before: [A, B] }`
// (her move with card A comes before the one with card B, or B never comes),
// `{ dead: "bob" }`, `{ controls: name }` and `{ holds: name }` (hers on the
// battlefield, in her hand, at the end), or a function
// `(run) => ({ passed, detail })` over `run.moves` (`{ own, turn, active,
// step, type, card, text }`), `run.state`, `run.me`, `run.E` and
// `run.registry` for anything else (a board at the end, a life total).
//
// The others' seats are v2 too, on Forest decks and the hands and boards the
// probe gives them. Count budgets, so a board replays move for move. Each
// board is played in both hand orders unless it says otherwise: ties in the
// bots' choices fall to the order cards were listed in, and a board that
// passes one way only is reported as order-dependent (the land probes of
// 2026-12-11 failed exactly so).
//
// A failing board is a lead, not a verdict: read its moves, read the cards
// (`card:lookup`), and ask whether the expectation is really what a player
// does there. What's real goes the way of any misplay (a gate scenario in
// `src/bot/scenarios.ts`, `docs/bot-misplays.md`, a `BACKLOG.md` line; the
// `bot-probe` skill), and the board stays here as the multi-turn check the
// one-decision scenario can't be. Exit code 0 whatever fails, 1 with
// `--strict`. It plays `dist/`: build first.

import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as E from "../dist/index.js";

import { describeAnswer } from "./describe-answer.mjs";

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
// `--options '{"payoffReading":true}'`: `EvalBotController` options for
// every seat, to play the boards with an option that is off by default.
const optionsAt = args.indexOf("--options");
const botOptions = optionsAt < 0 ? {} : JSON.parse(args[optionsAt + 1]);
if (botOptions.weights !== undefined) botOptions.weights = { ...E.DEFAULT_WEIGHTS, ...botOptions.weights };
if (optionsAt >= 0) args.splice(optionsAt, 2);
const filters = args.filter((a) => !a.startsWith("--")).map((a) => a.toLowerCase());
const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = join(HERE, "probes");
const SEATS = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
const ME = SEATS[0];

class Stop extends Error {}

/** A controller that is the engine's automatic one until `arm` hands it the
 * bot: the game is set up (turns passed, hands emptied) with nobody playing. */
function seatOf(player) {
  const holder = { current: new E.AutomaticController(player) };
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
  return { proxy, arm: (controller) => (holder.current = controller) };
}

const permanent = (entry) => (typeof entry === "string" ? { name: entry } : entry);

/** One board, one hand order: the game played, and what Alice did. */
function play(board, registry, hand) {
  const players = SEATS.slice(0, board.players ?? 4);
  const seats = Object.fromEntries(players.map((p) => [p, seatOf(p)]));
  const filler = board.library ?? "Colossal Dreadmaw";
  const game = E.Game.create({
    seed: 3,
    registry,
    rules: E.COMMANDER_RULES,
    controllers: Object.fromEntries(players.map((p) => [p, seats[p].proxy])),
    decks: players.map((player) => ({
      player,
      cards: Array(60).fill(player === ME ? filler : "Forest"),
      ...(player === ME && board.commander !== undefined ? { commanders: [board.commander] } : {}),
    })),
  });
  game.advanceUntil(
    (s) => s.turnOrder[s.turn.activePlayerIndex] === ME && s.priority.holder === ME && s.turn.step === "precombat-main",
  );
  const state = game.state;
  // A clean table: whatever the automatic seats did on the way here goes.
  for (const player of players) {
    state.zones.perPlayer[player].hand = [];
    state.players[player].landsPlayedThisTurn = 0;
  }
  state.zones.shared.battlefield = [];
  state.turn.number += ((board.round ?? 1) - 1) * players.length;
  const put = (player, spec) => {
    for (const entry of spec.board ?? []) {
      const { name, tapped = false, sick = false } = permanent(entry);
      game.debugSpawn(name, player, "battlefield", { summoningSick: sick, tapped });
    }
    for (const name of spec.hand ?? []) game.debugSpawn(name, player, "hand");
    for (const name of spec.graveyard ?? []) game.debugSpawn(name, player, "graveyard");
    if (spec.life !== undefined) state.players[player].life = spec.life;
  };
  put(ME, { board: board.board, hand, graveyard: board.graveyard, life: board.life });
  // `commanderCasts`: how often she has cast it already (its tax, and the rules that read it).
  if (board.commander !== undefined && board.commanderCasts !== undefined) state.players[ME].commanderCastCounts[board.commander] = board.commanderCasts;
  for (const [name, spec] of Object.entries(board.opponents ?? {})) put(E.asPlayerId(name), spec);
  for (const name of [...(board.draws ?? [])].reverse()) game.debugSpawn(name, ME, "library");

  const turns = board.turns ?? 1;
  const moves = [];
  let own = 0;
  let lastOwnTurn = -1;
  for (const player of players) {
    // `--scores`: every candidate the search simulated for a decision of
    // hers, with the evaluation of the board its rollout ended on.
    const scored = [];
    let asked = null;
    const trace = (action, after) =>
      scored.push({
        text: describeAnswer(E, asked, action, registry),
        score: after === null ? null : E.evaluateState(after, registry, ME, E.DEFAULT_WEIGHTS),
      });
    const bot = new E.EvalBotController(player, registry, player === ME && has("scores") ? { ...botOptions, trace } : botOptions);
    if (player === ME) {
      const act = bot.act.bind(bot);
      bot.act = (view) => {
        const s = view.state;
        asked = s;
        scored.length = 0;
        const active = s.turnOrder[s.turn.activePlayerIndex];
        if (active === ME && s.turn.number !== lastOwnTurn) {
          lastOwnTurn = s.turn.number;
          own += 1;
          if (own > turns) throw new Stop();
        }
        const action = act(view);
        if (action.type !== "pass-priority" || scored.length > 1) {
          const card = action.card ?? action.source;
          moves.push({
            own,
            turn: s.turn.number,
            active,
            step: s.turn.step,
            type: action.type,
            card: card === undefined ? undefined : s.objects[card]?.cardName,
            text: describeAnswer(E, s, action, registry),
            via: bot.lastDecision?.via,
            scores: [...scored].sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity)),
          });
        }
        return action;
      };
    }
    seats[player].arm(bot);
  }
  let error = null;
  try {
    game.advance();
  } catch (e) {
    if (!(e instanceof Stop)) error = String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ");
  }
  return { moves, state: game.state, me: ME, E, registry, error };
}

const KINDS = { cast: "cast-spell", play: "play-land", activate: "activate-ability", attack: "declare-attackers" };
const matches = (want, text) => (want instanceof RegExp ? want.test(text ?? "") : (text ?? "") === want);
const words = (want) => (want instanceof RegExp ? String(want) : want);

/** One expectation checked against a run: `{ passed, detail }`. */
function check(expectation, run) {
  if (typeof expectation === "function") return expectation(run);
  if (expectation.never !== undefined) {
    const hit = run.moves.find((m) => expectation.never.test(m.text));
    return { passed: hit === undefined, detail: `never ${expectation.never}${hit ? ` (her turn ${hit.own}: ${hit.text})` : ""}` };
  }
  if (expectation.dead !== undefined) {
    const player = run.state.players[E.asPlayerId(expectation.dead)];
    return { passed: player.hasLost === true || player.life <= 0, detail: `${expectation.dead} dead (life ${player.life})` };
  }
  if (expectation.controls !== undefined) {
    const out = run.state.zones.shared.battlefield.some((id) => {
      const object = run.state.objects[id];
      return object?.controller === run.me && matches(expectation.controls, object.cardName);
    });
    return { passed: out, detail: `controls ${words(expectation.controls)} at the end` };
  }
  if (expectation.holds !== undefined) {
    const held = run.state.zones.perPlayer[run.me].hand.some((id) => matches(expectation.holds, run.state.objects[id]?.cardName));
    return { passed: held, detail: `holds ${words(expectation.holds)} at the end` };
  }
  if (expectation.before !== undefined) {
    const [first, then] = expectation.before;
    const at = (want) => run.moves.findIndex((m) => matches(want, m.card) || (want instanceof RegExp && want.test(m.text)));
    const a = at(first);
    const b = at(then);
    return { passed: a >= 0 && (b < 0 || a < b), detail: `${words(first)} before ${words(then)}` };
  }
  const kind = Object.keys(expectation).find((k) => k in KINDS || k === "move");
  if (kind === undefined) throw new Error(`an expectation with no cast, play, activate, attack, move, never, dead, controls, holds or before: ${JSON.stringify(expectation)}`);
  const want = expectation[kind];
  const when = (m) =>
    (expectation.on === undefined || m.own === expectation.on) && (expectation.by === undefined || m.own <= expectation.by);
  const hit = run.moves.find(
    (m) =>
      when(m) &&
      (kind === "move" || m.type === KINDS[kind]) &&
      matches(want, kind === "move" || kind === "attack" ? m.text : m.card),
  );
  const at = expectation.on !== undefined ? ` on her turn ${expectation.on}` : expectation.by !== undefined ? ` by her turn ${expectation.by}` : "";
  return { passed: hit !== undefined, detail: `${kind} ${words(want)}${at}` };
}

function judge(board, run) {
  if (run.error !== null) return { passed: false, failed: [`threw: ${run.error}`] };
  const results = (board.expect ?? []).map((e) => check(e, run));
  return { passed: results.every((r) => r.passed), failed: results.filter((r) => !r.passed).map((r) => r.detail) };
}

function printMoves(run) {
  let turn = null;
  for (const m of run.moves) {
    const label = m.active === ME ? `her turn ${m.own}` : `${m.active}'s turn after it`;
    if (label !== turn) console.log(`          ${label}:`);
    turn = label;
    const via = has("scores") && m.via !== undefined ? `  [${m.via}]` : "";
    console.log(`            ${m.step.padEnd(17)} ${m.text.slice(0, 130)}${via}`);
    for (const row of m.scores.slice(0, 8)) {
      console.log(`                ${row.score === null ? "refused" : row.score.toFixed(2).padStart(9)}  ${row.text.slice(0, 110)}`);
    }
  }
  if (run.moves.length === 0) console.log("          (she did nothing)");
}

const files = readdirSync(DIR).filter((f) => f.endsWith(".mjs")).sort();
const registry = E.createDefaultRegistry();
const totals = { boards: 0, pass: 0, fail: 0, known: 0, orderDependent: 0 };
const started = Date.now();

for (const file of files) {
  const probe = (await import(pathToFileURL(join(DIR, file)).href)).default;
  const fileName = file.replace(/\.mjs$/, "");
  const fileHit = filters.length === 0 || filters.some((f) => fileName.includes(f));
  const boards = probe.boards.filter((b) => fileHit || filters.some((f) => b.name.toLowerCase().includes(f)));
  if (boards.length === 0) continue;
  console.log(`\n${fileName} — ${probe.concept}${probe.from ? `\n  (from: ${probe.from})` : ""}`);
  for (const board of boards) {
    if (has("list")) {
      console.log(`  - ${board.name}`);
      continue;
    }
    for (const name of [...(board.hand ?? []), ...(board.board ?? []).map((e) => permanent(e).name), ...(board.draws ?? []), ...(board.graveyard ?? [])]) {
      if (!registry.has(name)) throw new Error(`${fileName}, "${board.name}": no card named "${name}" in the pool`);
    }
    const orders = [{ label: "", hand: board.hand ?? [] }];
    if (board.orders !== false && (board.hand ?? []).length > 1) orders.push({ label: " (hand reversed)", hand: [...board.hand].reverse() });
    const runs = orders.map((o) => {
      const run = play(board, registry, o.hand);
      return { ...o, run, verdict: judge(board, run) };
    });
    const passed = runs.every((r) => r.verdict.passed);
    const orderDependent = runs.length > 1 && runs[0].verdict.passed !== runs[1].verdict.passed;
    totals.boards += 1;
    if (passed) totals.pass += 1;
    else if (board.known !== undefined) totals.known += 1;
    else totals.fail += 1;
    if (orderDependent) totals.orderDependent += 1;
    const mark = passed ? "PASS " : board.known !== undefined ? "known" : "FAIL ";
    console.log(`  ${mark} ${board.name}${orderDependent ? "   ← order-dependent" : ""}${!passed && board.known ? `   (${board.known})` : ""}`);
    if (!passed && board.why) console.log(`        why it matters: ${board.why}`);
    for (const r of runs) {
      if (r.verdict.passed && !has("log")) continue;
      console.log(r.verdict.passed ? `        passed${r.label}` : `        failed${r.label}: ${r.verdict.failed.join("; ")}`);
      printMoves(r.run);
    }
  }
}

if (!has("list")) {
  console.log(
    `\n${totals.boards} boards: ${totals.pass} pass, ${totals.fail} fail${totals.known > 0 ? `, ${totals.known} known` : ""}` +
      `${totals.orderDependent > 0 ? ` (${totals.orderDependent} order-dependent)` : ""}, ${Math.round((Date.now() - started) / 1000)} s`,
  );
  if (has("strict") && totals.fail > 0) process.exit(1);
}
