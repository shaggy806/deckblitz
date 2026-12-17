/**
 * Plans that turn an untap ability into one more mana: tap one of our lands
 * for mana, untap it with the ability (Kiora, Behemoth Beckoner's "−1: Untap
 * target permanent"), let that resolve with the mana still in the pool (rule
 * 106.4: it empties only as the step ends), then cast a spell the extra mana
 * pays for.
 *
 * The search looks one action deep and never taps for mana on its own
 * (casting auto-pays), so this line was invisible to it: the untap alone
 * scores as loyalty spent for nothing. A live capture (2026-10-06, "alice,
 * turn 18"): four lands, Kiora on the battlefield, Ganax, Astral Hunter
 * ({4}{R}) in hand, and v2 cast Temur Ascendancy. A plan here is found by
 * playing the first two steps on a throwaway copy and asking which spells
 * the engine offers then that it doesn't now; `simulatePlan` scores the
 * whole line, and `EvalBotController` plays it out one step at a time.
 *
 * An untap of several permanents is a ritual, whatever its wording (2026-12-17:
 * Early Harvest with six Forests and an eight-drop in hand was never cast):
 * a spell that untaps our lands or our mana rocks (`Dramatic Reversal`), an
 * ability that untaps two lands (Garruk Wildspeaker, Argothian Elder). Every
 * permanent it would untap is tapped for mana first (`massPlans`), which a
 * copy finds out by tapping everything and looking at what came back untapped,
 * so no filter is read here.
 */

import type { Action, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { EffectSpec } from "../effects.js";
import { Game } from "../game.js";
import { manaValue, parseManaCost, type ManaType } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { candidateActions } from "./candidates.js";

type CastSpellLegal = Extract<LegalAction, { kind: "cast-spell" }>;
type ActivateAbilityLegal = Extract<LegalAction, { kind: "activate-ability" }>;

/** One plan: the mana taps, in order, the untap (aimed at what was tapped),
 * and the spell the extra mana casts — the offer as the copy saw it once the
 * untap had resolved. */
export interface UntapPlan {
  readonly taps: readonly Action[];
  readonly untap: Action;
  readonly cast: CastSpellLegal;
}

/** At most this many lands tried per untap ability, and this many plans
 * kept: each costs a copy and a rollout. */
const MAX_LANDS = 2;
const MAX_PLANS = 3;

/** Whether `effect` untaps its first target slot — on its own or in a
 * sequence. */
function untapsFirstTarget(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "untap") return effect.target === 0;
  if (effect.kind === "sequence") return effect.effects.some(untapsFirstTarget);
  return false;
}

/**
 * Pass priority round until the stack is empty and `me` holds priority again
 * in the same step, nothing waiting on anyone — every opponent passes, as
 * the priority search's rollouts assume. `false` if it gets anywhere else.
 */
export function resolveToPriority(game: Game, me: PlayerId): boolean {
  const { number, step } = game.state.turn;
  for (let i = 0; i < 64; i += 1) {
    const s = game.state;
    if (s.awaiting !== null || s.turn.number !== number || s.turn.step !== step) return false;
    if (s.zones.shared.stack.length === 0) return s.priority.holder === me;
    const holder = s.priority.holder;
    if (holder === null) return false;
    game.dispatch({ type: "pass-priority", player: holder });
  }
  return false;
}

/**
 * The untap plans open to `me` now, at a priority window with the stack
 * empty in our own main phase: for each untap ability we could activate at
 * one of our untapped lands, each way that land taps for mana, the spells
 * that would be castable once the untap resolves and aren't now.
 */
export function findUntapPlans(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  legal: readonly LegalAction[],
): UntapPlan[] {
  if (state.zones.shared.stack.length > 0 || state.awaiting !== null) return [];
  if (state.turnOrder[state.turn.activePlayerIndex] !== me) return [];
  if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return [];
  const castableNow = new Set(
    // Not a cast that waits on another player's help (rule 702.132a).
    legal.flatMap((l) => (l.kind === "cast-spell" && l.assist === undefined ? [l.card] : [])),
  );
  const isOurUntappedLand = (id: ObjectId): boolean => {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me || object.tapped || object.zone !== "battlefield") {
      return false;
    }
    return registry.has(object.cardName) && registry.get(object.cardName).types.includes("land");
  };
  const manaTaps = (land: ObjectId): ActivateAbilityLegal[] =>
    legal.filter(
      (l): l is ActivateAbilityLegal =>
        l.kind === "activate-ability" && l.manaAbility === true && l.source === land && l.targetSpecs.length === 0,
    );

  const plans: UntapPlan[] = massPlans(state, registry, me, legal, castableNow);
  for (const offer of legal) {
    if (plans.length >= MAX_PLANS) return plans;
    if (offer.kind !== "activate-ability" || offer.manaAbility === true) continue;
    const object = state.objects[offer.source];
    if (object === undefined || !registry.has(object.cardName)) continue;
    const ability = registry.get(object.cardName).activated[offer.abilityIndex];
    if (ability === undefined || !untapsFirstTarget(ability.effect)) continue;
    const template = candidateActions(offer, me)[0];
    if (template === undefined || template.type !== "activate-ability") continue;
    const lands = (offer.targetOptions[0] ?? [])
      .flatMap((t) => (t.kind === "object" && isOurUntappedLand(t.object) ? [t.object] : []))
      .slice(0, MAX_LANDS);
    for (const land of lands) {
      for (const manaOffer of manaTaps(land)) {
        const tap: Action = {
          type: "activate-ability",
          player: me,
          source: land,
          abilityIndex: manaOffer.abilityIndex,
          ...(manaOffer.manaColors !== undefined ? { manaColors: manaOffer.manaColors } : {}),
        };
        const untap: Action = { ...template, targets: [{ kind: "object", object: land }] };
        let after: readonly LegalAction[];
        try {
          const copy = Game.fromSnapshot({ ...state, eventLog: [] }, { registry });
          copy.dispatch(tap);
          copy.dispatch(untap);
          if (!resolveToPriority(copy, me) || copy.state.objects[land]?.tapped !== false) continue;
          after = copy.legalActions(me);
        } catch {
          continue;
        }
        for (const l of after) {
          if (l.kind !== "cast-spell" || castableNow.has(l.card)) continue;
          if (plans.some((p) => p.cast.card === l.card)) continue;
          plans.push({ taps: [tap], untap, cast: l });
          if (plans.length >= MAX_PLANS) return plans;
        }
      }
    }
  }
  return plans;
}

/** How many slots of ours `effect` untaps as targets, and whether it untaps a
 * whole class of permanents. */
function untapShape(effect: EffectSpec | null | undefined): { readonly slots: readonly number[]; readonly all: boolean } {
  if (effect === null || effect === undefined) return { slots: [], all: false };
  if (effect.kind === "untap") return { slots: typeof effect.target === "number" ? [effect.target] : [], all: false };
  if (effect.kind === "untap-all") return { slots: [], all: true };
  if (effect.kind === "sequence") {
    const parts = effect.effects.map(untapShape);
    return { slots: [...new Set(parts.flatMap((p) => p.slots))], all: parts.some((p) => p.all) };
  }
  return { slots: [], all: false };
}

/** The colours a mana cost asks for, one entry a pip. */
const pipsOf = (cost: string | null | undefined): ManaType[] =>
  [...(cost ?? "").matchAll(/\{([WUBRGC])\}/g)].map((m) => m[1] as ManaType);

const costOf = (definition: { readonly manaCost: string | null }): number =>
  definition.manaCost === null ? 0 : manaValue(parseManaCost(definition.manaCost));

/**
 * The plans of every offer that untaps two or more of our mana permanents:
 * what would untap is tapped first, each for a colour still needed (the untap
 * spell's own, then the dearest spells' in hand), then the offer, then a spell
 * castable only now. At most one offer of a card, and {@link MAX_PLANS} in all.
 */
function massPlans(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  legal: readonly LegalAction[],
  castableNow: ReadonlySet<ObjectId>,
): UntapPlan[] {
  const plans: UntapPlan[] = [];
  const offers = legal.flatMap((l) => {
    if (l.kind !== "cast-spell" && (l.kind !== "activate-ability" || l.manaAbility === true)) return [];
    if (l.kind === "cast-spell" && (l.assist !== undefined || l.castModal !== undefined)) return [];
    const name = state.objects[l.kind === "cast-spell" ? l.card : l.source]?.cardName;
    if (name === undefined || !registry.has(name)) return [];
    const definition = registry.get(name);
    if (l.kind === "cast-spell" && !definition.types.includes("instant") && !definition.types.includes("sorcery")) return [];
    const shape = untapShape(l.kind === "cast-spell" ? definition.effect : definition.activated[l.abilityIndex]?.effect);
    return shape.all || shape.slots.length > 1 ? [{ offer: l, shape, cost: l.kind === "cast-spell" ? definition.manaCost : null }] : [];
  });
  if (offers.length === 0) return plans;

  // Our permanents that tap for mana at no other cost, with what each way makes.
  const makes = new Map<ObjectId, { readonly action: Action; readonly mana: readonly ManaType[] }[]>();
  for (const l of legal) {
    if (l.kind !== "activate-ability" || l.manaAbility !== true || l.targetSpecs.length > 0) continue;
    const name = state.objects[l.source]?.cardName;
    const cost = name !== undefined && registry.has(name) ? registry.get(name).activated[l.abilityIndex]?.cost : undefined;
    if (state.objects[l.source]?.tapped !== false) continue;
    // A basic's own ability may be the intrinsic one, with no printed index.
    if (cost !== undefined && (cost.tap !== true || cost.mana !== null || cost.sacrifice !== undefined || cost.payLife !== undefined)) continue;
    const action: Action = {
      type: "activate-ability",
      player: me,
      source: l.source,
      abilityIndex: l.abilityIndex,
      ...(l.manaColors !== undefined ? { manaColors: l.manaColors } : {}),
      ...(l.manaFor !== undefined ? { manaFor: l.manaFor } : {}),
    };
    if (l.manaFor !== undefined && l.manaFor !== me) continue;
    try {
      const copy = Game.fromSnapshot({ ...state, eventLog: [] }, { registry });
      const before = copy.state.players[me].manaPool.length;
      copy.dispatch(action);
      if (copy.state.objects[l.source]?.tapped !== true || copy.state.awaiting !== null) continue;
      const mana = copy.state.players[me].manaPool.slice(before).map((u) => u.type);
      if (mana.length > 0) makes.set(l.source, [...(makes.get(l.source) ?? []), { action, mana }]);
    } catch {
      continue;
    }
  }
  if (makes.size < 2) return plans;
  const hand = state.zones.perPlayer[me].hand
    .flatMap((id) => {
      const name = state.objects[id].cardName;
      return castableNow.has(id) || !registry.has(name) ? [] : [registry.get(name)];
    })
    .sort((a, b) => costOf(b) - costOf(a));

  /** One tap for each of `sources`, the least flexible first, each for a colour still wanted. */
  const tapsOf = (sources: readonly ObjectId[], cost: string | null): Action[] => {
    const wanted = [...pipsOf(cost), ...hand.flatMap((d) => pipsOf(d.manaCost))];
    return [...sources]
      .sort((a, b) => makes.get(a)!.length - makes.get(b)!.length)
      .map((id) => {
        const ways = makes.get(id)!;
        const meets = (mana: readonly ManaType[]): number => {
          const left = [...wanted];
          let met = 0;
          for (const m of mana) {
            const at = left.indexOf(m);
            if (at >= 0) {
              left.splice(at, 1);
              met += 1 + 1 / (2 + at);
            }
          }
          return mana.length * 4 + met;
        };
        const best = ways.reduce((a, b) => (meets(b.mana) > meets(a.mana) ? b : a));
        for (const m of best.mana) {
          const at = wanted.indexOf(m);
          if (at >= 0) wanted.splice(at, 1);
        }
        return best.action;
      });
  };
  const yieldOf = (id: ObjectId): number => Math.max(...makes.get(id)!.map((w) => w.mana.length));

  const seen = new Set<string>();
  for (const { offer, shape, cost } of offers) {
    const key = offer.kind === "cast-spell" ? `c${offer.card}` : `a${offer.source}:${offer.abilityIndex}`;
    if (seen.has(key)) continue;
    const self = offer.kind === "activate-ability" ? offer.source : null;
    const template = candidateActions(offer, me).find(
      (a) =>
        (a.type === "cast-spell" || a.type === "activate-ability") &&
        (a.targets ?? []).every((t) => t === null || t.kind !== "player" || t.player === me),
    );
    if (template === undefined || (template.type !== "cast-spell" && template.type !== "activate-ability")) continue;
    let sources = [...makes.keys()].filter((id) => id !== self);
    let untap: Action = template;
    if (!shape.all) {
      // Aimed: the targets that make the most, one a slot.
      const taken: ObjectId[] = [];
      const targets = [...(template.targets ?? [])];
      for (const slot of shape.slots) {
        const pick = (offer.targetOptions[slot] ?? [])
          .flatMap((t) => (t.kind === "object" && sources.includes(t.object) && !taken.includes(t.object) ? [t.object] : []))
          .sort((a, b) => yieldOf(b) - yieldOf(a))[0];
        if (pick === undefined) continue;
        taken.push(pick);
        targets[slot] = { kind: "object", object: pick };
      }
      if (taken.length < 2 || targets.length < offer.targetSpecs.length) continue;
      sources = taken;
      untap = { ...template, targets };
    }
    const playOut = (from: readonly ObjectId[]): { readonly taps: Action[]; readonly game: Game } | null => {
      try {
        const copy = Game.fromSnapshot({ ...state, eventLog: [] }, { registry });
        const taps = tapsOf(from, cost);
        for (const tap of taps) copy.dispatch(tap);
        copy.dispatch(untap);
        return resolveToPriority(copy, me) ? { taps, game: copy } : null;
      } catch {
        return null;
      }
    };
    let line = playOut(sources);
    if (line === null) continue;
    // What it didn't untap was tapped for nothing: left to pay as it's needed.
    const back = sources.filter((id) => line!.game.state.objects[id]?.tapped === false);
    if (back.length < 2) continue;
    if (back.length < sources.length) line = playOut(back);
    if (line === null) continue;
    seen.add(key);
    const spell = offer.kind === "cast-spell" ? offer.card : null;
    const casts = line.game
      .legalActions(me)
      .filter((l): l is CastSpellLegal => l.kind === "cast-spell" && l.card !== spell && !castableNow.has(l.card))
      .sort((a, b) => costOf(registry.get(b.cardName)) - costOf(registry.get(a.cardName)));
    for (const cast of casts) {
      if (plans.some((p) => p.cast.card === cast.card)) continue;
      plans.push({ taps: line.taps, untap, cast });
      if (plans.length >= MAX_PLANS) return plans;
    }
  }
  return plans;
}
