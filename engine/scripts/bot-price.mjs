// What a resource is worth in win chance: a position from a real mid-game, one
// seat given one thing (a card, a land, a 3/3, life, an extra turn, an
// opponent's creature dead, an opponent out of the game), and both versions
// played out by the same fast bots from the same shuffles. Beside it, the points the evaluation gave the
// same thing: how the two compare is what the weights should look like
// (`docs/plans/bot-card-census.md`, "What things are worth").
//
//   npm run bot:price -w engine -- --positions 200 --parallel 12
//   npm run bot:price -w engine -- --gifts control,cards3,lands3,bodies3,life30
//   npm run bot:price -w engine -- --report FILE[,FILE]
//
// Positions are from the EDHREC average decks (`npm run decks:average`), four
// dealt a seed, reached by the light v1 stand-in at rounds 3, 5 and 7
// (--rounds). --player light|v1|v2:MS plays them out (light: 0.5 s a game).
// Four hundred positions put ±4 points of win chance on a gift, so give it in
// threes. Flags: --shuffles N (2), --from SEED, --out FILE, --dist DIR (another
// build's; `dist/` by default).
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runForks } from "./process-pool.mjs";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(ENGINE, "..");
const args = process.argv.slice(2);
const flag = (n, f) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : f; };
const DIST = resolve(flag("dist", join(ENGINE, "dist")));

/** Each gives `me` one thing on `s` (through `g`, a throwaway game). */
const GIFTS = {
  control: () => {},
  card: (g, me) => draw(g, me, 1),
  cards2: (g, me) => draw(g, me, 2),
  land: (g, me, x) => put(g, me, basicOf(x)),
  rock: (g, me) => put(g, me, "Mind Stone"),
  body33: (g, me) => put(g, me, "Hill Giant"),
  body11: (g, me) => put(g, me, "Grizzly Bears", (o) => (o.counters = { "-1/-1": 1 })),
  body22: (g, me) => put(g, me, "Grizzly Bears"),
  body64: (g, me) => put(g, me, "Craw Wurm"),
  flyer44: (g, me) => put(g, me, "Serra Angel"),
  life5: (g, me) => (g.state.players[me].life += 5),
  life10: (g, me) => (g.state.players[me].life += 10),
  arena: (g, me) => put(g, me, "Phyrexian Arena"),
  turn: (g, me) => g.state.extraTurns.push(me),
  foesLife5: (g, me) => { for (const p of foes(g, me)) g.state.players[p].life -= 5; },
  killLeader: (g, me, x) => kill(g, x.leader),
  killOther: (g, me, x) => kill(g, x.trailer),
  leaderDiscard: (g, me, x) => lose(g, x.leader),
  cards3: (g, me) => draw(g, me, 3),
  lands3: (g, me, x) => { for (let i = 0; i < 3; i++) put(g, me, basicOf({ identity: [x.identity[i % Math.max(1, x.identity.length)]] })); },
  bodies3: (g, me) => { for (let i = 0; i < 3; i++) put(g, me, "Hill Giant"); },
  fliers3: (g, me) => { for (let i = 0; i < 3; i++) put(g, me, "Phantom Monster"); },
  life30: (g, me) => (g.state.players[me].life += 30),
  killLeader3: (g, me, x) => { for (let i = 0; i < 3; i++) kill(g, x.leader); },
  killOther3: (g, me, x) => { for (let i = 0; i < 3; i++) kill(g, x.trailer); },
  killEach: (g, me) => { for (const p of foes(g, me)) kill(g, p); },
  // What a creature of ours given up for one of theirs costs, and brings
  // (2026-12-31): our own best and smallest gone, and the best of any
  // opponent's that one damage kills, a mana elf mostly.
  loseBest: (g, me) => kill(g, me),
  loseSmallest: (g, me) => kill(g, me, { smallest: true }),
  killSmall: (g, me) => kill(g, foes(g, me), { toughness: 1 }),
  foesLife10: (g, me) => { for (const p of foes(g, me)) g.state.players[p].life -= 10; },
  arena2: (g, me) => { put(g, me, "Phyrexian Arena"); put(g, me, "Phyrexian Arena"); },
  turns2: (g, me) => g.state.extraTurns.push(me, me),
  leaderCards3: (g, me, x) => draw(g, x.leader, 3),
  // Someone out of the game (with two opponents or more), and a wide board: a
  // kill turned down is mostly turned down for one (2026-12-22).
  foeOut: (g, me, x) => { if (foes(g, me).length > 1) g.concede(x.trailer); },
  leaderOut: (g, me, x) => { if (foes(g, me).length > 1) g.concede(x.leader); },
  bodies6: (g, me) => { for (let i = 0; i < 6; i++) put(g, me, "Grizzly Bears"); },
  bodies12: (g, me) => { for (let i = 0; i < 12; i++) put(g, me, "Grizzly Bears"); },
};
const foes = (g, me) => g.state.turnOrder.filter((p) => p !== me && !g.state.players[p].hasLost);
const draw = (g, me, n) => { const z = g.state.zones.perPlayer[me]; for (let i = 0; i < n; i++) { const id = z.library.shift(); if (id) { g.state.objects[id].zone = "hand"; z.hand.push(id); } } };
const put = (g, me, name, then) => { const id = g.debugSpawn(name, me, "battlefield", { summoningSick: false }); then?.(g.state.objects[id]); };
const lose = (g, p) => { const z = g.state.zones.perPlayer[p]; const id = z.hand.shift(); if (id) { g.state.objects[id].zone = "graveyard"; z.graveyard.push(id); } };
let E, C;
const basicOf = (x) => ({ W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" })[x.identity[0]] ?? "Wastes";
/** The best creature `p` (one player, or any of several) has dies: false where there is none, and the gift is left out of
 * that position. `smallest` for the least instead, `toughness` for the best of those with no more than that. */
const kill = (g, p, { smallest = false, toughness = Infinity } = {}) => {
  const s = g.state; let best = null, v = -Infinity;
  for (const id of s.zones.shared.battlefield) {
    const o = s.objects[id]; if (![p].flat().includes(o.controller)) continue;
    const c = C.computeCharacteristics(s, g.registry, id); if (!c.types.includes("creature") || c.toughness > toughness) continue;
    const w = (c.power + c.toughness + (g.registry.has(o.cardName) ? E.manaValue(E.parseManaCost(g.registry.get(o.cardName).manaCost ?? "")) : 0)) * (smallest ? -1 : 1);
    if (w > v) { v = w; best = id; }
  }
  if (best === null) return false;
  const whose = s.objects[best].controller; const was = worth(g, whose);
  g.debugMove(best, "graveyard");
  C.invalidateComputedCache();
  return { lost: was - worth(g, whose) };
};
/** What `p`'s position scores by itself. */
const worth = (g, p) => E.scoreFeatures(E.playerFeatures(g.state, g.registry, p, false, 7), E.DEFAULT_WEIGHTS);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

if (process.send !== undefined) await worker();
else if (flag("report", null) !== null) report(flag("report"));
else await main();

function report(files) {
  const rows = files.split(",").flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const groups = { all: rows };
  for (const r of rows) (groups[`round ${r.round}`] ??= []).push(r);
  for (const r of [...rows].sort((a, b) => b.living - a.living)) (groups[`${r.living - 1} opponents left`] ??= []).push(r);
  for (const [name, rs] of Object.entries(groups)) {
    const gifts = Object.keys(rs[0].results);
    const base = mean(rs.flatMap((r) => r.results.control.filter((x) => x !== null)));
    console.log(`\n${name}: ${rs.length} positions, control wins ${(100 * base).toFixed(1)}%`);
    for (const g of gifts) {
      if (g === "control") continue;
      const d = []; let pts = [];
      for (const r of rs) { if (!r.results[g]) continue; const ds = r.results[g].map((v, i) => (v === null || r.results.control[i] === null ? null : v - r.results.control[i])).filter((v) => v !== null); if (ds.length) { d.push(mean(ds)); pts.push(r.points[g]); } }
      if (d.length === 0) continue;
      const lost = rs.map((r) => r.lost?.[g]).filter((v) => v !== undefined);
      const m = mean(d); const se = Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / d.length);
      console.log(`  ${g.padEnd(14)} ${(100 * m >= 0 ? "+" : "") + (100 * m).toFixed(1).padStart(4)} ± ${(196 * se).toFixed(1)}   scored ${mean(pts).toFixed(1).padStart(6)} points   ${(100 * m / Math.max(0.01, mean(pts))).toFixed(2)} per point${lost.length ? `; its owner lost ${mean(lost).toFixed(1)}, in ${d.length}` : ""}`);
    }
  }
}

async function worker() {
  E = await import(pathToFileURL(join(DIST, "index.js")).href);
  C = await import(pathToFileURL(join(DIST, "characteristics.js")).href);
  const S = await import(pathToFileURL(join(DIST, "bot/simulate.js")).href);
  const registry = E.createDefaultRegistry();
  const dir = `${join(ROOT, ".scratch/edhrec-average")}/`; const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const decks = files.map((f) => JSON.parse(readFileSync(dir + f, "utf8")));
  const seats = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
  const player = flag("player", "light");
  const seat = (p) => player === "v1" ? new E.HeuristicBotController(p, registry) : player === "light" ? new S.LightActingController(p, registry)
    : new E.EvalBotController(p, registry, { timeBudgetMs: Number(player.split(":")[1]), now: E.workClock, maxSimulations: 12, planSimulations: 8 });
  const rounds = flag("rounds", "3,5,7").split(",").map(Number);
  const shuffles = Number(flag("shuffles", "2"));
  const gifts = flag("gifts", Object.keys(GIFTS).join()).split(",");
  process.on("message", (seed) => {
    const t0 = performance.now(); const random = rng(seed * 7919 + 13);
    const four = []; while (four.length < 4) { const k = Math.floor(random() * decks.length); if (!four.includes(k)) four.push(k); }
    const me = seats[Math.floor(random() * 4)];
    const round = rounds[seed % rounds.length];
    const opening = Object.fromEntries(seats.map((p) => [p, new S.LightActingController(p, registry)]));
    const game = E.Game.create({ seed, registry, mulligans: true, rules: E.COMMANDER_RULES, controllers: opening, decks: seats.map((p, i) => ({ player: p, cards: decks[four[i]].cards, commanders: decks[four[i]].commanders })) });
    game.advanceUntil((s) => s.result.over || (s.turn.number > (round - 1) * 4 && s.turnOrder[s.turn.activePlayerIndex] === me && s.turn.step === "precombat-main" && s.priority.holder === me && s.awaiting === null && s.zones.shared.stack.length === 0));
    const s0 = game.state;
    if (s0.result.over || s0.players[me].hasLost) return process.send({ seed, skip: true });
    const value = (p) => E.scoreFeatures(E.playerFeatures(s0, registry, p, false, 7), E.DEFAULT_WEIGHTS);
    const ranked = s0.turnOrder.filter((p) => p !== me && !s0.players[p].hasLost).sort((a, b) => value(b) - value(a));
    const x = { identity: s0.players[me].commanderIdentity ?? [], leader: ranked[0], trailer: ranked.at(-1) };
    const row = { seed, round, living: ranked.length + 1, life: s0.players[me].life, results: Object.fromEntries(gifts.map((g) => [g, []])) };
    const before = E.evaluateState(s0, registry, me);
    row.points = {};
    for (let k = 0; k < shuffles; k++) {
      const mix = rng(seed * 104729 + k);
      const orders = Object.fromEntries(s0.turnOrder.map((p) => { const lib = [...s0.zones.perPlayer[p].library]; for (let i = lib.length - 1; i > 0; i--) { const j = Math.floor(mix() * (i + 1)); [lib[i], lib[j]] = [lib[j], lib[i]]; } return [p, lib]; }));
      for (const gift of gifts) {
        const g = E.Game.fromSnapshot({ ...s0, eventLog: [] }, { registry, controllers: Object.fromEntries(seats.map((p) => [p, seat(p)])) });
        for (const p of g.state.turnOrder) g.state.zones.perPlayer[p].library = [...orders[p]];
        const given = GIFTS[gift](g, me, x);
        if (given === false) { row.results[gift].push(null); continue; }
        if (k === 0 && typeof given === "object" && given?.lost !== undefined) (row.lost ??= {})[gift] = +given.lost.toFixed(2);
        C.invalidateComputedCache();
        if (k === 0) row.points[gift] = +(E.evaluateState(g.state, registry, me) - before).toFixed(2);
        let error = null; const start = performance.now();
        try { g.advanceUntil((s) => s.result.over || s.turn.number > s0.turn.number + 80 || performance.now() - start > 60000 || s.players[me].hasLost); } catch (e) { error = String(e.message ?? e).slice(0, 160); }
        const s = g.state; const alive = s.turnOrder.filter((p) => !s.players[p].hasLost).length;
        row.results[gift].push(error ? null : s.players[me].hasLost ? 0 : s.result.over ? (s.result.winner === me ? 1 : 0) : 1 / alive);
        if (error) (row.errors ??= []).push(`${gift}: ${error}`);
      }
    }
    row.seconds = +((performance.now() - t0) / 1000).toFixed(1);
    process.send(row);
  });
}

async function main() {
  const out = flag("out", join(ROOT, ".scratch/bot-price.ndjson"));
  const from = Number(flag("from", "1")); const n = Number(flag("positions", "100"));
  const have = new Set(existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).seed) : []);
  const queue = Array.from({ length: n }, (_, i) => from + i).filter((s) => !have.has(s));
  let done = 0; const t0 = Date.now();
  await runForks({
    url: import.meta.url, heapMb: 1536, jobs: queue, atOnce: Number(flag("parallel", "12")), timeoutMs: 900_000,
    onEnd: (seed, { result, lost, err }) => {
      if (lost !== undefined) return console.log(`position ${seed} left out (${lost === "timeout" ? "stopped for its time" : `its process stopped, ${lost}: ${err}`})`);
      if (!result.skip) appendFileSync(out, JSON.stringify(result) + "\n");
      if (++done % 20 === 0) console.log(`${done}/${queue.length} positions, ${((Date.now() - t0) / 60000).toFixed(1)} min`);
    },
  });
  report(out);
}
