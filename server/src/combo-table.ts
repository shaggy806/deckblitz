/**
 * Commander Spellbook's combos for any deck (`ComboTable`,
 * `engine/data/spellbook-combos.json`), for every bot on this thread: a bot
 * takes out its own deck's (`EvalBotOptions.comboTable`), so a deck a player
 * imported plays its combos once the player hands the seat to a bot ("Let a
 * bot play for me") or a room seats a bot with it.
 *
 * Like `card-registry.ts`, the room code here runs in Node and in a browser's
 * room worker, so it reads the table from whichever host provided it: Node's
 * shards read the file from disk the first time a bot asks
 * (`combo-table-file.ts`), a browser's worker fetches it
 * (`client/src/local/room-worker.ts`). Until then the getter answers `null`,
 * and a bot knows the combos of the bots' own decks alone.
 */

import type { ComboTable } from "engine/local";

let table: ComboTable | null = null;
let load: (() => ComboTable | null) | null = null;

/** This thread's table, or how to load it the first time it's asked for. */
export function provideComboTable(source: ComboTable | (() => ComboTable | null)): void {
  if (typeof source === "function") {
    table = null;
    load = source;
  } else {
    table = source;
    load = null;
  }
}

/** This thread's table, `null` while there is none. */
export function comboTable(): ComboTable | null {
  if (table === null && load !== null) {
    const loader = load;
    load = null;
    table = loader();
  }
  return table;
}
