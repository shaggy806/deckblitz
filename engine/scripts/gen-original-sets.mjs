#!/usr/bin/env node
// Regenerates `src/cards/original-set.ts`: the names first printed in each
// set a card's rules text names — "a name originally printed in the Homelands
// expansion" (Apocalypse Chime), Arabian Nights (City in a Bottle),
// Antiquities (Golgothian Sylex).
//
//   npm run gen:original-sets -w engine
//
// Offline. The Oracle snapshot keeps one printing a card, and not the first,
// so it can't say where a card was first printed; `src/cards/release-date.ts`
// can (the day of each card's first printing, `gen:release-dates`, from
// Scryfall's `is:firstprint`). A set here is read off it by its release day,
// so each day in `SETS` must be one no other set was released on: where the
// Scryfall cache `set-backlog.mjs` keeps is on this machine
// (`.cache/scryfall/sets/`), this checks that, and that the names agree with
// that set's own first printings. Rerun it after `gen:release-dates`; add a
// set to `SETS` when a card names one.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const releasePath = join(root, "src", "cards", "release-date.ts");
const out = join(root, "src", "cards", "original-set.ts");
const setsCache = join(root, ".cache", "scryfall", "sets");

/** Each set a card names: its code, name, and the day Scryfall gives as its
 * release. */
const SETS = [
  { code: "arn", name: "Arabian Nights", released: "1993-12-17" },
  { code: "atq", name: "Antiquities", released: "1994-03-04" },
  { code: "hml", name: "Homelands", released: "1995-10-01" },
];

const text = readFileSync(releasePath, "utf8");
/** The names `release-date.ts` lists under one day. */
function namesOn(day) {
  const at = text.indexOf(`${JSON.stringify(day)}: [`);
  if (at < 0) throw new Error(`release-date.ts lists nothing first printed on ${day}`);
  const open = text.indexOf("[", at);
  return JSON.parse(text.slice(open, text.indexOf("]", open) + 1));
}

const allSets = join(setsCache, "sets.json");
const known = existsSync(allSets) ? JSON.parse(readFileSync(allSets, "utf8")) : null;
const lines = [];
for (const set of SETS) {
  const names = namesOn(set.released).sort((a, b) => a.localeCompare(b));
  if (known !== null) {
    const same = known.filter((s) => s.released_at === set.released).map((s) => s.code);
    if (same.length !== 1 || same[0] !== set.code) {
      throw new Error(`${set.released} is the release day of ${same.join(", ") || "no set"}, not ${set.code} alone`);
    }
    const own = join(setsCache, `${set.code}.json`);
    if (existsSync(own)) {
      // That cache is the set's Commander-legal first printings only.
      const legal = new Set(JSON.parse(readFileSync(own, "utf8")).map((c) => c.name));
      const missing = [...legal].filter((name) => !names.includes(name));
      if (missing.length > 0) throw new Error(`${set.code}: release-date.ts lacks ${missing.join(", ")}`);
      const extra = names.filter((name) => !legal.has(name));
      if (extra.length > 0) console.log(`${set.code}: not Commander-legal, kept: ${extra.join(", ")}`);
    }
  }
  console.log(`${set.code} (${set.name}): ${names.length} names`);
  lines.push(`  /** ${set.name}, released ${set.released}. */`);
  lines.push(`  ${set.code}: ${JSON.stringify(names)},`);
}

const source = `/**
 * The names first printed in each set a card's rules text names: "a name
 * originally printed in the Homelands expansion" (Apocalypse Chime). A
 * reprint keeps its original set (the City in a Bottle ruling). **Generated**
 * — run \`npm run gen:original-sets -w engine\`; do not edit by hand. Read off
 * \`release-date.ts\` by each set's release day.
 */

export type OriginalSet = ${SETS.map((s) => JSON.stringify(s.code)).join(" | ")};

/** Each set's name as rules text gives it ("the Homelands expansion"). */
export const ORIGINAL_SET_NAMES: Readonly<Record<OriginalSet, string>> = {
${SETS.map((s) => `  ${s.code}: ${JSON.stringify(s.name)},`).join("\n")}
};

export const ORIGINALLY_PRINTED_IN: Readonly<Record<OriginalSet, readonly string[]>> = {
${lines.join("\n")}
};

const bySet = new Map<OriginalSet, ReadonlySet<string>>();

/** Whether \`cardName\` was first printed in \`set\`. */
export function originallyPrintedIn(cardName: string, set: OriginalSet): boolean {
  let names = bySet.get(set);
  if (names === undefined) bySet.set(set, (names = new Set(ORIGINALLY_PRINTED_IN[set])));
  return names.has(cardName);
}
`;
writeFileSync(out, source);
console.log(`wrote ${out}`);
