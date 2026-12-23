/**
 * Which permanents the end step of the turn under way takes, whatever is
 * done with them first: a creature that is worth what it does this turn and
 * nothing after it.
 *
 * Three ways a card says it, and the bots read all three:
 *
 * - the per-object flags a token is made with (`sacrificeAtEndStep`,
 *   `exileAtEndStep`: Kiki-Jiki's copy, mobilize's Warriors, blitz, encore);
 * - its own "At the beginning of the end step, sacrifice this" (Ball
 *   Lightning, Rite of the Raging Storm's Lightning Rager);
 * - a delayed ability set up as it arrived (Sneak Attack, Through the
 *   Breach: "sacrifice it at the beginning of the next end step").
 *
 * Only the flags were read at first, by the evaluation alone. A seat with a
 * 5/1 Lightning Rager it would sacrifice that turn kept it home as a blocker
 * in 13 declarations of 16, one of them in front of a player with no
 * untapped creature (a kept live game, 7LSU2-1, 2026-11-23: "bots seem to
 * treat temporary creatures that get sacrificed at the end of turn as worth
 * keeping home as blockers").
 */

import { hasLostAbilities } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
import { rulesTextName } from "../state.js";

/** `"any"`: at every end step. `"you"`: at its controller's. */
type Printed = "any" | "you" | null;

const printedByName = new WeakMap<CardRegistry, Map<string, Printed>>();

/** Whether the card named `name` sacrifices itself at the beginning of an
 * end step, with no "if" and no choice about it. */
function printedSacrifice(registry: CardRegistry, name: string): Printed {
  let known = printedByName.get(registry);
  if (known === undefined) {
    known = new Map();
    printedByName.set(registry, known);
  }
  const cached = known.get(name);
  if (cached !== undefined) return cached;
  let found: Printed = null;
  if (registry.has(name)) {
    for (const ability of registry.get(name).triggered) {
      const trigger = ability.trigger as { readonly on?: unknown; readonly step?: unknown; readonly who?: unknown };
      if (trigger.on !== "step-begins" || trigger.step !== "end") continue;
      if (ability.condition !== undefined || ability.whileCondition !== undefined) continue;
      if ((ability.effect as { readonly kind?: unknown } | null)?.kind !== "sacrifice-source") continue;
      if (trigger.who === "any") found = "any";
      else if (trigger.who === "you" && found === null) found = "you";
    }
  }
  known.set(name, found);
  return found;
}

const upkeepSacrificeByName = new WeakMap<CardRegistry, Map<string, boolean>>();

/**
 * Whether the card named `name` sacrifices itself at the beginning of its
 * controller's upkeep, with no "if" and no choice about it (Smoke Bomb's
 * "At the beginning of your upkeep, sacrifice this artifact"): on the
 * battlefield it is there for the round and gone before its controller's
 * next main phase, so the board a turn's rollout ends on shows a permanent
 * that isn't one. Smoke Bomb's "all creatures have shroud" scored as a
 * standing effect, and its bot cast it on its first turn with no creature
 * anywhere (a friend's report, kept game Z7A95-1, 2026-11-27).
 */
export function goneAtOwnUpkeep(registry: CardRegistry, name: string): boolean {
  let known = upkeepSacrificeByName.get(registry);
  if (known === undefined) {
    known = new Map();
    upkeepSacrificeByName.set(registry, known);
  }
  const cached = known.get(name);
  if (cached !== undefined) return cached;
  const found =
    registry.has(name) &&
    registry.get(name).triggered.some((ability) => {
      const trigger = ability.trigger as { readonly on?: unknown; readonly step?: unknown; readonly who?: unknown };
      return (
        trigger.on === "step-begins" &&
        trigger.step === "upkeep" &&
        trigger.who === "you" &&
        ability.condition === undefined &&
        ability.whileCondition === undefined &&
        (ability.effect as { readonly kind?: unknown } | null)?.kind === "sacrifice-source"
      );
    });
  known.set(name, found);
  return found;
}

/** The effects of a delayed ability that take the permanent they name off
 * the battlefield. The command zone too: read as there to stay, the commander
 * Hellkite Courser lends for a turn made it the best card in the deck to find,
 * from one land (kept game DLFAG-1 turn 5, 2026-12-22). */
const REMOVES = new Set(["sacrifice-target", "exile", "destroy", "return-to-hand", "put-in-command-zone"]);

/**
 * Whether `object`, on the battlefield, is gone at the end step of the turn
 * under way. Not once that end step has begun: what is still there then was
 * made after its trigger, and waits for the next one.
 */
export function goneAtEndStep(state: GameState, registry: CardRegistry, object: GameObject): boolean {
  if (object.sacrificeAtEndStep === true || object.exileAtEndStep === true) return true;
  if (state.turn.step === "end" || state.turn.step === "cleanup") return false;
  const active: PlayerId | undefined = state.turnOrder[state.turn.activePlayerIndex];
  const printed = printedSacrifice(registry, rulesTextName(object));
  if (
    printed !== null &&
    (printed === "any" || object.controller === active) &&
    !hasLostAbilities(state, registry, object)
  ) {
    return true;
  }
  if (state.delayedTriggers.length === 0) return false;
  const stint = object.zoneChangeCount ?? 0;
  for (const delayed of state.delayedTriggers) {
    const at = delayed.at as { readonly step?: unknown; readonly whose?: unknown; readonly which?: unknown };
    if (at.step !== "end" || at.which === "next-turn" || delayed.if !== undefined) continue;
    if (at.whose !== "any" && at.whose !== active) continue;
    const effect = delayed.effect as {
      readonly kind?: unknown;
      readonly target?: unknown;
      readonly from?: unknown;
      readonly effect?: { readonly kind?: unknown; readonly target?: unknown; readonly from?: unknown };
    };
    // "Sacrifice the tokens at the beginning of the next end step", each
    // token a target of the delayed ability from `from` on (the engine's own
    // `sacrificeAtEndStep` on a `create-token-copy`: Feldon of the Third
    // Path, Kiki-Jiki). Unread, Feldon's hasty 8/9 Memnarch counted as a
    // blocker for the round and stayed home from an attack that cost nothing
    // (kept game Z52PF-1 turn 19, 2026-12-17).
    if (effect.kind === "for-each-target" && typeof effect.from === "number") {
      const each = effect.effect;
      if (each === undefined || !REMOVES.has(each.kind as string) || each.target !== effect.from || each.from !== undefined) continue;
      const at = delayed.targets.findIndex(
        (t, i) => i >= (effect.from as number) && t !== null && !Array.isArray(t) && (t as { kind?: unknown }).kind === "object" && (t as { readonly object: ObjectId }).object === object.id,
      );
      if (at < 0) continue;
      const was = delayed.targetStints?.[at];
      if (was !== undefined && was !== null && was !== stint) continue;
      return true;
    }
    if (effect.from !== undefined) continue;
    let named: ObjectId | undefined;
    let namedStint: number | null | undefined;
    if (effect.kind === "sacrifice-source" || (REMOVES.has(effect.kind as string) && effect.target === "source")) {
      named = delayed.source;
      namedStint = delayed.sourceStint;
    } else if (REMOVES.has(effect.kind as string) && typeof effect.target === "number") {
      const target = delayed.targets[effect.target];
      if (target !== undefined && target !== null && !Array.isArray(target) && (target as { kind?: unknown }).kind === "object") {
        named = (target as { readonly object: ObjectId }).object;
        namedStint = delayed.targetStints?.[effect.target];
      }
    }
    if (named !== object.id) continue;
    if (namedStint !== undefined && namedStint !== null && namedStint !== stint) continue;
    return true;
  }
  return false;
}
