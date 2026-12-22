/**
 * What of a permanent has something to run on as the board stands. A
 * permanent's rates (`features.ts`: the cards it draws, the tokens it makes,
 * what it pays) are read off its printed abilities, as though each could
 * always be used: with no creature card in any graveyard, Feldon of the Third
 * Path counted for a token a round, and was cast on two lands and a Signet
 * ahead of what would have found the third (Z79GU-1 turn 12, 2026-12-22); and
 * Industrial Advancement for a creature a round with none to sacrifice to it.
 * Nor does a permanent have every ability it prints: both halves of a Siege
 * counted though one was chosen, and a Class's levels before they were bought.
 */

import type { ActivatedAbility, TriggeredAbility } from "../abilities.js";
import type { StaticCondition } from "../cards/define.js";
import type { CardDefinition, CardRegistry } from "../cards.js";
import { staticConditionMet } from "../characteristics.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
import type { TargetSpec } from "../target.js";

type GraveyardTarget = Extract<TargetSpec, { readonly kind: "card-in-graveyard" }>;
type Ability = TriggeredAbility | ActivatedAbility;

/** What an ability can do nothing without. */
interface Needs {
  /** The graveyards it must find a target in. */
  readonly cards: readonly GraveyardTarget[];
  /** What it must sacrifice: its cost, or a trigger that is nothing but "you
   * may sacrifice a creature. If you do, …". */
  readonly fodder: CardFilter | null;
  /** Which of the printed abilities the permanent has: the half of a Siege
   * chosen as it entered, a Class's level. */
  readonly having: StaticCondition | null;
}

const needsByAbility = new WeakMap<Ability, Needs>();

function needsOf(ability: Ability): Needs {
  let known = needsByAbility.get(ability);
  if (known !== undefined) return known;
  let fodder: CardFilter | null = null;
  let having: StaticCondition | null = null;
  if ("cost" in ability) {
    const paid = ability.cost.sacrifice;
    if (typeof paid === "object" && "filter" in paid) fodder = paid.filter;
  } else {
    const { condition, effect } = ability;
    if (effect?.kind === "each-player-may" && effect.who === "you" && effect.options?.length === 1) {
      const [only] = effect.options;
      if (only !== undefined && "sacrifice" in only && only.sacrifice !== undefined) fodder = only.sacrifice;
    }
    if (condition?.kind === "chosen-on-enter" || condition?.kind === "class-level") having = condition;
  }
  known = {
    cards: ability.targets.filter((t): t is GraveyardTarget => typeof t === "object" && t.kind === "card-in-graveyard"),
    fodder,
    having,
  };
  needsByAbility.set(ability, known);
  return known;
}

/** Whether a card `spec` may target is in a graveyard. What only the moment
 * knows (the {X} paid, what died this turn, whose graveyard a trigger names)
 * is taken to be there. */
function graveyardHas(state: GameState, registry: CardRegistry, you: PlayerId, spec: GraveyardTarget): boolean {
  const { whose = "any", filter } = spec;
  if (whose !== "any" && whose !== "you" && whose !== "opponent") return true;
  if (/"x"|ThisTurn|"amount"/.test(JSON.stringify(filter ?? null))) return true;
  return state.turnOrder.some(
    (owner) =>
      (whose === "any" || (owner === you) === (whose === "you")) &&
      state.zones.perPlayer[owner].graveyard.some((id) => filter === undefined || matchesFilter(state, registry, id, filter, { you })),
  );
}

const ableByDef = new WeakMap<CardDefinition, Map<string, CardDefinition> | null>();

/**
 * `def`, the definition of the permanent `id`, without the abilities it
 * doesn't have and those with nothing to run on: no card in a graveyard for
 * one that must target one, nothing on its controller's side for one that
 * must sacrifice. The same
 * definition each time for the same abilities left out, so what is worked out
 * for a definition is worked out once.
 */
export function ableNow(state: GameState, registry: CardRegistry, id: ObjectId, def: CardDefinition): CardDefinition {
  const abilities: readonly Ability[] = [...def.triggered, ...def.activated];
  let known = ableByDef.get(def);
  if (known === undefined) {
    const needy = abilities.map(needsOf).some(({ cards, fodder, having }) => cards.length > 0 || fodder !== null || having !== null);
    known = needy ? new Map() : null;
    ableByDef.set(def, known);
  }
  const object: GameObject | undefined = state.objects[id];
  if (known === null || object === undefined) return def;
  const you = object.controller;
  const able = (ability: Ability): boolean => {
    const { cards, fodder, having } = needsOf(ability);
    if (having !== null && !staticConditionMet(state, registry, object, having, { includeSelf: true })) return false;
    if (!cards.every((spec) => graveyardHas(state, registry, you, spec))) return false;
    return (
      fodder === null ||
      state.zones.shared.battlefield.some(
        (other) => state.objects[other]?.controller === you && matchesFilter(state, registry, other, fodder, { you, source: id }),
      )
    );
  };
  const key = abilities.map((a) => (able(a) ? "1" : "0")).join("");
  if (!key.includes("0")) return def;
  let less = known.get(key);
  if (less === undefined) {
    less = { ...def, triggered: def.triggered.filter(able), activated: def.activated.filter(able) };
    known.set(key, less);
  }
  return less;
}
