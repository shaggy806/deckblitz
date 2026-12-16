/**
 * What a combo of ours standing ready is worth to the evaluation.
 *
 * The line search (`combo-lines.ts`) plays a combo out once it can win this
 * turn. Until then nothing knew a piece from any other card of its cost: with
 * Twinflame and Dualcaster Mage in hand and one land to go, the bot cast the
 * Mage for its body the turn before the two would have won (2026-12-16), and
 * a piece on the battlefield was attacked with and blocked with like any
 * other.
 *
 * So the seat deciding hands its evaluation the decisive combos it has every
 * piece of ({@link withOwnCombos}), and a position is worth {@link ASSEMBLED}
 * by the share of one that is **in place**, squared: a permanent on our
 * battlefield, a spell in our hand, whatever zone Spellbook says it starts
 * from. The last piece cast is most of it, a piece given up all of it. A
 * combo whose spells our mana is still far from loses {@link FAR_OFF} for
 * each mana past the next two turns', so they aren't held all game. Only the
 * best of them counts, and only a seat's own: which cards finish which is read
 * off its decklist, which is its player's to know.
 */

import type { CardRegistry } from "../cards.js";
import { manaSourceColors } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** A piece: the names it goes by, and the zones it does its part from. */
export interface ComboPiece {
  readonly names: readonly string[];
  readonly zones: ReadonlySet<string>;
}

/** The points of a combo with every piece in place: five or six cards, over
 * any one permanent and well under a player put out. */
const ASSEMBLED = 12;
/** Lost, as a share, for each mana its spells in hand cost together past what
 * we make and {@link SOON} more. */
const FAR_OFF = 0.25;
const SOON = 2;

let own: { readonly player: PlayerId; readonly combos: readonly (readonly ComboPiece[])[] } | null = null;

/** Run `decide` with `player`'s evaluation counting `combos`, each the pieces
 * of one it has everything for. The outermost stands: a decision inside its
 * rollouts is the same seat's. */
export function withOwnCombos<T>(player: PlayerId, combos: readonly (readonly ComboPiece[])[], decide: () => T): T {
  if (own !== null || combos.length === 0) return decide();
  own = { player, combos };
  try {
    return decide();
  } finally {
    own = null;
  }
}

/** The points `player`'s nearest combo is worth on `state`: 0 but for the
 * seat deciding, and for a combo with a piece gone. */
export function comboWorth(state: GameState, registry: CardRegistry, player: PlayerId): number {
  if (own === null || own.player !== player) return 0;
  const zones = state.zones.perPlayer[player];
  if (zones === undefined) return 0;
  const at = new Map<string, string>();
  const put = (ids: readonly string[], zone: string, ours: "controller" | "owner"): void => {
    for (const id of ids) {
      const object = state.objects[id as keyof typeof state.objects];
      if (object === undefined || object.isToken || object[ours] !== player) continue;
      // The battlefield is read last, and stands over a copy elsewhere.
      at.set(object.cardName, zone);
    }
  };
  put(zones.graveyard, "graveyard", "owner");
  put(state.zones.shared.exile, "exile", "owner");
  put(state.zones.shared.command, "command", "owner");
  put(zones.hand, "hand", "owner");
  put(state.zones.shared.battlefield, "battlefield", "controller");
  let best = 0;
  let mana: number | null = null;
  for (const pieces of own.combos) {
    let inPlace = 0;
    let cost = 0;
    for (const piece of pieces) {
      const where = piece.names.map((name) => at.get(name)).filter((zone): zone is string => zone !== undefined);
      if (where.includes("hand")) {
        const name = piece.names.find((n) => at.get(n) === "hand" && registry.has(n));
        if (name !== undefined) cost += manaValue(parseManaCost(registry.get(name).manaCost));
      }
      if (where.some((zone) => piece.zones.has(zone))) inPlace += 1;
      // In hand or the command zone it can still be cast; anywhere else it
      // doesn't start from, it is gone.
      else if (!where.includes("hand") && !where.includes("command")) {
        inPlace = -1;
        break;
      }
    }
    if (inPlace <= 0) continue;
    mana ??= manaSourceColors(state, registry, player).length;
    const reach = Math.max(0, 1 - FAR_OFF * Math.max(0, cost - mana - SOON));
    best = Math.max(best, ASSEMBLED * reach * (inPlace / pieces.length) ** 2);
  }
  return best;
}
