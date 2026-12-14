#!/usr/bin/env node
/**
 * Read a deck before it is played: its payoffs and its enablers, theme by
 * theme (`src/deck-reading.ts`). A report for a person to judge by eye; no bot
 * reads it yet.
 *
 *   npm run deck:read -w engine -- "World Shaper"       one deck, by name
 *   npm run deck:read -w engine -- --list               the decks it knows
 *   npm run deck:read -w engine -- --bench              every bench deck, themes only
 *   npm run deck:read -w engine -- "World Shaper" --cards   and each card's roles
 *   npm run deck:read -w engine -- "World Shaper" --all     every theme, not the top ones
 *   npm run deck:read -w engine -- --file deck.txt      a list: "1 Card Name" a line
 *   npm run deck:read -w engine -- "World Shaper" --json
 *
 * Needs `engine/dist` (npm run build -w engine).
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const KNOWN = ["--list", "--bench", "--cards", "--all", "--json", "--file", "--help"];
for (const a of args)
  if (a.startsWith("--") && !KNOWN.includes(a)) {
    console.error(`Unknown flag ${a}. Flags: ${KNOWN.join(" ")}`);
    process.exit(2);
  }
if (flag("--help") || args.length === 0) {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*\n?/, "").replace(/^ \* ?/gm, ""));
  process.exit(0);
}

const engine = await import("../dist/index.js");
const { readDeck } = await import("../dist/deck-reading.js");
const registry = engine.createDefaultRegistry();
const decks = [...engine.SAMPLE_DECKS, ...engine.UPGRADED_DECKS, ...engine.STRONG_DECKS];
const namesOf = (deck) => [...(deck.commanders ?? []), ...deck.cards];

if (flag("--list")) {
  for (const d of decks) console.log(`${d.name}${d.commanders ? `  (${d.commanders.join(" + ")})` : ""}`);
  process.exit(0);
}

function fromFile(path) {
  const names = [];
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#") || line.startsWith("//")) continue;
    const m = /^(\d+)x?\s+(.+)$/.exec(line);
    for (let i = 0; i < (m ? Number(m[1]) : 1); i++) names.push(m ? m[2] : line);
  }
  return names;
}

const pct = (x) => `${Math.round(x * 100)}%`;
const cap = (list, n) => (list.length > n ? `${list.slice(0, n).join(", ")}, +${list.length - n}` : list.join(", "));

/** "Hearthhull, the Worldseed 1.5", "Parallel Lives (x2)", "Some Card ?". */
const sized = (p) => `${p.card}${p.unpriced ? " ?" : p.size ? ` ${p.size}` : ""}${p.note ? ` (${p.note})` : ""}`;
const label = (t) => `${t.channels.join("+")}: ${t.subject}`;

/** A theme worth a line: someone pays off for it and something in the deck does it. */
const live = (t) => t.enablers.length + t.members > 0;

function printDeck(title, names, { cards, all }) {
  const r = readDeck(registry, names);
  console.log(`\n== ${title} ==  ${r.size} cards${r.missing.length ? `, ${r.missing.length} not in the pool (${cap(r.missing, 4)})` : ""}`);
  // A theme half the deck is a member of ("creatures you control") says little
  // about this deck: listed after the ones that do.
  const broad = (t) => t.members >= r.size / 2;
  const ordered = [...r.themes.filter((t) => !broad(t)), ...r.themes.filter(broad)];
  const shown = all ? ordered : ordered.filter(live).slice(0, 14);
  for (const t of shown) {
    console.log(`\n${t.channels.join("+")}: ${t.subject}   ${t.payoffs.length} payoff${t.payoffs.length === 1 ? "" : "s"}, ${t.enablers.length} enabler${t.enablers.length === 1 ? "" : "s"}${t.members ? `, ${t.members} member${t.members === 1 ? "" : "s"}` : ""}  (${pct(t.density)} of the deck${broad(t) ? ", broad" : ""})${t.worth ? `  worth ${t.worth} an event` : ""}`);
    console.log(`  payoffs:  ${cap(t.payoffs.map(sized), 12)}`);
    if (t.detail) console.log(`  deck:     ${t.detail}`);
    if (t.enablers.length) console.log(`  enablers: ${cap(t.enablers.map((e) => (`${e.card}${e.makes ? ` (${e.makes})` : ""}${e.rate === "once" ? "" : ` [${e.rate}]`}`)), 14)}`);
  }
  const unfed = r.themes.filter((t) => !live(t));
  if (unfed.length && !all)
    console.log(`\nPayoffs with nothing in the deck feeding them: ${cap(unfed.map((t) => `${t.payoffs.map((p) => p.card).join("/")} (${label(t)})`), 10)}`);
  if (!all && r.themes.filter(live).length > shown.length) console.log(`\n(${r.themes.filter(live).length - shown.length} smaller themes not shown: --all)`);
  if (r.unread.length) console.log(`\nTrigger events not read: ${r.unread.map(([e, n]) => `${e} ${n}`).join(", ")}`);

  if (cards) {
    console.log("\n-- cards --");
    for (const c of [...r.cards].sort((a, b) => a.name.localeCompare(b.name))) {
      const pays = r.themes.flatMap((t) => t.payoffs.filter((p) => p.card === c.name).map((p) => `${label(t)} ${sized(p).slice(c.name.length).trim()} (${t.enablers.length}e${t.members ? `+${t.members}m` : ""})`));
      const feeds = r.themes.filter((t) => t.enablers.some((e) => e.card === c.name)).map((t) => `${label(t)} (${t.payoffs.length}p, ${t.worth})`);
      if (pays.length + feeds.length === 0) continue;
      console.log(c.name);
      if (pays.length) console.log(`    pays off for  ${pays.join("; ")}`);
      if (feeds.length) console.log(`    enables       ${cap(feeds, 8)}`);
    }
  }
  return r;
}

const opts = { cards: flag("--cards"), all: flag("--all") };
const file = valueOf("--file");
const picked = [];
if (file) picked.push([file, fromFile(file)]);
else if (flag("--bench")) for (const d of engine.BENCH_DECKS) picked.push([d.name, namesOf(d)]);
else {
  const name = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--file");
  const deck = decks.find((d) => d.name.toLowerCase() === String(name).toLowerCase());
  if (!deck) {
    console.error(`No deck named "${name}". --list shows them.`);
    process.exit(2);
  }
  picked.push([`${deck.name}${deck.commanders ? ` (${deck.commanders.join(" + ")})` : ""}`, namesOf(deck)]);
}

if (flag("--json")) console.log(JSON.stringify(picked.map(([title, names]) => ({ deck: title, ...readDeck(registry, names) })), null, 2));
else for (const [title, names] of picked) printDeck(title, names, opts);
