// The whole Commander Spellbook table (`data/spellbook-combos.json`), as a live
// room hands it to its bots (`server/src/combo-table.ts`): a seat takes its own
// deck's combos out of it. Without it a bot knows the bots' own decks' combos
// alone, and a tool that seats other decks (an EDHREC average one, a player's)
// watches them play without theirs.
//
//   new EvalBotController(seat, registry, { comboTable, ...options })
import { readFileSync } from "node:fs";

let table;

export const comboTable = () =>
  (table ??= JSON.parse(readFileSync(new URL("../data/spellbook-combos.json", import.meta.url), "utf8")));
