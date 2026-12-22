/**
 * Planechase's cards (rules 311, 312, 901 — `docs/plans/planechase.md`):
 * the planes and phenomena a Planechase game's communal planar deck is made
 * of, and the object the planar die's inherent ability rides on.
 *
 * No deck holds one, and none is ever on the battlefield: a plane or
 * phenomenon is in the planar deck, or face up in the command zone, where
 * its abilities work (901.7). The Oracle snapshot leaves them out, so each
 * `text` is copied from `data/oracle/planes.json` (Scryfall's Oracle text)
 * and `test/planes.test.ts` pins it there. Registered beside the pool, as the
 * dungeons are (`registry-from.ts`).
 *
 * A plane's chaos ability ("Whenever chaos ensues", 311.7) is the
 * `chaos-ensues` trigger event; "when you planeswalk to / away from this" and
 * a phenomenon's "when you encounter this" (312.5 — moving it off the planar
 * deck and turning it face up, which is planeswalking to it, 701.31d) are
 * `planeswalks-to` and `planeswalks-away-from` of `who: "self"`. A
 * phenomenon's "(Then planeswalk away from this phenomenon.)" is reminder
 * text for rule 312.7, a state-based action, and nothing a definition says.
 */
import { defineCard } from "./define.js";
import type { CardDefinition } from "./define.js";
import { PLANE_DEFINITIONS } from "./generated-planes.js";
import { PLAYTEST_PLANE_NAMES } from "./playtest-planes.js";
import { createRng, shuffle } from "../primitives.js";

/** The registry name of the object the inherent "planeswalking ability"
 * rides on (rule 901.8): "Whenever you roll the Planeswalker symbol on the
 * planar die, planeswalk." It has no source, and is controlled by the player
 * whose roll made it trigger (an exception to rule 113.8): `Game` keeps its
 * object's controller the roller's as each roll is made. */
export const PLANAR_DIE_CARD = "Planar Die";

const PLANESWALKING_TEXT = "Whenever you roll the Planeswalker symbol on the planar die, planeswalk.";

const PLANAR_DIE_DEFINITION = defineCard({
  name: PLANAR_DIE_CARD,
  colors: [],
  types: [],
  text: PLANESWALKING_TEXT,
  triggered: [
    {
      trigger: { on: "event", event: "rolls-planeswalker", who: "you" },
      targets: [],
      effect: { kind: "planeswalk" },
      resolve: null,
      text: PLANESWALKING_TEXT,
    },
  ],
});

/** The planes and phenomena the engine plays: one file each under
 * `cards/planes/`, collected by `gen:cards` into `generated-planes.ts`. */
export { PLANE_DEFINITIONS };

/** Every plane and phenomenon the engine plays, by name: what a Planechase
 * game's planar deck is made of when its host names none
 * (`GameConfig.planechase`). */
export { PLANE_NAMES } from "./generated-plane-names.js";

/** The planes and phenomena of the Unknown Event playtest cards, by name:
 * legal in no format, so a room asks for them apart. */
const PLAYTEST_PLANES: ReadonlySet<string> = new Set(PLAYTEST_PLANE_NAMES);

/**
 * The communal planar deck a room deals (rule 901.15a): every plane the
 * engine plays, and as many phenomena as `players` may have in it (twice
 * their number), drawn with `seed` so each device dealing the same game has
 * the same ones. Without the playtest cards unless `playtest`. In no order:
 * the game shuffles it.
 */
export function communalPlanarDeck(players: number, seed: number, options: { readonly playtest?: boolean } = {}): string[] {
  const offered = PLANE_DEFINITIONS.filter((d) => options.playtest === true || !PLAYTEST_PLANES.has(d.name));
  const planes = offered.filter((d) => !isPhenomenon(d)).map((d) => d.name);
  const phenomena = shuffle(offered.filter(isPhenomenon).map((d) => d.name), createRng(seed));
  return [...planes, ...phenomena.slice(0, 2 * players)];
}

/** The engine's Planechase definitions to register: the planes and
 * phenomena, and the planar die's ability object. */
export const PLANECHASE_DEFINITIONS: readonly CardDefinition[] = [...PLANE_DEFINITIONS, PLANAR_DIE_DEFINITION];

/** Whether `definition` is a phenomenon (rule 312). */
export function isPhenomenon(definition: CardDefinition): boolean {
  return definition.types.includes("phenomenon");
}

/**
 * What's wrong with `names` as a communal planar deck for `players` players
 * (rule 901.15a): at least forty cards or ten times the number of players,
 * whichever is smaller; each a different English name; no more phenomena
 * than twice the number of players; every one a plane or phenomenon the
 * engine plays. Empty when it's legal. The engine plays any deck it's given
 * that names real planes — a test board needs no forty — and a room host asks
 * this before offering a Planechase game.
 */
export function planarDeckProblems(names: readonly string[], players: number): string[] {
  const problems: string[] = [];
  const byName = new Map(PLANE_DEFINITIONS.map((d) => [d.name, d]));
  const minimum = Math.min(40, 10 * players);
  if (names.length < minimum) problems.push(`a planar deck for ${players} players needs at least ${minimum} cards, not ${names.length}`);
  if (new Set(names).size !== names.length) problems.push("each card in a planar deck must have a different name");
  const unknown = names.filter((n) => !byName.has(n));
  if (unknown.length > 0) problems.push(`not a plane or phenomenon the engine plays: ${unknown.join(", ")}`);
  const phenomena = names.filter((n) => {
    const d = byName.get(n);
    return d !== undefined && isPhenomenon(d);
  }).length;
  if (phenomena > 2 * players) problems.push(`a planar deck for ${players} players may hold at most ${2 * players} phenomena, not ${phenomena}`);
  return problems;
}
