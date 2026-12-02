// A player's maximum hand size (rule 402.2), read off the state: what
// cleanup discards down to (rule 514.1). `Game` reads it at cleanup, and the
// bots read it to know whether a card they hold would be discarded
// (`controller.ts`'s `discardedIfHeld`), so the one read lives here.

import {
  countValue,
  grantedStatics,
  hasLostAbilities,
  ownStaticsKept,
  staticConditionMet,
  staticTimestamp,
  commandObjectStatics,
  hasCommandStatics,
} from "./characteristics.js";
import type { CardRegistry } from "./cards/card-registry.js";
import type { CountSpec, StaticAbility } from "./cards/define.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { rulesTextName } from "./state.js";
import type { GameObject, GameState } from "./state.js";

/** The static abilities a source of {@link staticSourceIds} has. */
export type StaticsOf = (source: GameObject) => readonly StaticAbility[];

/** What a static scan of the battlefield walks when a rule reaches an
 * emblem's statics too (rule 113.6p): the battlefield, then the emblems'
 * objects. */
export function staticSourceIds(state: GameState): readonly ObjectId[] {
  const battlefield = state.zones.shared.battlefield;
  if (!hasCommandStatics(state)) return battlefield;
  const emblems = state.emblems.flatMap((e) =>
    e.object !== undefined && (state.players[e.owner]?.hasLost !== true || e.expires !== undefined) ? [e.object] : [],
  );
  // And the face-up planes and phenomena (rule 901.7).
  for (const plane of state.planechase?.faceUp ?? []) emblems.push(plane.object);
  return emblems.length === 0 ? battlefield : [...battlefield, ...emblems];
}

/** A source's statics as a reader outside `Game` sees them: its own text
 * (none once its owner or controller has left the game, rule 800.4a), then
 * those granted it, or an emblem's. `Game` passes its own `staticsOfSource`,
 * which also reads a state-based check's eliminations (rule 704.3). */
function staticsOfObject(state: GameState, registry: CardRegistry): StaticsOf {
  return (source) => {
    if (source.kind === "emblem") {
      return commandObjectStatics(state, source.id);
    }
    if (state.players[source.owner]?.hasLost === true || state.players[source.controller]?.hasLost === true) return [];
    const own = ownStaticsKept(source, registry.get(rulesTextName(source)).static);
    const granted = grantedStatics(state, registry, source);
    return granted.length === 0 ? own : [...own, ...granted];
  };
}

/**
 * `player`'s maximum hand size. The rules of the game set it (rule 402.2;
 * `PlayerState.maxHandSize`); changing it is an effect like any other, so
 * the changes apply in timestamp order (rule 613.11), each static ability's
 * timestamp its permanent's (613.7a; a Room's door unlocked later, the
 * unlock's — `staticTimestamp`). "You have no maximum hand size" (Thought
 * Vessel, Reliquary Tower — `noMaxHandSize`, read off the battlefield: a
 * fact about the player, with no object for the layer system to hang it on)
 * makes it `Infinity`; a `maxHandSize` sets it (`set`, less its `minus`
 * count) and/or changes it by `adjust`. So a "your maximum hand size is
 * twenty" newer than a "no maximum" wins, and the other way round (the
 * Twenty-Toed Toad ruling). Never below 0.
 */
export function maxHandSize(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  staticsOf: StaticsOf = staticsOfObject(state, registry),
): number {
  const active = (source: GameObject, ability: StaticAbility): boolean =>
    ability.condition === undefined || staticConditionMet(state, registry, source, ability.condition);
  const changes: { readonly timestamp: number; readonly apply: (size: number) => number }[] = [];
  for (const id of staticSourceIds(state)) {
    const source = state.objects[id];
    if (source === undefined || hasLostAbilities(state, registry, source) || state.players[source.controller]?.hasLost === true) {
      continue;
    }
    for (const ability of staticsOf(source)) {
      if (
        (ability.noMaxHandSize === "each-player" || (ability.noMaxHandSize === true && source.controller === player)) &&
        active(source, ability)
      ) {
        changes.push({ timestamp: staticTimestamp(registry, source, ability), apply: () => Infinity });
      }
      const rule = ability.maxHandSize;
      if (rule === undefined) continue;
      const reaches =
        rule.who === "you"
          ? player === source.controller
          : rule.who === "chosen-player"
            ? player === source.chosenPlayer
            : player !== source.controller;
      if (!reaches || !active(source, ability)) continue;
      changes.push({
        timestamp: staticTimestamp(registry, source, ability),
        apply: (size) => {
          const count = (spec: CountSpec): number => countValue(spec, state, registry, source.controller, source.id);
          const minus = rule.minus === undefined ? 0 : count(rule.minus);
          const set = rule.set === undefined ? undefined : typeof rule.set === "number" ? rule.set : count(rule.set);
          return (set === undefined ? size : set - minus) + (rule.adjust ?? 0);
        },
      });
    }
  }
  // A one-shot's "you have no maximum hand size until your next turn"
  // (Enter the Infinite) or "for the rest of the game" (Praetor's Counsel).
  for (const effect of state.playerEffects ?? []) {
    if (effect.noMaxHandSize?.includes(player) === true) {
      changes.push({ timestamp: effect.timestamp ?? 0, apply: () => Infinity });
    }
    // "Your maximum hand size is reduced by three for the rest of the game"
    // (Inspired Idea).
    const adjust = effect.maxHandSizeAdjust;
    if (adjust !== undefined && effect.owner === player) {
      changes.push({ timestamp: effect.timestamp ?? 0, apply: (size) => size + adjust });
    }
  }
  // One an Aura gave a permanent they control (Nerd Rage): that permanent's
  // "you" is its controller, not the Aura's.
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) continue;
    const granted = grantedStatics(state, registry, object, (a) => a.noMaxHandSize === true);
    if (granted.some((a) => active(object, a))) {
      changes.push({ timestamp: object.timestamp, apply: () => Infinity });
    }
  }
  // A stable sort: one permanent's abilities apply in printed order.
  changes.sort((x, y) => x.timestamp - y.timestamp);
  let size = state.players[player].maxHandSize;
  for (const change of changes) size = change.apply(size);
  return Math.max(0, size);
}
