/**
 * Whether what another player has on the stack asks anything of us.
 *
 * On our own turn, before the main phase's plays, mana goes on an answer or it
 * waits (`HeuristicBotController.holdsManaForMain`). That rule took any spell
 * or activated ability of an opponent's as one to answer, and so let go: Urza,
 * Lord High Artificer spent {5} in his own upkeep twice over Kinnan, Bonder
 * Prodigy's "look at the top five cards", The One Ring and Tezzeret in hand
 * both times, and discarded at cleanup (a game read by eye, 2026-12-22). An
 * ability that finds its controller a creature is nothing our mana answers,
 * but by countering it.
 *
 * So one asks for an answer when it is aimed at us or at something of ours, or
 * takes something from players it isn't aimed at (a sweep, a drain, a
 * discard). One that can't be read counts as asking.
 */

import type { LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards/card-registry.js";
import type { PlayerId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
import { sideOf, stackEffectOf } from "../target-polarity.js";

/** Effect kinds that take from a player or a permanent, or change the game
 * under everyone: what an answer would be for. */
const TAKES: ReadonlySet<string> = new Set([
  "add-counter-all",
  "add-player-counters",
  "bid-life",
  "bottom-of-library",
  "control-player",
  "counter",
  "creatures-damage-controllers",
  "damage",
  "damage-all",
  "damage-by-toughness",
  "damage-distributed",
  "damage-divided",
  "damage-divided-evenly",
  "destroy",
  "destroy-all",
  "detain",
  "discard",
  "discard-card",
  "discard-chosen",
  "discard-hand",
  "distribute-control",
  "each-deals-damage",
  "end-the-turn",
  "exchange-control",
  "exchange-control-all",
  "exchange-life-stat",
  "exchange-life-totals",
  "exile",
  "exile-all",
  "exile-from-zones",
  "exile-graveyard",
  "fight",
  "gain-control",
  "game-is-a-draw",
  "gain-control-all",
  "keep-total-power",
  "lose-game",
  "lose-life",
  "lose-unspent-mana",
  "mill",
  "modify-pt",
  "modify-pt-all",
  "prohibit",
  "put-on-libraries",
  "put-on-library",
  "redistribute-life-totals",
  "restart-game",
  "restrict",
  "return-to-hand",
  "return-to-hand-all",
  "rotate-control",
  "sacrifice",
  "sacrifice-all",
  "sacrifice-all-but",
  "sacrifice-target",
  "set-life-total",
  "shuffle-into-library",
  "skip-next-untap",
  "skip-step",
  "skip-turn",
  "skip-untap-step",
  "tap",
  "tap-all",
  "vote",
  "win-game",
]);

/** Whether any part of `node` takes from someone other than its own
 * controller and what it is aimed at (a target slot: the caller has seen
 * whose those are). */
function takes(node: unknown): boolean {
  if (node === null || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some(takes);
  const { kind, target, who } = node as { readonly kind?: unknown; readonly target?: unknown; readonly who?: unknown };
  if (typeof kind === "string" && TAKES.has(kind)) {
    const own = who === "you" || target === "you" || target === "source";
    if (!own && typeof target !== "number") return true;
  }
  return Object.values(node).some(takes);
}

/** Whether `object`, a spell of our own on the stack, may do something to our
 * own board that an answer of ours would get ahead of: a sweep, a sacrifice.
 * Over any other the turn's mana waits as it does over an ability of ours. A
 * window opened by Sauron's trigger over Omnath's Birds of Paradise spent on
 * Swords to Plowshares the white mana its Rhystic Study needed (a game read by
 * eye, 2026-12-22). */
export function ownSpellSweeps(registry: CardRegistry, object: GameObject): boolean {
  if (!registry.has(object.cardName)) return true;
  const effect = stackEffectOf(registry, object);
  if (effect !== undefined) return takes(effect);
  const def = registry.get(object.cardName);
  return def.types.includes("instant") || def.types.includes("sorcery");
}

/** Whether `object`, another player's spell or ability on the stack, asks
 * `me` for an answer. */
export function asksForAnswer(state: GameState, registry: CardRegistry, object: GameObject, me: PlayerId): boolean {
  if ((object.targets ?? []).some((ref) => ref !== null && ref !== undefined && sideOf(state, ref, me) === "own")) return true;
  // What a delayed or reflexive trigger does isn't on its card's list.
  if (object.delayedTrigger !== undefined || object.reflexiveTrigger !== undefined || !registry.has(object.cardName)) return true;
  const effect = stackEffectOf(registry, object);
  if (effect !== undefined) return takes(effect);
  // A permanent spell only enters; a modal spell's modes aren't read here.
  const def = registry.get(object.cardName);
  return object.kind !== "card" || def.types.includes("instant") || def.types.includes("sorcery");
}

/** Whether `offer` can be aimed at something another player has on the stack:
 * a counterspell, a Stifle, a copy of it. */
export function aimsAtTheirStack(state: GameState, offer: LegalAction, me: PlayerId): boolean {
  if (offer.kind !== "cast-spell" && offer.kind !== "activate-ability") return false;
  const slots = [...offer.targetOptions, ...((offer.kind === "cast-spell" && offer.castModal?.modes.flatMap((mode) => mode.targetOptions)) || [])];
  return slots.some((options) =>
    options.some((ref) => {
      const object = ref.kind === "object" ? state.objects[ref.object] : undefined;
      return object?.zone === "stack" && object.controller !== me;
    }),
  );
}
