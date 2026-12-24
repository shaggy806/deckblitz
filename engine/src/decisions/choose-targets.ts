/**
 * Choosing targets for something already on its way to the stack.
 *
 * A triggered ability that needs a real target parks in
 * `state.pendingTargetedTrigger` and raises this decision, and a copy of a
 * spell asks its new targets with it (`current`); `Game.applyChooseTargets`
 * resumes whichever was parked. (Cascade's and suspend's free casts used to
 * park here too; they're whole casts offered as a `cast-now` now.)
 *
 * The module has to know about the split for exactly one reason: what counts
 * as the *source* of the targeting differs. A pending cast is still a card,
 * so protection and DEBT clauses read its printed characteristics; a pending
 * trigger's source is a permanent, which may already have left the
 * battlefield (rule 608.2b), in which case there is no source at all.
 *
 * **`normalizeTargets` is called on both paths.** `dispatch` and
 * `canDispatch` each applied it before handing `action.targets` on, so a
 * module that applied it in only one place would validate a different shape
 * than it applies. Both hops are reproduced here.
 */

import type { Action, LegalAction } from "../actions.js";
import type { PlayerId } from "../primitives.js";
import { divisionOf, normalizeTargets, otherSlotConflict, sameTargetRef } from "../target.js";
import type { ResolvedTargets, TargetRef } from "../target.js";
import { invalidTargetReason, isLegalTarget, stateTargetFacts } from "../targeting.js";
import type { TargetSource } from "../targeting.js";
import type { ObjectId } from "../primitives.js";
import { defineDecision } from "./define.js";
import type { DecisionReadCtx } from "./contract.js";
import { targetCombos } from "./shared/target-combos.js";

/**
 * The {@link TargetSource} behind a parked decision — a card for a pending
 * cast; for a pending trigger, its permanent (an identity-less source once
 * that has left, rule 608.2b) together with what a target filter's dynamic
 * operand reads, which only `Game` can answer.
 */
function sourceForPending(ctx: DecisionReadCtx, _source: ObjectId): TargetSource | undefined {
  return ctx.pendingTriggerTargetSource();
}

type ChooseTargetsAwaiting = Extract<NonNullable<DecisionReadCtx["state"]["awaiting"]>, { kind: "choose-targets" }>;

/**
 * New targets for a copy of a spell (rule 707.10c), or for a spell or ability
 * whose targets are changed (115.7): one answer per slot, each either the
 * target the slot has now or another legal one for that slot. Then the set
 * they make is judged (115.7e): a new target has to go with every other, so
 * "two target creatures" can't become the same creature twice. What's kept
 * needs no legality (115.7d): one that is illegal by now, or two that no
 * longer go together.
 */
function whyNotCopyTargets(
  ctx: DecisionReadCtx,
  awaiting: ChooseTargetsAwaiting,
  chosen: ResolvedTargets,
  player: PlayerId,
): string | null {
  const current = awaiting.current ?? [];
  if (chosen.length !== current.length) {
    return `there are ${current.length} target(s) to keep or change, not ${chosen.length}`;
  }
  for (let i = 0; i < chosen.length; i += 1) {
    const target = chosen[i];
    if (target === undefined) return "it keeps the same number of targets";
    if (!awaiting.options[i].some((o) => sameTargetRef(o, target))) {
      return `that isn't a legal new target for slot ${i + 1}`;
    }
  }
  const kept = chosen.map((t, i) => sameTargetRef(t as TargetRef, current[i]));
  // "Change a target" (rule 115.7b): one of them, no more — and no fewer,
  // unless the player only may.
  const changed = kept.filter((same) => !same).length;
  if (awaiting.changeOne !== undefined && (changed > 1 || (changed === 0 && awaiting.changeOne === true))) {
    return awaiting.changeOne === true ? "change exactly one target" : "change no more than one target";
  }
  // Each new target is one of its slot's options, judged against the source
  // they're chosen from as they were listed (`Game.stackTargetSlots`): what's
  // left is how they go together. A kept one that is illegal by itself says
  // nothing of the others — asked of a spell alone, as its controller would
  // choose its targets, whoever is changing them (rule 115.7 — `targetsFor`);
  // an ability's own source isn't to be had here.
  const isSpell = ctx.state.objects[awaiting.source]?.kind !== "ability";
  const source = isSpell ? ctx.spellTargetSource(awaiting.source) : undefined;
  const standing = chosen.map((t, i) =>
    t !== undefined && isSpell && kept[i] && !isLegalTarget(ctx.state, ctx.registry, awaiting.specs[i], t, awaiting.targetsFor ?? player, source)
      ? undefined
      : t,
  );
  const conflict = otherSlotConflict(
    awaiting.specs,
    standing,
    stateTargetFacts(ctx.state, ctx.registry),
    (slot, than) => kept[slot] && kept[than],
  );
  return conflict === null ? null : `target ${conflict.slot + 1} must be another than target ${conflict.than + 1}`;
}

/** For a trigger's targets: how many more triggers of the same source and
 * controller are still waiting to go on the stack, each asked in the same
 * words (a Blood Artist's for each creature a Wrath took, its own death among
 * them — rule 603.3d), so the banner can say so. Copies placed together
 * (`PendingTrigger.copies`) count each. */
function sameTriggersWaiting(state: DecisionReadCtx["state"]): { readonly sameStillWaiting?: number } {
  const placing = state.pendingTargetedTrigger;
  if (placing === null) return {};
  const waiting = state.pendingTriggers.filter(
    (t) =>
      t.sourceObjectId === placing.sourceObjectId &&
      t.controller === placing.controller &&
      t.delayed === undefined &&
      t.reflexive === undefined,
  ).reduce((n, t) => n + (t.copies ?? 1), 0);
  return waiting > 0 ? { sameStillWaiting: waiting } : {};
}

export const chooseTargets = defineDecision({
  kind: "choose-targets",

  hasSource: true,

  legal: (ctx, awaiting): LegalAction[] => [
    {
      kind: "choose-targets",
      source: awaiting.source,
      cardName: awaiting.cardName,
      specs: [...awaiting.specs],
      ...(awaiting.slotModes !== undefined ? { slotModes: [...awaiting.slotModes] } : {}),
      options: awaiting.options.map((o) => [...o]),
      ...(awaiting.current !== undefined ? { current: [...awaiting.current] } : {}),
      ...(awaiting.divide !== undefined ? { divide: awaiting.divide } : {}),
      ...(awaiting.prompt !== undefined ? { prompt: awaiting.prompt } : {}),
      ...(awaiting.changeOne !== undefined ? { changeOne: awaiting.changeOne } : {}),
      ...(awaiting.targetsFor !== undefined ? { targetsFor: awaiting.targetsFor } : {}),
      ...sameTriggersWaiting(ctx.state),
    },
  ],

  whyCannot: (ctx, action, player: PlayerId): string | null => {
    if (action.type !== "choose-targets") {
      return `${player} is not being asked to choose targets`;
    }
    const awaiting = ctx.state.awaiting;
    if (awaiting === null || awaiting.kind !== "choose-targets" || awaiting.player !== player) {
      return `${player} is not being asked to choose targets`;
    }
    if (awaiting.current !== undefined) return whyNotCopyTargets(ctx, awaiting, normalizeTargets(action.targets), player);
    // An opponent's targets for a spell being cast (rule 601.2c): judged as
    // its caster would choose them, with that opponent choosing.
    if (awaiting.otherCast !== undefined) return ctx.whyCannotOtherTargets(normalizeTargets(action.targets));
    // A divided amount (rule 603.3d): one share per target of the group, at
    // least 1 each, all of it — or none said, and an even split.
    if (awaiting.divide === undefined) {
      if (action.division !== undefined && action.division.length > 0) return "this ability divides nothing";
    } else {
      const division = divisionOf(awaiting.divide, normalizeTargets(action.targets), action.division);
      if (typeof division === "string") return division;
    }
    return invalidTargetReason(
      ctx.state,
      ctx.registry,
      awaiting.specs,
      // Same normalisation the apply does — see the module header.
      normalizeTargets(action.targets),
      // Its controller's targets, whoever chooses them ("of their choice").
      awaiting.targetsFor ?? player,
      awaiting.cardName,
      sourceForPending(ctx, awaiting.source),
    );
  },

  apply: (host, action): void => {
    if (action.type !== "choose-targets") return;
    host.applyChooseTargets(action.player, normalizeTargets(action.targets), action.division);
  },

  ask: (controller, view, awaiting, player): Action => ({
    type: "choose-targets",
    player,
    targets: controller.chooseTargets(view, awaiting.cardName, awaiting.specs, awaiting.options),
  }),

  /** One combination per candidate, breadth-first so the cap bites on the
   * later slots rather than starving the first. An optional slot offers
   * `null` alongside its targets, because declining is a real choice. */
  candidates: (legal, player, limit): Action[] => {
    if (legal.kind !== "choose-targets") return [];
    return targetCombos(legal.options, limit, legal.specs).map((targets) => ({
      type: "choose-targets",
      player,
      targets,
    }));
  },

  randomAnswer: (legal, player, rng): Action => {
    const { current, options, changeOne } = legal;
    // "Change a target": one slot's, any of its others.
    if (changeOne !== undefined && current !== undefined) {
      const moves = options.flatMap((slot, i) => slot.filter((t) => !sameTargetRef(t, current[i])).map((to) => ({ i, to })));
      const move = moves[rng.pickIndex(moves.length)];
      return { type: "choose-targets", player, targets: current.map((now, i) => (i === move?.i ? move.to : now)) };
    }
    return {
      type: "choose-targets",
      player,
      // A copy's new targets (rule 707.10c) keep the copied spell's number of
      // targets, so an optional slot that has one can't be left empty: each is
      // drawn as a required slot.
      targets: rng.pickTargets(
        options,
        current === undefined
          ? legal.specs
          : legal.specs.map((spec, i) => (typeof spec === "object" && spec.kind === "optional" && current[i] != null ? spec.of : spec)),
      ),
    };
  },
});
