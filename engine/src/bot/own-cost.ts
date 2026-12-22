/**
 * What a card takes off its own cost on the board as it is ("This spell costs
 * {1} less to cast for each creature on the battlefield"), as far as a bot can
 * count it from outside a cast.
 *
 * Read at its printed nine mana, Blasphemous Act was out of reach on five
 * lands with eight creatures out, where it costs {R}, and was the card
 * discarded (a person's turn played by the bot, NT8LV-1, 2026-12-17). Totals
 * since 2026-12-22, for Ghalta, Primal Hunger ("where X is the total power of
 * creatures you control") and nineteen others.
 */

import { countValue, staticConditionMet } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import { aggregateMatches, aggregateOver } from "../filter.js";
import type { AggregateSpec, CardFilter } from "../filter.js";
import { parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** A reduction this can count from the board: a number, how many of something
 * there are, or a total over them. One read off the spell's targets or its own
 * choices isn't known until it is cast. */
function readsTheBoard(amount: unknown): amount is number | { readonly countOf: CardFilter } | AggregateSpec {
  return (
    typeof amount === "number" ||
    (typeof amount === "object" && amount !== null && ("countOf" in amount || ("aggregate" in amount && !("forTarget" in amount))))
  );
}

/** The generic mana the card `id` takes off its own cost for `player`, at most
 * what its cost has with `added` on top (a commander's {2} for each cast:
 * what a card takes off comes off that too, rule 601.2f). */
export function takenOffItself(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  def: CardDefinition,
  id: ObjectId,
  added = 0,
): number {
  const own = def.selfCostReduction;
  const source = state.objects[id];
  if (own === null || own === undefined || source === undefined) return 0;
  let off = 0;
  for (const each of Array.isArray(own) ? own : [own]) {
    const by = each.reduceGeneric;
    if (by === undefined || each.thisWay !== undefined || !readsTheBoard(by)) continue;
    if (each.condition !== undefined && !staticConditionMet(state, registry, source, each.condition)) continue;
    off +=
      typeof by === "number"
        ? by
        : "aggregate" in by
          ? aggregateOver(state, registry, aggregateMatches(state, registry, by, player, { source: id }), by)
          : countValue(by, state, registry, player, id);
  }
  return Math.min(Math.max(0, off), parseManaCost(def.manaCost).generic + added);
}
