/**
 * Whether an effect is good or bad **for one player** — what a bot needs to
 * answer "you may", a punisher's "unless", a villainous choice or a modal
 * choice without searching it.
 *
 * `target-polarity.ts` says which side of the table a *target* belongs on
 * before it's chosen. This is its other half: once the targets are chosen (or
 * where there are none), how much doing the effect is worth to `me`, as a
 * coarse signed number — a card about 2, a point of life a quarter of one
 * until life runs low, removal of one permanent 4. It is not the evaluation
 * and doesn't try to be: v2 searches every decision this answers and keeps
 * this answer only when nothing beats it. What it has to get right is the
 * sign, and the order between a cost and what the cost buys — paying {1} to
 * stop an opponent drawing, sacrificing a land rather than The Gitrog
 * Monster, declining a "you may" whose chosen target turned out to be ours.
 *
 * Targeted parts are read through `slotStrengths` against the targets the
 * effect actually has, so a "may" aimed at our own creature reads as the harm
 * it is. Untargeted parts are read off the effect's player scope ("you",
 * "each opponent") for the handful of kinds that make up nearly every
 * optional clause in the pool — draws, life, discards, sacrifices, tokens,
 * tutors, recursion. Anything else is worth 0: unknown, not bad, so it never
 * outweighs a cost that is known.
 *
 * Something done to an opponent counts, like the evaluation's
 * `otherOpponents`, split across the opponents: one opponent drawing a card
 * costs a four-player bot a third of what its own draw is worth.
 *
 * Pure over a `GameState`, with no `bot/` import, so decision modules and v1
 * may both use it.
 */

import { insteadEffect } from "./replacements.js";
import type { CardRegistry } from "./cards/card-registry.js";
import type { CardDefinition, Keyword } from "./cards/define.js";
import { computeCharacteristics, lethalDamageLeft } from "./characteristics.js";
import { polarityBias } from "./deck-bias.js";
import { drawToll } from "./draw-toll.js";
import type { EffectAmount, EffectSpec, ObjectRef, PlayerScope, ProtectionQualities } from "./effects.js";
import type { CardFilter } from "./filter.js";
import { manaValueOfObject, matchesFilter, ownerOnly } from "./filter.js";
import { damagedPlayersBy } from "./journal.js";
import { manaValue, parseManaCost } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { isSideTaken, tookSide } from "./side-taken.js";
import type { GameObject, GameState } from "./state.js";
import { activePlayerOf, rulesTextName, seatingOf } from "./state.js";
import type { ResolvedTargets, TargetSpec } from "./target.js";
import { HARMFUL_COUNTERS, alternativesIn, sideOf, slotStrengths, stackEffectOf } from "./target-polarity.js";
import { legalTargets, permanentSource, protectionQualitiesMatch } from "./targeting.js";
import { isCardSet, isObjectSetRef } from "./object-sets.js";

/** What one card is worth, the unit everything else is scaled to. */
const CARD = 2;
/** A token of any kind. */
const TOKEN = 1.5;
/** The cards a library keeps: a draw of ours that leaves fewer is declined.
 * The evaluation's `LIBRARY_DANGER_AT` (`bot/features.ts`), repeated here
 * because this module imports nothing from `bot/`. A bot answered every
 * "you may draw" until its library was gone (reported from a live game,
 * 2026-11-14). */
const LIBRARY_RESERVE = 15;
/** Removing a permanent (the decisive effects), a card's effect (major), a
 * tap or a small pump (minor) — `slotStrengths`' three weights. */
const SLOT_WORTH: readonly number[] = [1, CARD, 4];
/** A point of life with life to spare, and below `LIFE_DANGER_AT` — the same
 * bend as the evaluation's `life` and `lifeDanger` (0.5 and 1.5 per point
 * against its card's 1). */
const LIFE_POINT = 0.25;
const LIFE_POINT_IN_DANGER = 0.75;
const LIFE_DANGER_AT = 15;
/** Mana spent on a choice, per point of mana value. */
const MANA_POINT = 0.5;

export interface WorthContext {
  readonly state: GameState;
  /** Whose point of view the worth is from. */
  readonly me: PlayerId;
  /** Whose effect it is — "you" in its text. */
  readonly controller: PlayerId;
  /** The targets it has (a `choose-modes` decision's own `targets`). */
  readonly targets: ResolvedTargets;
  /** Its source and triggering object, for `"source"`/`"trigger-object"`. */
  readonly source?: ObjectId;
  readonly triggerObject?: ObjectId;
  /** "That player" of the trigger, if it names one. */
  readonly triggerPlayer?: PlayerId;
  /** The trigger's "that many", where the question carries it. */
  readonly triggerValue?: number;
  /** The card registry, where a worth reads characteristics — a protection
   * grant's colour against what threatens the creature. Without it those
   * read as nothing. */
  readonly cards?: CardRegistry;
  /** What the effect has already had its controller sacrifice, for the parts
   * after it that read its power, toughness or mana value. */
  readonly gaveUp?: readonly ObjectId[];
}

/**
 * What the effect's own source is worth on the battlefield, for an effect
 * that sacrifices it: a card and its mana value (a token, or a source this
 * can't read, a card). It was one card whatever the permanent, so paying
 * echo's {1}{G}{G} (1.5) to keep a 4/4 beat sacrificing it by half a point,
 * and anything else in the balance tipped it (`HeuristicBotController`'s
 * `chooseModes`: the spell the mana was for).
 */
function sourceWorth(ctx: WorthContext): number {
  const source = ctx.source !== undefined ? ctx.state.objects[ctx.source] : undefined;
  if (source === undefined || source.isToken || ctx.cards === undefined) return CARD;
  return CARD + manaValueOfObject(ctx.cards, source);
}

/**
 * What a token copy of `of` is worth: of the object a trigger is about, a card
 * and the mana it saves (Hashaton, Scarab's Fist's "you may pay {2}{U}: a copy
 * of the discarded creature"); anything else a token's worth, as it was for
 * all. At that alone the three mana came to exactly the token, and a tie
 * declines: a seat with six mana cycled no creature of the Elesh Norn and
 * Sheoldred in its hand (a game read by eye, 2026-12-22).
 */
function copyWorth(of: unknown, ctx: WorthContext): number {
  const object = of === "trigger-object" && ctx.triggerObject !== undefined ? ctx.state.objects[ctx.triggerObject] : undefined;
  if (object === undefined || ctx.cards === undefined) return TOKEN;
  return Math.max(TOKEN, CARD + MANA_POINT * manaValueOfObject(ctx.cards, object));
}

type Sacrifice = Extract<EffectSpec, { readonly kind: "sacrifice" }>;

/** An effect known to do nothing as things stand: below one that isn't read
 * (0), so it is neither cast nor chosen over one. */
const WASTED = -0.1;

/** The permanent the effect is from: a decision's source may be the ability on
 * the stack. */
function sourcePermanent(ctx: WorthContext): ObjectId | undefined {
  const source = ctx.source !== undefined ? ctx.state.objects[ctx.source] : undefined;
  return source?.sourceObjectId ?? ctx.source;
}

/** What losing a permanent of one's own choice is worth: a token 1, as a sweep
 * counts it, any other a card and its mana value, as {@link sourceWorth}. */
const lossOf = (object: GameObject, cards: CardRegistry): number => (object.isToken ? 1 : CARD + manaValueOfObject(cards, object));

/** What `player` could give up to a "sacrifice a …" that takes `filter`, and
 * what losing each is worth, least first. */
function sacrificeOptions(
  effect: Sacrifice,
  filter: CardFilter,
  player: PlayerId,
  ctx: WorthContext,
  cards: CardRegistry,
): { readonly id: ObjectId; readonly loss: number; readonly many: number }[] {
  const { state } = ctx;
  const source = sourcePermanent(ctx);
  const spared = new Set<ObjectId | null | undefined>();
  if (effect.exceptSource === true) spared.add(source);
  if (effect.exceptHost === true && source !== undefined) spared.add(state.objects[source]?.attachedTo);
  const beside = effect.exceptTarget !== undefined ? ctx.targets[effect.exceptTarget] : undefined;
  if (beside?.kind === "object") spared.add(beside.object);
  return state.zones.shared.battlefield
    .flatMap((id) => {
      const object = state.objects[id];
      if (object === undefined || object.controller !== player || spared.has(id)) return [];
      if (!matchesFilter(state, cards, id, filter, { you: player, source })) return [];
      return [{ id, loss: lossOf(object, cards), many: object.stackCount ?? 1 }];
    })
    .sort((a, b) => a.loss - b.loss);
}

/**
 * What `player` loses to a "sacrifice a …": the least of what it takes from
 * them, as they choose it, `count` times, and nothing where they have nothing
 * to give. It was a card whatever they had, so an edict read the same against
 * a board of tokens, a lone six-drop and an empty one, and a "you may
 * sacrifice a creature" the same for each. Without the registry, a card a
 * permanent.
 */
function sacrificeLoss(effect: Sacrifice, player: PlayerId, ctx: WorthContext): number {
  const { cards } = ctx;
  if (cards === undefined) return CARD * sizeOf(effect.count);
  let total = 0;
  const gone = new Set<ObjectId>();
  const give = (filter: CardFilter, count: number): void => {
    let left = count;
    for (const { id, loss, many } of sacrificeOptions(effect, filter, player, ctx, cards)) {
      if (left <= 0) return;
      if (gone.has(id)) continue;
      const n = Math.min(left, many);
      total += loss * n;
      left -= n;
      gone.add(id);
    }
  };
  give(effect.filter, sizeOf(effect.count));
  for (const filter of effect.andEach ?? []) give(filter, 1);
  return total;
}

/** Whether what follows a sacrifice reads what was sacrificed: "you gain X
 * life and draw X cards, where X is that creature's power". */
const readsSacrificed = (effects: readonly EffectSpec[]): boolean => JSON.stringify(effects).includes('"thisWay":"sacrificed"');

/** A plain number of an amount, or `fallback` for a live one. */
function sizeOf(amount: EffectAmount | undefined, fallback = 1): number {
  return typeof amount === "number" ? Math.max(0, amount) : fallback;
}

/** {@link sizeOf}, reading the amounts a question can already answer: a card
 * in a target slot's mana value — "damage to that player equal to that card's
 * mana value" (Sin Prodder), where the yes can be lethal — the trigger's "that
 * many" (Starwinder's "you may draw that many cards", read as one: an eight at a
 * library of sixteen, kept game 6EWMJ-1 turn 33, 2026-12-28), and the power,
 * toughness or mana value of what the effect has just had its controller
 * sacrifice (`WorthContext.gaveUp`). */
function sizeHere(amount: EffectAmount | undefined, fallback: number, ctx: WorthContext): number {
  if (typeof amount === "object" && "triggerValue" in amount && ctx.triggerValue !== undefined) return Math.max(0, ctx.triggerValue);
  if (typeof amount === "object" && "manaValueOf" in amount && typeof amount.manaValueOf === "number") {
    const target = ctx.targets[amount.manaValueOf];
    const object = target?.kind === "object" ? ctx.state.objects[target.object] : undefined;
    if (object !== undefined && ctx.cards !== undefined) return manaValueOfObject(ctx.cards, object);
  }
  const cards = ctx.cards;
  if (
    cards !== undefined &&
    ctx.gaveUp !== undefined &&
    typeof amount === "object" &&
    "aggregate" in amount &&
    (amount.of === "power" || amount.of === "toughness" || amount.of === "mana-value") &&
    Object.keys(amount.filter).length === 0 &&
    typeof amount.in === "object" &&
    // Given up as it resolves, or for its cost (Life's Legacy).
    (("thisWay" in amount.in && amount.in.thisWay === "sacrificed") || ("paid" in amount.in && amount.in.paid === "sacrificed"))
  ) {
    const of = amount.of;
    const sizes = ctx.gaveUp.map((id) => {
      const object = ctx.state.objects[id];
      if (object === undefined) return 0;
      if (of === "mana-value") return manaValueOfObject(cards, object);
      return Math.max(0, computeCharacteristics(ctx.state, cards, id)[of] ?? 0);
    });
    return amount.aggregate === "sum" ? sizes.reduce((a, b) => a + b, 0) : Math.max(0, ...sizes);
  }
  // The one creature a cost sacrifices: "cards equal to the sacrificed
  // creature's power" (Life's Legacy).
  if (cards !== undefined && ctx.gaveUp?.length === 1 && typeof amount === "object") {
    const paid = (ref: unknown): boolean => typeof ref === "object" && ref !== null && "paid" in ref && ref.paid === "sacrificed";
    const of = "powerOf" in amount && paid(amount.powerOf) ? "power" : "toughnessOf" in amount && paid(amount.toughnessOf) ? "toughness" : undefined;
    if (of !== undefined) return Math.max(0, computeCharacteristics(ctx.state, cards, ctx.gaveUp[0])[of] ?? 0);
  }
  return sizeOf(amount, fallback);
}

function opponentsOf(state: GameState, player: PlayerId): PlayerId[] {
  return state.turnOrder.filter((p) => p !== player && !state.players[p].hasLost);
}

/** The object a ref names as things stand here, for the few refs a look
 * ahead can follow: `undefined` otherwise. A Curse's host is a player, which
 * this can't answer. */
function refObjectNow(ref: ObjectRef, ctx: WorthContext): GameObject | undefined {
  const { state } = ctx;
  if (typeof ref === "number") {
    const slot = ctx.targets[ref];
    return slot?.kind === "object" ? state.objects[slot.object] : undefined;
  }
  if (ref === "source") return ctx.source !== undefined ? state.objects[ctx.source] : undefined;
  if (ref === "trigger-object") return ctx.triggerObject !== undefined ? state.objects[ctx.triggerObject] : undefined;
  if (ref === "attached") {
    const on = ctx.source !== undefined ? state.objects[ctx.source] : undefined;
    return on?.attachedTo !== null && on?.attachedTo !== undefined ? state.objects[on.attachedTo] : undefined;
  }
  if (typeof ref === "object" && "hostOf" in ref) {
    const inner = refObjectNow(ref.hostOf, ctx);
    return inner?.attachedTo !== null && inner?.attachedTo !== undefined ? state.objects[inner.attachedTo] : undefined;
  }
  return undefined;
}

/** The players a scope reaches, or `null` when it can't be told here. */
function playersIn(scope: PlayerScope, ctx: WorthContext): readonly PlayerId[] | null {
  const { state, controller } = ctx;
  // A ref made of accessors: the object it reads as things stand, or the
  // player in a slot. Reads like these are all a look ahead has.
  if (typeof scope === "object") {
    if ("otherThan" in scope) {
      const other = playersIn(scope.otherThan, ctx);
      return other === null ? null : opponentsOf(state, other[0] ?? controller).concat(other[0] === undefined || other[0] === controller ? [] : [controller]);
    }
    if ("youAnd" in scope) {
      const other = playersIn(scope.youAnd, ctx);
      return other === null ? null : [controller, ...other.filter((p) => p !== controller)];
    }
    if ("target" in scope) {
      const slot = ctx.targets[scope.target];
      return slot?.kind === "player" ? [slot.player] : null;
    }
    // Who helped pay, whom it's attacking, or who last dealt damage: not
    // known ahead.
    if ("defendingPlayerOf" in scope || "assistantOf" in scope || "lastToDamageYou" in scope) return null;
    const of = "controllerOf" in scope ? scope.controllerOf : scope.ownerOf;
    const object = refObjectNow(of, ctx);
    if (object === undefined) return null;
    return ["controllerOf" in scope ? object.controller : object.owner];
  }
  // By the side each took, as its source keeps it now (public, all of it).
  if (isSideTaken(scope)) {
    const choices = ctx.source !== undefined ? state.objects[ctx.source]?.chosenOnEnterBy : undefined;
    return state.turnOrder.filter((p) => !state.players[p].hasLost && tookSide(scope, p, controller, choices));
  }
  switch (scope) {
    case "you":
      return [controller];
    case "each-opponent":
      return opponentsOf(state, controller);
    case "each-player":
      return state.turnOrder.filter((p) => !state.players[p].hasLost);
    case "active-player":
      return [activePlayerOf(state)];
    case "trigger-player":
    case "that-player":
      return ctx.triggerPlayer !== undefined ? [ctx.triggerPlayer] : null;
    case "each-other-opponent":
      return opponentsOf(state, controller).filter((p) => p !== ctx.triggerPlayer);
    case "opponents-who-voted-with-you":
    case "opponents-who-voted-otherwise":
    case "opponents-who-rolled-highest":
    case "you-and-opponents-who-voted-with-you":
    case "each-friend":
    case "each-foe":
    case "players-dealt-damage-this-way":
    case "players-who-lost-control-this-way":
    case "damaged-players":
    case "attacked-players":
    case "players-being-attacked":
      // Not known until the votes are in, the dice rolled, the damage dealt,
      // the attack made.
      return null;
    case "you-and-attacked-players":
      // The controller's share is the part that's ours for sure.
      return [controller];
    case "player-to-your-left":
    case "player-to-your-right": {
      const players = seatingOf(state).filter((p) => p === controller || !state.players[p].hasLost);
      const at = players.indexOf(controller);
      if (at < 0 || players.length < 2) return [];
      return [players[(at + (scope === "player-to-your-left" ? 1 : players.length - 1)) % players.length]];
    }
    case "you-and-opponents-attacking-trigger-player":
      // Who'll be attacking isn't known until the attack: the controller's
      // share is the part that's ours for sure.
      return [controller];
    case "chosen-player": {
      const chosen = ctx.source !== undefined ? state.objects[ctx.source]?.chosenPlayer : undefined;
      return chosen !== undefined ? [chosen] : null;
    }
    case "noted-target-player": {
      const noted = ctx.source !== undefined ? state.objects[ctx.source]?.notedTarget : undefined;
      return noted !== undefined ? [noted.player] : null;
    }
    case "opponents-dealt-damage-by-source-this-game": {
      const object = ctx.source !== undefined ? state.objects[ctx.source] : undefined;
      if (object === undefined) return null;
      const damaged = damagedPlayersBy(state, object.id, object.zoneChangeCount ?? 0, false);
      return opponentsOf(state, controller).filter((p) => damaged.includes(p));
    }
    case "enchanted-player": {
      const enchanted = ctx.source !== undefined ? state.objects[ctx.source]?.attachedToPlayer : undefined;
      return enchanted !== undefined ? [enchanted] : null;
    }
    case "other-chosen-player": {
      const object = ctx.source !== undefined ? state.objects[ctx.source] : undefined;
      const pair = [object?.chosenPlayer, object?.otherChosenPlayer];
      const other = pair.find((p) => p !== undefined && p !== ctx.triggerPlayer);
      return other !== undefined && ctx.triggerPlayer !== undefined && pair.includes(ctx.triggerPlayer) ? [other] : null;
    }
    case "trigger-controller": {
      const object = ctx.triggerObject !== undefined ? state.objects[ctx.triggerObject] : undefined;
      return object !== undefined ? [object.controller] : null;
    }
    case "opponents-of-trigger-controller": {
      const object = ctx.triggerObject !== undefined ? state.objects[ctx.triggerObject] : undefined;
      return object !== undefined ? opponentsOf(state, object.controller) : null;
    }
  }
}

/** `worth` done to each of `players`, from `me`'s seat: all of it if it's
 * `me`, the negation shared across the opponents otherwise. */
function onPlayers(players: readonly PlayerId[] | null, worth: number, ctx: WorthContext): number {
  if (players === null) return 0;
  const opponents = Math.max(1, opponentsOf(ctx.state, ctx.me).length);
  let total = 0;
  for (const p of players) total += p === ctx.me ? worth : -worth / opponents;
  return total;
}

/** The cards `player` would lose by discarding all of their hand that
 * `filter` takes: the spell being cast is out of it by then, and of a hand we
 * can't see, half are taken to match. */
function cardsThrown(filter: CardFilter | undefined, player: PlayerId, ctx: WorthContext): number {
  const hand = (ctx.state.zones.perPlayer[player]?.hand ?? []).filter((id) => id !== ctx.source);
  const { cards } = ctx;
  if (filter === undefined) return hand.length;
  if (player !== ctx.me || cards === undefined) return hand.length / 2;
  return hand.filter((id) => matchesFilter(ctx.state, cards, id, filter, { you: ctx.controller })).length;
}

/** A player losing `amount` life, as a (negative) worth to them. */
function lifeLoss(state: GameState, player: PlayerId, amount: number): number {
  const life = state.players[player]?.life ?? 0;
  const safe = Math.max(0, Math.min(amount, life - LIFE_DANGER_AT));
  return -(safe * LIFE_POINT + (amount - safe) * LIFE_POINT_IN_DANGER);
}

/** Life lost by each of `players`, from `me`'s seat. */
function lifeLossTo(players: readonly PlayerId[] | null, amount: number, ctx: WorthContext): number {
  if (players === null) return 0;
  const opponents = Math.max(1, opponentsOf(ctx.state, ctx.me).length);
  let total = 0;
  for (const p of players) {
    const loss = lifeLoss(ctx.state, p, amount);
    total += p === ctx.me ? loss : -loss / opponents;
  }
  return total;
}

type Sweep = Extract<
  EffectSpec,
  { readonly kind: "destroy-all" | "damage-all" | "exile-all" | "return-to-hand-all" | "sacrifice-all" | "modify-pt-all" }
>;

/** How many cards the controller owns in exile that `filter` takes — a
 * face-down one only by what it still shows (`ownerOnly`, rule 406.3a). */
function exiledToHandCount(filter: CardFilter, ctx: WorthContext): number {
  const cards = ctx.cards;
  if (cards === undefined) return 0;
  return ctx.state.zones.shared.exile.filter((id) => {
    const card = ctx.state.objects[id];
    if (card === undefined || card.kind !== "card" || card.owner !== ctx.controller) return false;
    if ((card.exiledFaceDown !== undefined || card.foretold === true) && !ownerOnly(filter)) return false;
    return matchesFilter(ctx.state, cards, id, filter, { you: ctx.controller });
  }).length;
}

/**
 * Mass removal, as the board stands: what it takes from the opponents, shared
 * across them, less what it takes from `me` — a permanent the removal's 4, a
 * token 1. Crux of Fate's "destroy all Dragon creatures" with Dragons on our
 * side only is nine permanents of ours for nothing, and a bot that read every
 * sweep as 0 cast it (reported from a live game, 2026-11-14). Only what the
 * text decides alone: a sweep narrowed by a target, by who its source damaged
 * or to one player's side, or dealing an amount read off the game, is 0 —
 * unknown, as the module comment has it. An indestructible permanent survives
 * a destroy and a creature with it any damage (rule 702.12b), another creature
 * damage short of lethal (its toughness, or its power under Zilortha —
 * `lethalDamageLeft`).
 */
function sweepWorth(effect: Sweep, ctx: WorthContext): number {
  const cards = ctx.cards;
  if (cards === undefined || ("controlledByTarget" in effect && effect.controlledByTarget !== undefined)) return 0;
  if (effect.kind === "destroy-all" && effect.onlyControllersDamagedBySource === true) return 0;
  if (effect.kind === "damage-all" && (effect.whose !== undefined || effect.from !== undefined)) return 0;
  // Each player sacrificing every one (All Is Dust); a sacrifice by some
  // players only is unread.
  if (effect.kind === "sacrifice-all" && effect.who !== "each-player") return 0;
  if (effect.kind === "modify-pt-all" && effect.controlledByPlayer !== undefined) return 0;
  // -N/-N to all kills as N damage does, to a creature's toughness less its
  // damage (rules 704.5f, 704.5g); an amount read off the game (Toxic
  // Deluge's X) is unknown, so 0.
  const damage =
    effect.kind === "damage-all"
      ? effect.amount
      : effect.kind === "modify-pt-all"
        ? typeof effect.toughness === "number" && effect.toughness < 0
          ? -effect.toughness
          : null
        : 0;
  if (typeof damage !== "number") return 0;
  const { state, me } = ctx;
  const opponents = Math.max(1, opponentsOf(state, me).length);
  const sparesSource =
    (effect.kind === "destroy-all" || effect.kind === "damage-all" || effect.kind === "modify-pt-all") && effect.exceptSource === true;
  let worth = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || (sparesSource && id === ctx.source)) continue;
    if (!matchesFilter(state, cards, id, effect.filter, { you: ctx.controller })) continue;
    const c = computeCharacteristics(state, cards, id);
    if ((effect.kind === "destroy-all" || effect.kind === "damage-all") && c.keywords.has("indestructible")) continue;
    if (effect.kind === "damage-all" || effect.kind === "modify-pt-all") {
      if (!c.types.includes("creature") || damage < lethalDamageLeft(c, object.damageMarked ?? 0)) continue;
    }
    const value = object.isToken === true ? (object.stackCount ?? 1) : SLOT_WORTH[2];
    worth += object.controller === me ? -value : value / opponents;
  }
  return worth;
}

/** The permanent a `"source"`/`"trigger-object"`/`"attached"`/`"chosen"`
 * reference names — `"attached"` as the source is attached now, `"chosen"`
 * the source's chosen permanent. */
function objectRef(ref: ObjectRef, ctx: WorthContext): ObjectId | undefined {
  if (ref === "source") return ctx.source;
  if (ref === "trigger-object") return ctx.triggerObject;
  if (ref === "attached") {
    const host = ctx.source !== undefined ? ctx.state.objects[ctx.source]?.attachedTo : undefined;
    return host ?? undefined;
  }
  if (ref === "chosen") {
    return ctx.source !== undefined ? ctx.state.objects[ctx.source]?.chosenPermanent?.id : undefined;
  }
  return undefined;
}

/** Something good (`worth` > 0) or bad done to a permanent named by
 * `"source"`/`"trigger-object"`, counted for whoever controls it. Numbered
 * slots are the targets, already counted. */
function onObjectRef(ref: ObjectRef, worth: number, ctx: WorthContext): number {
  const id = objectRef(ref, ctx);
  const object = id !== undefined ? ctx.state.objects[id] : undefined;
  if (object === undefined) return 0;
  return onPlayers([object.controller], worth, ctx);
}

/** The worth of the effect's targets as chosen: each slot's deciding effect
 * done to whichever side its target is on. */
function targetsWorth(effect: EffectSpec, ctx: WorthContext): number {
  // Read with `me`'s deck bias: to a self-mill deck, milling itself is help.
  const strengths = slotStrengths(effect, ctx.targets.length, polarityBias(ctx.state, ctx.me));
  const opponents = Math.max(1, opponentsOf(ctx.state, ctx.me).length);
  let total = 0;
  strengths.forEach((strength, slot) => {
    const target = ctx.targets[slot];
    if (strength === null || target === undefined) return;
    // Harm to a card in a graveyard or exile is a nibble, not removal:
    // exiling one card from a graveyard reads as `exile`, which is decisive
    // for a permanent. (Taking a card from there — reanimation — isn't harm.)
    const zone = target.kind === "object" ? ctx.state.objects[target.object]?.zone : undefined;
    const offBoard = zone !== undefined && zone !== "battlefield" && zone !== "stack";
    const weight = offBoard && strength.polarity === "harm" ? 0 : strength.weight;
    const worth = SLOT_WORTH[weight];
    const side = sideOf(ctx.state, target, ctx.me);
    if (side === null) return;
    switch (strength.polarity) {
      case "take":
        total += worth;
        break;
      case "help":
        total += side === "own" ? worth : -worth / opponents;
        break;
      case "harm":
        total += side === "own" ? -worth : worth / opponents;
        break;
      case "either":
        break;
    }
  });
  return total;
}

/**
 * What a protection grant's quality is worth beyond the grant itself (its
 * target slot is read as help already): an opponent's spell or ability on the
 * stack aimed at the protected permanent that this quality would stop (rule
 * 702.16b — it's countered on resolution, 608.2b), and a little for each
 * opposing creature it walls off (blocks, damage). What v1 weighs "the color
 * of your choice" by: every colour is the same help to the slot.
 */
function protectionWorth(
  target: ObjectRef | undefined,
  from: ProtectionQualities,
  ctx: WorthContext,
  /** Hexproof from a quality (`asHexproof`) stops only the targeting. */
  targetingOnly = false,
): number {
  const cards = ctx.cards;
  if (cards === undefined) return 0;
  const state = ctx.state;
  const ref = target === undefined ? undefined : target === "source" ? ctx.source : target === "trigger-object" ? ctx.triggerObject : undefined;
  const slot = typeof target === "number" ? ctx.targets[target] : undefined;
  const protectedId = ref ?? (slot?.kind === "object" ? slot.object : undefined);
  if (protectedId === undefined) return 0;
  const owner = state.objects[protectedId]?.controller ?? ctx.controller;
  const opponents = new Set(opponentsOf(state, owner));
  const stops = (id: ObjectId): boolean => protectionQualitiesMatch(state, cards, owner, from, permanentSource(state, cards, id));
  let worth = 0;
  for (const id of state.zones.shared.stack) {
    const item = state.objects[id];
    if (item === undefined || !opponents.has(item.controller)) continue;
    if (!(item.targets ?? []).some((t) => t?.kind === "object" && t.object === protectedId)) continue;
    const from = item.kind === "ability" ? item.sourceObjectId : id;
    if (from !== null && stops(from)) worth += SLOT_WORTH[2];
  }
  if (!targetingOnly) {
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || !opponents.has(object.controller)) continue;
      if (!computeCharacteristics(state, cards, id).types.includes("creature")) continue;
      if (stops(id)) worth += 0.1;
    }
  }
  return sideOf(state, { kind: "object", object: protectedId }, ctx.me) === "own" ? worth : -worth;
}

/** Whether `effect` has its controller sacrifice or discard what they don't have. */
function givesUpNothing(effect: EffectSpec, ctx: WorthContext): boolean {
  const { state, cards, controller } = ctx;
  if (effect.kind === "discard") return effect.target === "you" && state.zones.perPlayer[controller].hand.length === 0;
  if (effect.kind !== "sacrifice" || effect.who !== "you" || cards === undefined) return false;
  return sacrificeOptions(effect, effect.filter, controller, ctx, cards).length === 0;
}

/**
 * A sequence's parts, added up. "Sacrifice an artifact. If you do, draw two
 * cards" (Vision of Love) with no artifact does neither. Where what follows
 * reads the one permanent sacrificed (Disciple of Freyalise's "gain X life and
 * draw X cards, where X is that creature's power"), its controller gives up
 * the one that comes out best: read at a card for any creature, six cards for
 * a 6/4 looked like one.
 */
function sequenceWorth(effects: readonly EffectSpec[], given: WorthContext): number {
  let ctx = given;
  let gaveNothing = false;
  let total = 0;
  for (const [i, e] of effects.entries()) {
    if (givesUpNothing(e, ctx)) {
      gaveNothing = true;
      if (e.kind === "sacrifice") ctx = { ...ctx, gaveUp: [] };
      continue;
    }
    if (gaveNothing && e.kind === "conditional" && e.condition.kind === "this-way") continue;
    const rest = effects.slice(i + 1);
    if (e.kind === "sacrifice" && e.who === "you" && e.count === 1 && e.andEach === undefined && ctx.cards !== undefined && readsSacrificed(rest)) {
      const seat = ctx;
      const worths = sacrificeOptions(e, e.filter, ctx.controller, ctx, ctx.cards).map(
        ({ id, loss }) => onPlayers([seat.controller], -loss, seat) + sequenceWorth(rest, { ...seat, gaveUp: [id] }),
      );
      return total + (ctx.controller === ctx.me ? Math.max(...worths) : Math.min(...worths));
    }
    total += untargetedWorth(e, ctx);
  }
  return total;
}

/**
 * What an effect is worth before its targets are chosen — a "when you do",
 * whose are as it triggers, or a trigger's mode, chosen before them (rule
 * 603.3c): each slot at the best its controller could give it, where there is
 * anything to give it.
 */
export function worthUnaimed(effect: EffectSpec, targets: readonly TargetSpec[], ctx: WorthContext): number {
  const { state, me, cards } = ctx;
  if (ctx.controller !== me) return 0;
  const source = sourcePermanent(ctx);
  // Something legal on the side the slot belongs on: ours to help, theirs to
  // harm, either to take. It was any creature there, so a "counter target
  // creature spell" counted with nothing on the stack.
  const something = (spec: TargetSpec, polarity: "help" | "harm" | "take"): boolean => {
    const wrong = polarity === "help" ? "opponent" : polarity === "harm" ? "own" : undefined;
    if (cards === undefined) {
      return state.zones.shared.battlefield.some((id) => {
        const side = sideOf(state, { kind: "object", object: id }, me);
        return side !== null && side !== wrong;
      });
    }
    const from = source !== undefined ? permanentSource(state, cards, source) : undefined;
    return legalTargets(state, cards, spec, me, from).some((ref) => sideOf(state, ref, me) !== wrong);
  };
  const slots = slotStrengths(effect, targets.length, polarityBias(state, me), targets);
  return slots.reduce((sum, slot, i) => {
    const spec = targets[i];
    if (slot === null || slot.polarity === "either" || spec === undefined) return sum;
    return something(spec, slot.polarity) ? sum + SLOT_WORTH[slot.weight] : sum;
  }, untargetedWorth(effect, ctx));
}

/** What exploiting brings: the source's own "when this creature exploits a
 * creature" (rule 702.110b), a trigger apart from the "you may sacrifice" that
 * is asked. Unread, every exploit was a creature given up for nothing. */
function exploitedWorth(ctx: WorthContext): number {
  const source = sourcePermanent(ctx);
  const object = source !== undefined ? ctx.state.objects[source] : undefined;
  if (object === undefined || ctx.cards === undefined || !ctx.cards.has(object.cardName)) return 0;
  return ctx.cards
    .get(object.cardName)
    // Not one that asks what kind of creature (Skull Skaab's "exploits a
    // nontoken creature"): which goes is chosen after this.
    .triggered.filter((t) => t.trigger.on === "exploits" && t.trigger.filter === undefined && t.effect !== null)
    .reduce((sum, t) => sum + worthUnaimed(t.effect!, t.targets, ctx), 0);
}

/** The untargeted parts: see the module comment for which kinds are read. */
function untargetedWorth(effect: EffectSpec, ctx: WorthContext): number {
  const you = [ctx.controller];
  switch (effect.kind) {
    // "For each player, choose friend or foe": the friend half (option 0) is
    // the good one on every such card, so yourself a friend, the others foes.
    case "cast-vote": {
      const choice = effect.choice;
      if (typeof choice !== "object" || !("about" in choice) || choice.about === undefined) return 0;
      return (choice.option === 0) === (choice.about === ctx.controller) ? 1 : -1;
    }
    case "sequence":
      return sequenceWorth(effect.effects, ctx);
    // A resolved replacement: what it will do instead, if it says.
    case "replacement-effect": {
      const replaced = insteadEffect("instead" in effect.replacement ? effect.replacement.instead : undefined);
      return replaced === undefined ? 0 : effectWorth(replaced.effect, ctx);
    }
    case "for-each-target":
    case "for-target":
    case "for-each-permanent":
    case "for-each-counter-kind":
    case "for-permanent":
    case "delayed-trigger":
    case "with-x":
      return untargetedWorth(effect.effect, ctx);
    // Another player does it, and "you" in it is them: "you and defending
    // player each discard a card" was two cards of ours (Eumidian Wastewaker),
    // and the seven a Wheel and Deal has an opponent draw were ours too.
    case "as-player": {
      const player = playersIn(effect.who, ctx)?.[0];
      return player === undefined ? 0 : untargetedWorth(effect.effect, { ...ctx, controller: player });
    }
    // An opponent to choose, as the question offers each: "that player" in it.
    // Read as nothing, they all tied and the first listed was chosen.
    case "about-player":
      return untargetedWorth(effect.effect, { ...ctx, triggerPlayer: effect.player });
    case "conditional":
      return untargetedWorth(effect.then, ctx);
    // A mode chosen as it resolves ("sacrifice an artifact or discard a card",
    // Vision of Love): the best of them for whoever chooses.
    case "modal": {
      const worths = effect.modes.map((mode) => untargetedWorth(mode.effect, ctx));
      return worths.length === 0 ? 0 : ctx.controller === ctx.me ? Math.max(...worths) : Math.min(...worths);
    }
    // "When you do, destroy target creature" (Terra, Herald of Hope; Grist's
    // −2): its targets are chosen as it triggers, by its controller, so each
    // slot at the best it could be given, where there is anything to give it.
    // It read as nothing, so every "you may … when you do" was turned down in
    // a look-ahead (288 cards; the ability census, 2026-12-16).
    case "reflexive-trigger":
      return worthUnaimed(effect.effect, effect.targets, ctx);
    // Join forces (Minds Aglow): our own, cast to be paid into, is worth paying
    // into; nobody else's is, nor is it with our payment turned down
    // (`progress.paying`, whose payment this is the answer to). Not at what it
    // does: everyone draws, and that reads as nothing gained.
    case "players-pay-any-amount":
      return effect.resource === "mana" &&
        effect.then !== undefined &&
        effect.progress?.paying === ctx.me &&
        ctx.controller === ctx.me
        ? CARD
        : 0;
    case "may":
      return (
        untargetedWorth(effect.effect, ctx) +
        (effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0)
      );
    case "for-each-player":
      // Myriad's "you may" for one more opponent: what it does for each said
      // yes to so far, this one among them, against the same without.
      return effect.mayEach === undefined ? 0 : (effect.saidYes?.length ?? 0) * untargetedWorth(effect.effect, ctx);
    case "grant-protection":
      return "choose" in effect.from ? 0 : protectionWorth(effect.target, effect.from, ctx, effect.asHexproof === true);
    case "return-to-hand-all":
      // From exile it's no sweep: the controller's cards there come home, a
      // card each (Flamewar, Brash Veteran's intel cards).
      if (effect.from === "exile") return onPlayers(you, CARD * exiledToHandCount(effect.filter, ctx), ctx);
      return sweepWorth(effect, ctx);
    case "destroy-all":
    case "damage-all":
    case "exile-all":
    case "sacrifice-all":
      return sweepWorth(effect, ctx);
    // -N/-N to all, a sweep (2026-12-20); a pump to all is unread, as before.
    case "modify-pt-all":
      return typeof effect.toughness === "number" && effect.toughness < 0 ? sweepWorth(effect, ctx) : 0;
    case "draw": {
      // A player named through a target ("its controller draws") is the
      // target's to judge, and the other's of "you and target opponent each".
      if (typeof effect.target === "number" || (typeof effect.who === "object" && !drawsForYou(effect.who))) return 0;
      const n = sizeHere(effect.amount, 1, ctx);
      const players = playersIn(effect.who === undefined || drawsForYou(effect.who) ? "you" : effect.who, ctx);
      if (!(players ?? []).includes(ctx.me)) return onPlayers(players, CARD * n, ctx);
      // Drawing from a library too small to draw from loses the game (rule
      // 104.3c), and each card that takes ours below `LIBRARY_RESERVE` is a
      // draw step nearer that: worth a card less, not a card more.
      // And less what our own spells and abilities already on the stack
      // will draw (`pendingLibraryLoss`): with thirty draw triggers waiting
      // above a library of sixteen, a thirty-first "you may draw" was a yes.
      const library = libraryLeft(ctx);
      if (library < n) return -100;
      const spare = Math.max(0, Math.min(n, library - LIBRARY_RESERVE));
      // And the life an opponent's Sheoldred takes for each of them.
      const toll = ctx.cards === undefined ? 0 : n * drawToll(ctx.state, ctx.cards, ctx.me);
      if (toll > 0 && toll >= (ctx.state.players[ctx.me]?.life ?? 0)) return -100;
      const mine = CARD * (spare - (n - spare)) + lifeLoss(ctx.state, ctx.me, toll);
      return mine + onPlayers((players ?? []).filter((p) => p !== ctx.me), CARD * n, ctx);
    }
    case "gain-life":
      if (effect.toControllerOfTarget !== undefined || typeof effect.who === "object") return 0;
      return onPlayers(playersIn(effect.who ?? "you", ctx), LIFE_POINT * sizeHere(effect.amount, 2, ctx), ctx);
    case "redistribute-life-totals": {
      // Once asked, what the totals given so far change, each player's
      // gain or loss from our seat (the totals not yet given are the same
      // for every answer). Before, the most we could take: the highest.
      const progress = effect.progress;
      if (progress === undefined) {
        const lives = ctx.state.turnOrder.filter((p) => !ctx.state.players[p].hasLost).map((p) => ctx.state.players[p].life);
        const mine = ctx.state.players[ctx.me]?.life ?? 0;
        return onPlayers([ctx.me], LIFE_POINT * Math.max(0, Math.max(mine, ...lives) - mine), ctx);
      }
      return progress.given.reduce((sum, life, i) => {
        const player = progress.players[i];
        const delta = life - progress.totals[i];
        return sum + onPlayers([player], delta >= 0 ? LIFE_POINT * delta : lifeLoss(ctx.state, player, -delta), ctx);
      }, 0);
    }
    case "lose-life":
      if (effect.target !== undefined || effect.toControllerOfTarget !== undefined || typeof effect.who === "object") return 0;
      return lifeLossTo(playersIn(effect.who ?? "you", ctx), sizeHere(effect.amount, 2, ctx), ctx);
    case "damage":
      if (effect.target !== undefined || effect.who === undefined || typeof effect.who === "object") return 0;
      return lifeLossTo(playersIn(effect.who, ctx), sizeHere(effect.amount, 2, ctx), ctx);
    case "discard":
      if (typeof effect.target !== "string") return 0;
      return onPlayers(playersIn(effect.target, ctx), -CARD * sizeOf(effect.amount), ctx);
    // A whole hand is a card for each in it. Unread, One with Nothing was cast
    // for nothing with six cards in hand, and a Wheel's seven were seven gained
    // whatever was thrown away for them (`bot:strength`, 2026-12-29).
    case "discard-hand": {
      if (typeof effect.who === "number") return 0;
      const players = playersIn(effect.who, ctx) ?? [];
      return players.reduce((sum, p) => sum + onPlayers([p], -CARD * cardsThrown(effect.filter, p, ctx), ctx), 0);
    }
    case "sacrifice": {
      if (effect.who === "target") return 0;
      const players = playersIn(effect.who, ctx);
      if (players === null) return 0;
      const losses = players.map((p) => sacrificeLoss(effect, p, ctx));
      // An edict with nothing to take is the card or the mode spent for
      // nothing: Simplify with no enchantment on the battlefield.
      if (effect.who !== "you" && losses.every((loss) => loss === 0)) return WASTED;
      return losses.reduce(
        (sum, loss, i) => sum + onPlayers([players[i]], -loss, ctx),
        effect.exploit === true && losses.some((loss) => loss > 0) ? exploitedWorth(ctx) : 0,
      );
    }
    // Each one's cheapest things, from wherever they are: a card each.
    case "exile-from-zones":
      return onPlayers(playersIn(effect.who ?? "you", ctx), -CARD * sizeOf(effect.count), ctx);
    case "exile": {
      // "Exile it *with this*" of one of your own cards (rule 607.2a): it is
      // set aside for the source to give back — Colfenor's Urn returns its
      // creatures, Bag of Holding its cards — so taking a "you may" is worth
      // something, where an unlinked exile of the trigger's card isn't read.
      if (effect.linked !== true || effect.target !== "trigger-object") return 0;
      const card = ctx.triggerObject !== undefined ? ctx.state.objects[ctx.triggerObject] : undefined;
      return card !== undefined && card.owner === ctx.controller ? onPlayers(you, CARD / 2, ctx) : 0;
    }
    case "blight": {
      // -1/-1 counters on one of each blighting player's creatures (rule
      // 701.68a), and what your own blight's `then` does with the creature.
      // "Target opponent blights 2": the player in that slot.
      const who = effect.who ?? "you";
      const players = playersIn(who, ctx);
      return (
        onPlayers(players, -(effect.amount === "x" ? 1 : effect.amount), ctx) +
        (who === "you" && effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0)
      );
    }
    case "bolster":
      // +1/+1 counters on one of your own creatures (rule 701.39a).
      return onPlayers(you, typeof effect.amount === "number" ? effect.amount : 1, ctx);
    case "behold":
      // Revealing a card or choosing a permanent costs nothing: what follows
      // is the worth (rule 701.4a).
      return effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0;
    case "sacrifice-source":
      return (
        onObjectRef("source", -sourceWorth(ctx), ctx) +
        (effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0)
      );
    case "create-token": {
      if (effect.who === "target-controller") return 0;
      const players = playersIn(effect.who ?? "you", ctx);
      return onPlayers(players, TOKEN * sizeHere(effect.count, 1, ctx), ctx);
    }
    // A roll is worth what its rows are on average, whatever each one's odds:
    // Delina's "you may roll again" reads as the token it's likely to make.
    case "roll-dice": {
      const rows = effect.table ?? [];
      const row = rows.reduce((sum, r) => sum + untargetedWorth(r.effect, ctx), 0) / Math.max(1, rows.length);
      return row + (effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0);
    }
    case "flip-coin": {
      // A coin that has landed is what it landed as; one yet to, the average
      // of its sides, as a roll is of its rows.
      const branches =
        effect.landed !== undefined
          ? [effect.sides === true ? (effect.landed.came === "heads" ? effect.heads : effect.tails) : effect.landed.won === true ? effect.won : effect.lost]
          : effect.sides === true
            ? [effect.heads, effect.tails]
            : [effect.won, effect.lost];
      const worth = branches.reduce((sum, b) => sum + (b === undefined ? 0 : untargetedWorth(b, ctx)), 0) / branches.length;
      return worth + (effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0);
    }
    case "create-token-copy":
      // A token copy that's ours — of our own source, or one that enters under
      // us — is a token's worth like any other: a myriad copy attacking another
      // opponent included, which v1 declined while this read as 0, so the
      // copies never swung at the rest of the table. A copy the copied
      // permanent's controller creates (`"its-controller"`) isn't read, nor
      // one a card hands to another player (Wedding Ring); nor yet one with no
      // `who` of a permanent that isn't the source, though it is ours since
      // 2026-11-25 (a bot change of its own, left to be judged).
      if (effect.who !== undefined && effect.who !== "you") return 0;
      if (
        effect.who !== "you" &&
        effect.of !== "source" &&
        // A copy of a card enters under the effect's controller.
        !(isObjectSetRef(effect.of) && isCardSet(effect.of)) &&
        !(typeof effect.of === "object" && ("eachExiled" in effect.of || "eachInGraveyard" in effect.of))
      ) {
        return 0;
      }
      return onPlayers(you, copyWorth(effect.of, ctx) * sizeOf(effect.count), ctx);
    case "search-library":
      if (effect.who !== undefined) return 0;
      // Another player's library: a card of theirs made ours (Bribery), or
      // one they lose (Extract).
      if (effect.whose !== undefined) {
        return onPlayers(you, effect.destination === "battlefield" || effect.destination === "stay" ? CARD : 0.5, ctx);
      }
      return onPlayers(you, effect.destination === "graveyard" ? 0.5 : CARD, ctx);
    case "look-and-choose":
      return onPlayers(you, effect.destination === "library-top" ? 0.5 : 1.5, ctx);
    // A card exiled this resolution put into our hand: a card, like a draw
    // but with no library to run out of. It read 0 and a bot declined every
    // card Tainted Pact offered, exiling its whole library and losing at its
    // next draw (a live game, 2026-11-23). This module can't see how many
    // were exiled, so it's a card; to a library's bottom, nothing.
    case "move-exiled-this-way":
      // Another player's own exiles back to their hand aren't ours.
      return effect.to === "hand" && effect.exiledBy === undefined ? onPlayers(you, CARD, ctx) : 0;
    // Cards exiled with leave to play them: most of a card each, less if it's
    // only for this turn, when it may be too expensive to use.
    case "impulse-exile":
      return onPlayers(you, (effect.duration === "end-of-turn" ? 0.5 : 0.75) * CARD * sizeOf(effect.amount), ctx);
    // Leave to play named cards from where they are.
    case "grant-play":
      return onPlayers(you, 0.5, ctx);
    case "return-from-graveyard":
      return onPlayers(you, CARD * (effect.count === "all" ? 2 : typeof effect.count === "number" ? effect.count : 2), ctx);
    case "put-onto-battlefield":
      return typeof effect.target === "number" ? 0 : onObjectRef(effect.target, CARD, ctx);
    case "add-mana":
      // "Target player adds …" is the target's to judge.
      if (typeof effect.target === "number") return 0;
      return onPlayers(you, 0.5, ctx);
    case "scry":
    case "surveil":
      return (
        onPlayers(you, 0.5, ctx) + (effect.then !== undefined ? untargetedWorth(effect.then, ctx) : 0)
      );
    case "untap":
      return typeof effect.target === "number" ? 0 : onObjectRef(effect.target, 0.5, ctx);
    // "Untap all creatures you control" (Vitalize), "untap that land" (Elven
    // Passage's "you may behold an Elf. If you do, untap that land"): our own
    // permanents untapped, worth what one `untap` is. It read 0, so a free
    // "you may" that untaps the land a fetch just found was declined on the
    // tie, and the land stayed tapped with a three-drop in hand (Lathril's
    // games, 2026-11-24). Only where the filter says whose they are: ours,
    // or what this effect just put onto the battlefield.
    case "untap-all":
      if (effect.who !== undefined || effect.controlledByTarget !== undefined) return 0;
      return effect.filter.controlledBy === "you" || effect.filter.thisWay !== undefined
        ? onPlayers(you, 0.5, ctx)
        : 0;
    case "explore":
    case "connive":
      if (typeof effect.target === "number") return 0;
      // Explore's choice for a nonland card (`toGraveyard`): inside the
      // library's reserve it stays on top.
      if (
        effect.kind === "explore" &&
        (effect as { readonly toGraveyard?: unknown }).toGraveyard !== undefined &&
        ctx.controller === ctx.me &&
        libraryLeft(ctx) <= LIBRARY_RESERVE
      ) {
        return -CARD;
      }
      return onObjectRef(effect.target, 0.5, ctx);
    case "add-counter":
      if (typeof effect.target === "number") return 0;
      return onObjectRef(effect.target, HARMFUL_COUNTERS.has(effect.counter) ? -1 : 1, ctx);
    // A counter that holds its permanent back, taken off: Arixmethes wakes as a
    // 12/12 when the last of its slumber counters is gone. At nothing, a bot
    // left all five on in 22 chances of 22 (a survey, 2026-12-16).
    case "remove-counter":
      if (typeof effect.target === "number" || effect.counter === undefined || !HARMFUL_COUNTERS.has(effect.counter)) return 0;
      return onObjectRef(effect.target, 1, ctx);
    // "Put a +1/+1 counter on each Plant creature you control" (Avenger of
    // Zendikar): a counter's worth on each permanent it reaches, ours for us
    // and an opponent's against. It read 0, so v1 declined the "may", and v2
    // kept that answer on any tie: Teval's bot declined the counters ten
    // times on Plants already lethal that turn (a live game, 2026-11-21).
    case "add-counter-all": {
      const cards = ctx.cards;
      if (cards === undefined) return 0;
      const sign = HARMFUL_COUNTERS.has(effect.counter) ? -1 : 1;
      let worth = 0;
      for (const id of ctx.state.zones.shared.battlefield) {
        const object = ctx.state.objects[id];
        if (object === undefined) continue;
        if (!matchesFilter(ctx.state, cards, id, effect.filter, { you: ctx.controller })) continue;
        worth += object.controller === ctx.me ? sign : -sign;
      }
      return worth;
    }
    // Adapt (rule 701.46a): +1/+1 counters on its own permanent.
    case "adapt":
      return onObjectRef("source", 1, ctx);
    case "put-counters-of":
      // Onto the tokens it just made: the controller's own.
      if (effect.target === "created") return 1;
      return typeof effect.target === "number" ? 0 : onObjectRef(effect.target, 1, ctx);
    case "move-counters": {
      // The untargeted ends (graft's "from this onto it"): a counter is worth
      // to whoever gains it, and half that lost to whoever gives it up (it's
      // often a land's or an artifact's, doing nothing where it is).
      const sign = effect.counter !== undefined && HARMFUL_COUNTERS.has(effect.counter) ? -1 : 1;
      const end = (ref: typeof effect.from, worth: number): number =>
        typeof ref === "number" || typeof ref === "object" ? 0 : onObjectRef(ref, worth, ctx);
      return end(effect.to, sign) + end(effect.from, -0.5 * sign);
    }
    case "modify-pt": {
      if (typeof effect.target === "number") return 0;
      const signOf = (a: EffectAmount): number => (typeof a === "number" ? Math.sign(a) : 1);
      const sign = signOf(effect.toughness) || signOf(effect.power);
      return onObjectRef(effect.target, sign, ctx);
    }
    case "take-extra-turn":
      return effect.target === undefined && effect.who === undefined ? onPlayers(you, 3 * CARD, ctx) : 0;
    case "skip-turn":
      // The mirror of an extra turn: a turn gone.
      if (typeof effect.who === "number") return 0;
      return onPlayers(playersIn(effect.who ?? "you", ctx), -3 * CARD * sizeOf(effect.count ?? 1), ctx);
    case "increase-speed": {
      // Speed going up is good for its player (rule 702.179): a step toward
      // max speed, whose abilities are what the cards are built around —
      // the last step most of all; past max it's nothing.
      return (playersIn(effect.who ?? "you", ctx) ?? []).reduce((total, player) => {
        const now = ctx.state.players[player]?.speed ?? 0;
        const after = Math.min(4, now + effect.amount);
        return after <= now ? total : total + onPlayers([player], after === 4 ? CARD : 0.25 * (after - now) * CARD, ctx);
      }, 0);
    }
    // The game's outcome outweighs everything else here, as decking does: a
    // win ends the game for every seat (an opponent's is ours lost), and a
    // pact left unpaid loses it.
    case "win-game":
      // "The player with the highest life total wins": nobody's in
      // particular as it's put on the stack (Celestial Convergence).
      if (effect.who !== undefined) return 0;
      return ctx.controller === ctx.me ? 100 : -100;
    case "lose-game":
      // A targeted one is read through its slot, with the other targets.
      if (effect.target !== undefined) return 0;
      return onPlayers(playersIn(effect.who ?? "you", ctx), -100, ctx);
    case "discover":
      // A card for certain — cast free, or to hand — like a draw.
      return effect.offer === undefined && effect.finish === undefined ? onPlayers(you, CARD, ctx) : 0;
    case "cascade":
      // Taking cascade's free spell: about a card, like a tutor to hand.
      return effect.finish?.cast === true ? onPlayers(you, CARD, ctx) : 0;
    case "choose-exiled-to-play": {
      // A card to play this turn — free, an opponent's (Dauthi Voidwalker).
      // Nothing, roughly, when no exiled card of another player's carries
      // a counter to pick it out by. With `linked`, any card exiled with the
      // source (Muse Vessel).
      const any = ctx.state.zones.shared.exile.some((id) => {
        const card = ctx.state.objects[id];
        if (card === undefined) return false;
        if (effect.linked === true) return card.exiledWith?.source === ctx.source;
        return card.owner !== ctx.controller && Object.keys(card.counters).length > 0;
      });
      return any ? onPlayers(you, effect.free === true ? CARD * 1.5 : CARD, ctx) : 0;
    }
    default:
      return 0;
  }
}

/**
 * Which one of `eligible` to sacrifice when `rest`, what is left of the effect
 * asking, reads it: the one that comes out best, six cards for a 6/4 before
 * two for a 2/2 (Disciple of Freyalise). `null` where nothing left does: then
 * it is only what is least missed.
 */
export function sacrificeFor(rest: EffectSpec, eligible: readonly ObjectId[], ctx: WorthContext): ObjectId | null {
  const { state, cards } = ctx;
  if (cards === undefined || !readsSacrificed([rest])) return null;
  let best: { readonly id: ObjectId; readonly worth: number } | null = null;
  for (const id of eligible) {
    const object = state.objects[id];
    if (object === undefined) continue;
    const worth = sequenceWorth([rest], { ...ctx, gaveUp: [id] }) - lossOf(object, cards);
    if (best === null || worth > best.worth) best = { id, worth };
  }
  return best?.id ?? null;
}

/** What doing `effect` is worth to `ctx.me` — see the module comment. */
export function effectWorth(effect: EffectSpec | null | undefined, ctx: WorthContext): number {
  if (effect === null || effect === undefined) return 0;
  return targetsWorth(effect, ctx) + untargetedWorth(effect, ctx);
}

/** What paying a choice's cost is worth to `payer` (never positive): its mana
 * value in mana, its life as life, its energy a little. */
export function costWorth(
  state: GameState,
  payer: PlayerId,
  cost: { readonly mana?: string; readonly life?: number; readonly energy?: number },
): number {
  const mana = cost.mana !== undefined ? manaValue(parseManaCost(cost.mana)) : 0;
  const life = cost.life !== undefined && cost.life > 0 ? lifeLoss(state, payer, cost.life) : 0;
  return -MANA_POINT * mana + life - 0.25 * (cost.energy ?? 0);
}

/** Whether a P/T change's `toughness` can be below zero: a negative number,
 * or an amount with one in it (Toxic Deluge's X times -1). Not a hyphen in its
 * words: Accelerated Mutation's "mana-value" is a pump. */
export function lowersToughness(toughness: EffectAmount): boolean {
  return typeof toughness === "number" ? toughness < 0 : /-\d/.test(JSON.stringify(toughness));
}

/** Whether every part of `effect` lasts only until end of turn — a pump, a
 * keyword grant, an animation — so that it does nothing once the turn is
 * over. Anything else (a draw, a counter, a lasting pump) is `false`. */
export function onlyUntilEndOfTurn(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  switch (effect.kind) {
    case "sequence":
      return effect.effects.length > 0 && effect.effects.every(onlyUntilEndOfTurn);
    // -N/-N until end of turn kills what it takes to toughness 0 (rule
    // 704.5f), for good: removal, not a pump. Read as one, Toxic Deluge held
    // for after combat was refused there as wasted (2026-12-20), and a
    // targeted -5/-5 at an opponent's end step the same.
    case "modify-pt":
    case "modify-pt-all":
      return effect.duration === "end-of-turn" && !lowersToughness(effect.toughness);
    case "switch-pt":
    case "grant-keyword":
    case "grant-keyword-all":
    case "grant-protection":
    case "grant-activated-of":
    case "become":
      return effect.duration === "end-of-turn";
    case "exchange-stat":
      return effect.duration === "end-of-turn" || effect.duration === "until-end-of-combat";
    // Not `player-effect` or `timed-static` this turn: a rule for the rest of
    // the turn ("you may cast spells from your hand this turn without paying
    // their mana costs", "players can't gain life this turn") still matters
    // after combat, where a pump no longer does.
    // "Until end of turn, you may cast …" (Idol of Endurance).
    case "player-effect":
      return effect.mayPlay?.linked === true;
    // Matters only to this turn's combat damage (Gurzigost).
    case "assign-as-though-unblocked":
      return true;
    // "Target creature can't be regenerated this turn" (Hurr Jackal) alone.
    case "cant-regenerate":
      return true;
    // "If it's an artifact creature, it gains trample until end of turn"
    // (Built to Smash): no more lasting than what it does either way.
    case "conditional":
      return onlyUntilEndOfTurn(effect.then) && (effect.else === undefined || onlyUntilEndOfTurn(effect.else));
    default:
      return false;
  }
}

/** Whether a `draw`'s `who` is its controller, alone or with another ("you and
 * target opponent each draw a card"), as a definition says it. */
export function drawsForYou(who: unknown): boolean {
  return who === undefined || who === "you" || (typeof who === "object" && who !== null && "youAnd" in who);
}

/**
 * How many cards `effect` takes off its controller's own library whether
 * they like it or not: every "draw N" and "mill N" in it that is theirs and
 * isn't a "may", with a plain number for N. A read of the definition, for
 * asking whether a play would run the library out (`entersLibraryLoss`,
 * `HeuristicBotController.runsLibraryOut`); anything it can't read counts 0.
 * Of parts of which only one happens (`alternativesIn`: "draw two, or three
 * if …"), the one that takes the most. With `drawsOnly`, the draws alone
 * (`drawsTooDear`).
 */
export function forcedLibraryLoss(effect: unknown, drawsOnly = false): number {
  if (effect === null || typeof effect !== "object") return 0;
  if (Array.isArray(effect)) return effect.reduce((n: number, part) => n + forcedLibraryLoss(part, drawsOnly), 0);
  const node = effect as Record<string, unknown>;
  if (node.optional === true || node.kind === "may" || node.kind === "each-player-may") return 0;
  const mine = (who: unknown): boolean => drawsForYou(who) || who === "each-player";
  if (node.kind === "draw" && typeof node.amount === "number" && node.target === undefined && mine(node.who)) {
    return node.amount;
  }
  if (node.kind === "mill" && typeof node.amount === "number" && mine(node.target)) return drawsOnly ? 0 : node.amount;
  const either = alternativesIn(node);
  let total = 0;
  for (const parts of either.groups) total += Math.max(...parts.map((part) => forcedLibraryLoss(part, drawsOnly)));
  for (const [key, value] of Object.entries(node)) {
    if (key === "filter" || key === "condition" || either.keys.has(key)) continue;
    if (value !== null && typeof value === "object") total += forcedLibraryLoss(value, drawsOnly);
  }
  return total;
}

/**
 * The cards the spells and abilities of `me`'s already on the stack will take
 * off its library as they resolve (`forcedLibraryLoss`, once for each of the
 * identical triggers one stands for; a permanent spell's own "when this
 * enters" too). What is left of a library is less these: a
 * Bello, Bard of the Brambles deck with Eidolon of Blossoms, Garruk's
 * Uprising and Guardian Project out put permanent after permanent in with
 * Kodama of the East Tree, each one three more draws on the stack, and
 * answered every "you may" by the library's size alone. Forty-three cards
 * went in one main phase, and it lost at 30 life with 33 cards in hand (an
 * EDHREC average deck, 2026-12-19).
 */
export function pendingLibraryLoss(state: GameState, registry: CardRegistry, me: PlayerId): number {
  let loss = 0;
  for (const id of state.zones.shared.stack) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me) continue;
    loss += forcedLibraryLoss(stackEffectOf(registry, object)) * (object.stackCount ?? 1);
    if (object.kind !== "card" || !registry.has(rulesTextName(object))) continue;
    const def = registry.get(rulesTextName(object));
    if (!def.types.includes("instant") && !def.types.includes("sorcery")) loss += entersLibraryLoss(def);
  }
  return loss;
}

/** `ctx.me`'s library, less what the stack is already taking of it. */
function libraryLeft(ctx: WorthContext): number {
  const library = ctx.state.zones.perPlayer[ctx.me]?.library.length ?? 0;
  return ctx.cards === undefined ? library : library - pendingLibraryLoss(ctx.state, ctx.cards, ctx.me);
}

/** What `def`'s own "when this enters" triggers take off its controller's
 * library (`forcedLibraryLoss`): Uro's draw, Stitcher's Supplier's three. */
export function entersLibraryLoss(def: CardDefinition, drawsOnly = false): number {
  let total = 0;
  for (const ability of def.triggered ?? []) {
    const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
    if (trigger.on !== "enters-battlefield" || trigger.who !== "self") continue;
    if ((ability as { readonly optional?: unknown }).optional === true) continue;
    total += forcedLibraryLoss(ability.effect, drawsOnly);
  }
  return total;
}

/** Whether `effect` puts every creature card in its controller's graveyard
 * onto the battlefield at once (Living Death's exile, sacrifice, return). */
export function returnsWholeGraveyard(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined || effect.kind !== "sequence") return false;
  return (
    effect.effects.some((e) => e.kind === "exile-graveyard" && e.target === "each-player") &&
    effect.effects.some((e) => e.kind === "put-exiled-this-way-onto-battlefield")
  );
}

/** What a `prohibit` may forbid and still be nothing but a guard on its
 * controller's own life: Angel's Grace's "you can't lose the game this turn
 * and your opponents can't win the game this turn". */
const GUARD_ACTS: ReadonlySet<string> = new Set(["lose-game", "win-game"]);

/**
 * Whether every part of `effect` only keeps its controller from losing until
 * end of turn: a floor under their life (`damageLifeFloor`), protection for
 * the player, "you can't lose the game this turn" (Angel's Grace). It does
 * nothing unless something would have cost them the game or life this turn,
 * so it is held for that (`guardCanMatter`), where a pump is cast for the
 * attack to come.
 */
export function onlyGuardsPlayerThisTurn(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  switch (effect.kind) {
    case "sequence":
      return effect.effects.length > 0 && effect.effects.every(onlyGuardsPlayerThisTurn);
    case "player-effect": {
      if (effect.duration !== "end-of-turn") return false;
      const said = Object.keys(effect).filter((key) => key !== "kind" && key !== "duration");
      return said.length > 0 && said.every((key) => key === "damageLifeFloor" || key === "protectionFromEverything");
    }
    case "prohibit":
      return (
        effect.duration === "end-of-turn" &&
        effect.prohibits.length > 0 &&
        effect.prohibits.every((p) => GUARD_ACTS.has(p.act))
      );
    default:
      return false;
  }
}

/**
 * Whether a guard on `me` for the rest of this turn (`onlyGuardsPlayerThisTurn`)
 * could matter now: something of an opponent's is on the stack, or it is an
 * opponent's combat. On our own turn with an empty stack nothing is coming
 * that it would stop (Angel's Grace cast in its own main phase on 25 life,
 * a live game, 2026-11-21).
 */
export function guardCanMatter(state: GameState, me: PlayerId): boolean {
  const theirs = state.zones.shared.stack.some((id) => {
    const controller = state.objects[id]?.controller;
    return controller !== undefined && controller !== me;
  });
  if (theirs) return true;
  return COMBAT_STEPS.has(state.turn.step) && activePlayerOf(state) !== me;
}

/** What an effect of no use outside a combat waits for (`combatOnly`):
 * creatures attacking, the combat damage they are about to deal, or any
 * damage about to be dealt to its controller. */
export type CombatOnly = "attackers" | "combat-damage" | "damage";

/** Whether `amount` counts attacking creatures ("X is the number of creatures
 * attacking you"): 0 while none attacks. */
export function countsAttackers(amount: unknown): boolean {
  if (amount === null || typeof amount !== "object") return false;
  if ("attackingPlayer" in amount) return true;
  return "countOf" in amount && onlyCombatants(amount.countOf);
}

/** Whether `filter` takes only creatures that are attacking or blocking. */
const onlyCombatants = (filter: unknown): boolean => {
  if (filter === null || typeof filter !== "object") return false;
  const { attacking, blocking } = filter as { readonly attacking?: unknown; readonly blocking?: unknown };
  return attacking === true || blocking === true;
};

/**
 * Whether `effect` does nothing without a combat, and what it waits for there.
 *
 * - `"attackers"`: all it does is done to creatures attacking or blocking, or
 *   counts them (Aetherize, Aetherspouts, Settle the Wreckage, Flurry of
 *   Wings, Rally the Forces).
 * - `"combat-damage"`: some of it prevents combat damage, and no part of it
 *   does anything without one (Fog, Tangle, Arachnogenesis, Spore Frog).
 * - `"damage"`: it prevents damage to its controller, combat or not
 *   (Comeuppance, Deflecting Palm).
 *
 * `null` for anything else, one instruction of its own being enough (Druid's
 * Deliverance populates, Riot Control gains life). An instruction that only
 * goes on from what the others did ("that many basic land cards") doesn't
 * count either way. v1 casts what it can, so out of time Narset's bot cast
 * Aetherize after its own combat with nothing attacking (the user's Liliana
 * game, 352VY-1 turn 34, 2026-12-15).
 */
export function combatOnly(effect: EffectSpec | null | undefined): CombatOnly | null {
  const read = (e: EffectSpec): CombatOnly | "follows" | null => {
    switch (e.kind) {
      case "sequence": {
        const parts = e.effects.map(read);
        if (parts.some((part) => part === null)) return null;
        return (["damage", "combat-damage", "attackers"] as const).find((waits) => parts.includes(waits)) ?? "follows";
      }
      case "prevent-all-combat-damage":
        return "combat-damage";
      case "damage-rule":
        if (e.to?.players !== "you" || (e.duration ?? "end-of-turn") !== "end-of-turn") return null;
        return e.combat === true ? "combat-damage" : e.combat === undefined ? "damage" : null;
      case "prevent-damage-from-chosen-source":
        return e.to === "you" || e.to === "your-side" ? "damage" : null;
      case "prevent-damage-to-you":
        return "damage";
      case "exile-all":
      case "destroy-all":
      case "return-to-hand-all":
      case "tap-all":
      case "damage-all":
      case "modify-pt-all":
      case "grant-keyword-all":
      case "add-counter-all":
        if (onlyCombatants(e.filter)) return "attackers";
        break;
      case "put-on-libraries":
        if (typeof e.what === "object" && "all" in e.what && onlyCombatants(e.what.all)) return "attackers";
        break;
      default:
        break;
    }
    const fields = e as unknown as { readonly count?: unknown; readonly amount?: unknown };
    if (countsAttackers(fields.count ?? fields.amount)) return "attackers";
    return JSON.stringify(e).includes('"thisWay"') ? "follows" : null;
  };
  if (effect === null || effect === undefined) return null;
  let known = combatOnlyMemo.get(effect);
  if (known === undefined) {
    const waits = read(effect);
    known = waits === "follows" ? null : waits;
    combatOnlyMemo.set(effect, known);
  }
  return known;
}

/** The keywords `effect` gives the ability's own source until end of turn,
 * when that is all it does (Mothdust Changeling's flying); `null` when it
 * does anything else. */
export function keywordsForSource(effect: EffectSpec | null | undefined): readonly Keyword[] | null {
  if (effect === null || effect === undefined) return null;
  if (effect.kind === "sequence") {
    const parts = effect.effects.map(keywordsForSource);
    return parts.length === 0 || parts.includes(null) ? null : parts.flatMap((part) => part ?? []);
  }
  if (effect.kind !== "grant-keyword" || effect.target !== "source" || effect.duration !== "end-of-turn") return null;
  return [effect.keyword];
}

const combatOnlyMemo = new WeakMap<EffectSpec, CombatOnly | null>();

/** Whether what a {@link combatOnly} effect waits for is there: a creature
 * attacking, or for damage of any kind also something of an opponent's on the
 * stack. A fog works cast ahead of the attack, and no better. */
export function combatCanMatter(state: GameState, me: PlayerId, waits: CombatOnly): boolean {
  const attacked = state.zones.shared.battlefield.some((id) => (state.objects[id]?.attacking ?? null) !== null);
  return attacked || (waits === "damage" && guardCanMatter(state, me));
}

/** Combat, any player's: where an until-end-of-turn pump changes damage or
 * a block. */
const COMBAT_STEPS: ReadonlySet<string> = new Set([
  "begin-combat",
  "declare-attackers",
  "declare-blockers",
  "combat-damage",
]);

/**
 * Whether an until-end-of-turn effect used now could matter to `me`: in
 * combat, in my own first main phase (a pump or an animation that sets up an
 * attack), or in answer to something on the stack. Anywhere else it's gone
 * before it does anything — and the mana it costs is mana not spent on a
 * spell. On seed 50 v2 spent every land and Treasure in its upkeep on Lathliss,
 * Dragon Queen's "+1/+0 until end of turn" and cast nothing that turn: its
 * rollout plays its own seat passively, so mana it would have cast spells
 * with looked free.
 */
export function temporaryEffectCanMatter(
  state: GameState,
  me: PlayerId,
  options: { readonly ignoreStack?: boolean } = {},
): boolean {
  if (options.ignoreStack !== true && state.zones.shared.stack.length > 0) return true;
  if (COMBAT_STEPS.has(state.turn.step)) return true;
  return state.turn.step === "precombat-main" && activePlayerOf(state) === me;
}

/** Does this effect counter a spell? Anywhere in the tree. */
export function countersASpell(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(countersASpell);
  if ((effect as { readonly kind?: unknown }).kind === "counter") return true;
  return Object.values(effect).some((value) => value !== null && typeof value === "object" && countersASpell(value));
}

/** Whether an effect aimed through `targets` takes a target spell off the
 * stack without countering it: exiles it (Mindbreak Trap, Aven Interrupter)
 * or returns it to its owner's hand (Reprieve, Venser, Shaper Savant). */
export function takesASpell(targets: readonly unknown[], effect: unknown): boolean {
  if (!targets.some((spec) => JSON.stringify(spec).includes("spell"))) return false;
  const takes = (node: unknown): boolean => {
    if (node === null || typeof node !== "object") return false;
    if (Array.isArray(node)) return node.some(takes);
    const { kind, target } = node as { readonly kind?: unknown; readonly target?: unknown };
    if ((kind === "exile" || kind === "return-to-hand") && typeof target === "number") return true;
    return Object.values(node).some(takes);
  };
  return takes(effect);
}

const entersToCounterMemo = new WeakMap<CardDefinition, boolean>();

/**
 * Whether `def` is a permanent whose own "enters" trigger counters a target
 * spell — Transcendent Dragon, Mystic Snake, Frilled Mystic. Cast with
 * nothing to counter, the trigger has no target and is removed (rule
 * 603.3d), so the card is a counterspell with a body, held for an
 * opponent's spell like one.
 */
export function entersToCounter(def: CardDefinition): boolean {
  let found = entersToCounterMemo.get(def);
  if (found === undefined) {
    found = def.triggered.some(
      (t) =>
        t.trigger.on === "enters-battlefield" &&
        t.trigger.who === "self" &&
        ((t.targets.some((spec) => spec === "spell" || (typeof spec === "object" && spec.kind === "spell")) &&
          countersASpell(t.effect)) ||
          // Or takes it off the stack another way: Venser, Shaper Savant's
          // "spell or permanent", Aven Interrupter's exile (2026-12-20).
          takesASpell(t.targets, t.effect)),
    );
    entersToCounterMemo.set(def, found);
  }
  return found;
}
