// The combo census: every Commander Spellbook combo in a folder of decks, its
// pieces put where it starts from at a table of four, and whether a v2 bot
// wins with it. The first run (2026-12-16) found the line search spending its
// moves on lines that had given up a piece, and every loop stopping once one
// opponent of three was out (`docs/plans/bot-card-census.md`, "Combos").
//
//   npm run bot:combos -w engine                              # the combos that win by themselves
//   npm run bot:combos -w engine -- --rest                    # those that need an outlet (infinite mana)
//   npm run bot:combos -w engine -- --only "Niv-Mizzet" --log # one, its moves printed
//   npm run bot:combos -w engine -- --report FILE
//
// Each board is twelve Command Towers, a Grizzly Bears and the pieces, against
// three players at 40 with two creatures each; five turns are played, our bot
// v2 with the whole Spellbook table as a live room hands it over. Decks come
// from `.scratch/edhrec-average/` (`npm run decks:average`) or --dir DIR.
// "Don't win" isn't always a fault: a Beacon of Immortality with Sanguine Bond
// kills one player, and some combos need more set up than this gives them.
// Flags: --parallel N (8), --out FILE, --dist PATH. It plays `dist/`.
import { fork } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { comboTable } from "./combo-table.mjs";
import { describeAnswer } from "./describe-answer.mjs";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(ENGINE, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const LOG = args.includes("--log");
const OUT = resolve(flag("out", join(ROOT, `.scratch/bot-combos${args.includes("--rest") ? "-rest" : ""}.ndjson`)));

if (flag("report", null) !== null) report(resolve(flag("report")));
else if (process.env.COMBO_SHARD !== undefined || LOG) await play();
else {
  mkdirSync(dirname(OUT), { recursive: true });
  rmSync(OUT, { force: true });
  const n = Number(flag("parallel", "8"));
  const began = Date.now();
  await Promise.all(
    Array.from(
      { length: n },
      (_, i) =>
        new Promise((done) => {
          const child = fork(fileURLToPath(import.meta.url), args, { env: { ...process.env, COMBO_SHARD: `${i}/${n}` }, stdio: "inherit", windowsHide: true });
          child.on("exit", (code) => {
            if (code !== 0) console.log(`a process stopped (${code}): what was left of its share is missing`);
            done();
          });
        }),
    ),
  );
  console.log(`${((Date.now() - began) / 60_000).toFixed(1)} min, in ${OUT}`);
  report(OUT);
}

function report(file) {
  const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const now = rows.filter((r) => r.won && r.turn === 0);
  const later = rows.filter((r) => r.won && r.turn > 0);
  const rest = rows.filter((r) => !r.won);
  console.log(`${rows.length} combos: ${now.length} win at once, ${later.length} within a round, ${rest.length} don't; a line was found in ${rows.filter((r) => r.line).length}`);
  for (const r of rest) {
    const how = r.error ?? `life ${r.life.join("/")}, ${r.out} out: ${r.did.slice(0, 6).join("; ")}`;
    console.log(`- ${r.combo} [${r.deck}] ${how}`.replaceAll("\n", " ").slice(0, 320));
  }
}

async function play() {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  const E = await import(pathToFileURL(resolve(flag("dist", join(ENGINE, "dist/index.js")))).href);
  const registry = E.createDefaultRegistry();
  const [shard, shards] = (process.env.COMBO_SHARD ?? "0/1").split("/").map(Number);
  const dir = resolve(flag("dir", join(ROOT, ".scratch/edhrec-average")));
  const only = flag("only", null);
  const found = new Map();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const deck = JSON.parse(readFileSync(join(dir, f), "utf8"));
    for (const combo of E.deckCombos(comboTable(), [...deck.cards, ...(deck.commanders ?? [])])) {
      if (E.isDecisive(combo) === args.includes("--rest")) continue;
      const key = combo.cards.map((c) => c.name).sort().join(" + ");
      if (!found.has(key) && (only === null || key.includes(only))) found.set(key, { key, combo, deck });
    }
  }
  const list = [...found.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  for (const [n, item] of list.entries()) {
    if (n % shards !== shard) continue;
    const began = Date.now();
    let row;
    try {
      row = one(E, registry, item);
    } catch (e) {
      row = { error: String(e?.message ?? e).slice(0, 200) };
    }
    const line = { combo: item.key, deck: item.deck.name, ...row, seconds: +((Date.now() - began) / 1000).toFixed(1) };
    if (LOG) console.log(JSON.stringify({ ...line, did: undefined }));
    else appendFileSync(OUT, `${JSON.stringify(line)}\n`);
  }
}

function one(E, registry, { combo, deck }) {
  const seats = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
  const [A] = seats;
  const wastes = Array(99).fill("Wastes");
  const game = E.Game.create({
    seed: 11,
    registry,
    rules: E.COMMANDER_RULES,
    decks: seats.map((player) => ({ player, cards: player === A ? deck.cards : wastes, commanders: player === A ? (deck.commanders ?? []) : [] })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  const state = game.state;
  for (const p of seats) state.zones.perPlayer[p].hand = [];
  const put = (name, player, zone = "battlefield") => game.debugSpawn(name, player, zone, { summoningSick: false });
  for (let i = 0; i < 12; i += 1) put("Command Tower", A);
  put("Grizzly Bears", A);
  for (const p of seats.slice(1)) for (const name of ["Hill Giant", "Walking Corpse"]) put(name, p);
  for (const piece of combo.cards) {
    const def = registry.get(registry.has(piece.name) ? piece.name : piece.name.split(" // ")[0]);
    const stays = !def.types.includes("instant") && !def.types.includes("sorcery");
    const zone = def.subtypes.includes("Aura")
      ? "hand"
      : stays && piece.zones.includes("B")
        ? "battlefield"
        : piece.zones.includes("H")
          ? "hand"
          : piece.zones.includes("G")
            ? "graveyard"
            : "battlefield";
    const own = [...state.zones.perPlayer[A].library, ...state.zones.shared.command].find((id) => state.objects[id]?.cardName === def.name);
    if (own !== undefined && state.zones.shared.command.includes(own)) {
      // A commander that is a piece is the commander itself.
      state.zones.shared.command = state.zones.shared.command.filter((id) => id !== own);
      Object.assign(state.objects[own], { zone, controller: A, summoningSick: false });
      (zone === "battlefield" ? state.zones.shared.battlefield : state.zones.perPlayer[A][zone]).push(own);
      continue;
    }
    if (own !== undefined) {
      state.zones.perPlayer[A].library = state.zones.perPlayer[A].library.filter((id) => id !== own);
      delete state.objects[own];
    }
    put(def.name, A, zone);
  }
  const bots = Object.fromEntries(seats.map((s) => [s, new E.EvalBotController(s, registry, { comboTable })]));
  const first = state.turn.number;
  const began = Date.now();
  const did = [];
  let line = false;
  for (let steps = 0; steps < 4000 && !game.state.result.over && game.state.turn.number < first + 5 && Date.now() - began < 180_000; steps += 1) {
    const s = game.state;
    const asked = s.awaiting?.player ?? s.priority.holder;
    if (asked === null || asked === undefined) {
      game.advanceUntil((x) => x.awaiting !== null || x.priority.holder !== null || x.result.over);
      continue;
    }
    const action = bots[asked].act(game.controllerView(asked));
    if (asked === A && action.type !== "pass-priority") {
      const planned = bots[asked].lastDecision?.via === "combo line";
      line ||= planned;
      const text = `${planned ? "*" : ""}${describeAnswer(E, s, action, registry)}`.slice(0, 120);
      if (did.at(-1) !== text) did.push(text);
      if (LOG) console.log(`  T${s.turn.number - first} ${s.turn.step} ${text}`);
    }
    game.dispatch(action);
  }
  const s = game.state;
  return {
    won: s.result.over && s.result.winner === A,
    turn: s.turn.number - first,
    out: seats.filter((p) => s.players[p].hasLost).length,
    life: seats.map((p) => s.players[p].life),
    line,
    did: did.slice(0, 14),
  };
}
