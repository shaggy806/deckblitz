// Random decks with a plan (`themed-decks.mjs`), printed, kept and measured.
//
//   npm run decks:random -w engine                         # seeds 1-12, a line each
//   npm run decks:random -w engine -- --seeds 20-40
//   npm run decks:random -w engine -- --show 7             # seed 7's list, by what each card is there for
//   npm run decks:random -w engine -- --show 7 --commander Lathril
//   npm run decks:random -w engine -- --write .scratch/random-decks --seeds 1-8   # a .json a deck, for `--decks <file>.json`
//   npm run decks:random -w engine -- --report [--seeds 1-200]   # how cohesive they are, beside the kept decks
//   npm run decks:random -w engine -- --check [--seeds 1-300]    # every deck legal, themed, the same twice
//   npm run decks:random -w engine -- --pods 3 [--from 1]  # `--decks` strings for bot:losses, bot:flags, bot:watch
//
// `--spice 0..1` (default 0.5): how far the draw strays from played cards (a
// `random:` name always plays the default). It plays `dist/`: build first.
//
// `--report` is the answer to "can a random deck be about something": each
// deck's share of nonland cards that share a theme with its commander, the
// same share of the cards its colours allow (a deck drawn blind), and the
// kept decks read the same way.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { SAMPLE_DECKS, STRONG_DECKS, createDefaultRegistry, validateCommanderDeck } from "../dist/index.js";
import { cohesionOf, deckShape, themedDeck } from "./themed-decks.mjs";
import { TOOLING_PRECONS } from "./tool-decks.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const seedsOf = (text) => {
  const [from, to] = text.split("-").map(Number);
  return Array.from({ length: (to ?? from) - from + 1 }, (_, i) => from + i);
};
const spice = Number(flag("spice", process.env.RANDOM_DECK_SPICE ?? "0.5"));
const commander = flag("commander", null);
const build = (seed) => themedDeck(seed, { spice, commander });
const pct = (x) => `${Math.round(x * 100)}%`;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

const line = (d) => {
  const s = deckShape(d);
  return `${String(d.seed).padStart(4)}  ${d.commanders[0].padEnd(38).slice(0, 38)}  ${d.themes.join(" / ").padEnd(40).slice(0, 40)}  on-theme ${pct(d.cohesion).padStart(4)} (blind ${pct(d.blind).padStart(3)})  creatures ${String(s.creatures).padStart(2)}  avg mv ${s.avgMv.toFixed(1)}`;
};

if (args.includes("--show")) {
  const d = build(Number(flag("show", "1")));
  console.log(`${d.name}: ${d.commanders[0]} — ${d.description}`);
  console.log(line(d));
  const by = {};
  for (const [name, role] of Object.entries(d.roles)) (by[role] ??= []).push(name);
  for (const role of ["theme", "filler", "ramp", "draw", "removal", "wipe", "land"]) {
    if (by[role] !== undefined) console.log(`\n${role} (${by[role].length}): ${by[role].join("; ")}`);
  }
  const basics = {};
  for (const n of d.cards) if (!(n in d.roles)) basics[n] = (basics[n] ?? 0) + 1;
  console.log(`\nbasics: ${Object.entries(basics).map(([n, k]) => `${k} ${n}`).join(", ")}`);
} else if (args.includes("--pods")) {
  // Four seeds a pod, in seed order: paste one after `--decks`.
  const pods = Number(flag("pods", "3"));
  const from = Number(flag("from", "1"));
  const names = Array.from({ length: pods }, (_, p) => [0, 1, 2, 3].map((k) => `random:${from + p * 4 + k}`).join(","));
  console.log(names.join(";"));
} else if (args.includes("--write")) {
  const dir = resolve(flag("write", ".scratch/random-decks"));
  mkdirSync(dir, { recursive: true });
  for (const seed of seedsOf(flag("seeds", "1-12"))) {
    const d = build(seed);
    const file = join(dir, `${d.name.replace(/[^\w-]+/g, "-")}.json`);
    writeFileSync(file, `${JSON.stringify({ name: d.name, commanders: d.commanders, cards: d.cards, description: d.description }, null, 1)}\n`);
    console.log(file);
  }
} else if (args.includes("--check")) {
  // What must hold of every deck: a legal 100, a theme, and the same deck
  // for the same seed. Exits non-zero otherwise.
  const registry = createDefaultRegistry();
  const problems = [];
  const seeds = seedsOf(flag("seeds", "1-300"));
  for (const seed of seeds) {
    const d = build(seed);
    const r = validateCommanderDeck({ commanders: d.commanders, cards: d.cards }, registry);
    if (!r.legal) problems.push(`seed ${seed} (${d.commanders[0]}): ${r.violations.join("; ")}`);
    if (d.cards.length !== 99) problems.push(`seed ${seed}: ${d.cards.length} cards beside its commander`);
    if (d.themes.length === 0) problems.push(`seed ${seed} (${d.commanders[0]}): no theme`);
    if (JSON.stringify(build(seed).cards) !== JSON.stringify(d.cards)) problems.push(`seed ${seed}: a second build differs`);
    if (d.cohesion < 0.4) problems.push(`seed ${seed} (${d.commanders[0]}): only ${pct(d.cohesion)} of its cards on theme (a blind draw's ${pct(d.blind)})`);
  }
  for (const p of problems) console.log(p);
  console.log(`${seeds.length} decks checked: ${problems.length === 0 ? "all legal, themed and repeatable" : `${problems.length} problems`}`);
  if (problems.length > 0) process.exitCode = 1;
} else if (args.includes("--report")) {
  const registry = createDefaultRegistry();
  const decks = seedsOf(flag("seeds", "1-200")).map(build);
  const illegal = decks.flatMap((d) => {
    const r = validateCommanderDeck({ commanders: d.commanders, cards: d.cards }, registry);
    return r.legal ? [] : [`${d.name}: ${r.violations.join("; ")}`];
  });
  const shapes = decks.map(deckShape);
  const used = new Set(decks.flatMap((d) => Object.keys(d.roles)));
  const themes = {};
  for (const d of decks) for (const t of d.themes) themes[t.endsWith(" tribe") ? "a tribe" : t] = (themes[t.endsWith(" tribe") ? "a tribe" : t] ?? 0) + 1;
  console.log(`${decks.length} random decks (spice ${spice}): ${illegal.length === 0 ? "every one a legal Commander deck" : `${illegal.length} ILLEGAL`}`);
  for (const l of illegal.slice(0, 10)) console.log(`  ${l}`);
  console.log(`  on-theme nonland cards  ${pct(mean(decks.map((d) => d.cohesion)))}   (drawn blind from the same colours: ${pct(mean(decks.map((d) => d.blind)))})`);
  const sorted = decks.map((d) => d.cohesion).sort((a, b) => a - b);
  console.log(`  the least cohesive tenth ${pct(sorted[Math.floor(sorted.length / 10)])}, the middle ${pct(sorted[Math.floor(sorted.length / 2)])}, no theme at all: ${decks.filter((d) => d.themes.length === 0).length}`);
  for (const key of ["lands", "creatures", "ramp", "draw", "removal", "wipes"]) console.log(`  ${key.padEnd(10)} ${mean(shapes.map((s) => s[key])).toFixed(1)}`);
  console.log(`  avg mana value ${mean(shapes.map((s) => s.avgMv)).toFixed(2)}, median EDHREC rank of a deck's cards ${Math.round(mean(shapes.map((s) => s.medianRank)))}`);
  console.log(`  ${used.size} different cards across the decks, ${new Set(decks.map((d) => d.commanders[0])).size} commanders`);
  console.log(`  themes: ${Object.entries(themes).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(", ")}`);
  console.log(`\nkept decks, read the same way:`);
  for (const [label, kept] of [["starter precons", SAMPLE_DECKS], ["strong decks", STRONG_DECKS], ["tooling precons", TOOLING_PRECONS]]) {
    const read = kept.map(cohesionOf).filter((r) => r !== null);
    const sh = kept.map(deckShape);
    console.log(`  ${label.padEnd(16)} ${String(read.length).padStart(3)} decks  on-theme ${pct(mean(read.map((r) => r.cohesion)))} (blind ${pct(mean(read.map((r) => r.blind)))})  creatures ${mean(sh.map((s) => s.creatures)).toFixed(1)}  ramp ${mean(sh.map((s) => s.ramp)).toFixed(1)}  draw ${mean(sh.map((s) => s.draw)).toFixed(1)}  removal ${mean(sh.map((s) => s.removal)).toFixed(1)}  wipes ${mean(sh.map((s) => s.wipes)).toFixed(1)}  avg mv ${mean(sh.map((s) => s.avgMv)).toFixed(2)}  median rank ${Math.round(mean(sh.map((s) => s.medianRank)))}`);
  }
} else {
  for (const seed of seedsOf(flag("seeds", "1-12"))) console.log(line(build(seed)));
}
