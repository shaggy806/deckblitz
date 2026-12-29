/**
 * Where a trigger that makes a creature bigger for the turn goes, in our own
 * turn before blocks: Octavia, Living Thesis's "target creature has base power
 * and toughness 8/8 until end of turn", a magecraft +2/+0.
 *
 * What it is worth is the damage that gets through, and that is a question of
 * who can block. Ranked as any other help is, it goes on our best creature:
 * Octavia herself, an 8/8 already. And a look-ahead whose defenders block as
 * v1 does, only to stay alive, has a blockable 8/8 through as easily as an
 * unblockable one. Between them, two of three triggers went on Octavia with a
 * creature with shadow and four fliers beside her, and a turn that won the
 * game left the opponent on 11 (kept game HZGLH-2 turn 15, 2026-12-28).
 */

import type { CardRegistry } from "../cards.js";
import { withComputedCache } from "../characteristics.js";
import { whyCannotAttack } from "../combat/eligibility.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import type { TargetRef } from "../target.js";
import { canBlock, combatCreatures } from "./combat-math.js";

/** The steps of our turn while a creature made bigger can still change what
 * is blocked. */
const BEFORE_BLOCKS: ReadonlySet<string> = new Set(["untap", "upkeep", "draw", "precombat-main", "begin-combat", "declare-attackers"]);

/** What a trigger does to its one target's power until the turn ends: sets the
 * base, or adds. */
export type Growth = { readonly base: number } | { readonly plus: number };

/** The creatures the same trigger is on its way to already, waiting on the
 * stack: an 8/8 twice over is an 8/8. Fact or Fiction's trigger still had to
 * resolve when Ponder's was aimed, and both went on one Faerie. */
function alreadyGrowing(state: GameState): ReadonlySet<ObjectId> {
  const pending = state.pendingTargetedTrigger;
  const found = new Set<ObjectId>();
  if (pending === null) return found;
  for (const id of state.zones.shared.stack) {
    const ability = state.objects[id];
    if (ability?.kind !== "ability" || ability.cardName !== pending.cardName || ability.abilityIndex !== pending.abilityIndex) continue;
    for (const target of ability.targets ?? []) {
      if (target !== null && !Array.isArray(target) && (target as TargetRef).kind === "object") found.add((target as { readonly object: ObjectId }).object);
    }
  }
  return found;
}

/** The growth the trigger now asking for its target gives, or `null`: for one
 * that does anything else to it, or has several targets. */
export function pendingGrowth(state: GameState, registry: CardRegistry): Growth | null {
  const pending = state.pendingTargetedTrigger;
  if (pending === null || pending.reflexive !== undefined || pending.grantedAbility !== undefined) return null;
  if (pending.abilityKind === "chapter" || !registry.has(pending.cardName)) return null;
  const ability = registry.get(pending.cardName).triggered[pending.abilityIndex];
  if (ability === undefined || ability.targets.length !== 1 || ability.effect === null) return null;
  const effect = ability.effect;
  if (effect.kind === "become" && effect.target === 0 && effect.duration === "end-of-turn" && typeof effect.power === "number") {
    return { base: effect.power };
  }
  if (effect.kind === "modify-pt" && effect.target === 0 && effect.duration === "end-of-turn" && typeof effect.power === "number") {
    return effect.power > 0 ? { plus: effect.power } : null;
  }
  return null;
}

/** A creature of ours that would attack for more with the growth on it. */
export interface Grown {
  readonly id: ObjectId;
  /** The damage it adds. */
  readonly more: number;
  /** Whether an opponent it can attack has nothing that can block it. */
  readonly open: boolean;
}

/**
 * Of `options`, our creatures that attack for more this turn with `growth`,
 * the best first: those nobody can block, then by how much more. One that
 * can't attack, or is that big already, isn't among them.
 */
export function grownAttackers(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  options: readonly TargetRef[],
  growth: Growth,
): readonly Grown[] {
  if (state.turnOrder[state.turn.activePlayerIndex] !== me || !BEFORE_BLOCKS.has(state.turn.step)) return [];
  return withComputedCache(() => {
    const growing = "base" in growth ? alreadyGrowing(state) : new Set<ObjectId>();
    const offered = new Set(options.flatMap((ref) => (ref.kind === "object" && !growing.has(ref.object) ? [ref.object] : [])));
    const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost);
    const blockers = new Map(opponents.map((p) => [p, combatCreatures(state, registry, p, true, false, true).filter((c) => c.canBlock)]));
    const declared = state.zones.shared.battlefield.some((id) => state.objects[id]?.attacking != null);
    const seen = new Set<ObjectId>();
    const grown = combatCreatures(state, registry, me, false, true, true).flatMap((creature): Grown[] => {
      const object = state.objects[creature.id];
      // A token stack is listed once a token.
      if (object === undefined || !offered.has(creature.id) || seen.has(creature.id)) return [];
      seen.add(creature.id);
      const at = declared
        ? opponents.filter((p) => object.attacking === p)
        : object.tapped
          ? []
          : opponents.filter((p) => whyCannotAttack(state, registry, me, creature.id, p) === null);
      if (at.length === 0) return [];
      const counters = (object.counters["+1/+1"] ?? 0) - (object.counters["-1/-1"] ?? 0);
      const more = "plus" in growth ? growth.plus : growth.base - (creature.power - counters);
      if (more <= 0) return [];
      return [{ id: creature.id, more, open: at.some((p) => !blockers.get(p)!.some((b) => canBlock(b, creature))) }];
    });
    return grown.sort((a, b) => Number(b.open) - Number(a.open) || b.more - a.more);
  });
}
