// The whole Commander Spellbook table (`data/spellbook-combos.json`), as a live
// room hands it to its bots (`server/src/combo-table.ts`): a seat takes its own
// deck's combos out of it. Without it a bot knows the bots' own decks' combos
// alone, and a tool that seats other decks (an EDHREC average one, a player's)
// watches them play without theirs.
//
// `seatBot` is how a tool seats one: ten of them didn't pass the table, so what
// they said about people's own decks was said of another bot (2026-12-23).
import { readFileSync } from "node:fs";

let table;

export const comboTable = () =>
  (table ??= JSON.parse(readFileSync(new URL("../data/spellbook-combos.json", import.meta.url), "utf8")));

/** A v2 bot seated as a live room seats it: the whole combo table, and the
 * defaults but for `options` (a clock from `bot-clock.mjs`, a setting to try).
 * `E` is the build it comes from, or `{ EvalBotController }`; one from before
 * the table leaves it unread. */
export const seatBot = (E, seat, registry, options = {}) => new E.EvalBotController(seat, registry, { comboTable, ...options });
