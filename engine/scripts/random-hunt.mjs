// A hunt through bot games on random decks (`themed-decks.mjs`) for something
// worth reading: pod after pod of four fresh decks, each through three
// screens, until one of them flags something or the time is up.
//
//   npm run bot:hunt -w engine                      # 30 minutes, stop at the first pod with a finding
//   npm run bot:hunt -w engine -- --minutes 60 --findings 3
//   npm run bot:hunt -w engine -- --from 101        # the pod of seeds 101-104 first (else where the last hunt stopped)
//   npm run bot:hunt -w engine -- --budget live     # each decision on the rooms' clock (a game no longer replays); `count`, no clock
//
// A pod is `random:N` to `random:N+3`, game seed 1. Its three screens run
// side by side, each its own process playing the same game (the work clock:
// same decks, same seed, same moves, so a finding is read again with
// `bot:watch --budget work --turns`):
//
// - **idle** (this file, `--one`): a seat that, three of its own turns
//   running, was offered a cast of the same sorcery-speed card in its main
//   phase and cast nothing at all (its commander among them is called out);
//   and a game that reaches the turn cap with nobody out;
// - **losses** (`bot-losses.mjs`): a seat that died with an out it didn't use;
// - **flags** (`decision-flags.mjs`): a cast or activation that did nothing.
//
// And a screen that throws, or whose game sits on one turn for
// `--stall-minutes`, is itself a finding (a hang). A game still reaching new
// turns is only slow: it is stopped at `--game-minutes` and noted, not
// counted (each screen reports its turns through `hunt-heartbeat.mjs`).
// Each is a reason to read, not a verdict. Everything a pod printed is kept
// under `.scratch/random-hunt/<run>/`, with `findings.md` naming each
// finding and the command that shows its turns. The next seed is kept in
// `.scratch/random-hunt/state.json`, so a hunt never plays a pod twice.
//
// Flags: --minutes N (default 30: no pod starts past it), --findings N
// (default 1: stop after the pod that brings the total to N), --from N,
// --game-minutes N (default 12), --stall-minutes N (default 8), --max-turns N (default 80), --budget
// MS|live|work|count (default work: the engine's own work counted, so a game ends in a minute or two and replays), --screens idle,losses,flags. It plays
// `dist/`: build first. `RANDOM_DECK_SPICE` moves the decks (`themed-decks.mjs`).

import { spawn, spawnSync } from "node:child_process";
import { clockOf, surveyBudget } from "./bot-clock.mjs";
import { comboTable } from "./combo-table.mjs";
import { keepGame } from "./keep-game.mjs";
import { HEARTBEAT_MARK, heartbeat } from "./hunt-heartbeat.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const MARK = "@@hunt ";
/** Own turns in a row a seat must sit on a card to be flagged. */
const IDLE_TURNS = 3;

if (args.includes("--one")) await playOne();
else await hunt();

// ------------------------------------------------------------ one game

/** The idle screen: one game, its findings as a `@@hunt` line. */
async function playOne() {
  const engine = await import("../dist/index.js");
  const { COMMANDER_RULES, EvalBotController, LIVE_BOT_BUDGET_MS, asPlayerId, createDefaultRegistry, describeMove, workClock } = engine;
  const { findDeck } = await import("./tool-decks.mjs");
  const decks = flag("decks", "").split(",").map(findDeck);
  const seed = Number(flag("seed", "1"));
  const maxTurns = Number(flag("max-turns", "80"));
  const clock = clockOf({ LIVE_BOT_BUDGET_MS, workClock }, surveyBudget(flag("budget", null)));
  const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(asPlayerId);
  const label = Object.fromEntries(seats.map((s, i) => [s, decks[i].name]));
  const commanders = Object.fromEntries(seats.map((s, i) => [s, new Set(decks[i].commanders)]));
  const registry = createDefaultRegistry();
  /** A card a player casts in a main phase or not at all: holding one says
   * nothing about waiting for a better moment. */
  const sorcerySpeed = (name) => {
    if (!registry.has(name)) return false;
    const d = registry.get(name);
    return !d.types.includes("instant") && !d.keywords.includes("flash");
  };

  const findings = [];
  /** Per seat: its own turns so far, the newest last. */
  const turns = Object.fromEntries(seats.map((s) => [s, []]));
  const flagged = Object.fromEntries(seats.map((s) => [s, new Set()]));
  const controllers = {};
  for (const seat of seats) {
    // The Spellbook table as a live room gives it (`bot:watch` too, whose game this is).
    const bot = new EvalBotController(seat, registry, { comboTable, ...clock });
    const act = bot.act.bind(bot);
    bot.act = (view) => {
      const s = view.state;
      // The seat's answer first: what is read of the board before it is work
      // the seat finds done, on a clock that counts the engine's work, and the
      // game was no longer the one `bot:watch` plays (`bot-losses.mjs`).
      const action = act(view);
      const mine = s.turnOrder[s.turn.activePlayerIndex] === seat;
      let turn = turns[seat][turns[seat].length - 1];
      if (mine && turn?.number !== s.turn.number) {
        turn = { number: s.turn.number, offered: new Set(), moves: [], cast: 0 };
        turns[seat].push(turn);
      }
      const main = s.turn.step === "precombat-main" || s.turn.step === "postcombat-main" || s.turn.step === "main";
      if (mine && main && (s.awaiting === undefined || s.awaiting === null) && s.zones.shared.stack.length === 0) {
        for (const offer of view.legalActions()) {
          // An X spell payable only at X = 0 (a 0/0 Construct, a mana rock with no
          // counters) is no card held: the seat has nothing to put into it.
          if (offer.kind === "cast-spell" && sorcerySpeed(offer.cardName) && !(offer.xCost !== undefined && offer.xCost.maxX < 1)) turn.offered.add(offer.cardName);
        }
      }
      if (mine && (action.type === "cast-spell" || action.type === "activate-ability" || action.type === "play-land")) {
        turn.moves.push(`${s.turn.step}: ${describeMove(s, action, registry)}`);
        if (action.type === "cast-spell") turn.cast += 1;
      }
      return action;
    };
    controllers[seat] = bot;
  }

  /** Once a seat's turn is over: did it sit on the same card again? */
  const closeTurn = (seat, state) => {
    const last = turns[seat].slice(-IDLE_TURNS);
    if (last.length < IDLE_TURNS || last.some((t) => t.cast > 0)) return;
    const held = [...last[0].offered].filter((n) => last.every((t) => t.offered.has(n)) && !flagged[seat].has(n));
    if (held.length === 0) return;
    for (const n of held) flagged[seat].add(n);
    const commander = held.filter((n) => commanders[seat].has(n));
    const p = state.players[seat];
    findings.push({
      kind: commander.length > 0 ? "commander uncast" : "cards held",
      seat: label[seat],
      turns: [last[0].number, last[last.length - 1].number],
      text:
        `${label[seat]} cast nothing on turns ${last.map((t) => t.number).join(", ")} while it could cast ${held.join(", ")}` +
        `${commander.length > 0 ? " (its commander)" : ""}; life ${p.life}; what it did: ${last.map((t) => `t${t.number} ${t.moves.join(" / ") || "nothing"}`).join("; ")}`,
    });
  };

  let game;
  let error = null;
  let lastTurn = -1;
  let lastActive = null;
  try {
    game = keepGame(engine, "bot:hunt", {
      seed,
      registry,
      controllers,
      mulligans: true,
      rules: COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    game.advanceUntil((s) => {
      if (s.turn.number !== lastTurn) {
        heartbeat(s.turn.number);
        if (lastActive !== null && !s.players[lastActive].hasLost) closeTurn(lastActive, s);
        lastTurn = s.turn.number;
        lastActive = s.turnOrder[s.turn.activePlayerIndex];
      }
      return s.result.over || s.turn.number > maxTurns;
    });
  } catch (e) {
    error = e instanceof Error ? (e.stack ?? e.message) : String(e);
  }
  const state = game?.state;
  if (error !== null) {
    findings.push({ kind: "error", seat: "-", turns: [lastTurn, lastTurn], text: `the game threw on turn ${lastTurn}: ${error.split("\n").slice(0, 6).join(" | ")}` });
  } else if (!state.result.over) {
    const alive = seats.filter((s) => !state.players[s].hasLost);
    if (alive.length === seats.length) {
      findings.push({
        kind: "nobody out",
        seat: "-",
        turns: [Math.max(1, maxTurns - 8), maxTurns],
        text: `turn ${maxTurns} came with every seat alive: ${alive.map((s) => `${label[s]} ${state.players[s].life}`).join(", ")}`,
      });
    }
  }
  const spells = seats.reduce((n, s) => n + turns[s].reduce((k, t) => k + t.cast, 0), 0);
  for (const f of findings) console.log(`${f.kind}: ${f.text}`);
  console.log(
    `idle screen: ${error !== null ? "threw" : state.result.over ? `over on turn ${state.turn.number}, ${label[state.result.winner] ?? "nobody"} won` : `stopped at turn ${state.turn.number}`}, ${spells} spells cast on the seats' own turns, ${findings.length} findings`,
  );
  console.log(`${MARK}${JSON.stringify(findings)}`);
}

// ------------------------------------------------------------ the hunt

async function hunt() {
  const minutes = Number(flag("minutes", "30"));
  const wanted = Number(flag("findings", "1"));
  const gameMinutes = Number(flag("game-minutes", "12"));
  const stallMinutes = Number(flag("stall-minutes", "8"));
  const maxTurns = flag("max-turns", "80");
  const budget = surveyBudget(flag("budget", null));
  const screens = flag("screens", "idle,losses,flags").split(",");
  const base = join(ROOT, ".scratch", "random-hunt");
  const stateFile = join(base, "state.json");
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : { next: 1 };
  let next = Number(flag("from", state.next));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = join(base, stamp);
  mkdirSync(dir, { recursive: true });
  const { themedDeck } = await import("./themed-decks.mjs");

  const budgetArgs = ["--budget", budget ?? "count"];
  const watchBudget = budget === null ? "--count" : `--budget ${budget}`;
  const COMMANDS = {
    idle: (decks) => ["random-hunt.mjs", "--one", "--decks", decks, "--seed", "1", "--max-turns", maxTurns, ...budgetArgs],
    losses: (decks) => ["bot-losses.mjs", "--decks", decks, "--seeds", "1", "--max-turns", maxTurns, "--parallel", "1", "--game-minutes", String(gameMinutes + 5), ...budgetArgs],
    flags: (decks) => ["decision-flags.mjs", "--decks", decks, "--seeds", "1", "--max-turns", maxTurns, "--parallel", "1", ...budgetArgs],
  };

  /** One screen of one pod: its output kept, its findings read out of it. */
  const run = (screen, decks, podName) =>
    new Promise((done) => {
      const file = join(dir, `${podName}-${screen}.txt`);
      const child = spawn(process.execPath, COMMANDS[screen](decks).map((a, i) => (i === 0 ? join(HERE, a) : a)), {
        cwd: join(HERE, ".."),
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, HUNT_HEARTBEAT: "1" },
      });
      let out = "";
      // Each screen says when its game reaches a new turn (`hunt-heartbeat.mjs`):
      // a game whose turns still come is slow, not hung, and is only stopped
      // at --game-minutes; a hang is no new turn for --stall-minutes.
      const began = Date.now();
      let lastBeat = began;
      let turn = 0;
      let stopped = null;
      const take = (d) => {
        for (const line of String(d).split("\n")) {
          if (line.startsWith(HEARTBEAT_MARK)) {
            lastBeat = Date.now();
            turn = Number(line.slice(HEARTBEAT_MARK.length)) || turn;
          } else out += `${line}\n`;
        }
        out = out.slice(0, -1);
      };
      child.stdout.on("data", take);
      child.stderr.on("data", take);
      const stop = (why) => {
        if (stopped !== null) return;
        stopped = why;
        // The screens spawn games of their own: stop the whole tree.
        if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        else child.kill("SIGKILL");
      };
      const watchdog = setInterval(() => {
        if (Date.now() - lastBeat > stallMinutes * 60_000) stop("stall");
        else if (Date.now() - began > gameMinutes * 60_000) stop("slow");
      }, 10_000);
      child.on("close", (code) => {
        clearInterval(watchdog);
        writeFileSync(file, out);
        const found = [];
        const lines = out.split("\n");
        const mins = ((Date.now() - began) / 60_000).toFixed(1);
        if (stopped === "stall") found.push({ kind: "hang", text: `the ${screen} screen's game sat on turn ${turn} for ${stallMinutes} minutes (stopped at ${mins})` });
        else if (stopped === "slow") {
          done([{ kind: "slow", note: true, screen, file, text: `the ${screen} screen's game was still moving at turn ${turn} after ${mins} minutes (stopped; --game-minutes N gives it longer, --budget work finishes it)` }]);
          return;
        } else if (code !== 0) found.push({ kind: "error", text: `the ${screen} screen exited ${code}: ${lines.filter((l) => l.trim().length > 0).slice(-4).join(" | ").slice(0, 600)}` });
        if (screen === "idle") {
          const mark = lines.find((l) => l.startsWith(MARK));
          if (mark !== undefined) for (const f of JSON.parse(mark.slice(MARK.length))) found.push({ ...f, read: `npm run bot:watch -w engine -- --decks "${decks}" --seed 1 ${watchBudget} --turns ${f.turns[0]}-${f.turns[1]}` });
        } else {
          // Both print a flagged item, then a line `read: npm run …` for it.
          lines.forEach((l, i) => {
            if (!/^\s*read: /.test(l)) return;
            const about = lines.slice(Math.max(0, i - 6), i).filter((x) => x.trim().length > 0 && !/^\s*read: /.test(x));
            found.push({ kind: screen === "losses" ? "loss" : "wasted cast", text: about.slice(-3).map((x) => x.trim()).join(" | ").slice(0, 700), read: l.replace(/^\s*read: /, "").trim() });
          });
        }
        done(found.map((f) => ({ ...f, screen, file })));
      });
    });

  const started = Date.now();
  const all = [];
  const report = [`# Random hunt ${stamp}`, ""];
  let pods = 0;
  console.log(`bot:hunt — up to ${minutes} minutes or ${wanted} finding${wanted === 1 ? "" : "s"}, from seed ${next}; output in ${dir}`);
  while ((Date.now() - started) / 60_000 < minutes && all.length < wanted) {
    const seeds = [next, next + 1, next + 2, next + 3];
    next += 4;
    pods += 1;
    const decks = seeds.map((s) => `random:${s}`).join(",");
    const podName = `pod-${seeds[0]}`;
    const what = seeds.map((s) => { const d = themedDeck(s); return `${d.commanders[0]} (${d.themes.join(" / ")})`; });
    console.log(`\n${podName}: ${what.join("; ")}`);
    const podStarted = Date.now();
    const results = (await Promise.all(screens.map((screen) => run(screen, decks, podName)))).flat();
    const found = results.filter((f) => f.note !== true);
    writeFileSync(stateFile, `${JSON.stringify({ next })}\n`);
    console.log(`  ${Math.round((Date.now() - podStarted) / 1000)} s, ${found.length} finding${found.length === 1 ? "" : "s"}`);
    report.push(`## ${podName}: \`${decks}\``, "", ...what.map((w) => `- ${w}`), "");
    for (const f of results.filter((r) => r.note === true)) {
      console.log(`  [${f.screen}] ${f.kind} (not a finding): ${f.text}`);
      report.push(`- ${f.kind} (${f.screen}, not a finding): ${f.text}`);
    }
    for (const f of found) {
      console.log(`  [${f.screen}] ${f.kind}: ${f.text}`);
      if (f.read !== undefined) console.log(`      read: ${f.read}`);
      report.push(`- **${f.kind}** (${f.screen}): ${f.text}`, ...(f.read !== undefined ? [`  - read: \`${f.read}\``] : []), `  - output: \`${f.file}\``);
    }
    if (found.length === 0) report.push("- nothing flagged");
    report.push("");
    all.push(...found);
    writeFileSync(join(dir, "findings.md"), `${report.join("\n")}\n`);
  }
  const mins = ((Date.now() - started) / 60_000).toFixed(1);
  console.log(`\n== ${pods} pod${pods === 1 ? "" : "s"} in ${mins} minutes, ${all.length} finding${all.length === 1 ? "" : "s"}${all.length < wanted ? " (time up)" : ""}; next seed ${next}`);
  console.log(`   ${join(dir, "findings.md")}`);
}
