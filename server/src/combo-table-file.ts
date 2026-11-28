/**
 * Node's source for `combo-table.ts`: the engine's checked-in
 * `data/spellbook-combos.json` (`npm run gen:combos -w engine`), read the
 * first time a bot asks — about 4 MB, parsed in a fraction of a second. A
 * checkout without it (the file is missing or unreadable) gives no table, and
 * the bots fall back on their own decks' combos.
 */

import { readFileSync } from "node:fs";
import type { ComboTable } from "engine/local";
import { provideComboTable } from "./combo-table.js";

const TABLE_FILE = new URL("../../engine/data/spellbook-combos.json", import.meta.url);

/** Have this thread's bots read the table from disk when they first need it. */
export function provideComboTableFromDisk(): void {
  provideComboTable(() => {
    try {
      return JSON.parse(readFileSync(TABLE_FILE, "utf8")) as ComboTable;
    } catch (error) {
      console.warn(`combo table not loaded (${String(error)}): bots know their own decks' combos only`);
      return null;
    }
  });
}
