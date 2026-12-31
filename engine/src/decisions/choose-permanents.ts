/**
 * Choosing permanents as an effect resolves, with no targeting — "untap up to
 * two lands" (Snap, Frantic Search, Peregrine Drake). An instruction that
 * doesn't say "target" is carried out as it applies (rule 608.2c), so the
 * choice is made then, among whatever matches then: nothing is chosen as the
 * spell is cast, a hexproof permanent can be chosen, and nothing chosen can
 * make the spell fizzle.
 *
 * The raise is `Game.beginChoosePermanents`, reached from the
 * `choose-permanents` effect; the answer applies that effect's `then` to each
 * permanent picked. A compacted token stack is one entry that may be named up
 * to its size, as `sacrifice`'s is.
 *
 * It also asks a spell's casualty cost as it's cast (rule 702.153a — "you may
 * sacrifice a creature with power N or greater"): up to one of the caster's
 * creatures, raised by `Game.promptNextCasualty` with the awaiting's
 * `casualty` set, and answered by `Game.applyCasualty` instead of `then`.
 *
 * And which creature blights (rule 701.68a — `Game.beginBlight`, with the
 * awaiting's `blight` set): exactly one of the player's creatures, for a
 * cost being paid or a `blight` effect resolving. And which of the
 * least-toughness creatures bolsters (rule 701.39a — `Game.beginBolster`,
 * with `bolster` set): exactly one of them.
 */

import type { Action, LegalAction } from "../actions.js";
import { computeCharacteristics } from "../characteristics.js";
import type { ObjectId } from "../primitives.js";
import { completeTogether, fitsSoFar, togetherViolation, type ZoneChoiceTogether } from "../zone-choice-together.js";
import type { DecisionReadCtx } from "./contract.js";
import { defineDecision } from "./define.js";
import { subsetOf, withinCopies } from "./shared/picks.js";

/** `picked` with what it is short of `least` made up from the token stacks it
 * names, `units` having each once for every token. A chooser names an entry
 * once: asked for two of the Soldiers one stack stands for (Halo Fountain),
 * it named the stack, one short, and the game stopped (`bot:commanders`,
 * 2026-12-31). One that names too few entries is still refused. */
function enough(picked: readonly ObjectId[], units: readonly ObjectId[], least: number): readonly ObjectId[] {
  if (picked.length >= least) return picked;
  const left = units.filter((id) => picked.includes(id));
  for (const id of picked) if (left.includes(id)) left.splice(left.indexOf(id), 1);
  return [...picked, ...left.slice(0, least - picked.length)];
}

/** How many permanents each stack entry stands for, where more than one. A
 * set rule's picks share no tag, so a stack's tokens, all alike, are one
 * choice under it — none is counted. A sum's are each their own part of it. */
function stackSizes(
  ctx: DecisionReadCtx,
  eligible: readonly ObjectId[],
  together?: ZoneChoiceTogether,
): Record<ObjectId, number> {
  const copies: Record<ObjectId, number> = {};
  // "An artifact, a creature…": a stack of artifact creature tokens can give
  // one for each slot its tokens fill — and a stack of changelings, a party
  // member for each type (Stick Together's `"one-each"`).
  if (together?.rule === "one-of-each" || together?.rule === "one-each") {
    for (const id of eligible) {
      const n = Math.min(ctx.state.objects[id]?.stackCount ?? 1, (together.tags[id] ?? []).length);
      if (n > 1) copies[id] = n;
    }
    return copies;
  }
  if (together !== undefined && together.rule !== "total") return copies;
  for (const id of eligible) {
    const n = ctx.state.objects[id]?.stackCount ?? 1;
    if (n > 1) copies[id] = n;
  }
  return copies;
}

export const choosePermanents = defineDecision({
  kind: "choose-permanents",

  hasSource: true,

  legal: (ctx, awaiting): LegalAction[] => {
    const copies = stackSizes(ctx, awaiting.eligible, awaiting.together);
    return [
      {
        kind: "choose-permanents",
        eligible: [...awaiting.eligible],
        min: awaiting.min,
        max: awaiting.max,
        prompt: awaiting.prompt,
        ...(awaiting.about !== undefined ? { about: awaiting.about } : {}),
        ...(Object.keys(copies).length > 0 ? { copies } : {}),
        ...(awaiting.together !== undefined ? { together: awaiting.together } : {}),
        ...(awaiting.maxTotalPower !== undefined
          ? { maxTotalPower: awaiting.maxTotalPower, powers: powersOf(ctx, awaiting.eligible) }
          : {}),
        ...(awaiting.blight !== undefined ? { blight: awaiting.blight } : {}),
        ...(awaiting.bolster !== undefined ? { bolster: awaiting.bolster } : {}),
        ...(awaiting.payEach !== undefined ? { payEach: awaiting.payEach } : {}),
      },
    ];
  },

  whyCannot: (ctx, action, player): string | null => {
    const asked = `${player} is not being asked to choose permanents`;
    if (action.type !== "choose-permanents") return asked;
    const awaiting = ctx.state.awaiting;
    if (awaiting === null || awaiting.kind !== "choose-permanents" || awaiting.player !== player) {
      return asked;
    }
    const picked = action.permanents;
    if (picked.length < awaiting.min || picked.length > awaiting.max) {
      return awaiting.min === awaiting.max
        ? `${player} must choose exactly ${awaiting.max}, chose ${picked.length}`
        : `${player} must choose from ${awaiting.min} to ${awaiting.max}, chose ${picked.length}`;
    }
    const why =
      withinCopies(picked, stackSizes(ctx, awaiting.eligible, awaiting.together), (id, limit) =>
        limit === 1
          ? `${player} chose the same permanent twice`
          : `${player} chose ${id} more than the ${limit} it stands for`,
      ) ??
      subsetOf(picked, awaiting.eligible, (id) => `${id} can't be chosen`) ??
      (awaiting.together === undefined ? null : togetherViolation(awaiting.together, picked));
    if (why !== null || awaiting.maxTotalPower === undefined) return why;
    const powers = powersOf(ctx, awaiting.eligible);
    const total = picked.reduce((n, id) => n + (powers[id] ?? 0), 0);
    return total > awaiting.maxTotalPower
      ? `${player} chose a total power of ${total}, more than ${awaiting.maxTotalPower}`
      : null;
  },

  apply: (host, action): void => {
    if (action.type !== "choose-permanents") return;
    host.applyChoosePermanents(action.player, action.permanents);
  },

  ask: (controller, view, awaiting, player): Action => {
    const offer = view
      .legalActions()
      .find((a): a is Extract<LegalAction, { kind: "choose-permanents" }> => a.kind === "choose-permanents");
    const cap =
      awaiting.maxTotalPower !== undefined && offer?.powers !== undefined
        ? { maxTotalPower: awaiting.maxTotalPower, powers: offer.powers }
        : undefined;
    const permanents = enough(
      controller.choosePermanents(view, awaiting.eligible, awaiting.min, awaiting.max, cap),
      expand(awaiting.eligible, offer?.copies),
      awaiting.min,
    );
    return {
      type: "choose-permanents",
      player,
      // A chooser's ranking knows nothing of a set rule.
      permanents:
        awaiting.together === undefined
          ? permanents
          : completeTogether(awaiting.together, permanents, expand(awaiting.eligible, offer?.copies), awaiting.min, awaiting.max),
    };
  },

  /**
   * A few answers rather than every subset (a choice of at most one aside):
   * as many of your own as allowed (what "untap up to two lands" nearly
   * always wants), as few as allowed, and as many as allowed from the whole
   * list — so the search can tell whether reaching past your own permanents
   * is ever worth it.
   */
  candidates: (legal, player, limit, helpers): Action[] => {
    if (legal.kind !== "choose-permanents") return [];
    // Under a set rule ("with different powers"), what the search weighs: one
    // of each your most valuable first, as few as allowed, your least valuable,
    // and one of each from the whole board.
    const together = legal.together;
    // A sum to reach (Phyrexian Dreadnought's "total power 12 or greater"):
    // the least valuable first until it's reached, and the fewest, the
    // biggest first.
    if (together?.rule === "total") {
      const units = expand(helpers.order(legal.eligible), legal.copies);
      const tag = (id: ObjectId): number => Number(together.tags[id]?.[0] ?? 0);
      const answers = [[...units].reverse(), [...units].sort((a, b) => tag(b) - tag(a))].map((preferred) =>
        completeTogether(together, preferred, units, legal.min, legal.max),
      );
      const seen = new Set<string>();
      return answers
        .filter((picked) => {
          const key = [...picked].sort().join(",");
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((permanents) => ({ type: "choose-permanents", player, permanents }));
    }
    if (together !== undefined) {
      const ordered = helpers.order(legal.eligible);
      const mine = ordered.filter((id) => helpers.controllerOf(id) === player);
      const fold = (list: readonly ObjectId[]): ObjectId[] => {
        const kept: ObjectId[] = [];
        for (const id of list) {
          if (kept.length < legal.max && fitsSoFar(together, [...kept, id])) kept.push(id);
        }
        return completeTogether(together, kept, legal.eligible, legal.min, legal.max);
      };
      const answers = [fold(mine), fold([]), fold([...mine].reverse()), fold(ordered)];
      // "Choose a land of each basic land type, then destroy those lands"
      // (Sundering Titan): theirs wherever there's one of the type.
      if (together.rule === "one-of-each") answers.push(fold(ordered.filter((id) => helpers.controllerOf(id) !== player)));
      const seen = new Set<string>();
      return answers
        .filter((picked) => {
          const key = [...picked].sort().join(",");
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((permanents) => ({ type: "choose-permanents", player, permanents }));
    }
    // Kept under a power cap (Slaughter the Strong): the most power that
    // fits, the most valuable first while it fits, and keeping nothing (for
    // a deck that wants its creatures to die).
    if (legal.maxTotalPower !== undefined && legal.powers !== undefined) {
      const units = expand(legal.eligible, legal.copies);
      const answers = [
        keepMostPower(units, legal.powers, legal.maxTotalPower),
        keepInOrder(expand(helpers.order(legal.eligible), legal.copies), legal.powers, legal.maxTotalPower),
        [],
      ];
      const seen = new Set<string>();
      return answers
        .filter((picked) => {
          const key = [...picked].sort().join(",");
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((permanents) => ({ type: "choose-permanents", player, permanents }));
    }
    // Which creature blights (rule 701.68a): which one is the whole
    // question, so each is a candidate — the least valuable first, the
    // creature that shrugs the counters off as likely as the one that dies
    // to them — and choosing none isn't one.
    if (legal.blight !== undefined) {
      const each = [...helpers.order(legal.eligible)].reverse().slice(0, Math.max(1, limit));
      return each.map((id) => ({ type: "choose-permanents", player, permanents: [id] }));
    }
    // Which tied creature bolsters (rule 701.39a): the same, the most
    // valuable first — the counters are a gift.
    if (legal.bolster !== undefined) {
      const each = helpers.order(legal.eligible).slice(0, Math.max(1, limit));
      return each.map((id) => ({ type: "choose-permanents", player, permanents: [id] }));
    }
    // A forced pick of some but not all (Sunken Hope's "that player returns
    // a creature they control", Tangle Wire's taps): which ones is the whole
    // question — the effect may help or hurt what's picked — so the search
    // weighs each single one (the least valuable, the most, and so on in from
    // both ends: a search tries a dozen) or, for several, the least and the
    // most valuable together. Least first alone, Seize the Spotlight was tried
    // on twelve tokens of 37 creatures and never on the one that won (kept
    // game 8WJ2A-1 turn 45, 2026-12-22).
    const units = legal.eligible.reduce((n, id) => n + (legal.copies?.[id] ?? 1), 0);
    if (legal.min === legal.max && legal.min >= 1 && units > legal.min) {
      const ordered = helpers.order(legal.eligible);
      if (legal.max === 1) {
        const least = [...ordered].reverse();
        const each = [...new Set(least.flatMap((id, i) => [id, ordered[i]!]))].slice(0, Math.max(2, limit));
        return each.map((id) => ({ type: "choose-permanents", player, permanents: [id] }));
      }
      const most = expand(ordered, legal.copies).slice(0, legal.max);
      const least = expand([...ordered].reverse(), legal.copies).slice(0, legal.max);
      return [least, most].map((permanents) => ({ type: "choose-permanents", player, permanents }));
    }
    // "You may choose one" (a casualty, Deadpool's exchange): which one is
    // the whole question, so each is a candidate — the most valuable first,
    // as many as the search allows — beside choosing none.
    if (legal.min === 0 && legal.max === 1) {
      const each = helpers.order(legal.eligible).slice(0, Math.max(1, limit - 1));
      return [[], ...each.map((id) => [id])].map((permanents) => ({
        type: "choose-permanents",
        player,
        permanents,
      }));
    }
    // Each one chosen paid for (Dream Tides' untap): how many is the
    // question, mana spent now against what it buys — none, the most
    // valuable one, half of them and all, the most valuable first.
    if (legal.payEach !== undefined) {
      const units = expand(helpers.order(legal.eligible), legal.copies).slice(0, legal.max);
      const counts = [...new Set([legal.min, 1, Math.ceil(units.length / 2), units.length])]
        .filter((n) => n >= legal.min && n <= units.length)
        .slice(0, Math.max(2, limit));
      return counts.map((n) => ({ type: "choose-permanents", player, permanents: units.slice(0, n) }));
    }
    const mine = legal.eligible.filter((id) => helpers.controllerOf(id) === player);
    const theirs = legal.eligible.filter((id) => helpers.controllerOf(id) !== player);
    const fit = (list: readonly ObjectId[]): ObjectId[] => {
      const out = list.slice(0, legal.max);
      for (const id of [...mine, ...theirs]) {
        if (out.length >= legal.min) break;
        if (!out.includes(id)) out.push(id);
      }
      return out;
    };
    const answers = [fit(mine), fit([]), fit(legal.eligible)];
    const seen = new Set<string>();
    return answers
      .filter((picked) => {
        const key = picked.join(",");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((permanents) => ({ type: "choose-permanents", player, permanents }));
  },

  // A random number of distinct entries within the bounds — under a power
  // cap, a coin flip for each in a random order while it fits.
  randomAnswer: (legal, player, rng): Action => {
    const pool = [...legal.eligible];
    if (legal.maxTotalPower !== undefined) {
      const permanents: ObjectId[] = [];
      let total = 0;
      while (pool.length > 0) {
        const id = pool.splice(rng.pickIndex(pool.length), 1)[0];
        const power = legal.powers?.[id] ?? 0;
        if (rng.pickIndex(2) === 0 || total + power > legal.maxTotalPower) continue;
        permanents.push(id);
        total += power;
      }
      return { type: "choose-permanents", player, permanents };
    }
    // A compacted token stack is named once per token it can give, so "tap
    // two other creatures" with only a stack of tokens names it twice.
    const units = expand(legal.eligible, legal.copies);
    const count = legal.min + rng.pickIndex(Math.max(0, Math.min(legal.max, units.length) - legal.min) + 1);
    const permanents: ObjectId[] = [];
    while (permanents.length < count && units.length > 0) {
      permanents.push(units.splice(rng.pickIndex(units.length), 1)[0]);
    }
    return {
      type: "choose-permanents",
      player,
      permanents:
        legal.together === undefined
          ? permanents
          : completeTogether(legal.together, permanents, expand(legal.eligible, legal.copies), legal.min, legal.max),
    };
  },
});

/** Each of `eligible`'s power, for a choice under a power cap. */
function powersOf(ctx: DecisionReadCtx, eligible: readonly ObjectId[]): Record<ObjectId, number> {
  const out: Record<ObjectId, number> = {};
  for (const id of eligible) out[id] = computeCharacteristics(ctx.state, ctx.registry, id).power;
  return out;
}

/** `ids` with a compacted token stack named once per member. */
function expand(ids: readonly ObjectId[], copies: Readonly<Record<ObjectId, number>> | undefined): ObjectId[] {
  return ids.flatMap((id) => Array<ObjectId>(copies?.[id] ?? 1).fill(id));
}

/** In order, each that still fits under `cap` — a power of 0 or less
 * always does, making room for the rest. */
function keepInOrder(units: readonly ObjectId[], powers: Readonly<Record<ObjectId, number>>, cap: number): ObjectId[] {
  const free = units.filter((id) => (powers[id] ?? 0) <= 0);
  let left = cap - free.reduce((n, id) => n + (powers[id] ?? 0), 0);
  const kept = [...free];
  for (const id of units) {
    const power = powers[id] ?? 0;
    if (power <= 0 || power > left) continue;
    kept.push(id);
    left -= power;
  }
  return kept;
}

/** Most units searched every subset of; past it, the biggest first. */
const EXHAUSTIVE_KEEP = 14;

/**
 * The most total power `units` can keep under `cap` (Slaughter the
 * Strong's 4), then the most creatures: every subset of the ones with power
 * when there are few, the biggest first when there are many. A power of 0
 * or less is always kept.
 */
export function keepMostPower(
  units: readonly ObjectId[],
  powers: Readonly<Record<ObjectId, number>>,
  cap: number,
): ObjectId[] {
  const power = (id: ObjectId): number => powers[id] ?? 0;
  const free = units.filter((id) => power(id) <= 0);
  const rest = units.filter((id) => power(id) > 0);
  const room = cap - free.reduce((n, id) => n + power(id), 0);
  if (rest.length > EXHAUSTIVE_KEEP) {
    return keepInOrder([...free, ...[...rest].sort((a, b) => power(b) - power(a))], powers, cap);
  }
  let best: ObjectId[] = [];
  let bestPower = -1;
  for (let mask = 0; mask < 1 << rest.length; mask += 1) {
    const picked = rest.filter((_, i) => mask & (1 << i));
    const total = picked.reduce((n, id) => n + power(id), 0);
    if (total > room) continue;
    if (total > bestPower || (total === bestPower && picked.length > best.length)) {
      best = picked;
      bestPower = total;
    }
  }
  return [...free, ...best];
}
