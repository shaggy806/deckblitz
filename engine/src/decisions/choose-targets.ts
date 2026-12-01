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
import { invalidTargetReason, stateTargetFacts } from "../targeting.js";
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
 * New targets for a copy of a spell (rule 707.10c): one answer per slot, each
 * either the target the slot has now — kept even if it's no longer legal —
 * or a legal target for that slot. When every target is legal the whole set
 * is checked together, so "two target creatures" can't become the same
 * creature twice (rule 601.2c).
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
  // "Change a target" (rule 115.7b): one of them, no more and no fewer.
  if (awaiting.changeOne === true && chosen.filter((t, i) => !sameTargetRef(t as TargetRef, current[i])).length !== 1) {
    return "change exactly one target";
  }
  // A spell's targets are judged as its controller would choose them,
  // whoever is changing them (rule 115.7 — `targetsFor`).
  player = awaiting.targetsFor ?? player;
  // A copy of an ability targets from that ability's source — its permanent,
  // with what its filters read — which each slot's options were already
  // judged against (`Game.askCopyTargets`); a card's printed
  // characteristics can't stand in for that, so only the slots' relations
  // to each other are checked again.
  if (ctx.state.objects[awaiting.source]?.kind === "ability") {
    const conflict = otherSlotConflict(awaiting.specs, chosen, stateTargetFacts(ctx.state, ctx.registry));
    return conflict === null ? null : `target ${conflict.slot + 1} must be another than target ${conflict.than + 1}`;
  }
  // The source the options were judged from (`Game.stackTargetSlots`), with
  // what a filter's `{ amount }` reads.
  const source = ctx.spellTargetSource(awaiting.source);
  const whole = invalidTargetReason(ctx.state, ctx.registry, awaiting.specs, chosen, player, awaiting.cardName, source);
  // A target kept although it's no longer legal fails the whole-set check,
  // and is still allowed: it's the one choice that needs no legality.
  const keptStale = chosen.some(
    (t, i) =>
      t !== undefined &&
      sameTargetRef(t, current[i]) &&
      invalidTargetReason(ctx.state, ctx.registry, [awaiting.specs[i]], [t], player, awaiting.cardName, source) !== null,
  );
  return keptStale ? null : whole;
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
      ...(awaiting.changeOne === true ? { changeOne: true as const } : {}),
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

  randomAnswer: (legal, player, rng): Action => ({
    type: "choose-targets",
    player,
    // A copy's new targets (rule 707.10c) keep the copied spell's number of
    // targets, so an optional slot that has one can't be left empty: each is
    // drawn as a required slot.
    targets: rng.pickTargets(
      legal.options,
      legal.current === undefined
        ? legal.specs
        : legal.specs.map((spec, i) =>
            typeof spec === "object" && spec.kind === "optional" && legal.current?.[i] != null ? spec.of : spec,
          ),
    ),
  }),
});
