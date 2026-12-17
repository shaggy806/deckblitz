// What a creature's next attack puts onto the battlefield from our hand
// (Kaalia of the Vast's Angel, Demon or Dragon). A rollout ends with the turn,
// so Kaalia cast this turn was a 2/2 for four: Terminate went at a 1/5 with
// Sephara and Razaketh in hand, where casting her was worth 24 points played
// on (docs/bot-misplays.md, 2026-12-16).

import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards/card-registry.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** The share of the creature it would bring that the attack to come is worth:
 * it has to live a round, and to attack. */
const SHARE = 0.5;

const memo = new WeakMap<CardDefinition, CardFilter | null>();

/** The cards of our hand `def` puts onto the battlefield as it attacks. */
function bringsOnAttack(def: CardDefinition): CardFilter | null {
  let known = memo.get(def);
  if (known === undefined) {
    known = null;
    for (const t of def.triggered ?? []) {
      const trigger = t.trigger as { readonly on: string; readonly who?: unknown };
      const e = t.effect as { readonly kind?: unknown; readonly zone?: unknown; readonly destination?: unknown; readonly filter?: CardFilter } | null;
      if (trigger.on !== "attacks" || trigger.who !== "self" || e === null) continue;
      if (e.kind === "look-and-choose" && e.zone === "hand" && e.destination === "battlefield" && e.filter !== undefined) known = e.filter;
    }
    memo.set(def, known);
  }
  return known;
}

/** What the next attack of a creature of `def` is worth for the best creature
 * of `player`'s hand it brings, in the evaluation's points: the body's and its
 * mana value's. */
export function broughtByAttack(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  def: CardDefinition,
  weights: { readonly body: number; readonly stat: number; readonly mana: number },
): number {
  const filter = bringsOnAttack(def);
  if (filter === null) return 0;
  let best = 0;
  for (const id of state.zones.perPlayer[player].hand) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const card = registry.get(name);
    if (!card.types.includes("creature") || !matchesFilter(state, registry, id, filter, { you: player })) continue;
    const worth =
      weights.body + weights.stat * ((card.power ?? 0) + (card.toughness ?? 0)) + weights.mana * manaValue(parseManaCost(card.manaCost));
    best = Math.max(best, worth);
  }
  return SHARE * best;
}
