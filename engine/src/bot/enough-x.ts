/**
 * The X that is enough for a delve spell that counters "unless its controller
 * pays {X}" (Logic Knot).
 *
 * A bot casts an {X} spell at the largest X it can pay (`candidates.ts`), and
 * delve pays X too (rule 702.66a), so the largest X counts every card in the
 * graveyard. For most {X} spells more X does more (Empty the Pits), and a
 * graveyard spent on it is well spent. For this one, X past what the spell's
 * controller could pay does nothing: a bot with 43 cards in its graveyard and
 * five mana cast Logic Knot at X = 46 against a Swan Song, and exiled all 43
 * (a live game, 2026-11-24).
 *
 * So the X is capped at one more than that player could pay, counted
 * generously, and never below the largest X mana alone pays: mana held up on
 * another player's turn is spent on nothing else, and the margin covers mana
 * the count missed. Only a delve offer is capped so, where X can pass what
 * mana pays; Syncopate's X is as it was, and is spared v1's small-X floor
 * (`xIsAPayment`). An X that hits its caster (Earthquake) is capped below the
 * caster's life (2026-12-11).
 */

import type { LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { offerTexts } from "../cast-text.js";
import type { EffectSpec } from "../effects.js";
import { poolSize } from "../mana.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { manaOnBoard } from "./live-mana.js";

type CastSpellLegal = Extract<LegalAction, { kind: "cast-spell" }>;

/** The target slot whose controller pays {X} or has the spell countered:
 * the `unless` in `effect` an X is paid under, chosen by a target's
 * controller. */
function payerSlot(effect: EffectSpec | null | undefined): number | undefined {
  if (effect === null || effect === undefined) return undefined;
  if (effect.kind === "sequence") {
    for (const each of effect.effects) {
      const slot = payerSlot(each);
      if (slot !== undefined) return slot;
    }
    return undefined;
  }
  if (effect.kind !== "unless" || typeof effect.chooser !== "number") return undefined;
  return effect.options.some((o) => "payGeneric" in o && o.payGeneric === "x") ? effect.chooser : undefined;
}

/** Whether `effect`'s X is what a target's controller pays to stop it
 * ("counter target spell unless its controller pays {X}": Syncopate, Logic
 * Knot): its X need only pass what that player can pay, however small. */
export function xIsAPayment(effect: EffectSpec | null | undefined): boolean {
  return payerSlot(effect) !== undefined;
}

/** The mana `player` could pay with now, counted generously: what is in the
 * pool, and the most its untapped permanents come to (`manaOnBoard`). */
export function manaPayableNow(state: GameState, registry: CardRegistry, player: PlayerId): number {
  return manaOnBoard(state, registry, player, { floating: poolSize(state.players[player]?.manaPool ?? []), most: true });
}

/** The mana `me` has open for a ward (`ward-price.ts`): what floats and what
 * its untapped permanents make by themselves, less `spent` on what is being
 * aimed. Not the generous count: aimed at a ward we can't pay, it is countered. */
export function openForWard(state: GameState, registry: CardRegistry, me: PlayerId, spent = 0): number {
  return Math.max(0, manaOnBoard(state, registry, me, { floating: poolSize(state.players[me]?.manaPool ?? []) }) - spent);
}

/**
 * The largest X worth casting `legal` at, or `undefined` where its own
 * largest stands: every {X} spell but a delve one whose X a target's
 * controller pays to stop it. The most any offered target's controller could
 * pay, plus one; at least what mana alone pays.
 */
export function enoughX(state: GameState, registry: CardRegistry, legal: CastSpellLegal): number | undefined {
  const xCost = legal.xCost;
  if (xCost === undefined || legal.castModal !== undefined) return undefined;
  const effect = offerTexts(registry, legal)[0]?.effect;
  // X damage or life loss to each player, the caster among them
  // (Earthquake): no larger than leaves the caster alive. Offered only at
  // its largest, Earthquake on 5 life with seven Mountains killed its caster,
  // and four Grizzly Bears it would have killed at 2 killed her instead (a
  // probe, 2026-12-11).
  const caster = state.objects[legal.card]?.controller;
  const life = caster === undefined ? undefined : state.players[caster]?.life;
  const selfCap =
    life !== undefined && hurtsCasterByX(effect) && life - 1 < xCost.maxX ? Math.max(xCost.minX ?? 0, life - 1) : undefined;
  const delveCap = delveEnough(state, registry, legal, effect);
  // X cards drawn: no more than the library has to spare. With the mana of a
  // loop Wan Shi Tong, Librarian was cast for ninety, drew the last forty-five
  // cards and lost the game he was winning (2026-12-31).
  const library = caster === undefined ? undefined : state.zones.perPlayer[caster]?.library.length;
  const drawCap = library === undefined ? undefined : drawableX(registry, legal, effect, Math.max(0, library - LIBRARY_KEPT), xCost);
  const caps = [selfCap, delveCap, drawCap].filter((n): n is number => n !== undefined);
  const cap = caps.length === 0 ? undefined : Math.min(...caps);
  return cap !== undefined && cap < xCost.maxX ? cap : undefined;
}

/** The cards a library keeps when X of them are drawn. */
const LIBRARY_KEPT = 8;

/**
 * `legal` where the player it is aimed at draws X cards (Blue Sun's Zenith)
 * and X could be more than our library has to spare: at the opponents it
 * draws more than they have, who lose by it, and with none no larger than we
 * can draw. With a loop's mana the bot drew eighty-five, and lost.
 */
export function aimedDraw(state: GameState, registry: CardRegistry, legal: CastSpellLegal): CastSpellLegal {
  const { xCost } = legal;
  const caster = state.objects[legal.card]?.controller;
  if (xCost === undefined || caster === undefined || legal.castModal !== undefined) return legal;
  const effect = offerTexts(registry, legal)[0]?.effect;
  const cardsLeft = (player: PlayerId): number => state.zones.perPlayer[player]?.library.length ?? 0;
  const spare = Math.max(0, cardsLeft(caster) - LIBRARY_KEPT);
  const slot = legal.targetOptions.findIndex((options, i) => options.some((ref) => ref.kind === "player") && drawnByX(effect, 1, i) > drawnByX(effect, 1));
  const drawn = (x: number): number => drawnByX(effect, x, slot);
  if (slot < 0 || drawn(xCost.maxX) <= spare) return legal;
  const losing = legal.targetOptions[slot].filter((ref) => ref.kind === "player" && ref.player !== caster && cardsLeft(ref.player) < drawn(xCost.maxX));
  if (losing.length > 0) return { ...legal, targetOptions: legal.targetOptions.map((options, i) => (i === slot ? losing : options)) };
  let maxX = xCost.maxX;
  while (maxX > (xCost.minX ?? 0) && drawn(maxX) > spare) maxX -= 1;
  return { ...legal, xCost: { ...xCost, maxX } };
}

/** The largest X of `legal` that draws its caster no more than `spare` cards,
 * as it resolves or as its permanent enters; `undefined` where X draws none,
 * or the largest offered draws few enough. */
function drawableX(
  registry: CardRegistry,
  legal: CastSpellLegal,
  effect: EffectSpec | null | undefined,
  spare: number,
  { minX = 0, maxX }: { readonly minX?: number; readonly maxX: number },
): number | undefined {
  const def = registry.has(legal.cardName) ? registry.get(legal.cardName) : undefined;
  const entering = (def?.triggered ?? []).filter(({ trigger }) => (trigger as { on?: unknown; who?: unknown }).on === "enters-battlefield" && (trigger as { who?: unknown }).who === "self");
  const effects = [effect, ...entering.map((ability) => ability.effect)];
  const drawn = (x: number): number => effects.reduce((sum: number, each) => sum + drawnByX(each, x), 0);
  if (drawn(maxX) <= spare || drawn(maxX) === drawn(minX)) return undefined;
  let most = maxX;
  while (most > minX && drawn(most) > spare) most -= 1;
  return most;
}

/** The cards an X of `x` makes `effect`'s controller draw, and the player its
 * target `slot` is where given: "draw X cards", "draw half X cards". What it
 * can't read counts none. */
function drawnByX(effect: unknown, x: number, slot?: number): number {
  if (effect === null || typeof effect !== "object") return 0;
  if (Array.isArray(effect)) return effect.reduce((sum: number, each) => sum + drawnByX(each, x, slot), 0);
  const node = effect as Record<string, unknown>;
  if (node.optional === true || node.kind === "may") return 0;
  if (node.kind === "draw") {
    const { who, target, amount } = node;
    if (target === undefined ? !(who === undefined || who === "you" || who === "each-player") : target !== slot) return 0;
    if (amount === "x") return x;
    const half = amount as { readonly half?: unknown; readonly round?: unknown } | null;
    if (typeof half !== "object" || half?.half !== "x") return 0;
    return half.round === "up" ? Math.ceil(x / 2) : Math.floor(x / 2);
  }
  return Object.entries(node).reduce((sum, [key, value]) => (key === "condition" || key === "filter" ? sum : sum + drawnByX(value, x, slot)), 0);
}

/** Whether `effect` deals X damage to, or makes lose X life, each player or
 * its controller. */
function hurtsCasterByX(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") return effect.effects.some(hurtsCasterByX);
  if (effect.kind !== "damage" && effect.kind !== "lose-life") return false;
  const who = (effect as { readonly who?: unknown }).who;
  return effect.amount === "x" && (who === "each-player" || who === "you");
}

/** {@link enoughX} for a delve spell a target's controller pays {X} to stop. */
function delveEnough(
  state: GameState,
  registry: CardRegistry,
  legal: CastSpellLegal,
  effect: EffectSpec | null | undefined,
): number | undefined {
  const xCost = legal.xCost;
  const byX = legal.delve?.byX;
  if (xCost === undefined || byX === undefined || legal.delve?.fromHand !== undefined) return undefined;
  const slot = payerSlot(effect);
  const options = slot === undefined ? undefined : legal.targetOptions[slot];
  if (options === undefined || options.length === 0) return undefined;
  let payable = 0;
  for (const ref of options) {
    if (ref.kind !== "object") return undefined;
    const controller = state.objects[ref.object]?.controller;
    if (controller === undefined) return undefined;
    payable = Math.max(payable, manaPayableNow(state, registry, controller));
  }
  // The largest X no card need be exiled for.
  let byMana = xCost.minX ?? 0;
  for (let x = 0; x < byX.length && x <= xCost.maxX; x += 1) if (byX[x].minCards <= 0) byMana = Math.max(byMana, x);
  const enough = Math.max(payable + 1, byMana);
  return enough < xCost.maxX ? enough : undefined;
}

/** `legal` with its X capped at {@link enoughX}, and aimed as
 * {@link aimedDraw} says: what the bots' candidates are built from. */
export function withEnoughX(state: GameState, registry: CardRegistry, given: CastSpellLegal): CastSpellLegal {
  const legal = aimedDraw(state, registry, given);
  const enough = enoughX(state, registry, legal);
  return enough === undefined || legal.xCost === undefined ? legal : { ...legal, xCost: { ...legal.xCost, maxX: enough } };
}
