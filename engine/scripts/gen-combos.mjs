// Regenerates `src/bot/combos.generated.ts` — the combos the bots' own decks
// hold, from Commander Spellbook (https://commanderspellbook.com), for the
// combo-line search (`src/bot/combo-lines.ts`, docs/plans/combo-lines.md).
//
//   npm run gen:combos -w engine -- --from <variants.json.gz | variants.json>
//   npm run gen:combos -w engine -- --online      (downloads the export first)
//
// **Source.** Commander Spellbook's bulk export
// (https://json.commanderspellbook.com/variants.json.gz, ~33 MB gzipped and
// over 512 MB unpacked: too big for one `JSON.parse`, so it is streamed and
// split element by element). Their API asks bulk readers to use that file
// rather than page through the API, and asks for credit and a link back.
// Their code is MIT; the data carries no stated licence (2026-11-28), so only
// the few hundred combos the bots' decks hold are kept, with Spellbook's id so
// each can be looked up there.
//
// **What's kept.** A variant Spellbook marks working (`status` "OK") and
// legal in Commander, needing no template ("a sac outlet") — a template has
// no card to look for — and every card of which is in one of the decks a bot
// is dealt: the starter and upgraded precons, the strong decks, and the
// tooling precons the watched games use (`data/tooling-precons.json`). For
// each: its cards with the zones Spellbook says each starts in, what it
// produces (Spellbook's feature names), and its popularity. Steps and
// prerequisites are free text, and the search plays the line out instead of
// reading them.

import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";

import { pieceNames } from "../dist/bot/combo-lines.js";
import { POOL_CARDS } from "../dist/cards/generated.js";
import { BRACKET2_PLAYER_DECKS, STARTER_DECKS, STRONG_DECKS } from "../dist/sample-decks.js";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "src", "bot", "combos.generated.ts");
const tableOut = join(here, "..", "data", "spellbook-combos.json");
const EXPORT_URL = "https://json.commanderspellbook.com/variants.json.gz";

const args = process.argv.slice(2);
let from = args.includes("--from") ? args[args.indexOf("--from") + 1] : null;
if (from === null && !args.includes("--online")) {
  console.error("gen-combos: pass --from <variants.json.gz> or --online");
  process.exit(1);
}
if (from === null) {
  const dir = join(tmpdir(), "spellbook-export");
  mkdirSync(dir, { recursive: true });
  from = join(dir, "variants.json.gz");
  const response = await fetch(EXPORT_URL, { headers: { "User-Agent": "combo-table-generator/1.0" } });
  if (!response.ok) throw new Error(`gen-combos: ${EXPORT_URL} answered ${response.status}`);
  writeFileSync(from, Buffer.from(await response.arrayBuffer()));
  console.log(`downloaded ${EXPORT_URL} to ${from}`);
}
if (!existsSync(from)) throw new Error(`gen-combos: no file at ${from}`);

// Every deck a bot is dealt, as the set of its card names.
const decks = [...STARTER_DECKS, ...STRONG_DECKS, ...BRACKET2_PLAYER_DECKS].map((d) => ({ name: d.name, cards: [...d.commanders, ...d.cards] }));
const tooling = JSON.parse(readFileSync(join(here, "..", "data", "tooling-precons.json"), "utf8"));
for (const d of tooling) decks.push({ name: d.name, cards: [...d.commanders, ...d.cards] });
const deckSets = decks.map((d) => new Set(d.cards));
const inDeck = (set, name) => pieceNames(name).some((known) => set.has(known));
const pool = new Set(POOL_CARDS.map((d) => d.name));

// The whole table, for any deck a player brings (`data/spellbook-combos.json`,
// read by the room hosts and handed to the bots: `ComboTable`): every combo
// all of whose cards the pool has, compact — a name list, and each combo as
// its popularity, whether it is decisive (1 or 0), then a card's index and
// starting zones per card (a card used twice appears twice).
const tableNames = [];
const tableIndex = new Map();
const nameId = (name) => {
  let id = tableIndex.get(name);
  if (id === undefined) {
    id = tableNames.length;
    tableNames.push(name);
    tableIndex.set(name, id);
  }
  return id;
};
const tableRows = [];
// Whether a combo wins: Spellbook's features say so (combo-lines.ts's
// `DECISIVE`, the same pattern): a win, a loss for the opponents, infinite
// damage, life loss, mill or hasty attackers. Infinite mana or enters
// alone isn't — it needs something more to finish with.
const DECISIVE = /^(near-)?infinite(ly)? (damage(?! to creatures)|lifeloss(?! for all)|life loss(?! for all)|combat damage|mill|power|powerful|creature tokens with haste|copies .*with haste|[a-z -]*tokens with haste)|win the game|(target|each) opponents? loses? the game/i;

/**
 * Each element of the export's `variants` array, in order, as its JSON text:
 * the stream is scanned character by character, tracking strings and depth,
 * so no more than one variant is ever held at once.
 */
async function* variants(path) {
  let stream = createReadStream(path);
  if (path.endsWith(".gz")) stream = stream.pipe(createGunzip());
  stream.setEncoding("utf8");
  let prefix = "";
  let inArray = false;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let current = "";
  let finished = false;
  for await (const chunk of stream) {
    if (finished) break;
    if (!inArray) {
      prefix += chunk;
      const at = prefix.search(/"variants"\s*:\s*\[/);
      if (at < 0) {
        prefix = prefix.slice(-64);
        continue;
      }
      inArray = true;
      const rest = prefix.slice(prefix.indexOf("[", at) + 1);
      prefix = "";
      yield* scan(rest);
      continue;
    }
    yield* scan(chunk);
  }
  function* scan(text) {
    for (let k = 0; k < text.length; k += 1) {
      const c = text[k];
      if (depth === 0) {
        if (c === "{") {
          depth = 1;
          current = "{";
        } else if (c === "]") {
          finished = true;
          return;
        }
        continue;
      }
      current += c;
      if (inString) {
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') inString = true;
      else if (c === "{" || c === "[") depth += 1;
      else if (c === "}" || c === "]") {
        depth -= 1;
        if (depth === 0) {
          yield current;
          current = "";
        }
      }
    }
  }
}

const kept = [];
let seen = 0;
for await (const text of variants(from)) {
  seen += 1;
  const v = JSON.parse(text);
  if (v.status !== "OK" || v.legalities?.commander !== true || (v.requires ?? []).length > 0) continue;
  const names = v.uses.map((u) => u.card.name);
  if (names.every((n) => inDeck(pool, n))) {
    const row = [v.popularity ?? 0, v.produces.some((p) => DECISIVE.test(p.feature.name)) ? 1 : 0];
    for (const u of v.uses) {
      for (let q = 0; q < Math.max(1, u.quantity ?? 1); q += 1) row.push(nameId(u.card.name), (u.zoneLocations ?? []).join(""));
    }
    tableRows.push(row);
  }
  const holders = deckSets.filter((set) => names.every((n) => inDeck(set, n)));
  if (holders.length === 0) continue;
  kept.push({
    id: v.id,
    cards: v.uses.map((u) => ({
      name: u.card.name,
      zones: (u.zoneLocations ?? []).join(""),
      ...(u.quantity > 1 ? { quantity: u.quantity } : {}),
      ...(u.mustBeCommander ? { commander: true } : {}),
    })),
    produces: v.produces.map((p) => p.feature.name),
    popularity: v.popularity ?? 0,
  });
}
kept.sort((a, b) => b.popularity - a.popularity || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

const lines = [
  "/**",
  " * The combos the bots' own decks hold, from Commander Spellbook",
  " * (https://commanderspellbook.com — thanks to its editors), most popular",
  " * first. **Generated** — run `npm run gen:combos -w engine -- --online`; do",
  " * not edit by hand. Read by `combo-lines.ts`.",
  " *",
  " * `zones` is where Spellbook says each card starts: B battlefield, H hand,",
  " * G graveyard, L library, E exile, C command zone (any one of them).",
  " */",
  "",
  'import type { SpellbookCombo } from "./combo-lines.js";',
  "",
  "export const SPELLBOOK_COMBOS: readonly SpellbookCombo[] = [",
  ...kept.map((c) => `  ${JSON.stringify(c)},`),
  "];",
  "",
];
writeFileSync(out, lines.join("\n"));
console.log(`${seen} variants read, ${kept.length} kept (every card in one of ${decks.length} bot decks) → ${out}`);

tableRows.sort((a, b) => b[0] - a[0]);
const table = {
  source: "Commander Spellbook, https://commanderspellbook.com (generated by engine/scripts/gen-combos.mjs)",
  names: tableNames,
  combos: tableRows,
};
writeFileSync(tableOut, `${JSON.stringify(table)}\n`);
console.log(`${tableRows.length} combos with every card in the pool → ${tableOut}`);
