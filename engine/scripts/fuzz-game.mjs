// The game a fuzzer seed is, for the worker that plays it and for `--log`,
// which plays the last one again: the two made it each their own way, and with
// any of the switches below set the log was of another game (2026-12-23).
// `MTG_REPLICA` isn't here: it drives the game as a room does (`replica-check.mjs`).
import { existsSync, readFileSync } from "node:fs";

import { Game, PHENOMENON_NAMES, PLANE_NAMES, createRng } from "../dist/index.js";

// MTG_ORDER_TRIGGERS=1 has every seat order its own simultaneous triggers, so
// the `order-triggers` decision is fuzzed too (off, the engine orders them and
// nobody is asked). Changes every seed's trajectory, so it's opt-in.
const orderTriggers = Boolean(process.env.MTG_ORDER_TRIGGERS);
// MTG_PLANECHASE=1: every game a Planechase game (rule 901), its communal planar
// deck every plane the engine plays (`docs/plans/planechase.md`). A file's name
// instead of 1: the planes it lists, one a line (`verify`'s new ones), and
// others, another few each game, where they don't make ten cards and five planes.
const planarFile = process.env.MTG_PLANECHASE && existsSync(process.env.MTG_PLANECHASE) ? process.env.MTG_PLANECHASE : null;
const listed = planarFile === null ? [] : readFileSync(planarFile, "utf8").split(/\r?\n/).filter(Boolean);
function planechaseOf(seed) {
  if (!process.env.MTG_PLANECHASE) return {};
  if (planarFile === null) return { planechase: {} };
  const rng = createRng(seed * 104729);
  const deck = new Set(listed);
  const walkable = () => [...deck].filter((name) => !PHENOMENON_NAMES.includes(name)).length;
  while (deck.size < PLANE_NAMES.length && (deck.size < 10 || walkable() < 5)) deck.add(PLANE_NAMES[Math.floor(rng.next() * PLANE_NAMES.length)]);
  return { planechase: { deck: [...deck] } };
}

/** The game of `seed` with `seats`, not begun: `controllers` drive it, or none
 * and the caller does. */
export function fuzzGame(seed, seats, controllers) {
  const game = Game.create({ seed, mulligans: true, ...(controllers === undefined ? {} : { controllers }), decks: seats, ...planechaseOf(seed) });
  if (orderTriggers) for (const { player } of seats) game.setOrdersOwnTriggers(player, true);
  return game;
}
