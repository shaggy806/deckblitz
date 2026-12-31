/**
 * A `PlayerController` supplies the decisions the rules require of a player.
 *
 * `act(view)` is the single entry point: when `view.state.awaiting` is set the
 * controller must return the matching declaration, otherwise it returns any
 * legal priority action. The base classes implement `act` by delegating to the
 * per-decision methods below, so subclasses only override what they care about.
 */

import { cardFlowGain, isCardFlow } from "./card-flow.js";
import type {
  Action,
  AttackerDeclaration,
  BlockerDeclaration,
  ChosenTargets,
  LegalAction,
  TapCostOffer,
} from "./actions.js";
import { abilityLifeCost, activatesFrom, costLosesSource, isEquipAbility, isManaAbility, sacrificeCostParts, sacrificeCostReadsX } from "./abilities.js";
import type { ActivatedAbility, TriggeredAbility } from "./abilities.js";
import { convokeProofFor, defaultTapPicks, delvePicks, echoedChoices, fillModes, fitModeSet, tapCountForModes, tapPicksPower, tapShareChoices } from "./actions.js";
import { attackIsFree, taxOn } from "./combat/attacking.js";
import { obeyingLure } from "./combat/blocking.js";
import { defendingPlayerOf, whyCannotAttack } from "./combat/eligibility.js";
import { defaultAssignment } from "./combat/damage.js";
import { deckBias, polarityBias } from "./deck-bias.js";
import { manaValueOfObject, matchesFilter } from "./filter.js";
import type { CardFilter } from "./filter.js";
import type { CardDefinition, Keyword, StaticCondition } from "./cards/define.js";
import { actionTexts, offerTexts } from "./cast-text.js";
import { decisionFor, mayActOn, randomAnswerFor } from "./decisions/registry.js";
import { keepMostPower } from "./decisions/choose-permanents.js";
import { defaultVenture } from "./decisions/venture.js";
import { bestPileFor, bestSeparationFor } from "./decisions/shared/piles.js";
import { defaultCounterRemovals } from "./decisions/remove-counters.js";
import type { CounterRemoval, CounterRemovalOffer } from "./decisions/remove-counters.js";
import type { VentureAnswer, VentureOffer } from "./decisions/venture.js";
import type { RandomSource } from "./decisions/contract.js";
import {
  assignedCombatDamage,
  blockLimitOf,
  combatDamageOf,
  computeCharacteristics,
  computedCacheMemo,
  effectiveSubtypes,
  hasManaAbility,
  invalidateComputedCache,
  lethalDamageLeft,
  playerProtectedFrom,
  spellCantBeCountered,
  staticConditionMet,
  withComputedCache,
} from "./characteristics.js";
import { CardRegistry } from "./cards/card-registry.js";
import { defaultRegistry } from "./cards/default-registry.js";
import { isNameableAs } from "./card-names.js";
import { namedDigIn, nameToDigFor, offeredByDig, pressesOn, takesOffered } from "./bot/dig.js";
import { aimedDraw, enoughX, manaPayableNow, openForWard, xIsAPayment } from "./bot/enough-x.js";
import { castOrderWorth } from "./bot/cast-order.js";
import { givesUpToPay, givesUpX, massWorthAt, relevantXs } from "./bot/relevant-x.js";
import { withoutRunawayCopies } from "./bot/runaway-copies.js";
import { journalTotal } from "./journal.js";
import { maxHandSize } from "./max-hand-size.js";
import { qualityIfAdded } from "./bot/hand-worth.js";
import { isColoured, manaOnlyFromLinkedCards } from "./bot/linked-mana.js";
import { LANDS_WANTED, bouncesALand, chooseBottomOfHand, shouldMulligan } from "./bot/mulligan.js";
import {
  ATTACK_TO_COME, asAttacker, attackCantKill, attackKills, canBlock, combatCreatures, crackbackLethal, damageThrough, dealsCounters, hitsFor, isLethal, killsAlone,
} from "./bot/combat-math.js";
import type { CombatCreature } from "./bot/combat-math.js";
import { damageProof, damageToKill } from "./bot/damage-proof.js";
import { findsNothing } from "./bot/empty-search.js";
import { aimsAtTheirStack, asksForAnswer, ownSpellSweeps } from "./bot/asks-answer.js";
import { endsThisTurn } from "./duration.js";
import type { PlayFrom } from "./play-permission.js";
import { exilesForLater, worthLater } from "./bot/exiled-for-later.js";
import { grownAttackers, pendingGrowth } from "./bot/growth-aim.js";
import { refills, sweepsOf, takesEveryones } from "./bot/wipes.js";
import type { Sweep } from "./bot/wipes.js";
import { landsOut, textOf } from "./bot/permanents.js";
import { printedAbilityOf, printedEffectOf } from "./bot/printed-ability.js";
import { DEFAULT_WEIGHTS, scoreFeatures } from "./bot/evaluate.js";
import { decidesTheGame, engineWorthDeployed, playerFeatures } from "./bot/features.js";
import { lethalDamageTo, killsForDivision } from "./bot/divisions.js";
import { keptForDanger } from "./bot/guards.js";
import { leavesUnpayableBill } from "./bot/upkeep-bill.js";
import { legendWouldGo } from "./bot/copy-targets.js";
import { allColors, cardManaColors, castGain, colorToName, landFaces, landMakesMana, landsToFind, manaSourceColors, newColorsFirst } from "./land-colors.js";
import { scryAway } from "./scry-pick.js";
import { drawToll } from "./draw-toll.js";
import { phaseOfStep } from "./turn.js";
import { offerMana } from "./ward-price.js";
import { manaValue, parseManaCost, unitCount } from "./mana.js";
import { CARD_TYPE_CHOICES, CHOSEN_CREATURE_TYPE, substituteChosenCreatureType } from "./effects.js";
import type { EffectSpec } from "./effects.js";
import { suggestedCreatureTypes } from "./decisions/choose-creature-type.js";
import { CREATURE_TYPES } from "./creature-types.js";
import { insteadEffect } from "./replacements.js";
import {
  costWorth,
  sacrificeFor,
  effectWorth,
  entersToCounter,
  entersLibraryLoss,
  forcedLibraryLoss,
  guardCanMatter,
  combatCanMatter,
  combatOnly,
  keywordsForSource,
  onlyGuardsPlayerThisTurn,
  onlyUntilEndOfTurn,
  pendingLibraryLoss,
  returnsWholeGraveyard,
  temporaryEffectCanMatter,
  worthUnaimed,
} from "./effect-worth.js";
import type { Color, ManaCost, ManaType } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { compareNames } from "./primitives.js";
import type { StickerRef } from "./stickers.js";

/** A `separate-piles` offer — see `PlayerController.separatePiles`. */
export type SeparatePilesOffer = Extract<LegalAction, { kind: "separate-piles" }>;
/** A `choose-pile` offer — see `PlayerController.choosePile`. */
export type ChoosePileOffer = Extract<LegalAction, { kind: "choose-pile" }>;
/** A `replacement-order` offer — see `PlayerController.chooseReplacementOrder`. */
export type ReplacementOrderOffer = Extract<LegalAction, { kind: "replacement-order" }>;
/** A `choose-number` offer — see `PlayerController.chooseNumber`. */
export type ChooseNumberOffer = Extract<LegalAction, { kind: "choose-number" }>;
/** A `choose-permanent-or-player` offer — see `PlayerController.choosePermanentOrPlayer`. */
export type ChoosePermanentOrPlayerOffer = Extract<LegalAction, { kind: "choose-permanent-or-player" }>;
/** A `put-sticker` offer — see `PlayerController.putSticker`. */
export type PutStickerOffer = Extract<LegalAction, { kind: "put-sticker" }>;
/** A `put-sticker` answer: the sticker (none, `null`) and, for a name
 * sticker, its place. */
export interface StickerAnswer {
  readonly sticker: StickerRef | null;
  readonly position: number;
}
import type { EnterAttackingChoice, GameObject, GameState, OverPlaneswalker, TriggerOrderEntry } from "./state.js";
import { activePlayerOf, adventurerOf, POISON_LETHAL, printedCardName, rulesTextName } from "./state.js";
import {
  anyNumberSlot,
  concatModeSpecs,
  groupBounds,
  groupReadsX,
  isOptionalSpec,
  slotOptions,
  targetsFillable,
  targetSpans,
  withRequiredTarget,
} from "./target.js";
import type { ResolvedTargets, TargetFacts, TargetRef, TargetSpec } from "./target.js";
import { legalTargets, stateTargetFacts } from "./targeting.js";
import { DUNGEONS } from "./cards/dungeons.js";
import type { DungeonDefinition, DungeonRoom } from "./cards/dungeons.js";
import { distinctTargetCount, fitModalXGroup, fitTargetCount, maxXForTargets, minXForTargets, targetsWithinTaxes } from "./target-count.js";
import {
  amountSign,
  auraPolarity,
  damageLands,
  modalPolarities,
  effectTargetDamage,
  offerCopySlots,
  offerDamage,
  manaPerTurn,
  offerPolarities,
  onlyCopies,
  onlyWrongSide,
  pendingTargetDamage,
  pendingTargetStopsLifeGain,
  effectSlotDamage,
  lifeGainWorth,
  planDamage,
  aimedAtByOurStack,
  pendingTargetPolarities,
  pendingTargetRemakes,
  withoutIdleCounters,
  rankTargets,
  sideOf,
  stackEffectOf,
  slotPolarities,
  slotStrengths,
  staticLeans,
  tapGrantAura,
  tapGrantValue,
  targetValue,
  waitingTriggerDamage,
} from "./target-polarity.js";
import type { Polarity } from "./target-polarity.js";
import { isAttachResolved } from "./attachments.js";
import { hasSubtype } from "./subtypes.js";
import { COMMANDER_DAMAGE_LETHAL } from "./view.js";

export type { AttackerDeclaration, BlockerDeclaration };

export interface ControllerView {
  readonly state: GameState;
  readonly player: PlayerId;
  /** Everything this player may legally do right now. */
  legalActions(): readonly LegalAction[];
  /** Those of them that activate an ability with a target, mana abilities
   * aside, in the same order — without working out the casts, which are most
   * of a list's cost (`standingKill`, asked at every window of a simulated
   * combat). Optional, as `legalActionsAfter`: `legalActions` has them all. */
  targetedActivations?(): readonly LegalAction[];
  /** Who controls a target and its power, for a relation among targets
   * ("controlled by different players", "total power 10 or less") — see
   * {@link TargetFacts}. Optional: a view built outside a `Game` may not
   * have them, and a chooser then narrows by those relations not at all. */
  readonly targetFacts?: TargetFacts;
  /**
   * What this player could legally do if `action` were dispatched now — or
   * each of several, in order (a land, then the colour it asks for as it
   * enters) — asked of a throwaway copy of the game; `null` if the engine
   * refused one. Optional: a view built outside a `Game` (a test, a tool)
   * may not offer it, and a controller must still decide without.
   */
  legalActionsAfter?(action: Action | readonly Action[]): readonly LegalAction[] | null;
  /** The whole view of that throwaway copy after `action` (or each of
   * several, in order) — for a look ahead that has to answer what the copy
   * then asks (a fetch's search, `castableAfterPlay`) as this player would.
   * `null` if the engine refused one; optional, as `legalActionsAfter`. */
  viewAfter?(action: Action | readonly Action[]): ControllerView | null;
  /**
   * `viewAfter` for a view that is itself a look ahead's copy, carrying on
   * from it: the copy's own events are kept, where `viewAfter` starts the copy
   * with none. A resolution under way reads its own events ("this way",
   * `this-way.ts`), so a look that stops mid-resolution (a fetch's search) and
   * then carries on must keep them — and stepping on from where it stopped,
   * rather than replaying every step from the real game each time, is what
   * makes a long look cheap (`castableAfterPlay`). Called on the real game's
   * view it would copy the whole log; use `viewAfter` there.
   */
  continueAfter?(action: Action | readonly Action[]): ControllerView | null;
}

/**
 * A plain controller's pick for a `choose-permanent-or-player` (Comet's
 * damage "to a creature or player"): for harm, the opponent with the least
 * life (damage there lasts; rule 514.2 clears it from creatures), else an
 * opponent's permanent; for help, itself, else its own permanent; otherwise
 * the first offered.
 */
export function defaultPermanentOrPlayer(view: ControllerView, offer: ChoosePermanentOrPlayerOffer): TargetRef {
  const me = view.player;
  const ownerOf = (ref: TargetRef): PlayerId | undefined =>
    ref.kind === "player" ? ref.player : ref.kind === "object" ? view.state.objects[ref.object]?.controller : undefined;
  const lifeOf = (ref: TargetRef): number =>
    ref.kind === "player" ? (view.state.players[ref.player]?.life ?? Infinity) : Infinity;
  if (offer.polarity === "harm") {
    const players = offer.eligible.filter((r) => r.kind === "player" && r.player !== me);
    if (players.length > 0) return [...players].sort((a, b) => lifeOf(a) - lifeOf(b))[0];
    const theirs = offer.eligible.find((r) => ownerOf(r) !== me);
    if (theirs !== undefined) return theirs;
  } else if (offer.polarity === "help") {
    const mine = offer.eligible.find((r) => r.kind === "player" && r.player === me) ?? offer.eligible.find((r) => ownerOf(r) === me);
    if (mine !== undefined) return mine;
  }
  return offer.eligible[0];
}

/**
 * A plain controller's name sticker: the one with the most of what the card
 * counts on it (_____ Goblin's unique vowels), the first of those tied — a
 * sticker's only cost is that it's then in use (rule 123.3) — put where the
 * name has a blank waiting for it (`fill`). Asked only where it goes, there.
 */
/** The plain bot's sticker: for a card that counts something on it, the one
 * with the most (rule 123.6e), where the name waits for one; else the
 * dearest it can put (a ticket cost is what a sticker is worth on its sheet),
 * the first of those tied. It never declines: a sticker costs nothing but
 * its tickets and being in use. */
export function defaultSticker(offer: PutStickerOffer): StickerAnswer {
  let best = 0;
  offer.stickers.forEach((s, i) => {
    const b = offer.stickers[best];
    if (offer.count !== undefined ? s.uniqueVowels > b.uniqueVowels : s.cost > b.cost) best = i;
  });
  const chosen = offer.stickers[best];
  if (chosen === undefined) return { sticker: null, position: 0 };
  const places = offer.names[best]?.length ?? 1;
  return {
    sticker: { sheet: chosen.sheet, kind: chosen.kind, index: chosen.index },
    position: places === 1 || chosen.kind !== "name" ? 0 : offer.fill,
  };
}

/**
 * The first `count` permanents from `eligible`, taking a compacted token
 * stack as many times as it has tokens (docs/architecture/engine.md, "Token stacking"). An
 * `eligible` list is one entry per *object*, so a plain `slice(0, count)`
 * returns too few whenever a stack is on the board — and too few is not a
 * legal answer, which is how "sacrifice three" against nine stacked Goblins
 * used to stall the game outright.
 */
export function takeSacrifices(
  view: ControllerView,
  eligible: readonly ObjectId[],
  count: number,
): readonly ObjectId[] {
  const picked: ObjectId[] = [];
  for (const id of eligible) {
    const copies = view.state.objects[id]?.stackCount ?? 1;
    for (let i = 0; i < copies && picked.length < count; i += 1) picked.push(id);
    if (picked.length >= count) break;
  }
  return picked;
}

export interface PlayerController {
  readonly playerId: PlayerId;
  /** Called whenever this player holds priority. Return an action to take. */
  act(view: ControllerView): Action;
  /** What answers as `player` while this controller makes their decisions
   * (rule 723.5), when it should be something other than {@link standInFor}'s
   * default. The answers name `player`. */
  standIn?(player: PlayerId): PlayerController;
  /** Choose exactly `count` cards from `hand` to discard. `view` is the
   * board it's asked on, for a controller that weighs a card by what's
   * already in play. */
  chooseDiscards(
    hand: readonly GameObject[],
    count: number,
    view?: ControllerView,
  ): readonly ObjectId[];
  /** Declare this player's attackers. */
  declareAttackers(view: ControllerView): readonly AttackerDeclaration[];
  /** Declare this player's blockers. */
  declareBlockers(view: ControllerView): readonly BlockerDeclaration[];
  /**
   * Assign a blocked attacker's combat damage (rule 510.1c). Return one
   * amount per blocker in `blockers` order; `power − sum` (allowed only with
   * `trample`, and it must be ≥ 0) goes to the defending player / planeswalker.
   * `lethal[i]` is what counts as lethal to each blocker: any division among
   * them is legal, but damage may trample over only once every blocker has
   * its lethal (rule 702.19b). Reached via `act` when
   * `awaiting.kind === "assign-combat-damage"`. With `mayUnblocked`,
   * `"unblocked"` has it assign all its damage as though it weren't blocked
   * (Thorn Elemental). With `mayDivide` (Butcher Orgg), `"divide"` says
   * yes to dividing among the defending player and their creatures, and
   * anything else declines; with `dividing`, the answer is that division,
   * one amount per creature in `blockers`, the rest to the player.
   */
  assignCombatDamage(view: ControllerView, assignment: DamageAssignmentAsk): DamageAnswer;
  /**
   * Choose one target per spec for a triggered ability being put on the stack.
   * `legalOptions[i]` is the non-empty list of legal targets for `specs[i]`.
   */
  chooseTargets(
    view: ControllerView,
    sourceName: string,
    specs: readonly TargetSpec[],
    legalOptions: readonly (readonly TargetRef[])[],
  ): ChosenTargets;
  /**
   * "You may cast that card" during a resolution (the `cast-now` decision):
   * one of `offer.casts` built into a `cast-spell` action (modes, X,
   * targets, costs — as from priority), or `null` to decline. An offer
   * that lets its player *play* the card (hideaway) may be answered with
   * one of `offer.lands` as a `play-land`.
   */
  chooseCastNow(view: ControllerView, offer: CastNowOffer): CastSpellAction | PlayLandAction | null;
  /**
   * Choose between `min` and `max` cards from `eligible` (the choosable
   * subset of a `"look-and-choose"` effect's revealed candidates — narrower
   * than everything revealed when the effect restricts the choice, e.g. to
   * a Dragon card) to move to the effect's destination.
   */
  chooseFromZone(
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
  ): readonly ObjectId[];
  /**
   * Whether to take another mulligan (shuffle the current hand back into the
   * library and draw a fresh one) given `count` already taken this game.
   */
  mulligan(view: ControllerView, count: number): boolean;
  /**
   * Choose which `count` cards from `hand` go to the bottom of the library
   * after keeping a mulliganed hand (the London mulligan). `view` is the
   * game as the player sees it, for a choice that reads more than the hand.
   */
  chooseBottomOfLibrary(
    hand: readonly GameObject[],
    count: number,
    view?: ControllerView,
  ): readonly ObjectId[];
  /**
   * A commander is in a graveyard or exile (rule 903.9a), or is about to be
   * put into a hand or library (903.9b) — `movedTo` says which. Return `true`
   * to put it into the command zone, `false` to leave it there, or let it go.
   */
  commanderReplacement(
    view: ControllerView,
    commander: ObjectId,
    movedTo: "graveyard" | "exile" | "hand" | "library",
  ): boolean;
  /**
   * A shock land (`source`) is about to enter — return `true` to pay `life`
   * life, `false` to have it enter tapped. (`view.state.awaiting`'s `anyway`
   * says when it enters one way whatever is paid.)
   */
  payLifeForUntapped(view: ControllerView, source: ObjectId, life: number): boolean;
  /**
   * `card`, a card with miracle, was just drawn as this player's first card
   * this turn — return `true` to reveal it, putting its miracle trigger on
   * the stack (which offers the cast for `cost` as it resolves), `false` to
   * keep it hidden (rule 702.94a). No `cost`: the first card drawn this
   * turn, revealed for a permanent's ability (God-Eternal Kefnet).
   */
  revealMiracle(view: ControllerView, card: ObjectId, cost: string | undefined): boolean;
  /**
   * A reveal land (`source`) is about to enter — return which of `options`,
   * the qualifying cards in hand, to reveal so it enters untapped, or `null`
   * to reveal nothing and have it enter tapped.
   */
  revealForUntapped(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
  ): ObjectId | null;
  /**
   * A Clone-style permanent is about to enter — return which of `options` it
   * enters as a copy of, or `null` to copy nothing (rule 707.9).
   */
  chooseCopy(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
  ): ObjectId | null;
  /**
   * An Aura is entering the battlefield without being cast, and nothing says
   * what it enchants — return which of `options`, the permanents it could
   * enchant, or of `players`, the players an "Enchant player" Aura could, it
   * enters attached to (rule 303.4f).
   */
  chooseEnchant(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
    players: readonly PlayerId[],
  ): ObjectId | PlayerId;
  /**
   * The legend rule (704.5j): you control two or more legendary permanents
   * named `name` — return which of `options` (the one you've controlled
   * longest first) to keep; the rest go to the graveyard.
   */
  chooseLegendToKeep(view: ControllerView, name: string, options: readonly ObjectId[]): ObjectId;
  /**
   * Rule 603.3b: order your simultaneous triggered abilities — return every
   * index of `triggers` once, the one to resolve first first. `triggers` is
   * the engine's own order. Asked only of a player who orders their own
   * (`Game.setOrdersOwnTriggers`).
   */
  orderTriggers(view: ControllerView, triggers: readonly TriggerOrderEntry[]): number[];
  /**
   * A permanent with "as this enters, choose a creature type" just entered
   * (Urza's Incubator — needed-cards P14). Return one of `options`.
   */
  chooseCreatureType(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
    /** The chooser's most relevant creature types, most common first — empty
     * for a short fixed menu. See `LegalAction`'s `suggested`. */
    suggested: readonly string[],
  ): string;
  /**
   * Choose a card name (rule 201.4) — Pithing Needle as it enters, Memoricide
   * as it resolves. Return one of `options`.
   */
  chooseCardName(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
    /** The names the choice is aimed at, best first — see `LegalAction`'s
     * `suggested`. */
    suggested: readonly string[],
  ): string;
  /**
   * Separate the offered objects into two piles (rule 700.3) — Fact or
   * Fiction's opponent, Liliana of the Veil's controller. Return both piles,
   * every object in exactly one; with a face-down pile, it's the first.
   */
  separatePiles(view: ControllerView, offer: SeparatePilesOffer): readonly (readonly ObjectId[])[];
  /** Choose one of the offered piles: its index. */
  choosePile(view: ControllerView, offer: ChoosePileOffer): number;
  /** Which replacement or prevention effect applies first (rule 616.1): the
   * index of one of the offer's options. */
  chooseReplacementOrder(view: ControllerView, offer: ReplacementOrderOffer): number;
  /** Choose a number as a spell or ability resolves: a whole number from the
   * offer's `min`, up to its `max` when it has one. */
  chooseNumber(view: ControllerView, offer: ChooseNumberOffer): number;
  /** Choose one permanent or player as an effect resolves, untargeted
   * (Comet, Stellar Pup's "to a creature or player"): one of the offer's
   * `eligible`. */
  choosePermanentOrPlayer(view: ControllerView, offer: ChoosePermanentOrPlayerOffer): TargetRef;
  /** Put a sticker (rule 123.3 — _____ Goblin, Aerialephant): which of the
   * offer's `stickers` (or none, when `optional`) and, for a name sticker,
   * after how many words of the name (123.6b), an index into that sticker's
   * `names`. */
  putSticker(view: ControllerView, offer: PutStickerOffer): StickerAnswer;
  /**
   * A modal spell/ability is resolving (rule 700.2), or a "you may" clause
   * (rule 601.3e). Return the indices of the modes to apply — distinct, and
   * between `minModes` and `maxModes` in count. An empty array declines an
   * optional ("you may") mode.
   */
  chooseModes(
    view: ControllerView,
    minModes: number,
    maxModes: number,
    modeTexts: readonly string[],
  ): readonly number[];
  /** How much of the chosen modes' {X} of mana to pay ("you may pay {X}"), of
   * the `most` this player can. All of it for a controller without this. */
  chooseModesX?(view: ControllerView, modes: readonly number[], most: number): number;
  /**
   * A sacrifice effect (Diabolic Edict) is asking this player to sacrifice
   * exactly `count` of the `eligible` permanents they control.
   */
  chooseSacrifices(
    view: ControllerView,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[];
  /**
   * A scry / surveil: `cards` are the top of the library (in order). Return
   * which to move away — to the bottom (scry) or the graveyard (surveil). The
   * rest stay on top in their current order.
   */
  chooseScry(
    view: ControllerView,
    cards: readonly ObjectId[],
    mode: "scry" | "surveil",
  ): readonly ObjectId[];
  /**
   * Proliferate (rule 701.34): return any subset of `eligible` — permanents
   * and/or players with counters — to give another counter of each kind they
   * already have. The empty subset is a legal answer.
   */
  chooseProliferate(
    view: ControllerView,
    eligible: readonly TargetRef[],
  ): readonly TargetRef[];
  /**
   * "Add `amount` mana in any combination of `colors`" (the `split-mana`
   * decision): how many of each, summing to `amount`; a colour left out is
   * none.
   */
  chooseManaSplit(
    view: ControllerView,
    colors: readonly ManaType[],
    amount: number,
  ): Readonly<Partial<Record<ManaType, number>>>;
  /**
   * Time travel (rule 701.56a): of `eligible` — permanents you control and
   * suspended cards you own, each with a time counter — the ones to put a
   * time counter on and the ones to remove one from (disjoint; either may
   * be empty).
   */
  chooseTimeTravel(
    view: ControllerView,
    eligible: readonly ObjectId[],
  ): { readonly add: readonly ObjectId[]; readonly remove: readonly ObjectId[] };
  /**
   * Which counters to remove, from which permanents — a cost's "remove a
   * +1/+1 counter from a creature you control", a `remove-counters`
   * effect's. Return removals adding up to between `offer.min` and
   * `offer.max` (see the `remove-counters` decision).
   */
  chooseCounterRemovals(view: ControllerView, offer: CounterRemovalOffer): readonly CounterRemoval[];
  /**
   * A venture's choice (rule 701.49): of `offer.dungeons`, the dungeon to
   * enter, or of `offer.rooms`, the room to move into at a fork —
   * `offer.maps` draws them.
   */
  chooseVenture(view: ControllerView, offer: VentureOffer): VentureAnswer;
  /**
   * An effect is resolving that chooses permanents without targeting them
   * ("untap up to two lands"): return from `min` to `max` of `eligible`,
   * a compacted token stack named once per token.
   */
  choosePermanents(
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
    /** Kept under a total-power cap (Slaughter the Strong), each eligible
     * permanent's power with it. */
    cap?: PowerCap,
  ): readonly ObjectId[];
  /**
   * Creatures were put onto the battlefield attacking with a choice of what
   * each attacks (rule 508.4): one of its `options` for every one of them.
   */
  chooseAttackTargets(
    view: ControllerView,
    creatures: readonly EnterAttackingChoice[],
  ): readonly AttackTargetChoice[];
}

/** One answer to `chooseAttackTargets`. */
export interface AttackTargetChoice {
  readonly object: ObjectId;
  readonly target: PlayerId | ObjectId;
}

/**
 * The default answer to what creatures entering attacking attack: the
 * opponent with the least life among each one's options — damage finishes a
 * player sooner than it spreads — and a planeswalker only when no player is
 * on offer. Choosing for a creature someone else now controls (Tahngarth,
 * First Mate), never the chooser or a planeswalker of theirs while anything
 * else is on offer.
 */
export function attackLowestLife(
  view: ControllerView,
  creatures: readonly EnterAttackingChoice[],
): readonly AttackTargetChoice[] {
  const mine = (o: PlayerId | ObjectId): boolean => o === view.player || view.state.objects[o as ObjectId]?.controller === view.player;
  return creatures.map(({ object, options: offered }) => {
    const others = offered.filter((o) => !mine(o));
    const options = others.length > 0 ? others : offered;
    const players = options.filter((o) => view.state.players[o as PlayerId] !== undefined) as PlayerId[];
    const pick =
      players.length > 0
        ? players.reduce((best, p) => (view.state.players[p].life < view.state.players[best].life ? p : best))
        : options[0];
    return { object, target: pick };
  });
}

const passFor = (player: PlayerId): Action => ({
  type: "pass-priority",
  player,
});

const discardFromFront = (
  hand: readonly GameObject[],
  count: number,
): readonly ObjectId[] => hand.slice(0, count).map((object) => object.id);

/**
 * One target per slot, taking the first option. A slot with no options is
 * left as a hole (`null`), which is legal exactly when that slot is optional
 * — "up to one target creature" with nothing to point at. `specs`, when
 * given, is only needed to distinguish "empty because optional" from "empty
 * because the action shouldn't have been offered"; `legalActions` already
 * refuses to offer the latter (rule 601.2c).
 */
/** Slot `i`'s options, less any that would leave a later required slot with
 * no legal target (see `targetsFillable`). */
const fillableOptions = (
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  i: number,
  picked: readonly (TargetRef | null)[],
  facts?: TargetFacts,
): readonly TargetRef[] =>
  slotOptions(specs, options, i, picked, facts).filter((ref) =>
    targetsFillable(specs, options, [...picked, ref], picked.length + 1, facts),
  );

/**
 * An "any number of" group (declared slot `group`, its members from place
 * `start` of `picked`) topped up to its `min` from `candidates`, in their
 * order, each still fitting what's been taken — Reckless Spite's "two target
 * nonblack creatures" is a group of exactly two, so one member alone is no
 * legal cast (rule 601.2c). A group that isn't the last slot is then ended
 * with an empty one (`targetSpans`); `true` when it was the last.
 */
const topUpGroup = (
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  picked: (TargetRef | null)[],
  group: number,
  candidates: readonly TargetRef[],
  facts?: TargetFacts,
  start = group,
): boolean => {
  const { min } = groupBounds(specs[group] ?? "creature");
  for (const ref of candidates) {
    if (picked.length - start >= min) break;
    // A token stack can be taken once per token.
    while (picked.length - start < min && slotOptions(specs, options, picked.length, picked, facts).includes(ref)) {
      picked.push(ref);
    }
  }
  if (group === specs.length - 1) return true;
  picked.push(null);
  return false;
};

const firstOfEach = (
  legalOptions: readonly (readonly TargetRef[])[],
  specs: readonly TargetSpec[] = [],
  facts?: TargetFacts,
): ChosenTargets => {
  // Slot by slot, so an "another target" slot skips what an earlier one took
  // — and never takes what a later one is left needing.
  const picked: (TargetRef | null)[] = [];
  for (let i = 0; i < legalOptions.length; i += 1) {
    const fillable = fillableOptions(specs, legalOptions, picked.length, picked, facts);
    const first = fillable[0];
    // An "any number of" group takes one member, or none — never a hole,
    // which would be a member with no target — or as many as its `min` asks.
    if (anyNumberSlot([specs[i] ?? "creature"]) === 0) {
      const start = picked.length;
      if (first !== undefined) picked.push(first);
      if (topUpGroup(specs, legalOptions, picked, i, fillable, facts, start)) break;
      continue;
    }
    picked.push(first ?? null);
  }
  return picked;
};

/**
 * The standard combat-damage assignment: kill as many blockers as possible,
 * the ones needing least first, then trample the rest over or leave it on a
 * blocker (see `standardAssignment`) — or, when banding hands the division
 * to the other side (rules 702.22j-k), theirs (`defaultAssignment`).
 *
 * Kept under this name because it is on the engine's public seam
 * (`export * from "./controller.js"`). The implementation moved to
 * `combat/damage.ts`, which `Game.autoAssignFor` now shares — the two
 * had byte-identical loops, so a rules fix to either would have disagreed
 * with the other.
 */
export const standardDamageAssignment = defaultAssignment;

/** What `PlayerController.assignCombatDamage` is asked. */
export interface DamageAssignmentAsk {
  readonly attacker: ObjectId;
  readonly blockers: readonly ObjectId[];
  readonly power: number;
  readonly lethal: readonly number[];
  readonly trample: boolean;
  readonly indestructible: readonly boolean[];
  /** The answering player doesn't control the creature (banding — rules
   * 702.22j-k). */
  readonly forOpponent?: boolean;
  /** The creature is a blocker dividing among a band (510.1d). */
  readonly blocking?: boolean;
  /** `"unblocked"` is an answer too (Thorn Elemental). */
  readonly mayUnblocked?: boolean;
  /** Trample over planeswalkers (rule 702.19c): the answer has one amount
   * more, last, for the planeswalker's controller. */
  readonly overPlaneswalker?: OverPlaneswalker;
  /** Butcher Orgg: whether to divide among this player — the defending
   * player — and their creatures is the whole question (`"divide"` is yes). */
  readonly mayDivide?: PlayerId;
  /** That division: `blockers` are this player's creatures, and what the
   * answer doesn't give them goes to the player. */
  readonly dividing?: PlayerId;
}

/** What `PlayerController.assignCombatDamage` answers. */
export type DamageAnswer = readonly number[] | "unblocked" | "divide";

/**
 * The automatic answer to "you may divide its combat damage among the
 * defending player and their creatures" (Butcher Orgg): yes when it's
 * attacking that player — the division can then do anything the usual
 * assignment could, its blockers being that player's creatures — and no when
 * it's attacking a planeswalker or battle, which a division can't reach. The
 * defending player, asked where they assign its damage (banding, Defensive
 * Formation), declines: the usual assignment is then theirs too.
 */
export function prefersDivide(view: ControllerView, a: DamageAssignmentAsk): boolean {
  if (a.mayDivide === undefined || a.mayDivide === view.player) return false;
  return view.state.objects[a.attacker]?.attacking === a.mayDivide;
}

/**
 * The automatic division among the defending player and their creatures:
 * all of it to the player when that's lethal, otherwise the standard split's
 * kills, cheapest first, and the rest to the player.
 */
export function standardDivision(view: ControllerView, a: DamageAssignmentAsk): readonly number[] {
  const life = a.dividing === undefined ? undefined : view.state.players[a.dividing]?.life;
  if (life !== undefined && life <= a.power) return a.blockers.map(() => 0);
  return standardDamageAssignment(a);
}

/**
 * The automatic answer to "you may have it assign its combat damage as
 * though it weren't blocked": yes when the division would kill nothing, when
 * the damage is lethal to the player it's attacking, when only tokens would
 * die. Otherwise the blockers it kills are worth more.
 */
export function prefersUnblocked(view: ControllerView, a: DamageAssignmentAsk): boolean {
  if (a.mayUnblocked !== true) return false;
  // Another player's creature, attacking the one answering (banding,
  // Defensive Formation): "unblocked" is all of it to themself.
  if (a.forOpponent === true) return false;
  const split = defaultAssignment(a);
  const kills = a.blockers.filter((_, i) => a.indestructible[i] !== true && (split[i] ?? 0) >= a.lethal[i]);
  if (kills.length === 0) return true;
  const defender = view.state.objects[a.attacker]?.attacking;
  const life = defender != null ? view.state.players[defender as PlayerId]?.life : undefined;
  if (life !== undefined && life <= a.power) return true;
  return kills.every((id) => view.state.objects[id]?.isToken === true);
}

/**
 * Answer whatever the engine is waiting on, or `null` if it isn't waiting.
 * Shared by every controller so `act` only has to handle priority choices.
 */
function answerAwaited(
  controller: PlayerController,
  view: ControllerView,
): Action | null {
  const awaiting = view.state.awaiting;
  if (awaiting === null) return null;
  const player = controller.playerId;
  // `mayActOn` is single-player for every kind but `mulligan`, whose phase
  // is parallel — this controller may act while it is still in `hands`.
  if (!mayActOn(awaiting, player)) return null;
  return decisionFor(awaiting.kind).ask(controller, view, awaiting as never, player);
}

/** A choice of permanents to keep under a total-power cap — Slaughter the
 * Strong's 4 — with each eligible permanent's power. */
export interface PowerCap {
  readonly maxTotalPower: number;
  readonly powers: Readonly<Record<ObjectId, number>>;
}

/** Always passes priority, never attacks or blocks; discards from the front. */
/** The `suggested` creature types on a pending `choose-creature-type` decision,
 * read off the chooser's own legal actions (the only place they exist). */

/**
 * Whether `object`, in exile, is waiting on a delayed blink's return
 * (Flickerwisp, Eerie Interlude: `GameObject.flickerLink`, and the
 * `return-flickered` delayed trigger naming the same link). A commander there
 * is left in exile: moved to the command zone it's a new object the return
 * no longer finds (rule 400.7), and the free trip back is gone.
 */
function flickerReturnPending(state: GameState, object: GameObject): boolean {
  const link = object.flickerLink;
  return (
    link !== undefined &&
    state.delayedTriggers.some((d) => d.effect.kind === "return-flickered" && d.effect.link === link)
  );
}

/**
 * Whether a triggered ability waiting to go on the stack may bring `object`
 * back from the graveyard or exile it has just been put into: Kaya's
 * Ghostform's, the one Feign Death gave it, Luminous Broodmoth's, its own
 * undying, now or at the next end step (The Scarab God). Read off its words
 * alone: whether it does is `HeuristicBotController.comesBack`'s to see.
 */
function mayComeBack(state: GameState, registry: CardRegistry, object: GameObject): boolean {
  return state.pendingTriggers.some((pending) => {
    const ability =
      pending.grantedAbility !== undefined && "ability" in pending.grantedAbility
        ? pending.grantedAbility.ability
        : registry.has(pending.cardName)
          ? registry.get(pending.cardName).triggered[pending.abilityIndex]
          : undefined;
    const brings = (part: unknown): boolean => {
      if (part === null || typeof part !== "object") return false;
      if (Array.isArray(part)) return part.some(brings);
      const { kind, target, effect, effects, then } = part as Readonly<Record<string, unknown>>;
      if (kind === "put-onto-battlefield" || kind === "return-to-hand") {
        return (target === "trigger-object" ? pending.triggerObject : target === "source" ? pending.sourceObjectId : undefined) === object.id;
      }
      return brings(effect) || brings(effects) || brings(then);
    };
    return brings(ability?.effect);
  });
}

/**
 * Who answers as `player` for a controller that's making their decisions (rule
 * 723.5, or Master Warcraft's declarations): the controller's own stand-in when
 * it has one, else one that plays nothing it needn't and answers what it must
 * with the defaults below — never the controller itself, whose `act` answers
 * for its own player.
 */
export function standInFor(controller: PlayerController, player: PlayerId): PlayerController {
  return controller.standIn?.(player) ?? new StandInController(player);
}

export class AutomaticController implements PlayerController {
  readonly playerId: PlayerId;

  constructor(playerId: PlayerId) {
    this.playerId = playerId;
  }

  act(view: ControllerView): Action {
    return answerAwaited(this, view) ?? passFor(this.playerId);
  }

  chooseDiscards(
    hand: readonly GameObject[],
    count: number,
  ): readonly ObjectId[] {
    return discardFromFront(hand, count);
  }

  declareAttackers(_view: ControllerView): readonly AttackerDeclaration[] {
    return [];
  }

  declareBlockers(_view: ControllerView): readonly BlockerDeclaration[] {
    return [];
  }

  assignCombatDamage(view: ControllerView, a: DamageAssignmentAsk): DamageAnswer {
    if (a.mayDivide !== undefined) return prefersDivide(view, a) ? "divide" : [];
    if (a.dividing !== undefined) return standardDivision(view, a);
    return prefersUnblocked(view, a) ? "unblocked" : standardDamageAssignment(a);
  }

  chooseTargets(
    view: ControllerView,
    _sourceName: string,
    specs: readonly TargetSpec[],
    legalOptions: readonly (readonly TargetRef[])[],
  ): ChosenTargets {
    return firstOfEach(legalOptions, specs, view.targetFacts);
  }

  /** Declines; the controllers that cast things override it. */
  chooseCastNow(_view: ControllerView, _offer: CastNowOffer): CastSpellAction | PlayLandAction | null {
    return null;
  }

  chooseFromZone(
    _view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    _max: number,
  ): readonly ObjectId[] {
    return eligible.slice(0, min);
  }

  mulligan(_view: ControllerView, _count: number): boolean {
    return false;
  }

  chooseBottomOfLibrary(
    hand: readonly GameObject[],
    count: number,
  ): readonly ObjectId[] {
    return discardFromFront(hand, count);
  }

  commanderReplacement(
    view: ControllerView,
    commander: ObjectId,
    movedTo: "graveyard" | "exile" | "hand" | "library",
  ): boolean {
    // A commander bounced to its owner's hand stays there: casting it from the
    // hand costs no commander tax (rule 903.8 taxes only casts from the
    // command zone), so the command zone is strictly worse.
    if (movedTo === "hand") return false;
    // One being put somewhere from the command zone itself goes: whoever is
    // moving it asked for that (Command Beacon's cost, Campfire).
    if (view.state.objects[commander]?.zone === "command") return false;
    // The command zone — but a commander in exile that can still be cast from
    // there (on an adventure, foretold, suspended) is where its owner put it
    // on purpose, and casting it from there costs no tax. An airbended one
    // costs {2} from exile, never more than from the command zone (rule
    // 701.65a), and a plotted one nothing (702.170d), so they stay too.
    const object = view.state.objects[commander];
    return !(
      object?.zone === "exile" &&
      (adventurerOf(object) === object.owner ||
        object.foretold ||
        object.suspended ||
        object.airbended === true ||
        object.plottedOnTurn !== undefined ||
        flickerReturnPending(view.state, object))
    );
  }

  revealMiracle(_view: ControllerView, _card: ObjectId, _cost: string | undefined): boolean {
    // Revealing only offers the cast, which is asked again as the trigger
    // resolves.
    return true;
  }

  payLifeForUntapped(_view: ControllerView, _source: ObjectId, _life: number): boolean {
    // Conservative default: never bleed life for an untapped land (declining
    // is always legal). Tests that care override via a ScriptedController.
    return false;
  }

  revealForUntapped(
    _view: ControllerView,
    _source: ObjectId,
    options: readonly ObjectId[],
  ): ObjectId | null {
    // Always reveal: an untapped land is worth more than a hidden card,
    // since nothing here plays on what an opponent knows of a hand.
    return options[0] ?? null;
  }

  chooseCopy(
    _view: ControllerView,
    _source: ObjectId,
    options: readonly ObjectId[],
  ): ObjectId | null {
    return options[0] ?? null;
  }

  chooseEnchant(
    _view: ControllerView,
    _source: ObjectId,
    options: readonly ObjectId[],
    players: readonly PlayerId[],
  ): ObjectId | PlayerId {
    return options[0] ?? players[0];
  }

  /** Keeps the one controlled longest — what the engine did before the
   * choice was a player's. */
  chooseLegendToKeep(_view: ControllerView, _name: string, options: readonly ObjectId[]): ObjectId {
    return options[0];
  }

  /** The engine's own order, as offered. */
  orderTriggers(_view: ControllerView, triggers: readonly TriggerOrderEntry[]): number[] {
    return triggers.map((_, i) => i);
  }

  chooseCreatureType(
    view: ControllerView,
    _source: ObjectId,
    options: readonly string[],
    suggested: readonly string[],
  ): string {
    // A sector (rule 704.5u): spread out, so one "destroy all creatures in
    // the sector of your choice" takes as little as it can — the sector
    // holding the fewest of our own creatures, a token stack's tokens one at
    // a time.
    if (options[0] === "alpha" && options[1] === "beta" && options[2] === "gamma") {
      const held = { alpha: 0, beta: 0, gamma: 0 } as Record<string, number>;
      for (const id of view.state.zones.shared.battlefield) {
        const object = view.state.objects[id];
        if (object?.controller !== view.player || object.sector === undefined) continue;
        held[object.sector] += object.stackCount ?? 1;
      }
      return ["alpha", "beta", "gamma"].reduce((best, s) => (held[s] < held[best] ? s : best));
    }
    // The most common type among your own cards and the board. `options[0]`
    // alone would be "Advisor" out of the alphabetical catalog — which for
    // Crippling Fear means shrinking every one of your own creatures.
    return suggested[0] ?? options[0];
  }

  chooseCardName(
    _view: ControllerView,
    _source: ObjectId,
    options: readonly string[],
    suggested: readonly string[],
  ): string {
    // What the choice is aimed at, best first (`suggestedCardNames`): an
    // opponent's commander for a Meddling Mage, the name filling our library
    // for a Wood Sage. `options[0]` alone would be the alphabetical first.
    return suggested[0] ?? options[0];
  }

  separatePiles(view: ControllerView, offer: SeparatePilesOffer): readonly (readonly ObjectId[])[] {
    // The split that leaves us best off once the chooser takes the pile best
    // for them — or an even one, against a pick at random.
    return bestSeparationFor(offer, view.player);
  }

  choosePile(view: ControllerView, offer: ChoosePileOffer): number {
    return bestPileFor(offer.piles, offer.fates, offer.worth, offer.whose, view.player);
  }

  choosePermanentOrPlayer(view: ControllerView, offer: ChoosePermanentOrPlayerOffer): TargetRef {
    return defaultPermanentOrPlayer(view, offer);
  }

  putSticker(_view: ControllerView, offer: PutStickerOffer): StickerAnswer {
    return defaultSticker(offer);
  }

  /** The order the engine works out as best for the player: the least damage
   * and the most shields kept. */
  chooseReplacementOrder(_view: ControllerView, offer: ReplacementOrderOffer): number {
    return offer.best;
  }

  chooseNumber(_view: ControllerView, offer: ChooseNumberOffer): number {
    // The least allowed: nothing tells this controller what a number does
    // (Void's mana value, Squee's Revenge's flips). v2 searches the numbers
    // (the decision's `candidates`), and a tie keeps this answer.
    return offer.min;
  }

  chooseModes(
    _view: ControllerView,
    minModes: number,
    _maxModes: number,
    _modeTexts: readonly string[],
  ): readonly number[] {
    // The fewest modes allowed, from the front — for "you may" (min 0) that's
    // declining, matching this controller's do-nothing stance.
    return Array.from({ length: minModes }, (_unused, i) => i);
  }

  chooseSacrifices(
    view: ControllerView,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[] {
    return takeSacrifices(view, eligible, count);
  }

  chooseScry(
    _view: ControllerView,
    _cards: readonly ObjectId[],
    _mode: "scry" | "surveil",
  ): readonly ObjectId[] {
    // Keep everything on top — the conservative do-nothing choice.
    return [];
  }

  chooseProliferate(
    view: ControllerView,
    eligible: readonly TargetRef[],
  ): readonly TargetRef[] {
    return ownedProliferateTargets(view, eligible);
  }

  chooseManaSplit(
    _view: ControllerView,
    colors: readonly ManaType[],
    amount: number,
  ): Readonly<Partial<Record<ManaType, number>>> {
    // All of the first colour: the plain answer. The bots ask what the hand
    // needs (`HeuristicBotController.chooseManaSplit`).
    return colors.length === 0 ? {} : { [colors[0]]: amount };
  }

  chooseTimeTravel(
    view: ControllerView,
    eligible: readonly ObjectId[],
  ): { readonly add: readonly ObjectId[]; readonly remove: readonly ObjectId[] } {
    return defaultTimeTravel(view, eligible);
  }

  chooseCounterRemovals(view: ControllerView, offer: CounterRemovalOffer): readonly CounterRemoval[] {
    return defaultCounterRemovals(offer, view.player);
  }

  chooseVenture(_view: ControllerView, offer: VentureOffer): VentureAnswer {
    return defaultVenture(offer);
  }

  choosePermanents(
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
    cap?: PowerCap,
  ): readonly ObjectId[] {
    if (cap !== undefined) {
      const units = eligible.flatMap((id) => Array<ObjectId>(view.state.objects[id]?.stackCount ?? 1).fill(id));
      return keepMostPower(units, cap.powers, cap.maxTotalPower);
    }
    const awaiting = view.state.awaiting;
    if (awaiting?.kind === "choose-permanents" && awaiting.devour === true) return devourPicks(view, eligible, max);
    if (awaiting?.kind === "choose-permanents" && awaiting.asEntersRemoveCounters === true) {
      return counterRemovalPicks(view, eligible, max);
    }
    // Each one paid for (Dream Tides' upkeep untap): no more than half of
    // what could be paid for, so the turn keeps some of its mana. (A
    // searching bot weighs how many — the decision's `candidates`.)
    if (awaiting?.kind === "choose-permanents" && awaiting.payEach !== undefined) {
      return ownPermanentsFirst(view, eligible, min, Math.max(min, Math.ceil(max / 2)));
    }
    if (awaiting?.kind === "choose-permanents" && awaiting.then.kind === "cast-vote" && awaiting.then.keep !== true && max === 1) {
      return votePermanent(view, eligible, min);
    }
    return ownPermanentsFirst(view, eligible, min, max);
  }

  chooseAttackTargets(
    view: ControllerView,
    creatures: readonly EnterAttackingChoice[],
  ): readonly AttackTargetChoice[] {
    return attackLowestLife(view, creatures);
  }
}

/**
 * The colour, of `options`, that most opponents' permanents have net of our
 * own (a token stack counting as each token) — a resolving "choose a colour"
 * aimed at them: Sudden Demise's damage, Persecute's discard, which reads a
 * hand we can't see through the colours they play. Ties keep `options`'
 * order.
 */
function colorAgainstOpponents(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  options: readonly Color[],
): Color {
  const score = new Map<Color, number>();
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined) continue;
    const sign = object.controller === me ? -1 : 1;
    for (const c of computeCharacteristics(state, registry, id).colors) {
      score.set(c, (score.get(c) ?? 0) + sign * (object.stackCount ?? 1));
    }
  }
  return options.reduce((best, c) => ((score.get(c) ?? 0) > (score.get(best) ?? 0) ? c : best));
}

/**
 * Whether a colour chosen as `def`'s permanent enters is aimed at the
 * opponents: it gives protection from it (`protectsFromChosen`), or an
 * ability of it reads the colour (`ofChosenColor`) other than as a spell we
 * cast (Diamond Knight's "whenever you cast a spell of the chosen color"):
 * Iona, Shield of Emeria's "your opponents can't cast spells of the chosen
 * color", Teferi's Moat, Story Circle, Pentarch Paladin's "destroy target
 * permanent of the chosen color", Curse of Wizardry. One that makes mana of
 * the colour is named for the deck, whatever else it reads (Paradise Plume's
 * "whenever a player casts a spell of the chosen color", Heraldic Banner),
 * as are tokens of it (Riptide Replicator). Iona named the deck's own colour
 * until 2026-12-20.
 */
function chosenColorAgainstThem(def: CardDefinition): boolean {
  if (protectsFromChosen(def)) return true;
  const holds = (value: unknown, found: (record: Readonly<Record<string, unknown>>) => boolean): boolean =>
    typeof value === "object" &&
    value !== null &&
    (found(value as Readonly<Record<string, unknown>>) || Object.values(value).some((inner) => holds(inner, found)));
  if (holds(def.activated, (record) => record.kind === "add-mana" && record.mana === "chosen")) return false;
  const ourCast = (ability: TriggeredAbility): boolean =>
    ability.trigger.on === "cast-spell" && "who" in ability.trigger && ability.trigger.who === "you";
  return [...def.static, ...def.activated, ...def.triggered.filter((t) => !ourCast(t))].some((ability) =>
    holds(ability, (record) => record.ofChosenColor === true),
  );
}

/**
 * Whether `def`'s permanent gives protection from the word chosen as it
 * enters (Serra's Emissary's card type, Flickering Ward's colour). Such a
 * word is named for what the opponents have, whatever our own deck is.
 */
function protectsFromChosen(def: CardDefinition): boolean {
  return def.static.some(
    (ability) =>
      ability.protection?.chosenColor === true ||
      ability.protection?.chosenCardType === true ||
      ability.playerProtection?.chosenColor === true ||
      ability.playerProtection?.chosenCardType === true,
  );
}

/**
 * The default "choose up to N" answer: as many of your own as allowed, then
 * anyone's only as far as `min` demands. "Untap up to two lands" is nearly
 * always about your lands, and untapping an opponent's is the move to avoid.
 */
function ownPermanentsFirst(
  view: ControllerView,
  eligible: readonly ObjectId[],
  min: number,
  max: number,
): readonly ObjectId[] {
  const mine = eligible.filter((id) => view.state.objects[id]?.controller === view.player);
  const out = mine.slice(0, max);
  for (const id of eligible) {
    if (out.length >= min) break;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** The lands a turn is played on, which "sacrifice any number" doesn't take
 * without being asked (`spareLands`). */
const LANDS_KEPT = 7;
/** The most of the rest v1 gives to a sacrifice that takes other permanents too. */
const SPARE_LANDS_GIVEN = 4;

const isLandObject = (state: GameState, registry: CardRegistry, id: ObjectId): boolean => {
  const object = state.objects[id];
  return object !== undefined && registry.has(printedCardName(object)) && registry.get(printedCardName(object)).types.includes("land");
};

/**
 * The lands among `eligible`, ours, past the first {@link LANDS_KEPT}: the
 * tapped ones first, then the kind we have most of, so the colours stay. What
 * v1 gives to "sacrifice any number of permanents" (God-Eternal Bontu,
 * Scapeshift) and to "devour land": with only tokens and small creatures given
 * up, a rollout saw Scapeshift do nothing and Famished Worldsire die as a 0/0,
 * and neither was ever cast (2026-12-16). A searching bot weighs how many.
 *
 * `back` of them come straight back (`landsFetchedBack`), so giving those up
 * leaves as many as before, however few there are.
 */
export function spareLands(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  eligible: readonly ObjectId[],
  back = 0,
): readonly ObjectId[] {
  const ours = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me && isLandObject(state, registry, id));
  const offered = new Set(eligible);
  const spare = Math.max(Math.min(back, ours.length), ours.length + back - LANDS_KEPT);
  let left = Math.min(spare, ours.filter((id) => offered.has(id)).length);
  if (left <= 0) return [];
  const held = new Map<string, ObjectId[]>();
  for (const id of ours) {
    const name = printedCardName(state.objects[id]);
    held.set(name, [...(held.get(name) ?? []), id]);
  }
  // Of each kind the tapped ones last, so they are popped first.
  for (const ids of held.values()) ids.sort((a, b) => Number(state.objects[a].tapped) - Number(state.objects[b].tapped));
  const given: ObjectId[] = [];
  for (; left > 0; left -= 1) {
    const kinds = [...held.values()].filter((ids) => ids.some((id) => offered.has(id)));
    if (kinds.length === 0) break;
    const most = kinds.reduce((best, ids) => (ids.length > best.length ? ids : best));
    const at = most.findLastIndex((id) => offered.has(id));
    given.push(...most.splice(at, 1));
  }
  return given;
}

/**
 * How many of the lands given up to the spell `source` come straight back:
 * "search your library for up to that many land cards, put them onto the
 * battlefield" (Scapeshift), as many as our library still has. 0 for any other
 * card. Held to the seven lands of `LANDS_KEPT`, every look-ahead with seven
 * or fewer sacrificed none, saw nothing come of it, and kept Scapeshift in
 * hand from turn 22 to the end of the game beside Rampaging Baloths, six 4/4s
 * uncast (a watched game, 2026-12-23).
 */
export function landsFetchedBack(state: GameState, registry: CardRegistry, me: PlayerId, source: ObjectId): number {
  const object = state.objects[source];
  if (object === undefined || !registry.has(rulesTextName(object))) return 0;
  const spell = registry.get(rulesTextName(object)).effect;
  const fetches =
    spell?.kind === "sequence" &&
    spell.effects.some(
      (step) =>
        step.kind === "search-library" &&
        step.destination === "battlefield" &&
        step.filter.type === "land" &&
        typeof step.max === "object" &&
        "thisWay" in step.max &&
        step.max.thisWay === "sacrificed",
    );
  return fetches ? state.zones.perPlayer[me].library.filter((id) => isLandObject(state, registry, id)).length : 0;
}

/**
 * The default devour answer (rule 702.82a): the tokens it may eat — a Food,
 * a Saproling — each token of a stack, never a card. A searching bot can
 * weigh the counters against what's given up.
 */
function devourPicks(view: ControllerView, eligible: readonly ObjectId[], max: number): readonly ObjectId[] {
  const units = (ids: readonly ObjectId[]) => ids.flatMap((id) => Array<ObjectId>(view.state.objects[id]?.stackCount ?? 1).fill(id));
  const tokens = units(eligible.filter((id) => view.state.objects[id]?.isToken === true)).slice(0, max);
  const awaiting = view.state.awaiting;
  // A sacrifice that is all its P/T (Wood Elemental, Dracoplasm): with no
  // tokens to give, half of what it could take (rounded up), not nothing —
  // nothing is a 0/0.
  if (tokens.length === 0 && awaiting?.kind === "choose-permanents" && awaiting.notDevour === true) {
    const all = units(eligible);
    return all.slice(0, Math.min(max, Math.ceil(all.length / 2)));
  }
  return tokens;
}

/**
 * "Remove all counters from any number of …, it enters with two +1/+1
 * counters for each" (Sin): every opponent's permanent, and of one's own only
 * those whose counters are all +1/+1 or -1/-1 — a +1/+1 counter comes back
 * twice over, a -1/-1 counter is a gain — never a planeswalker's loyalty or
 * an artifact's charge counters.
 */
function counterRemovalPicks(view: ControllerView, eligible: readonly ObjectId[], max: number): readonly ObjectId[] {
  return eligible
    .filter((id) => {
      const object = view.state.objects[id];
      if (object === undefined) return false;
      if (object.controller !== view.player) return true;
      return Object.keys(object.counters).every((kind) => kind === "+1/+1" || kind === "-1/-1");
    })
    .flatMap((id) => Array<ObjectId>(view.state.objects[id]?.stackCount ?? 1).fill(id))
    .slice(0, max);
}

/**
 * The default vote for a permanent (rule 701.38): one an opponent controls —
 * a card before a token — never one's own while there's another; none at
 * all, when voting for none is allowed and there's only one's own.
 */
const loneChoiceFollowUps = new Map<string, Polarity | null>();

/**
 * What happens to a permanent one player alone chooses in `name`'s text — a
 * `vote` with `choose` and a single chooser (`"you"`, a target), followed by
 * a `for-each-voted` — as a target polarity: Imperial Edict's `destroy` is
 * `harm`. `null` when the card has no such choice, its choices disagree, or
 * the follow-up has no side. A choice several players make (Malik's, a
 * council's vote) is left out: there, what the others pick matters as much.
 */
function loneChoiceFollowUp(registry: CardRegistry, name: string, anyVoters = false): Polarity | null {
  const key = anyVoters ? `${name}|council` : name;
  const cached = loneChoiceFollowUps.get(key);
  if (cached !== undefined) return cached;
  const found = new Set<Polarity>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const record = node as { readonly kind?: unknown; readonly effects?: unknown };
    if (record.kind === "sequence" && Array.isArray(record.effects)) {
      const effects = record.effects as readonly EffectSpec[];
      effects.forEach((effect, index) => {
        if (effect.kind !== "vote" || (effect.choose !== true && !anyVoters) || !("permanent" in effect.for)) return;
        const who = effect.who;
        // Each player's own pair — "a creature they control and a creature
        // they don't" (Call to the Void) — is ranked the same whatever the
        // others pick: the least of one's own, the most of theirs.
        const paired = effect.for.and !== undefined;
        if (!(anyVoters || paired || who === "you" || (typeof who === "object" && "target" in who))) return;
        const next = effects.slice(index + 1).find((e) => e.kind === "for-each-voted");
        if (next?.kind !== "for-each-voted") return;
        found.add(slotPolarities(next.effect, 1)[0] ?? "either");
      });
    }
    for (const value of Object.values(node)) walk(value);
  };
  if (registry.has(name)) walk(registry.get(name));
  found.delete("either");
  const answer = found.size === 1 ? [...found][0] : null;
  loneChoiceFollowUps.set(key, answer);
  return answer;
}

const ownOnlyVotes = new Map<string, boolean>();

/**
 * Whether each vote for a permanent in `name`'s text has every voter choose
 * among their own (`for.permanent`'s `controlledBy` `"you"`, the voter):
 * Riches' "each opponent chooses a creature they control", an edict for each
 * of them. Malik's choice among one player's creatures (`controlledByRef`)
 * and Council's Judgment's among everyone's but the caster's are not.
 */
function votesOwnOnly(registry: CardRegistry, name: string): boolean {
  const cached = ownOnlyVotes.get(name);
  if (cached !== undefined) return cached;
  let own = 0;
  let other = 0;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const record = node as { readonly kind?: unknown; readonly for?: unknown };
    if (record.kind === "vote" && typeof record.for === "object" && record.for !== null && "permanent" in record.for) {
      const filter = (record.for as { readonly permanent: CardFilter }).permanent;
      if (filter.controlledBy === "you") own += 1;
      else other += 1;
    }
    for (const value of Object.values(node)) walk(value);
  };
  if (registry.has(name)) walk(registry.get(name));
  const answer = own > 0 && other === 0;
  ownOnlyVotes.set(name, answer);
  return answer;
}

function votePermanent(view: ControllerView, eligible: readonly ObjectId[], min: number): readonly ObjectId[] {
  const theirs = eligible.filter((id) => view.state.objects[id]?.controller !== view.player);
  const pick = theirs.find((id) => view.state.objects[id]?.isToken !== true) ?? theirs[0];
  if (pick !== undefined) return [pick];
  return min > 0 && eligible.length > 0 ? [eligible[0]] : [];
}

/**
 * The default proliferate answer for every non-scripted controller: everything
 * *you* control, plus yourself.
 *
 * Deliberately never an opponent's permanent. Adding a counter to something
 * you don't control is the move the old proliferate-everything code made for
 * you, and it ranges from pointless (growing their creature) to losing
 * (refilling their planeswalker). Skipping one of your own that happens to
 * carry a bad counter is the remaining imprecision, and it is the safe
 * direction — a searching bot can do better by scoring the subsets.
 */
function ownedProliferateTargets(
  view: ControllerView,
  eligible: readonly TargetRef[],
): readonly TargetRef[] {
  // A player's counters are theirs to want or not: yourself unless you're
  // poisoned or irradiated, an opponent only if they are — rad counters
  // mill and drain their player (rule 728.1), as poison kills.
  const poisoned = (player: PlayerId): boolean => {
    const counters = view.state.players[player]?.counters;
    return (counters?.poison ?? 0) > 0 || (counters?.rad ?? 0) > 0;
  };
  return eligible.filter((target) =>
    target.kind === "player"
      ? target.player === view.player
        ? !poisoned(target.player)
        : poisoned(target.player)
      : view.state.objects[target.object]?.controller === view.player,
  );
}

/**
 * The default time-travel answer (rule 701.56a): a suspended card one step
 * nearer its free cast, and an impending permanent nearer to being a
 * creature (rule 702.176a); every other permanent gets a counter — a
 * vanishing permanent stays longer, and the cards that count their own time
 * counters (Rotating Fireplace, Rose Tyler, The Moment) want more.
 */
function defaultTimeTravel(
  view: ControllerView,
  eligible: readonly ObjectId[],
): { readonly add: readonly ObjectId[]; readonly remove: readonly ObjectId[] } {
  const add: ObjectId[] = [];
  const remove: ObjectId[] = [];
  for (const id of eligible) {
    const object = view.state.objects[id];
    if (object === undefined) continue;
    if (object.zone === "exile" || object.castVia === "impending") remove.push(id);
    else add.push(id);
  }
  return { add, remove };
}

/** A queued action, optionally gated on a condition being true. */
export type ScriptEntry =
  | Action
  | { readonly action: Action; readonly when: (view: ControllerView) => boolean };

const entryAction = (entry: ScriptEntry): Action =>
  "action" in entry ? entry.action : entry;

const entryReady = (entry: ScriptEntry, view: ControllerView): boolean =>
  "action" in entry ? entry.when(view) : true;

type AttackChooser = (view: ControllerView) => readonly AttackerDeclaration[];
type BlockChooser = (view: ControllerView) => readonly BlockerDeclaration[];
type TargetChooser = (
  view: ControllerView,
  sourceName: string,
  specs: readonly TargetSpec[],
  legalOptions: readonly (readonly TargetRef[])[],
) => ChosenTargets;
type ZoneChooser = (
  view: ControllerView,
  eligible: readonly ObjectId[],
  min: number,
  max: number,
) => readonly ObjectId[];
type MulliganChooser = (view: ControllerView, count: number) => boolean;
type BottomChooser = (
  hand: readonly GameObject[],
  count: number,
) => readonly ObjectId[];
type CommanderReplacementChooser = (
  view: ControllerView,
  commander: ObjectId,
  movedTo: "graveyard" | "exile" | "hand" | "library",
) => boolean;
type CopyChooser = (
  view: ControllerView,
  source: ObjectId,
  options: readonly ObjectId[],
) => ObjectId | null;
type CreatureTypeChooser = (
  view: ControllerView,
  source: ObjectId,
  options: readonly string[],
) => string;
type ModesChooser = (
  view: ControllerView,
  minModes: number,
  maxModes: number,
  modeTexts: readonly string[],
) => readonly number[];
type SacrificeChooser = (
  view: ControllerView,
  eligible: readonly ObjectId[],
  count: number,
) => readonly ObjectId[];
type ScryChooser = (
  view: ControllerView,
  cards: readonly ObjectId[],
  mode: "scry" | "surveil",
) => readonly ObjectId[];
type ProliferateChooser = (
  view: ControllerView,
  eligible: readonly TargetRef[],
) => readonly TargetRef[];
type ManaSplitChooser = (
  view: ControllerView,
  colors: readonly ManaType[],
  amount: number,
) => Readonly<Partial<Record<ManaType, number>>>;
type TimeTravelChooser = (
  view: ControllerView,
  eligible: readonly ObjectId[],
) => { readonly add: readonly ObjectId[]; readonly remove: readonly ObjectId[] };
type DamageAssigner = (view: ControllerView, assignment: DamageAssignmentAsk) => DamageAnswer;

/**
 * Answering as a player for whoever controls them: passes every window, attacks
 * with nothing and blocks with nothing beyond what the rules require, since it
 * is no friend of theirs. {@link standInFor}.
 */
export class StandInController extends AutomaticController {
  declareBlockers(view: ControllerView): readonly BlockerDeclaration[] {
    const offer = view.legalActions().find((o) => o.kind === "declare-blockers");
    return offer?.kind === "declare-blockers" ? obeyingLure([], offer) : [];
  }
}

/**
 * Plays a fixed queue of priority actions (each firing when its `when` guard is
 * true), and delegates the other decisions to assignable callbacks. Useful for
 * tests and scripted demos.
 */
export class ScriptedController implements PlayerController {
  /** What answers as another player while this seat makes their decisions (rule
   * 723.5): a test's own controller for them, else the default. */
  standInFn: ((player: PlayerId) => PlayerController | undefined) | undefined = undefined;

  standIn(player: PlayerId): PlayerController {
    return this.standInFn?.(player) ?? new StandInController(player);
  }

  readonly playerId: PlayerId;
  private readonly queue: ScriptEntry[];

  declareAttackersFn: AttackChooser = () => [];
  /** "You may cast that card" — declines by default. */
  chooseCastNowFn: (view: ControllerView, offer: CastNowOffer) => CastSpellAction | PlayLandAction | null = () =>
    null;
  /** Which cards to discard — a cost's or an effect's. The front of the hand
   * by default. */
  chooseDiscardsFn: (hand: readonly GameObject[], count: number) => readonly ObjectId[] = (hand, count) =>
    discardFromFront(hand, count);
  declareBlockersFn: BlockChooser = () => [];
  assignCombatDamageFn: DamageAssigner = (_view, a) => standardDamageAssignment(a);
  chooseTargetsFn: TargetChooser = (view, _source, specs, legalOptions) =>
    firstOfEach(legalOptions, specs, view.targetFacts);
  chooseFromZoneFn: ZoneChooser = (_view, eligible, min, _max) => eligible.slice(0, min);
  mulliganFn: MulliganChooser = () => false;
  chooseBottomOfLibraryFn: BottomChooser = (hand, count) => discardFromFront(hand, count);
  // The command zone — except for a commander already there, which goes
  // where the effect moving it out is putting it (Command Beacon, Campfire).
  commanderReplacementFn: CommanderReplacementChooser = (view, commander) =>
    view.state.objects[commander]?.zone !== "command";
  payLifeForUntappedFn: (view: ControllerView, source: ObjectId, life: number) => boolean =
    () => false;
  revealMiracleFn: (view: ControllerView, card: ObjectId, cost: string | undefined) => boolean = () => true;
  revealForUntappedFn: CopyChooser = (_view, _source, options) => options[0] ?? null;
  chooseCopyFn: CopyChooser =(_view, _source, options) => options[0] ?? null;
  chooseEnchantFn: (
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
    players: readonly PlayerId[],
  ) => ObjectId | PlayerId = (_view, _source, options, players) => options[0] ?? players[0];
  chooseLegendToKeepFn: (view: ControllerView, name: string, options: readonly ObjectId[]) => ObjectId = (
    _view,
    _name,
    options,
  ) => options[0];
  orderTriggersFn: (view: ControllerView, triggers: readonly TriggerOrderEntry[]) => number[] = (_view, triggers) =>
    triggers.map((_, i) => i);
  chooseCreatureTypeFn: CreatureTypeChooser = (_view, _source, options) => options[0];
  chooseCardNameFn: (view: ControllerView, source: ObjectId, options: readonly string[], suggested: readonly string[]) => string = (
    _view,
    _source,
    options,
    suggested,
  ) => suggested[0] ?? options[0];
  separatePilesFn: (view: ControllerView, offer: SeparatePilesOffer) => readonly (readonly ObjectId[])[] = (view, offer) =>
    bestSeparationFor(offer, view.player);
  choosePileFn: (view: ControllerView, offer: ChoosePileOffer) => number = (view, offer) =>
    bestPileFor(offer.piles, offer.fates, offer.worth, offer.whose, view.player);
  chooseNumberFn: (view: ControllerView, offer: ChooseNumberOffer) => number = (_view, offer) => offer.min;
  choosePermanentOrPlayerFn: (view: ControllerView, offer: ChoosePermanentOrPlayerOffer) => TargetRef = (view, offer) =>
    defaultPermanentOrPlayer(view, offer);
  putStickerFn: (view: ControllerView, offer: PutStickerOffer) => StickerAnswer = (_view, offer) =>
    defaultSticker(offer);
  chooseReplacementOrderFn: (view: ControllerView, offer: ReplacementOrderOffer) => number = (_view, offer) => offer.best;
  chooseModesFn: ModesChooser = (_view, minModes) =>
    Array.from({ length: minModes }, (_unused, i) => i);
  chooseSacrificesFn: SacrificeChooser = (view, eligible, count) =>
    takeSacrifices(view, eligible, count);
  chooseScryFn: ScryChooser = () => [];

  /** Defaults to the same "everything you control" answer the other
   * controllers give, so a script only overrides it when the test is actually
   * about the choice. */
  chooseProliferateFn: ProliferateChooser = (view, eligible) =>
    ownedProliferateTargets(view, eligible);
  /** All of the first colour, as `AutomaticController`'s. */
  chooseManaSplitFn: ManaSplitChooser = (_view, colors, amount) =>
    colors.length === 0 ? {} : { [colors[0]]: amount };
  /** As `AutomaticController`'s (`defaultTimeTravel`). */
  chooseTimeTravelFn: TimeTravelChooser = (view, eligible) => defaultTimeTravel(view, eligible);
  chooseCounterRemovalsFn: (view: ControllerView, offer: CounterRemovalOffer) => readonly CounterRemoval[] = (view, offer) =>
    defaultCounterRemovals(offer, view.player);
  /** The first offered dungeon or room (`defaultVenture`). */
  chooseVentureFn: (view: ControllerView, offer: VentureOffer) => VentureAnswer = (_view, offer) => defaultVenture(offer);
  /** Your own first, up to `max` — see `ownPermanentsFirst`; under a power
   * cap, the most power that fits (`keepMostPower`). */
  choosePermanentsFn: (
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
    cap?: PowerCap,
  ) => readonly ObjectId[] = (view, eligible, min, max, cap) =>
    cap !== undefined
      ? keepMostPower(
          eligible.flatMap((id) => Array<ObjectId>(view.state.objects[id]?.stackCount ?? 1).fill(id)),
          cap.powers,
          cap.maxTotalPower,
        )
      : ownPermanentsFirst(view, eligible, min, max);
  /** The opponent with the least life — see `attackLowestLife`. */
  chooseAttackTargetsFn: (
    view: ControllerView,
    creatures: readonly EnterAttackingChoice[],
  ) => readonly AttackTargetChoice[] = attackLowestLife;

  constructor(playerId: PlayerId, script: readonly ScriptEntry[] = []) {
    this.playerId = playerId;
    this.queue = [...script];
  }

  enqueue(...entries: ScriptEntry[]): void {
    this.queue.push(...entries);
  }

  act(view: ControllerView): Action {
    const awaited = answerAwaited(this, view);
    if (awaited !== null) return awaited;

    const next = this.queue[0];
    if (
      next !== undefined &&
      entryAction(next).player === this.playerId &&
      entryReady(next, view)
    ) {
      this.queue.shift();
      return entryAction(next);
    }
    return passFor(this.playerId);
  }

  chooseDiscards(
    hand: readonly GameObject[],
    count: number,
  ): readonly ObjectId[] {
    return this.chooseDiscardsFn(hand, count);
  }

  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    return this.declareAttackersFn(view);
  }

  declareBlockers(view: ControllerView): readonly BlockerDeclaration[] {
    return this.declareBlockersFn(view);
  }

  assignCombatDamage(view: ControllerView, a: DamageAssignmentAsk): DamageAnswer {
    return this.assignCombatDamageFn(view, a);
  }

  chooseTargets(
    view: ControllerView,
    sourceName: string,
    specs: readonly TargetSpec[],
    legalOptions: readonly (readonly TargetRef[])[],
  ): ChosenTargets {
    return this.chooseTargetsFn(view, sourceName, specs, legalOptions);
  }

  chooseCastNow(view: ControllerView, offer: CastNowOffer): CastSpellAction | PlayLandAction | null {
    return this.chooseCastNowFn(view, offer);
  }

  chooseFromZone(
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
  ): readonly ObjectId[] {
    return this.chooseFromZoneFn(view, eligible, min, max);
  }

  mulligan(view: ControllerView, count: number): boolean {
    return this.mulliganFn(view, count);
  }

  chooseBottomOfLibrary(
    hand: readonly GameObject[],
    count: number,
  ): readonly ObjectId[] {
    return this.chooseBottomOfLibraryFn(hand, count);
  }

  commanderReplacement(
    view: ControllerView,
    commander: ObjectId,
    movedTo: "graveyard" | "exile" | "hand" | "library",
  ): boolean {
    return this.commanderReplacementFn(view, commander, movedTo);
  }

  payLifeForUntapped(view: ControllerView, source: ObjectId, life: number): boolean {
    return this.payLifeForUntappedFn(view, source, life);
  }

  revealMiracle(view: ControllerView, card: ObjectId, cost: string | undefined): boolean {
    return this.revealMiracleFn(view, card, cost);
  }

  revealForUntapped(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
  ): ObjectId | null {
    return this.revealForUntappedFn(view, source, options);
  }

  chooseCopy(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
  ): ObjectId | null {
    return this.chooseCopyFn(view, source, options);
  }

  chooseEnchant(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
    players: readonly PlayerId[],
  ): ObjectId | PlayerId {
    return this.chooseEnchantFn(view, source, options, players);
  }

  chooseLegendToKeep(view: ControllerView, name: string, options: readonly ObjectId[]): ObjectId {
    return this.chooseLegendToKeepFn(view, name, options);
  }

  orderTriggers(view: ControllerView, triggers: readonly TriggerOrderEntry[]): number[] {
    return this.orderTriggersFn(view, triggers);
  }

  chooseCreatureType(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
  ): string {
    return this.chooseCreatureTypeFn(view, source, options);
  }

  chooseCardName(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
    suggested: readonly string[],
  ): string {
    return this.chooseCardNameFn(view, source, options, suggested);
  }

  separatePiles(view: ControllerView, offer: SeparatePilesOffer): readonly (readonly ObjectId[])[] {
    return this.separatePilesFn(view, offer);
  }

  choosePile(view: ControllerView, offer: ChoosePileOffer): number {
    return this.choosePileFn(view, offer);
  }

  choosePermanentOrPlayer(view: ControllerView, offer: ChoosePermanentOrPlayerOffer): TargetRef {
    return this.choosePermanentOrPlayerFn(view, offer);
  }

  putSticker(view: ControllerView, offer: PutStickerOffer): StickerAnswer {
    return this.putStickerFn(view, offer);
  }

  chooseReplacementOrder(view: ControllerView, offer: ReplacementOrderOffer): number {
    return this.chooseReplacementOrderFn(view, offer);
  }

  chooseNumber(view: ControllerView, offer: ChooseNumberOffer): number {
    return this.chooseNumberFn(view, offer);
  }

  chooseModes(
    view: ControllerView,
    minModes: number,
    maxModes: number,
    modeTexts: readonly string[],
  ): readonly number[] {
    return this.chooseModesFn(view, minModes, maxModes, modeTexts);
  }

  chooseSacrifices(
    view: ControllerView,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[] {
    return this.chooseSacrificesFn(view, eligible, count);
  }

  chooseScry(
    view: ControllerView,
    cards: readonly ObjectId[],
    mode: "scry" | "surveil",
  ): readonly ObjectId[] {
    return this.chooseScryFn(view, cards, mode);
  }

  chooseProliferate(
    view: ControllerView,
    eligible: readonly TargetRef[],
  ): readonly TargetRef[] {
    return this.chooseProliferateFn(view, eligible);
  }

  chooseManaSplit(
    view: ControllerView,
    colors: readonly ManaType[],
    amount: number,
  ): Readonly<Partial<Record<ManaType, number>>> {
    return this.chooseManaSplitFn(view, colors, amount);
  }

  chooseTimeTravel(
    view: ControllerView,
    eligible: readonly ObjectId[],
  ): { readonly add: readonly ObjectId[]; readonly remove: readonly ObjectId[] } {
    return this.chooseTimeTravelFn(view, eligible);
  }

  chooseCounterRemovals(view: ControllerView, offer: CounterRemovalOffer): readonly CounterRemoval[] {
    return this.chooseCounterRemovalsFn(view, offer);
  }

  chooseVenture(view: ControllerView, offer: VentureOffer): VentureAnswer {
    return this.chooseVentureFn(view, offer);
  }

  choosePermanents(
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
    cap?: PowerCap,
  ): readonly ObjectId[] {
    return this.choosePermanentsFn(view, eligible, min, max, cap);
  }

  chooseAttackTargets(
    view: ControllerView,
    creatures: readonly EnterAttackingChoice[],
  ): readonly AttackTargetChoice[] {
    return this.chooseAttackTargetsFn(view, creatures);
  }
}

/**
 * The cast-time extras a `cast-spell` `LegalAction` may demand beyond targets:
 * the `kicked` flag (the engine enumerates kicked and unkicked as separate
 * actions, so it's just echoed back) and a choice of which permanent pays an
 * additional sacrifice cost (rule 601.2f — Harrow). needed-cards P8.
 */
/**
 * `count` of a tap cost's choices at random, a stack's id once per token
 * picked — the fuzzer's answer to a `tapCost` offer. Every token of a stack
 * is its own draw, so picking three of a stack of nine is as likely as
 * picking any three separate creatures.
 */
function randomTapPicks(offer: TapCostOffer, pickIndex: (n: number) => number): ObjectId[] {
  const pool: ObjectId[] = [];
  // "That share a creature type": all from one type's. Only such an offer draws
  // for it, so no other's seed moves.
  for (const id of offer.creatureTypes === undefined ? offer.choices : tapShareChoices(offer, pickIndex)) {
    // Under crew, a creature with no power to give would only lower the total.
    if (offer.totalPower !== undefined && (offer.power?.[id] ?? 0) <= 0) continue;
    for (let i = 0; i < (offer.copies?.[id] ?? 1); i += 1) pool.push(id);
  }
  const picked: ObjectId[] = [];
  // "Any number": how many at random, drawn only for such an offer.
  // At least `count` (a per-tap reduction's fewest — Explosive Singularity);
  // the same draw as ever where that's 0.
  const count = offer.anyNumber === true ? offer.count + pickIndex(Math.max(0, pool.length - offer.count) + 1) : offer.count;
  // Crew: random creatures until their power is enough.
  const more = (): boolean =>
    offer.totalPower !== undefined ? tapPicksPower(offer, picked) < offer.totalPower : picked.length < count;
  while (more() && pool.length > 0) {
    picked.push(pool.splice(pickIndex(pool.length), 1)[0]);
  }
  return picked;
}

/**
 * The fuzzer's answer to an escape cost's "exile N other cards from your
 * graveyard" offer: the newest `count` choices. Not the engine's own pick for
 * a driver that names none (the oldest), so the fuzzer exercises the chosen,
 * validated path; and drawn from no random source, since one more draw here
 * would re-point every fuzzer seed.
 */
function escapeExilePicks(
  legal: Extract<LegalAction, { kind: "cast-spell" }>,
): { escapeExile?: ObjectId[] } {
  const offer = legal.escapeExile;
  if (offer === undefined) return {};
  return { escapeExile: offer.choices.slice(offer.choices.length - offer.count) };
}

/**
 * `chosen`, fitted to the distinct-target range a `cast-spell` offer is
 * affordable at when a "for each target" cost modification reaches it
 * (Hinata, Dawn-Crowned — `LegalAction.targetCount`), else as it stands.
 * `null` when no re-pointing fits, and the driver should do something else.
 * Draws nothing from any random source, so a fuzzer seed replays the same
 * whether or not the offer carried a range.
 */
export function fitCastTargets(
  legal: Extract<LegalAction, { kind: "cast-spell" }>,
  chosen: readonly (TargetRef | null)[],
  options: readonly (readonly TargetRef[])[],
  specs: readonly TargetSpec[],
): (TargetRef | null)[] | null {
  // An opponent's Standard Bearer: a Flagbearer among them, where one fits
  // (rule 601.2c) — first, so the counts and costs below judge it.
  const aimed = withMustTarget(legal, chosen, options, specs);
  const counted = legal.targetCount === undefined ? [...aimed] : fitTargetCount(aimed, options, specs, legal.targetCount);
  const fitted =
    counted === null || legal.reducingTargets === undefined
      ? counted
      : withReducingTarget(counted, options, legal.reducingTargets, legal.reducingTargetsAtLeast ?? 1);
  return fitted === null || !targetsWithinTaxes(legal, fitted) ? null : fitted;
}

/**
 * A cast's or an activation's `chosen` targets with one of its offer's
 * `mustTargetOneOf` among them where one fits (an opponent's Standard Bearer,
 * rule 601.2c — `withRequiredTarget`), else as they stand: what every driver's
 * pick goes through, so the engine never refuses one for skipping a
 * Flagbearer. Draws nothing from any random source.
 */
export function withMustTarget(
  legal: { readonly mustTargetOneOf?: readonly ObjectId[] },
  chosen: readonly (TargetRef | null)[],
  options: readonly (readonly TargetRef[])[],
  specs: readonly TargetSpec[],
  facts?: TargetFacts,
): (TargetRef | null)[] {
  if (legal.mustTargetOneOf === undefined) return [...chosen];
  return withRequiredTarget(specs, options, chosen, legal.mustTargetOneOf, facts) ?? [...chosen];
}

/**
 * `chosen` with one of `reducing` among its targets — a spell offered only at
 * the price its `targetCostReduction` earns (`LegalAction.reducingTargets`):
 * as it stands if enough already are (`atLeast`), else each time the first
 * slot not already holding one that can take one not chosen elsewhere gets the
 * first such. `null` when none can.
 */
function withReducingTarget(
  chosen: (TargetRef | null)[],
  options: readonly (readonly TargetRef[])[],
  reducing: readonly (ObjectId | PlayerId)[],
  atLeast: number,
): (TargetRef | null)[] | null {
  const idOf = (ref: TargetRef): ObjectId | PlayerId => (ref.kind === "object" ? ref.object : ref.player);
  const earns = (ref: TargetRef | null | undefined): boolean => ref != null && reducing.includes(idOf(ref));
  const out = [...chosen];
  while (out.filter(earns).length < atLeast) {
    const taken = (ref: TargetRef): boolean => out.some((c) => c != null && idOf(c) === idOf(ref));
    let placed = false;
    for (let i = 0; i < options.length && !placed; i += 1) {
      if (earns(out[i])) continue;
      const pick = options[i].find((ref) => earns(ref) && !taken(ref));
      if (pick === undefined) continue;
      while (out.length < i) out.push(null);
      out[i] = pick;
      placed = true;
    }
    if (!placed) return null;
  }
  return out;
}

/**
 * What a cast of `legal` says beside its targets, its modes and its X: which
 * offer it is (`echoedChoices`) and what pays for it — a sacrifice picked by
 * `pickIndex` among those that leave `xValue` payable (a Treasure given up to
 * Reshape pays for none of it), and the delve and convoke that go with
 * `xValue` and `targets`.
 */
function castExtras(
  legal: Extract<LegalAction, { kind: "cast-spell" }>,
  pickIndex: (n: number, among: readonly ObjectId[]) => number,
  targets: readonly (TargetRef | null)[],
  xValue = 0,
  modes?: readonly number[],
): Partial<Extract<Action, { type: "cast-spell" }>> {
  const sac = legal.sacrifice;
  const giving = sac?.maxX === undefined ? (sac?.choices ?? []) : sac.choices.filter((id) => (sac.maxX?.[id] ?? Infinity) >= xValue);
  const convokeInfo = legal.convoke;
  // Delve as much as the cost at this X allows, oldest cards first.
  const delve = legal.delve === undefined ? undefined : delvePicks(legal.delve, xValue, "most");
  return {
    ...echoedChoices(legal),
    ...(giving.length > 0 ? { sacrifice: giving[pickIndex(giving.length, giving)] } : {}),
    ...(delve !== undefined ? { delve } : {}),
    // Echo back the allocation `legalActions` proved castable rather than
    // inventing one. A convoke-only-affordable spell is offered on the
    // strength of that specific allocation, which may pay coloured pips with
    // matching creatures — tapping the same creatures but having them all pay
    // "generic" can leave the cost uncovered, which is correct rules
    // behaviour and used to crash the fuzzer. Colour-aware convoke payment is
    // covered directly by `convoke.test.ts`. An X spell takes the payment
    // proved for its largest X, trimmed to the X actually chosen; one with
    // delve too, the payment for the cards it delves; and one that costs more
    // for each target (strive), the payment for as many as were chosen.
    ...(() => {
      if (convokeInfo === undefined) return {};
      const convoke = convokeProofFor(convokeInfo, xValue, distinctTargetCount(targets), delve?.length ?? 0, modes);
      return convoke.length > 0 ? { convoke } : {};
    })(),
  };
}

/**
 * Picks uniformly at random from `legalActions()`. Useful as a filler opponent
 * and as a fuzz test: a random-vs-random game that runs to completion exercises
 * every action path the engine claims is legal.
 */
/**
 * An `{X}` ability that can only be activated for X = 0 right now, while an
 * activation of it is already on the stack — Helix Pinnacle's "{X}: Put X
 * tower counters on this enchantment" with no mana open. Activating it is
 * free and legal any number of times, so a controller choosing uniformly
 * among its options stacks it without end (each copy hands priority back to
 * it); `RandomController` leaves it until the one on the stack resolves.
 * Any other ability with no cost to run out of does the same — Hyalopterous
 * Lemure's "{0}: … gets -1/-0 and gains flying" stacked 150 deep (fuzzer
 * seed 40, 2026-10-12) — so past three of one ability on the stack it waits
 * too. Not a rule — a fuzzing guard.
 */
function idleRepeat(state: GameState, offer: LegalAction): boolean {
  if (offer.kind !== "activate-ability" || offer.manaAbility === true) return false;
  const onStack = state.zones.shared.stack.filter((id) => {
    const object = state.objects[id];
    return (
      object?.kind === "ability" &&
      object.sourceObjectId === offer.source &&
      object.abilityIndex === offer.abilityIndex &&
      object.abilityKind === "activated"
    );
  }).length;
  const idleX = offer.xCost !== undefined && offer.xCost.maxX === 0;
  return onStack >= (idleX ? 1 : 3);
}

/**
 * The key `RandomController` counts a "{0}:" ability's activations under, or
 * "" for any other offer. {@link idleRepeat} stops one stacking up, but an
 * ability that resolves between activations never stacks: Mist Dragon's
 * "{0}: gains flying" and "{0}: loses flying" went back and forth thousands
 * of times in one turn (fuzzer seed 20, 2026-10-26), so past three a turn
 * each waits for the next. Not a rule — a fuzzing guard.
 */
function freeKey(offer: LegalAction): string {
  if (offer.kind !== "activate-ability" || offer.manaAbility === true) return "";
  return offer.text.startsWith("{0}:") ? `${offer.source}:${offer.abilityIndex}` : "";
}

export class RandomController extends AutomaticController {
  private readonly random: () => number;

  constructor(playerId: PlayerId, random: () => number = Math.random) {
    super(playerId);
    this.random = random;
  }

  /** Another player's decisions (rule 723) get the same dice, kept per player
   * for the free-activation count below. */
  private readonly standIns = new Map<PlayerId, RandomController>();

  standIn(player: PlayerId): PlayerController {
    let standIn = this.standIns.get(player);
    if (standIn === undefined) {
      standIn = new RandomController(player, this.random);
      this.standIns.set(player, standIn);
    }
    return standIn;
  }

  act(view: ControllerView): Action {
    // What a relation among targets reads, for `pickTargets` below.
    this.facts = view.targetFacts;
    if (view.state.turn.number !== this.freeTurn) {
      this.freeTurn = view.state.turn.number;
      this.freeUses.clear();
    }
    const options = view
      .legalActions()
      .filter((o) => !idleRepeat(view.state, o) && (this.freeUses.get(freeKey(o)) ?? 0) < 3);
    if (options.length === 0) return passFor(this.playerId);
    const offer = options[this.pickIndex(options.length)];
    const key = freeKey(offer);
    if (key !== "") this.freeUses.set(key, (this.freeUses.get(key) ?? 0) + 1);
    return this.toAction(offer);
  }

  /** {@link freeKey}'s activations this turn — see there. */
  private readonly freeUses = new Map<string, number>();
  private freeTurn = -1;

  /** The facts of the view being acted on — see `ControllerView.targetFacts`. */
  private facts: TargetFacts | undefined;

  private pickIndex(length: number): number {
    return Math.min(length - 1, Math.floor(this.random() * length));
  }

  /** A random target per slot, or a hole for a slot with no options (an
   * optional slot with nothing to point at). Also skips an optional slot at
   * random, so the fuzzer exercises both branches. */
  private pickTargets(
    options: readonly (readonly TargetRef[])[],
    specs: readonly TargetSpec[] = [],
  ): ChosenTargets {
    const picked: (TargetRef | null)[] = [];
    for (let i = 0; i < options.length; i += 1) {
      // Narrowed by an "another target" relation to an earlier slot's pick.
      const choices = fillableOptions(specs, options, picked.length, picked, this.facts);
      // An "any number of" group: a random subset of its candidates, none
      // included — ended by an empty slot where it isn't the last.
      if (anyNumberSlot([specs[i] ?? "creature"]) === 0) {
        const group = picked.length;
        // No more than the group's `max` (Magma Opus's four); a group without
        // one draws exactly as it always has.
        const spec = specs[i];
        const { min, max } = groupBounds(spec ?? "creature");
        // Each still fitting what's been taken (Reunion of the House's "total
        // power 10 or less") — drawn for first, so the draws don't change.
        const fits = (ref: TargetRef): boolean =>
          slotOptions(specs, options, picked.length, picked, this.facts).includes(ref);
        for (const ref of choices) {
          if (picked.length - group >= max) break;
          if (this.random() < 0.5 && fits(ref)) picked.push(ref);
        }
        // No fewer than its `min` (Inferno Titan's "one, two, or three
        // targets"): topped up in order, with no more draws, so a group
        // without one draws exactly as it always has.
        for (const ref of choices) {
          if (picked.length - group >= min) break;
          if (!picked.slice(group).includes(ref) && fits(ref)) picked.push(ref);
        }
        if (i === options.length - 1) break;
        picked.push(null);
        continue;
      }
      if (choices.length === 0) picked.push(null);
      else if (isOptionalSpec(specs[i] ?? "creature") && this.random() < 0.25) picked.push(null);
      else picked.push(choices[this.pickIndex(choices.length)]);
    }
    return picked;
  }

  /**
   * The `RandomSource` the decision modules answer through — this controller's
   * three private helpers, exposed as an interface.
   *
   * Arrow properties rather than bound methods so `this.random` is read at
   * *call* time: the field is assigned in the constructor, after class field
   * initialisers have run.
   */
  private readonly rng: RandomSource = {
    random: () => this.random(),
    pickIndex: (length) => this.pickIndex(length),
    pickTargets: (options, specs) => this.pickTargets(options, specs),
  };

  /** `legal` made an action with this controller's choices: with `random`
   * always 0, the plainest — no optional cost, the fewest modes, the least X
   * (`pay-preview.ts`). */
  actionFor(legal: LegalAction): Action {
    return this.toAction(legal);
  }

  private toAction(legal: LegalAction): Action {
    const player = this.playerId;
    // Every decision kind answers itself, in `decisions/<kind>.ts`. What is
    // left here is the priority actions, which answer no `AwaitingDecision`
    // and so have no module to live in.
    const answer = randomAnswerFor(legal, player, this.rng);
    if (answer !== null) return answer;
    switch (legal.kind) {
      case "play-land":
        return {
          type: "play-land",
          player,
          card: legal.card,
          ...(legal.face !== undefined ? { face: legal.face } : {}),
          ...(legal.graveyardGrant !== undefined ? { graveyardGrant: legal.graveyardGrant } : {}),
        };
      case "suspend":
        return {
          type: "suspend",
          player,
          card: legal.card,
          ...(legal.xCost !== undefined
            ? { xValue: (legal.xCost.minX ?? 0) + this.rng.pickIndex(legal.xCost.maxX - (legal.xCost.minX ?? 0) + 1) }
            : {}),
        };
      case "foretell":
        return { type: "foretell", player, card: legal.card };
      case "discard-at-will":
        return { type: "discard-at-will", player, card: legal.card };
      case "plot":
        return { type: "plot", player, card: legal.card, cost: legal.cost };
      case "take-companion":
        return { type: "take-companion", player };
      case "turn-face-up":
        return {
          type: "turn-face-up",
          player,
          permanent: legal.permanent,
          ...(legal.morph !== undefined ? { morph: true } : {}),
          ...(legal.xCost !== undefined ? { xValue: legal.xCost.maxX } : {}),
        };
      case "unlock-door":
        return { type: "unlock-door", player, permanent: legal.permanent, door: legal.door };
      case "roll-planar-die":
        return { type: "roll-planar-die", player };
      case "end-licid-effect":
        return { type: "end-licid-effect", player, permanent: legal.permanent };
      case "ignore-static-effect":
        return { type: "ignore-static-effect", player, permanent: legal.permanent };
      case "pay-delayed-deadline":
        return { type: "pay-delayed-deadline", player, delayed: legal.delayed };
      case "pay-any-time":
        return { type: "pay-any-time", player, payment: legal.payment };
      case "player-mana-ability":
        return { type: "player-mana-ability", player, ability: legal.ability };
      case "cycle":
        return { type: "cycle", player, card: legal.card };
      case "cast-spell": {
        // A targeted modal spell (Phase 11 EG-2): pick a random set of modes
        // whose targets are all fillable, then targets for them.
        if (legal.castModal !== undefined) {
          const cm = legal.castModal;
          const castable = cm.modes
            .map((_m, i) => i)
            .filter((i) => cm.modes[i].targetOptions.every((o) => o.length > 0));
          // A mode that may repeat (rule 700.2d) is drawn with replacement.
          const repeat = cm.repeatModes === true && castable.length > 0;
          if (!repeat && castable.length < cm.minModes) return passFor(player);
          if (castable.length === 0 && cm.minModes > 0) return passFor(player);
          const modes: number[] = [];
          if (cm.modeSets !== undefined) {
            // Spree (rule 702.172a): one of the sets it can pay for.
            if (cm.modeSets.length === 0) return passFor(player);
            modes.push(...cm.modeSets[this.pickIndex(cm.modeSets.length)]);
          } else {
            const most = repeat ? cm.maxModes : Math.min(cm.maxModes, castable.length);
            const want = cm.minModes + this.pickIndex(most - cm.minModes + 1);
            const pool = [...castable];
            for (let i = 0; i < want && pool.length > 0; i += 1) {
              modes.push(repeat ? pool[this.pickIndex(pool.length)] : pool.splice(this.pickIndex(pool.length), 1)[0]);
            }
          }
          modes.sort((a, b) => a - b);
          // Each mode's own relations ("another target opponent" — Will of
          // the Abzan) narrow its slots as they're picked.
          const picked = modes.flatMap((i) => this.pickTargets(cm.modes[i].targetOptions, cm.modes[i].targetSpecs));
          const fitted = fitCastTargets(
            legal,
            picked,
            modes.flatMap((i) => cm.modes[i].targetOptions),
            concatModeSpecs(modes.map((i) => cm.modes[i].targetSpecs)),
          );
          if (fitted === null) return passFor(player);
          // A group tied to X in a chosen mode (Heliod's Intervention): its
          // members and X fitted together, X drawn from what they allow.
          const modeSpecs = concatModeSpecs(modes.map((i) => cm.modes[i].targetSpecs));
          const withX = groupReadsX(modeSpecs) ? fitModalXGroup(modeSpecs, fitted, legal.xCost, 0) : null;
          if (groupReadsX(modeSpecs) && withX === null) return passFor(player);
          const targets = withX?.targets ?? fitted;
          const modalX =
            withX?.xValue === undefined
              ? undefined
              : withX.xValue +
                this.pickIndex(
                  Math.max(0, (fitModalXGroup(modeSpecs, targets, legal.xCost)?.xValue ?? withX.xValue) - withX.xValue) + 1,
                );
          return {
            type: "cast-spell",
            player,
            card: legal.card,
            targets,
            modes,
            ...(modalX !== undefined ? { xValue: modalX } : {}),
            ...castExtras(legal, (n) => this.pickIndex(n), targets, 0, modes),
            // Escalate's tap counts the modes beyond the first.
            ...(legal.tapCost !== undefined
              ? {
                  tap: randomTapPicks(
                    { ...legal.tapCost, count: tapCountForModes(legal.tapCost, modes) },
                    (n) => this.pickIndex(n),
                  ),
                }
              : {}),
            ...escapeExilePicks(legal),
          };
        }
        // Drawn in this order — targets, X, then the extras — so a seed
        // replays the same game.
        const targets = fitCastTargets(
          legal,
          this.pickTargets(legal.targetOptions, legal.targetSpecs),
          legal.targetOptions,
          legal.targetSpecs,
        );
        if (targets === null) return passFor(player);
        const minX = legal.xCost === undefined ? 0 : minXForTargets(legal.xCost, legal.targetCount, targets);
        const xValue =
          legal.xCost !== undefined
            ? minX + this.pickIndex(Math.max(0, maxXForTargets(legal.xCost, legal.targetCount, targets) - minX) + 1)
            : undefined;
        return {
          type: "cast-spell",
          player,
          card: legal.card,
          targets,
          ...(xValue !== undefined ? { xValue } : {}),
          ...castExtras(legal, (n) => this.pickIndex(n), targets, xValue),
          ...(legal.tapCost !== undefined
            ? { tap: randomTapPicks(legal.tapCost, (n) => this.pickIndex(n)) }
            : {}),
          ...escapeExilePicks(legal),
        };
      }
      case "activate-ability": {
        const sac = legal.sacrifice;
        return {
          type: "activate-ability",
          player,
          source: legal.source,
          abilityIndex: legal.abilityIndex,
          targets: withMustTarget(
            legal,
            this.pickTargets(legal.targetOptions, legal.targetSpecs),
            legal.targetOptions,
            legal.targetSpecs,
            this.facts,
          ),
          ...(legal.modes !== undefined ? { modes: legal.modes } : {}),
          ...(legal.otherChooser !== undefined ? { otherChooser: legal.otherChooser } : {}),
          ...(legal.costOption !== undefined ? { costOption: legal.costOption } : {}),
          ...(legal.costCard !== undefined ? { costCard: legal.costCard.card } : {}),
          ...(sac !== undefined && sac.choices.length > 0
            ? { sacrifice: sac.choices[this.pickIndex(sac.choices.length)] }
            : {}),
          // The colour this offer is for, its `sacrifice.choices` perhaps
          // only what makes it (Benthic Explorers). No draw: it's echoed.
          ...(legal.manaColors !== undefined ? { manaColors: legal.manaColors } : {}),
          ...(legal.xCost !== undefined
            ? {
                // `minX` is 0 but on an offer whose targets fix X, so every
                // other ability draws exactly what it always has.
                xValue:
                  (legal.xCost.minX ?? 0) +
                  this.pickIndex(legal.xCost.maxX - (legal.xCost.minX ?? 0) + 1),
              }
            : {}),
          ...(legal.tapCost !== undefined
            ? { tap: randomTapPicks(legal.tapCost, (n) => this.pickIndex(n)) }
            : {}),
        };
      }
      default:
        return passFor(player);
    }
  }
}

/**
 * What a land drop lets us cast this turn (`castableAfterPlay`): how many
 * spells we'd cast together, following our own first pick one spell deep (0,
 * 1 or 2 — `castTogether`), how many one at a time, and the most mana those
 * casts could spend (`manaSpendable`). Each breaks the ties of the one before.
 */
export interface LandReach {
  readonly together: number;
  readonly castable: number;
  readonly spent: number;
}

/** The mana rocks in hand {@link HeuristicBotController} weighs casting first
 * as it counts what a land drop lets it spend: every way of taking them. */
const MOST_ROCKS = 4;

/** A land the view can't look past. */
const NO_REACH: LandReach = { together: 0, castable: 0, spent: 0 };

/** Keywords that get an attacker past most blockers (`bestRingBearer`,
 * `keywordsForNothing`). */
const ATTACK_EVASION: readonly Keyword[] = ["flying", "unblockable", "menace", "shadow", "fear", "intimidate", "skulk", "horsemanship"];

/** The parts of an ability's cost that buy nothing by being paid
 * (`keywordsForNothing`). */
const PLAIN_COSTS: ReadonlySet<string> = new Set(["mana", "tap", "tapOthers", "payLife"]);

/** The look ahead's copy `from`, one step (or several) further on, keeping
 * the look's own events (`ControllerView.continueAfter`); `null` if the
 * engine refused it or the view can't look further. */
const carryOn = (from: ControllerView, action: Action | readonly Action[]): ControllerView | null =>
  from.continueAfter?.(action) ?? null;

/** Positive when `a` reaches further than `b`, 0 when they're level. */
export function compareReach(a: LandReach, b: LandReach): number {
  if (a.together !== b.together) return a.together - b.together;
  return a.castable !== b.castable ? a.castable - b.castable : a.spent - b.spent;
}

type CastSpellLegal = Extract<LegalAction, { kind: "cast-spell" }>;

/** A spell that mana paid by hand would cast, and the steps that make the mana
 * (`HeuristicBotController.handManaLine`). */
export interface ByHandPlay {
  readonly steps: readonly Action[];
  readonly cast: CastSpellLegal;
}
type CastNowOffer = Extract<LegalAction, { kind: "cast-now" }>;
type CastSpellAction = Extract<Action, { type: "cast-spell" }>;
type PlayLandAction = Extract<Action, { type: "play-land" }>;
type PlayLandLegal = Extract<LegalAction, { kind: "play-land" }>;
type ActivateAbilityLegal = Extract<LegalAction, { kind: "activate-ability" }>;
type DeclareAttackersLegal = Extract<LegalAction, { kind: "declare-attackers" }>;
type DeclareBlockersLegal = Extract<LegalAction, { kind: "declare-blockers" }>;

/**
 * A basic heuristic opponent for live rooms (not the random-vs-random
 * fuzzer's `RandomController`): each priority window, plays a land if it
 * can, else casts the highest-mana-value affordable spell, else activates a
 * non-mana ability, else passes — repeated calls to `act` greedily spend a
 * turn's resources with no lookahead. (Mana abilities are deliberately never
 * activated on their own; see `isManaOnlyAbility`.) Attacks with everything that can, aimed at
 * whichever defender has the least life/loyalty; blocks favorable trades
 * first, then chump-blocks against lethal damage. Every other decision
 * (targeting, modes, sacrifice, scry, mulligan, ...) falls back to
 * `AutomaticController`'s existing conservative defaults — deliberately
 * simple, "plays a sensible game" rather than "plays well". See the "basic
 * bots" plan and `heuristic-bot.test.ts` for known limitations (no combat
 * math beyond power/toughness, no block prediction before attacking).
 */
/** How many times `HeuristicBotController` will activate one ability of one
 * permanent in a single turn. A backstop, not a strategy: an ability with no
 * real cost (Equip {0}) can otherwise be activated forever, and a bot that
 * never passes priority hangs the game it's in. */
const MAX_ACTIVATIONS_PER_TURN = 4;

const damageAbilityMemo = new Map<string, boolean>();

/** Whether the card named `name` has an activated ability that deals damage
 * to a target (`standingKill`'s cheap first question, kept per name). */
function hasDamageAbility(registry: CardRegistry, name: string): boolean {
  let found = damageAbilityMemo.get(name);
  if (found === undefined) {
    found =
      registry.has(name) &&
      (registry.get(name).activated ?? []).some((a) => JSON.stringify(a.effect ?? null).includes('"kind":"damage"'));
    damageAbilityMemo.set(name, found);
  }
  return found;
}

/** Whether `effect` deals damage as it resolves, itself or as a step of it. */
function dealsNow(effect: EffectSpec): boolean {
  return effect.kind === "damage" || (effect.kind === "sequence" && effect.effects.some(dealsNow));
}

/** What an activated ability's damage is worth when it kills an opponent's
 * permanent (`activationWorth`): a card, on `effect-worth.ts`'s scale. */
const KILL_WORTH = 2;

/** Putting a player out of the game, on the same scale: over anything its cost gives up. */
const FINISHES_A_PLAYER = 40;

/** `targetValue` of a 2/2 for two, about the least creature that is a card. */
const A_CARD_OF_CREATURE = 6;

const exilingTheRest = new WeakMap<object, boolean>();
/** Whether a spell's own search exiles all of the library it doesn't find
 * (Doomsday); kept with the effect, as it is asked of every spell in hand. */
function exilesTheRest(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "search-library") return effect.exileRest === true && effect.whose === undefined;
  if (effect.kind !== "sequence") return false;
  let known = exilingTheRest.get(effect);
  if (known === undefined) exilingTheRest.set(effect, (known = effect.effects.some(exilesTheRest)));
  return known;
}

/** Lands in play past which one more in hand is hardly a card (`discardedFor`). */
const LANDS_PLENTY = 7;


/** The steps of our own turn with our attack still ahead of us. */
const ATTACK_AHEAD: ReadonlySet<string> = new Set(["upkeep", "draw", "precombat-main", "begin-combat"]);

/** How far above its host a creature must rank (`targetValue`) before v1
 * moves equipment onto it: about a 2/2's worth, so near-equals never trade
 * it back and forth (`isPointlessReattach`). */
const REATTACH_MARGIN = 3;

/** Lands past which ramping by sacrificing a creature stops being worth its
 * body (`isCreatureFetchDue`). */
const LANDS_BEFORE_FLOOD = 7;

/** A fetch that pays life (Polluted Delta) isn't cracked at this much life or
 * less above its payment — see `isFreeFetch`. */
const FETCH_LIFE_FLOOR = 4;

/** What a spell put off a turn by a payment is worth, for each mana of it, on
 * `effectWorth`'s scale (where a card is 2 and mana spent half a point): the
 * most paying may gain over declining and still be declined for the spell
 * (`HeuristicBotController.chooseModes`). */
const SPELL_DELAY_PER_MANA = 0.5;

/** Where a card cast under a permission is, by how the cast names it
 * (`neverOnTheirTurn`). */
const PERMITTED_FROM: Readonly<Record<string, PlayFrom>> = {
  impulse: "exile",
  "graveyard-permission": "graveyard",
  "library-top": "library-top",
};

/** What a card drawn past what our hand can hold at cleanup is worth, on that
 * scale: a choice of which to keep (`drawsWorthPaying`). */
const PAST_HAND_WORTH = 0.25;

/** The most of `mana` that spells of these costs can use together. */
function mostSpent(costs: readonly number[], mana: number): number {
  if (mana <= 0) return 0;
  const reached = new Array<boolean>(mana + 1).fill(false);
  reached[0] = true;
  for (const cost of costs) {
    if (cost <= 0) continue;
    for (let total = mana; total >= cost; total -= 1) if (reached[total - cost]) reached[total] = true;
  }
  return reached.lastIndexOf(true);
}

/** Whether the choice pending is a "you may pay {X}" for that many cards
 * (Well of Lost Dreams), answered yes by `modes`. */
function drawsForX(awaiting: Extract<GameState["awaiting"], { readonly kind: "choose-modes" }>, modes: readonly number[]): boolean {
  if (awaiting.cost === undefined || !awaiting.cost.includes("{X}") || modes.length !== 1) return false;
  const effect = awaiting.modes[modes[0]!]?.effect;
  return effect?.kind === "draw" && effect.amount === "x" && effect.target === undefined && (effect.who === undefined || effect.who === "you");
}

/** The life an effect makes its controller lose outright — a ward payment's
 * "Pay N life" part, which is a `lose-life` of `"you"` inside its mode. */
function lifePaidBy(effect: EffectSpec | undefined): number {
  if (effect === undefined) return 0;
  if (effect.kind === "sequence") {
    return effect.effects.reduce((n, each) => n + lifePaidBy(each), 0);
  }
  return effect.kind === "lose-life" && effect.who === "you" && typeof effect.amount === "number"
    ? effect.amount
    : 0;
}

/** The poison counters an effect gives its controller outright — a ward
 * payment's "Get five poison counters" part, an `add-player-counters` of
 * `"you"` inside its mode. */
function poisonTakenBy(effect: EffectSpec | undefined): number {
  if (effect === undefined) return 0;
  if (effect.kind === "sequence") {
    return effect.effects.reduce((n, each) => n + poisonTakenBy(each), 0);
  }
  return effect.kind === "add-player-counters" &&
    effect.counter === "poison" &&
    effect.who === "you" &&
    typeof effect.amount === "number"
    ? effect.amount
    : 0;
}

/** Shock lands are paid for only while life stays above this after paying —
 * the evaluation's danger line (`LIFE_DANGER_AT` in `bot/features.ts`). */
const SHOCK_LIFE_FLOOR = 15;

/**
 * Whether `name` is a permanent spell with a landfall trigger of its own
 * ("whenever a land you control enters"): cast before the turn's land drop,
 * it sees the land enter. Mana is the same in either order, so casting it
 * first costs nothing. Reported from a live game (2026-10-04): a bot played
 * a Swamp and then Jaddi Offshoot, missing a life.
 */
export function isLandfallPermanent(registry: CardRegistry, name: string): boolean {
  if (!registry.has(name)) return false;
  const def = registry.get(name);
  if (def.types.includes("instant") || def.types.includes("sorcery") || def.types.includes("land")) return false;
  return def.triggered.some((ability) => {
    const trigger = ability.trigger as {
      readonly on?: unknown;
      readonly who?: unknown;
      readonly filter?: { readonly type?: unknown; readonly types?: unknown };
    };
    if (trigger.on !== "enters-battlefield" || trigger.who !== "you-control") return false;
    const filter = trigger.filter;
    return filter?.type === "land" || (Array.isArray(filter?.types) && filter.types.includes("land"));
  });
}

/** Whether two targets name the same player or object. */
/**
 * New targets for a copy, as many as it has (rule 707.10c): a slot `chosen`
 * leaves empty, as an "up to two" may be when it is first cast, keeps its own
 * target, or takes one another slot gave up where its own has gone to another.
 * With neither to be had they all stay as they are. A copied Force of Vigor
 * moved to the one artifact worth it, its other slot empty, was refused and
 * stopped the game (2026-12-29).
 */
function asManyAsBefore(
  chosen: ChosenTargets,
  current: readonly TargetRef[],
  options: readonly (readonly TargetRef[])[],
): ChosenTargets {
  const out: (TargetRef | null)[] = current.map((_, i) => chosen[i] ?? null);
  for (let i = 0; i < out.length; i += 1) {
    if (out[i] !== null) continue;
    const free = (ref: TargetRef): boolean => !out.some((t) => t !== null && sameRef(t, ref));
    const kept = [current[i], ...current].find((ref) => free(ref) && (options[i] ?? []).some((o) => sameRef(o, ref)));
    if (kept === undefined) return current;
    out[i] = kept;
  }
  return out;
}

function sameRef(a: TargetRef, b: TargetRef): boolean {
  return a.kind === "player"
    ? b.kind === "player" && a.player === b.player
    : b.kind === "object" && a.kind === "object" && a.object === b.object;
}

/**
 * Whether `name` is a permanent spell with a "whenever you cast" trigger of
 * its own — Shiko and Narset's Flurry, Monastery Mentor, Young Pyromancer:
 * cast before the turn's other spells, it sees them. Shiko from the command
 * zone is the turn's first spell herself, so the next is her second (the user,
 * 2026-10-04).
 */
export function isCastPayoff(registry: CardRegistry, name: string): boolean {
  if (!registry.has(name)) return false;
  const def = registry.get(name);
  if (def.types.includes("instant") || def.types.includes("sorcery") || def.types.includes("land")) return false;
  return def.triggered.some((ability) => {
    const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
    return trigger.on === "cast-spell" && trigger.who === "you";
  });
}

/**
 * Which of the turn's spells `name`'s "whenever you cast your Nth spell each
 * turn" trigger pays off (Shiko and Narset's Flurry: 2), or null when it has
 * none. Such a payoff has to come before the spell it counts to, where a
 * plain cast payoff (Young Pyromancer) only has to come before the spells it
 * sees — so with both castable, it goes first (a live misplay, 2026-10-08:
 * Pyromancer first made Shiko the second spell and Swords to Plowshares the
 * third, and nothing was copied).
 */
export function spellCountPayoff(registry: CardRegistry, name: string): number | null {
  if (!registry.has(name)) return null;
  for (const ability of registry.get(name).triggered) {
    const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown; readonly nthEachTurn?: unknown };
    if (trigger.on === "cast-spell" && trigger.who === "you" && typeof trigger.nthEachTurn === "number") {
      return trigger.nthEachTurn;
    }
  }
  return null;
}

/**
 * Whether a spell-count payoff `player` controls on the battlefield is
 * waiting for their next spell: they have cast one fewer this turn than the
 * one it counts to. That spell is the one Flurry copies, so it shouldn't go to
 * whatever comes first.
 */
function spellCountPayoffWaiting(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  const cast = state.players[player]?.spellsCastThisTurn ?? 0;
  return state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) return false;
    return spellCountPayoff(registry, rulesTextName(object)) === cast + 1;
  });
}

/**
 * Whether a permanent of `player`'s pays off a spell they cast at this moment
 * and not at another: Fire Lord Azula, who copies what is cast while she is
 * attacking, or a "during your turn". A spell held for its own moment misses
 * that one: Chaos Warp sat in hand through her whole attack, 38 points ahead
 * of not casting it, where its lead in the main phase had been 17 (a game read
 * by eye, 2026-12-22).
 */
function castPayoffNow(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  const passing = (condition: unknown, object: GameObject): boolean => {
    if (condition === null || typeof condition !== "object") return false;
    const { kind, filter, duringCombat } = condition as {
      readonly kind?: unknown;
      readonly filter?: { readonly attacking?: unknown };
      readonly duringCombat?: unknown;
    };
    if (kind === "your-turn") return activePlayerOf(state) === player;
    if (kind === "turn-structure") return duringCombat === true && phaseOfStep(state.turn.step) === "combat";
    return kind === "source" && filter?.attacking === true && object.attacking !== null;
  };
  return state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) return false;
    const name = rulesTextName(object);
    if (!registry.has(name)) return false;
    return registry.get(name).triggered.some((ability) => {
      const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
      if (trigger.on !== "cast-spell" || trigger.who !== "you") return false;
      return passing(ability.whileCondition, object) || passing(ability.condition, object);
    });
  });
}

/** Whether `action` is a spell aimed at a permanent or a player — what Flurry
 * copies (anything else draws a card instead). */
function aimsAtPermanentOrPlayer(state: GameState, action: Action): boolean {
  if (action.type !== "cast-spell") return false;
  return (action.targets ?? []).some(
    (target) =>
      target !== null &&
      (target.kind === "player" || state.objects[target.object]?.zone === "battlefield"),
  );
}

/**
 * The filters of `name`'s "whenever a [permanent] you control enters"
 * triggers, when it's a permanent spell — Dragon Tempest's flyers and
 * Dragons: cast before the creature it pays off, it sees that creature enter
 * (a live misplay, 2026-10-07: a Dragon cast first, Tempest after). A land
 * filter is left to `isLandfallPermanent`.
 */
export function entersPayoffFilters(registry: CardRegistry, name: string): readonly CardFilter[] {
  if (!registry.has(name)) return [];
  const def = registry.get(name);
  if (def.types.includes("instant") || def.types.includes("sorcery") || def.types.includes("land")) return [];
  return def.triggered.flatMap((ability) => {
    const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown; readonly filter?: CardFilter };
    if (trigger.on !== "enters-battlefield" || trigger.who !== "you-control" || trigger.filter === undefined) return [];
    const filter = trigger.filter;
    const land = filter.type === "land" || (Array.isArray(filter.types) && filter.types.includes("land"));
    return land ? [] : [filter];
  });
}

/** What casting `name` would pay off for `player`, each time a spell it sees is
 * cast (a cast payoff) or a permanent it sees enters (`entersPayoffFilters`):
 * a test of the card that follows it, or `null` for no payoff. */
export function paysOffFor(
  state: GameState,
  registry: CardRegistry,
  name: string,
  player: PlayerId,
): ((card: ObjectId) => boolean) | null {
  const takes = (card: ObjectId, filter: CardFilter | undefined): boolean =>
    filter === undefined || matchesFilter(state, registry, card, filter, { you: player });
  if (isCastPayoff(registry, name)) {
    // A spell it would see: one its trigger's filter takes (Beast
    // Whisperer's creature spells, not the Opt that used to count — the
    // bot audit's Q7, 2026-11-10).
    const filters = registry.get(name).triggered.flatMap((ability) => {
      const trigger = ability.trigger;
      return trigger.on === "cast-spell" && trigger.who === "you" ? [trigger.filter] : [];
    });
    return (card) => filters.some((filter) => takes(card, filter));
  }
  const filters = entersPayoffFilters(registry, name);
  if (filters.length === 0) return null;
  return (card) => {
    const cardName = state.objects[card]?.cardName ?? "";
    return registry.has(cardName) && isPermanentCard(registry, cardName) && filters.some((filter) => takes(card, filter));
  };
}

/**
 * The payoff permanent among `offers` to cast before anything else: one that
 * sees a spell cast or a permanent enter (`paysOffFor`) which could still be
 * cast once it has resolved, so the payoff sees it. Null when there's none, or
 * nothing could follow.
 *
 * Of several, the one that sees the most of the others and is seen by the
 * fewest: Warleader's Call before Molten Gatekeeper and Suture Priest, which
 * each trigger it as they enter and which never see it, an enchantment. The
 * first listed went first, 18 damage to each opponent for 22 (a person's turn
 * played by the bot, VDC63-1 turn 31, 2026-12-21).
 *
 * A spell-count payoff (`spellCountPayoff`, Flurry) is tried before the
 * others. And while one of ours waits for its spell (`spellCountPayoffWaiting`),
 * that spell isn't handed to a payoff that targets nothing when a spell Flurry
 * would copy is castable: the search chooses it, and its rollout sees the copy.
 *
 * `onceResolved` is what could be done after an offer resolves, for a look a
 * question of ours on the way stops: with Norin the Wary out, every spell cast
 * asks where he goes, and no payoff in his deck ever went first.
 */
export function payoffFirst<T extends Action>(
  view: ControllerView,
  registry: CardRegistry,
  offers: readonly T[],
  onceResolved?: (offer: T) => readonly LegalAction[] | undefined,
): T | null {
  const { state } = view;
  const nameOf = (offer: T): string => (offer.type === "cast-spell" ? (state.objects[offer.card]?.cardName ?? "") : "");
  const counts = (offer: T): boolean => offer.type === "cast-spell" && spellCountPayoff(registry, nameOf(offer)) !== null;
  // What follows an enters payoff is castable at sorcery speed, so read once
  // it has resolved: it, and everyone passing round. A cast payoff is read as
  // it goes on the stack, by what can be cast over it: read resolved, Helga,
  // Skittish Seer went ahead of the Angels she shares her mana with, and two
  // of the kept games' turns came out 35 and 24 points worse (2026-12-21).
  const after = (offer: T): readonly LegalAction[] => {
    if (isCastPayoff(registry, nameOf(offer))) return view.legalActionsAfter?.(offer) ?? [];
    const order = state.turnOrder.filter((p) => !state.players[p].hasLost);
    const from = order.indexOf(offer.player);
    const passes = [...order.slice(from), ...order.slice(0, from)].map((p) => passFor(p));
    const seen = view.legalActionsAfter?.([offer, ...passes]) ?? [];
    return seen.some((a) => a.kind === "cast-spell" || a.kind === "pass-priority") ? seen : (onceResolved?.(offer) ?? seen);
  };
  const found: { readonly offer: T; readonly card: ObjectId; readonly sees: (card: ObjectId) => boolean }[] = [];
  for (const offer of [...offers.filter(counts), ...offers.filter((o) => !counts(o))]) {
    if (offer.type !== "cast-spell" || offer.face !== undefined) continue;
    if (
      spellCountPayoffWaiting(state, registry, offer.player) &&
      !aimsAtPermanentOrPlayer(state, offer) &&
      offers.some((other) => other !== offer && aimsAtPermanentOrPlayer(state, other))
    ) {
      continue;
    }
    const sees = paysOffFor(state, registry, nameOf(offer), offer.player);
    // Only worth asking what's castable after it when something castable now
    // would trigger it.
    const follows = (card: ObjectId): boolean => card !== offer.card && sees?.(card) === true;
    if (sees === null || !offers.some((o) => o.type === "cast-spell" && follows(o.card))) continue;
    if (found.some((other) => other.card === offer.card)) continue;
    if (!after(offer).some((a) => a.kind === "cast-spell" && follows(a.card))) continue;
    if (counts(offer)) return offer;
    found.push({ offer, card: offer.card, sees: follows });
  }
  if (found.length < 2) return found[0]?.offer ?? null;
  const castable = new Set(offers.flatMap((o) => (o.type === "cast-spell" ? [o.card] : [])));
  const lead = (one: (typeof found)[number]): number =>
    [...castable].filter((card) => one.sees(card)).length - found.filter((other) => other !== one && other.sees(one.card)).length;
  return found.reduce((best, one) => (lead(one) > lead(best) ? one : best)).offer;
}

/**
 * How much an ability's own effect changes its controller's life, where it
 * can be told: a fixed "you gain N life", or Tree of Redemption's exchange of
 * our life with its toughness. 0 for anything else.
 */
function lifeDelta(
  state: GameState,
  registry: CardRegistry,
  effect: EffectSpec | null | undefined,
  source: ObjectId,
  me: PlayerId,
): number {
  if (effect === null || effect === undefined) return 0;
  if (effect.kind === "sequence") {
    return effect.effects.reduce((n, each) => n + lifeDelta(state, registry, each, source, me), 0);
  }
  if (effect.kind === "gain-life" && effect.who === undefined && typeof effect.amount === "number") return effect.amount;
  if (effect.kind === "exchange-life-stat" && effect.target === "source" && effect.player === undefined) {
    return computeCharacteristics(state, registry, source)[effect.stat] - state.players[me].life;
  }
  return 0;
}

/** Whether `effect` takes the last of an opponent's life by itself, a fixed
 * loss or damage to each of them, and leaves `me` some: what Bolas's Citadel's
 * ten permanents are for. */
function finishesAnOpponent(state: GameState, effect: EffectSpec | null | undefined, me: PlayerId): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") return effect.effects.some((each) => finishesAnOpponent(state, each, me));
  if (effect.kind !== "lose-life" && effect.kind !== "damage") return false;
  const { amount, who } = effect;
  if (typeof amount !== "number" || (who !== "each-opponent" && who !== "each-player")) return false;
  if (who === "each-player" && state.players[me].life <= amount) return false;
  return state.turnOrder.some((p) => p !== me && !state.players[p].hasLost && state.players[p].life <= amount);
}

/** Whether `effect` exiles its own source and brings it straight back, as a
 * creature of `me`'s: Jill, Shiva's Dominant's "exile Jill, then return it to
 * the battlefield transformed", a new object and untapped (rule 400.7). */
function comesStraightBack(
  state: GameState,
  registry: CardRegistry,
  effect: EffectSpec | null | undefined,
  source: ObjectId,
  me: PlayerId,
): boolean {
  if (effect?.kind !== "flicker" || effect.target !== "source" || effect.returnAt !== undefined) return false;
  const object = state.objects[source];
  if (object === undefined || object.isToken || (object.owner !== me && effect.underYourControl !== true)) return false;
  const front = registry.has(object.cardName) ? registry.get(object.cardName) : undefined;
  const back = effect.transformed === true ? front?.faces?.[1] : object.cardName;
  return back !== undefined && registry.has(back) && registry.get(back).types.includes("creature");
}

/** Whether every amount `effect` has is X — so at X = 0 it does nothing.
 * False for an effect with no amounts at all, or a fixed one beside X. */
function onlyScalesWithX(effect: EffectSpec | null | undefined): boolean {
  let x = 0;
  let fixed = 0;
  const visit = (node: unknown, key: string | null): void => {
    if (node === "x") {
      x += 1;
      return;
    }
    if (typeof node === "number" && key !== null && AMOUNT_KEYS.has(key)) {
      if (node !== 0) fixed += 1;
      return;
    }
    if (node === null || typeof node !== "object") return;
    // 2ˣ is 1 at X = 0 (Mathemagics): it does something however small X is.
    if ("powerOfTwo" in node) {
      fixed += 1;
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) visit(child, key);
      return;
    }
    for (const [k, child] of Object.entries(node)) visit(child, k);
  };
  visit(effect, null);
  return x > 0 && fixed === 0;
}

/** The keys an effect's amounts sit under. */
const AMOUNT_KEYS: ReadonlySet<string> = new Set(["amount", "power", "toughness", "count"]);

/** Whether `def` makes its controller's own spells cheaper: a static cost
 * reduction for spells "you cast" (or anyone's), Urza's Incubator's included. */
function reducesOwnSpells(def: CardDefinition): boolean {
  return def.static.some((ability) => {
    const modification = ability.costModification;
    return modification?.reduceGeneric !== undefined && modification.when?.caster !== "opponent";
  });
}

/** Whether `name` is a permanent card: cast, it enters the battlefield. */
function isPermanentCard(registry: CardRegistry, name: string): boolean {
  const types = registry.get(name).types;
  return !types.includes("instant") && !types.includes("sorcery");
}

/**
 * Whether `name` is an instant that hands its target's controller a creature
 * token for what it takes — Beast Within's 3/3 Beast, Pongify's Ape. Cast on
 * that player's own turn, the token can't attack until their next one; cast
 * on ours, it's ready for theirs. Reported from a live game (2026-10-04):
 * Beast Within on dave's Nesting Dragon in alice's own main phase.
 */
export function compensatesTarget(registry: CardRegistry, name: string): boolean {
  if (!registry.has(name)) return false;
  const def = registry.get(name);
  if (!def.types.includes("instant")) return false;
  return /"kind":"create-token"[^}]*"who":"target-controller"|"who":"target-controller"[^}]*"kind":"create-token"/.test(
    JSON.stringify(def.effect ?? null),
  );
}

const copiesMemo = new WeakMap<CardDefinition, boolean>();

/** Whether `def` destroys its target and leaves the one who controlled it
 * copies (Saw in Half): nothing to do to an opponent's creature. */
export function leavesCopies(def: CardDefinition): boolean {
  let known = copiesMemo.get(def);
  if (known === undefined) {
    known = /"kind":"create-token-copy","of":0[^}]*"who":"its-controller"/.test(JSON.stringify(def.effect ?? null));
    copiesMemo.set(def, known);
  }
  return known;
}

/** What a yes does for the player an `each-player-may` of `def`'s asks with
 * `text`, or `null` where the question isn't one. */
function offeredToEach(def: CardDefinition | undefined, text: string): EffectSpec | null {
  if (def === undefined) return null;
  const find = (value: unknown): EffectSpec | null => {
    if (value === null || typeof value !== "object") return null;
    const node = value as { readonly kind?: unknown; readonly prompt?: unknown; readonly effect?: EffectSpec };
    if (node.kind === "each-player-may" && node.prompt === text && node.effect !== undefined && !("costLife" in value)) return node.effect;
    for (const item of Object.values(value)) {
      const found = find(item);
      if (found !== null) return found;
    }
    return null;
  };
  return find([def.effect, def.triggered.map((t) => t.effect), def.activated.map((a) => a.effect)]);
}

/** What follows for us from doing what an `each-player-may` of `def`'s offers as
 * `text` ("you may sacrifice a creature. When you do, …"), or `null`: the mode
 * asked about is the price alone. */
function ifWeDo(def: CardDefinition | undefined, text: string): EffectSpec | null {
  if (def === undefined) return null;
  const find = (value: unknown): EffectSpec | null => {
    if (value === null || typeof value !== "object") return null;
    const node = value as {
      readonly kind?: unknown;
      readonly who?: unknown;
      readonly options?: readonly { readonly text?: string }[];
      readonly ifDid?: EffectSpec;
    };
    if (node.kind === "each-player-may" && node.who === "you" && node.ifDid !== undefined && node.options?.some((o) => o.text === text) === true) {
      return node.ifDid;
    }
    for (const item of Object.values(value)) {
      const found = find(item);
      if (found !== null) return found;
    }
    return null;
  };
  return find([def.effect, def.triggered.map((t) => t.effect), def.activated.map((a) => a.effect)]);
}

/** The targets of each mode offered as a trigger of `def`'s is announced (rule
 * 603.3c), found by the modes' own words; `null` for any other choice. */
function announcedTargets(
  def: CardDefinition | undefined,
  offered: readonly { readonly text: string }[],
): readonly (readonly TargetSpec[])[] | null {
  for (const { effect } of def?.triggered ?? []) {
    if (effect?.kind !== "modal" || effect.announced !== true) continue;
    const modes = offered.map(({ text }) => effect.modes.find((mode) => mode.text === text));
    if (modes.every((mode) => mode !== undefined)) return modes.map((mode) => mode?.targets ?? []);
  }
  return null;
}

export class HeuristicBotController extends AutomaticController {
  private readonly registry: CardRegistry;
  /** `source:abilityIndex` -> activations so far, for `activationTurn`. */
  private activations = new Map<string, number>();
  private activationTurn = -1;
  /** `castableAfterPlay`'s answers on one board, by the land played: v1's
   * `bestLand` looks at every land in hand, then v2's land search asked the
   * same of each land again on the same board — the same copies and steps
   * twice (2026-10-14). Dropped as each `act` starts, since a game changes
   * its `GameState` in place; within one `act` the real game stands still
   * (every look and search runs on copies), and the `state` check keeps a
   * look at a copy from answering for the real board. */
  private reachMemo: {
    readonly state: GameState;
    readonly byCard: Map<string, LandReach>;
    /** The board with a land just played (`afterPlaying`), by the play. */
    readonly landed: Map<string, ControllerView | null>;
  } | null = null;
  /** The casts on offer as `toCastSpell` has built them on one board: the
   * picks that go ahead of the turn's spells, the holds that ask where a spell
   * would be aimed and the cast itself each built every one of them again,
   * three times a cast on average, and each ranks every legal target
   * (2026-12-23). Dropped as each `propose` starts, as `reachMemo` is. */
  private castMemo: { readonly state: GameState; readonly casts: Map<CastSpellLegal, Action> } | null = null;
  /** How much more an attacker must be worth than the blocker that trades
   * with it before v1 takes the trade (`blockWorth`). The combat
   * simulation's stand-in takes even trades (`CombatRolloutController`). */
  protected readonly tradeMargin: number = 2;
  /** The most times it uses one ability a turn. */
  protected readonly activationsATurn: number = MAX_ACTIVATIONS_PER_TURN;
  /** Whether an instant's removal waits for its moment (`waitsForItsMoment`).
   * v2 sets it from `EvalBotOptions.instantsWait`; off for v1 alone and for
   * the stand-ins a rollout seats. */
  protected instantsWait = false;

  constructor(playerId: PlayerId, registry: CardRegistry = defaultRegistry()) {
    super(playerId);
    this.registry = registry;
  }

  /** The definition of the card behind a question's `source`: the permanent
   * itself, or the one whose ability on the stack is asking. */
  private sourceDefinition(state: GameState, source: ObjectId | undefined): CardDefinition | undefined {
    const name = source === undefined ? undefined : state.objects[source]?.cardName;
    return name !== undefined && this.registry.has(name) ? this.registry.get(name) : undefined;
  }

  protected manaValueOf(cardName: string): number {
    if (!this.registry.has(cardName)) return 0;
    return manaValue(parseManaCost(this.registry.get(cardName).manaCost));
  }

  /** The colours a land in hand would make for us (`cardManaColors`): a fetch's
   * are those of the lands it finds, and a colour named as it enters, or our
   * commanders' identity (Command Tower), is any in that `identity`. A reader
   * of v1's own took "commander-identity" for the name of a colour, so Command
   * Tower made none that a hand wanted and went down last of every tie, once
   * behind Otawara, Soaring City (a game read by eye, 2026-12-22). */
  private colorsInHand(cardName: string, identity: readonly Color[]): readonly Color[] {
    if (!this.registry.has(cardName)) return [];
    const colors = [...cardManaColors(this.registry.get(cardName))];
    return identity.length > 0 ? colors.filter((color) => identity.includes(color)) : colors;
  }

  /**
   * Which land to play when several are legal.
   *
   * This used to be `options.find(...)` — the first land the enumeration
   * happened to list — which is how a Selesnya deck holding two Plains and a
   * Forest lays both Plains and then cannot cast its own {G}{W} commander on
   * turn two. Nothing downstream rescues it either: v2 scores each land drop
   * by simulating it, but the evaluation has no notion of *colour
   * availability*, so every land scores alike and the tie-break picks the
   * first again.
   *
   * So the choice is made here, first on what each land lets us cast *this
   * turn* (`castableAfter`: how many spells together, then how many one at a
   * time — `LandReach`), and then, among lands that unlock the same
   * number of spells, on how many coloured pips in hand a land unlocks that
   * no land already on the battlefield can pay. Pips alone get it wrong: with
   * a Mountain down and {R}{R} and {U}{U} spells in hand, an Island adds a
   * colour the hand wants, but buys nothing now, and a second Mountain casts
   * the red spell (reported from a live game). Ties keep enumeration order,
   * which keeps the bot deterministic.
   *
   * With a landfall permanent of ours out, a fetch this bot would crack
   * (`crackedOnPlay`) comes next after what each land casts, ahead of the
   * tapped and colour tie-breaks: it's two lands entering, itself and what
   * it finds, so two triggers to any other land's one, and where the castable
   * count ties the mana isn't needed (the user, 2026-10-08). v2's search
   * can't see it — its rollouts never crack the fetch, so the lands tie and
   * this pick, scored first, stands.
   *
   * Between what a land casts and the colours come three reads of the turns
   * after this one, each asked only of lands level so far: a land that
   * gives mana before one that never will (`landMakesMana`), a land that
   * enters tapped anyway on a turn it costs nothing (`entersTapped`), and a
   * land that enters untapped now and wouldn't once the other lands in hand
   * are down (`untappedEntryLapses`: a fast land, a reveal land).
   */
  private bestLand(view: ControllerView, offered: readonly PlayLandLegal[]): PlayLandLegal {
    const staying = offered.filter((l) => !this.returnsItself(view.state, l));
    const first = this.tappedLandsFirst(view, staying);
    const lands = first.length > 0 ? first : staying.length > 0 ? staying : offered;
    if (lands.length === 1) return lands[0];
    const state = view.state;
    const me = this.playerId;
    const identity = state.players[me]?.commanderIdentity ?? [];

    const have = new Set<Color>(manaSourceColors(state, this.registry, me).flatMap((colors) => [...colors]));

    // What the hand is actually asking for, pip by pip — a card wanting
    // {G}{G} counts green twice, so a second source of it still reads as
    // wanted.
    const want = new Map<Color, number>();
    for (const id of state.zones.perPlayer[me].hand) {
      const object = state.objects[id];
      if (object === undefined || !this.registry.has(object.cardName)) continue;
      const cost = this.registry.get(object.cardName).manaCost;
      if (cost === null) continue;
      for (const [color, n] of Object.entries(parseManaCost(cost).colored)) {
        if (n > 0) want.set(color as Color, (want.get(color as Color) ?? 0) + n);
      }
    }

    const landfallOut = state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      return object?.controller === me && isLandfallPermanent(this.registry, rulesTextName(object));
    });

    let best = lands[0];
    let bestCastable: LandReach = { together: -1, castable: -1, spent: -1 };
    let bestFetch = false;
    let bestMana = false;
    let bestTapped = false;
    let bestLapses = false;
    let bestScore = -1;
    let bestInHand = false;
    // Whether a land is a fetch we'd crack, once per name and zone, as
    // `castableAfterPlay` remembers its reach.
    const fetchByName = new Map<string, boolean>();
    const cracked = (land: PlayLandLegal): boolean => {
      const object = state.objects[land.card];
      const key = object === undefined ? land.card : `${land.cardName}:${object.owner}:${object.zone}`;
      let known = fetchByName.get(key);
      if (known === undefined) {
        known = this.crackedOnPlay(view, land);
        fetchByName.set(key, known);
      }
      return known;
    };
    for (const land of lands) {
      const reach = this.castableAfter(view, land);
      const castable = compareReach(reach, bestCastable);
      const fetch = landfallOut && cracked(land);
      // A fetch we'd crack at once (`crackedOnPlay`) is the land it finds: a
      // land that gives mana, and one that enters tapped where what it finds
      // does. Read as a land that enters untapped, Terramorphic Expanse was
      // level with every other land, and a first turn with nothing to cast
      // spent Port Town's untapped entry instead (people's turns in the kept
      // games E95ZQ and QJX3V, 2026-12-20).
      const makes = this.landMakesMana(land.cardName);
      const slowFetch = this.fetchesTapped(land.cardName) && cracked(land);
      const mana = makes || slowFetch || cracked(land);
      // Only on a turn this land casts nothing: with spells to cast, the
      // count of them is too coarse a test of what a mana is worth. Evolving
      // Wilds went down over Bountiful Landscape on seventeen lands with
      // Atarka and Spit Flame in hand, a mana short of the kill the
      // Landscape's line made (the judge, 2026-12-20).
      // A shock land the same: its life unpaid, it is the free land of that turn,
      // and costs 2 life or a mana on any later one (a game read by eye,
      // 2026-12-22: a Swamp over Hallowed Fountain with nothing at two mana).
      const tapped =
        this.entersTapped(state, land.card, land.cardName) ||
        ((slowFetch || this.asksLifeToEnter(land.cardName)) && reach.castable === 0);
      const lapses = !tapped && this.untappedEntryLapses(state, land, lands);
      let score = 0;
      for (const color of this.colorsInHand(land.cardName, identity)) {
        const wanted = want.get(color) ?? 0;
        if (wanted === 0) continue;
        // A colour already covered is worth far less than a new one, but not
        // nothing — a second source still helps cast {G}{G}.
        score += have.has(color) ? wanted : wanted * 10 + 100;
      }
      // Level on what's cast and on the fetch, in order: a land that gives
      // mana before one that never will, a land that enters tapped anyway on
      // a turn it costs nothing, a land whose untapped entry is about to
      // lapse, and then the colours; and last, a land that is a spell while it
      // is in hand (Otawara's channel) after one that isn't. Three of those
      // went down on a tie with a basic in eight games (read by eye,
      // 2026-12-22).
      const inHand =
        this.registry.has(land.cardName) && this.registry.get(land.cardName).activated.some((ability) => activatesFrom(ability, "hand"));
      const level = castable === 0 && fetch === bestFetch;
      if (
        castable > 0 ||
        (castable === 0 && fetch && !bestFetch) ||
        (level && mana && !bestMana) ||
        (level && mana === bestMana && tapped && !bestTapped) ||
        (level && mana === bestMana && tapped === bestTapped && lapses && !bestLapses) ||
        (level &&
          mana === bestMana &&
          tapped === bestTapped &&
          lapses === bestLapses &&
          (score > bestScore || (score === bestScore && !inHand && bestInHand)))
      ) {
        bestCastable = reach;
        bestFetch = fetch;
        bestMana = mana;
        bestTapped = tapped;
        bestLapses = lapses;
        bestScore = score;
        bestInHand = inHand;
        best = land;
      }
    }
    return best;
  }

  /**
   * Whether `land`, played now, is a fetch this bot would crack at once
   * (`isFreeFetch`, asked of a copy with it on the battlefield: not one whose
   * life payment it won't make) with a land left in our library to find.
   */
  protected crackedOnPlay(view: ControllerView, land: PlayLandLegal): boolean {
    if (view.viewAfter === undefined) return false;
    // No copy of the game for a land with no such ability printed on it. (One
    // that enters as a copy is asked: it may be a copy of one.)
    if (this.registry.has(land.cardName)) {
      const def = this.registry.get(land.cardName);
      if (def.copyOnEnter === null && !(def.activated ?? []).some((a) => a.cost.sacrifice === "self")) return false;
    }
    const landed = this.afterPlaying(view, this.toPlayLand(land));
    if (landed === null) return false;
    const crack = landed
      .legalActions()
      .find((a): a is ActivateAbilityLegal => a.kind === "activate-ability" && a.source === land.card);
    if (crack === undefined || !this.isFreeFetch(landed.state, crack.source, crack.abilityIndex)) return false;
    return landed.state.zones.perPlayer[this.playerId].library.some((id) => {
      const name = landed.state.objects[id]?.cardName;
      return name !== undefined && this.registry.has(name) && this.registry.get(name).types.includes("land");
    });
  }

  /**
   * Whether `land` would go straight back to our hand: one that returns a land
   * we control as it enters (`bouncesALand`), with no other of ours out. As a
   * land that enters tapped it was the first choice of a turn with nothing to
   * cast, so v1 laid Golgari Rot Farm alone every turn of a game, a Forest and
   * two more lands in its hand (an average Chatterfang deck, 2026-12-30).
   */
  protected returnsItself(state: GameState, land: PlayLandLegal): boolean {
    return (
      this.registry.has(land.cardName) &&
      bouncesALand(this.registry.get(land.cardName)) &&
      !state.zones.shared.battlefield.some((id) => {
        const o = state.objects[id];
        return o?.controller === this.playerId && this.registry.has(o.cardName) && this.registry.get(o.cardName).types.includes("land");
      })
    );
  }

  /**
   * The lands that enter tapped, where the game's first land should be one of
   * them; empty where what each casts this turn says it (`castableAfter`).
   *
   * With one untapped land in hand, spending turn one's mana costs turn two's:
   * the land that enters tapped comes down then, and the two-drop waits. That
   * is worth it for a card that works from turn one, and not for one that does
   * nothing by itself yet (`waitsForOthers`). Hardened Scales before a Temple
   * with Farseek in hand was 2.3 ± 0.2 points of win chance worse, Peter
   * Parker's Camera before a Bridge with two Signets 1.7 ± 0.5 (kept games
   * 7B4CR-1 turn 3 and K2C24-1 turn 2, 2026-12-28).
   */
  protected tappedLandsFirst(view: ControllerView, offered: readonly PlayLandLegal[]): readonly PlayLandLegal[] {
    const state = view.state;
    const me = this.playerId;
    const lands = offered.filter((l) => !this.returnsItself(state, l));
    if (lands.length < 2 || state.zones.shared.battlefield.some((id) => state.objects[id]?.controller === me)) return [];
    const tapped = lands.filter((l) => this.entersTapped(state, l.card, l.cardName) || this.fetchesTapped(l.cardName));
    const [quick, another] = lands.filter((l) => !tapped.includes(l));
    if (quick === undefined || another !== undefined || !this.landMakesMana(quick.cardName)) return [];
    const identity = state.players[me]?.commanderIdentity ?? [];
    const makes = (l: PlayLandLegal): readonly Color[] => this.colorsInHand(l.cardName, identity);
    const cards = [...state.zones.perPlayer[me].hand, ...state.zones.shared.command.filter((id) => state.objects[id]?.owner === me)].flatMap(
      (id) => {
        const name = state.objects[id]?.cardName;
        const def = name !== undefined && this.registry.has(name) ? this.registry.get(name) : undefined;
        return def === undefined || def.manaCost === null || def.types.includes("land") ? [] : [{ def, cost: parseManaCost(def.manaCost) }];
      },
    );
    if (cards.some(({ def, cost }) => paidBy(cost, [makes(quick)]) && !waitsForOthers(def))) return [];
    const next = cards.filter(({ def, cost }) => manaValue(cost) === 2 && developsBoard(def));
    return tapped.filter((l) => next.some(({ cost }) => paidBy(cost, [makes(quick), makes(l)])));
  }

  /** Whether `cardName` sacrifices itself to put a land onto the battlefield
   * tapped (Terramorphic Expanse, Evolving Wilds), not untapped (a fetch
   * land proper). */
  protected fetchesTapped(cardName: string): boolean {
    if (!this.registry.has(cardName)) return false;
    return this.registry.get(cardName).activated.some((ability) => {
      if (ability.cost.sacrifice !== "self") return false;
      const effect = JSON.stringify(ability.effect ?? null);
      return effect.includes('"search-library"') && effect.includes('"enterTapped":true');
    });
  }

  /** Whether `cardName` enters tapped unless its controller pays life for it (a
   * shock land). */
  protected asksLifeToEnter(cardName: string): boolean {
    if (!this.registry.has(cardName)) return false;
    return this.registry.get(cardName).static.some(
      (ability) => ability.replacement?.event === "enters-battlefield" && ability.replacement.mayPayLife !== undefined,
    );
  }

  /** Whether land `card` would enter tapped if played now: always
   * (Valgavoth's Lair, a gain land), or a check land whose condition fails
   * on the board as it is (Glacial Fortress with no Plains or Island). A
   * reveal land or a shock land may not, so they don't count. */
  protected entersTapped(state: GameState, card: ObjectId, cardName: string): boolean {
    const object = state.objects[card];
    if (!this.registry.has(cardName) || object === undefined) return false;
    return this.registry.get(cardName).static.some((ability) => {
      const r = ability.replacement;
      if (r?.event !== "enters-battlefield" || r.tappedUnlessRevealFromHand !== undefined || r.mayPayLife !== undefined) {
        return false;
      }
      if (r.tapped === true) return true;
      return r.tappedUnless !== undefined && !staticConditionMet(state, this.registry, object, r.tappedUnless);
    });
  }

  /**
   * Whether land `land` enters untapped now and wouldn't once the other
   * lands on offer are down: a fast land (Blooming Marsh, "unless you control
   * two or fewer other lands") with enough lands in hand to pass its count,
   * a reveal land (Necroblossom Snarl) whose only cards to reveal are those
   * other lands. Such a land goes first among lands that cast the same this
   * turn (`bestLand`): the pick read this turn alone, so a Forest listed
   * ahead of the Snarl went down first, the Snarl entered tapped on turn
   * two, and the three-drop waited a turn (the user's question, 2026-12-11).
   *
   * Read from the land's own "enters tapped unless" on a board with those
   * lands on the battlefield and out of the hand: any condition a land drop
   * can turn off, not these two cycles by name. A check land or a slow land
   * never lapses this way (more lands only help it), and a shock land's
   * payment is asked as it enters.
   */
  private untappedEntryLapses(state: GameState, land: PlayLandLegal, lands: readonly PlayLandLegal[]): boolean {
    if (!this.registry.has(land.cardName) || state.objects[land.card] === undefined) return false;
    const conditional = this.registry.get(land.cardName).static.some((ability) => {
      const r = ability.replacement;
      return (
        r?.event === "enters-battlefield" &&
        r.mayPayLife === undefined &&
        (r.tappedUnless !== undefined || r.tappedUnlessRevealFromHand !== undefined)
      );
    });
    if (!conditional) return false;
    const me = this.playerId;
    const others = [...new Set(lands.map((l) => l.card))].filter(
      (id) => id !== land.card && state.objects[id] !== undefined,
    );
    if (others.length === 0) return false;
    const entersTappedOn = (at: GameState): boolean => {
      const object = at.objects[land.card];
      return this.registry.get(land.cardName).static.some((ability) => {
        const r = ability.replacement;
        if (r?.event !== "enters-battlefield" || r.mayPayLife !== undefined) return false;
        if (r.tappedUnless === undefined && r.tappedUnlessRevealFromHand === undefined) return false;
        const failsCondition =
          r.tappedUnless !== undefined && !staticConditionMet(at, this.registry, object, r.tappedUnless);
        const reveal = r.tappedUnlessRevealFromHand;
        const failsReveal =
          reveal !== undefined &&
          !at.zones.perPlayer[me].hand.some((id) => {
            const card = at.objects[id];
            if (id === land.card || card === undefined || !this.registry.has(printedCardName(card))) return false;
            const its = effectiveSubtypes(at, this.registry, card);
            return reveal.some((subtype) => hasSubtype(its, subtype));
          });
        // Either one spares it (Temple of the Dragon Queen), or each is needed.
        return r.revealOrCondition === true ? failsCondition && failsReveal : failsCondition || failsReveal;
      });
    };
    if (entersTappedOn(state)) return false;
    // The same board with the other lands down: a copy of the state's spine
    // alone, read and dropped. The lists kept per mutation epoch
    // (`boardScan`) are the real board's, so the epoch moves before the read
    // and after it.
    const objects = { ...state.objects };
    for (const id of others) objects[id] = { ...state.objects[id], zone: "battlefield", controller: me, tapped: false };
    const mine = state.zones.perPlayer[me];
    const later: GameState = {
      ...state,
      objects,
      zones: {
        ...state.zones,
        shared: { ...state.zones.shared, battlefield: [...state.zones.shared.battlefield, ...others] },
        perPlayer: {
          ...state.zones.perPlayer,
          [me]: { ...mine, hand: mine.hand.filter((id) => !others.includes(id)) },
        },
      },
    };
    invalidateComputedCache();
    try {
      return entersTappedOn(later);
    } catch {
      return false;
    } finally {
      invalidateComputedCache();
    }
  }

  /**
   * Whether land `cardName` gives mana some way once it is down: a mana
   * ability of its own, a basic land type (rule 305.6), a land it fetches,
   * or a type it gives itself (Urborg, Tomb of Yawgmoth). Dark Depths and
   * Maze of Ith don't, and played ahead of a land that does they are that
   * land drop's mana lost every turn after: a random-deck seat led with Dark
   * Depths over Forest and Cavern of Souls and had one mana on turn two
   * (pod `random:117`, 2026-12-11). Read from the definition, and true when
   * in doubt, so only a land that plainly makes none waits.
   */
  protected landMakesMana(cardName: string): boolean {
    return landMakesMana(this.registry, cardName);
  }

  /** The number of `options` most of the opponents' shown cards match by mana
   * value, power or toughness, for a permanent whose text reads the chosen
   * number against a mana value; `null` for any other choice. */
  private numberAgainstOpponents(state: GameState, source: ObjectId, options: readonly string[]): string | null {
    if (options.length === 0 || !options.every((o) => /^\d+$/.test(o))) return null;
    const entering = state.objects[source];
    const name = entering === undefined ? undefined : rulesTextName(entering);
    if (name === undefined || !this.registry.has(name)) return null;
    const text = JSON.stringify(this.registry.get(name));
    if (!text.includes('"chosenNumber":true') || !text.includes('"manaValue"')) return null;
    const creatures = text.includes('"power"');
    const count = new Map<number, number>();
    const note = (n: number | undefined | null): void => {
      if (typeof n === "number") count.set(n, (count.get(n) ?? 0) + 1);
    };
    for (const player of state.turnOrder) {
      if (player === this.playerId || state.players[player].hasLost) continue;
      const shown = [
        ...state.zones.shared.battlefield.filter((id) => state.objects[id]?.owner === player && state.objects[id]?.isToken !== true),
        ...state.zones.perPlayer[player].graveyard,
      ];
      for (const id of shown) {
        const object = state.objects[id];
        if (object === undefined || !this.registry.has(printedCardName(object))) continue;
        const def = this.registry.get(printedCardName(object));
        if (def.types.includes("land")) continue;
        note(this.manaValueOf(printedCardName(object)));
        if (creatures && def.types.includes("creature")) {
          if (typeof def.power === "number") note(def.power);
          if (typeof def.toughness === "number" && def.toughness !== def.power) note(def.toughness);
        }
      }
    }
    const USUAL = 2;
    let best = options.includes(String(USUAL)) ? String(USUAL) : options[0]!;
    for (const o of options) {
      const mine = count.get(Number(o)) ?? 0;
      const top = count.get(Number(best)) ?? 0;
      if (mine > top) best = o;
    }
    return best;
  }

  /**
   * "Choose odd or even" as a permanent of ours enters; `null` for any other
   * menu. Read by what the quality then does: one that watches opponents'
   * spells or protects from it (Gollum, Riddle Master; Lavabrink Venturer)
   * names the parity most of the nonland cards they have shown are, and one
   * that favours the creatures of it (Ashling's Prerogative) the parity our
   * own deck's creatures are and theirs aren't. Even with nothing to go on,
   * two being the commonest cost. The first listed is odd, which every one of
   * them named every game (2026-12-21).
   */
  private parityToName(state: GameState, source: ObjectId, options: readonly string[]): string | null {
    if (options.length !== 2 || !options.includes("odd") || !options.includes("even")) return null;
    const enters = this.enteringDefinition(state, source);
    if (enters === null || !JSON.stringify(enters).includes('"manaValueParity":"chosen"')) return null;
    const favours = enters.static.some((ability) => ability.affects.scope === "filter");
    let even = 0;
    const note = (id: ObjectId, weight: number): void => {
      const object = state.objects[id];
      if (object === undefined || object.isToken || !this.registry.has(printedCardName(object))) return;
      const { types } = this.registry.get(printedCardName(object));
      if (types.includes("land") || (favours && !types.includes("creature"))) return;
      even += this.manaValueOf(printedCardName(object)) % 2 === 0 ? weight : -weight;
    };
    const { battlefield, command } = state.zones.shared;
    for (const player of state.turnOrder) {
      const zones = state.zones.perPlayer[player];
      const mine = player === this.playerId;
      if (state.players[player].hasLost || (mine && !favours)) continue;
      const owned = [...battlefield, ...command].filter((id) => state.objects[id]?.owner === player);
      for (const id of [...owned, ...zones.graveyard]) note(id, mine || !favours ? 1 : -1);
      if (mine) for (const id of [...zones.hand, ...zones.library]) note(id, 1);
    }
    return even >= 0 ? "even" : "odd";
  }

  /**
   * "Choose a land type" for a permanent of ours that is read against other
   * players' lands: landwalk of it (Traveler's Cloak) names the type the most
   * opponents control a land of, and phasing out every land of it (Shimmer)
   * the one that takes the most of theirs for the fewest of ours. `null` for
   * any other menu. The first listed is Cave.
   */
  private landTypeTheyHave(state: GameState, source: ObjectId, options: readonly string[]): string | null {
    const enters = this.enteringDefinition(state, source);
    if (enters === null || !options.includes("Forest") || !options.includes("Desert")) return null;
    const walks = JSON.stringify(enters.static).includes('"landwalk":"chosen-land-type"');
    let best: string | null = null;
    let bestScore = 0;
    for (const type of options) {
      const lands = new Map<PlayerId, number>();
      for (const id of state.zones.shared.battlefield) {
        const object = state.objects[id];
        if (object === undefined) continue;
        const { types, subtypes } = computeCharacteristics(state, this.registry, id);
        if (types.includes("land") && subtypes.includes(type)) lands.set(object.controller, (lands.get(object.controller) ?? 0) + 1);
      }
      const ours = lands.get(this.playerId) ?? 0;
      lands.delete(this.playerId);
      const theirs = [...lands.values()].reduce((sum, n) => sum + n, 0);
      const score = walks ? lands.size + theirs / 1000 : theirs - 2 * ours;
      if (score > bestScore) {
        best = type;
        bestScore = score;
      }
    }
    return best;
  }

  /** The definition of the permanent `source` is, where it is ours: what a
   * word chosen as it enters is read by. */
  private enteringDefinition(state: GameState, source: ObjectId): CardDefinition | null {
    const entering = state.objects[source];
    if (entering === undefined || entering.controller !== this.playerId) return null;
    const name = rulesTextName(entering);
    return this.registry.has(name) ? this.registry.get(name) : null;
  }

  /**
   * "As this enters, choose a card type", by what the chosen type then does.
   * Protection from it (Serra's Emissary) names creature: no creature's
   * damage reaches us or ours, and none of theirs blocks ours. A discount on
   * our spells of it (Umori, the Collector) names the type most of our own
   * nonland cards are, in hand and library, and one nobody can cast then the
   * type the opponents cast most (`worthStopping`). `null` for any other card, and
   * where the options aren't card types.
   */
  private cardTypeToName(state: GameState, source: ObjectId, options: readonly string[]): string | null {
    const types: readonly string[] = CARD_TYPE_CHOICES;
    if (options.length < 2 || !options.every((option) => types.includes(option))) return null;
    const def = this.enteringDefinition(state, source);
    if (def === null) return null;
    if (protectsFromChosen(def)) return options.includes("creature") ? "creature" : null;
    // "Players can't cast spells of the chosen type" (Archon of Valor's
    // Reach): the type the opponents cast most, less our own.
    const stops = def.static.find(
      (ability) => ability.condition?.kind === "chosen-on-enter" && ability.prohibits?.some((prohibition) => prohibition.act === "cast"),
    );
    if (stops !== undefined) {
      const stopsOurs = stops.prohibits?.some((prohibition) => prohibition.act === "cast" && prohibition.who !== "opponents") === true;
      const worth = this.worthStopping(state, (card): readonly string[] => card.types.filter((type) => options.includes(type)), [], stopsOurs);
      return options.reduce((best, type) => ((worth.get(type) ?? 0) > (worth.get(best) ?? 0) ? type : best));
    }
    const discounts = def.static.some(
      (ability) => ability.costModification !== undefined && ability.condition?.kind === "chosen-on-enter",
    );
    if (!discounts) return null;
    const zones = state.zones.perPlayer[this.playerId];
    const count = new Map<string, number>();
    for (const id of [...(zones?.hand ?? []), ...(zones?.library ?? [])]) {
      const object = state.objects[id];
      if (object === undefined || !this.registry.has(printedCardName(object))) continue;
      const own: readonly string[] = this.registry.get(printedCardName(object)).types;
      if (own.includes("land")) continue;
      for (const type of own) if (options.includes(type)) count.set(type, (count.get(type) ?? 0) + 1);
    }
    let best: string | null = null;
    for (const type of options) {
      if ((count.get(type) ?? 0) > (best === null ? 0 : (count.get(best) ?? 0))) best = type;
    }
    return best;
  }

  /**
   * A number chosen by what it does, as a spell or ability of ours resolves
   * or a permanent of ours enters:
   * - life paid as a permanent enters, for its size (Phyrexian Processor's
   *   tokens, Minion of the Wastes, Nameless Race): `lifeToSpend`;
   * - a sweep of the permanents with that mana value (Void): the value whose
   *   sweep takes the most of the opponents' and the least of ours
   *   (`numberSweepingMost`);
   * - cards drawn (Diminishing Returns' "draws up to seven"), paid for in
   *   life or not (Necrodominance): as many as the hand has room for before
   *   the cleanup discard and the library can give with a card left, the
   *   life for them within `lifeToSpend`;
   * - counters put on what is ours (Esper Terra's "up to three lore
   *   counters", Clockwork Avian): as many as it allows;
   * - a number a permanent keeps as it enters (Sanctum Prelate, Squall):
   *   `numberToKeep`.
   * Anything else is the least allowed, as it always was. That answered
   * every one of these in v2's rollouts too: Diminishing Returns drew no
   * cards, so it was never cast, nor Void, nor Minion of the Wastes, and
   * Phyrexian Processor was paid nothing (`bot:probe -- numbers`).
   */
  override chooseNumber(view: ControllerView, offer: ChooseNumberOffer): number {
    const state = view.state;
    const awaiting = state.awaiting;
    const least = super.chooseNumber(view, offer);
    if (awaiting?.kind !== "choose-number" || awaiting.player !== this.playerId) return least;
    const allowed = (n: number): number => {
      const capped = Math.max(offer.min, offer.max === undefined ? n : Math.min(offer.max, n));
      return (offer.except ?? []).includes(capped) ? least : capped;
    };
    if (awaiting.payLifeAsEntering === true) return allowed(this.lifeToSpend(state));
    if (awaiting.numberAsEntering === true) return allowed(this.numberToKeep(state, awaiting.source) ?? least);
    const then = awaiting.then;
    if (then === undefined) return least;
    if (offer.max !== undefined && countersOursByX(then)) return allowed(offer.max);
    const sweeps = sweepsForNumber(then).filter(readsX);
    if (sweeps.length > 0) return allowed(this.numberSweepingMost(state, sweeps, offer, awaiting.resume.refs.player) ?? least);
    const drawn = drawsX(then);
    if (drawn !== null) {
      const hand = state.zones.perPlayer[this.playerId]?.hand.length ?? 0;
      const library = state.zones.perPlayer[this.playerId]?.library.length ?? 0;
      const room = Math.max(0, maxHandSize(state, this.registry, this.playerId) - hand);
      const cards = Math.min(room, Math.max(0, library - 1));
      return allowed(drawn.paysLife ? Math.min(cards, this.lifeToSpend(state)) : cards);
    }
    return least;
  }

  /**
   * The life we would pay for something lasting, a card or a body: a third
   * of what we have above what the opponents' creatures hit for together, or
   * above {@link SPENT_LIFE_FLOOR} if that is more. 10 of 40 with nothing
   * against us, 4 of 20.
   */
  private lifeToSpend(state: GameState): number {
    const me = this.playerId;
    let danger = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller === me || state.players[object.controller]?.hasLost !== false) continue;
      danger += hitsFor(state, this.registry, id);
    }
    const life = state.players[me]?.life ?? 0;
    return Math.max(0, Math.floor((life - Math.max(SPENT_LIFE_FLOOR, danger)) / 3));
  }

  /**
   * The number to name for `sweeps` that read it (Void's "destroy all
   * artifacts and creatures with mana value equal to that number"): of the
   * mana values the battlefield's permanents have, and one none has, the
   * one whose sweep takes the most worth (`targetValue`) of the opponents'
   * permanents less the worth of ours. For damage dealt (Incinerator of the
   * Guilty's "X damage to each creature that player controls"), the damage
   * each creature needs, and the least that takes as much: the rest is
   * evidence kept. `thatPlayer` is whose permanents a `whose:
   * "trigger-player"` sweep reaches. Null with no permanent out.
   */
  private numberSweepingMost(
    state: GameState,
    sweeps: readonly Sweep[],
    offer: ChooseNumberOffer,
    thatPlayer: PlayerId | undefined,
  ): number | null {
    const me = this.playerId;
    const permanents: { readonly id: ObjectId; readonly controller: PlayerId; readonly ours: boolean; readonly worth: number }[] = [];
    const values = new Set<number>();
    const dealt = sweeps.some((sweep) => sweep.kind === "damage-all");
    // `sweptAway` reads "that player controls" as nobody's: asked of that
    // player's permanents alone, it is every player's.
    const reaching = (controller: PlayerId): readonly Sweep[] =>
      sweeps.flatMap((sweep) => {
        if (sweep.kind !== "damage-all" || sweep.whose !== "trigger-player") return [sweep];
        return controller === thatPlayer ? [{ ...sweep, whose: "each-player" as const }] : [];
      });
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || (object.controller !== me && state.players[object.controller]?.hasLost !== false)) continue;
      values.add(manaValueOfObject(this.registry, object));
      if (dealt) {
        const c = computeCharacteristics(state, this.registry, id);
        if (c.types.includes("creature")) values.add(lethalDamageLeft(c, object.damageMarked ?? 0));
      }
      const worth = targetValue(state, this.registry, { kind: "object", object: id }) * (object.stackCount ?? 1);
      permanents.push({ id, controller: object.controller, ours: object.controller === me, worth });
    }
    if (permanents.length === 0) return null;
    let none = offer.min;
    while (values.has(none)) none += 1;
    values.add(none);
    const dealer = this.ourBiggest(state);
    let best: number | null = null;
    let bestNet = -Infinity;
    for (const n of [...values].sort((a, b) => a - b)) {
      if (n < offer.min || (offer.max !== undefined && n > offer.max)) continue;
      let net = 0;
      for (const { id, controller, ours, worth } of permanents) {
        if (this.sweptAway(state, reaching(controller), id, n, dealer)) net += ours ? -worth : worth;
      }
      if (net > bestNet) {
        best = n;
        bestNet = net;
      }
    }
    return best;
  }

  /**
   * How much stopping the spells of each key would stop (a mana value, a
   * card type; `keysOf` a spell, none for one it spares): the share of each
   * opponent's spells it is, by the cards they have shown and `usual` for the
   * ones they haven't, less the share of our own where it stops ours too.
   */
  private worthStopping<Key>(
    state: GameState,
    keysOf: (card: CardDefinition) => readonly Key[],
    usual: readonly (readonly [Key, number])[],
    oursToo: boolean,
  ): Map<Key, number> {
    const worth = new Map<Key, number>();
    const count = (ids: readonly ObjectId[], unseen: readonly (readonly [Key, number])[], by: number): void => {
      const spells = new Map<Key, number>(unseen);
      for (const id of ids) {
        const object = state.objects[id];
        if (object === undefined || object.isToken === true || !this.registry.has(printedCardName(object))) continue;
        const card = this.registry.get(printedCardName(object));
        if (card.types.includes("land")) continue;
        for (const key of keysOf(card)) spells.set(key, (spells.get(key) ?? 0) + 1);
      }
      const total = [...spells.values()].reduce((sum, n) => sum + n, 0);
      if (total > 0) for (const [key, n] of spells) worth.set(key, (worth.get(key) ?? 0) + (by * n) / total);
    };
    for (const player of state.turnOrder) {
      if (player === this.playerId || state.players[player].hasLost) continue;
      const shown = state.zones.shared.battlefield.filter((id) => state.objects[id]?.owner === player);
      count([...shown, ...state.zones.perPlayer[player].graveyard], usual, 1);
    }
    const own = state.zones.perPlayer[this.playerId];
    if (oursToo) count([...(own?.hand ?? []), ...(own?.library ?? [])], [], -1);
    return worth;
  }

  /**
   * The number for a permanent of ours that keeps it as it enters
   * (`chooseNumberOnEnter`), by what the permanent then reads it for:
   * - spells of that mana value nobody can cast (Sanctum Prelate): the one
   *   that stops the most of the opponents' spells, by what they have shown
   *   ({@link USUAL_SPELL_COSTS} standing in for what they haven't), less
   *   our own, which it stops too;
   * - creatures of that power or toughness attacking (Squall, Gunblade
   *   Duelist): the one most of our creatures have, those out and in hand
   *   first, itself among them.
   * Null for any other.
   */
  private numberToKeep(state: GameState, source: ObjectId): number | null {
    const def = this.enteringDefinition(state, source);
    if (def === null) return null;
    const own = state.zones.perPlayer[this.playerId];
    const score = new Map<number, number>();
    const add = (n: number, by: number): void => {
      score.set(n, (score.get(n) ?? 0) + by);
    };
    const definitionOf = (id: ObjectId): CardDefinition | undefined => {
      const object = state.objects[id];
      const name = object === undefined ? undefined : printedCardName(object);
      return name !== undefined && this.registry.has(name) ? this.registry.get(name) : undefined;
    };
    const readsNumber = (value: unknown): boolean => JSON.stringify(value).includes('"chosenNumber":true');
    const stopped = def.static
      .flatMap((ability) => ability.prohibits ?? [])
      .find((prohibition) => prohibition.act === "cast" && readsNumber(prohibition));
    if (stopped?.act === "cast") {
      const spared: readonly string[] = stopped.filter?.notTypes ?? [];
      const costs = (card: CardDefinition): readonly number[] =>
        card.types.some((type) => spared.includes(type)) ? [] : [this.manaValueOf(card.name)];
      for (const [n, worth] of this.worthStopping(state, costs, USUAL_SPELL_COSTS, stopped.who !== "opponents")) add(n, worth);
    } else if (def.triggered.some((ability) => ability.trigger.on === "attacks-player" && readsNumber(ability))) {
      const note = (power: number, toughness: number, by: number): void => {
        for (const n of new Set([power, toughness])) add(n, by);
      };
      for (const id of new Set([source, ...state.zones.shared.battlefield])) {
        if (state.objects[id]?.controller !== this.playerId) continue;
        const c = computeCharacteristics(state, this.registry, id);
        if (c.types.includes("creature")) note(c.power, c.toughness, 1);
      }
      const library = own?.library ?? [];
      for (const id of [...(own?.hand ?? []), ...library]) {
        const card = definitionOf(id);
        if (card === undefined || typeof card.power !== "number" || typeof card.toughness !== "number") continue;
        note(card.power, card.toughness, library.includes(id) ? 1 / library.length : 1);
      }
    }
    let best: number | null = null;
    for (const [n, worth] of [...score].sort(([a], [b]) => a - b)) {
      if (best === null || worth > (score.get(best) ?? 0)) best = n;
    }
    return best;
  }

  /** "As this enters, choose a colour" (Valgavoth's Lair, the Thriving lands)
   * comes as a creature-type choice over colours: name the one the deck wants
   * (`colorToName`). A choice among players ("as this enters, choose a
   * player" — Black Vise, Stuffy Doll, a Siege's protector) is aimed at an
   * opponent, the one with the most life: every such card's chosen player
   * is the one it hurts. Anything else is a real creature type. */
  override chooseCreatureType(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
    suggested: readonly string[],
  ): string {
    if (allColors(options)) {
      // A resolving "choose a colour" (Sudden Demise, Persecute) is aimed at
      // the opponents: the colour most of their permanents have and fewest
      // of ours. As a permanent enters, it's the colour our deck wants,
      // unless what enters is aimed at the colour (`chosenColorAgainstThem`:
      // Flickering Ward's protection, Iona's "your opponents can't cast"):
      // our own colour protects from nothing of theirs.
      const awaiting = view.state.awaiting;
      const enters = this.enteringDefinition(view.state, source);
      if (
        (awaiting?.kind === "choose-creature-type" && awaiting.value !== undefined) ||
        (enters !== null && chosenColorAgainstThem(enters))
      ) {
        return colorAgainstOpponents(view.state, this.registry, this.playerId, options);
      }
      return colorToName(view.state, this.registry, this.playerId, options);
    }
    // A basic land type for a land of ours, or for all of them (Multiversal
    // Passage, Thran Portal, Realmwright): the one that makes the colour the
    // deck wants. The first listed is Plains, which a blue deck named every
    // game. Not an Aura's, which may be on an opponent's land.
    const land = this.enteringDefinition(view.state, source);
    if (land !== null && !land.subtypes.includes("Aura") && namesBasicLandType(options)) {
      const colors = options.flatMap((o) => colorOfBasic(o) ?? []);
      const wanted = colorToName(view.state, this.registry, this.playerId, colors);
      return options[colors.indexOf(wanted)] ?? options[0]!;
    }
    // A card type chosen as a permanent of ours enters. The first listed is
    // artifact, which Serra's Emissary named every game (the user's report,
    // 2026-12-19).
    const typed = this.cardTypeToName(view.state, source, options);
    if (typed !== null) return typed;
    // A number that opponents' spells are then matched against by mana value
    // (Talion, the Kindly Lord; Sanctum Prelate): the one most of the cards
    // they have shown match, on the battlefield and in their graveyards, and 2
    // with nothing to go on. The first listed is 1, which Talion named every
    // game (random-deck games, 2026-12-17).
    const numbered = this.numberAgainstOpponents(view.state, source, options);
    if (numbered !== null) return numbered;
    const parity = this.parityToName(view.state, source, options);
    if (parity !== null) return parity;
    const landType = this.landTypeTheyHave(view.state, source, options);
    if (landType !== null) return landType;
    const players = view.state.players;
    if (options.length > 0 && options.every((o) => players[o as PlayerId] !== undefined)) {
      const opponents = options.filter((o) => o !== this.playerId);
      let best: string | undefined;
      for (const o of opponents) {
        if (best === undefined || players[o as PlayerId].life > players[best as PlayerId].life) best = o;
      }
      if (best !== undefined) return best;
    }
    // "Look at an opponent's hand, then choose a card type" (Arachne, Psionic
    // Weaver, whose choice taxes spells of it): the type most of that hand is,
    // and of those, the fewest of ours. A land is never cast.
    const awaiting = view.state.awaiting;
    if (awaiting?.kind === "choose-creature-type" && awaiting.looked !== undefined) {
      const typesIn = (ids: readonly ObjectId[], type: string): number =>
        ids.filter((id) => (this.registry.get(printedCardName(view.state.objects[id])).types as readonly string[]).includes(type)).length;
      const own = view.state.zones.perPlayer[this.playerId]?.hand ?? [];
      let best: string | undefined;
      let bestScore = -Infinity;
      for (const type of options) {
        if (type === "land") continue;
        const score = typesIn(awaiting.looked, type) * 10 - typesIn(own, type);
        if (score > bestScore) {
          best = type;
          bestScore = score;
        }
      }
      if (best !== undefined) return best;
    }
    // "An opponent chooses a creature type" for a permanent that spares what
    // is of it (Callous Oppressor steals any creature that isn't): the type
    // covering the most value among our own creatures. The board's commonest
    // type (`suggested`) can be its controller's own swarm.
    const entering = view.state.objects[source];
    const enteringName = entering === undefined ? undefined : rulesTextName(entering);
    if (
      awaiting?.kind === "choose-creature-type" &&
      entering !== undefined &&
      entering.controller !== this.playerId &&
      enteringName !== undefined &&
      this.registry.has(enteringName) &&
      this.registry.get(enteringName).chooseOnEnterBy === "an-opponent"
    ) {
      const ours = view.state.zones.shared.battlefield.flatMap((id) => {
        if (view.state.objects[id]?.controller !== this.playerId) return [];
        const c = computeCharacteristics(view.state, this.registry, id);
        if (!c.types.includes("creature")) return [];
        const worth = targetValue(view.state, this.registry, { kind: "object", object: id }) * (view.state.objects[id]?.stackCount ?? 1);
        return [{ subtypes: c.subtypes, worth }];
      });
      let best: string | undefined;
      let bestWorth = 0;
      for (const type of [...suggested, ...options]) {
        const worth = ours.reduce((sum, o) => sum + (hasSubtype(o.subtypes, type) ? o.worth : 0), 0);
        if (worth > bestWorth) {
          best = type;
          bestWorth = worth;
        }
      }
      if (best !== undefined) return best;
    }
    // A permanent of ours naming a type as it enters (Plague Engineer,
    // Shared Triumph, Door of Destinies): `typeForEntering`.
    if (
      awaiting?.kind === "choose-creature-type" &&
      awaiting.catalog &&
      awaiting.then === undefined &&
      awaiting.enterChooser !== true &&
      awaiting.eachPlayerChooses !== true
    ) {
      const enters = this.enteringDefinition(view.state, source);
      const named = enters?.chooseCreatureTypeOnEnter === true ? this.typeForEntering(view.state, enters, new Set(options)) : null;
      if (named !== null) return named;
    }
    // A sweep of the type named, or of every creature not of it, as a spell
    // or ability resolves: the type it takes the most of the opponents'
    // creatures with and the least of ours (`typeSweepingMost`).
    if (
      awaiting?.kind === "choose-creature-type" &&
      awaiting.catalog &&
      awaiting.then !== undefined &&
      (awaiting.sentinel ?? CHOSEN_CREATURE_TYPE) === CHOSEN_CREATURE_TYPE
    ) {
      const sweeps = sweepsOf(awaiting.then).filter(readsChosenType);
      const named =
        sweeps.length === 0 ? null : this.typeSweepingMost(view.state, sweeps, suggested, new Set(options), awaiting.x, awaiting.targets);
      if (named !== null) return named;
    }
    // Named as a spell or ability of ours resolves (Distant Melody, Kindred
    // Summons, Crippling Fear): what it counts or spares is on the
    // battlefield, so the type most of our own creatures there are. The
    // suggestions count the library and everyone's board with them, and Distant
    // Melody named a library's Bears beside six Goblins and drew nothing (the
    // card census, 2026-12-16). Not one that looks in a graveyard (Patriarch's
    // Bidding), nor with no creature of ours out.
    if (
      awaiting?.kind === "choose-creature-type" &&
      awaiting.catalog &&
      awaiting.then !== undefined &&
      !JSON.stringify(awaiting.then).includes("graveyard")
    ) {
      const offered = new Set(options);
      const count = new Map<string, number>();
      for (const id of view.state.zones.shared.battlefield) {
        const object = view.state.objects[id];
        if (object?.controller !== this.playerId) continue;
        const c = computeCharacteristics(view.state, this.registry, id);
        if (!c.types.includes("creature")) continue;
        for (const type of c.subtypes) if (offered.has(type)) count.set(type, (count.get(type) ?? 0) + (object.stackCount ?? 1));
      }
      const place = new Map(suggested.map((type, i) => [type, i]));
      const ours = [...count].sort((a, b) => b[1] - a[1] || (place.get(a[0]) ?? suggested.length) - (place.get(b[0]) ?? suggested.length));
      if (ours.length > 0) return ours[0][0];
    }
    return super.chooseCreatureType(view, source, options, suggested);
  }

  /** The Ring tempting us (`become-ring-bearer` after the choice) picks a
   * Ring-bearer worth being one (`bestRingBearer`); every other choice of
   * permanents is the default's. */
  override choosePermanents(
    view: ControllerView,
    offered: readonly ObjectId[],
    min: number,
    max: number,
    cap?: PowerCap,
  ): readonly ObjectId[] {
    // Not a copy that would bury the game (`runaway-copies.ts`).
    const eligible = withoutRunawayCopies(view.state, this.registry, this.playerId, offered);
    const awaiting = view.state.awaiting;
    if (
      cap === undefined &&
      eligible.length > 0 &&
      max >= 1 &&
      awaiting?.kind === "choose-permanents" &&
      awaiting.then.kind === "become-ring-bearer"
    ) {
      return [this.bestRingBearer(view.state, eligible)];
    }
    // "The next time a source of your choice would deal damage to you"
    // (Deflecting Palm, a Circle of Protection): the one about to. The first
    // of our own permanents listed was taken, a land, with Ghalta attacking us
    // for the game (kept game YGDD4-1 turn 53, 2026-12-22).
    if (
      cap === undefined &&
      eligible.length > 0 &&
      awaiting?.kind === "choose-permanents" &&
      awaiting.then.kind === "prevent-damage-from-chosen-source"
    ) {
      const harm = new Map(eligible.map((id) => [id, this.aboutToHitUs(view.state, id)] as const));
      return [eligible.reduce((most, id) => (harm.get(id)! > harm.get(most)! ? id : most))];
    }
    // A host chosen as this resolves is a target in all but name: ranked as
    // one, by what's going on it. A "may" with nothing on the right side is
    // declined.
    if (
      cap === undefined &&
      awaiting?.kind === "choose-permanents" &&
      awaiting.then.kind === "attach" &&
      isAttachResolved(awaiting.then.attachment)
    ) {
      const first = awaiting.then.attachment.resolved[0];
      const moving = first?.kind === "object" ? view.state.objects[first.object] : undefined;
      const def = moving === undefined ? undefined : this.registry.get(printedCardName(moving));
      const aimed: Polarity = def?.subtypes.includes("Aura") === true ? auraPolarity(def) : "help";
      const polarity: Polarity = aimed === "take" ? "harm" : aimed;
      const options = eligible.map((object): TargetRef => ({ kind: "object", object }));
      const best = rankTargets(view.state, this.registry, view.player, options, polarity)[0];
      if (best?.kind !== "object") return [];
      const rightSide = polarity === "either" || sideOf(view.state, best, view.player) === (polarity === "harm" ? "opponent" : "own");
      return min > 0 || rightSide ? [best.object] : [];
    }
    // A permanent chosen by one player alone for what follows the choice
    // (Imperial Edict's "target opponent chooses a creature they control.
    // Destroy it."): ranked as a target of that, so an edict takes our
    // least valuable creature, not the first listed (B339, a Craterhoof
    // given up over Llanowar Elves).
    if (
      cap === undefined &&
      max === 1 &&
      eligible.length > 0 &&
      awaiting?.kind === "choose-permanents" &&
      awaiting.then.kind === "cast-vote" &&
      awaiting.then.choice === "target" &&
      awaiting.then.keep !== true
    ) {
      const source = view.state.objects[awaiting.source];
      const followUp = source === undefined ? null : loneChoiceFollowUp(this.registry, rulesTextName(source));
      if (followUp !== null) {
        const polarity: Polarity = followUp === "take" ? "harm" : followUp;
        const options = eligible.map((object): TargetRef => ({ kind: "object", object }));
        const best = rankTargets(view.state, this.registry, view.player, options, polarity)[0];
        if (best?.kind === "object") {
          const rightSide = sideOf(view.state, best, view.player) === (polarity === "harm" ? "opponent" : "own");
          return min > 0 || rightSide ? [best.object] : [];
        }
      }
      // A vote every player casts for a permanent that is then removed
      // (Council's Judgment): the opposing permanent most worth removing. The
      // default is the first card an opponent has that is listed, and v2's
      // search, whose other voters vote as this does, kept it: a 1/1 Iron
      // Apprentice exiled with a commander and a 4/4 on the list (random-deck
      // games, 2026-12-17).
      const council = followUp !== null || source === undefined ? null : loneChoiceFollowUp(this.registry, rulesTextName(source), true);
      if (source !== undefined && (council === "harm" || council === "take")) {
        const theirs = eligible
          .filter((id) => view.state.objects[id]?.controller !== view.player)
          .map((object): TargetRef => ({ kind: "object", object }));
        const best = rankTargets(view.state, this.registry, view.player, theirs, "harm")[0];
        if (best?.kind === "object") return [best.object];
        // Only our own to choose from. Each voter choosing among their own
        // (Riches' "each opponent chooses a creature they control. You gain
        // control of each of those creatures", Sothera's exile) is an edict
        // each: the least valuable. Where another player chooses among the
        // same ones (Malik's "you and target opponent each secretly choose a
        // creature that player controls … sacrifices those creatures"), every
        // pick goes: the one they will take, the most valuable, costs one
        // creature, where any other costs two. Both took the first listed.
        if (theirs.length === 0 && min > 0) {
          const ours = eligible.map((object): TargetRef => ({ kind: "object", object }));
          if (votesOwnOnly(this.registry, rulesTextName(source))) {
            const least = rankTargets(view.state, this.registry, view.player, ours, "harm")[0];
            if (least?.kind === "object") return [least.object];
          } else {
            const worth = (id: ObjectId): number => targetValue(view.state, this.registry, { kind: "object", object: id });
            return [eligible.reduce((most, id) => (worth(id) > worth(most) ? id : most))];
          }
        }
      }
    }
    // "Sacrifice any number of other permanents, then draw that many"
    // (God-Eternal Bontu): what is worth less than the card it turns into,
    // and the cheapest where some number must go. The default takes as many as
    // it may, so a rollout gave up the whole board and v2 never cast her.
    if (cap === undefined && awaiting?.kind === "choose-permanents" && awaiting.then.kind === "sacrifice-target" && min < max) {
      const ours = eligible.filter((id) => view.state.objects[id]?.controller === this.playerId);
      const cheapest = this.cheapestPermanents(view.state, ours, Math.min(max, ours.length));
      // Where lands are all it takes (Scapeshift), every spare one; beside
      // other permanents, a few: past a hand's worth, what they draw is
      // discarded.
      const back = landsFetchedBack(view.state, this.registry, this.playerId, awaiting.source);
      const extra = spareLands(view.state, this.registry, this.playerId, ours, back);
      const landsOnly = ours.every((id) => isLandObject(view.state, this.registry, id));
      const lands = new Set(landsOnly ? extra : extra.slice(0, SPARE_LANDS_GIVEN));
      const spare = cheapest.filter((id) => lands.has(id) || this.isFodder(view.state, id));
      return spare.length >= min ? spare.slice(0, max) : cheapest.slice(0, min);
    }
    // "You may return another permanent you control to its owner's hand"
    // (Cloudstone Curio): not for its own sake. The default takes as many as
    // it may, and a permanent went back a turn (`bot:strength`, 2026-12-30).
    if (cap === undefined && awaiting?.kind === "choose-permanents" && awaiting.then.kind === "return-to-hand" && min === 0) {
      if (eligible.every((id) => view.state.objects[id]?.controller === this.playerId)) return [];
    }
    // Blight N, -1/-1 counters on a creature of ours (rule 701.68a): where
    // they cost least. The default takes the first listed, so in every
    // look-ahead Soul Immolation for eleven killed our own Platinum Emperion
    // at 3 life, and the wipe that won the game read as losing it (a person's
    // turn played by the bot, NHUCG-1 turn 37, 2026-12-17).
    if (cap === undefined && awaiting?.kind === "choose-permanents" && awaiting.blight !== undefined && eligible.length > 0) {
      const amount = awaiting.blight;
      const loss = (id: ObjectId): number => {
        const object = view.state.objects[id];
        const worth = targetValue(view.state, this.registry, { kind: "object", object: id }) - (object?.isToken === true ? 1 : 0);
        const left = lethalDamageLeft(computeCharacteristics(view.state, this.registry, id), object?.damageMarked ?? 0) - amount;
        return left > 0 ? Math.min(worth, BLIGHTED * amount) : worth;
      };
      return [eligible.reduce((least, id) => (loss(id) < loss(least) ? id : least))];
    }
    // Devour land (Famished Worldsire, a 0/0 without it): the spare ones too.
    if (cap === undefined && awaiting?.kind === "choose-permanents" && awaiting.devour === true && awaiting.notDevour !== true) {
      const lands = spareLands(view.state, this.registry, this.playerId, eligible);
      if (lands.length > 0) return [...new Set([...super.choosePermanents(view, eligible, min, max, cap), ...lands])].slice(0, max);
    }
    // "Attach any number of Auras and Equipment you control to …" (Ardenn):
    // only the ones not already at work against an opponent — a Pacifism
    // on their creature or a Curse on them stays where it is.
    if (cap === undefined && awaiting?.kind === "choose-permanents" && awaiting.then.kind === "attach") {
      const against = (id: ObjectId): boolean => {
        const object = view.state.objects[id];
        if (object?.attachedToPlayer !== undefined) return object.attachedToPlayer !== view.player;
        const on = object?.attachedTo;
        const host = on === undefined || on === null ? undefined : view.state.objects[on];
        return host !== undefined && host.controller !== view.player;
      };
      return eligible.filter((id) => !against(id)).slice(0, max);
    }
    // One permanent that must be chosen, for what follows the choice (Seize
    // the Spotlight's "gain control of a creature that player controls", a
    // champion's exile): ranked as a target of that, not the first listed.
    if (cap === undefined && awaiting?.kind === "choose-permanents" && min === 1 && max === 1 && eligible.length > 1) {
      // Only chosen here, for a later step over them all: another player's
      // permanents are chosen to be taken or lost.
      const only = awaiting.then.kind === "sequence" && awaiting.then.effects.length === 0;
      const theirs = only && eligible.every((id) => view.state.objects[id]?.controller !== view.player);
      const aimed = theirs ? "take" : slotPolarities(awaiting.then, 1)[0];
      if (aimed === "harm" || aimed === "help" || aimed === "take") {
        const options = eligible.map((object): TargetRef => ({ kind: "object", object }));
        const best = rankTargets(view.state, this.registry, view.player, options, aimed === "take" ? "harm" : aimed)[0];
        if (best?.kind === "object") return [best.object];
      }
    }
    return super.choosePermanents(view, eligible, min, max, cap);
  }

  /** How much `id` looks like dealing us soon, for a shield against one source
   * of damage: a creature attacking us that nothing stops, then an opponent's
   * damage spell on the stack, then what could attack, the player's whose turn
   * it is first, by its damage. Our own come last. */
  private aboutToHitUs(state: GameState, id: ObjectId): number {
    const object = state.objects[id];
    if (object === undefined || object.controller === this.playerId) return -1;
    if (object.zone === "stack") {
      const def = this.registry.has(object.cardName) ? this.registry.get(object.cardName) : undefined;
      return def !== undefined && /"kind":"(?!prevent)[a-z-]*damage/.test(JSON.stringify([def.effect, def.castModal])) ? 500 : 0;
    }
    if (object.zone !== "battlefield") return 0;
    const c = computeCharacteristics(state, this.registry, id);
    const damage = c.types.includes("creature") ? Math.max(0, combatDamageOf(c)) * (c.keywords.has("double-strike") ? 2 : 1) : 0;
    if (damage === 0) return 0;
    if (object.attacking === this.playerId) return damage + (object.blocked && !c.keywords.has("trample") ? 0 : 1000);
    return damage + (state.turnOrder[state.turn.activePlayerIndex] === object.controller ? 100 : 0);
  }

  /**
   * The Ring-bearer to choose (rule 701.54). Every level of the Ring is about
   * attacking — the bearer can't be blocked by creatures with greater power,
   * loots when it attacks, makes a blocker's controller sacrifice it, and
   * drains each opponent 3 when it deals combat damage to a player — so a
   * creature that can attack and deal damage comes first, an evasive one
   * (it connects) before the rest, then the most combat damage. Ties keep
   * the battlefield's order. It took the first creature, whatever it was
   * (BACKLOG, 2026-10-13: a wall or a mana dork over the flyer).
   */
  private bestRingBearer(state: GameState, eligible: readonly ObjectId[]): ObjectId {
    const score = (id: ObjectId): number => {
      const c = computeCharacteristics(state, this.registry, id);
      const damage = combatDamageOf(c);
      const attacks =
        (!c.keywords.has("defender") || c.canAttackAsThoughNoDefender) && !c.restrictions.has("cant-attack") && damage > 0;
      const evasive = ATTACK_EVASION.some((keyword) => c.keywords.has(keyword));
      return (attacks ? 1000 : 0) + (attacks && evasive ? 100 : 0) + Math.max(0, damage);
    };
    let best = eligible[0];
    let bestScore = score(best);
    for (const id of eligible.slice(1)) {
      const s = score(id);
      if (s > bestScore) {
        best = id;
        bestScore = s;
      }
    }
    return best;
  }

  /**
   * What we could cast right after playing `land` (`LandReach`) — the
   * engine's own answer, so cost reductions, alternative costs and lands that
   * enter tapped all count as they would. Nothing when the view can't say,
   * which leaves the choice to the pip count.
   */
  private castableAfter(view: ControllerView, land: PlayLandLegal): LandReach {
    if (!this.looksPastLands) return NO_REACH;
    return this.castableAfterPlay(view, this.toPlayLand(land));
  }

  /** Whether `bestLand` looks at what each land casts. Off in a rollout's
   * stand-in that plays our turn on (`LightActingController`): each look is
   * a few copies of the game. */
  protected readonly looksPastLands: boolean = true;

  /** {@link castableAfter} for a `play-land` action already built — what v2's
   * land search asks of each land it might play. */
  protected castableAfterPlay(view: ControllerView, play: Action): LandReach {
    if (play.type !== "play-land") return this.lookAfterPlay(view, play);
    const memo = this.reachMemoOf(view);
    const key = this.landDropKey(view.state, play);
    const known = memo.byCard.get(key);
    if (known !== undefined) return known;
    const reach = this.lookAfterPlay(view, play);
    memo.byCard.set(key, reach);
    return reach;
  }

  /** What tells one land drop from another on one board. By name, owner and
   * zone, not by card: two Forests in the same zone reach the same spells, and
   * Ramunap Excavator offered 26 lands from a graveyard holding six Forests and
   * four Swamps, each look ~75ms on a wide board — 1.9s for v1's land pick
   * alone (2026-10-18). The zone counts (a land played from the graveyard
   * leaves the hand whole), and so does the face: a modal double-faced card is
   * a different land either way up. */
  protected landDropKey(state: GameState, play: Extract<Action, { type: "play-land" }>): string {
    const object = state.objects[play.card];
    return object === undefined
      ? `${play.card}:${play.face ?? ""}`
      : `${object.cardName}:${object.owner}:${object.zone}:${play.face ?? ""}`;
  }

  private reachMemoOf(view: ControllerView): NonNullable<HeuristicBotController["reachMemo"]> {
    if (this.reachMemo?.state !== view.state) this.reachMemo = { state: view.state, byCard: new Map(), landed: new Map() };
    return this.reachMemo as NonNullable<HeuristicBotController["reachMemo"]>;
  }

  /** A copy of the game with the land `play` plays just played, kept for the
   * next question about the same play on the same board: what it casts
   * (`lookAfterPlay`) and whether it would be cracked (`crackedOnPlay`) both
   * start there. Nothing steps it forward (`carryOn` copies it again). */
  private afterPlaying(view: ControllerView, play: Action): ControllerView | null {
    if (play.type !== "play-land") return view.viewAfter?.(play) ?? null;
    const { landed } = this.reachMemoOf(view);
    const key = JSON.stringify(play);
    const known = landed.get(key);
    if (known !== undefined) return known;
    const at = view.viewAfter?.(play) ?? null;
    landed.set(key, at);
    return at;
  }

  /** {@link castableAfterPlay} itself, unremembered. */
  private lookAfterPlay(view: ControllerView, play: Action): LandReach {
    // The look steps one copy of the game forward — `viewAfter` once, then
    // each further step from the copy before it (`carryOn`) — rather than
    // replaying every step from the real game each time, which was most of
    // a land decision's cost (~4.5 copies and their replays a look,
    // 2026-10-13).
    let at = this.afterPlaying(view, play);
    // A land that asks "choose a colour" as it enters (Valgavoth's Lair)
    // stops there, with nothing castable yet: answer it as we would, and look
    // past it. Read before, it cast nothing and lost to any untapped land.
    const choice = at
      ?.legalActions()
      .find((a): a is Extract<LegalAction, { kind: "choose-creature-type" }> => a.kind === "choose-creature-type");
    if (at !== null && choice !== undefined) {
      const creatureType = this.chooseCreatureType(view, choice.source, choice.options, choice.suggested);
      at = carryOn(at, { type: "choose-creature-type", player: this.playerId, creatureType });
    }
    // A shock land asks "pay 2 life?" as it enters, and stopped the look
    // there too: Stomping Ground read as casting nothing, a tie with a
    // Mountain, when paid it casts a turn-one Birds of Paradise (reported from
    // a live game, 2026-10-07). Look past it as paid: whether to pay is
    // asked again when it enters, and paid only if something's cast.
    if (at?.legalActions().some((a) => a.kind === "pay-life-for-untapped")) {
      at = carryOn(at, { type: "pay-life-for-untapped", player: this.playerId, pay: true });
    }
    if (at === null) return NO_REACH;
    // A fetch makes no mana itself, so the look stopped at it too: Wooded
    // Foothills read as casting nothing, a tie with a tapped Jungle Hollow,
    // when cracked for a Forest it casts a turn-one Birds of Paradise
    // (reported from a live game, 2026-10-07). Look past the crack, and past
    // whatever the land puts on the stack (Bojuka Bog's enters trigger, a
    // Titania token for the fetch gone to the graveyard): a spell can't be
    // cast at sorcery speed over it, so it read as casting nothing too.
    const crack = this.fetchCrack(at, play);
    const settled = this.settledFrom(crack === undefined ? at : carryOn(at, crack));
    const landed = settled?.view ?? at;
    const after = settled?.actions ?? at.legalActions();
    // Only what we'd actually cast: a land that "lets us cast" Sticky
    // Fingers with nothing of ours to enchant buys nothing (reported from a
    // live game, 2026-10-05 — an Island played over a Glacial Fortress on
    // turn one for exactly that).
    const offers = this.castsWeWouldMake(view.state, after);
    // A land that casts nothing through the payer may still cast one with
    // mana left to the player (`byHandCasts`: Gemstone Mine's counters). Only
    // asked where the payer reaches nothing: each look is copies of the
    // game, and a land that already casts a spell has made its case.
    if (offers.length === 0) {
      const byHand = this.byHandCasts(view.state, landed, after);
      if (byHand.length > 0) return { together: 1, castable: byHand.length, spent: 0 };
    }
    return {
      together: this.castTogether(view, landed, offers, after),
      castable: offers.length,
      spent: this.manaSpendable(landed.state, offers),
    };
  }

  /**
   * The most mana casting from `offers` could spend on the board `state`, by
   * mana value alone: a mana rock pays some of its own back once it is down,
   * so the best few of those first, then what fits in the rest.
   *
   * `castTogether` stops at two spells, so with three or four cheap ones in
   * hand every land was level, and the tie went to a land that enters tapped
   * "on a turn it costs nothing": Temple of Triumph over a Plains left Boros
   * Signet in hand beside Talisman of Creativity and Search for Dagger. A
   * person's deck of slow lands and rocks lost a mana so on 18 of 33 land
   * drops today's bot played for them (the kept games of 2026-12-20 and 21).
   */
  private manaSpendable(state: GameState, offers: readonly CastSpellLegal[]): number {
    const me = this.playerId;
    let open = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller !== me || object.tapped) continue;
      const name = rulesTextName(object);
      if (!this.registry.has(name)) continue;
      const def = this.registry.get(name);
      if (def.types.includes("creature") && object.summoningSick) continue;
      open += manaPerTurn(def) * (object.stackCount ?? 1);
    }
    const rocks: { readonly cost: number; readonly made: number }[] = [];
    const costs: number[] = [];
    for (const offer of offers) {
      const object = state.objects[offer.card];
      const tax = object?.zone === "command" ? 2 * (state.players[me]?.commanderCastCounts[object.cardName] ?? 0) : 0;
      const cost = this.manaValueOf(offer.cardName) + tax;
      const def = this.registry.get(offer.cardName);
      const made = def.types.includes("creature") ? 0 : manaPerTurn(def);
      if (made > 0 && rocks.length < MOST_ROCKS) rocks.push({ cost, made });
      else costs.push(cost);
    }
    rocks.sort((a, b) => a.cost - b.cost);
    let most = 0;
    for (let taken = 0; taken < 1 << rocks.length; taken += 1) {
      let left = open;
      let spent = 0;
      let paid = true;
      for (const [i, rock] of rocks.entries()) {
        if ((taken & (1 << i)) === 0) continue;
        if (rock.cost > left) {
          paid = false;
          break;
        }
        left += rock.made - rock.cost;
        spent += rock.cost;
      }
      if (!paid) continue;
      // Every total the rest can come to within what is left.
      const totals = new Set([0]);
      for (const cost of costs) for (const total of [...totals]) if (total + cost <= left) totals.add(total + cost);
      most = Math.max(most, spent + Math.max(...totals));
    }
    return most;
  }

  /** One cast offer per card in `actions` that this bot would cast
   * (`wouldCast`, asked on `state`, the board the choice is made on). */
  private castsWeWouldMake(state: GameState, actions: readonly LegalAction[]): CastSpellLegal[] {
    const byCard = new Map<ObjectId, CastSpellLegal>();
    for (const a of actions) {
      if (a.kind === "cast-spell" && !byCard.has(a.card) && this.wouldCast(state, a)) byCard.set(a.card, a);
    }
    return [...byCard.values()];
  }

  /**
   * Whether the spell this bot casts first on the look's copy `landed` — the dearest of
   * `offers`, as `act` picks it — leaves another castable once it has
   * resolved: 2 when it does, 1 when it doesn't, and `offers`' count below
   * two. Counted one at a time, every land that casts something ties: with
   * Hinterland Harbor the only green source, a Mountain and a Forest each
   * cast Temur Battlecrier or Sakura-Tribe Elder, but only the Forest casts
   * both, the Mountain's Battlecrier taking the Harbor's {G} (a live misplay,
   * 2026-10-10). The bot's own first spell, not any pair: with the Mountain,
   * the Elder and Frostcliff Siege fit together too, but the bot casts
   * Battlecrier first and then neither. One spell deep is enough to choose a
   * land drop by, and a simulation a land.
   */
  private castTogether(
    view: ControllerView,
    landed: ControllerView,
    offers: readonly CastSpellLegal[],
    options: readonly LegalAction[],
  ): number {
    if (offers.length < 2) return offers.length;
    const ready = offers.filter((o) => !this.holdsForNextSpell(o, options));
    const first = (ready.length > 0 ? ready : offers).reduce((a, b) => (this.manaValueOf(b.cardName) > this.manaValueOf(a.cardName) ? b : a));
    const cast = this.toCastSpell(landed.state, first);
    if (cast.type !== "cast-spell") return 1;
    const next = this.settledFrom(carryOn(landed, cast));
    if (next === undefined) return 1;
    return this.castsWeWouldMake(view.state, next.actions).some((a) => a.card !== first.card) ? 2 : 1;
  }

  /**
   * The activation cracking the land `play` just put down, on the look's copy
   * `at`, when it's a fetch this bot cracks at once (`isFreeFetch`) — for the
   * look to carry on past it. `undefined` when it isn't such a fetch.
   */
  private fetchCrack(at: ControllerView, play: Action): Action | undefined {
    if (play.type !== "play-land") return undefined;
    const crack = at
      .legalActions()
      .find((a): a is ActivateAbilityLegal => a.kind === "activate-ability" && a.source === play.card);
    if (crack === undefined || !this.isFreeFetch(at.state, crack.source, crack.abilityIndex)) return undefined;
    return this.toActivateAbility(at.state, crack);
  }

  /** What we could do once `cast` has resolved, our own questions on the way
   * answered as we would (`payoffFirst`). */
  protected onceResolved(view: ControllerView, cast: Action): readonly LegalAction[] | undefined {
    return this.settledFrom(view.viewAfter?.(cast) ?? null)?.actions;
  }

  /**
   * What we could do from the look's copy `start` once the stack it leaves
   * has resolved: every player passing round until it's empty, and what's
   * asked of us on the way — a fetch's search, a trigger's target — answered
   * as this bot will answer it (`answerAwaited`), so the land a crack counts
   * is the one it will find, untapped or not (Evolving Wilds' enters tapped,
   * and buys nothing this turn). With the copy it got to, for a look further
   * on (`castTogether`). `undefined` when `start` is `null` (the engine
   * refused the step to it), a choice is someone else's, or it doesn't settle
   * in eight copies.
   */
  private settledFrom(
    start: ControllerView | null,
  ): { readonly view: ControllerView; readonly actions: readonly LegalAction[] } | undefined {
    let at = start;
    for (let i = 0; i < 8; i += 1) {
      if (at === null) return undefined;
      const state = at.state;
      let next: Action | readonly Action[];
      if (state.awaiting !== null) {
        const answer = answerAwaited(this, at);
        if (answer === null) return undefined;
        next = answer;
      } else if (state.zones.shared.stack.length === 0) {
        return { view: at, actions: at.legalActions() };
      } else {
        const order = state.turnOrder.filter((p) => !state.players[p].hasLost);
        const from = Math.max(0, order.indexOf(state.priority.holder ?? this.playerId));
        next = [...order.slice(from), ...order.slice(0, from)].map((p) => passFor(p));
      }
      if (i === 7) return undefined;
      at = carryOn(at, next);
    }
    return undefined;
  }

  protected toPlayLand(legal: PlayLandLegal): Action {
    return {
      type: "play-land",
      player: this.playerId,
      card: legal.card,
      ...(legal.face !== undefined ? { face: legal.face } : {}),
      ...(legal.graveyardGrant !== undefined ? { graveyardGrant: legal.graveyardGrant } : {}),
    };
  }

  /** `given` built into this bot's cast of it: its targets, modes, X and what
   * it is paid with. Each is built once a `propose` (`castMemo`). */
  protected toCastSpell(state: GameState, given: CastSpellLegal): Action {
    const memo = this.castMemo?.state === state ? this.castMemo.casts : null;
    let cast = memo?.get(given);
    if (cast === undefined) {
      cast = this.buildCast(state, given);
      memo?.set(given, cast);
    }
    return cast;
  }

  private buildCast(state: GameState, given: CastSpellLegal): Action {
    const legal = aimedDraw(state, this.registry, this.retargetableOnly(state, given));
    const player = this.playerId;
    // An additional cost's sacrifice gives up the cheapest permanent it may.
    // (Convoke doesn't come through here: `castExtras` echoes the payment
    // `legalActions` proved.)
    const pickLast = (_n: number, among: readonly ObjectId[]): number => among.indexOf(this.cheapestFodder(state, among)!);
    if (legal.castModal !== undefined) {
      const cm = legal.castModal;
      const byMode = modalPolarities(this.registry, legal, polarityBias(state, this.playerId));
      const modes = this.usableModes(state, legal);
      if (modes === null) return passFor(player);
      const fitted = fitCastTargets(
        legal,
        modes.flatMap((i) =>
          this.aimedTargets(state, cm.modes[i].targetOptions, cm.modes[i].targetSpecs, byMode?.[i] ?? null, [], targetValue, offerMana(this.registry, legal)),
        ),
        modes.flatMap((i) => cm.modes[i].targetOptions),
        concatModeSpecs(modes.map((i) => cm.modes[i].targetSpecs)),
      );
      if (fitted === null) return passFor(player);
      // A modal spell with X (Clan Defiance) is cast at its largest X like
      // any other. Left out, the engine reads X as 0 — which is how this bot
      // used to cast it, for no damage at all. A group tied to X in a chosen
      // mode (Heliod's Intervention) fits its members to that X.
      const largestX = legal.xCost === undefined ? undefined : maxXForTargets(legal.xCost, legal.targetCount, fitted);
      const withX = fitModalXGroup(concatModeSpecs(modes.map((i) => cm.modes[i].targetSpecs)), fitted, legal.xCost, largestX);
      if (withX === null) return passFor(player);
      const targets = withX.targets;
      const modalX = legal.xCost === undefined ? undefined : withX.xValue;
      return {
        type: "cast-spell",
        player,
        card: legal.card,
        targets,
        modes,
        ...(modalX !== undefined ? { xValue: modalX } : {}),
        ...castExtras(legal, pickLast, targets, modalX, modes),
      };
    }
    // A token copy of a legend of ours dies to the legend rule, one or the
    // other (rule 704.5j): another creature to copy first. Echocasting
    // Symposium's free copy made a Sakashima the Impostor every turn for
    // sixty turns, each gone at once (kept game G9TFZ, 2026-11-25).
    const copies = offerCopySlots(this.registry, legal);
    const castOptions =
      copies.size === 0
        ? legal.targetOptions
        : legal.targetOptions.map((slot, i) => {
            if (!copies.has(i)) return slot;
            const others = slot.filter((ref) => ref.kind !== "object" || !this.copyGoesAtOnce(state, ref.object, copies.get(i)));
            return others.length > 0 ? others : slot;
          });
    const targets = fitCastTargets(
      legal,
      this.aimedTargets(
        state,
        castOptions,
        legal.targetSpecs,
        offerPolarities(this.registry, legal, polarityBias(state, this.playerId)),
        offerDamage(this.registry, legal, state, this.playerId),
        // An Aura giving only a {T} ability goes on the creature whose tap
        // costs least (`tapGrantValue`).
        tapGrantAura(state, this.registry, legal.card) ? tapGrantValue() : targetValue,
        offerMana(this.registry, legal),
      ),
      legal.targetOptions,
      legal.targetSpecs,
    );
    if (targets === null) return passFor(player);
    // Its largest X with the targets chosen: under Fireball's "{1} more for
    // each target beyond the first", more targets leave less for X.
    // A sacrifice count (Dargo), counters to remove (Hierophant Bio-Titan):
    // the fewest that pay.
    // A delve spell a player pays {X} to stop (Logic Knot): no more X than
    // that player could pay, which is far less than a full graveyard buys
    // (`bot/enough-x.ts`).
    const enough = enoughX(state, this.registry, legal);
    const largestX =
      legal.xCost === undefined
        ? undefined
        : legal.xCost.sacrifice === true || legal.xCost.removesCounters === true
          ? (legal.xCost.minX ?? 0)
          : maxXForTargets(legal.xCost, legal.targetCount, targets);
    let xValue = largestX === undefined || enough === undefined ? largestX : Math.min(largestX, enough);
    // An X of creatures given up is what is spare, never the board.
    const givenUp = givesUpX(this.registry, legal);
    if (givenUp !== undefined && xValue !== undefined) {
      const spare = this.spareToGiveUp(state, givenUp);
      // As many targets as are given up (Eliminate the Competition), or a
      // spell that is nothing without any (Vicious Betrayal): not cast.
      if (spare < xValue && (legal.xCost?.minXByTargetCount !== undefined || (spare === 0 && !givenUp.copies))) return passFor(player);
      xValue = Math.max(legal.xCost?.minX ?? 0, Math.min(xValue, spare));
    }
    // Nor does it give the board up to pay for a spell: five creatures and
    // artifacts went to Rottenmouth Viper, a 6/6 (`bot:strength`, 2026-12-30).
    const toPay = givesUpToPay(this.registry, legal);
    if (toPay !== undefined && xValue !== undefined && this.spareToGiveUp(state, { filter: toPay, copies: false }) < xValue) return passFor(player);
    // An X paid in life is never the most there is to pay: `lifeX`.
    const inLife = legal.xCost?.paidInLife === true ? this.lifeX(state, legal, targets) : undefined;
    if (inLife === null) return passFor(player);
    if (inLife !== undefined) {
      return {
        type: "cast-spell",
        player,
        card: legal.card,
        targets: inLife.targets,
        xValue: inLife.xValue,
        ...(inLife.division !== undefined ? { division: inLife.division } : {}),
        ...castExtras(legal, pickLast, inLife.targets, inLife.xValue),
      };
    }
    return {
      type: "cast-spell",
      player,
      card: legal.card,
      targets,
      ...(xValue !== undefined ? { xValue } : {}),
      ...castExtras(legal, pickLast, targets, xValue),
    };
  }

  /** How many of our permanents a spell that gives up any number of them
   * (`givesUpX`) may take of us: those that give up nothing real
   * (`isSpareFodder`), each token of a stack one. Plumb the Forbidden's
   * "sacrifice one or more creatures", at the most there were, was Koma,
   * Cosmos Serpent and five Coils for six cards (`bot:strength`, 2026-12-29).
   * Of one that is a card and a life for each, no more than the hand holds
   * after our next draw, nor than a quarter of our life. */
  protected spareToGiveUp(state: GameState, given: { readonly filter: CardFilter; readonly copies: boolean }): number {
    const me = this.playerId;
    const spare = state.zones.shared.battlefield.reduce((n, id) => {
      const object = state.objects[id];
      const ours = object?.controller === me && matchesFilter(state, this.registry, id, given.filter, { you: me });
      return ours && this.isSpareFodder(state, id) ? n + (object.stackCount ?? 1) : n;
    }, 0);
    if (!given.copies) return spare;
    const room = maxHandSize(state, this.registry, me) + 1 - state.zones.perPlayer[me].hand.length;
    return Math.max(0, Math.min(spare, room, Math.floor(state.players[me].life / 4)));
  }

  /**
   * The X this bot pays for an X paid in life, with the targets it keeps.
   * At the most there is to pay, which is how it casts every other X, that
   * was its whole life total: Fire Covenant, Toxic Deluge and Vicious
   * Rivalry each ended its own game (found 2026-11-22). Shared out among
   * targets (Fire Covenant), X is what kills them: the targets it aimed at,
   * in its order, while their lethal damage stays within a third of its
   * life, each given exactly that. For any other, a third of its life and
   * {@link LIFE_X_MOST} at most. `null` when no X is worth paying.
   */
  protected lifeX(
    state: GameState,
    legal: CastSpellLegal,
    targets: readonly (TargetRef | null)[],
  ): { readonly xValue: number; readonly targets: (TargetRef | null)[]; readonly division?: number[] } | null {
    const xCost = legal.xCost;
    if (xCost === undefined) return null;
    const afford = Math.floor(Math.max(0, state.players[this.playerId]?.life ?? 0) / 3);
    const divide = legal.divide;
    if (divide?.x !== true || divide.totalByX !== undefined) {
      const x = Math.min(maxXForTargets(xCost, legal.targetCount, targets), afford, LIFE_X_MOST);
      return x >= Math.max(1, minXForTargets(xCost, legal.targetCount, targets)) ? { xValue: x, targets: [...targets] } : null;
    }
    const kept: (TargetRef | null)[] = targets.slice(0, divide.slot);
    const shares: number[] = [];
    let total = 0;
    for (const target of targets.slice(divide.slot)) {
      if (target === null) continue;
      const lethal = lethalDamageTo(state, this.registry, target);
      if (!Number.isFinite(lethal) || total + lethal > afford) continue;
      kept.push(target);
      shares.push(lethal);
      total += lethal;
    }
    if (shares.length === 0) return null;
    if (total > maxXForTargets(xCost, legal.targetCount, kept) || total < minXForTargets(xCost, legal.targetCount, kept)) return null;
    return { xValue: total, targets: kept, ...(shares.length > 1 ? { division: shares } : {}) };
  }

  /**
   * Is this option just "tap something for mana"? Casting auto-pays (see
   * `Game.payMana`), so floating mana ahead of a spell gains this bot
   * nothing and actively costs it: the pool empties at the end of the step,
   * and the source it tapped is no longer available to pay for anything
   * else. It also reads as a move to anyone watching — a land flipping
   * sideways for no reason, between a spell being cast and that spell
   * resolving — which is worse than useless once bot moves are paced out one
   * at a time (see `server/src/room.ts`).
   *
   * Read off the legal action rather than the source's printed abilities:
   * only `Game` can resolve a *granted* one, and those can be most of a
   * board — Citanul Hierophants gives every creature "{T}: Add {G}".
   */
  protected isManaOnlyAbility(legal: ActivateAbilityLegal): boolean {
    return legal.manaAbility === true;
  }

  /**
   * A fetch: a land that makes no mana itself sacrificing itself to put a
   * land onto the battlefield (Evolving Wilds, Fabled Passage, Polluted
   * Delta). Holding one gains nothing — it can't pay for anything — so it's
   * cracked the moment it can be, which the evaluation alone never chose:
   * a land traded for a tapped land scores as a wash. A land that also taps
   * for mana (Bountiful Landscape) is a real choice and isn't one of these;
   * nor is one that costs mana to crack, nor one whose life payment would
   * leave the bot nearly dead.
   */
  protected isFreeFetch(state: GameState, source: ObjectId, abilityIndex: number): boolean {
    const object = state.objects[source];
    const def = textOf(this.registry, object);
    if (object?.zone !== "battlefield" || def === undefined || !def.types.includes("land")) return false;
    const abilities = def.activated ?? [];
    const ability = abilities[abilityIndex];
    if (ability === undefined || ability.cost.sacrifice !== "self" || ability.cost.mana !== null) return false;
    const payLife = abilityLifeCost(state, this.playerId, ability.cost) ?? 0;
    if (payLife > 0 && (state.players[this.playerId]?.life ?? 0) <= payLife + FETCH_LIFE_FLOOR) return false;
    if (abilities.some((a) => JSON.stringify(a.effect ?? null).includes('"add-mana"'))) return false;
    if (findsNothing(state, this.registry, this.playerId, ability.effect)) return false;
    const effect = JSON.stringify(ability.effect ?? null);
    return effect.includes('"search-library"') && effect.includes('"destination":"battlefield"');
  }

  /** The end step of the player whose turn comes right before ours, with
   * nothing on the stack: the last window before our untap step, so mana
   * left here is mana gone. */
  protected isEndOfTurnBeforeOurs(state: GameState): boolean {
    if (state.zones.shared.stack.length > 0 || state.turn.step !== "end") return false;
    const living = state.turnOrder.filter((p) => !state.players[p].hasLost);
    const mine = living.indexOf(this.playerId);
    const before = living[(mine - 1 + living.length) % living.length];
    return before !== this.playerId && activePlayerOf(state) === before;
  }

  /**
   * A sacrifice for cards (Deadly Dispute, Village Rites) at the moment to
   * cast it, when the search would pass: a spell that only draws and filters
   * once the permanent it's paid with is counted as a card given up
   * (`isCardFlow`), and that permanent — the cheapest choice, as the search
   * pays — is spare (`isSpareFodder`). An instant at the end of the turn
   * before ours, a sorcery in our own main phase. The evaluation prices a
   * creature at two and a half cards whatever it does, so v2 held both with
   * a Grizzly Bears to pay.
   *
   * This was `isCantripDue`, which cast every cantrip and tutor the same
   * way, because one card for another scored a wash. Those are priced now
   * (`bot/hand-worth.ts`, the audit's Q2) and the search casts them itself;
   * what is left here is a creature's price, which that doesn't change.
   */
  protected isSacrificeForCardsDue(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "cast-spell" || !this.registry.has(legal.cardName)) return false;
    if (legal.castModal !== undefined || legal.face !== undefined) return false;
    const def = this.registry.get(legal.cardName);
    // Any number of them, a copy for each (Plumb the Forbidden): the spare ones.
    const givenUp = givesUpX(this.registry, legal);
    if (givenUp?.copies === true) {
      if (this.spareToGiveUp(state, givenUp) === 0 || !isCardFlow(def.effect, this.registry)) return false;
    } else {
      if (legal.sacrifice === undefined) return false;
      const fodder = this.cheapestFodder(state, legal.sacrifice.choices);
      if (fodder === undefined || !this.isSpareFodder(state, fodder) || !isCardFlow(def.effect, this.registry, 1)) return false;
    }
    if (def.types.includes("instant")) return this.isEndOfTurnBeforeOurs(state);
    return def.types.includes("sorcery");
  }

  /**
   * A permanent a sacrifice for cards gives up nothing real for: a creature,
   * not a commander, of 4 power and toughness together or less, whose only
   * abilities are keywords and a trigger on its own entering — Grizzly Bears,
   * or Wood Elves once its land is found: a body, and two cards beat it — or
   * a token no bigger that isn't a copy of a card, whatever it does, or one
   * that is no creature. (Any token at all, until 2026-12-30: Koma's Coils
   * are 3/3.) The evaluation can't see that, pricing a creature
   * at two and a half cards whatever it does, so v2 held Deadly Dispute and
   * Village Rites with a Grizzly Bears to pay (2026-11-09). A creature with
   * anything ongoing (Blood Artist, a mana elf, a lord) is never spare.
   */
  protected isSpareFodder(state: GameState, id: ObjectId): boolean {
    const object = state.objects[id];
    if (object === undefined || object.isCommander === true) return false;
    const token = object.isToken === true;
    const characteristics = computeCharacteristics(state, this.registry, id);
    if (!characteristics.types.includes("creature")) return token;
    if (characteristics.power + characteristics.toughness > 4) return false;
    const name = rulesTextName(object);
    if (token && (/\bToken\b/.test(name) || !this.registry.has(name))) return true;
    if (!this.registry.has(name)) return false;
    const def = this.registry.get(name);
    if ((def.static ?? []).length > 0 || (def.activated ?? []).length > 0) return false;
    return (def.triggered ?? []).every(
      (t) => t.trigger.on === "enters-battlefield" && "who" in t.trigger && t.trigger.who === "self",
    );
  }

  /**
   * A permanent's free loot ("{T}: Draw a card, then discard a card",
   * Matzalantli, the Great Door) once the permanent has nothing better to do
   * this turn, when the search would pass: the card drawn may be the one
   * thrown, so it never costs anything, and one card for another reads as a
   * tie. In our second main phase, or the end step before our turn, where
   * one that costs mana too (Desolate Lighthouse) waits for mana that would
   * go unused. Not a creature while it may still block, with a library that
   * can spare the card, and a card in hand or the draw is thrown away. A
   * person used it every turn where the bot asked at their table passed (a
   * live game, SMZK7-1, 2026-12-15).
   */
  protected isFreeLootDue(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "activate-ability" || state.zones.shared.stack.length > 0) return false;
    const me = this.playerId;
    const before = this.isEndOfTurnBeforeOurs(state);
    if (!before && (activePlayerOf(state) !== me || state.turn.step !== "postcombat-main")) return false;
    const source = state.objects[legal.source];
    if (source === undefined || source.controller !== me || !this.registry.has(rulesTextName(source))) return false;
    const zones = state.zones.perPlayer[me];
    if (zones === undefined || zones.hand.length === 0 || zones.library.length <= LIBRARY_KEPT_DIGGING) return false;
    const ability = this.registry.get(rulesTextName(source)).activated[legal.abilityIndex];
    if (ability === undefined || (ability.targets?.length ?? 0) > 0 || ability.cost.tap !== true) return false;
    const paid = Object.entries(ability.cost).filter(([, value]) => value !== undefined && value !== null && value !== false);
    if (paid.some(([key]) => key !== "tap" && !(key === "mana" && before))) return false;
    // A creature's, once there is nothing left to block before it untaps.
    if (!before && computeCharacteristics(state, this.registry, legal.source).types.includes("creature")) return false;
    return cardFlowGain(ability.effect, this.registry, 0, 0) === 0;
  }

  /**
   * An Equipment that costs nothing (Paradise Mantle, Bone Saw), in our own
   * second main phase, when the search would pass: a permanent on the board
   * counts what a card in hand does, so the cast was a tie and it stayed in
   * hand for good. Only a plain one: no X, no cost beside the mana.
   */
  protected isFreeEquipmentDue(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "cast-spell" || legal.face !== undefined || legal.via !== undefined) return false;
    if (state.zones.shared.stack.length > 0 || activePlayerOf(state) !== this.playerId || state.turn.step !== "postcombat-main") return false;
    if (!this.registry.has(legal.cardName)) return false;
    const def = this.registry.get(legal.cardName);
    return def.subtypes.includes("Equipment") && def.manaCost === "{0}" && def.additionalCost === null;
  }

  /**
   * Whether activating ability `index` of `source` crews a Vehicle that is a
   * creature already, or saddles a Mount that is saddled (rules 702.122a,
   * 702.171a), or crews one for a block before there is an attack to block:
   * it stays what it is until the turn ends, and nothing happens
   * but the tapping. The ability costs no mana, so nothing priced it: in
   * another player's first main phase a seat crewed Esika's Chariot five
   * times, as many as a free ability is let be used in a turn, tapped nine of
   * its twelve creatures, and died to an attack those nine blocked (a
   * random-deck hunt, 2026-12-19, pod `random:121`-`124` turn 50).
   */
  protected crewsForNothing(state: GameState, source: ObjectId, index: number): boolean {
    const kind = this.crewOrSaddle(state, source, index);
    if (kind === null) return false;
    // One of them on the stack already is the same thing a moment later: the
    // five were all activated before the first resolved.
    const waiting = state.zones.shared.stack.some((id) => {
      const above = state.objects[id];
      return above?.kind === "ability" && above.abilityKind === "activated" && above.sourceObjectId === source && above.abilityIndex === index;
    });
    if (waiting) return true;
    // On another player's turn a crew is for a block, and a block waits for
    // the attack: crewed before it, the creatures are tapped whatever comes,
    // and the Vehicle can be answered first. A seat crewed Avengers Quinjet in
    // answer to Druid of Purification being cast; the Druid's trigger took
    // the Quinjet, and the creatures stayed tapped through the attack (the
    // same hunt, pod `random:173`-`176` turn 38).
    if (kind === "crew" && state.turnOrder[state.turn.activePlayerIndex] !== this.playerId && ATTACK_TO_COME.has(state.turn.step)) return true;
    return kind === "crew"
      ? computeCharacteristics(state, this.registry, source).types.includes("creature")
      : state.objects[source]?.saddled === true;
  }

  /** Whether ability `index` of `source` is its crew or its saddle ability
   * (rules 702.122a, 702.171a): one activation is all there is to it, so it
   * is never one to repeat (`crewsForNothing`, v2's batches). */
  protected crewOrSaddle(state: GameState, source: ObjectId, index: number): "crew" | "saddle" | null {
    const object = state.objects[source];
    if (object === undefined || object.zone !== "battlefield") return null;
    const name = rulesTextName(object);
    const ability = this.registry.has(name) ? this.registry.get(name).activated[index] : undefined;
    if (ability === undefined) return null;
    return ability.text.startsWith("Crew ") ? "crew" : ability.text.startsWith("Saddle ") ? "saddle" : null;
  }

  /** Whether `action` equips an Equipment to the creature it is on. */
  protected equipsWhereItIs(state: GameState, action: Action): boolean {
    if (action.type !== "activate-ability") return false;
    const source = state.objects[action.source];
    const target = action.targets?.[0];
    if (source === undefined || source.attachedTo === null || target?.kind !== "object" || target.object !== source.attachedTo) return false;
    const name = rulesTextName(source);
    const ability = this.registry.has(name) ? this.registry.get(name).activated[action.abilityIndex] : undefined;
    return ability !== undefined && isEquipAbility(ability);
  }

  /**
   * Whether `action` moves an Equipment off a creature of ours that can attack
   * this turn onto a smaller one of ours, on our own turn before attackers.
   * What the Equipment does there is the attack it was on: Sword of the
   * Animist went from a 26/9 Tifa Lockhart to Birds of Paradise for half a
   * point of a rollout whose attack is v1's, and the Sword's land, which
   * doubles Tifa again, went with it (a person's turn played by the bot,
   * 63DN3-4 turn 16, 2026-12-20). By `targetValue`, the Equipment's own
   * boost on the wearer included, as it stands.
   */
  protected movesEquipmentDown(state: GameState, action: Action): boolean {
    if (action.type !== "activate-ability") return false;
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me) return false;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "begin-combat") return false;
    const source = state.objects[action.source];
    const target = action.targets?.[0];
    if (source === undefined || source.attachedTo === null || target?.kind !== "object" || target.object === source.attachedTo) return false;
    const name = rulesTextName(source);
    const ability = this.registry.has(name) ? this.registry.get(name).activated[action.abilityIndex] : undefined;
    if (ability === undefined || !isEquipAbility(ability)) return false;
    // Only an Equipment that is there for the attack: one that gives power or
    // triggers as its creature attacks. Lightning Greaves goes where the
    // shroud is wanted: held by this rule from Syr Konrad, the Grim, it was
    // 62 points worse in the judge (2026-12-20).
    const def = this.registry.get(name);
    const forAttack =
      def.static.some((s) => s.affects?.scope === "attached" && (s.grantPt?.[0] ?? 0) > 0) ||
      def.triggered.some((a) => {
        const trigger = a.trigger as { readonly on: string; readonly who?: string };
        return trigger.on === "attacks" && trigger.who === "attached";
      });
    if (!forAttack) return false;
    const wearer = state.objects[source.attachedTo];
    if (wearer === undefined || wearer.controller !== me || wearer.tapped) return false;
    const c = computeCharacteristics(state, this.registry, source.attachedTo);
    if (!c.types.includes("creature") || (wearer.summoningSick === true && !c.keywords.has("haste"))) return false;
    if (c.keywords.has("defender") || c.restrictions.has("cant-attack")) return false;
    const worth = (id: ObjectId): number => targetValue(state, this.registry, { kind: "object", object: id });
    return worth(target.object) < worth(source.attachedTo);
  }

  /**
   * A suspend when the search would pass (`isSacrificeForCardsDue`'s fallback): every
   * suspend card in the pool is pure upside to suspend — Ancestral Vision's
   * three cards (it can only be suspended), Rift Bolt's 3 damage, Search for
   * Tomorrow's land — and the evaluation can't price a card exiled with time
   * counters, so suspending scored as throwing a card away. Offered only when
   * suspending is legal, which is when casting would be.
   */
  protected isSuspendDue(legal: LegalAction): boolean {
    return legal.kind === "suspend";
  }

  /**
   * Whether `legal` recasts our commander, cast before, into an opponent's
   * damage ability that kills it for no card: an activated ability with one
   * target, a fixed damage at least the commander's toughness, no sacrifice
   * or exile of its source, and a mana cost its controller's lands cover
   * (Prodigal Pyromancer, Cunning Sparkmage). v2's rollouts end as the next
   * player's turn begins, and that player shoots on their own turn: Thalia,
   * Guardian of Thraben was recast for 2, 4 and 6 into an untapped
   * Pyromancer, each cast scoring five over passing (a probe, 2026-12-11).
   * The first cast is free to try; one that hexproof, shroud or
   * indestructible keeps alive is cast as usual.
   */
  protected holdsCommanderFromPinger(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "cast-spell") return false;
    const me = this.playerId;
    const card = state.objects[legal.card];
    if (card === undefined || card.isCommander !== true || card.owner !== me || card.zone !== "command") return false;
    if ((state.players[me]?.commanderCastCounts[card.cardName] ?? 0) < 1) return false;
    if (!this.registry.has(card.cardName)) return false;
    const def = this.registry.get(card.cardName);
    if (!def.types.includes("creature") || typeof def.toughness !== "number") return false;
    if (["hexproof", "shroud", "indestructible"].some((k) => (def.keywords as readonly string[]).includes(k))) return false;
    const toughness = def.toughness;
    const landsOf = (player: PlayerId): number => landsOut(state, this.registry, player);
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller === me || state.players[object.controller]?.hasLost === true) continue;
      const name = rulesTextName(object);
      if (!hasDamageAbility(this.registry, name)) continue;
      for (const ability of this.registry.get(name).activated) {
        if (ability.targets.length !== 1 || isManaAbility(ability) || costLosesSource(ability.cost) || ability.cost.sacrifice !== undefined) continue;
        // For no card and no life: mana and a tap alone. Aetherflux
        // Reservoir's 50 life, from players on 22 and 31, and Seismic
        // Assault's land a shot kept commanders in the command zone to the
        // end of the game: eighteen times in 61 random-deck games
        // (2026-12-17). Nor damage that waits on something else happening
        // (Words of War's next draw).
        const paid = Object.entries(ability.cost).filter(([, value]) => value !== undefined && value !== null && value !== false);
        if (ability.loyaltyCost !== undefined || paid.some(([key]) => key !== "mana" && key !== "tap")) continue;
        if (ability.effect === null || !dealsNow(ability.effect)) continue;
        const damage = effectTargetDamage(ability.effect);
        if (damage === undefined || damage < toughness) continue;
        const cost = ability.cost.mana === null ? 0 : manaValue(parseManaCost(ability.cost.mana));
        if (cost <= landsOf(object.controller)) return true;
      }
    }
    return false;
  }

  /**
   * An equip of Equipment attached to nothing, in our own precombat main
   * phase with the stack empty and no instant or flash card in hand to keep
   * the mana for: played if the search would pass. What the Equipment gives
   * is often an ability the evaluation can't price (Kusari-Gama's "{2}:
   * +1/+0"), so equipping scored the same as passing to the hundredth and
   * the tie kept passing, four turns running with the mana unspent (a probe,
   * 2026-12-11). An attached one is the search's to move, or Lightning
   * Greaves' {0} would go round for ever.
   */
  protected isEquipDue(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "activate-ability") return false;
    const me = this.playerId;
    if (activePlayerOf(state) !== me || state.turn.step !== "precombat-main" || state.zones.shared.stack.length > 0) return false;
    const source = state.objects[legal.source];
    if (source === undefined || source.attachedTo !== null || source.controller !== me) return false;
    const name = rulesTextName(source);
    if (!this.registry.has(name)) return false;
    const ability = this.registry.get(name).activated[legal.abilityIndex];
    if (ability === undefined || !isEquipAbility(ability)) return false;
    return !(state.zones.perPlayer[me]?.hand ?? []).some((id) => {
      const card = state.objects[id];
      if (card === undefined || !this.registry.has(card.cardName)) return false;
      const def = this.registry.get(card.cardName);
      return def.types.includes("instant") || def.keywords.includes("flash");
    });
  }

  /**
   * A creature that sacrifices itself to put a land onto the battlefield
   * (Sakura-Tribe Elder), at the moment to do it: the end step of the player
   * whose turn comes right before ours, nothing on the stack, while we have
   * fewer than `LANDS_BEFORE_FLOOD` lands. Its body has blocked all it can
   * this round and the land untaps for our turn. The evaluation alone kept the
   * 0/2 (scored a shade above a tapped land) and never ramped — a live
   * capture ("bob, turn 11 end: not Pass", two lands on turn 11).
   */
  protected isCreatureFetchDue(state: GameState, source: ObjectId, abilityIndex: number): boolean {
    if (!this.isCreatureFetch(state, source, abilityIndex) || !this.isEndOfTurnBeforeOurs(state)) return false;
    if (this.abilityFindsNothing(state, source, abilityIndex)) return false;
    const lands = state.zones.shared.battlefield.filter((id) => {
      const o = state.objects[id];
      return o?.controller === this.playerId && computeCharacteristics(state, this.registry, id).types.includes("land");
    }).length;
    return lands < LANDS_BEFORE_FLOOD;
  }

  /** Whether `source`'s ability `abilityIndex` is a creature's free "sacrifice
   * this: put a land onto the battlefield" (Sakura-Tribe Elder). */
  private isCreatureFetch(state: GameState, source: ObjectId, abilityIndex: number): boolean {
    const object = state.objects[source];
    const def = textOf(this.registry, object);
    if (object?.zone !== "battlefield" || def === undefined || !def.types.includes("creature") || def.types.includes("land")) return false;
    const ability = def.activated?.[abilityIndex];
    if (ability === undefined || ability.cost.sacrifice !== "self" || ability.cost.mana !== null) return false;
    const effect = JSON.stringify(ability.effect ?? null);
    return effect.includes('"search-library"') && effect.includes('"destination":"battlefield"');
  }

  /**
   * A creature fetch (`isCreatureFetch`) with nothing on the stack, outside
   * its moment (`isCreatureFetchDue`, the end of the turn before ours) and a
   * combat it may be blocking in: held. Its land enters tapped and untaps
   * only at our next turn whenever it's cracked, so cracking it sooner only
   * gives up blocking — and with the stack empty nothing threatens it. Once
   * `earlyMana` counted a land ahead of the curve, the search cracked
   * Sakura-Tribe Elder in its own main phase and in another player's upkeep
   * (`bot:diff`, 2026-10-12): its rollouts end with the turn, so the crack at
   * the end of the turn before ours is never seen. In our own turn a landfall
   * permanent of ours wants the land now, so then it's the search's call; so
   * is a spell on the stack (removal to answer) and a block (chump, then
   * sacrifice it before damage).
   */
  protected holdsCreatureFetch(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "activate-ability" || !this.isCreatureFetch(state, legal.source, legal.abilityIndex)) {
      return false;
    }
    if (state.zones.shared.stack.length > 0 || this.isEndOfTurnBeforeOurs(state)) return false;
    // Blocking, it chumps and goes before damage. Home while others fight, it
    // is a blocker still to come: Sakura-Tribe Elder went for its land in a
    // combat it had no part in, and The Pride of Hull Clade came the turn after
    // (a hunt game, a05 turn 25, 2026-12-24: 12 ± 5 points of win chance).
    if (state.turn.step === "declare-blockers" || state.turn.step === "combat-damage") {
      return (state.objects[legal.source]?.blocking ?? null) === null;
    }
    if (activePlayerOf(state) !== this.playerId) return true;
    return !state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      return object?.controller === this.playerId && isLandfallPermanent(this.registry, rulesTextName(object));
    });
  }

  /**
   * A land that taps for mana and can also sacrifice itself to fetch a land
   * onto the battlefield (Bountiful Landscape's "{T}, Sacrifice: search for
   * a basic …, put it onto the battlefield tapped"). Cracked any other time
   * it costs this turn's mana — its own, and the fetched land's if that
   * enters tapped — so it waits for the end step of the player before us
   * (`isEndOfTurnBeforeOurs`), when its mana would be gone anyway and the new
   * land untaps for our turn. A live capture (2026-10-06): a bot cracked it
   * in its own upkeep, the evaluation scoring the swap a shade above
   * passing, and its new land sat tapped all turn.
   */
  protected isManaLandFetch(state: GameState, source: ObjectId, abilityIndex: number): boolean {
    const object = state.objects[source];
    const def = textOf(this.registry, object);
    if (object?.zone !== "battlefield" || def === undefined || !def.types.includes("land")) return false;
    const abilities = def.activated ?? [];
    const ability = abilities[abilityIndex];
    if (ability === undefined || ability.cost.sacrifice !== "self" || ability.cost.mana !== null) return false;
    if (!abilities.some((a) => JSON.stringify(a.effect ?? null).includes('"add-mana"'))) return false;
    const effect = JSON.stringify(ability.effect ?? null);
    return effect.includes('"search-library"') && effect.includes('"destination":"battlefield"');
  }

  /**
   * A cost reducer among `offers` to cast before anything else: once it has
   * resolved (a creature type named as this bot would — Urza's Incubator),
   * a spell castable now is still castable, where casting that spell first
   * would leave the reducer uncastable — two spells this turn instead of one
   * (a live misplay, 2026-10-07: Miirym, Sentinel Wyrm cast with Incubator
   * in hand and seven lands, which pay for Incubator naming Dragon and then
   * Miirym at {2} less). Null when there's none.
   */
  protected reducerFirst<T extends Action>(view: ControllerView, offers: readonly T[]): T | null {
    for (const offer of offers) {
      if (offer.type !== "cast-spell" || offer.face !== undefined) continue;
      const name = view.state.objects[offer.card]?.cardName ?? "";
      if (!this.registry.has(name) || !reducesOwnSpells(this.registry.get(name))) continue;
      const others = offers.filter(
        (o): o is T & CastSpellAction => o.type === "cast-spell" && o.card !== offer.card,
      );
      if (others.length === 0) continue;
      const order = view.state.turnOrder.filter((p) => !view.state.players[p].hasLost);
      const from = order.indexOf(offer.player);
      let resolved: Action[] = [offer, ...[...order.slice(from), ...order.slice(0, from)].map((p) => passFor(p))];
      let after = view.legalActionsAfter?.(resolved);
      const choice = after?.find(
        (a): a is Extract<LegalAction, { kind: "choose-creature-type" }> => a.kind === "choose-creature-type",
      );
      if (choice !== undefined) {
        const creatureType = this.chooseCreatureType(view, choice.source, choice.options, choice.suggested);
        resolved = [...resolved, { type: "choose-creature-type", player: this.playerId, creatureType }];
        after = view.legalActionsAfter?.(resolved);
      }
      if (after === null || after === undefined) continue;
      const still = others.filter((o) => after.some((a) => a.kind === "cast-spell" && a.card === o.card));
      for (const other of still) {
        const reducerAfter = view.legalActionsAfter?.(other);
        if (reducerAfter === null || reducerAfter === undefined) continue;
        if (!reducerAfter.some((a) => a.kind === "cast-spell" && a.card === offer.card)) return offer;
      }
    }
    return null;
  }

  /** A mana land's fetch at its moment — see `isManaLandFetch`. */
  protected isManaLandFetchDue(state: GameState, source: ObjectId, abilityIndex: number): boolean {
    return (
      this.isManaLandFetch(state, source, abilityIndex) &&
      this.isEndOfTurnBeforeOurs(state) &&
      !this.abilityFindsNothing(state, source, abilityIndex)
    );
  }

  /** Whether `source`'s ability `abilityIndex` only searches our library, and
   * nothing it could find is left there (`findsNothing`). */
  private abilityFindsNothing(state: GameState, source: ObjectId, abilityIndex: number): boolean {
    return findsNothing(state, this.registry, this.playerId, textOf(this.registry, state.objects[source])?.activated[abilityIndex]?.effect);
  }

  /** A mana land's fetch at any other moment: held — see `isManaLandFetch`. */
  protected holdsManaLandFetch(state: GameState, legal: LegalAction): boolean {
    return (
      legal.kind === "activate-ability" &&
      this.isManaLandFetch(state, legal.source, legal.abilityIndex) &&
      !this.isEndOfTurnBeforeOurs(state)
    );
  }

  /**
   * Equipment that's already on one of this bot's creatures, unless the
   * creature it would move to ranks clearly above its host (`targetValue`,
   * by `REATTACH_MARGIN`): Lightning Greaves onto the six-drop just cast,
   * not back and forth. Moving it whenever it could, with Equip {0} free,
   * shuffled it between two creatures forever and the game never left that
   * main phase; the margin, and the host keeping the equipment's own boost
   * in its value, keep a move from ever undoing itself.
   */
  private isPointlessReattach(state: GameState, legal: ActivateAbilityLegal): boolean {
    if (!this.registry.has(legal.cardName)) return false;
    const ability = this.registry.get(legal.cardName).activated?.[legal.abilityIndex];
    if (ability?.effect?.kind !== "attach") return false;
    const on = state.objects[legal.source]?.attachedTo;
    if (on === null || on === undefined) return false;
    const options = (legal.targetOptions[0] ?? []).filter(
      (ref) => !(ref.kind === "object" && ref.object === on),
    );
    const best = rankTargets(state, this.registry, this.playerId, options, "help")[0];
    if (best === undefined) return true;
    const host = targetValue(state, this.registry, { kind: "object", object: on });
    return targetValue(state, this.registry, best) <= host + REATTACH_MARGIN;
  }

  private toActivateAbility(state: GameState, legal: ActivateAbilityLegal): Action {
    const player = this.playerId;
    const sac = legal.sacrifice;
    const targets = withMustTarget(
      legal,
      this.aimedTargets(
        state,
        legal.targetOptions,
        legal.targetSpecs,
        offerPolarities(this.registry, legal, polarityBias(state, this.playerId)),
        offerDamage(this.registry, legal, state, this.playerId),
        targetValue,
        offerMana(this.registry, legal),
      ),
      legal.targetOptions,
      legal.targetSpecs,
      stateTargetFacts(state, this.registry),
    );
    return {
      type: "activate-ability",
      player,
      source: legal.source,
      abilityIndex: legal.abilityIndex,
      targets,
      ...(sac !== undefined && sac.choices.length > 0
        ? { sacrifice: this.cheapestFodder(state, sac.choices, legal.source) }
        : {}),
      // X by what it does to this target and what it is paid in, where that can
      // be read (`bot/relevant-x.ts`). Else a "−X" loyalty ability keeps one
      // counter, so the planeswalker stays, and anything else takes the most.
      ...(legal.xCost !== undefined
        ? {
            xValue:
              relevantXs(state, this.registry, player, legal, targets)?.[0] ??
              (legal.loyalty === "-x" ? Math.max(legal.xCost.minX ?? 0, legal.xCost.maxX - 1) : legal.xCost.maxX),
          }
        : {}),
      ...(legal.modes !== undefined ? { modes: legal.modes } : {}),
      ...(legal.otherChooser !== undefined ? { otherChooser: legal.otherChooser } : {}),
      ...(legal.costOption !== undefined ? { costOption: legal.costOption } : {}),
      ...(legal.costCard !== undefined ? { costCard: legal.costCard.card } : {}),
      // The colour this offer is for ("one mana of any color" is an offer a
      // colour): left out, the engine made the first, and a Gemstone Mine
      // tapped by hand made white whatever was asked of it.
      ...(legal.manaColors !== undefined ? { manaColors: legal.manaColors } : {}),
    };
  }

  /**
   * An answer standing on the table, used: an activated ability of ours whose
   * damage kills a creature the active player has put down this turn, or
   * `null`. For a rollout's stand-in (`CombatRolloutController`), which
   * otherwise passes every priority window: with every other seat silent, a
   * creature cast under an untapped Siege-Gang Commander ("{1}{R}, Sacrifice
   * a Goblin: 2 damage to any target") lived through every rollout, and v2
   * recast a 2/1 commander into it for eleven mana, turn after turn, to be
   * shot each time by the seat that really held it (a random-deck game,
   * 2026-12-09, `docs/bot-misplays.md`).
   *
   * Narrow on purpose. Only with the stack empty on another player's turn,
   * only an ability with one target and a damage we can read
   * (`offerDamage`), only at a creature that came under the active player's
   * control this turn (`summoningSick`), and only where `activationWorth`'s
   * arithmetic says yes (a sacrificed Goblin for a creature, not for a
   * token). The board, the mana and the ability's text are all face up, so a
   * seat's search may count on it. What an opponent's hand would answer with
   * stays unread, and so does an ability that would be used on its
   * controller's own turn. `legalActions` is asked only once a permanent of
   * ours has such an ability, so a board without one pays a scan of it.
   */
  protected standingKill(view: ControllerView): Action | null {
    const state = view.state;
    const me = this.playerId;
    const active = activePlayerOf(state);
    if (active === me || state.zones.shared.stack.length > 0) return null;
    const battlefield = state.zones.shared.battlefield;
    const fresh = new Set<ObjectId>();
    let armed = false;
    for (const id of battlefield) {
      const object = state.objects[id];
      if (object === undefined) continue;
      if (object.controller === active && object.summoningSick) fresh.add(id);
      else if (object.controller === me && !armed) armed = hasDamageAbility(this.registry, rulesTextName(object));
    }
    if (!armed || fresh.size === 0) return null;
    let best: { readonly offer: ActivateAbilityLegal; readonly target: TargetRef; readonly value: number } | null = null;
    for (const offer of view.targetedActivations?.() ?? view.legalActions()) {
      if (offer.kind !== "activate-ability" || offer.manaAbility === true || offer.targetOptions.length !== 1) continue;
      if (offer.xCost !== undefined || offer.modes !== undefined) continue;
      const damage = offerDamage(this.registry, offer, state, me)[0];
      const polarity = offerPolarities(this.registry, offer, polarityBias(state, me))?.[0];
      if (damage === undefined || polarity !== "harm") continue;
      if ((this.activations.get(`${offer.source}:${offer.abilityIndex}`) ?? 0) >= this.activationsATurn) continue;
      for (const ref of offer.targetOptions[0]) {
        if (ref.kind !== "object" || !fresh.has(ref.object)) continue;
        const object = state.objects[ref.object];
        if (object === undefined || !damageLands(state, this.registry, ref, damage)) continue;
        if (!computeCharacteristics(state, this.registry, ref.object).types.includes("creature")) continue;
        const value = targetValue(state, this.registry, ref);
        const worth = (object.isToken ? KILL_WORTH / 2 : KILL_WORTH) - this.givenUpFor(state, offer, value);
        if (worth < 0) continue;
        if (best === null || value > best.value) best = { offer, target: ref, value };
      }
    }
    if (best === null) return null;
    const action = this.toActivateAbility(state, best.offer);
    if (action.type !== "activate-ability") return null;
    this.noteActivation(state.turn.number, best.offer.source, best.offer.abilityIndex);
    return { ...action, targets: [best.target] };
  }

  /**
   * What a sacrifice *cost* is paid with: the cheapest of `choices`
   * (`cheapestPermanents`) that isn't what the sacrifice is for — the
   * ability's own `source`, or a permanent that watches things die, be
   * sacrificed or leave (`watchesSacrifices`) — while any other choice
   * exists. Stats alone put Blood Artist (2) and Viscera Seer (3) under
   * Grizzly Bears (6), so the Seer was fed the Artist, then itself, with two
   * Bears beside them and every opponent at 2 (the bot audit's Q3,
   * 2026-11-10). An edict or an effect's sacrifice isn't asked this way:
   * there the watcher dying is no worse than anything else.
   */
  protected cheapestFodder(state: GameState, choices: readonly ObjectId[], source?: ObjectId): ObjectId | undefined {
    const plain = choices.filter((id) => id !== source && !this.watchesSacrifices(state, id));
    return this.cheapestPermanents(state, plain.length > 0 ? plain : choices, 1)[0];
  }

  /**
   * What the permanents an activation's cost sacrifices are worth to us, on
   * `effect-worth.ts`'s scale: a card (2), or more for one creature worth more
   * than what dies for it (`killed`, its `targetValue`). At a card whatever
   * went, Oracle of Mul Daya was fed to Goblin Bombardment for Norin the Wary
   * the turn it was cast, and a seat holding the Bombardment won 6% of its
   * games. Of several ("Sacrifice two other artifacts and/or creatures"), the
   * cheapest there are: a card each, a creature token half of one, a Food a
   * quarter. They were free, and Mondrak, Glory Dominus took two permanents
   * a turn for a counter it had (`bot:strength`, 2026-12-29). `x` is how many
   * an X of them comes to: read as none, Chatterfang, Squirrel General went to
   * his own ability for a creature as small as a Squirrel, five times in five
   * games (`bot:commanders`, 2026-12-30).
   */
  private sacrificedFor(state: GameState, legal: ActivateAbilityLegal, killed: number, x: number): number {
    if (legal.sacrifice !== undefined) {
      const fodder = this.cheapestFodder(state, legal.sacrifice.choices, legal.source);
      if (fodder === undefined || state.objects[fodder]?.isToken === true) return KILL_WORTH;
      const worth = targetValue(state, this.registry, { kind: "object", object: fodder });
      return KILL_WORTH * Math.max(1, worth / Math.max(A_CARD_OF_CREATURE, killed));
    }
    const ability = printedAbilityOf(this.registry, legal);
    let given = 0;
    const taken = new Set<ObjectId>();
    for (const { filter, count } of sacrificeCostParts(ability?.cost.sacrifice, x) ?? []) {
      const eligible = state.zones.shared.battlefield.filter(
        (id) =>
          !taken.has(id) &&
          state.objects[id]?.controller === this.playerId &&
          (ability?.otherOnly !== true || id !== legal.source) &&
          matchesFilter(state, this.registry, id, filter, { you: this.playerId, source: legal.source }),
      );
      for (const id of this.cheapestPermanents(state, eligible, count)) {
        taken.add(id);
        const token = state.objects[id]?.isToken === true;
        given += !token ? KILL_WORTH : computeCharacteristics(state, this.registry, id).types.includes("creature") ? KILL_WORTH / 2 : KILL_WORTH / 4;
      }
    }
    return given;
  }

  /** All an activation's cost gives up but mana and life: what it sacrifices
   * (`sacrificedFor`, `x` of them where the cost says X), discards and taps, a
   * card being {@link KILL_WORTH}. */
  private givenUpFor(state: GameState, legal: ActivateAbilityLegal, killed: number, x = 0): number {
    return this.sacrificedFor(state, legal, killed, x) + this.discardedFor(state, legal) + this.tappedFor(state, legal);
  }

  /** A cost's discards: a card each, a quarter of one for a land past the
   * seventh, which goes first (`chooseDiscards`). They were free, and Putrid
   * Imp threw a hand away for flying (`bot:strength`, 2026-12-30). */
  private discardedFor(state: GameState, legal: ActivateAbilityLegal): number {
    const cost = printedAbilityOf(this.registry, legal)?.cost.discard;
    if (cost === undefined) return 0;
    const count = cost.count === "x" ? (legal.xCost?.maxX ?? 1) : cost.count;
    const lands = (ids: readonly ObjectId[]): number => ids.filter((id) => isLandObject(state, this.registry, id)).length;
    const mine = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === this.playerId);
    const spare = cost.filter === undefined && lands(mine) >= LANDS_PLENTY ? Math.min(count, lands(state.zones.perPlayer[this.playerId].hand)) : 0;
    return (spare * KILL_WORTH) / 4 + (count - spare) * KILL_WORTH;
  }

  /**
   * The creatures a cost taps beside its source (Earthcraft, station, Tyvar,
   * the Pummeler): half a card for one that could still attack this turn, a
   * quarter for one that can only block, nothing in the end step before our
   * own turn. They were free, so two a turn went to a Spacecraft in the first
   * main phase and none attacked (`bot:strength`, 2026-12-30). A crew costs
   * the same unless the Vehicle does more than they would (`crewPays`). A
   * saddle's Mount is what they are tapped for.
   */
  private tappedFor(state: GameState, legal: ActivateAbilityLegal): number {
    // What waterbend taps where the mana falls short (rule 701.67a).
    const bent = legal.waterbend?.byX?.[legal.xCost?.maxX ?? 0]?.proof ?? legal.waterbend?.proof ?? [];
    if (legal.tapCost === undefined && bent.length === 0) return 0;
    if (legal.text.startsWith("Saddle ")) return 0;
    const me = this.playerId;
    const living = state.turnOrder.filter((p) => !state.players[p].hasLost);
    const active = activePlayerOf(state);
    if (state.turn.step === "end" && active === living[(living.indexOf(me) - 1 + living.length) % living.length]) return 0;
    const action = legal.tapCost === undefined ? undefined : this.toActivateAbility(state, legal);
    const tapped =
      legal.tapCost === undefined
        ? []
        : ((action?.type === "activate-ability" ? action.tap : undefined) ??
          defaultTapPicks(legal.tapCost, (id) => state.objects[id]?.summoningSick === true));
    if (legal.text.startsWith("Crew ") && this.crewPays(state, legal.source, tapped)) return 0;
    const toAttack = active === me && ATTACK_AHEAD.has(state.turn.step);
    return [...tapped, ...bent].reduce((given, id) => {
      if (!computeCharacteristics(state, this.registry, id).types.includes("creature")) return given;
      return given + (toAttack && state.objects[id]?.summoningSick !== true ? KILL_WORTH / 2 : KILL_WORTH / 4);
    }, 0);
  }

  /**
   * Whether the Vehicle `id`, crewed now by tapping `crew`, does more in this
   * turn's combat than they would. On our own turn it attacks a player and
   * lives (`wouldDieAttacking`), for more than those of them that could attack
   * as safely, and a point for each that stays home. On another player's it
   * blocks something that attacks us, which none of them could for nothing,
   * and lives, or takes what is worth more with it, or is needed to live. A
   * tapped one does neither, and one just cast can't attack: Peacewalker
   * Colossus was crewed 26 times on other players' turns in six games,
   * already tapped from its own attack, and blocked nothing (`bot:strength`,
   * 2026-12-30).
   */
  private crewPays(state: GameState, id: ObjectId, crew: readonly ObjectId[]): boolean {
    const vehicle = state.objects[id];
    if (vehicle === undefined || vehicle.tapped) return false;
    const me = this.playerId;
    const it = combatCreatures(state, this.registry, me, false, true, true, id).find((c) => c.id === id);
    if (it === undefined) return false;
    const active = activePlayerOf(state);
    if (active === me) {
      if (!ATTACK_AHEAD.has(state.turn.step)) return false;
      const others = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost && !playerProtectedFrom(state, p, me));
      const ready = (object: ObjectId, haste: boolean): boolean => haste || state.objects[object]?.summoningSick !== true;
      const attacks = (as: CombatCreature): boolean =>
        as.canAttack && ready(as.id, as.keywords.has("haste")) && others.some((p) => !this.wouldDieAttacking(state, as.id, p, as));
      if (!attacks(it)) return false;
      const team = this.combatants(state, me, "attacking");
      const instead = crew.map((member) => team.find((c) => c.id === member));
      return it.damage > instead.reduce((sum, c) => sum + (c !== undefined && attacks(c) ? c.damage : 1), 0);
    }
    if (active === undefined || state.turn.step !== "declare-attackers") return false;
    const coming = this.combatants(state, active, "attacking").filter((a) => this.attackCostsUs(state, a.id));
    const able = coming.filter((a) => !a.keywords.has("menace") && canBlock(it, a));
    if (able.length > 0 && this.attackComing(state) >= state.players[me].life) return true;
    const home = this.combatants(state, me, "blocking").filter((c) => crew.includes(c.id));
    return able.some((a) => {
      if (home.some((c) => canBlock(c, a) && !killsAlone(a, c))) return false;
      if (!killsAlone(a, it)) return true;
      return killsAlone(it, a) && blockWorth(state, this.registry, a.id) >= blockWorth(state, this.registry, id) + this.tradeMargin;
    });
  }

  /** Whether a permanent has a trigger on something else dying, being
   * sacrificed or leaving the battlefield: a payoff for a sacrifice, which
   * sacrificing it throws away. One that watches only itself (Doomed
   * Traveler) is the opposite, and isn't one. */
  protected watchesSacrifices(state: GameState, id: ObjectId): boolean {
    const object = state.objects[id];
    if (object === undefined) return false;
    const name = rulesTextName(object);
    if (!this.registry.has(name)) return false;
    return (this.registry.get(name).triggered ?? []).some((t) => {
      const trigger = t.trigger;
      if (trigger.on !== "dies" && trigger.on !== "sacrifice" && trigger.on !== "leaves-battlefield") return false;
      return trigger.who !== "self" && !(trigger.on === "sacrifice" && trigger.selfOnly === true);
    });
  }

  /**
   * Whether a card of ours on the battlefield brings itself back from the
   * graveyard: an ability that works there and puts the card onto the
   * battlefield or into hand (Reassembling Skeleton's {1}{B}, Bloodghast's
   * landfall), a card that may be cast from there (Gravecrawler), or persist
   * or undying with its counter still to come (rules 702.79a, 702.93a). What
   * a sacrifice gives up first: with Merciless Executioner's edict to answer,
   * a Sephiroth deck gave up its commander, and later a 3/2 token, with a
   * Reassembling Skeleton beside them (an EDHREC average deck, 2026-12-14).
   * Not a token, a commander (its owner chooses where it goes) or a card
   * someone else owns, which goes to their graveyard.
   */
  protected returnsFromGraveyard(state: GameState, id: ObjectId): boolean {
    const object = state.objects[id];
    if (object === undefined || object.isToken || object.isCommander === true || object.owner !== this.playerId) return false;
    const name = rulesTextName(object);
    if (!this.registry.has(name)) return false;
    const returns = returnOf(this.registry.get(name));
    if (returns === null) return false;
    const counters = object.counters as Readonly<Record<string, number | undefined>>;
    return returns.every((counter) => (counters[counter] ?? 0) === 0);
  }

  /**
   * `count` of `eligible` — this bot's own permanents — least valuable first
   * (`targetValue`), a token below the card it's worth the same as, and a
   * token stack as many times as it has tokens. What a sacrifice, an edict
   * or a cost gives up; v1 used to give up whatever was listed first, which
   * is the oldest permanent, or the last, which is the newest. Among the
   * lands, a tapped one goes before an untapped one, whatever each is worth:
   * its mana is spent for the turn (the user's rule, 2026-10-05 — Harrow,
   * Crop Rotation). The lands keep the places the ranking gave them, so a
   * choice that mixes in other permanents still gives up the cheapest.
   */
  protected cheapestPermanents(
    state: GameState,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[] {
    // What comes back from the graveyard is lent, not lost (`returnsFromGraveyard`).
    const worth = (id: ObjectId): number =>
      (targetValue(state, this.registry, { kind: "object", object: id }) - (state.objects[id]?.isToken === true ? 1 : 0)) *
      (this.returnsFromGraveyard(state, id) ? RETURNING_SHARE : 1);
    const isLand = (id: ObjectId): boolean => {
      const object = state.objects[id];
      return (
        object !== undefined &&
        this.registry.has(printedCardName(object)) &&
        this.registry.get(printedCardName(object)).types.includes("land")
      );
    };
    const ranked = eligible
      .map((id, index) => ({ id, index, worth: worth(id) }))
      .sort((a, b) => a.worth - b.worth || a.index - b.index)
      .map((entry) => entry.id);
    // Lands worth the same go the fewest colours first, and of those the
    // kind we have most of: listed first, Sunpetal Grove and Command Tower
    // went to Lotus Field with three basics beside them (random-deck games,
    // 2026-12-17).
    const colours = (id: ObjectId): number => cardManaColors(this.registry.get(printedCardName(state.objects[id]))).size;
    const named = (id: ObjectId): number =>
      eligible.filter((other) => printedCardName(state.objects[other]) === printedCardName(state.objects[id])).length;
    const lands = ranked
      .filter(isLand)
      .map((id, index) => ({ id, index }))
      .sort((a, b) => worth(a.id) - worth(b.id) || colours(a.id) - colours(b.id) || named(b.id) - named(a.id) || a.index - b.index)
      .map((entry) => entry.id);
    const tappedFirst = [
      ...lands.filter((id) => state.objects[id].tapped),
      ...lands.filter((id) => !state.objects[id].tapped),
    ];
    for (let i = 0, next = 0; i < ranked.length; i += 1) {
      if (isLand(ranked[i])) ranked[i] = tappedFirst[next++];
    }
    const picked: ObjectId[] = [];
    for (const id of ranked) {
      const copies = state.objects[id]?.stackCount ?? 1;
      for (let i = 0; i < copies && picked.length < count; i += 1) picked.push(id);
      if (picked.length >= count) break;
    }
    return picked;
  }

  /**
   * Whether `offer` only pumps, grants keywords or animates until end of
   * turn, at a moment when that can't matter — outside combat, outside my
   * own first main phase, with nothing on the stack to answer
   * (`temporaryEffectCanMatter`). Such an offer is left alone, by v1 and by
   * v2's search alike: its mana is better kept for a spell. A granted ability
   * or a modal or fused spell, whose effect isn't read here, is never left
   * out.
   */
  protected wastedNow(state: GameState, offer: LegalAction): boolean {
    const effect = this.offerEffect(offer);
    // Adapt on a creature that already has a +1/+1 counter does nothing
    // (rule 701.46a), unless it's to adapt this turn as though it had none
    // (Biomancer's Familiar). Rafiq's bot adapted Incubation Druid twice
    // that way, the second time tapping both its blockers for the mana, and
    // took 20 unblocked (kept game XTP2N-7, turn 21, 2026-12-07).
    if (effect?.kind === "adapt" && offer.kind === "activate-ability") {
      const source = state.objects[offer.source];
      if (
        source !== undefined &&
        (source.counters["+1/+1"] ?? 0) > 0 &&
        source.adaptAsThoughNoCountersTurn !== state.turn.number
      ) {
        return true;
      }
    }
    // A guard on our own life for the turn (Angel's Grace) waits for
    // something it would stop: an opponent's spell, an opponent's attack.
    if (onlyGuardsPlayerThisTurn(effect)) return !guardCanMatter(state, this.playerId);
    // And one of no use outside a combat, for a combat: Flurry of Wings' X is
    // the attacking creatures (kept game RRFT7-3 turn 31, 2026-12-06), and
    // Aetherize returned none (`combatOnly`).
    const waits = combatOnly(effect);
    if (waits !== null && !combatCanMatter(state, this.playerId, waits)) return true;
    if (this.waitsForBlocks(state, offer, effect)) return true;
    if (effect === undefined || !onlyUntilEndOfTurn(effect)) return false;
    if (!temporaryEffectCanMatter(state, this.playerId)) return true;
    // Nothing to answer on the stack but our own abilities that target
    // nothing and harm no creature: outside combat and our first main phase
    // the effect still ends unused. Kept game THRQJ-1 (2026-11-27): in the
    // last opponent's upkeep, Slicer's own "hand it over" trigger on the
    // stack, ten of Umezawa's Jitte's counters went on +2/+2 for the Slicer
    // that was then goaded into attacking us.
    if (this.onlyQuietOwnAbilitiesOnStack(state) && !temporaryEffectCanMatter(state, this.playerId, { ignoreStack: true })) {
      return true;
    }
    if (this.keywordsForNothing(state, offer, effect)) return true;
    // A pump of power and toughness alone, at instant speed, before blocks
    // are declared, with nothing on the stack to answer: made once the
    // blocks are known it does all it could now, and nothing is given away
    // first. With our own attack searched in the rollouts
    // (`rolloutAttacks`), Lathliss, Dragon Queen's "+1/+0 until end of
    // turn" went off in the first main phase for the attack it would show
    // (a decision diff, 2026-11-27). Not a half's or an Adventure's: kept for
    // the blocks, it goes with the card, cast meanwhile for its other text
    // (Rimrock Knight, Integrity // Intervention).
    if (
      BEFORE_BLOCKS.has(state.turn.step) &&
      onlyRaisesPowerToughness(effect, state.turn.step === "declare-attackers") &&
      this.instantSpeed(offer) &&
      !(offer.kind === "cast-spell" && offer.face !== undefined) &&
      (state.zones.shared.stack.length === 0 || this.onlyQuietOwnAbilitiesOnStack(state))
    ) {
      return true;
    }
    // A sacrifice for it is a card for a turn's effect: only with something
    // to answer — an opponent's spell or ability on the stack, or a combat
    // under way. In our own first main phase the effect "could matter" for
    // the attack to come, and Selfless Spirit was cast and sacrificed at
    // once for an indestructible nobody threatened (watched in a bot game,
    // 2026-11-14).
    // Anything on the stack counts, our own included: Yahenni sacrifices
    // into the wrath its controller just cast.
    if (offer.kind !== "activate-ability" || offer.sacrifice === undefined) return false;
    return state.zones.shared.stack.length === 0 && !SACRIFICE_STEPS.has(state.turn.step);
  }

  /**
   * Whether `offer` gives a permanent up for something that has no part in the
   * fight (life, cards) as attackers are declared, with nothing to answer: made
   * once the blocks are known it does all it could now. World Shaper attacked,
   * nine lands went to Zuran Orb for the block that would kill it and bring
   * them all back, and nobody blocked (The Necrobloom, 2026-12-31).
   */
  private waitsForBlocks(state: GameState, offer: LegalAction, effect: EffectSpec | null | undefined): boolean {
    if (state.turn.step !== "declare-attackers" || offer.kind !== "activate-ability" || effect === undefined || !this.instantSpeed(offer)) return false;
    const given = offer.sacrifice !== undefined || printedAbilityOf(this.registry, offer)?.cost.sacrifice === "self";
    if (!given || (state.zones.shared.stack.length > 0 && !this.onlyQuietOwnAbilitiesOnStack(state))) return false;
    return !hasPartInCombat(effect);
  }

  /** `offer` as v1 would have it where it guards our creatures for the turn
   * (`keptForDanger`): aimed at those in danger, or `null` with none there. And
   * an ability that untaps something is for what is tapped: Arbor Elf was
   * tapped for an untapped Forest at the start of each turn. */
  private guarding(state: GameState, offer: LegalAction): LegalAction | null {
    if (offer.kind !== "cast-spell" && offer.kind !== "activate-ability") return offer;
    // A sorcery, a loyalty ability and the like can't wait for a moment.
    if (!this.instantSpeed(offer)) return offer;
    const untaps = offer.kind === "activate-ability" ? this.offerEffect(offer) : undefined;
    if (untaps?.kind === "untap" && typeof untaps.target === "number") {
      const slot = untaps.target;
      const tapped = offer.targetOptions[slot]?.filter((ref) => ref.kind === "object" && state.objects[ref.object]?.tapped === true) ?? [];
      return tapped.length === 0 ? null : { ...offer, targetOptions: offer.targetOptions.map((options, i) => (i === slot ? tapped : options)) };
    }
    const gives = offer.kind === "activate-ability" && printedAbilityOf(this.registry, offer)?.cost.sacrifice === "self" ? offer.source : null;
    return keptForDanger(state, this.registry, this.playerId, offer, this.offerEffect(offer), gives);
  }

  /**
   * Whether `offer` only gives its own source keywords until end of turn
   * (`keywordsForSource`) that do nothing for it: ones it has, or is getting
   * from the same ability still on the stack; or evasion on our own turn for a
   * creature that can't attack in it. Mothdust Changeling, cast that turn,
   * tapped Slither Blade, Yuriko, the Tiger's Shadow and itself for flying
   * three times over, two of them attackers that would have hit (a game read
   * by eye, 2026-12-22): v1's attack in the rollouts left them home anyway, so
   * the taps scored as free. Only for mana, taps and life: a sacrifice or a
   * discard can be what the ability is activated for (Yahenni, Undying
   * Partisan beside a Blood Artist).
   */
  private keywordsForNothing(state: GameState, offer: LegalAction, effect: EffectSpec | null): boolean {
    if (offer.kind !== "activate-ability") return false;
    const given = keywordsForSource(effect);
    const source = state.objects[offer.source];
    if (given === null || source === undefined || source.zone !== "battlefield") return false;
    const cost = printedAbilityOf(this.registry, offer)?.cost;
    if (cost === undefined) return false;
    if (Object.entries(cost).some(([part, value]) => value !== undefined && value !== false && !PLAIN_COSTS.has(part))) return false;
    const has = new Set(computeCharacteristics(state, this.registry, offer.source).keywords);
    for (const id of state.zones.shared.stack) {
      const entry = state.objects[id];
      if (entry === undefined || entry.kind === "card" || entry.sourceObjectId !== offer.source) continue;
      for (const keyword of keywordsForSource(stackEffectOf(this.registry, entry)) ?? []) has.add(keyword);
    }
    if (given.every((keyword) => has.has(keyword))) return true;
    const me = this.playerId;
    if (activePlayerOf(state) !== me || source.attacking !== null) return false;
    if (!given.every((keyword) => ATTACK_EVASION.includes(keyword))) return false;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "begin-combat") return true;
    return !state.turnOrder.some(
      (p) => p !== me && !state.players[p].hasLost && whyCannotAttack(state, this.registry, me, offer.source, p) === null,
    );
  }

  /** Whether `offer` can be made whenever we have priority: an instant or a
   * flash card, or an activated ability not limited to sorcery speed. */
  private instantSpeed(offer: LegalAction): boolean {
    if (!("cardName" in offer) || !this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (offer.kind === "cast-spell") return def.types.includes("instant") || (def.keywords ?? []).includes("flash");
    if (offer.kind !== "activate-ability") return false;
    const ability = def.activated?.[offer.abilityIndex];
    return ability !== undefined && ability.sorcerySpeed !== true && ability.loyaltyCost === undefined;
  }

  /** Whether everything on the stack is an ability of ours that targets
   * nothing and whose effect harms no creature — nothing a pump, a keyword
   * or an animation could answer. A spell, an opponent's object, anything
   * targeted or unread counts as something to answer. */
  private onlyQuietOwnAbilitiesOnStack(state: GameState): boolean {
    const stack = state.zones.shared.stack;
    if (stack.length === 0) return false;
    return stack.every((id) => {
      const object = state.objects[id];
      if (object === undefined || object.kind === "card" || object.controller !== this.playerId) return false;
      if ((object.targets ?? []).some((t) => t !== null)) return false;
      const effect = stackEffectOf(this.registry, object);
      return effect !== undefined && !harmsCreatures(effect);
    });
  }

  /**
   * Whether `offer` is kept for an attack on us: a fog (`combatOnly`) until
   * one worth it is coming, its damage not yet dealt, or a sweep of the
   * attackers until there are some of an opponent's coming at us. `wastedNow`
   * leaves out the moments with no attacker at all; with one, v1 fogged an
   * attack on another player, our own, a single 3/3 at 40 life, and one whose
   * damage was already dealt, and rallied the creatures attacking us. v2
   * weighs all that when it has the time.
   */
  private waitsForAttackOnUs(state: GameState, offer: LegalAction): boolean {
    const effect = this.offerEffect(offer);
    const waits = combatOnly(effect);
    if (waits === null) return false;
    const toAttackers = waits === "attackers" ? doneToAttackers(effect) : null;
    // Counted, not touched (Flurry of Wings): whoever attacks.
    if (waits === "attackers" && toAttackers === null) return false;
    // For the attackers (Rally the Forces): an attack of ours.
    if (toAttackers === "for") return !this.attacking(state, (controller) => controller === this.playerId);
    const coming = this.attackComing(state);
    return coming === 0 || (waits !== "attackers" && coming * WORTH_A_FOG < (state.players[this.playerId]?.life ?? 0));
  }

  /** Whether a creature controlled by one `whose` takes is attacking, its
   * damage still to come. */
  private attacking(state: GameState, whose: (controller: PlayerId) => boolean): boolean {
    if (!BEFORE_DAMAGE.has(state.turn.step)) return false;
    return state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      return object !== undefined && (object.attacking ?? null) !== null && whose(object.controller);
    });
  }

  /** The damage creatures attacking us, a planeswalker of ours or a battle we
   * protect (rule 310.9d) are about to deal, unblocked; 0 outside a combat, and
   * once it has been dealt. */
  private attackComing(state: GameState): number {
    if (!BEFORE_DAMAGE.has(state.turn.step)) return 0;
    return state.zones.shared.battlefield.reduce((sum, id) => {
      const object = state.objects[id];
      if (object === undefined || object.controller === this.playerId || !this.attackCostsUs(state, id)) return sum;
      return sum + hitsFor(state, this.registry, id);
    }, 0);
  }

  /** Whether `id` is attacking us or a planeswalker of ours. Not a Siege of
   * ours: an opponent protects it (rule 310.9d), and its last counter gone is
   * our gain. */
  private attackCostsUs(state: GameState, id: ObjectId): boolean {
    const target = state.objects[id]?.attacking ?? null;
    if (target === null || defendingPlayerOf(state, target) !== this.playerId) return false;
    return target === this.playerId || state.objects[target as ObjectId]?.controller === this.playerId;
  }

  /**
   * Whether casting `offer` now would do nothing at all, read off its
   * definition: a permanent that enters only by discarding a card of a kind
   * we hold none of (Mox Diamond's land: without one it goes straight to the
   * graveyard), or a spell that chooses a player who did something this turn
   * when no player has (Backdraft's "a player who cast one or more sorcery
   * spells this turn"), or a tutor whose own random discard can only take the
   * card it found (Gamble with an empty hand), or one with no card in our
   * library it could find (`findsNothing`). The first of them were found by
   * `bot:flags` in the kept games (2026-11-26): v1 cast them, and the card was
   * gone for nothing.
   */
  protected doesNothingNow(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || offer.castModal !== undefined || offer.face !== undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    const me = this.playerId;
    // "Choose new targets for target spell or ability" with nothing on the
    // stack that has a target (Deflecting Swat at a creature spell, a live
    // game, 2026-11-26).
    const slot = this.retargetSlot(offer.cardName);
    if (slot !== null) {
      const options = offer.targetOptions[slot] ?? [];
      if (!options.some((ref) => this.hasTargets(state, ref))) return true;
    }
    for (const ability of def.static) {
      const replacement = ability.replacement as
        | { readonly event?: string; readonly instead?: { readonly discard?: { readonly filter?: CardFilter } } }
        | undefined;
      if (ability.affects.scope !== "self" || replacement?.event !== "enters-battlefield") continue;
      const discard = replacement.instead?.discard;
      if (discard === undefined) continue;
      const hand = state.zones.perPlayer[me]?.hand ?? [];
      const fodder = hand.filter(
        (id) => id !== offer.card && (discard.filter === undefined || matchesFilter(state, this.registry, id, discard.filter, { you: me })),
      );
      if (fodder.length === 0) return true;
    }
    const effect = def.effect;
    const card = state.objects[offer.card];
    // A tutor for what isn't in our library: Mausoleum Secrets with no
    // creature card in our graveyard, Rampant Growth with no basic land left.
    if (findsNothing(state, this.registry, me, effect)) return true;
    // A tutor to hand followed by a random discard, with no other card in
    // hand: the discard can only take the card just found (Gamble, cast with
    // an empty hand in a live game, 2026-11-26).
    if (effect?.kind === "sequence") {
      const [first, second] = effect.effects;
      const tutors = first?.kind === "search-library" && first.destination === "hand";
      const randomDiscard = second?.kind === "discard" && second.random === true && (second.target === "you" || second.target === undefined);
      if (tutors && randomDiscard) {
        const others = (state.zones.perPlayer[me]?.hand ?? []).filter((id) => id !== offer.card);
        if (others.length === 0) return true;
      }
    }
    if (effect?.kind === "choose-opponent" && card !== undefined) {
      const whoIf = effect.whoIf;
      if (whoIf?.kind === "of-player" && whoIf.player === "that-player") {
        // "A player who …": does an opponent fit it now? Only an opponent,
        // even where any player may be chosen: Backdraft at the one player
        // who cast a sorcery, ourselves, is damage to us.
        const anyone: StaticCondition = { ...whoIf, player: "an-opponent" };
        if (!staticConditionMet(state, this.registry, card, anyone)) return true;
      }
    }
    return false;
  }

  /** The target slot a spell's "change the targets of target spell or
   * ability" names (Deflecting Swat, Redirect), or null. */
  private retargetSlot(name: string): number | null {
    if (!this.registry.has(name)) return null;
    const effect = this.registry.get(name).effect;
    return effect?.kind === "change-targets" && typeof effect.target === "number" ? effect.target : null;
  }

  /** Whether a stack object a target names has any target of its own. */
  private hasTargets(state: GameState, ref: TargetRef): boolean {
    if (ref.kind !== "object") return false;
    return (state.objects[ref.object]?.targets ?? []).some((t) => t !== undefined && t !== null);
  }

  /** `legal` with a retargeting spell's slot cut to the spells and abilities
   * that have targets to change, when any do: aimed at one with none, it
   * does nothing. */
  private retargetableOnly(state: GameState, legal: CastSpellLegal): CastSpellLegal {
    const slot = this.retargetSlot(legal.cardName);
    if (slot === null || legal.targetOptions[slot] === undefined) return legal;
    const kept = legal.targetOptions[slot].filter((ref) => this.hasTargets(state, ref));
    if (kept.length === 0 || kept.length === legal.targetOptions[slot].length) return legal;
    return { ...legal, targetOptions: legal.targetOptions.map((options, i) => (i === slot ? kept : options)) };
  }

  /**
   * Whether casting `offer` would take the last cards off our own library
   * (rule 104.3c: the next draw loses the game): what the spell itself makes
   * us draw and mill, a permanent's own "when this enters", and, for a spell
   * that returns our whole graveyard (Living Death), every returning
   * creature's. Read off the definitions (`forcedLibraryLoss`), and only
   * asked with the library already inside the reserve. v2's search sees the
   * loss in a rollout; this is for v1, and for the cast v2 plays unscored
   * when its clock runs out (`unscoredCast`): Teval's bot cast Living Death
   * onto three cards with Stitcher's Supplier and Uro in its graveyard, and
   * lost the game it was winning (a live game, 2026-11-21).
   */
  protected runsLibraryOut(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || offer.castModal !== undefined || !this.registry.has(offer.cardName)) return false;
    const zones = state.zones.perPlayer[this.playerId];
    // What the stack as it stands leaves of it: a free cast offered while
    // the triggers of the casts before it wait to resolve (Kellan, the Kid's,
    // under Jodah's) is asked with their draws still to come.
    const library = (zones?.library.length ?? 0) - this.drawsOnStack(state);
    if (zones === undefined) return false;
    const def = this.registry.get(offer.cardName);
    // Five cards kept of any library, for a win v1 has no plan for (Doomsday).
    if (exilesTheRest(def.effect)) return true;
    if (library > LIBRARY_RUNS_OUT_AT) return false;
    const permanent = !def.types.includes("instant") && !def.types.includes("sorcery");
    const effects = offerTexts(this.registry, offer).map((text) => text.effect);
    const asCast = this.drawnAsCast(state, offer.card);
    let loss = forcedLibraryLoss(effects) + (permanent ? entersLibraryLoss(def) : 0) + asCast;
    if (effects.some(returnsWholeGraveyard)) {
      for (const id of zones.graveyard) {
        const card = state.objects[id];
        if (card === undefined || !this.registry.has(card.cardName)) continue;
        const returning = this.registry.get(card.cardName);
        if (returning.types.includes("creature")) loss += entersLibraryLoss(returning);
      }
    }
    // A permanent of ours that draws for every spell stops a few cards sooner:
    // under The Endstone a hand of forty went on being cast to an empty
    // library (kept game DF6RY-1 turn 55, 2026-12-28).
    return loss > 0 && loss >= library - (asCast > 0 ? LIBRARY_KEPT_CASTING : 0);
  }

  /**
   * Whether the cards casting `offer` draws us cost more life than they are
   * worth, with an opponent's Sheoldred, the Apocalypse or the like out
   * (`drawToll`): all we have, or, for an instant or sorcery, more than its
   * cards come to beside the one it is (`costWorth`, dearer below 15 life).
   * For v1 and for the casts made with the clock out; v2's search sees the
   * loss.
   */
  protected drawsTooDear(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || offer.castModal !== undefined || !this.registry.has(offer.cardName)) return false;
    const toll = drawToll(state, this.registry, this.playerId);
    if (toll === 0) return false;
    const def = this.registry.get(offer.cardName);
    const spell = def.types.includes("instant") || def.types.includes("sorcery");
    const effects = offerTexts(this.registry, offer).map((text) => text.effect);
    const drawn = forcedLibraryLoss(effects, true) + (spell ? 0 : entersLibraryLoss(def, true)) + this.drawnAsCast(state, offer.card, true);
    if (drawn === 0) return false;
    const life = toll * drawn;
    if (life >= (state.players[this.playerId]?.life ?? 0)) return true;
    return spell && 2 * (drawn - 1) + costWorth(state, this.playerId, { life }) < 0;
  }

  /** The cards the spells and abilities of ours already on the stack will
   * take off our library as they resolve (`forcedLibraryLoss`; a permanent
   * spell's own "when this enters" too). */
  private drawsOnStack(state: GameState): number {
    return pendingLibraryLoss(state, this.registry, this.playerId);
  }

  /**
   * Whether a permanent we may put onto the battlefield from our hand, or
   * not (Kodama of the East Tree, Elvish Piper), would come in on a library
   * already inside its reserve by what the stack is taking of it
   * (`drawsOnStack`), with a permanent of ours out that draws as others
   * enter. Whether it draws for this one isn't asked: under Bello, Bard of
   * the Brambles an Aura-less enchantment in hand is a 4/4 creature once it
   * is down, which Garruk's Uprising and Guardian Project both answer.
   */
  private entryRunsLibraryOut(state: GameState, cards: readonly ObjectId[]): boolean {
    const me = this.playerId;
    const zones = state.zones.perPlayer[me];
    if (zones === undefined || cards.some((id) => !zones.hand.includes(id))) return false;
    if (zones.library.length - this.drawsOnStack(state) > LIBRARY_RUNS_OUT_AT) return false;
    return state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      if (object === undefined || object.controller !== me) return false;
      const name = rulesTextName(object);
      if (!this.registry.has(name)) return false;
      return (this.registry.get(name).triggered ?? []).some((ability) => {
        const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
        return trigger.on === "enters-battlefield" && trigger.who !== "self" && forcedLibraryLoss(ability.effect) > 0;
      });
    });
  }

  /**
   * The cards our own permanents make us draw or mill as `card` is cast:
   * "whenever you cast a historic spell, draw a card" (Jhoira, Weatherlight
   * Captain), "whenever you play a legendary land or cast a legendary spell,
   * you draw a card and you lose 1 life" (Shanid, Sleepers' Scourge). Only
   * what is forced (`forcedLibraryLoss`): a "may" is turned down inside the
   * library's reserve already. A Jodah, the Unifier deck with both out and
   * the clock spent cast some thirty legends in one main phase, its own and
   * the ones Jodah found, drew its sixty cards and lost to the next draw
   * with lethal on the board (an EDHREC Bracket 1 average, 2026-12-19).
   */
  private drawnAsCast(state: GameState, card: ObjectId, drawsOnly = false): number {
    const me = this.playerId;
    let loss = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller !== me) continue;
      const name = rulesTextName(object);
      if (!this.registry.has(name)) continue;
      for (const ability of this.registry.get(name).triggered ?? []) {
        const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown; readonly filter?: CardFilter };
        if ((trigger.on !== "cast-spell" && trigger.on !== "plays-card") || trigger.who !== "you") continue;
        if (trigger.filter !== undefined && !matchesFilter(state, this.registry, card, trigger.filter, { you: me })) continue;
        loss += forcedLibraryLoss(ability.effect, drawsOnly) * (object.stackCount ?? 1);
      }
    }
    return loss;
  }

  /**
   * Whether `offer` casts a creature that counters a spell as it enters
   * (`entersToCounter` — Transcendent Dragon, Mystic Snake) with no
   * opponent's spell on the stack: its trigger would have nothing to aim at
   * but our own spell, and the card is worth holding as an answer. v1 and
   * v2's search alike leave it in hand until an opponent casts something.
   */
  protected holdsForASpell(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || !this.registry.has(offer.cardName)) return false;
    if (!entersToCounter(this.registry.get(offer.cardName)) || this.neverOnTheirTurn(state, offer)) return false;
    // Held for a spell to counter until the end of the turn before ours, then
    // cast for its body: the mana goes unused otherwise, and a bot that taps
    // out on its own turn never has it open when the spell comes — the
    // autopsy found Transcendent Dragon in hand 40 turn starts, never cast.
    if (this.isEndOfTurnBeforeOurs(state)) return false;
    return !state.zones.shared.stack.some((id) => {
      const object = state.objects[id];
      return object !== undefined && object.kind === "card" && object.controller !== this.playerId;
    });
  }

  /**
   * Whether `action` casts a removal instant that compensates its target's
   * controller with a token (`compensatesTarget`) at a creature or permanent
   * of an opponent whose turn it isn't: held for that player's turn, when the
   * token arrives too late to attack.
   */
  protected holdsCompensationFor(state: GameState, action: Action): boolean {
    if (action.type !== "cast-spell") return false;
    const name = state.objects[action.card]?.cardName ?? "";
    if (!compensatesTarget(this.registry, name) || this.neverOnTheirTurn(state, action)) return false;
    const active = activePlayerOf(state);
    return (action.targets ?? []).some((target) => {
      if (target?.kind !== "object") return false;
      const controller = state.objects[target.object]?.controller;
      return controller !== undefined && controller !== this.playerId && controller !== active;
    });
  }

  /**
   * Whether the turn such a removal waits for (`holdsCompensationFor`) is
   * still to come before our own: it is another player's turn, and the
   * target's controller plays between it and ours. A target worth more than
   * any of the player's whose turn it is, then, is worth waiting for: each
   * opponent's turn was asked about that player's permanents alone, so Beast
   * Within went at the first of them with anything to hit, a copy of Xyris,
   * the Writhing Storm, two turns before the Sheoldred, the Apocalypse that
   * shut the deck down (a game read by eye, 2026-12-22).
   */
  protected compensatesLater(state: GameState, action: Action): boolean {
    const active = activePlayerOf(state);
    if (action.type !== "cast-spell" || active === this.playerId) return false;
    const living = state.turnOrder.filter((p) => !state.players[p].hasLost);
    const turnsTo = (p: PlayerId): number => (living.indexOf(p) - living.indexOf(active) + living.length) % living.length;
    return (action.targets ?? []).some((target) => {
      const controller = target?.kind === "object" ? state.objects[target.object]?.controller : undefined;
      return controller !== undefined && turnsTo(controller) > 0 && turnsTo(controller) < turnsTo(this.playerId);
    });
  }

  /**
   * What a cast could resolve as, for the wipe rules (`cast-text.ts`): one
   * whose modes are chosen as it's cast (Austere Command, Crux of Fate), each
   * mode apart, the offer not saying which will be chosen. A rule holds the
   * cast only when every one of these that sweeps would take ours: Crux of
   * Fate held for our Dragon's attack would be cast at the non-Dragons all
   * the same. None of a fused spell, whose halves aren't a choice: Gallifrey
   * Falls takes our creatures, and No More phases them out of its way.
   */
  protected wipeEffectsOf(offer: LegalAction): readonly EffectSpec[] {
    if (offer.kind !== "cast-spell") return [];
    const effects = offer.castModal !== undefined ? offerTexts(this.registry, offer).map((text) => text.effect) : [this.offerEffect(offer)];
    return effects.filter((effect) => effect !== null && effect !== undefined);
  }

  /** What a permanent cast by `offer` does as it enters, for the one wipe rule
   * that asks when and not whether: Wakening Sun's Avatar, cast before combat,
   * took our own flier that was the kill (a hunt game, r04 turn 34,
   * 2026-12-24). */
  private entersWith(offer: LegalAction): readonly EffectSpec[] {
    if (offer.kind !== "cast-spell" || !this.registry.has(offer.cardName)) return [];
    return this.registry
      .get(offer.cardName)
      .triggered.flatMap((t) => (t.trigger.on === "enters-battlefield" && t.trigger.who === "self" && t.effect !== null ? [t.effect] : []));
  }

  /** Whether `takes` holds of every alternative `wipeEffectsOf` gives that
   * sweeps at all, and there is one. */
  private everySweepingWay(offer: LegalAction, takes: (effect: EffectSpec) => boolean, more: readonly EffectSpec[] = []): boolean {
    const ways = [...this.wipeEffectsOf(offer), ...more].filter((effect) => sweepsOf(effect).length > 0);
    return ways.length > 0 && ways.every(takes);
  }

  /**
   * Whether `offer` is a board wipe to save for after combat: our own first
   * main phase, nothing on the stack, and among what it would take is a
   * creature of ours that could attack this turn. Cast now, that creature's
   * attack is lost; cast in the second main phase, it gets its attack in and
   * the wipe does the same afterwards. A one-sided wipe ("creatures you
   * don't control"), or one our attackers survive, is left alone: clearing
   * blockers first is the point of it. The search can't see this — its
   * rollouts never cast the held wipe later in the turn. `x` is the X the
   * cast names: Earthquake for two clears the Bears and not our Craw Wurms.
   * An ability is a wipe as well: Elspeth, Sun's Champion took our own
   * Colossal Dreadmaw before it had attacked (a probe, 2026-12-28).
   */
  protected holdsWipeForCombat(state: GameState, offer: LegalAction, x?: number): boolean {
    const made =
      offer.kind === "activate-ability"
        ? (textOf(this.registry, state.objects[offer.source])?.activated[offer.abilityIndex]?.effect ?? null)
        : null;
    if (offer.kind !== "cast-spell" && made === null) return false;
    if (state.zones.shared.stack.length > 0) return false;
    if (state.turn.step !== "precombat-main" || activePlayerOf(state) !== this.playerId) return false;
    const me = this.playerId;
    const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost);
    return this.everySweepingWay(
      offer,
      (effect) =>
        this.sweepTakesOurs(state, effect, (id) => opponents.some((p) => whyCannotAttack(state, this.registry, me, id, p) === null), x),
      made === null ? this.entersWith(offer) : [made],
    );
  }

  /**
   * Whether `offer` casts a Ninja that this turn's combat can bring in for
   * less, and attacking (ninjutsu, rule 702.49a): our own first main phase, a
   * cheap creature of ours that can attack a player with nobody to block it,
   * and the mana for the ability. After combat it is cast as anything is. The
   * rollouts never activate ninjutsu, so the cast stood against nothing:
   * Yuriko was cast for three beside an unblocked one-drop in each of four
   * turns, a turn late to connect and two mana dearer every time she died (a
   * game read by eye, 2026-12-22).
   */
  protected holdsNinjaForCombat(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || !this.registry.has(offer.cardName)) return false;
    if (state.turn.step !== "precombat-main" || state.zones.shared.stack.length > 0 || activePlayerOf(state) !== this.playerId) return false;
    const ability = this.registry.get(offer.cardName).activated.find((a) => a.ninjutsu === true);
    if (ability === undefined) return false;
    const me = this.playerId;
    if (manaValue(parseManaCost(ability.cost.mana)) > manaPayableNow(state, this.registry, me)) return false;
    const returnable = combatCreatures(state, this.registry, me, true, true, true).filter((c) => {
      const object = state.objects[c.id];
      if (object === undefined || object.isToken === true || object.isCommander === true) return false;
      return c.canAttack && this.manaValueOf(printedCardName(object)) <= NINJA_RETURNS;
    });
    if (returnable.length === 0) return false;
    return state.turnOrder.some((p) => {
      if (p === me || state.players[p].hasLost) return false;
      const blockers = combatCreatures(state, this.registry, p, true, false, true);
      return returnable.some(
        (c) => whyCannotAttack(state, this.registry, me, c.id, p) === null && !blockers.some((b) => canBlock(b, asAttacker(c))),
      );
    });
  }

  /**
   * Whether `offer` casts mass land destruction (Armageddon, Ravages of War:
   * a `destroy-all` of lands) that takes our own lands with nothing on our
   * battlefield to win the game it leaves: our creatures hitting for less
   * than {@link LAND_WIPE_POWER} together, or no more than some opponent's.
   * One our lands survive (Avacyn's indestructible) is never held.
   *
   * The evaluation is "mine less theirs", and three opponents losing their
   * lands outweighs one of us losing ours, so the search cast it whenever
   * it could: Giada's bot on its fourth turn with no creature out and a hand
   * of four- to seven-drops, which left it and a 26-land Elf deck on one
   * land to the end of the game (a watched game, 2026-11-24); with one 2/2
   * against three Craw Wurms the same. What decides the spell is who is
   * ahead once nobody can cast anything, which no rollout to the end of the
   * turn shows.
   */
  protected holdsLandWipe(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell") return false;
    const me = this.playerId;
    const isLand = (id: ObjectId): boolean => computeCharacteristics(state, this.registry, id).types.includes("land");
    const takesOurLands = (effect: EffectSpec): boolean =>
      sweepsOf(effect).some(
        (sweep) =>
          sweep.kind === "destroy-all" && (sweep.filter.type === "land" || (sweep.filter.types ?? []).includes("land")),
      ) && this.sweepTakesOurs(state, effect, isLand);
    if (!this.everySweepingWay(offer, takesOurLands)) return false;
    const power = (player: PlayerId): number => {
      let total = 0;
      for (const id of state.zones.shared.battlefield) {
        if (state.objects[id]?.controller === player) total += hitsFor(state, this.registry, id);
      }
      return total;
    };
    const ours = power(me);
    if (ours < LAND_WIPE_POWER) return true;
    return state.turnOrder.some((p) => p !== me && !state.players[p].hasLost && power(p) >= ours);
  }

  /**
   * Whether the spell on top of the stack is our own board wipe, about to
   * take a creature of ours — a window worth searching even though we just
   * cast it (`EvalBotController.holdPass`), since the creature may have a
   * way out: Yahenni, Undying Partisan sacrificing another creature to turn
   * indestructible.
   */
  protected ownWipeOnStack(state: GameState): boolean {
    const stack = state.zones.shared.stack;
    const top = state.objects[stack[stack.length - 1]];
    if (top === undefined || top.kind !== "card" || top.controller !== this.playerId) return false;
    return this.sweepTakesOurs(state, stackEffectOf(this.registry, top), () => true);
  }

  /**
   * A "dies" or "leaves the battlefield" payoff to cast before `wipe`, a
   * board wipe that takes creatures of ours: a permanent spell among
   * `offers` with such a trigger whose filter matches one of them, after
   * which — resolved, every player passing once — the wipe is still on
   * offer. Cast first, it sees them go: Colfenor's Urn exiling the Walls a
   * Citywide Bust destroys, to bring them back at the end step (a capture,
   * 2026-10-04, HB5MR turn 22: bob cast the Bust with the Urn in hand). The
   * search's rollouts pass our seat, so "the Urn, then the Bust" is never a
   * line it sees. Null when there's none.
   */
  protected payoffBeforeWipe<T extends Action>(view: ControllerView, wipe: Action, offers: readonly T[]): T | null {
    if (wipe.type !== "cast-spell") return null;
    const state = view.state;
    const me = this.playerId;
    const texts = actionTexts(state, this.registry, wipe);
    const ours = state.zones.shared.battlefield.filter(
      (id) =>
        state.objects[id]?.controller === me &&
        computeCharacteristics(state, this.registry, id).types.includes("creature"),
    );
    const taken = ours.filter((id) => texts.some(({ effect }) => this.sweepTakesOurs(state, effect, (each) => each === id)));
    if (taken.length === 0) return null;
    const order = state.turnOrder.filter((p) => !state.players[p].hasLost);
    const from = order.indexOf(me);
    const passes = [...order.slice(from), ...order.slice(0, from)].map((p) => passFor(p));
    for (const offer of offers) {
      if (offer.type !== "cast-spell" || offer.face !== undefined || offer.card === wipe.card) continue;
      const name = state.objects[offer.card]?.cardName ?? "";
      if (!this.registry.has(name)) continue;
      const def = this.registry.get(name);
      if (def.types.includes("instant") || def.types.includes("sorcery")) continue;
      const sees = def.triggered.some((ability) => {
        const trigger = ability.trigger as { readonly on?: unknown; readonly filter?: CardFilter };
        if (trigger.on !== "dies" && trigger.on !== "leaves-battlefield") return false;
        const filter = trigger.filter;
        return taken.some((id) => filter === undefined || matchesFilter(state, this.registry, id, filter, { you: me }));
      });
      if (!sees) continue;
      const after = view.legalActionsAfter?.([offer, ...passes]);
      if (after?.some((a) => a.kind === "cast-spell" && a.card === wipe.card)) return offer;
    }
    return null;
  }

  /** Whether `effect` sweeps away a creature of ours that `counts`. */
  protected sweepTakesOurs(
    state: GameState,
    effect: EffectSpec | null | undefined,
    counts: (id: ObjectId) => boolean,
    /** The X it is cast for, when that is known. */
    x?: number,
  ): boolean {
    const sweeps = sweepsOf(effect);
    if (sweeps.length === 0) return false;
    const me = this.playerId;
    const dealer = this.ourBiggest(state);
    return state.zones.shared.battlefield.some(
      (id) => state.objects[id]?.controller === me && counts(id) && this.sweptAway(state, sweeps, id, x, dealer),
    );
  }

  /**
   * Our most powerful creature, taken to deal an "each *other* creature"
   * sweep's damage when a creature the spell targets deals it (Chandra's
   * Ignition: `exceptSource` with `from: n`): that creature is spared, and
   * deals damage equal to its power. Only the offer is known, not the
   * target, so it's taken to be the one the spell is cast for. Read as
   * taking that creature too, the wipe was held for after combat and its
   * mana spent on pumps (capture 9M59N t17).
   */
  private ourBiggest(state: GameState): ObjectId | undefined {
    let best: ObjectId | undefined;
    let most = -Infinity;
    for (const id of state.zones.shared.battlefield) {
      if (state.objects[id]?.controller !== this.playerId) continue;
      const c = computeCharacteristics(state, this.registry, id);
      if (c.types.includes("creature") && c.power > most) {
        best = id;
        most = c.power;
      }
    }
    return best;
  }

  /**
   * Whether `sweeps` take the creature `id`, whoever controls it: what
   * `sweepTakesOurs` asks of each of ours, and `holdsWipeForMore` of every
   * creature at the table. `dealer` is the creature of ours taken to deal an
   * "each other creature" sweep's damage (Chandra's Ignition), spared by it.
   */
  private sweptAway(
    state: GameState,
    sweeps: readonly Sweep[],
    id: ObjectId,
    x: number | undefined,
    dealer: ObjectId | undefined,
    /** Read as though the creature were attacking: what an attack-only
     * sweep (Settle the Wreckage) would take of the attack to come. */
    asIfAttacking = false,
  ): boolean {
    const me = this.playerId;
    const controller = state.objects[id]?.controller;
    const ours = controller === me;
    const c = computeCharacteristics(state, this.registry, id);
    const dealtByTarget = (sweep: Sweep): boolean =>
      sweep.kind === "damage-all" && sweep.exceptSource === true && typeof sweep.from === "number";
    return sweeps.some((sweep) => {
      if (dealtByTarget(sweep) && id === dealer) return false;
      const filter = asIfAttacking && sweep.filter.attacking !== undefined ? { ...sweep.filter, attacking: undefined } : sweep.filter;
      // "Each creature that player controls" (Flame Wave): aimed at an
      // opponent, none of ours. Held for after combat it was a kill missed.
      // Another player's is read as aimed at them, the filter's "you" theirs.
      // An X in the filter is the X named (Void's "mana value equal to that
      // number"), and 0 with none.
      const named = x === undefined ? {} : { x };
      if ("controlledByTarget" in sweep && sweep.controlledByTarget !== undefined) {
        if (ours || controller === undefined) return false;
        if (!matchesFilter(state, this.registry, id, filter, { you: controller, ...named })) return false;
      } else if (!matchesFilter(state, this.registry, id, filter, { you: me, ...named })) return false;
      if (sweep.kind === "destroy-all") return !c.keywords.has("indestructible");
      if (sweep.kind === "damage-all") {
        if (sweep.whose !== undefined && sweep.whose !== "each-player" && (ours || sweep.whose !== "each-opponent")) {
          return false;
        }
        const amount =
          typeof sweep.amount === "number"
            ? sweep.amount
            : sweep.amount === "x" && x !== undefined
            ? x
            : dealtByTarget(sweep) && dealer !== undefined && typeof sweep.amount === "object" && "powerOf" in sweep.amount
              ? computeCharacteristics(state, this.registry, dealer).power
              : undefined;
        // One not known is taken to reach whatever damage can kill.
        const needed = damageToKill(state, this.registry, id, { combat: false });
        return needed !== Infinity && (amount === undefined || amount >= needed);
      }
      // A sacrifice is made by the players it names: ours only where it
      // names each player, and indestructible saves nothing (rule 701.21a).
      if (sweep.kind === "sacrifice-all" || sweep.kind === "sacrifice") {
        return sweep.who === "each-player" || (!ours && sweep.who === "each-opponent");
      }
      // Shrunk to toughness 0, or below the damage already marked (rules
      // 704.5f, 704.5g); indestructible saves nothing from the first. An
      // X not yet chosen is taken to reach.
      if (sweep.kind === "modify-pt-all" || sweep.kind === "add-counter-all") {
        const shrink =
          sweep.kind === "modify-pt-all" ? knownAmount(sweep.toughness, x) : knownAmount(sweep.amount, x);
        if (shrink === undefined) return true;
        const by = sweep.kind === "modify-pt-all" ? -shrink : shrink;
        return by >= c.toughness - (state.objects[id]?.damageMarked ?? 0);
      }
      return true;
    });
  }

  /**
   * Whether `offer` is a board wipe to keep for when the table has put more
   * into it. One that takes every player's creatures by its wording
   * (`takesEveryones`), cast in our own main phase, is held while what it
   * would take from the opponents is no danger to us yet: their creatures it
   * takes hit for less together (`hitsFor`) than a quarter of our life against
   * one opponent, half in a game of four ({@link WIPE_DANGER}), and it takes
   * more of our own creatures' power than it spares, or spares none. One
   * that leaves us more than it takes from us is one-sided on this board
   * (Crux of Fate's non-Dragons beside our Dragon, Anger of the Gods
   * beside our Craw Wurm, Chandra's Ignition): the user's "non-uniform
   * wipes notwithstanding". The user,
   * 2026-12-20: "people usually use wipes when they are very behind on board
   * or need a clear board to start their win". The search casts a wipe
   * whenever the board it leaves scores above passing, and nothing prices
   * one kept: Zur at 38 life, under no pressure, cast Toxic Deluge into six
   * creatures with 16 power between them, and over eight deals played to the
   * end won three games where keeping it won eight (`bot:judge --deals`,
   * seed 1 of Limit Break, Edgar Markov, The Ur-Dragon and Zur, turn 20). A
   * wipe that makes or brings back creatures as well (Martial Coup, Living
   * Death: `refills`) is more than a wipe and left to the search, as is one
   * cast in another player's turn. Every way the offer can be cast must be
   * held. What the clear board starts this turn is `wipeClearsTheWay`'s.
   * `x` is the X the cast names, if it is known.
   */
  protected holdsWipeForMore(state: GameState, offer: LegalAction, x?: number): boolean {
    if (offer.kind !== "cast-spell" || state.zones.shared.stack.length > 0 || this.goesWithTheTurn(state, offer.card)) return false;
    const step = state.turn.step;
    if ((step !== "precombat-main" && step !== "postcombat-main") || activePlayerOf(state) !== this.playerId) return false;
    const ways = this.wipeEffectsOf(offer)
      .map((effect) => ({ effect, sweeps: this.namingOurType(state, sweepsOf(effect)) }))
      .filter(({ sweeps }) => sweeps.length > 0);
    if (ways.length === 0) return false;
    const danger = this.wipeDanger(state);
    return ways.every(({ effect, sweeps }) => {
      if (!takesEveryones(sweeps) || refills(effect)) return false;
      const { taken, lost, spared, decides } = this.wipeTakes(state, sweeps, x);
      return !decides && taken < danger && (spared === 0 || spared < lost);
    });
  }

  /** What the opponents' creatures a wipe takes must hit for to be a danger to
   * us ({@link WIPE_DANGER}). */
  private wipeDanger(state: GameState): number {
    const me = this.playerId;
    const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost).length;
    return (Math.max(0, state.players[me]?.life ?? 0) * (opponents + 1)) / WIPE_DANGER;
  }

  /** What the opponents' creatures hit for together, by what would be a danger
   * to us (`wipeDanger`): 1 is one. */
  private dangerNow(state: GameState): number {
    const power = state.zones.shared.battlefield.reduce((sum, id) => {
      const object = state.objects[id];
      if (object === undefined || object.controller === this.playerId || state.players[object.controller]?.hasLost !== false) return sum;
      return computeCharacteristics(state, this.registry, id).types.includes("creature") ? sum + hitsFor(state, this.registry, id) : sum;
    }, 0);
    return power / Math.max(1, this.wipeDanger(state));
  }

  /** What the creatures `sweeps` take hit for together (`hitsFor`), the
   * opponents' and ours, and those of ours they spare. `decides` is whether one
   * of theirs is what the game turns on, whatever else is out: Felidar
   * Sovereign alone, its player on 70 life (`decidesTheGame`). */
  private wipeTakes(
    state: GameState,
    sweeps: readonly Sweep[],
    x: number | undefined,
  ): { readonly taken: number; readonly lost: number; readonly spared: number; readonly decides: boolean } {
    const dealer = this.ourBiggest(state);
    const out = { taken: 0, lost: 0, spared: 0, decides: false };
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      const ours = object?.controller === this.playerId;
      if (object === undefined || (!ours && state.players[object.controller]?.hasLost !== false)) continue;
      if (!computeCharacteristics(state, this.registry, id).types.includes("creature")) continue;
      const power = hitsFor(state, this.registry, id);
      const swept = this.sweptAway(state, sweeps, id, x, dealer);
      if (ours) out[swept ? "lost" : "spared"] += power;
      else if (swept) {
        out.taken += power;
        out.decides ||= decidesTheGame(state, this.registry, id) >= DECIDES_NOW;
      }
    }
    return out;
  }

  /**
   * Whether `offer` casts a board wipe we need now: every way it can be cast
   * takes creatures of the opponents' that are a danger to us (`wipeDanger`),
   * or what the game turns on, and that hit for more than those of ours it
   * takes. One that makes or brings back creatures too is weighed as any spell
   * is.
   */
  private wipeIsDue(state: GameState, offer: CastSpellLegal): boolean {
    const ways = this.wipeEffectsOf(offer)
      .map((effect) => ({ effect, sweeps: this.namingOurType(state, sweepsOf(effect)) }))
      .filter(({ sweeps }) => sweeps.length > 0);
    if (ways.length === 0) return false;
    const cast = this.toCastSpell(state, offer);
    if (cast.type !== "cast-spell") return false;
    const danger = this.wipeDanger(state);
    return ways.every(({ effect, sweeps }) => {
      if (refills(effect)) return false;
      const { taken, lost, decides } = this.wipeTakes(state, sweeps, cast.xValue);
      return taken > lost && (decides || taken >= danger);
    });
  }

  /** The wipe this turn's mana is kept for (`savesForWipe`), and the turn. */
  private wipeKept: { readonly turn: number; readonly offer: CastSpellLegal } | null = null;

  /**
   * Whether the mana we have is for a wipe that is due (`wipeIsDue`) and waits
   * for our attack (`holdsWipeForCombat`): nothing else is cast or activated
   * until it is, after combat. The quick bot held the wipe and cast a creature
   * meanwhile, so the mana was gone and it never came: of 57 moments where the
   * search wanted a wipe, it did something else, and far worse, in 33 (random
   * moments of its games with real decks, 2026-12-30).
   */
  private savesForWipe(state: GameState, options: readonly LegalAction[]): boolean {
    const { number, step } = state.turn;
    if (activePlayerOf(state) !== this.playerId || step === "postcombat-main") return false;
    if (this.wipeKept?.turn === number) return state.objects[this.wipeKept.offer.card]?.zone === "hand";
    if (step !== "precombat-main") return false;
    const offer = options.find(
      (o): o is CastSpellLegal =>
        o.kind === "cast-spell" && this.holdsWipeForCombat(state, o) && this.wouldCast(state, o, true) && this.wipeIsDue(state, o),
    );
    if (offer !== undefined) this.wipeKept = { turn: number, offer };
    return offer !== undefined;
  }

  /** With a wipe kept for after this combat (`savesForWipe`): the creatures of
   * ours it takes, which lose nothing by attacking first, and those its mana
   * may need, which stay untapped. */
  private beforeTheWipe(state: GameState): { readonly taken: (id: ObjectId) => boolean; readonly paying: (id: ObjectId) => boolean } | null {
    const kept = this.wipeKept;
    if (kept === null || kept.turn !== state.turn.number || state.objects[kept.offer.card]?.zone !== "hand") return null;
    const sweeps = this.namingOurType(state, this.wipeEffectsOf(kept.offer).flatMap(sweepsOf));
    const dealer = this.ourBiggest(state);
    return {
      taken: (id) => this.sweptAway(state, sweeps, id, undefined, dealer),
      paying: (id) => hasManaAbility(state, this.registry, state.objects[id]!),
    };
  }

  /**
   * Whether `offer` casts an instant board wipe to keep for the attack it
   * answers: an instant, or a card with flash, in our own turn, whose
   * sweep would take, were they attacking, opponents' creatures with the
   * power of the danger `holdsWipeForMore` reads (a quarter of our life
   * against one opponent, half at a table of four), one opponent's if it is
   * aimed at a player (Settle the Wreckage), and more of theirs than of
   * ours. v2 keeps its mana (`keepAnswerMana`): the rollouts never cast an
   * instant in another player's turn, so a kept Settle the Wreckage was
   * worth nothing to them, and Serra Angel was cast over it at Bob's four
   * Craw Wurms: one blocked and 18 taken (`bot:probe -- wipe-timing`).
   */
  protected answersTheirAttack(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || state.zones.shared.stack.length > 0 || this.neverOnTheirTurn(state, offer)) return false;
    // Any step of our own turn: kept through the main phase, an overloaded
    // Cyclonic Rift was cast as our combat began.
    if (activePlayerOf(state) !== this.playerId) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("instant") && !def.keywords.includes("flash")) return false;
    const sweeps = this.wipeEffectsOf(offer).flatMap(sweepsOf);
    if (sweeps.length === 0) return false;
    const me = this.playerId;
    const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost);
    const danger = (Math.max(0, state.players[me]?.life ?? 0) * (opponents.length + 1)) / WIPE_DANGER;
    const takenFrom = new Map<PlayerId, number>();
    let lost = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined) continue;
      const power = hitsFor(state, this.registry, id);
      if (power === 0) continue;
      if (object.controller === me) {
        if (this.sweptAway(state, sweeps, id, undefined, undefined)) lost += power;
      } else if (opponents.includes(object.controller)) {
        if (this.sweptAway(state, sweeps, id, undefined, undefined, true)) {
          takenFrom.set(object.controller, (takenFrom.get(object.controller) ?? 0) + power);
        }
      }
    }
    const aimed = sweeps.some((sweep) => "controlledByTarget" in sweep && sweep.controlledByTarget !== undefined);
    const taken = aimed ? Math.max(0, ...takenFrom.values()) : [...takenFrom.values()].reduce((sum, p) => sum + p, 0);
    return taken >= danger && taken > lost;
  }

  /**
   * Whether `offer` casts, whenever we like, a sweep that only sends
   * permanents back to their owners' hands (an overloaded Cyclonic Rift)
   * before its moment. That is the end of the turn before ours: nothing sent
   * back is cast again before we untap and attack, the hand it overfills is
   * discarded from at once, and what the others cast in the meantime goes too.
   * Or an attack on us that would take a quarter of our life, or all of it
   * (`attackComing`).
   *
   * Three of the four overloaded Rifts in twelve games read by eye
   * (2026-12-22) went off in our own main phase or in another player's upkeep,
   * and the board they cleared was half rebuilt when our turn came. One that
   * clears the way to a kill this turn is the caller's to let through.
   *
   * Never one that takes what is attacking (Aetherize): this attack is its
   * moment, whoever it is at. Held for an attack on us it let one player's
   * five best creatures kill another, 65 points by v2's own reckoning, and
   * died in hand with its seat (`bot:own-scores` games 3065 and 3129,
   * 2026-12-30).
   */
  protected bounceWaits(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || !this.registry.has(offer.cardName) || this.neverOnTheirTurn(state, offer)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("instant") && !def.keywords.includes("flash")) return false;
    const sweeps = this.wipeEffectsOf(offer).flatMap(sweepsOf);
    if (sweeps.length === 0 || !sweeps.every((sweep) => sweep.kind === "return-to-hand-all")) return false;
    if (sweeps.some(({ filter }) => filter.attacking === true || filter.blocking === true)) return false;
    if (this.isEndOfTurnBeforeOurs(state)) return false;
    return 4 * this.attackComing(state) < (state.players[this.playerId]?.life ?? 0);
  }

  /**
   * `sweeps` with a creature type chosen as they resolve, the one swept
   * (Extinction) or the one spared (Kindred Dominance, Crippling Fear:
   * "creatures that aren't of the chosen type"), read as the type the bot
   * names then (`typeSweepingMost`, as `chooseCreatureType` names it). Left
   * unanswered, the choice reads as sparing nothing, and Sliver Swarm kept
   * its Crippling Fear as a wipe of its own Slivers (`bot:judge --deals`,
   * 2026-12-20).
   */
  private namingOurType(state: GameState, sweeps: readonly Sweep[]): readonly Sweep[] {
    if (!sweeps.some(readsChosenType)) return sweeps;
    const named = this.typeSweepingMost(state, sweeps, suggestedCreatureTypes(state, this.registry, this.playerId), null);
    if (named === null) return sweeps;
    return sweeps.map((sweep) => (readsChosenType(sweep) ? (substituteChosenCreatureType(sweep, named) as Sweep) : sweep));
  }

  /**
   * The creature type to name for `sweeps` that read it, of every creature
   * of the type (Extinction, Witch's Vengeance, Tsabo's Decree) or of every
   * creature not of it (Kindred Dominance, Crippling Fear, Raise the
   * Palisade): the one whose sweep takes the most worth (`targetValue`) of
   * the opponents' creatures less the worth of ours. The types tried are
   * those of the creatures on the battlefield, in `suggested`'s order first,
   * and one no creature has, which takes nothing of a sweep of the type.
   * `offered` is the choice's options, or null for any type. A sweep of the
   * creatures a target player controls (Tsabo's Decree) counts that
   * player's alone, where `targets` names them. Null with no creature
   * out. Until 2026-12-20 the type was the one most of our own creatures
   * are, which a sweep of the type kills: v2's rollouts named our Hill
   * Giants for Witch's Vengeance, read every such cast as a wipe of our own
   * board and never made it (`bot:probe -- chosen-type`).
   */
  private typeSweepingMost(
    state: GameState,
    sweeps: readonly Sweep[],
    suggested: readonly string[],
    offered: ReadonlySet<string> | null,
    x?: number,
    targets?: ResolvedTargets,
  ): string | null {
    const me = this.playerId;
    let aimedAt: PlayerId | undefined;
    for (const sweep of sweeps) {
      const slot = "controlledByTarget" in sweep ? sweep.controlledByTarget : undefined;
      const ref = typeof slot === "number" ? targets?.[slot] : undefined;
      if (ref?.kind === "player") aimedAt = ref.player;
    }
    const creatures: { readonly id: ObjectId; readonly ours: boolean; readonly worth: number }[] = [];
    const types: string[] = suggested.filter((type) => offered === null || offered.has(type));
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || (object.controller !== me && state.players[object.controller]?.hasLost !== false)) continue;
      const c = computeCharacteristics(state, this.registry, id);
      if (!c.types.includes("creature")) continue;
      for (const type of c.subtypes) if (offered === null || offered.has(type)) types.push(type);
      if (aimedAt !== undefined && object.controller !== aimedAt) continue;
      const worth = targetValue(state, this.registry, { kind: "object", object: id }) * (object.stackCount ?? 1);
      creatures.push({ id, ours: object.controller === me, worth });
    }
    if (creatures.length === 0) return null;
    const tried = new Set(types);
    const none = (offered === null ? CREATURE_TYPES : [...offered]).find((type) => !tried.has(type));
    if (none !== undefined) tried.add(none);
    const dealer = this.ourBiggest(state);
    // A creature the sweep reaches and doesn't kill counts a tenth of its
    // worth: Outbreak's -1/-1 at a board of 2/2s still goes on theirs.
    const reaches = (named: readonly Sweep[], id: ObjectId, ours: boolean): boolean =>
      named.some((sweep) =>
        "controlledByTarget" in sweep && sweep.controlledByTarget !== undefined
          ? !ours && matchesFilter(state, this.registry, id, sweep.filter, { you: state.objects[id]!.controller })
          : matchesFilter(state, this.registry, id, sweep.filter, { you: me }),
      );
    let best: string | null = null;
    let bestNet = -Infinity;
    for (const type of tried) {
      const named = sweeps.map((sweep) => (readsChosenType(sweep) ? (substituteChosenCreatureType(sweep, type) as Sweep) : sweep));
      let net = 0;
      for (const { id, ours, worth } of creatures) {
        const taken = this.sweptAway(state, named, id, x, dealer) ? worth : reaches(named, id, ours) ? worth / 10 : 0;
        net += ours ? -taken : taken;
      }
      if (net > bestNet) {
        best = type;
        bestNet = net;
      }
    }
    return best;
  }

  /**
   * The creature type a permanent of ours names as it enters (`def`, with
   * `chooseCreatureTypeOnEnter`), by what its statics do to the creatures of
   * the type (`ofChosenType`, read by `staticLeans`). One that only harms
   * them (Plague Engineer's -1/-1 to the opponents' creatures, Engineered
   * Plague, An-Zerrin Ruins) names the type its statics take the most worth
   * (`targetValue`) from the opponents' creatures with, less what they take
   * from ours; with nothing on the battlefield to tell the types apart, the
   * type most of the opponents' cards in view are, less our own. Anything
   * else (Shared Triumph's anthem, Cover of Darkness, Door of Destinies'
   * spells, Cavern of Souls) names the type its statics help our creatures
   * most with, less the opponents' they help as well, and then the type most
   * of our own cards are: in hand, library, graveyard, the command zone and
   * on our side of the battlefield. Until 2026-12-20 it was the type most
   * common among our cards and every board (`suggestedCreatureTypes`), and
   * Shared Triumph named an opponent's five Bears beside our three Giants.
   * Null with no creature card of any type in view.
   */
  private typeForEntering(state: GameState, def: CardDefinition, offered: ReadonlySet<string>): string | null {
    const me = this.playerId;
    const reads = (def.static ?? []).filter(
      (ability) => ability.affects.scope === "filter" && ability.affects.filter.ofChosenType === true,
    );
    const harms = reads.map((ability) => {
      const lean = staticLeans(ability);
      return lean.harm && !lean.help;
    });
    const harmful = harms.length > 0 && harms.every(Boolean);
    const playing = (player: PlayerId): boolean => player === me || state.players[player]?.hasLost === false;
    const ours = new Map<string, number>();
    const theirs = new Map<string, number>();
    const tally = (into: Map<string, number>, types: readonly string[], n: number): void => {
      for (const type of types) if (offered.has(type)) into.set(type, (into.get(type) ?? 0) + n);
    };
    const printedCreature = (id: ObjectId): readonly string[] => {
      const object = state.objects[id];
      if (object === undefined || !this.registry.has(printedCardName(object))) return [];
      const printed = this.registry.get(printedCardName(object));
      return printed.types.includes("creature") ? (printed.subtypes ?? []) : [];
    };
    for (const player of state.turnOrder) {
      if (!playing(player)) continue;
      const zones = state.zones.perPlayer[player];
      // Our library and hand are ours to read; theirs are hidden.
      const seen = player === me ? [...zones.hand, ...zones.library, ...zones.graveyard] : zones.graveyard;
      for (const id of seen) tally(player === me ? ours : theirs, printedCreature(id), 1);
    }
    for (const id of state.zones.shared.command) {
      const owner = state.objects[id]?.owner;
      if (owner !== undefined && playing(owner)) tally(owner === me ? ours : theirs, printedCreature(id), 1);
    }
    const creatures: { readonly id: ObjectId; readonly ours: boolean; readonly worth: number }[] = [];
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || !playing(object.controller)) continue;
      const c = computeCharacteristics(state, this.registry, id);
      if (!c.types.includes("creature")) continue;
      const count = object.stackCount ?? 1;
      tally(object.controller === me ? ours : theirs, c.subtypes, count);
      const worth = targetValue(state, this.registry, { kind: "object", object: id }) * count;
      creatures.push({ id, ours: object.controller === me, worth });
    }
    const types = [...new Set([...ours.keys(), ...theirs.keys()])].sort(compareNames);
    let best: string | null = null;
    let bestScore = -Infinity;
    for (const type of types) {
      // What the statics do on the battlefield with `type` named: worth
      // taken from or given to each creature they reach.
      let board = 0;
      for (const creature of creatures) {
        reads.forEach((ability, i) => {
          if (ability.affects.scope !== "filter") return;
          const filter = { ...ability.affects.filter, ofChosenType: undefined, subtype: type };
          if (!matchesFilter(state, this.registry, creature.id, filter, { you: me })) return;
          board += (harms[i] ? !creature.ours : creature.ours) ? creature.worth : -creature.worth;
        });
      }
      const score = harmful
        ? board * 10 + (theirs.get(type) ?? 0) - (ours.get(type) ?? 0)
        : board * 10 + (ours.get(type) ?? 0);
      if (score > bestScore) {
        best = type;
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * The opponent a wipe `holdsWipeForMore` holds may still be cast to end
   * this turn: in our first main phase, our creatures it spares that can
   * attack now, with the haste creatures in our hand, have the power of that
   * player's life (`bot:probe -- clear-the-way`: Pyroclasm at Bob's three
   * Bears, then a hasty Thundering Giant at his 4 life). The one with the
   * least life of those, or null. The mana for the hasty ones isn't counted:
   * v2 keeps the cast only if that player is dead by the end of its rollout.
   */
  protected wipeClearsTheWay(state: GameState, offer: LegalAction, x?: number): PlayerId | null {
    if (offer.kind !== "cast-spell" || activePlayerOf(state) !== this.playerId) return null;
    if (state.turn.step !== "precombat-main") return null;
    const me = this.playerId;
    const sweeps = this.namingOurType(state, this.wipeEffectsOf(offer).flatMap(sweepsOf));
    const dealer = this.ourBiggest(state);
    let power = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller !== me || object.tapped) continue;
      const c = computeCharacteristics(state, this.registry, id);
      if (!c.types.includes("creature")) continue;
      if (object.summoningSick === true && !c.keywords.has("haste")) continue;
      if (this.sweptAway(state, sweeps, id, x, dealer)) continue;
      power += hitsFor(state, this.registry, id);
    }
    for (const id of state.zones.perPlayer[me]?.hand ?? []) {
      const name = state.objects[id]?.cardName;
      if (name === undefined || id === offer.card || !this.registry.has(name)) continue;
      const def = this.registry.get(name);
      if (def.types.includes("creature") && def.keywords.includes("haste")) power += Math.max(0, def.power ?? 0);
    }
    let victim: PlayerId | null = null;
    for (const p of state.turnOrder) {
      if (p === me || state.players[p].hasLost) continue;
      const life = state.players[p].life;
      if (power >= life && (victim === null || life < state.players[victim].life)) victim = p;
    }
    return victim;
  }

  /**
   * Whether `offer` cycles a land card while the deck is still short of
   * lands: the lands we have out and the others in hand come to fewer than
   * {@link LANDS_WANTED}. The evaluation prices a land in hand as a card of
   * mana value 0 and can't see it as the next land drop or the colour the
   * hand is missing, so a cycle for a fresh card scored ahead — a kept game
   * (25ATN, 2026-11-28): Contaminated Landscape, the next land drop and the
   * only way to a second white source, cycled on three lands, and the seat
   * never cast another of its white spells.
   */
  protected cyclesNeededLand(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cycle") return false;
    const isLand = (id: ObjectId): boolean => {
      const name = state.objects[id]?.cardName;
      return name !== undefined && this.registry.has(name) && landFaces(this.registry, this.registry.get(name)).length > 0;
    };
    if (!isLand(offer.card)) return false;
    const me = this.playerId;
    const out = landsOut(state, this.registry, me);
    const inHand = (state.zones.perPlayer[me]?.hand ?? []).filter((id) => id !== offer.card && isLand(id)).length;
    return out + inHand < LANDS_WANTED;
  }

  /**
   * Whether `offer` would spend mana in this bot's own upkeep or draw step,
   * with nothing on the stack — mana its main phase could have cast a spell
   * with — or activate an ability there at any cost (a tap is spent before
   * the main phase's plays are on the board, as mana is). The search can't
   * see that: its rollouts pass at every window, so
   * the main phase's spells never appear in them and the mana looks free. On
   * seed 50 v2 spent its upkeep on Hoard-Smelter Dragon and Scavenging Ooze
   * and cast nothing after. Mana spent on an opponent's turn untaps on ours,
   * so this is about our own turn only; an ability with an activation
   * condition (it may only be usable now) is left alone.
   *
   * The same holds in our own main phase while only our own abilities are on
   * the stack — a landfall trigger, Black Market Connections' "at the
   * beginning of your precombat main phase": the main phase's sorcery-speed
   * plays come once they resolve, and spent now on an instant, the mana
   * isn't there for them (the Sultai autopsy: 57 times in 34 games, Teval
   * waiting a turn behind a Reassembling Skeleton). And in our upkeep or draw
   * step while only our own abilities are there — Mana Vault's upkeep
   * trigger: a bot answered it with nineteen Scion of the Ur-Dragon
   * activations one turn and Teferi's Protection another (reported from a
   * live game, 2026-11-14). Nor does a spell of ours that sweeps nothing there,
   * or anything of theirs that asks for no answer (`asksForAnswer`), let the
   * mana go.
   */
  protected holdsManaForMain(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" && offer.kind !== "activate-ability" && offer.kind !== "cycle") return false;
    if (activePlayerOf(state) !== this.playerId) return false;
    const stack = state.zones.shared.stack;
    const beginning = state.turn.step === "upkeep" || state.turn.step === "draw";
    // Another player's triggered ability with no targets counts as ours: it
    // asks for no answer that spending this turn's mana would give. Carol's
    // Rite of the Raging Storm, triggering in each upkeep of alice's, let her
    // make a Fountainport Fish with {3} of her own turn's mana nearly every
    // turn (a live game, 2026-11-23); held there, she made it in her main
    // phase over bob's Spectrum Sentinel trigger from her land drop.
    // Nor does anything else of theirs that neither is aimed at us nor takes
    // from us (`asksForAnswer`): a Vehicle being crewed, a Kinnan looking for
    // a creature.
    const quiet = (object: GameObject): boolean =>
      (object.abilityKind === "triggered" && (object.targets ?? []).every((t) => t === undefined)) ||
      !asksForAnswer(state, this.registry, object, this.playerId);
    const window =
      stack.length === 0
        ? beginning
        : (beginning || state.turn.step === "precombat-main" || state.turn.step === "postcombat-main") &&
          stack.every((id) => {
            const object = state.objects[id];
            if (object === undefined) return false;
            if (object.controller !== this.playerId) return quiet(object);
            return object.kind === "ability" || !ownSpellSweeps(this.registry, object);
          });
    if (!window) return false;
    // A counterspell, a Stifle or a copy of it: now or never.
    if (aimsAtTheirStack(state, offer, this.playerId)) return false;
    // Cycling costs mana too (the Mardu autopsy: a land cycled in its own
    // upkeep, and the turn's two-drop never came).
    if (offer.kind === "cycle") return offer.cost !== "" && offer.cost !== "{0}";
    if (offer.kind === "activate-ability" && offer.manaAbility === true) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (offer.kind === "cast-spell") {
      if (offer.free === true) return false;
      return def.manaCost !== null && manaValue(parseManaCost(def.manaCost)) > 0;
    }
    const ability = printedAbilityOf(this.registry, offer);
    // One another permanent grants (Rhet-Tomb Mystic's cycling) waits as well,
    // but for "only during your upkeep": Elesh Norn was cycled in the upkeep
    // for the copy its payoff makes, a land short of paying for it twice over,
    // and the rock paying for it was destroyed in answer (a game read by eye,
    // 2026-12-22).
    if (ability === undefined) return !/only (?:during|on) .*(?:upkeep|draw step)/i.test(offer.text);
    // Only a condition on the step lets it out ("activate only during your
    // upkeep": now or never). One on the board holds all turn — Bonders'
    // Enclave's "only if you control a creature with power 4 or greater" was
    // activated every upkeep, {3} and the land, with the main phase's spell
    // still to cast (watched in a bot game, 2026-11-14).
    if (ability.condition !== undefined && JSON.stringify(ability.condition).includes('"turn-structure"')) return false;
    // A cost that isn't mana is spent early too: a tap, a sacrifice, a
    // counter. Krenko, Mob Boss was tapped in the upkeep for as many Goblins
    // as were out, with two more in hand to cast first, and in the main
    // phase over Impact Tremors' trigger from the first of them (a player's
    // report, 2026-11-25); from an empty stack in the main phase the turn's
    // plan puts the casts ahead of him. Nothing is lost by waiting: that
    // window comes with the same board and every sorcery-speed play beside it.
    return true;
  }

  /** Whether something another player has on the stack is aimed at us or at
   * ours, or takes from us (`bot/asks-answer.ts`). */
  protected stackAsksForAnswer(state: GameState): boolean {
    return state.zones.shared.stack.some((id) => {
      const object = state.objects[id];
      return object !== undefined && object.controller !== this.playerId && asksForAnswer(state, this.registry, object, this.playerId);
    });
  }

  /**
   * Whether `offer` sets up a copy of the next instant or sorcery we cast
   * this turn — a delayed trigger at `nextSpell` (Adaptive Training Post's
   * counters, Galvanic Iteration, Ral, Storm Conduit's -2) — with no other
   * spell on offer that it would copy. Spent then, it copies nothing: carol
   * spent the Post's three counters with no spell to follow (capture HB5MR
   * t31, 2026-10-05). The search can't tell, since under the `"acting"`
   * rollout v1 spends it later in the turn all the same, and passing ties.
   */
  protected holdsForNextSpell(offer: LegalAction, options: readonly LegalAction[]): boolean {
    const at = this.nextSpellOf(offer);
    if (at === null) return false;
    const types = at.typesAnyOf ?? ["instant", "sorcery"];
    return !options.some((o) => {
      if (o.kind !== "cast-spell" || (offer.kind === "cast-spell" && o.card === offer.card)) return false;
      if (!this.registry.has(o.cardName)) return false;
      const def = this.registry.get(o.cardName);
      return def.types.some((t) => (types as readonly string[]).includes(t));
    });
  }

  /** The `nextSpell` a cast or activation's own delayed trigger waits for,
   * or null when it has none. */
  private nextSpellOf(offer: LegalAction): { readonly typesAnyOf?: readonly string[] } | null {
    const effect = this.offerEffect(offer);
    let found: { readonly typesAnyOf?: readonly string[] } | null = null;
    const visit = (node: unknown): void => {
      if (found !== null || node === null || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const child of node) visit(child);
        return;
      }
      const spec = node as { readonly kind?: unknown; readonly at?: { readonly nextSpell?: unknown } };
      if (spec.kind === "delayed-trigger" && spec.at !== undefined && typeof spec.at.nextSpell === "object") {
        found = spec.at.nextSpell as { readonly typesAnyOf?: readonly string[] };
        return;
      }
      for (const child of Object.values(node)) visit(child);
    };
    visit(effect);
    return found;
  }

  /** The effect a cast or activation offer resolves with (`cast-text.ts`), or
   * `undefined` where it isn't one: a granted ability, a modal spell, a fused
   * one or one with cards spliced on, anything else. A modal ability's is its
   * chosen mode's (Umezawa's Jitte's "+2/+2", "-1/-1", "gain 2 life", each its
   * own offer: `printedEffectOf`). */
  protected offerEffect(offer: LegalAction): EffectSpec | null | undefined {
    if (offer.kind === "activate-ability") return printedEffectOf(this.registry, offer);
    if (offer.kind !== "cast-spell" || offer.castModal !== undefined || !this.registry.has(offer.cardName)) return undefined;
    const texts = offerTexts(this.registry, offer);
    return texts.length > 1 ? undefined : (texts[0]?.effect ?? null);
  }

  /**
   * What activating `legal` is worth to this bot, or `null` to leave it
   * alone: its effect with the targets it would be aimed at
   * (`effect-worth.ts`), less the permanent a "sacrifice a creature" cost
   * gives up and any life it pays. An ability the registry can't read (a
   * granted one) is worth 0 — unknown, so still allowed, as before.
   *
   * v1 activated the first non-mana ability it found, whatever it did —
   * Viscera Seer's "Sacrifice a creature: Scry 1" four times a turn.
   */
  /**
   * Whether activating `legal` on our own turn would leave us dead to the
   * crackback where we weren't, by the creatures its cost taps or sacrifices
   * — its own {T} on a creature, the creatures station or another
   * "tap N untapped creatures" cost taps, a sacrificed creature. Each is a
   * blocker gone until our next untap step, as an attacker is (the user,
   * 2026-10-07: World Shaper stationed Hearthhull with practically every
   * creature it had). v2's own count at v2's default weights
   * (`crackbackLethal`), read off the cost rather than a simulation; v2 checks
   * its own candidates by playing them out
   * (`EvalBotController.tapsIntoCrackback`).
   */
  private activationTapsIntoCrackback(state: GameState, legal: ActivateAbilityLegal): boolean {
    if (state.turnOrder[state.turn.activePlayerIndex] !== this.playerId) return false;
    const lost = new Set<ObjectId>();
    const isMyCreature = (id: ObjectId | undefined): id is ObjectId =>
      id !== undefined &&
      state.objects[id]?.controller === this.playerId &&
      state.objects[id]?.zone === "battlefield" &&
      computeCharacteristics(state, this.registry, id).types.includes("creature");
    const effect = printedEffectOf(this.registry, legal);
    if (
      printedAbilityOf(this.registry, legal)?.cost.tap === true &&
      isMyCreature(legal.source) &&
      !comesStraightBack(state, this.registry, effect, legal.source, this.playerId)
    ) {
      lost.add(legal.source);
    }
    if (legal.tapCost !== undefined || legal.sacrifice !== undefined) {
      const action = this.toActivateAbility(state, legal);
      if (action.type === "activate-ability") {
        // Left out when the offer leaves no choice: then the engine takes the
        // only ones there are.
        const tapped =
          action.tap ??
          (legal.tapCost === undefined
            ? []
            : defaultTapPicks(legal.tapCost, (id) => state.objects[id]?.summoningSick === true));
        for (const id of tapped) if (isMyCreature(id)) lost.add(id);
        const sacrificed =
          action.sacrifice ?? (legal.sacrifice?.choices.length === 1 ? legal.sacrifice.choices[0] : undefined);
        if (isMyCreature(sacrificed)) lost.add(sacrificed);
      }
    }
    if (lost.size === 0) return false;
    // The life the activation itself sets or gains counts on its side of the
    // check: Tree of Redemption's exchange takes our life to its toughness.
    const gained = effect !== undefined ? lifeDelta(state, this.registry, effect, legal.source, this.playerId) : 0;
    const dead = (weights: typeof DEFAULT_WEIGHTS, without: { readonly lost?: ReadonlySet<ObjectId>; readonly gained?: number } = {}): boolean =>
      crackbackLethal(state, this.registry, this.playerId, weights, without);
    if (!dead(DEFAULT_WEIGHTS, { lost, gained })) return false;
    if (!dead(DEFAULT_WEIGHTS)) return true;
    // Dead with them home too, but only to an opponent taken to attack us for
    // having enough alone: one with other players to attack as well, so
    // by the opponents' shares the blockers may still be what we live by.
    const shares = { ...DEFAULT_WEIGHTS, crackbackKillShot: 0 };
    return !dead(shares) && dead(shares, { lost, gained });
  }

  /**
   * An `{X}` ability that can only be activated for X = 0 right now, whose
   * effect is all X: Necropolis Fiend's -X/-X, Helix Pinnacle's X tower
   * counters. Activated, it does nothing but pay the rest of its cost (the
   * Fiend tapped itself for a -0/-0 — a decision diff, 2026-10-06).
   */
  protected inertAtZeroX(legal: ActivateAbilityLegal): boolean {
    if (legal.xCost === undefined || legal.xCost.maxX > 0) return false;
    const effect = printedEffectOf(this.registry, legal);
    return effect !== undefined && onlyScalesWithX(effect);
  }

  /**
   * Whether activating `legal` pays life that leaves us at 0 or less. The
   * payment is legal (rule 119.4 lets life be paid down to exactly 0), so
   * `legalActions` offers it, and we lose at the next state-based check
   * (704.5a). This bot's own worth turns it down (`activationWorth`); v2's
   * search didn't where its rollout had an opponent's attack killing us
   * anyway: with every line scored as lost, three Necropotence activations
   * at 3 life came out a hair ahead of passing, and the bot killed itself
   * a turn before an attack that was only predicted (watched in a bot game,
   * 2026-11-14). A life cost of X is the search's to size.
   */
  protected lifeCostWouldKill(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "activate-ability") return false;
    const ability = printedAbilityOf(this.registry, legal);
    if (ability?.cost.payLife === undefined) return false;
    const life = abilityLifeCost(state, this.playerId, ability.cost, undefined, legal.source);
    return life !== null && life > 0 && life >= (state.players[this.playerId]?.life ?? 0);
  }

  private activationWorth(state: GameState, legal: ActivateAbilityLegal): number | null {
    // A granted ability, or a card the registry doesn't know: no telling, but
    // not for a creature tapped or something given up (Imposter Mech's crew,
    // which the creature it copies doesn't print).
    const ability = printedAbilityOf(this.registry, legal);
    if (ability === undefined) return legal.sacrifice !== undefined || this.tappedFor(state, legal) > 0 ? null : 0;
    const polarities = offerPolarities(this.registry, legal, polarityBias(state, this.playerId));
    const damages = offerDamage(this.registry, legal, state, this.playerId);
    const targets = withMustTarget(
      legal,
      this.aimedTargets(state, legal.targetOptions, legal.targetSpecs, polarities, damages, targetValue, offerMana(this.registry, legal)),
      legal.targetOptions,
      legal.targetSpecs,
      stateTargetFacts(state, this.registry),
    );
    const effect = printedEffectOf(this.registry, legal);
    // Untapped already: Basalt Monolith paid for its own untap with its own mana
    // four times in every window of the game (`bot:commanders`, 2026-12-30).
    if (effect?.kind === "untap" && effect.target === "source" && ability.cost.tap !== true && state.objects[legal.source]?.tapped === false) return null;
    /** The slots whose damage at an opponent or their permanent we can read:
     * priced below by what it does, where `effectWorth` takes any damage at
     * them for a card's worth. */
    const burns = targets.map(
      (ref, i) =>
        ref !== null && ref !== undefined && damages[i] !== undefined && polarities?.[i] === "harm" &&
        legal.targetOptions.length === targets.length && sideOf(state, ref, this.playerId) === "opponent",
    );
    let worth = effectWorth(effect, {
      state,
      me: this.playerId,
      controller: this.playerId,
      targets: targets.map((t, i) => (burns[i] ? undefined : (t ?? undefined))),
      source: legal.source,
    });
    // Life the ability itself takes from us is paid for as any is: at 38, Tree
    // of Redemption's "exchange your life total with this creature's toughness"
    // was 25 of it for nothing, on every turn it was free to (2026-12-23).
    const lost = -lifeDelta(state, this.registry, effect, legal.source, this.playerId);
    if (lost > 0) worth += costWorth(state, this.playerId, { life: lost });
    // Damage aimed at an opponent's permanent that kills it takes a card
    // from them (a token, half of one). While it counted for nothing, an
    // ability with a sacrifice in its cost was never used: Siege-Gang
    // Commander's "{1}{R}, Sacrifice a Goblin: 2 damage to any target" sat
    // beside a 2/1 commander through every rollout, so v2 recast that
    // commander into it for eleven mana, to be shot by the v2 seat that
    // really held it (a random-deck game, 2026-12-09, `docs/bot-misplays.md`).
    // A Goblin for a token isn't worth it; one for a creature is.
    let killed = 0;
    targets.forEach((ref, i) => {
      const damage = damages[i];
      if (!burns[i] || ref === null || ref === undefined || damage === undefined) return;
      if (ref.kind === "player") {
        worth += this.burnWorth(state, legal, ref.player, damage);
        return;
      }
      const object = state.objects[ref.object];
      if (object === undefined || object.zone !== "battlefield" || !damageLands(state, this.registry, ref, damage)) return;
      worth += object.isToken === true ? KILL_WORTH / 2 : KILL_WORTH;
      killed = Math.max(killed, targetValue(state, this.registry, ref));
    });
    if (finishesAnOpponent(state, effect, this.playerId)) worth += FINISHES_A_PLAYER;
    // A land untapped is a mana, for a card in hand or for nothing, and never
    // worth a blocker: Earthcraft tapped the team after everything was cast.
    if (effect?.kind === "untap" && typeof effect.target === "number") {
      const land = targets[effect.target];
      if (land?.kind === "object" && isLandObject(state, this.registry, land.object)) {
        worth = state.zones.perPlayer[this.playerId].hand.every((id) => isLandObject(state, this.registry, id)) ? 0 : Math.min(worth, KILL_WORTH / 4);
      }
    }
    const aside = this.turnsAside(state, legal, effect, targets);
    if (aside === false || this.leavesOurAttack(state, effect, targets)) return null;
    // What is given up for it, and two life for a Phyrexian pip none of our
    // mana pays (rule 107.4f), a card's worth: Skrelv, Defector Mite's was
    // paid every turn for a turn of toxic 1.
    const x = legal.xCost !== undefined && sacrificeCostReadsX(ability.cost) ? (relevantXs(state, this.registry, this.playerId, legal, targets)?.[0] ?? legal.xCost.maxX) : 0;
    let given = this.givenUpFor(state, legal, killed, x);
    if (ability.cost.mana?.includes("/P") === true && this.paysPipsInLife(state, ability.cost.mana)) given += KILL_WORTH;
    worth -= given;
    if (ability.cost.payLife !== undefined) {
      const life = abilityLifeCost(state, this.playerId, ability.cost, undefined, legal.source);
      if (life === null || life >= state.players[this.playerId].life) return null;
      if (life > 0) worth += costWorth(state, this.playerId, { life });
      given += life;
    }
    // A wash is no reason to give anything up (Doom Whisperer's two life for
    // a surveil, four times a turn), but for the better creature
    // that dies for it (`givenUpFor`) or lives.
    return worth < 0 || (worth === 0 && given > 0 && killed === 0 && aside !== true) ? null : worth;
  }

  /** Whether a Phyrexian pip of `cost` is a colour nothing of ours that is
   * untapped makes, so that life pays for it. */
  private paysPipsInLife(state: GameState, cost: string): boolean {
    const open = manaSourceColors(state, this.registry, this.playerId, true);
    return [...cost.matchAll(/\{([WUBRG])\/P\}/g)].some(([, color]) => !open.some((makes) => makes.has(color as Color)));
  }

  /**
   * Whether an ability that turns a spell aside has one to turn: hexproof or
   * shroud for the turn to a creature an opponent's spell or ability is aimed
   * at, or that spell sent to this ability's own source (Spellskite) from
   * something of ours worth more. `undefined` for any other ability. Read as
   * help to a creature and harm to a spell, each was a card's worth whenever
   * it was offered: six lands went to Sylvan Safekeeper for a Grizzly Bears,
   * and 16 life to Spellskite in one go round the table (`bot:strength`,
   * 2026-12-29).
   */
  private turnsAside(
    state: GameState,
    legal: ActivateAbilityLegal,
    effect: EffectSpec | null | undefined,
    targets: readonly (TargetRef | null | undefined)[],
  ): boolean | undefined {
    const me = this.playerId;
    const aimedAt = (id: ObjectId): readonly ObjectId[] =>
      (state.objects[id]?.targets ?? []).flatMap((ref) => (ref?.kind === "object" ? [ref.object] : []));
    if (effect?.kind === "change-targets" && effect.to === "source") {
      const spell = typeof effect.target === "number" ? targets[effect.target] : undefined;
      if (spell?.kind !== "object" || state.objects[spell.object]?.controller === me) return false;
      const own = targetValue(state, this.registry, { kind: "object", object: legal.source });
      return aimedAt(spell.object).some(
        (id) =>
          id !== legal.source &&
          state.objects[id]?.controller === me &&
          state.objects[id].zone === "battlefield" &&
          targetValue(state, this.registry, { kind: "object", object: id }) > own,
      );
    }
    if (effect?.kind !== "grant-keyword" || effect.duration !== "end-of-turn" || (effect.keyword !== "shroud" && effect.keyword !== "hexproof")) return undefined;
    const aim = typeof effect.target === "number" ? targets[effect.target] : undefined;
    const shielded = effect.target === "source" ? legal.source : aim?.kind === "object" ? aim.object : undefined;
    if (shielded === undefined) return undefined;
    return state.zones.shared.stack.some((on) => state.objects[on]?.controller !== me && aimedAt(on).includes(shielded));
  }

  /** Whether `effect` takes an attacker of ours out of the combat before it
   * has dealt its damage (Reconnaissance, a free untap once it has: read as
   * the untap alone, it called every attack off). */
  private leavesOurAttack(state: GameState, effect: EffectSpec | null | undefined, targets: readonly (TargetRef | null | undefined)[]): boolean {
    if (!BEFORE_DAMAGE.has(state.turn.step)) return false;
    const steps = effect?.kind === "sequence" ? effect.effects : effect === null || effect === undefined ? [] : [effect];
    return steps.some((step) => {
      const ref = step.kind === "remove-from-combat" && typeof step.target === "number" ? targets[step.target] : undefined;
      const object = ref?.kind === "object" ? state.objects[ref.object] : undefined;
      return object !== undefined && object.controller === this.playerId && object.attacking !== null;
    });
  }

  /**
   * What `damage` from an activated ability at an opponent is worth: the life,
   * shared as their other losses are, or the player, where using it as often
   * as this turn allows finishes them. At a card's worth whatever the amount,
   * with one opponent left a creature went to Goblin Bombardment for each
   * single point (`bot:strength`, 2026-12-29).
   */
  private burnWorth(state: GameState, legal: ActivateAbilityLegal, at: PlayerId, damage: number): number {
    const life = state.players[at]?.life ?? 0;
    const cost = printedAbilityOf(this.registry, legal)?.cost;
    const mana = offerMana(this.registry, legal);
    const fodder = legal.sacrifice?.choices.reduce((sum, id) => sum + (state.objects[id]?.stackCount ?? 1), 0);
    const uses = Math.min(
      cost === undefined || cost.tap || costLosesSource(cost) ? 1 : Infinity,
      this.activationsATurn - (this.activations.get(`${legal.source}:${legal.abilityIndex}`) ?? 0),
      fodder ?? Infinity,
      mana > 0 ? Math.floor(openForWard(state, this.registry, this.playerId) / mana) : Infinity,
    );
    if (damage * uses >= life) return FINISHES_A_PLAYER;
    const opponents = state.turnOrder.filter((p) => p !== this.playerId && !state.players[p].hasLost).length;
    return -costWorth(state, at, { life: damage }) / Math.max(1, opponents);
  }

  /**
   * One target per slot, aimed by what the slot's effect does to its target
   * (`target-polarity.ts`) — removal at the opponents' most valuable
   * permanent, a pump at our own best creature — where this used to take the
   * first legal option. `legalTargets` lists the players in turn order and
   * then the battlefield oldest-first, so "first" was this bot itself or its
   * own oldest permanent: it pacified its own creatures, Murdered its own
   * Bears and cast Negate on its own spells. Measured over 40 four-player
   * games, 22% of its targeted picks landed on the wrong side of the table;
   * aimed, about 1%, and a prototype of this benched 32.8% [28.3, 37.5]
   * against three unaimed copies at four players (even 25%).
   *
   * Slot by slot through `fillableOptions`, exactly as `firstOfEach` does, so
   * an "another target" slot still skips what an earlier one took. A slot the
   * polarity can't read keeps the first option, and an unknown source
   * (`polarities` null — a granted ability, a targeted modal spell) keeps
   * `firstOfEach` outright.
   */
  private aimedTargets(
    state: GameState,
    legalOptions: readonly (readonly TargetRef[])[],
    specs: readonly TargetSpec[],
    polarities: readonly Polarity[] | null,
    /** Each slot's damage (`offerDamage`), so a burn spell is aimed at what
     * it kills. */
    damages: readonly (number | undefined)[] = [],
    /** How an option is priced (`targetValue`, or the caller's). */
    value: (state: GameState, registry: CardRegistry, ref: TargetRef) => number = targetValue,
    /** The mana this takes itself, gone before a ward on its target is paid
     * for (`ward-price.ts`). */
    spent = 0,
  ): ChosenTargets {
    if (polarities === null) return firstOfEach(legalOptions, specs, stateTargetFacts(state, this.registry));
    const picked: (TargetRef | null)[] = [];
    for (let i = 0; i < legalOptions.length; i += 1) {
      const polarity = polarities[i] ?? "either";
      const fillable = fillableOptions(specs, legalOptions, picked.length, picked, stateTargetFacts(state, this.registry));
      const ranked = rankTargets(state, this.registry, this.playerId, fillable, polarity, value, damages[i], () =>
        openForWard(state, this.registry, this.playerId, spent),
      );
      const best = ranked[0];
      // An "any number of" group takes one member, or none, as `firstOfEach`
      // does — or as many as its `min` asks, best first.
      if (anyNumberSlot([specs[i] ?? "creature"]) === 0) {
        const start = picked.length;
        if (best !== undefined) picked.push(best);
        if (topUpGroup(specs, legalOptions, picked, i, ranked, stateTargetFacts(state, this.registry), start)) break;
        continue;
      }
      // "Up to one target creature" with only the wrong side to point at is
      // a choice to point at nothing.
      const skip =
        isOptionalSpec(specs[i]) &&
        onlyWrongSide(state, this.playerId, fillable, polarity, specs[i], this.registry);
      picked.push(skip ? null : (best ?? null));
    }
    return picked;
  }

  /**
   * Whether a cast or activation could only be aimed at the wrong side of the
   * table — a counterspell with only our own spell on the stack, a Murder
   * with only our own creatures to kill, a +1/+1 counter with only the
   * opponents' creatures to put it on. Such an offer is left alone rather
   * than cast at whatever's legal. A slot whose spec names the side ("target
   * creature you control") is the card's choice, not a mistake, and an
   * optional slot can always be left empty.
   */
  private aimsOnlyAtWrongSide(
    state: GameState,
    offer: CastSpellLegal | ActivateAbilityLegal,
  ): boolean {
    if (offer.kind === "cast-spell" && offer.castModal !== undefined) {
      const aimable = this.aimableModes(state, offer).length;
      return offer.castModal.repeatModes === true && aimable > 0 ? false : aimable < offer.castModal.minModes;
    }
    if (offer.targetOptions.length === 0) return false;
    const polarities = offerPolarities(this.registry, offer, polarityBias(state, this.playerId));
    if (polarities === null) return false;
    return offer.targetOptions.some(
      (options, i) =>
        !isOptionalSpec(offer.targetSpecs[i]) &&
        onlyWrongSide(state, this.playerId, options, polarities[i] ?? "either", offer.targetSpecs[i], this.registry),
    );
  }

  /** The modes of a targeted modal spell that can be chosen and aimed at the
   * right side of the table: X damage "to target creature with flying" isn't
   * one when the only flyers are our own. */
  protected aimableModes(state: GameState, legal: CastSpellLegal): number[] {
    const cm = legal.castModal;
    if (cm === undefined) return [];
    const byMode = modalPolarities(this.registry, legal, polarityBias(state, this.playerId));
    return cm.modes
      .map((_mode, i) => i)
      .filter((i) => cm.modes[i].targetOptions.every((options) => options.length > 0))
      .filter((i) => !this.modeHarmsUs(state, legal, i))
      .filter(
        (i) =>
          !cm.modes[i].targetOptions.some(
            (options, slot) =>
              !isOptionalSpec(cm.modes[i].targetSpecs[slot]) &&
              onlyWrongSide(
                state,
                this.playerId,
                options,
                byMode?.[i]?.[slot] ?? "either",
                cm.modes[i].targetSpecs[slot],
                this.registry,
              ),
          ),
      );
  }

  /**
   * Whether mode `i` of a modal spell has no target and is worth less than
   * nothing to us as the board stands (`effectWorth`): Crux of Fate's
   * "destroy all Dragon creatures" with Dragons on our side alone. Such a
   * mode is never chosen, and a spell left without enough modes isn't cast.
   * Modes were picked by their targets only, so with none every mode passed
   * and the first was taken — and a search cut short by its clock plays this
   * bot's cast unscored (reported from a live game, 2026-11-14: nine of the
   * bot's own Dragons, no creature of an opponent's on the board). A mode
   * with a target is `aimableModes`' to judge; another face's isn't read.
   */
  private modeHarmsUs(state: GameState, legal: CastSpellLegal, i: number): boolean {
    const cm = legal.castModal;
    if (cm === undefined || legal.face !== undefined || !this.registry.has(legal.cardName)) return false;
    if (cm.modes[i].targetOptions.length > 0) return false;
    const effect = this.registry.get(legal.cardName).castModal?.modes[i]?.effect;
    return this.untargetedWorth(state, effect, legal.card) < 0;
  }

  /** What an effect with no targets is worth to us, cast now (`effectWorth`). */
  private untargetedWorth(state: GameState, effect: EffectSpec | null | undefined, source: ObjectId): number {
    return effectWorth(effect, {
      state,
      me: this.playerId,
      controller: this.playerId,
      targets: [],
      source,
      cards: this.registry,
    });
  }

  /**
   * Whether `offer` casts an instant or sorcery with no target that is worth
   * less than nothing to us as the board stands: a board wipe with only our
   * own creatures to take, a draw our library can't pay. This bot casts what
   * it can, and what it casts is what a search out of time plays
   * (`EvalBotController.unscoredCast`). Unknown effects are worth 0, so only
   * a harm `effectWorth` can name holds a spell back. A modal spell is
   * judged mode by mode (`modeHarmsUs`).
   */
  private harmsOnlyUs(state: GameState, offer: CastSpellLegal): boolean {
    if (offer.castModal !== undefined || offer.face !== undefined) return false;
    if (offer.targetOptions.length > 0 || !this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("instant") && !def.types.includes("sorcery")) return false;
    return this.untargetedWorth(state, def.effect, offer.card) < 0;
  }

  /**
   * Whether `offer` casts a spell that phases out every permanent we control
   * (Teferi's Protection) with nothing to save them from: no spell or
   * ability of an opponent's on the stack, and no opponent's attack under
   * way. Phased out, they don't exist until our next untap step (rule
   * 702.26b), so cast on our own turn it gives up the turn's attack and our
   * blockers for a round — the bot cast it in its own upkeep with an
   * opponent on 2 life, and attacked with nothing (reported from a live
   * game, 2026-11-14).
   *
   * The attack is one at us or a permanent of ours: any attack counted, and
   * the spell went at creatures sent at someone else. And v2 asks this too
   * (`listCandidates`): it had only v1's cast to hold, so the search cast
   * the Protection in the upkeep of the first opponent with creatures, at
   * 30 life as at 10, its rollout showing the attack that then didn't come
   * (Y'shtola's games, 2026-11-24).
   */
  protected holdsOwnPhaseOut(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || !this.savesOurBoard(offer)) return false;
    const me = this.playerId;
    const answering = state.zones.shared.stack.some((id) => {
      const object = state.objects[id];
      return object !== undefined && object.controller !== me;
    });
    if (answering) return false;
    if (activePlayerOf(state) === me) return true;
    if (state.turn.step !== "declare-attackers" && state.turn.step !== "declare-blockers") return true;
    return !state.zones.shared.battlefield.some((id) => this.attackCostsUs(state, id));
  }

  /** Whether `offer` casts a spell that takes our whole board, and us, out
   * of an attack's or a wipe's way: one that phases out every permanent we
   * control (Teferi's Protection). What `holdsOwnPhaseOut` holds for the
   * moment there is something to save them from. */
  protected savesOurBoard(offer: LegalAction): boolean {
    return offer.kind === "cast-spell" && phasesOutOurs(this.offerEffect(offer));
  }

  /**
   * The slot of `offer` that takes a card from a graveyard for us (a `take`
   * slot aimed at a graveyard: Reanimate, Animate Dead, Necromancy), and the
   * least a card there has to be worth (`targetValue`: its mana value)
   * before the spell is spent on it: {@link TAKE_FLOOR}, or
   * {@link TAKE_SHARE} of what the creatures on the battlefield cost on
   * average, whichever is more — those are what dies next. `null` when the
   * offer has no such slot, or when we're low enough on life that any body
   * is worth having now.
   *
   * A card in hand is a card, and a creature on the battlefield is worth
   * more than a card, so a reanimation spell was cast at whatever the
   * graveyards held: Reanimate on an opponent's one-mana Walking Bulwark on
   * the bot's fourth turn, with a table of Dragons still to die (reported
   * from a live game, 2026-11-14: "instead of waiting to get something
   * stronger"), and on its own Wood Elves in another. The search can't see
   * the better target: nothing in its rollouts dies and is brought back.
   */
  private takeSlot(state: GameState, offer: CastSpellLegal): { readonly slot: number; readonly least: number } | null {
    if (offer.castModal !== undefined || offer.face !== undefined) return null;
    if ((state.players[this.playerId]?.life ?? 0) <= TAKE_ANYTHING_AT || this.goesWithTheTurn(state, offer.card)) return null;
    const polarities = offerPolarities(this.registry, offer, polarityBias(state, this.playerId));
    if (polarities === null) return null;
    const slot = offer.targetSpecs.findIndex(
      (spec, i) => polarities[i] === "take" && typeof spec === "object" && spec.kind === "card-in-graveyard",
    );
    if (slot < 0) return null;
    let total = 0;
    let count = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.isToken === true) continue;
      if (!computeCharacteristics(state, this.registry, id).types.includes("creature")) continue;
      total += this.manaValueOf(object.cardName);
      count += 1;
    }
    const least = Math.max(TAKE_FLOOR, count === 0 ? 0 : (TAKE_SHARE * total) / count);
    const spec = offer.targetSpecs[slot];
    const reach = typeof spec === "object" && spec.kind === "card-in-graveyard" ? mostManaValue(spec.filter) : Infinity;
    return { slot, least: Math.min(least, TAKE_REACH_SHARE * reach) };
  }

  /** Whether `offer` is a reanimation spell with nothing in any graveyard
   * yet worth spending it on (`takeSlot`): held for a better target. */
  private holdsTakeForBetter(state: GameState, offer: CastSpellLegal): boolean {
    const take = this.takeSlot(state, offer);
    if (take === null) return false;
    return (offer.targetOptions[take.slot] ?? []).every(
      (option) => targetValue(state, this.registry, option) < take.least,
    );
  }

  /**
   * Whether `card` is ours to play this turn and no longer: exiled with leave
   * to play it "this turn" (Harnfel, Jeska's Will). It isn't kept by holding
   * it, so none of the rules that wait for a later turn hold it: Vivi
   * Ornitier's seat held an exiled Pongify for its target's own turn, four
   * lands open and a player on 2 life to its commander's trigger, and lost it
   * (a game read by eye, 2026-12-22).
   */
  protected goesWithTheTurn(state: GameState, card: ObjectId): boolean {
    const permission = state.objects[card]?.playPermission;
    return permission !== undefined && permission.player === this.playerId && endsThisTurn(permission.expiry);
  }

  /**
   * Whether `cast` could never be made in another player's turn by waiting for
   * it: its card goes with this turn (`goesWithTheTurn`), or is ours to cast
   * on our own turns alone, from where it is and by leave of a permanent that
   * says so (Kess, Dissident Mage's graveyard; the cards Valgavoth, Terror
   * Eater exiled). Kaalia's seat held an exiled creature with flash for an end
   * step it couldn't be cast in (the judge, 2026-12-22).
   */
  protected neverOnTheirTurn(
    state: GameState,
    cast: { readonly card: ObjectId; readonly via?: string; readonly graveyardGrant?: { readonly source: ObjectId } },
  ): boolean {
    if (this.goesWithTheTurn(state, cast.card)) return true;
    const from = cast.via === undefined ? undefined : PERMITTED_FROM[cast.via];
    if (from === undefined) return false;
    const me = this.playerId;
    const own = state.objects[cast.card]?.playPermission;
    if (own !== undefined && own.player === me) return own.yourTurnOnly === true;
    const leave = state.zones.shared.battlefield.flatMap((id) => {
      const source = state.objects[id];
      if (source === undefined || source.controller !== me) return [];
      if (cast.graveyardGrant !== undefined && cast.graveyardGrant.source !== id) return [];
      const name = rulesTextName(source);
      if (!this.registry.has(name)) return [];
      return this.registry.get(name).static.flatMap(({ mayPlay }) => (mayPlay?.from === from ? [mayPlay] : []));
    });
    return leave.length > 0 && leave.every((terms) => terms.yourTurnOnly === true);
  }

  /** Whether `action` casts a reanimation spell at a card worth less than
   * the spell is held for (`takeSlot`): a candidate v2's search leaves out,
   * so that it chooses among the targets worth taking. */
  protected takesTooLittle(state: GameState, offer: LegalAction, action: Action): boolean {
    if (offer.kind !== "cast-spell" || action.type !== "cast-spell") return false;
    const take = this.takeSlot(state, offer);
    if (take === null) return false;
    const target = action.targets?.[take.slot];
    return target !== null && target !== undefined && targetValue(state, this.registry, target) < take.least;
  }

  /**
   * Whether `card`, held in our hand rather than cast, would be one of the
   * cards we discard at this turn's cleanup (rule 514.1): the one way a hold
   * (`removesTooLittle`, `holdsCloneForMore`, `xTooSmall`) costs the card.
   * Only the active player discards, so never on another player's turn: we
   * play our own turn, its draw included, first. On ours, the hand is counted
   * as it will be at cleanup: less a land drop still to come, and less the
   * cheapest of the other spells the mana we could make now pays for, one
   * after another, while a main phase is left. Over our maximum hand size
   * then (`max-hand-size.ts`, as cleanup reads it: seven, none under
   * Reliquary Tower or Thought Vessel, less under an opponent's Jin-Gitaxias,
   * Core Augur), the cards we would give up are the ones cleanup's own choice gives
   * up (`leastUsefulTo`, as `chooseDiscards`): surplus lands and what's out
   * of reach go first, so a good card is held and a worse one goes.
   *
   * It used to be any hand past seven, whoever's turn and whatever else could
   * be played: such a hand cast Cyclonic Rift at a mediocre target rather than
   * discard a spare land (the user, 2026-11-28).
   */
  protected discardedIfHeld(state: GameState, card: ObjectId): boolean {
    if (this.goesWithTheTurn(state, card)) return true;
    const { rest, over } = this.keptBeside(state, card);
    return over > 0 && this.leastUsefulTo(state, this.playerId, [...rest, card], over).includes(card);
  }

  /** Whether `card` kept in our hand with its mana, rather than cast, has us
   * discard at this turn's cleanup, whichever card goes: one more than
   * casting it would. */
  protected keepingDiscards(state: GameState, card: ObjectId): boolean {
    return this.keptBeside(state, card, this.manaValueOf(state.objects[card]?.cardName ?? "")).over > 0;
  }

  /** What our hand comes to at this turn's cleanup with `card` held, as
   * `discardedIfHeld` counts it: the other cards in it, and how many we would
   * discard. `reserved` is mana kept for `card` meanwhile, which casts none of
   * the others. */
  private keptBeside(
    state: GameState,
    card: ObjectId,
    reserved = 0,
  ): { readonly rest: readonly ObjectId[]; readonly over: number } {
    const me = this.playerId;
    const hand = state.zones.perPlayer[me]?.hand ?? [];
    const others = hand.filter((id) => id !== card);
    if (activePlayerOf(state) !== me || !hand.includes(card)) return { rest: others, over: 0 };
    const most = maxHandSize(state, this.registry, me);
    if (hand.length <= most) return { rest: others, over: 0 };
    const rest = this.leftAtCleanup(state, others, manaPayableNow(state, this.registry, me) - reserved);
    return { rest, over: Math.max(0, rest.length + 1 - most) };
  }

  /** Of `cards` in our hand on our own turn, those still in it at its cleanup:
   * less a land drop still to come, and less the cheapest of the spells `mana`
   * pays for, one after another, while a main phase is left. */
  private leftAtCleanup(state: GameState, cards: readonly ObjectId[], mana: number): readonly ObjectId[] {
    const step = state.turn.step;
    if (step === "end" || step === "cleanup") return cards;
    const isLand = (id: ObjectId): boolean => {
      const object = state.objects[id];
      return object !== undefined && this.registry.has(object.cardName) && this.registry.get(object.cardName).types.includes("land");
    };
    const gone = new Set<ObjectId>();
    let left = mana;
    if (journalTotal(state, "land-played", this.playerId, "count") === 0) {
      const land = cards.find(isLand);
      if (land !== undefined) {
        gone.add(land);
        left += 1;
      }
    }
    const spells = cards
      .filter((id) => !isLand(id) && state.objects[id] !== undefined)
      .sort((a, b) => this.manaValueOf(state.objects[a].cardName) - this.manaValueOf(state.objects[b].cardName));
    for (const id of spells) {
      const cost = this.manaValueOf(state.objects[id].cardName);
      if (cost > left) break;
      left -= cost;
      gone.add(id);
    }
    return cards.filter((id) => !gone.has(id));
  }

  /**
   * How much of an {X} that draws a card for each is worth paying (Well of
   * Lost Dreams), of the `most` we can: a card each for those our hand can
   * hold at this turn's cleanup and next to nothing for the rest, less the
   * mana, what that mana would cast this turn, and the life an opponent takes
   * for each (`drawToll`). On another player's turn neither the hand's size nor
   * its spells count: the mana comes back before either matters.
   *
   * It was always the most. Oloro's seat, at 229 life, paid fourteen mana in
   * its draw step, turn after turn, discarded eleven cards and then fourteen,
   * and never cast the Felidar Sovereign among them (a game read by eye,
   * 2026-12-22).
   */
  private drawsWorthPaying(state: GameState, most: number): number {
    const me = this.playerId;
    const own = activePlayerOf(state) === me;
    const hand = state.zones.perPlayer[me]?.hand ?? [];
    const toll = drawToll(state, this.registry, me);
    const mana = own ? manaPayableNow(state, this.registry, me) : 0;
    const room = own ? maxHandSize(state, this.registry, me) : Infinity;
    const over = own && (state.turn.step === "end" || state.turn.step === "cleanup");
    const costs = over ? [] : this.costsInHand(state);
    const kept = own ? mostSpent(costs, mana) : 0;
    let best = 0;
    let bestWorth = 0;
    for (let x = 1; x <= most; x += 1) {
      const past = own ? Math.min(x, Math.max(0, this.leftAtCleanup(state, hand, mana - x).length + x - room)) : 0;
      const worth =
        2 * (x - past) +
        PAST_HAND_WORTH * past +
        costWorth(state, me, { mana: `{${x}}`, life: toll * x }) -
        (own ? SPELL_DELAY_PER_MANA * (kept - mostSpent(costs, mana - x)) : 0);
      if (toll * x >= (state.players[me]?.life ?? 0) && toll > 0) break;
      if (worth > bestWorth) {
        best = x;
        bestWorth = worth;
      }
    }
    return best;
  }

  /** The mana values of the spells our hand holds, and of our commanders in the
   * command zone, their tax with them. */
  private costsInHand(state: GameState): number[] {
    const me = this.playerId;
    const costs: number[] = [];
    for (const id of state.zones.perPlayer[me]?.hand ?? []) {
      const name = state.objects[id]?.cardName ?? "";
      if (this.registry.has(name) && !this.registry.get(name).types.includes("land")) costs.push(this.manaValueOf(name));
    }
    for (const id of state.zones.shared.command) {
      const object = state.objects[id];
      if (object === undefined || object.owner !== me || object.isCommander !== true) continue;
      costs.push(this.manaValueOf(object.cardName) + 2 * (state.players[me].commanderCastCounts[object.cardName] ?? 0));
    }
    return costs;
  }

  /**
   * Whether `action` casts an instant or sorcery whose removal (a `harm`
   * slot of decisive weight, destroy or exile, or one dealt damage that
   * kills what it is aimed at) is aimed at an
   * opponent's creature worth less than {@link REMOVAL_FLOOR} — a Grizzly
   * Bears, on `value`'s scale (`targetValue`; v2 passes its own, which
   * counts how much of an engine the creature is). Held for a target worth
   * the card, as a reanimation spell is (`takeSlot`), and for the same
   * reason: a card in hand is an average card, anything it kills is a gain
   * over that, and a rollout never shows the threat that comes later.
   * Abrupt Decay went at a 1/1 Army token and Collective Resistance at a
   * one-mana 0/3 (a live game, 2026-11-14; `earlyRemoval` holds removal
   * only through the first rounds).
   *
   * Not held from a creature that is attacking us (the removal is a block),
   * when held it would be discarded (`discardedIfHeld`), or at
   * {@link TAKE_ANYTHING_AT} life or less. A noncreature target is left to
   * the search: a Sol Ring is worth a card whatever it cost.
   *
   * Four things changed on 2026-12-19, after 100 games showed removal spent
   * as soon as it was drawn (`docs/plans/removal-policy-review.md`: three in
   * five by the caster's sixth turn, and after a creature worth under 9
   * something worth 8 more came down within two rounds, no removal left for
   * it, seven times in ten). The floor is a 4/4 for five, where it was a
   * Grizzly Bears. An instant waits for any creature to attack us, where it
   * waited only for a vanilla one. A commander is held from as any creature
   * is: it comes back for two more mana, and a third of all removal went at
   * one. And a mana creature is a creature like any other: it was past the
   * floor until round 6, and Swords to Plowshares went at a turn-one
   * Llanowar Elves (the user's ask of 2026-10-04, reversed by the user
   * 2026-12-19). A mana rock is still the search's to judge.
   *
   * A spell that takes the creature (`gain-control`, or an Aura's "you
   * control enchanted creature") is the same slot at a higher floor
   * ({@link STEAL_FLOOR}).
   */
  protected removesTooLittle(
    state: GameState,
    offer: LegalAction,
    action: Action,
    value: (state: GameState, registry: CardRegistry, ref: TargetRef) => number = targetValue,
  ): boolean {
    if (offer.kind !== "cast-spell" || action.type !== "cast-spell" || offer.face !== undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    const aura = (def.subtypes ?? []).includes("Aura") && def.controlEnchanted === true;
    if (!aura && !def.types.includes("instant") && !def.types.includes("sorcery")) return false;
    const me = this.playerId;
    if ((state.players[me]?.life ?? 0) <= TAKE_ANYTHING_AT) return false;
    if (this.discardedIfHeld(state, offer.card)) return false;
    // A spell that comes back isn't a card spent on its target, so there is
    // nothing to hold it for: Spit Flame returns each time a Dragon enters.
    // Held as a one-shot card is (once burn came under the floor), a
    // Lathliss seat kept it from five creatures the old rules burned, to no
    // gain (the removal judge, 2026-12-19).
    if (returnsItself(def)) return false;
    // Taking a creature is paid back by the creature: a Control Magic has a
    // floor of its own (`STEAL_FLOOR`).
    const floor = stealsATarget(def) ? STEAL_FLOOR : REMOVAL_FLOOR;
    // An instant can wait for a creature to attack us, and is held from a
    // bigger one for that: while the opponents hold cards there is a worse
    // one to come, and the instant still in hand is the answer to it. Any
    // creature since 2026-12-19, where it was one that is a body and nothing
    // more: of 249 instants in 100 games, 173 were cast in the caster's own
    // main phase and one at a creature attacking it. What a creature's
    // ability is worth is in `value` (v2's counts how much of an engine it is).
    const waitsForAttack =
      !stealsATarget(def) &&
      def.types.includes("instant") &&
      state.turnOrder.some((p) => p !== me && !state.players[p].hasLost && state.zones.perPlayer[p].hand.length > 0);
    // Its controller keeps two of it: Kefka's bot cast Saw in Half at Nekusar,
    // the Mindrazer, who went on as a 1/2 (2026-12-16).
    if (
      leavesCopies(def) &&
      (action.targets ?? []).some(
        (t) => t?.kind === "object" && state.objects[t.object]?.controller !== me && state.objects[t.object]?.attacking === null,
      )
    ) {
      return true;
    }
    // A target's verdict: held from or not (`true` / `false`), or for an
    // opponent's creature what it is worth against the floor it is read on.
    const judge = (
      target: TargetRef | null | undefined,
      /** For a slot that only burns: the damage it is dealt. */
      damage?: number,
    ): boolean | { readonly worth: number; readonly floor: number } => {
      if (target === null || target === undefined || target.kind !== "object") return false;
      const object = state.objects[target.object];
      // Whatever the game turns on is worth the card, a spell on its way too:
      // Triskaidekaphile is a 1/3 for two, and wins at the next upkeep.
      if (object?.controller !== me && decidesTheGame(state, this.registry, target.object) >= DECIDES_NOW) return false;
      // A counterspell at a spell below `COUNTER_FLOOR`: Negate went at an
      // Arcane Signet and Counterspell at a two-mana creature (watched in a
      // bot game, 2026-11-14). Not at a commander, nor at a spell aimed at
      // us or something of ours — countering that is protection.
      if (object !== undefined && object.zone === "stack") {
        if (object.kind !== "card" || object.controller === me || object.isCommander === true) return false;
        // With every opponent's hand empty there is no better spell to wait
        // for (the gate's "counters a Grizzly Bears when every hand is empty").
        const cardsToCome = state.turnOrder.some(
          (p) => p !== me && !state.players[p].hasLost && state.zones.perPlayer[p].hand.length > 0,
        );
        if (!cardsToCome) return false;
        const atUs = (object.targets ?? []).some(
          (aimed) =>
            aimed !== undefined &&
            aimed !== null &&
            (aimed.kind === "player" ? aimed.player === me : state.objects[aimed.object]?.controller === me),
        );
        if (atUs) return false;
        if (this.manaValueOf(object.cardName) < COUNTER_FLOOR) return true;
        // A creature spell that is a body and nothing more, below
        // `COUNTER_BODY_FLOOR`: Counterspell, and Force of Will with a card
        // pitched to it, went at a vanilla 3/3 for three while every
        // opponent held four cards (a player's report, 2026-11-25).
        const body = this.plainBodyWorth(printedCardName(object));
        return body !== null && body < COUNTER_BODY_FLOOR;
      }
      if (object === undefined || object.zone !== "battlefield" || object.controller === me) return false;
      // Attacking us, or a planeswalker or battle we defend: the removal is a
      // block. Attacking someone else it is their problem, and the spell is
      // held as it is from a creature that stayed home.
      if (object.attacking !== null && defendingPlayerOf(state, object.attacking) === me) return false;
      const now = computeCharacteristics(state, this.registry, target.object);
      if (!now.types.includes("creature")) return false;
      // Burn is removal only where it kills. Short of that the search
      // decides: a Lightning Bolt that finishes what a block began.
      if (damage !== undefined && damage < (now.toughness ?? 0) - object.damageMarked) return false;
      return { worth: value(state, this.registry, target), floor: waitsForAttack ? INSTANT_REMOVAL_FLOOR : floor };
    };
    const tooLittle = (target: TargetRef | null | undefined): boolean => {
      const verdict = judge(target);
      return typeof verdict === "boolean" ? verdict : verdict.worth < verdict.floor;
    };
    // "You control enchanted creature" (Control Magic): the Aura's one slot.
    if (aura) return tooLittle(action.targets?.[0]);
    if (this.bouncesTooLittle(state, offer, action, def)) return true;
    const verdicts = this.removalAims(state, action).map(({ target, damage }) => judge(target, damage));
    if (verdicts.length <= 1) return verdicts.some((verdict) => (typeof verdict === "boolean" ? verdict : verdict.worth < verdict.floor));
    // A spell that takes several things is one card for all of them. Read
    // one target at a time (and a group by its first member alone), Reckless
    // Spite waited for a creature that cleared the floor by itself, though
    // it takes two. With something among them that has no price here (a
    // noncreature permanent, a creature attacking us), the search decides:
    // Casualties of War isn't a trade of a card for a creature.
    if (verdicts.some((verdict) => verdict === true)) return true;
    let worth = 0;
    let least = 0;
    for (const verdict of verdicts) {
      if (typeof verdict === "boolean") return false;
      worth += verdict.worth;
      least = Math.max(least, verdict.floor);
    }
    return worth < least;
  }

  /**
   * Every target `action`'s removal is aimed at: the targets of each slot the
   * spell destroys, exiles or bounces (a `harm` slot of decisive weight), and
   * of each it deals an amount of damage that can be told (`damage`:
   * Lightning Bolt's 3, Fireball's X), a group's members each ("destroy two
   * target creatures" is one slot, `targetSpans`). `slotStrengths` reads
   * damage as less than decisive, so until 2026-12-19 no burn spell was ever
   * held: Abrade went at a Fyndhorn Elves and Lightning Bolt at a 2/1 (the
   * removal census).
   */
  private removalAims(
    state: GameState,
    action: Extract<Action, { readonly type: "cast-spell" }>,
  ): { readonly target: TargetRef; readonly damage: number | undefined }[] {
    const board = { state, registry: this.registry, you: this.playerId };
    // A fight or a bite (`fightsIn`): the slot it hits, with the slot whose
    // creature does the hitting and what the spell adds to it first.
    const bitten = new Map<number, { readonly by: number; readonly bonus: number }>();
    let before = 0;
    const slots = actionTexts(state, this.registry, action).flatMap(({ effect, targets }) => {
      const strengths = slotStrengths(effect, targets.length, undefined, targets);
      const dealt = effectSlotDamage(effect, action.xValue ?? 0, board, action.card);
      for (const fight of fightsIn(effect)) bitten.set(before + fight.b, { by: before + fight.a, bonus: fight.bonus });
      before += targets.length;
      return targets.map((spec, i) => ({ spec, strength: strengths[i] ?? null, dealt: dealt[i] }));
    });
    const chosen = action.targets ?? [];
    const spans = targetSpans(
      slots.map((slot) => slot.spec),
      chosen,
    );
    return slots.flatMap((slot, i) => {
      const span = spans[i];
      if (span === undefined) return [];
      // Removal by our own creature's power: Bite Down went at a Fyndhorn
      // Elves and Kapow! at a token, a fight being no slot of decisive weight
      // and no damage `effectSlotDamage` can tell (the removal census,
      // 2026-12-19). Read as burn for that much, so it is held from a
      // creature under the floor as Lightning Bolt is, and where it doesn't
      // kill the search decides.
      const bite = bitten.get(i);
      const biter = bite === undefined ? undefined : chosen[spans[bite.by]?.start ?? -1];
      if (bite !== undefined && biter !== undefined && biter !== null && biter.kind === "object") {
        const power = (computeCharacteristics(state, this.registry, biter.object).power ?? 0) + bite.bonus;
        return chosen
          .slice(span.start, span.start + span.members)
          .flatMap((target) => (target === null || target === undefined ? [] : [{ target, damage: power }]));
      }
      if (slot.strength === null || slot.strength.polarity !== "harm") return [];
      const damage = slot.strength.weight === 2 ? undefined : slot.dealt;
      if (slot.strength.weight !== 2 && damage === undefined) return [];
      return chosen
        .slice(span.start, span.start + span.members)
        .flatMap((target) => (target === null || target === undefined ? [] : [{ target, damage }]));
    });
  }

  /**
   * Whether `action` casts an instant whose removal can wait for its moment,
   * and this window isn't it (`instantsWait`). The removal census
   * (2026-12-19, `docs/plans/removal-policy-review.md`): 68% of the bots'
   * instant removal was cast in the caster's own main phase with nothing on
   * the stack, and one of 248 in another player's end step. Cast there it
   * does nothing a later cast would not, and gives up answering an attack
   * or taking something better that comes down in between.
   *
   * Its moments: the creature is attacking us or blocking one of ours (the
   * removal is a block, or saves the attacker); something on the stack is
   * the creature's doing or is being done to it; or it is the end step of
   * the turn before ours, when the mana is gone otherwise
   * (`isEndOfTurnBeforeOurs`). Never held from a creature `atOnce` names:
   * v2's is an engine, whose every turn alive is the reason to kill it now,
   * where a body however big is a problem only once it is pointed at us
   * (by what the creature was worth in all, the first cut, Sheoldred waited
   * a round and a vanilla 8/8 died at once). Nor at {@link TAKE_ANYTHING_AT}
   * life, nor when the card would be discarded, nor while a spell-count
   * payoff of ours waits for the spell. A noncreature target, a player and
   * burn that doesn't kill are the search's, as for `removesTooLittle`.
   *
   * v2 scores such a cast as it does any, and where it is the best play
   * keeps it and its mana instead (`EvalBotController`'s `instantHeld`);
   * v1 only doesn't cast it.
   */
  protected waitsForItsMoment(
    state: GameState,
    offer: LegalAction,
    action: Action,
    atOnce: (state: GameState, registry: CardRegistry, ref: TargetRef) => boolean = () => false,
  ): boolean {
    if (!this.instantsWait) return false;
    if (offer.kind !== "cast-spell" || action.type !== "cast-spell" || offer.face !== undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("instant") || returnsItself(def)) return false;
    const me = this.playerId;
    if ((state.players[me]?.life ?? 0) <= TAKE_ANYTHING_AT) return false;
    if (this.discardedIfHeld(state, offer.card) || this.neverOnTheirTurn(state, offer)) return false;
    if (this.isEndOfTurnBeforeOurs(state)) return false;
    // A payoff of ours that counts spells is waiting for this one (Shiko's
    // Flurry copies the turn's second): cast now, it does what a later cast
    // would not. The same for one that pays only now (`castPayoffNow`).
    if (spellCountPayoffWaiting(state, this.registry, me) || castPayoffNow(state, this.registry, me)) return false;
    const onStack = (id: ObjectId): boolean =>
      state.zones.shared.stack.some((entry) => {
        const object = state.objects[entry];
        if (object === undefined) return false;
        return object.sourceObjectId === id || (object.targets ?? []).some((t) => t?.kind === "object" && t.object === id);
      });
    let aims = 0;
    for (const { target, damage } of this.removalAims(state, action)) {
      if (target.kind !== "object") return false;
      const object = state.objects[target.object];
      if (object === undefined || object.zone !== "battlefield" || object.controller === me) return false;
      const now = computeCharacteristics(state, this.registry, target.object);
      if (!now.types.includes("creature")) return false;
      if (damage !== undefined && damage < (now.toughness ?? 0) - object.damageMarked) return false;
      if (object.attacking !== null && defendingPlayerOf(state, object.attacking) === me) return false;
      if (object.blocking !== null && state.objects[object.blocking]?.controller === me) return false;
      if (onStack(target.object)) return false;
      if (atOnce(state, this.registry, target)) return false;
      // Felidar Sovereign wins without attacking (`decidesTheGame`).
      if (decidesTheGame(state, this.registry, target.object) >= DECIDES_NOW) return false;
      aims += 1;
    }
    return aims > 0;
  }

  /**
   * Whether `offer` casts a creature with flash before the moment for it: the
   * end of the turn before ours (`isEndOfTurnBeforeOurs`), where it attacks no
   * later than one cast in our own main phase, no sorcery meets it, and the
   * mana has been open for everything else in between. The bots cast every one
   * in the main phase it was drawn in: Hullbreaker Horror for seven of eight
   * lands, with Beast Within in hand (twice in eight games read by eye,
   * 2026-12-22).
   *
   * Or while an attack on us is under way, which it may block. Never held: one
   * with haste, one that enters with something to aim or that lasts the turn
   * (Snapcaster Mage), one that draws, makes tokens or the like for as long as
   * it is out (`engineWorthDeployed`), or any at {@link TAKE_ANYTHING_AT}
   * life. Whether its mana kept back costs us a card is asked of the best play
   * alone (`keepingDiscards`).
   */
  protected flashCreatureWaits(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || offer.face !== undefined || !this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("creature") || !def.keywords.includes("flash") || def.keywords.includes("haste")) return false;
    const me = this.playerId;
    if (this.isEndOfTurnBeforeOurs(state) || (state.players[me]?.life ?? 0) <= TAKE_ANYTHING_AT) return false;
    if (this.neverOnTheirTurn(state, offer)) return false;
    if (spellCountPayoffWaiting(state, this.registry, me) || castPayoffNow(state, this.registry, me)) return false;
    const entersWith = def.triggered.some(
      (t) =>
        t.trigger.on === "enters-battlefield" &&
        "who" in t.trigger &&
        t.trigger.who === "self" &&
        (t.targets.length > 0 || onlyUntilEndOfTurn(t.effect)),
    );
    if (entersWith) return false;
    const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost).length;
    if (engineWorthDeployed(this.registry, def, opponents) > 0) return false;
    return !state.zones.shared.battlefield.some((id) => {
      const attacking = state.objects[id]?.attacking;
      return attacking !== null && attacking !== undefined && defendingPlayerOf(state, attacking) === me;
    });
  }

  /**
   * Whether `action` is a one-target bounce ("return target … to its owner's
   * hand", the spell's whole effect) at an opponent's permanent whose mana
   * value is no more than the spell's own: its owner casts it again for what
   * the bounce cost us, and we are a card down. In a kept game (MDNZC,
   * 2026-11-28) a Bracket 4 Oloro deck spent Cyclonic Rift, not overloaded, on
   * an untapped Mana Vault on its second turn, with Fellwar Stone in hand, and
   * the Vault was back two turns later for one mana. A rollout ends before
   * the owner's turn, so it never sees the card come back.
   *
   * Not held from a token (it ceases to exist, rule 111.7), a commander, an
   * attacking creature (the bounce is a block), a permanent with counters on
   * it or anything attached to it (both are lost), or one something on the
   * stack is aimed at (an answer to that: Rift on a creature in response to an
   * Aura). Anything at all on the stack used to let it go, so two of the
   * three Rifts in eight games went at a Land Tax over its own upkeep trigger
   * and at a Thought Vessel over another player's creature spell (read by eye,
   * 2026-12-22). An overloaded cast takes no targets, so it's never this, nor
   * is a kicked Into the Roil, which draws the card it costs.
   */
  private bouncesTooLittle(state: GameState, offer: LegalAction, action: Action, def: CardDefinition): boolean {
    if (offer.kind !== "cast-spell" || action.type !== "cast-spell" || offer.castModal !== undefined) return false;
    const [text, ...more] = actionTexts(state, this.registry, action);
    const effect = text?.effect;
    if (more.length > 0 || effect?.kind !== "return-to-hand" || typeof effect.target !== "number") return false;
    const target = action.targets?.[effect.target];
    if (target === null || target === undefined || target.kind !== "object") return false;
    const aimedAt = (id: ObjectId): boolean =>
      (state.objects[id]?.targets ?? []).some((ref) => ref?.kind === "object" && ref.object === target.object);
    if (state.zones.shared.stack.some(aimedAt)) return false;
    const object = state.objects[target.object];
    if (object === undefined || object.zone !== "battlefield" || object.controller === this.playerId) return false;
    if (object.isToken || object.attacking !== null) return false;
    // A cheap commander is cast again for as little, where Rift is kept.
    if (object.isCommander === true && def.overload === null) return false;
    if (Object.values(object.counters).some((amount) => (amount ?? 0) > 0)) return false;
    if (state.zones.shared.battlefield.some((id) => state.objects[id]?.attachedTo === object.id)) return false;
    // One that can be overloaded later is worth the whole table's board then,
    // so a small permanent isn't worth it now: Cyclonic Rift went at a 2/2
    // for three on five lands, twice in one game (a person's turns played by
    // the bot, URAJ2-2, 2026-12-17).
    const body = computeCharacteristics(state, this.registry, object.id).types.includes("creature");
    const least = Math.max(body && def.overload !== null ? OVERLOAD_WAITS_FOR : 0, this.manaValueOf(offer.cardName));
    return this.manaValueOf(printedCardName(object)) <= least;
  }

  /**
   * What a creature card is worth as a body alone, on `targetValue`'s scale
   * (a vanilla 3/3 for three is 9), or `null` for a card that isn't a
   * creature or does anything else at all: an ability of any kind, a
   * trigger, a static, an effect as it enters. Those are left to the search.
   * Evergreen keywords count one each, as `targetValue` counts them.
   */
  private plainBodyWorth(name: string): number | null {
    if (!this.registry.has(name)) return null;
    const def = this.registry.get(name);
    if (!def.types.includes("creature") || typeof def.power !== "number" || typeof def.toughness !== "number") return null;
    if (def.activated.length > 0 || def.triggered.length > 0 || def.static.length > 0) return null;
    if (def.effect !== null || def.resolve !== null) return null;
    return 1.5 * def.power + def.toughness + 0.5 * this.manaValueOf(name) + def.keywords.length;
  }

  /**
   * Whether `offer` casts a creature that enters as a copy of a permanent
   * (Clone, Phyrexian Metamorph — `copyOnEnter`) with nothing on the
   * battlefield yet worth copying: the best permanent its filter allows is
   * below {@link STEAL_FLOOR}, or there is none (and it enters as itself, a
   * 0/0). Held as a reanimation spell is (`takeSlot`); the copy is chosen
   * as it enters, so there is no target to weigh.
   */
  protected holdsCloneForMore(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || offer.face !== undefined || !this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (def.copyOnEnter === null || !def.types.includes("creature")) return false;
    // What it may copy turns on the mana spent on it (Mockingbird): read
    // before the cast, that is nothing, and it was held for good.
    if (JSON.stringify(def.copyOnEnter.filter).includes("manaSpentOf")) return false;
    const me = this.playerId;
    if ((state.players[me]?.life ?? 0) <= TAKE_ANYTHING_AT) return false;
    if (this.discardedIfHeld(state, offer.card)) return false;
    let best = 0;
    for (const id of state.zones.shared.battlefield) {
      let matches = false;
      try {
        matches = matchesFilter(state, this.registry, id, def.copyOnEnter.filter, { you: me });
      } catch {
        // A filter read off the entering permanent (Mockingbird's mana
        // spent): not answerable here, so nothing is held on its account.
        return false;
      }
      if (matches) best = Math.max(best, targetValue(state, this.registry, { kind: "object", object: id }));
    }
    return best < STEAL_FLOOR;
  }

  /**
   * Whether `action` casts a spell with X in its cost for too small an X: an
   * instant or sorcery below {@link X_FLOOR}, a permanent at 0. This bot and
   * v2's candidates cast an X spell at the most the mana pays, whatever
   * that is — Progenitor Exarch for X = 0 on three lands (watched in a bot
   * game, 2026-11-14), a Fireball for 1. Not held where it kills a player
   * it's aimed at, when held it would be discarded (`discardedIfHeld`), or at {@link TAKE_ANYTHING_AT} life or
   * less; X counted in sacrifices or counters removed isn't mana and isn't
   * read.
   */
  protected xTooSmall(state: GameState, offer: LegalAction, action: Action): boolean {
    if (offer.kind !== "cast-spell" || action.type !== "cast-spell") return false;
    if (offer.xCost === undefined || action.xValue === undefined || !this.registry.has(offer.cardName)) return false;
    if (offer.xCost.sacrifice === true || offer.xCost.removesCounters === true) return false;
    const me = this.playerId;
    // Neither way out for an X paid in life (Fire Covenant): low on life is
    // the worst time to spend any on a small one, and a full hand no reason.
    if (offer.xCost.paidInLife !== true) {
      if ((state.players[me]?.life ?? 0) <= TAKE_ANYTHING_AT) return false;
      if (this.discardedIfHeld(state, offer.card)) return false;
    }
    const def = this.registry.get(offer.cardName);
    // Syncopate's X is a payment it asks for: X = 2 at a tapped-out player's
    // spell counters it as surely as X = 10, and the floor held it from a
    // 10/10 (a probe, 2026-12-11). Whether X is enough is the search's.
    if (xIsAPayment(def.effect)) return false;
    const spell = def.types.includes("instant") || def.types.includes("sorcery");
    const x = action.xValue;
    // The floor is on the mana that goes into X: {X}{X}{X}{R}{R} for an X of
    // one is 5 damage for five mana, and Crackle with Power waited for an X
    // of three, eleven mana (the card census, 2026-12-16).
    const pips = def.manaCost?.split("{X}").length ?? 1;
    if (x * Math.max(1, pips - 1) >= (spell ? X_FLOOR : 1)) return false;
    // A board wipe's X is as big as what it is cast at: Toxic Deluge for two
    // life takes three Grizzly Bears as surely as for three.
    if (massWorthAt(state, this.registry, me, offer, action.targets ?? [], x) >= MASS_X_FLOOR) return false;
    const kills = (action.targets ?? []).some(
      (target) =>
        target !== null &&
        target !== undefined &&
        target.kind === "player" &&
        target.player !== me &&
        (state.players[target.player]?.life ?? Infinity) <= x,
    );
    return !kills;
  }

  /**
   * Whether `offer` casts an instant that searches our library for a card
   * and puts it on top (Vampiric, Worldly, Mystical and Enlightened Tutor)
   * at any time but the end of the turn before ours. Cast then, the card is
   * drawn in our next draw step all the same, and until then the tutor is
   * still in hand to find whatever the turn round turns out to need; cast
   * in our own main phase it sits on top of the library for a whole round.
   */
  protected holdsTopTutor(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || offer.face !== undefined || offer.castModal !== undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("instant") || !searchesToTop(def.effect) || this.neverOnTheirTurn(state, offer)) return false;
    return !this.isEndOfTurnBeforeOurs(state);
  }

  /**
   * Whether `offer` casts a spell at a moment only something lending it flash
   * allows (Borne Upon a Wind, Leyline of Anticipation) that the same main
   * phase will offer again: ours, with something on the stack. Nothing is
   * gained over waiting for it to resolve, and what it does is known by then.
   * With such a card out, the search priced the whole hand each time one of
   * our own triggers was about to resolve: 132 s of one game (2026-12-15).
   */
  protected waitsForTheStack(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || state.zones.shared.stack.length === 0) return false;
    if (activePlayerOf(state) !== this.playerId) return false;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    return !def.types.includes("instant") && !def.keywords.includes("flash");
  }

  /**
   * Whether `offer` casts a tutor to the top of our library at the moment
   * to cast it: the instant `holdsTopTutor` has held, at the end of the turn
   * before ours; a sorcery in our own main phase on an empty stack. Only
   * with something to find, and where the seat knows the card on top of its
   * library (`knownTop`: one an earlier search put there), with something
   * its hand wants more than that: a second search shuffles the first one's
   * find away.
   *
   * What a search plays when it would otherwise pass. The evaluation prices
   * a tutor that puts its card into the hand (`bot/hand-worth.ts`); one that
   * puts it on top of the library is a plain card in hand and nothing once
   * cast, so the search scored the cast as a card lost and passed. With
   * `holdsTopTutor` keeping it for this one window, Worldly Tutor and
   * Vampiric Tutor were never cast at all: Worldly Tutor sat in a hand for
   * two turns round while its deck died (Lathril's games, 2026-11-24). They
   * had been cast by a rule that went when hand tutors were priced
   * (`isCantripDue`, 2026-11-10).
   */
  protected isTopTutorDue(state: GameState, offer: LegalAction, knownTop?: ObjectId): boolean {
    if (offer.kind !== "cast-spell" || offer.face !== undefined || offer.castModal !== undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    const search = topSearchOf(def.effect);
    // Nor Doomsday, a tutor for five cards with the rest of the library
    // exiled for them: v2 scored it forty points under passing, and this cast
    // it on turn five (`bot:strength`, 2026-12-30).
    if (search === null || exilesTheRest(def.effect)) return false;
    const me = this.playerId;
    if (def.types.includes("instant")) {
      if (!this.isEndOfTurnBeforeOurs(state)) return false;
    } else if (
      state.zones.shared.stack.length > 0 ||
      activePlayerOf(state) !== me ||
      (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main")
    ) {
      return false;
    }
    const library = state.zones.perPlayer[me]?.library ?? [];
    const wanted = this.wantedInHand(state);
    let best = -Infinity;
    for (const id of library) {
      if (matchesFilter(state, this.registry, id, search.filter, { you: me })) best = Math.max(best, wanted(id));
    }
    if (best === -Infinity) return false;
    return knownTop === undefined || library[0] !== knownTop || best > wanted(knownTop);
  }

  /** Whether this bot's own cast of `offer`, aimed as it would aim it, is
   * removal at too small a creature (`removesTooLittle`), or an instant's
   * whose moment hasn't come (`waitsForItsMoment`). */
  private holdsRemovalForMore(state: GameState, offer: CastSpellLegal): boolean {
    if (offer.targetOptions.length === 0 && offer.castModal === undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (!def.types.includes("instant") && !def.types.includes("sorcery") && def.controlEnchanted !== true) return false;
    const action = this.toCastSpell(state, offer);
    return this.removesTooLittle(state, offer, action) || this.waitsForItsMoment(state, offer, action);
  }

  /**
   * Whether `action` aims a counter at a spell (or ability) that this spell
   * can't counter (rule 701.6a): one that can't be countered, printed or
   * granted (`spellCantBeCountered`, which reads a grant's "by blue spells"
   * against this spell), or cast with Cavern of Souls' mana
   * (`GameObject.uncounterable`). It's a legal target and the counter does
   * nothing to it, so the card is thrown away: the strong Y'shtola deck's bot
   * exiled a blue card to Force of Will a Dragonlord Dromoka out of time, v1's
   * cast going out unscored (a live game, 2026-11-24, `docs/bot-misplays.md`).
   * Read off the effect, a `counter` at the slot, so copying or redirecting
   * such a spell is still cast; a modal spell's chosen modes are read in
   * turn, their slots one after another.
   */
  protected countersNothing(state: GameState, offer: LegalAction, action: Action): boolean {
    if (offer.kind !== "cast-spell" || action.type !== "cast-spell" || offer.face !== undefined) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    const parts: { readonly effect: unknown; readonly slots: number }[] =
      offer.castModal !== undefined
        ? (action.modes ?? []).flatMap((index) => {
            const mode = def.castModal?.modes[index];
            return mode === undefined ? [] : [{ effect: mode.effect, slots: mode.targets?.length ?? 0 }];
          })
        : [{ effect: def.effect, slots: def.targets?.length ?? 0 }];
    const counterer = state.objects[action.card];
    let offset = 0;
    for (const part of parts) {
      for (const slot of counterSlots(part.effect)) {
        const target = action.targets?.[offset + slot];
        if (target === null || target === undefined || target.kind !== "object") continue;
        const object = state.objects[target.object];
        if (object === undefined || object.zone !== "stack") continue;
        if (object.uncounterable === true || spellCantBeCountered(state, this.registry, object, counterer)) return true;
      }
      offset += part.slots;
    }
    return false;
  }

  /** Whether this bot's own cast of `offer`, aimed as it would aim it,
   * counters nothing (`countersNothing`). */
  private holdsCounterForNothing(state: GameState, offer: CastSpellLegal): boolean {
    if (offer.targetOptions.length === 0 && offer.castModal === undefined) return false;
    return this.countersNothing(state, offer, this.toCastSpell(state, offer));
  }

  /** Whether this bot's own cast of `offer` is an X spell at too small an X
   * (`xTooSmall`), or a permanent with nothing on it but the counters it is
   * kicked for, unkicked: Everflowing Chalice went down on turn one with none
   * (`bot:commanders`, 2026-12-30). */
  private holdsXForMore(state: GameState, offer: CastSpellLegal): boolean {
    if (offer.xCost === undefined) {
      if (offer.kicked === true || !this.registry.has(offer.cardName)) return false;
      const def = this.registry.get(offer.cardName);
      return (
        def.kicker?.multi === true &&
        !def.types.includes("creature") &&
        def.static.some((s) => s.replacement?.event === "enters-battlefield" && JSON.stringify(s.replacement).includes('"times-kicked"'))
      );
    }
    const cast = this.toCastSpell(state, offer);
    return this.xTooSmall(state, offer, cast) || this.xBuysNothing(state, offer, cast);
  }

  /** Whether `action` is an X spell cast for an X of 0 that does nothing: a
   * creature printed with toughness 0 that enters as no copy (Walking
   * Ballista), or an instant or sorcery with nothing aimed at and nothing
   * swept away (Torment of Hailfire). `xTooSmall` lets any X through when we
   * are low on life or would discard the card, but this one is no body and no
   * removal either. */
  private xBuysNothing(state: GameState, offer: CastSpellLegal, action: Action): boolean {
    if (action.type !== "cast-spell" || action.xValue !== 0 || offer.xCost?.sacrifice === true || offer.xCost?.removesCounters === true) return false;
    if (!this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (def.types.includes("creature")) return def.toughness === 0 && def.copyOnEnter === null;
    if (!def.types.includes("instant") && !def.types.includes("sorcery")) return false;
    const targets = action.targets ?? [];
    return targets.every((target) => target === null) && massWorthAt(state, this.registry, this.playerId, offer, targets, 0) <= 0;
  }

  /** Which modes of a targeted modal spell to choose: as many as allowed, in
   * order, of the aimable ones — or of every mode with a legal target, when
   * the aimable ones don't make the minimum. Never a mode that only harms us
   * (`modeHarmsUs`). `null` when nothing does. */
  private usableModes(state: GameState, legal: CastSpellLegal): number[] | null {
    const cm = legal.castModal;
    if (cm === undefined) return null;
    const aimable = this.aimableModes(state, legal);
    const fillable = () =>
      cm.modes
        .map((_mode, i) => i)
        .filter((i) => cm.modes[i].targetOptions.every((options) => options.length > 0))
        .filter((i) => !this.modeHarmsUs(state, legal, i));
    // Spree (rule 702.172a): the most of them it can pay for together.
    if (cm.modeSets !== undefined) return fitModeSet(cm.modeSets, aimable) ?? fitModeSet(cm.modeSets, fillable());
    const repeat = cm.repeatModes === true;
    const enough = (modes: readonly number[]) => (repeat && modes.length > 0) || modes.length >= cm.minModes;
    return fillModes(enough(aimable) ? aimable : fillable(), cm.minModes, cm.maxModes, repeat);
  }

  /**
   * Not to the command zone where something already on its way brings it back
   * ({@link comesBack}). In the command zone it is a new object the ability no
   * longer finds (400.7): both bots put it there each time, the card spent to
   * save it wasted, and a search that saw that never cast one (2026-12-31).
   */
  override commanderReplacement(view: ControllerView, commander: ObjectId, movedTo: "graveyard" | "exile" | "hand" | "library"): boolean {
    return this.comesBack(view, commander) ? false : super.commanderReplacement(view, commander, movedTo);
  }

  /**
   * Whether `commander`, just put into a graveyard or exile, is back on our
   * side of the battlefield, or in hand (where a cast pays no commander tax,
   * rule 903.8), if we leave it there: looked at on a copy, until the stack is
   * empty, our own choices answered as we would. 903.9a asks once, so a wrong
   * yes is a commander lost for the game, and by its words alone a Nim
   * Deathmantle nobody can pay for, an Oathkeeper on no Samurai and a Kaya's
   * Ghostform under Grafdigger's Cage each read as a way back. Nor as a Forest
   * (Yedora, Grave Gardener), nor at another player's choice (Athreos). Asked
   * again inside its own look (it dies as it returns, over and over: Luminous
   * Broodmoth under Solemnity), the answer is no.
   */
  private comesBack(view: ControllerView, commander: ObjectId): boolean {
    if (this.lookingBack) return false;
    this.lookingBack = true;
    try {
      return this.isBackOnceSettled(view, commander);
    } finally {
      this.lookingBack = false;
    }
  }

  private lookingBack = false;

  private isBackOnceSettled(view: ControllerView, commander: ObjectId): boolean {
    const here = view.state.objects[commander];
    if (here === undefined || (here.zone !== "graveyard" && here.zone !== "exile") || !mayComeBack(view.state, this.registry, here)) return false;
    const stays: Action = { type: "commander-replacement", player: this.playerId, toCommandZone: false };
    const settled = this.settledFrom(view.viewAfter?.(stays) ?? null)?.view.state;
    const object = settled?.objects[commander];
    if (settled === undefined || object === undefined) return false;
    if (object.zone === "hand") return true;
    if (object.zone === "battlefield") return object.controller === object.owner && object.faceDown === undefined;
    // Or waiting for the next end step, with nothing to pay or ask then.
    return settled.delayedTriggers.some(({ at, effect, controller, source, triggerObject, if: when }) => {
      if (!("step" in at) || at.step !== "end" || when !== undefined) return false;
      if (effect.kind !== "put-onto-battlefield" && effect.kind !== "return-to-hand") return false;
      if (effect.kind === "return-to-hand" ? effect.from !== "graveyard" : effect.underYourControl === true && controller !== object.owner) return false;
      return (effect.target === "source" ? source : effect.target === "trigger-object" ? triggerObject : undefined) === commander;
    });
  }

  /** Dividing combat damage among blockers (rule 510.1c: any division): the
   * automatic answer, except where it can't kill every blocker — then
   * {@link worthiestKills} — and where past them it kills their player
   * ({@link finishesUnblocked}). */
  assignCombatDamage(view: ControllerView, a: DamageAssignmentAsk): DamageAnswer {
    if (a.mayUnblocked === true && a.forOpponent !== true && this.finishesUnblocked(view.state, a.attacker)) return "unblocked";
    const automatic = super.assignCombatDamage(view, a);
    if (typeof automatic === "string" || a.forOpponent === true || a.dividing !== undefined) return automatic;
    const attacked = view.state.objects[a.attacker]?.attacking as PlayerId | null | undefined;
    if (a.mayUnblocked === true && attacked != null && view.state.players[attacked] !== undefined && this.hitIsPaidFor(view.state, a.attacker)) return "unblocked";
    if (a.overPlaneswalker !== undefined) return automatic;
    return worthiestKills(view.state, this.registry, a) ?? automatic;
  }

  /** Whether something of ours triggers as `attacker` deals combat damage to a
   * player: its own ability, its Equipment's or Aura's, or one for any creature
   * of ours. Kotis, the Fangkeeper casts what the damage turns up for free, and
   * with Indomitable Might on him killed a Hill Giant and a Bears instead of
   * dealing twelve (2026-12-31). */
  private hitIsPaidFor(state: GameState, attacker: ObjectId): boolean {
    return state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      if (object?.controller !== this.playerId) return false;
      const name = rulesTextName(object);
      if (!this.registry.has(name)) return false;
      return this.registry.get(name).triggered.some((ability) => {
        const { on, who, filter } = ability.trigger as { readonly on?: unknown; readonly who?: unknown; readonly filter?: CardFilter };
        if (on !== "deals-combat-damage-to-player") return false;
        if (who === "self") return id === attacker;
        if (who === "attached") return object.attachedTo === attacker;
        return who === "you-control" && (filter === undefined || matchesFilter(state, this.registry, attacker, filter, { you: this.playerId, source: id }));
      });
    });
  }

  /** Whether `attacker`, dealing its damage as though it weren't blocked,
   * kills the player it attacks with what the others get past: on life, by
   * the 21 of a commander or the tenth poison counter. The attack is sent for
   * such a kill ({@link attackKills}), and Thorn Elemental, asked alone, killed
   * its blocker instead (2026-12-23). */
  private finishesUnblocked(state: GameState, attacker: ObjectId): boolean {
    const defender = state.objects[attacker]?.attacking as PlayerId | null | undefined;
    if (defender === null || defender === undefined || state.players[defender] === undefined) return false;
    const past = this.combatants(state, this.playerId, "attacking").filter(({ id, assignsPastBlockers }) => {
      const { attacking, blocked } = state.objects[id];
      return attacking === defender && (!blocked || assignsPastBlockers === true);
    });
    return attackKills(state, this.registry, defender, past, []);
  }

  /** "You may cast [a card]": cast it — of several, the one of highest mana
   * value, which a free cast gets the most for — as the first of its
   * variants that builds into a cast, the same way this bot casts from
   * priority. */
  chooseCastNow(view: ControllerView, offer: CastNowOffer): CastSpellAction | PlayLandAction | null {
    const worth = (legal: CastSpellLegal): number => this.manaValueOf(legal.cardName);
    const life = view.state.players[this.playerId]?.life ?? 0;
    // The stack object resolving now, if an ability or spell is (the top of
    // the stack, there until the last step of its resolution — rule 608.2n).
    const stack = view.state.zones.shared.stack;
    const resolving = view.state.resolvingController !== undefined ? stack[stack.length - 1] : undefined;
    // An assist variant waits on another player's help: not one of its plans.
    for (const legal of offer.casts.filter((c) => c.assist === undefined).sort((a, b) => worth(b) - worth(a))) {
      // "By paying life equal to its mana value": not with the life to lose it.
      if (offer.byPayingLife === true && offer.mustCast !== true && worth(legal) >= life) continue;
      // Nor one that takes the last cards off our library (`runsLibraryOut`),
      // free or not: the legends Jodah, the Unifier finds are cast this way.
      if (offer.mustCast !== true && this.runsLibraryOut(view.state, legal)) continue;
      if (offer.mustCast !== true && this.drawsTooDear(view.state, legal)) continue;
      // Nor a sweep that takes more of ours than of theirs because it is
      // free (`sweepsOurs`).
      if (offer.mustCast !== true && this.sweepsOurs(view.state, legal)) continue;
      const action = this.toCastSpell(view.state, legal);
      if (action.type !== "cast-spell") continue;
      // Aimed only at what's resolving now (Deflecting Swat found by a
      // discover with nothing else on the stack): that's gone before this
      // spell resolves, so it would do nothing (608.2b). Declining is never
      // worse — discover's hand, cascade's library (a live game, 2026-11-26).
      if (offer.mustCast !== true && resolving !== undefined && this.aimedOnlyAt(action, resolving)) continue;
      return action;
    }
    // "You may play the exiled card": a land is a land drop, as from hand.
    const land = offer.lands?.[0];
    if (land !== undefined) {
      return {
        type: "play-land",
        player: this.playerId,
        card: land.card,
        ...(land.face !== undefined ? { face: land.face } : {}),
      };
    }
    return null;
  }

  /**
   * Whether `legal` is a board wipe that, as the board stands, takes more
   * of ours than of theirs (`effectWorth`'s sweep, theirs less ours). A free
   * cast is taken for being free, and this one costs a board: the turn its
   * clock ran out, a Bello, Bard of the Brambles deck with the table's
   * biggest board took Blasphemous Act off Sunbird's Invocation over it (an
   * EDHREC average deck, 2026-12-19). v2's search weighs the same offer by
   * playing it out; this is v1's answer, and v2's on a spent clock. Only of
   * one that takes everybody's (`takesEveryones`): ours alone is what a card
   * asks for what it brings (Mass Polymorph), and a target's creatures aren't
   * known here, only the life Rain of Daggers pays for them.
   */
  private sweepsOurs(state: GameState, legal: CastSpellLegal): boolean {
    const effect = this.offerEffect(legal);
    if (!takesEveryones(sweepsOf(effect)) || refills(effect)) return false;
    const me = this.playerId;
    return effectWorth(effect, { state, me, controller: me, targets: [], cards: this.registry }) < 0;
  }

  /**
   * Every answer to a "you may cast" this bot would consider: each offered
   * card built into a cast as `chooseCastNow` builds one (most mana value
   * first), each land it may play, and declining unless the offer must be
   * taken. What v2's decision search plays out (`EvalBotController.decide`).
   */
  protected castNowAnswers(view: ControllerView, offer: CastNowOffer): (CastSpellAction | PlayLandAction | null)[] {
    const worth = (legal: CastSpellLegal): number => this.manaValueOf(legal.cardName);
    const life = view.state.players[this.playerId]?.life ?? 0;
    const out: (CastSpellAction | PlayLandAction | null)[] = [];
    for (const legal of offer.casts.filter((c) => c.assist === undefined).sort((a, b) => worth(b) - worth(a))) {
      if (offer.byPayingLife === true && offer.mustCast !== true && worth(legal) >= life) continue;
      const action = this.toCastSpell(view.state, legal);
      if (action.type === "cast-spell") out.push(action);
    }
    for (const land of offer.lands ?? []) {
      out.push({ type: "play-land", player: this.playerId, card: land.card, ...(land.face !== undefined ? { face: land.face } : {}) });
    }
    if (offer.mustCast !== true) out.push(null);
    return out;
  }

  /** Whether a cast's chosen targets are all `object` (and it has one). */
  private aimedOnlyAt(action: CastSpellAction, object: ObjectId): boolean {
    const chosen = (action.targets ?? []).filter((t): t is TargetRef => t !== null && t !== undefined);
    return chosen.length > 0 && chosen.every((t) => t.kind === "object" && t.object === object);
  }

  /**
   * A trigger's targets (or a free cast's), aimed the same way as a cast's.
   * New targets for a copy (rule 707.10c, `current` set) go somewhere the
   * original isn't already hitting: a harmful slot with another opponent's
   * target to point at leaves its current one out, or a copied Lightning Bolt
   * (Shiko and Narset's Flurry) stayed on the Bears the original was killing.
   * A copy of a spell that only copies goes to the spell underneath, never to
   * another copier (`onlyCopies`), and with none left stays as it is, which
   * points down the stack and so ends: Flare of Duplication's copies, each
   * aimed at the Flare they came from, went round 1,250 times
   * (`random:129-132`, 2026-12-21).
   */
  chooseTargets(
    view: ControllerView,
    _sourceName: string,
    specs: readonly TargetSpec[],
    legalOptions: readonly (readonly TargetRef[])[],
  ): ChosenTargets {
    const state = view.state;
    const bias = polarityBias(state, this.playerId);
    const awaiting = state.awaiting;
    const current = awaiting?.kind === "choose-targets" ? awaiting.current : undefined;
    // A copy's new targets are read off the copied spell — a trigger may be
    // resolving around it (Shiko and Narset's Flurry makes the copy), and its
    // own slots aren't the copy's.
    const copied = current !== undefined ? this.copyPolarities(state, bias) : null;
    const polarities = copied ?? pendingTargetPolarities(state, this.registry, bias);
    // A trigger's damage (Terror of the Peaks, Scourge of Valkas) is aimed at
    // what it kills, with the damage already on the stack counted, as a
    // cast's is.
    const damages = copied === null ? pendingTargetDamage(state, this.registry) : [];
    // And planned with the damage triggers still waiting behind it, whose
    // targets aren't chosen yet: two Terror triggers of 2 kill a 4/4 between
    // them, and three of 3 a player on 9, who comes first (`planDamage`).
    const own = damages[0];
    const planned =
      copied === null && legalOptions.length === 1 && polarities?.[0] === "harm" && own !== undefined
        ? planDamage(state, this.registry, this.playerId, legalOptions[0], [
            own,
            ...waitingTriggerDamage(state, this.registry, this.playerId),
          ])
        : null;
    if (planned !== null) return [planned];
    const copier =
      current !== undefined && state.pendingCopyTargets != null && onlyCopies(state, this.registry, state.pendingCopyTargets.copy);
    const offered = !copier
      ? legalOptions
      : legalOptions.map((slot, i) => {
          const under = slot.filter((ref) => ref.kind !== "object" || !onlyCopies(state, this.registry, ref.object));
          if (under.length > 0) return under;
          const now = current[i];
          return now === undefined ? slot : [now];
        });
    const options =
      current === undefined || polarities === null
        ? offered
        : offered.map((slot, i) => {
            const now = current[i];
            if (now === undefined || polarities[i] !== "harm") return slot;
            const elsewhere = slot.filter(
              (ref) => !sameRef(ref, now) && sideOf(state, ref, this.playerId) === "opponent",
            );
            return elsewhere.length > 0 ? elsewhere : slot;
          });
    // A trigger that stops the players it damages from gaining life
    // (Screaming Nemesis) is worth more at a player the more life they gain.
    const value =
      copied === null && pendingTargetStopsLifeGain(state, this.registry)
        ? (s: GameState, registry: CardRegistry, ref: TargetRef): number =>
            targetValue(s, registry, ref) +
            (ref.kind === "player" && ref.player !== this.playerId ? lifeGainWorth(s, registry, ref.player) : 0)
        : targetValue;
    // A trigger that flickers or bounces what it targets, not at a permanent
    // a spell of ours on the stack is aimed at, where anything else may be
    // chosen: that spell would find a new object and do nothing (rules 400.7,
    // 608.2b). Displacer Kitten's trigger blinked the Atraxa that the
    // Cloudshift which set it off was cast at, with Yarok beside her (an
    // EDHREC average deck, 2026-12-19).
    const remakes = copied === null ? pendingTargetRemakes(state, this.registry) : null;
    const aimedAt = remakes !== null && remakes.some(Boolean) ? aimedAtByOurStack(state, this.playerId) : null;
    const clear =
      aimedAt === null || aimedAt.size === 0
        ? options
        : options.map((slot, i) => {
            if (remakes?.[i] !== true) return slot;
            const others = slot.filter((ref) => ref.kind !== "object" || !aimedAt.has(ref.object));
            return others.length > 0 ? others : slot;
          });
    const able = copied === null ? withoutIdleCounters(state, this.registry, clear) : clear;
    // One that makes a creature bigger for the turn, before blocks in our own:
    // to an attacker nobody can block, where there is one (`growth-aim.ts`).
    const growth = copied === null && legalOptions.length === 1 ? pendingGrowth(state, this.registry) : null;
    const through = growth === null ? undefined : grownAttackers(state, this.registry, this.playerId, able[0] ?? [], growth)[0];
    if (through?.open === true) return [{ kind: "object", object: through.id }];
    const chosen = this.aimedTargets(state, able, specs, polarities, damages, value);
    // An amount divided among them (Inferno Titan's 3): the opponents'
    // creatures it kills between them, where the even split an answer without
    // shares is given kills each, rather than all of it on the best one.
    const divide = awaiting?.kind === "choose-targets" ? awaiting.divide : undefined;
    const group = divide === undefined ? undefined : specs[divide.slot];
    if (
      divide !== undefined &&
      copied === null &&
      divide.slot === specs.length - 1 &&
      typeof group === "object" &&
      group.kind === "any-number" &&
      polarities?.[divide.slot] === "harm" &&
      chosen[divide.slot]?.kind === "object"
    ) {
      const before = chosen.slice(0, divide.slot);
      const { min, max } = groupBounds(group, before);
      const kills = killsForDivision(state, this.registry, clear[divide.slot] ?? [], divide.total, max, this.playerId);
      if (
        kills !== null &&
        kills.length >= min &&
        kills.every((ref) => lethalDamageTo(state, this.registry, ref) <= Math.floor(divide.total / kills.length))
      ) {
        return [...before, ...kills];
      }
    }
    // "Change a target" (rule 115.7b — Spellskite): one slot changes. The
    // first the aim moved, else the first that can move.
    if (awaiting?.kind !== "choose-targets" || current === undefined) return chosen;
    if (awaiting.changeOne === undefined) return asManyAsBefore(chosen, current, legalOptions);
    const moved = chosen.findIndex((t, i) => t !== null && t !== undefined && !sameRef(t, current[i]));
    const slot =
      moved >= 0 || awaiting.changeOne === "may" ? moved : legalOptions.findIndex((o, i) => o.some((t) => !sameRef(t, current[i])));
    return current.map((now, i) =>
      i !== slot ? now : moved >= 0 ? chosen[i] : (legalOptions[i].find((t) => !sameRef(t, now)) ?? now),
    );
  }

  /** A spell copy's slots (`GameState.pendingCopyTargets`), or a spell's
   * whose targets are being changed (`pendingRetarget` — Bolt Bend on an
   * opponent's Lightning Bolt), by that spell's own effect — Lightning Bolt's
   * one slot is harm, aimed then at an opponent of ours whoever cast it. Null
   * for an ability or a modal spell, whose slots this doesn't read. */
  private copyPolarities(state: GameState, bias: ReturnType<typeof polarityBias>): readonly Polarity[] | null {
    const retarget = state.pendingRetarget;
    const copied = state.pendingCopyTargets;
    const pending =
      retarget != null
        ? { copy: retarget.object, slots: retarget.same === true ? retarget.slots.slice(0, 1) : retarget.slots }
        : copied != null
          ? copied
          : null;
    if (pending === null) return null;
    const copy = state.objects[pending.copy];
    if (copy === undefined || copy.kind === "ability" || !this.registry.has(copy.cardName)) return null;
    const def = this.registry.get(copy.cardName);
    if (def.castModal != null || def.effect == null) return null;
    const all = slotPolarities(def.effect, def.targets.length, bias, def.targets);
    return pending.slots.map((slot) => all[slot] ?? "either");
  }

  /** What an Aura put onto the battlefield without being cast enchants (rule
   * 303.4f): the side its statics say — a Pacifism on an opponent's best
   * creature, a Rancor on our own. */
  chooseEnchant(
    view: ControllerView,
    source: ObjectId,
    options: readonly ObjectId[],
    players: readonly PlayerId[],
  ): ObjectId | PlayerId {
    const name = view.state.objects[source]?.cardName;
    const polarity: Polarity =
      name !== undefined && this.registry.has(name) ? auraPolarity(this.registry.get(name)) : "either";
    const best = rankTargets(
      view.state,
      this.registry,
      this.playerId,
      [
        ...options.map((object): TargetRef => ({ kind: "object", object })),
        ...players.map((player): TargetRef => ({ kind: "player", player })),
      ],
      polarity,
    )[0];
    if (best?.kind === "object") return best.object;
    if (best?.kind === "player") return best.player;
    return options[0] ?? players[0];
  }

  /** Whether a copy of `id` made for us, "except …" as `exceptions` say, meets
   * the legend rule with it (`legendWouldGo`): a legend of ours. */
  private copyGoesAtOnce(state: GameState, id: ObjectId, exceptions: Parameters<typeof legendWouldGo>[4]): boolean {
    const me = this.playerId;
    return state.objects[id]?.controller === me && legendWouldGo(state, this.registry, me, id, exceptions);
  }

  /**
   * What a Clone copies: the most valuable creature on the battlefield,
   * whoever's it is — except a legendary one we already control, which the
   * legend rule would make us choose between (rule 704.5j). The first option
   * used to be the oldest creature, very often a mana dork.
   */
  chooseCopy(view: ControllerView, source: ObjectId, options: readonly ObjectId[]): ObjectId | null {
    const state = view.state;
    const asked = state.awaiting;
    const asCopy = asked?.kind === "choose-copy" ? asked.as : undefined;
    const entering = asCopy ?? (state.objects[source] === undefined ? "" : rulesTextName(state.objects[source]));
    const exceptions = this.registry.has(entering) ? this.registry.get(entering).copyOnEnter?.except : undefined;
    const ownLegend = (id: ObjectId): boolean => this.copyGoesAtOnce(state, id, exceptions);
    const worth = options.filter((id) => !ownLegend(id));
    const best = rankTargets(
      state,
      this.registry,
      this.playerId,
      (worth.length > 0 ? worth : options).map((object): TargetRef => ({ kind: "object", object })),
      "take",
    )[0];
    // A legend of ours whose enters trigger is worth more than the best other
    // copy: the copy enters, its trigger fires, and the legend rule then has
    // us keep one of the two — the trigger was the point. A live game
    // (2026-11-26): an Etali, Primal Conqueror's free Phantasmal Image copied
    // an Angel of Vitality instead of Etali, and a second round of free
    // spells went unused.
    const bestValue = best?.kind === "object" ? targetValue(state, this.registry, best) : 0;
    let legend: { id: ObjectId; value: number } | null = null;
    for (const id of options) {
      if (!ownLegend(id)) continue;
      const value = this.entersAgainWorth(state, id);
      if (value > bestValue && value > (legend?.value ?? 0)) legend = { id, value };
    }
    if (legend !== null) return legend.id;
    return best?.kind === "object" ? best.object : null;
  }

  /**
   * What a permanent's own enters triggers would be worth once more — a copy
   * of it entering — on `targetValue`'s scale (a vanilla 3/3 for three is 9).
   * A free cast is a card's worth of permanent (`FREE_CAST_VALUE`), once per
   * player when it casts from what each player exiled (Etali); anything else
   * is `effectWorth`'s reading, a card being about 2 there.
   */
  private entersAgainWorth(state: GameState, id: ObjectId): number {
    const object = state.objects[id];
    if (object === undefined || !this.registry.has(printedCardName(object))) return 0;
    const players = state.turnOrder.filter((p) => !state.players[p].hasLost).length;
    const FREE_CAST_VALUE = 6;
    const read = (effect: EffectSpec | null | undefined, perPlayer: boolean): number => {
      if (effect === null || effect === undefined) return 0;
      if (effect.kind === "sequence") {
        const eachPlayer = effect.effects.some((e) => e.kind === "for-each-player");
        return effect.effects.reduce((n, e) => n + read(e, perPlayer || eachPlayer), 0);
      }
      if (effect.kind === "cast-now" && effect.free === true) {
        return FREE_CAST_VALUE * (effect.repeat === true && perPlayer ? players : 1);
      }
      if (effect.kind === "for-each-player") return 0;
      return 3 * effectWorth(effect, { state, me: this.playerId, controller: this.playerId, targets: [], source: id, cards: this.registry });
    };
    let worth = 0;
    for (const ability of this.registry.get(printedCardName(object)).triggered) {
      const trigger = ability.trigger as { on?: string; who?: string };
      if (trigger.on !== "enters-battlefield" || (trigger.who !== undefined && trigger.who !== "self")) continue;
      worth += read(ability.effect, false);
    }
    return worth;
  }

  /** What to scry or surveil away: flood lands and spells far out of reach
   * (`scry-pick.ts`). v2's search can rarely see past the next draw, so its
   * ties come here too. */
  chooseScry(
    view: ControllerView,
    cards: readonly ObjectId[],
    mode: "scry" | "surveil",
  ): readonly ObjectId[] {
    return scryAway(view.state, this.registry, this.playerId, cards, mode);
  }

  /**
   * A venture's choice (rule 701.49), by the rooms ahead: each room's ability
   * as `effectWorth` reads it, plus half the best path on from there, so a
   * weak room that leads somewhere strong can still win. Which dungeon to
   * enter is the same sum from each one's top room.
   */
  chooseVenture(view: ControllerView, offer: VentureOffer): VentureAnswer {
    const state = view.state;
    const pathWorth = (dungeon: DungeonDefinition, start: number): number => {
      const memo = new Map<number, number>();
      const walk = (index: number): number => {
        const known = memo.get(index);
        if (known !== undefined) return known;
        const room = dungeon.rooms[index];
        if (room === undefined) return 0;
        const ahead = room.next.length > 0 ? Math.max(...room.next.map(walk)) : 0;
        const worth = this.roomWorth(state, room) + 0.5 * ahead;
        memo.set(index, worth);
        return worth;
      };
      return walk(start);
    };
    const best = <T>(options: readonly T[], worth: (option: T) => number): T | undefined => {
      let pick: T | undefined;
      let top = -Infinity;
      for (const option of options) {
        const w = worth(option);
        if (w > top) {
          pick = option;
          top = w;
        }
      }
      return pick;
    };
    if (offer.dungeons !== undefined) {
      const dungeon = best(offer.dungeons, (name) => {
        const definition = DUNGEONS.get(name);
        return definition === undefined ? -Infinity : pathWorth(definition, 0);
      });
      return dungeon !== undefined ? { dungeon } : defaultVenture(offer);
    }
    const definition = DUNGEONS.get(offer.maps[0]?.name ?? "");
    const room = definition === undefined ? undefined : best(offer.rooms ?? [], (i) => pathWorth(definition, i));
    return room !== undefined ? { room } : defaultVenture(offer);
  }

  /** What a dungeon room's ability is worth to us, its targets the best legal
   * ones; nothing when a slot has none, as the ability is then removed from
   * the stack (rule 603.3d). */
  private roomWorth(state: GameState, room: DungeonRoom): number {
    const ctx = { state, me: this.playerId, controller: this.playerId };
    const targets: TargetRef[] = [];
    for (const spec of room.targets) {
      const pick = legalTargets(state, this.registry, spec, this.playerId)
        .slice(0, 40)
        .map((option) => ({ option, worth: effectWorth(room.effect, { ...ctx, targets: [...targets, option] }) }))
        .sort((a, b) => b.worth - a.worth)[0];
      if (pick === undefined) return 0;
      targets.push(pick.option);
    }
    return effectWorth(room.effect, { ...ctx, targets });
  }

  /**
   * Take as much as the choice allows, rather than `AutomaticController`'s
   * conservative minimum. Every decision that reaches here is an upside the
   * bot has usually just paid for — a library search, a graveyard
   * recursion, a "look at the top N and take some" — and taking the minimum
   * means cracking an Evolving Wilds and then declining to find the land.
   * (Most giving-up is its own decision — discarding, a mulligan's bottom,
   * sacrificing — but a few choices that give cards up come here too, in this
   * same ranking: an order over every card, Valakut Awakening's "any number
   * of cards from your hand on the bottom", and an activated ability's
   * "exile N cards from your graveyard" cost.)
   *
   * A choice made for another player (`forPlayer` — Tasigur, the Golden
   * Fang's "a nonland card of an opponent's choice") goes the other way: as
   * few cards as allowed, the least useful to them first.
   */
  chooseFromZone(
    view: ControllerView,
    eligible: readonly ObjectId[],
    min: number,
    max: number,
  ): readonly ObjectId[] {
    const awaiting = view.state.awaiting;
    const forPlayer = awaiting?.kind === "choose-from-zone" ? awaiting.forPlayer : undefined;
    // A companion (rule 103.2b) is a free extra card to buy for {3}: always
    // reveal one, the most useful of those on offer.
    if (awaiting?.kind === "choose-from-zone" && awaiting.companion !== undefined) {
      return this.mostUsefulTo(view.state, this.playerId, eligible, max);
    }
    // "You choose a card from it. That player discards that card" (Duress):
    // the card that player would most want to keep.
    if (forPlayer !== undefined && forPlayer !== this.playerId && awaiting?.kind === "choose-from-zone" && awaiting.destination === "discard") {
      return this.mostUsefulTo(view.state, forPlayer, eligible, Math.max(min, Math.min(max, 1)));
    }
    // A card of theirs another player's effect has us choose where it lies
    // (`destination: "stay"` — Dawnbreak Reclaimer's "that player chooses a
    // creature card in your graveyard", which its controller may then
    // return): nothing is taken, and what's chosen is what they get, so the
    // one that does them the least good. Unless the effect is for the cards
    // *not* chosen (`exceptChosen` — Plargg and Nassari's "an opponent
    // chooses a nonland card exiled this way", the one that can't be cast):
    // then the one they'd want most. By what the card is worth wherever it
    // ends up (`targetValue`, its mana value), not by what their lands could
    // cast: it isn't going to their hand. Before 2026-11-17 this was answered
    // as a search of their zones is, and handed back their best creature;
    // v2's search finds the difference where its rollouts make the return,
    // and keeps this answer where they don't.
    if (
      forPlayer !== undefined &&
      forPlayer !== this.playerId &&
      awaiting?.kind === "choose-from-zone" &&
      awaiting.destination === "stay" &&
      this.resolvingForAnother(view.state)
    ) {
      const withheld = this.resolvingEffectText(view.state).includes('"exceptChosen":true');
      const worth = (id: ObjectId): number => targetValue(view.state, this.registry, { kind: "object", object: id });
      // Ties keep the offer's order, either way.
      const ranked = [...eligible].sort((a, b) => (withheld ? worth(b) - worth(a) : worth(a) - worth(b)));
      return ranked.slice(0, Math.max(min, Math.min(max, 1)));
    }
    // Searching an opponent's zones (Extract, Memoricide, Bribery): what we
    // take from them, exiled, milled or ours, is the most they'd miss, and as
    // much of it as allowed.
    if (forPlayer !== undefined && forPlayer !== this.playerId && awaiting?.kind === "choose-from-zone" && awaiting.destination !== "hand") {
      return this.mostUsefulTo(view.state, forPlayer, eligible, max);
    }
    if (forPlayer !== undefined && forPlayer !== this.playerId) {
      return this.leastUsefulTo(view.state, forPlayer, eligible, min);
    }
    // A permanent of ours we may put in from hand, onto a library the draws
    // it sets off would finish (`entryRunsLibraryOut`): not put in.
    if (
      awaiting?.kind === "choose-from-zone" &&
      awaiting.destination === "battlefield" &&
      min === 0 &&
      (forPlayer === undefined || forPlayer === this.playerId) &&
      this.entryRunsLibraryOut(view.state, eligible)
    ) {
      return [];
    }
    // Our permanents an optional replacement would put somewhere instead of
    // a graveyard (Pulmonic Sliver's "on top of its owner's library"): a card
    // of our own back in hand or on top of the library is a card we get
    // again, the most useful on top; a token comes back as nothing, another
    // player's card goes back to them, and the bottom of a library or exile
    // is worse than a graveyard, so those go where they were going. Arranging
    // them (every one is picked): the most useful on top.
    if (awaiting?.kind === "choose-from-zone" && awaiting.graveyardInstead !== undefined) {
      if (awaiting.graveyardInstead.arrange === true) {
        return this.mostUsefulTo(view.state, this.playerId, eligible, eligible.length);
      }
      // A mandatory "instead" or an exile first (rule 616.1): a card in a
      // library or a hand is worth more than one exiled, whoever owns it.
      if (awaiting.graveyardInstead.ordered === true) return [...eligible];
      if (awaiting.destination !== "library-top" && awaiting.destination !== "hand") return [];
      const ours = eligible.filter((id) => {
        const object = view.state.objects[id];
        return object !== undefined && object.owner === this.playerId && object.isToken !== true;
      });
      return this.mostUsefulTo(view.state, this.playerId, ours, ours.length);
    }
    // Our own things to exile from several zones (Lich's Mastery, an
    // opponent's Nicol Bolas, Dragon-God): give up the least.
    if (awaiting?.kind === "choose-from-zone" && awaiting.acrossZones === true) {
      return this.leastToLoseAcrossZones(view.state, eligible, min);
    }
    // What a Champion beholds is exiled (rule 701.4a): give up the least.
    if (awaiting?.kind === "choose-from-zone" && awaiting.behold !== undefined && awaiting.destination === "exile") {
      return this.leastUsefulTo(view.state, this.playerId, eligible, min);
    }
    // A card exiled to a source that lends only its colour (Chrome Mox's
    // imprint, `bot/linked-mana.ts`): the hand's least useful coloured card,
    // one, which turns the source into a mana rock. A colourless card would
    // make it nothing, so with none coloured, as few as allowed. Not the
    // hand's best, as any other choice of our own cards takes: a Mox's card
    // is spent for its colour alone (a report from a live game, 2026-11-23).
    // Other imprints (Isochron Scepter, Panoptic Mirror) use the card, and
    // keep that.
    if (awaiting?.kind === "choose-from-zone" && awaiting.destination === "exile" && this.lendsOnlyColour(view.state)) {
      const coloured = eligible.filter((id) => {
        const object = view.state.objects[id];
        return object !== undefined && isColoured(view.state, this.registry, object);
      });
      if (coloured.length === 0 || coloured.length < min) return this.leastUsefulTo(view.state, this.playerId, eligible, min);
      return this.leastUsefulTo(view.state, this.playerId, coloured, Math.max(min, Math.min(max, 1)));
    }
    // What Gemstone Caverns exiles from the opening hand, and what Sylvan
    // Library puts at stake: give up the least.
    if (
      awaiting?.kind === "choose-from-zone" &&
      ((awaiting.openingHand !== undefined && awaiting.destination === "exile") || awaiting.givesUp === true)
    ) {
      return this.leastUsefulTo(view.state, this.playerId, eligible, min);
    }
    // Cards found that go to our graveyard if picked and to our hand if not
    // (Dina's Guidance): the hand. Every card offered was picked, whichever
    // place picking meant.
    if (
      awaiting?.kind === "choose-from-zone" &&
      awaiting.destination === "graveyard" &&
      awaiting.searchRest?.destination === "hand"
    ) {
      return this.leastUsefulTo(view.state, this.playerId, eligible, min);
    }
    // Out of our own library into our hand, as many as leave it draws to come:
    // Atraxa, Grand Unifier's three triggers took the last seven cards of one,
    // twenty in hand already, and it was decked two turns later from far ahead
    // (a hunt game, a15 turn 50, 2026-12-24).
    const ownLibrary = view.state.zones.perPlayer[this.playerId]?.library ?? [];
    const spare =
      awaiting?.kind === "choose-from-zone" &&
      awaiting.destination === "hand" &&
      (forPlayer === undefined || forPlayer === this.playerId) &&
      ownLibrary.length - Math.min(max, eligible.length) < LIBRARY_KEPT_PICKING &&
      eligible.some((id) => ownLibrary.includes(id))
        ? Math.max(0, ownLibrary.length - LIBRARY_KEPT_PICKING)
        : Infinity;
    const take = Math.max(min, Math.min(max, eligible.length, spare));
    // Exiled for its source to use later (hideaway, Isochron Scepter): what
    // that use gets out of it, not what our hand would (`exiled-for-later.ts`).
    // Copies of it (Soul Foundry) are paid for, as a card in hand is.
    const later = exilesForLater(view.state, this.registry);
    if (later !== null && later !== "copy") {
      const worth = new Map(eligible.map((id) => [id, worthLater(view.state, this.registry, id, later)]));
      // Of equals the one our hand would want most, but for a discount least:
      // it is given up for its type alone.
      const wanted = this.wantedInHand(view.state);
      const sign = later === "discount" ? -1 : 1;
      const ranked = [...eligible].sort((a, b) => (worth.get(b) ?? 0) - (worth.get(a) ?? 0) || sign * (wanted(b) - wanted(a)));
      return ranked.filter((id, i) => i < min || (worth.get(id) ?? 0) > 0).slice(0, take);
    }
    // Searched out of our library into our graveyard (Entomb, Buried Alive):
    // what a spell that brings a creature back would want there, the biggest
    // body first. As cards for a hand are ranked, Entomb found a Swamp. A
    // search is known by the shuffle after it (rule 701.23): told by its
    // offering the whole library, one for creature cards alone wasn't, and
    // Buried Alive took the last three listed (read by eye, 2026-12-22).
    if (awaiting?.kind === "choose-from-zone" && awaiting.destination === "graveyard") {
      const library = view.state.zones.perPlayer[this.playerId]?.library ?? [];
      const ours = new Set(library);
      if ((awaiting.leftover === "shuffle" || awaiting.ids.length >= library.length) && eligible.every((id) => ours.has(id))) {
        const body = (id: ObjectId): number => {
          const name = view.state.objects[id]?.cardName;
          const def = name !== undefined && this.registry.has(name) ? this.registry.get(name) : undefined;
          if (def === undefined || !def.types.includes("creature")) return 0;
          // Not one that doesn't stay: "put into a graveyard from anywhere,
          // shuffle it into its owner's library" (Worldspine Wurm, the
          // Eldrazi titans, Darksteel Colossus).
          const leaves =
            def.triggered.some((t) => t.trigger.on === "put-into-graveyard" && (t.trigger as { readonly who?: unknown }).who === "self") ||
            def.static.some((s) => JSON.stringify(s.replacement ?? null).includes("graveyard") && s.affects.scope === "self");
          if (leaves) return 0;
          return 1 + (def.power ?? 0) + (def.toughness ?? 0) + manaValue(parseManaCost(def.manaCost));
        };
        return [...eligible].sort((a, b) => body(b) - body(a)).slice(0, take);
      }
    }
    // Put from our hand onto the battlefield for free (Selvala's Stampede's
    // free votes, Elvish Piper, Quicksilver Amulet): the dearest first, by
    // mana value (`targetValue`: what casting it would have cost; a land's
    // is nothing). Ranked as cards wanted in hand, which is what a card kept
    // is worth, it put a Wastes down over a third Craw Wurm, and v2 kept it
    // (2026-12-20). Of equals, the one our hand would want most. All lands
    // go to the land rule below.
    const fromOurHand =
      awaiting?.kind === "choose-from-zone" &&
      awaiting.destination === "battlefield" &&
      eligible.every((id) => {
        const object = view.state.objects[id];
        return object !== undefined && object.zone === "hand" && object.owner === this.playerId;
      });
    const anyNonland = eligible.some((id) => {
      const name = view.state.objects[id]?.cardName;
      return name === undefined || !this.registry.has(name) || !this.registry.get(name).types.includes("land");
    });
    if (fromOurHand && anyNonland) {
      const usual = this.mostUsefulTo(view.state, this.playerId, eligible, eligible.length);
      const cost = new Map(usual.map((id) => [id, targetValue(view.state, this.registry, { kind: "object", object: id })]));
      return [...usual].sort((a, b) => (cost.get(b) ?? 0) - (cost.get(a) ?? 0)).slice(0, take);
    }
    // A land search takes a colour we can't make yet first (`land-colors.ts`).
    const allLands = eligible.every((id) => {
      const name = view.state.objects[id]?.cardName;
      return name !== undefined && this.registry.has(name) && this.registry.get(name).types.includes("land");
    });
    if (allLands) {
      // Onto the battlefield untapped in our own main phase, one that casts a
      // spell this turn before one that only makes more colours.
      const castsNow =
        awaiting?.kind === "choose-from-zone" &&
        awaiting.destination === "battlefield" &&
        awaiting.enterTapped !== true &&
        take === 1 &&
        activePlayerOf(view.state) === this.playerId &&
        (view.state.turn.step === "precombat-main" || view.state.turn.step === "postcombat-main");
      return castsNow
        ? landsToFind(view.state, this.registry, this.playerId, eligible).slice(0, take)
        : newColorsFirst(view.state, this.registry, this.playerId, eligible).slice(0, take);
    }
    // Anything else, the cards we'd most want in hand, read as a hand is read
    // mid-game (`mostUsefulTo`): the dear spells the board can nearly cast.
    // It used to be library order, so Demonic Tutor found whatever card was
    // next, and v2 kept that pick: its rollouts can't tell one card in hand
    // from another (`docs/plans/strong-bot-decks.md`, 2026-11-09).
    //
    // Into our own hand, by what v2's evaluation says the card is worth
    // there (`bot/hand-worth.ts`), so the card a rollout finds is the card a
    // tutor in hand was priced on: a land when the hand has none and the
    // board wants one, else the best spell within reach. And onto the top of
    // our own library from it (Worldly Tutor): the next card we draw.
    const toOurTop =
      awaiting?.kind === "choose-from-zone" &&
      awaiting.destination === "library-top" &&
      eligible.every((id) => {
        const object = view.state.objects[id];
        return object !== undefined && object.zone === "library" && object.owner === this.playerId;
      });
    if (awaiting?.kind === "choose-from-zone" && (awaiting.destination === "hand" || toOurTop)) {
      const wanted = this.wantedInHand(view.state);
      const quality = new Map(eligible.map((id) => [id, wanted(id)]));
      const usual = this.mostUsefulTo(view.state, this.playerId, eligible, eligible.length);
      return [...usual].sort((a, b) => (quality.get(b) ?? 0) - (quality.get(a) ?? 0)).slice(0, take);
    }
    return this.mostUsefulTo(view.state, this.playerId, eligible, take);
  }

  /** Whether to turn up one more card for its mana value in life: while the
   * dearest card our library holds would leave us {@link LIFE_KEPT_DIGGING},
   * the library keeps enough to draw from, and the hand isn't already more
   * than we could use. Read from which cards the library holds, which is our
   * own list, never from what lies on top. */
  private paysForAnother(state: GameState): boolean {
    const me = state.players[this.playerId];
    const zones = state.zones.perPlayer[this.playerId];
    if (me === undefined || zones === undefined) return false;
    if (zones.library.length <= LIBRARY_KEPT_DIGGING || zones.hand.length >= HAND_ENOUGH_DIGGING) return false;
    const dearest = zones.library.reduce((most, id) => {
      const name = state.objects[id]?.cardName;
      const cost = name !== undefined && this.registry.has(name) ? this.registry.get(name).manaCost : null;
      return cost === null || cost === undefined ? most : Math.max(most, manaValue(parseManaCost(cost)));
    }, 0);
    return me.life - dearest >= LIFE_KEPT_DIGGING;
  }

  /** Whether the decision pending comes from a source whose cards exiled
   * with it lend it only their colour (`manaOnlyFromLinkedCards`: Chrome
   * Mox). */
  private lendsOnlyColour(state: GameState): boolean {
    const source = state.decisionSource?.object;
    const object = source === undefined ? undefined : state.objects[source];
    if (object === undefined) return false;
    const name = rulesTextName(object);
    return this.registry.has(name) && manaOnlyFromLinkedCards(this.registry.get(name));
  }

  /** How much our hand wants each card that isn't in it, as v2's evaluation
   * reads a hand (`bot/hand-worth.ts`): what a tutor's find and a dig's name
   * are ranked by. */
  protected wantedInHand(state: GameState): (id: ObjectId) => number {
    const lands = state.zones.shared.battlefield.filter(
      (id) =>
        state.objects[id]?.controller === this.playerId &&
        computeCharacteristics(state, this.registry, id).types.includes("land"),
    ).length;
    return qualityIfAdded(state, this.registry, this.playerId, lands, LANDS_WANTED);
  }

  /**
   * A name to dig our own library for (Demonic Consultation, Spoils of the
   * Vault, Divining Witch) is a tutor's pick: the card our hand most wants
   * among the names the dig is safe for (`bot/dig.ts`), read from how many
   * copies the library holds and never from where they lie. It used to be
   * the first suggestion, the name the library holds most of: a Swamp, every
   * time (a player's report, 2026-11-23). Any other name is still the first
   * suggestion.
   */
  chooseCardName(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
    suggested: readonly string[],
  ): string {
    const awaiting = view.state.awaiting;
    if (awaiting?.kind === "choose-card-name" && awaiting.player === this.playerId && awaiting.options === undefined) {
      const dig = namedDigIn(awaiting.then);
      if (dig?.kind === "named") {
        const pick = nameToDigFor(view.state, this.playerId, dig, this.wantedInHand(view.state));
        if (pick !== null && isNameableAs(this.registry, pick.name, awaiting.filter)) return pick.name;
      }
    }
    return super.chooseCardName(view, source, options, suggested);
  }

  /** Whether `source`'s optional draw replacement (`may`) puts a card of our
   * choosing in our hand instead of the draw: a reveal for a kind named
   * (Abundance) or a search (Archmage Ascension). */
  private drawReplacedForChoice(state: GameState, source: ObjectId): boolean {
    const object = state.objects[source];
    if (object === undefined) return false;
    const name = rulesTextName(object);
    if (!this.registry.has(name)) return false;
    return (this.registry.get(name).static ?? []).some((ability) => {
      const r = ability.replacement;
      if (r?.event !== "would-draw" || r.may !== true) return false;
      const effect = insteadEffect(r.instead)?.effect;
      if (effect === undefined) return false;
      if (effect.kind === "search-library") return effect.destination === "hand";
      return effect.kind === "modal" && effect.modes.length > 1 && effect.modes.every((mode) => revealsToHand(mode.effect));
    });
  }

  /**
   * A ward payment (rule 702.21a) is offered only when it's affordable, and
   * a spell of this bot's that targeted something is one it wanted to
   * resolve, so it pays — unless the life it would pay is all it has left,
   * or the poison counters it would get make ten.
   *
   * Everything else — a "you may", a punisher's "unless", a villainous
   * choice, a modal choice — is weighed by `effect-worth.ts`: each mode by
   * what it does to this bot (with the targets it already has, so a "may"
   * aimed at our own creature reads as the harm it is), less the choice's
   * cost; and declining by what happens instead. Declining wins a tie, so a
   * clause the worth can't read keeps v1's old do-nothing answer. v1 used to
   * decline every "you may", Rhystic Study's {1} included, and take a modal
   * choice's first modes whatever they were.
   */
  chooseModes(
    view: ControllerView,
    minModes: number,
    maxModes: number,
    modeTexts: readonly string[],
  ): readonly number[] {
    const state = view.state;
    const awaiting = state.awaiting;
    if (awaiting?.kind !== "choose-modes") {
      return super.chooseModes(view, minModes, maxModes, modeTexts);
    }
    if (awaiting.ward !== undefined) {
      const me = state.players[view.player];
      // "Ward—Discard a card or pay {2}": the mana way first, keeping the
      // card, then the rest in printed order.
      const order = awaiting.modes
        .map((_mode, i) => i)
        .sort((p, q) => Number(awaiting.modes[q].cost !== undefined) - Number(awaiting.modes[p].cost !== undefined));
      for (const i of order) {
        const pay = awaiting.modes[i].effect;
        // Nor the poison counters that would make ten (rule 704.5c).
        const poison = poisonTakenBy(pay);
        if (poison > 0 && (me.counters.poison ?? 0) + poison >= POISON_LETHAL) continue;
        if (lifePaidBy(pay) >= me.life) continue;
        return [i];
      }
      return [];
    }
    // A gift promised (rule 702.174a), or the life an opponent gains as a
    // cost: to the opponent furthest behind, whom it helps least. It went to
    // the first one listed, the caster's left, wherever v2's playouts told
    // the opponents no further apart (Starfall Invocation, Wear Down; 41
    // random-deck games, 2026-12-17). Not the player an ability names, which
    // may be for good or ill.
    const gift = awaiting.giftAsk;
    if (gift !== undefined && gift.names !== true && gift.candidates.length === awaiting.modes.length && gift.candidates.length > 1) {
      const standing = (player: PlayerId): number =>
        scoreFeatures(playerFeatures(state, this.registry, player, false, DEFAULT_WEIGHTS.landCap), DEFAULT_WEIGHTS);
      let least = 0;
      let leastStanding = Infinity;
      for (const [i, player] of gift.candidates.entries()) {
        const at = standing(player);
        if (at < leastStanding) {
          least = i;
          leastStanding = at;
        }
      }
      return [least];
    }
    // "Its controller may draw a card" (Edric, Spymaster of Trest): the engine
    // asks each player with a mode that does nothing yet, and what a yes does
    // is on the card. Read as nothing it was turned down, every free card
    // Edric's attackers were offered (a bot survey, 2026-12-16).
    // One mana of any colour, asked as the effect resolves (Lotus Cobra's
    // landfall, Chromatic Sphere): a colour of ours that the hand wants
    // (`colorToName`). The first listed is white, which a mono-green deck made
    // with a hand of green spells, and v2's playouts, which cast nothing with
    // it, had every colour the same (random-deck games, 2026-12-17).
    if (minModes === 1 && maxModes === 1 && awaiting.modes.length > 1) {
      const made = awaiting.modes.map((m) =>
        m.effect.kind === "add-mana" && m.cost === undefined && typeof m.effect.mana === "string" ? (m.effect.mana as string) : "",
      );
      if (allColors(made)) {
        return [made.indexOf(colorToName(state, this.registry, view.player, made, true))];
      }
    }
    // A draw that an optional replacement of ours makes a better one
    // (`nextDrawFor`: "Draw a card" beside each "instead"): one that still
    // puts a card of our choosing in our hand (`drawReplacedForChoice`:
    // Abundance's land or nonland, Archmage Ascension's search) is taken.
    // Every mode is blank, so it was the plain draw, listed first (41
    // random-deck games, 2026-12-17). A replacement that skips the draw
    // (Obstinate Familiar, Pursuit of Knowledge) is left to the rest.
    const draws = awaiting.nextDrawFor?.effects;
    if (awaiting.nextDrawFor?.more === true) return [draws?.indexOf("draw") ?? 0];
    if (draws !== undefined && minModes === 1 && maxModes === 1 && draws.includes("draw")) {
      const better = draws.findIndex(
        (choice) => typeof choice === "object" && choice !== null && this.drawReplacedForChoice(state, choice.printed),
      );
      if (better >= 0) return [better];
    }
    // The kind Abundance reveals for: each mode puts the first card of its
    // kind into our hand, so the kind whose cards left in our library our
    // hand wants more, on the whole (`wantedInHand`; their order unknown).
    // "Land", listed first, was named with eight lands out.
    if (minModes === 1 && maxModes === 1 && awaiting.modes.length > 1 && awaiting.modes.every((m) => revealsToHand(m.effect))) {
      const wanted = this.wantedInHand(state);
      const library = state.zones.perPlayer[view.player].library;
      let best = -1;
      let bestWorth = -Infinity;
      awaiting.modes.forEach((mode, i) => {
        if (mode.effect.kind !== "reveal-until") return;
        const filter = mode.effect.filter;
        const kind = library.filter((id) => matchesFilter(state, this.registry, id, filter, { you: view.player }));
        if (kind.length === 0) return;
        const worth = kind.reduce((sum, id) => sum + wanted(id), 0) / kind.length;
        if (worth > bestWorth) {
          best = i;
          bestWorth = worth;
        }
      });
      if (best >= 0) return [best];
    }
    const blank = awaiting.modes[0];
    const asksNothing =
      awaiting.modes.length === 1 &&
      blank?.effect.kind === "sequence" &&
      blank.effect.effects.length === 0 &&
      awaiting.cost === undefined &&
      blank.cost === undefined;
    const yes = asksNothing ? offeredToEach(this.sourceDefinition(state, awaiting.source), awaiting.modes[0].text) : null;
    if (yes !== null) {
      const me = view.player;
      const worth = effectWorth(yes, {
        state,
        me,
        controller: me,
        targets: awaiting.targets,
        source: awaiting.source,
        cards: this.registry,
        ...(awaiting.triggerObject !== undefined ? { triggerObject: awaiting.triggerObject } : {}),
      });
      return worth > 0 ? [0] : [];
    }
    // A guess about a card we can't see (Gollum, Scheming Guide; Master of
    // Predicaments): by what we could know — how much of its owner's hand
    // and library together, none of it seen, is the kind asked about (the
    // engine counted it as it asked) — never the card itself. Yes only when
    // most of it is.
    if (awaiting.guess !== undefined) {
      return [awaiting.guess.matching * 2 > awaiting.guess.unseen ? 0 : 1];
    }
    // The card a dig of ours just exiled, offered to our hand (Tainted
    // Pact): taken when it is near the best the library still holds
    // (`bot/dig.ts`), and turned down to dig on otherwise. `effectWorth`
    // calls any card a card, so the first one offered was always taken.
    const dug = offeredByDig(state, this.registry, this.playerId);
    if (dug !== null) {
      return takesOffered(state, this.playerId, dug.offered, dug.exiled, this.wantedInHand(state)) ? [0] : [];
    }
    // One more card exiled toward a limit (Dance with Calamity).
    const presses = pressesOn(state, this.registry, this.playerId);
    if (presses !== null) return presses ? [0] : [];
    // "You may prevent X of that damage" (Battletide Alchemist): for damage
    // to us, prevent; to anyone else, let it through.
    if (awaiting.mayPreventFor !== undefined) {
      const redirect = awaiting.mayPreventFor.redirect;
      if (redirect === undefined) return [awaiting.mayPreventFor.recipient === view.player ? 0 : 1];
      // "You may have that damage dealt to you instead" (Blood of the
      // Martyr): only to save a creature of ours it would kill, and only
      // while it leaves us well alive — never for anyone else's.
      const from = redirect.from;
      const me = state.players[view.player];
      if (from === undefined || state.objects[from]?.controller !== view.player) return [1];
      if (redirect.to.kind !== "player" || redirect.to.player !== view.player) return [1];
      const c = computeCharacteristics(state, this.registry, from);
      const kills =
        !c.keywords.has("indestructible") && redirect.amount >= lethalDamageLeft(c, state.objects[from]?.damageMarked ?? 0);
      return [kills && me.life - redirect.amount >= 5 ? 0 : 1];
    }
    // The colour of the mana another player's mana ability gives us (Spectral
    // Searchlight's "they choose"): the one our hand wants, as a split's units
    // go (`chooseManaSplit`). `effectWorth` prices every colour alike, so the
    // first mode — white — took it whatever the hand held.
    const given = awaiting.manaAbilityPick?.picks;
    if (given !== undefined && given.every((pick) => pick.length === 1)) {
      const colors = given.map((pick) => pick[0]);
      const split = this.chooseManaSplit(view, colors, 1);
      const wanted = colors.findIndex((color) => (split[color] ?? 0) > 0);
      if (wanted >= 0) return [wanted];
    }
    // "You may have this become a copy of it until end of turn" (Sarkhan,
    // Soul Aflame): taken when this can still attack this turn and would be
    // the bigger attacker for it. `effectWorth` has nothing for a
    // `become-copy`, so the tie declined, and that was v2's answer too
    // whenever its search ran out of time (a live game, 2026-11-19: Sarkhan
    // stayed a 2/4 beside Terror of the Peaks). Not while a card in hand is
    // one this permanent's own cost reduction applies to: a copy has lost it.
    const offered = awaiting.modes.length === 1 && minModes === 0 ? awaiting.modes[0].effect : undefined;
    // "You may repeat this process any number of times", a card for its mana
    // value in life each time (Ad Nauseam): see `paysForAnother`. A repeat
    // read as nothing was turned down, so in every look-ahead five mana
    // bought one card, and the spell was never cast (the card census,
    // 2026-12-16).
    if (asksToBuyAnother(awaiting)) {
      return this.paysForAnother(state) ? [0] : [];
    }
    if (
      offered?.kind === "become-copy" &&
      offered.target === "source" &&
      offered.of === "trigger-object" &&
      offered.until === "end-of-turn" &&
      awaiting.triggerObject !== undefined
    ) {
      const self = state.objects[awaiting.source];
      const other = state.objects[awaiting.triggerObject];
      const step = state.turn.step;
      const beforeAttacks = step === "upkeep" || step === "draw" || step === "precombat-main" || step === "begin-combat";
      if (
        self?.zone === "battlefield" &&
        other?.zone === "battlefield" &&
        self.controller === this.playerId &&
        activePlayerOf(state) === this.playerId &&
        beforeAttacks &&
        !self.tapped &&
        !self.summoningSick
      ) {
        const mine = computeCharacteristics(state, this.registry, awaiting.source);
        const theirs = computeCharacteristics(state, this.registry, awaiting.triggerObject);
        const name = rulesTextName(self);
        const reductions = this.registry.has(name)
          ? this.registry.get(name).static.flatMap((s) => (s.costModification?.applies !== undefined ? [s.costModification.applies] : []))
          : [];
        const discounts = (state.zones.perPlayer[this.playerId]?.hand ?? []).some((card) =>
          reductions.some((filter) => matchesFilter(state, this.registry, card, filter, { you: this.playerId })),
        );
        if (theirs.types.includes("creature") && theirs.power > mine.power && !discounts) return [0];
      }
    }
    const context = {
      state,
      me: this.playerId,
      cards: this.registry,
      targets: awaiting.targets,
      source: awaiting.source,
      ...(awaiting.triggerObject !== undefined ? { triggerObject: awaiting.triggerObject } : {}),
      ...(awaiting.lastKnownRefs?.player !== undefined
        ? { triggerPlayer: awaiting.lastKnownRefs.player }
        : {}),
      ...(awaiting.triggerValue !== undefined ? { triggerValue: awaiting.triggerValue } : {}),
    };
    const cost = costWorth(state, this.playerId, {
      ...(awaiting.cost !== undefined ? { mana: awaiting.cost } : {}),
      ...(awaiting.costLife !== undefined ? { life: awaiting.costLife } : {}),
      ...(awaiting.costEnergy !== undefined ? { energy: awaiting.costEnergy } : {}),
    });
    // A trigger's modes are chosen as it goes on the stack, their targets
    // after (rule 603.3c): each by the best it could be aimed at. Read with
    // no target, Hullbreaker Horror's "choose up to one — return target
    // nonland permanent to its owner's hand" was worth nothing, so in every
    // look-ahead its spells returned nothing.
    const unaimed = awaiting.announcing === true ? announcedTargets(this.sourceDefinition(state, awaiting.source), awaiting.modes) : null;
    const scored = awaiting.modes
      .map((mode, index) => ({
        index,
        worth:
          (unaimed?.[index] !== undefined
            ? worthUnaimed(mode.effect, unaimed[index], { ...context, controller: awaiting.player })
            : effectWorth(mode.effect, {
                ...context,
                controller: awaiting.modesController ?? awaiting.player,
              })) +
          // What paying it brings, where the card keeps that apart (Grist's −2).
          (minModes === 0
            ? effectWorth(ifWeDo(this.sourceDefinition(state, awaiting.source), mode.text), { ...context, controller: this.playerId })
            : 0) +
          // A mode's own mana (an `unless`'s "{B} or {3}"), paid only if it's chosen.
          (mode.cost !== undefined ? costWorth(state, this.playerId, { mana: mode.cost }) : 0),
      }))
      .sort((a, b) => b.worth - a.worth || a.index - b.index);
    // The fewest modes allowed, best first; then any more that are worth
    // having on their own.
    const chosen = scored.slice(0, minModes);
    for (const mode of scored.slice(minModes)) {
      if (chosen.length >= maxModes || mode.worth <= 0) break;
      chosen.push(mode);
    }
    // Not our last life, for whatever it buys. Each of fourteen triggers of
    // Erebos, Bleak-Hearted asked for 2 life, and this said yes to all of
    // them: v2 found "no" as deadly as "yes", since the next was paid in
    // every look-ahead, and died of the last (a hunt game, p04 turn 28,
    // 2026-12-24).
    if (
      minModes === 0 &&
      typeof awaiting.costLife === "number" &&
      awaiting.costLife > 0 &&
      (state.players[this.playerId]?.life ?? 0) - awaiting.costLife <
        // Where saying no has a price of its own, the last point alone.
        (awaiting.onDecline === undefined ? LIFE_KEPT_PAYING : 1)
    ) {
      return [];
    }
    if (minModes === 0) {
      // "They may tap that permanent. If they don't, you create a Vampire"
      // (Charismatic Conqueror): what a no brings is in the effect that asks.
      // Unread it was nothing, and so was every punisher's yes: 46 cards
      // (`bot:strength`, 2026-12-29).
      const asking = state.suspendedResolutions.at(-1);
      const declined =
        awaiting.onDecline === undefined && asking !== undefined && asking.effect !== null && asking.effect.kind === "each-player-may"
          ? effectWorth(asking.effect.ifDidnt, { ...context, controller: asking.controller, triggerPlayer: this.playerId })
          : effectWorth(awaiting.onDecline, { ...context, controller: awaiting.declineController ?? awaiting.player });
      // Nothing worth having alone may still beat what declining lets
      // happen: paying the punisher's {1}.
      const best = scored[0];
      if (chosen.length === 0 && best !== undefined && maxModes > 0) chosen.push(best);
      // Asked whichever way the worth below falls: v2 searches this choice
      // over our answer, and has to be told when it was declined to keep a
      // spell castable (`declinedForASpell`) — its rollouts make the mana free.
      const paying = chosen.map((mode) => mode.index).sort((a, b) => a - b);
      // An {X} that draws a card for each is priced by the amount
      // (`chooseModesX`), and none of it is a no.
      if (drawsForX(awaiting, paying)) {
        const offer = view.legalActions().find((l) => l.kind === "choose-modes");
        const most = offer?.kind === "choose-modes" ? (offer.xCost?.maxX ?? 0) : 0;
        return most === 0 || this.drawsWorthPaying(state, most) > 0 ? paying : [];
      }
      const taken = chosen.reduce((sum, mode) => sum + mode.worth, 0) + cost;
      // The spell is put off a turn, not lost: paying is declined for it
      // only while paying gains no more than that delay is worth
      // (`SPELL_DELAY_PER_MANA` of the spells' mana). It was declined for any
      // spell, whatever declining cost, and a 4/4 went to its echo so that a
      // Grizzly Bears could be cast.
      if (this.declinedChoice === awaiting) this.declinedChoice = null;
      if (paying.length > 0 && this.payingCostsASpell(view, paying)) {
        const delay = SPELL_DELAY_PER_MANA * (this.paidChoiceMemo?.lost ?? 0);
        if (taken - declined <= delay) {
          this.declinedChoice = awaiting;
          return [];
        }
      }
      if (taken <= declined) return [];
    }
    return chosen.map((mode) => mode.index).sort((a, b) => a - b);
  }

  /** Of a chosen mode's {X} of mana, all we can pay, but for one that draws a
   * card for each (`drawsWorthPaying`). */
  chooseModesX(view: ControllerView, modes: readonly number[], most: number): number {
    const awaiting = view.state.awaiting;
    if (awaiting?.kind !== "choose-modes" || !drawsForX(awaiting, modes)) return most;
    return this.drawsWorthPaying(view.state, most);
  }

  /** Whether `payingCostsASpell` looks ahead at all. Off in a rollout's
   * stand-ins (`CombatRolloutController`, `PlayingRolloutController`): each
   * look is a dozen copies of the game, and a rollout crossing three
   * opponents' draw steps under a Smothering Tithe would make three. */
  protected readonly looksPastChoices: boolean = true;
  /** Set while `payingCostsASpell` looks ahead, so a second choice the look
   * meets is answered by worth alone rather than by another look. */
  private lookingPastAChoice = false;
  /** `payingCostsASpell`'s last answer, by the pending choice it was asked
   * about: v2 asks again for the same decision (`EvalBotController.decide`).
   * By the `awaiting` object and not the state, which the game changes in
   * place — keyed on that, the first answer of a game stood for every
   * later choice. */
  private paidChoiceMemo: {
    readonly awaiting: object;
    readonly modes: string;
    readonly costs: boolean;
    /** The total mana value of the spells paying would cost, each at least 1. */
    readonly lost: number;
  } | null = null;

  /**
   * Whether paying an optional choice's mana, on our own turn, costs us a
   * spell we'd cast in the main phase that follows: looked ahead both ways
   * (`mainPhaseCastsAfter`), some card is castable having declined and not
   * having paid. Smothering Tithe's {2} at the draw step, Mana Vault's {4}
   * at the upkeep (which untaps it for {3}, a mana down), Rhystic Study's
   * {1} over the spell we cast before the next.
   *
   * Priced by worth alone, the mana was a point or two against a Treasure
   * for an opponent, and paid every time; and v2's search agreed, since its
   * rollouts pass our own seat and never cast what the mana was for. One
   * game watched (2026-11-14): Giada's bot paid the Tithe's {2} on six
   * lands with a six-mana commander and True Conviction in hand, for four
   * turns, and cast nothing; The Ur-Dragon's paid both and never recast it.
   */
  protected payingCostsASpell(view: ControllerView, modes: readonly number[]): boolean {
    const state = view.state;
    const awaiting = state.awaiting;
    if (awaiting?.kind !== "choose-modes" || awaiting.player !== this.playerId) return false;
    if (awaiting.cost === undefined && !modes.some((i) => awaiting.modes[i]?.cost !== undefined)) return false;
    if (!this.looksPastChoices || this.lookingPastAChoice || activePlayerOf(state) !== this.playerId) return false;
    const step = state.turn.step;
    if (step !== "upkeep" && step !== "draw" && step !== "precombat-main") return false;
    const key = modes.join(",");
    if (this.paidChoiceMemo?.awaiting === awaiting && this.paidChoiceMemo.modes === key) return this.paidChoiceMemo.costs;
    this.lookingPastAChoice = true;
    let lost = 0;
    try {
      const paid = this.mainPhaseCastsAfter(view, { type: "choose-modes", player: this.playerId, modes: [...modes] });
      const kept = paid === null ? null : this.mainPhaseCastsAfter(view, { type: "choose-modes", player: this.playerId, modes: [] });
      if (paid !== null && kept !== null) {
        for (const card of kept.cards) {
          if (paid.cards.has(card)) continue;
          const name = state.objects[card]?.cardName;
          const cost = name !== undefined && this.registry.has(name) ? this.registry.get(name).manaCost : null;
          lost += Math.max(1, cost === null ? 0 : manaValue(parseManaCost(cost)));
        }
        // Or fewer of them together: with eleven cards in hand and seven mana,
        // each of Glarb's spells was still castable after Mystic Remora's {3},
        // then its {4} and {5}, and the seat discarded every cleanup (a game
        // read by eye, 2026-12-22).
        lost = Math.max(lost, kept.mana - paid.mana);
      }
    } finally {
      this.lookingPastAChoice = false;
    }
    this.paidChoiceMemo = { awaiting, modes: key, costs: lost > 0, lost };
    return lost > 0;
  }

  /** Whether this bot's answer to the choice pending on `state` was to
   * decline so as to keep the mana for a spell (`payingCostsASpell`): an
   * answer v2 keeps, as it keeps a shock land's, because its rollouts can't
   * see that spell — unless what they do see of declining costs more than
   * that spell's delay (`manaDeclinedFor`). */
  protected declinedForASpell(state: GameState): boolean {
    return state.awaiting !== null && this.declinedChoice === state.awaiting;
  }

  /** The choice `chooseModes` last declined to keep a spell castable, by its
   * `awaiting` object (as `paidChoiceMemo` is kept): paying that costs a
   * spell isn't always declined for it. */
  private declinedChoice: object | null = null;

  /** The total mana value of the spells `declinedForASpell`'s answer kept
   * castable (each at least 1); 0 when it wasn't declined for one. */
  protected manaDeclinedFor(state: GameState): number {
    if (!this.declinedForASpell(state) || this.paidChoiceMemo?.awaiting !== state.awaiting) return 0;
    return this.paidChoiceMemo.lost;
  }

  /**
   * The cards this bot would cast (`castsWeWouldMake`), and the most mana it
   * could spend on them together (`manaSpendable`), once this turn's
   * precombat main phase is reached with the stack empty, having answered
   * the pending choice with `answer`: everyone passing, a further choice of
   * ours answered as we would. `null` when the look can't get there — the
   * engine refused a step, another player is asked something, the turn ends.
   */
  private mainPhaseCastsAfter(view: ControllerView, answer: Action): { readonly cards: ReadonlySet<ObjectId>; readonly mana: number } | null {
    const turn = view.state.turn.number;
    let at = view.viewAfter?.(answer) ?? null;
    for (let i = 0; at !== null && i < 16; i += 1) {
      const state = at.state;
      if (state.result.over || state.turn.number !== turn) return null;
      let next: Action | readonly Action[];
      if (state.awaiting !== null) {
        if (state.awaiting.player !== this.playerId) return null;
        const reply = answerAwaited(this, at);
        if (reply === null) return null;
        next = reply;
      } else if (
        state.turn.step === "precombat-main" &&
        state.zones.shared.stack.length === 0 &&
        state.priority.holder === this.playerId
      ) {
        const offers = this.castsWeWouldMake(state, at.legalActions());
        return { cards: new Set(offers.map((offer) => offer.card)), mana: this.manaSpendable(state, offers) };
      } else if (state.turn.step !== "upkeep" && state.turn.step !== "draw" && state.turn.step !== "precombat-main") {
        return null;
      } else {
        const order = state.turnOrder.filter((p) => !state.players[p].hasLost);
        const from = Math.max(0, order.indexOf(state.priority.holder ?? this.playerId));
        next = [...order.slice(from), ...order.slice(0, from)].map((p) => passFor(p));
      }
      at = carryOn(at, next);
    }
    return null;
  }

  /**
   * "N mana in any combination of …", split by need: one unit at a time to
   * the colour the coloured pips of our hand's spells and our commanders in
   * the command zone want most, less what the pool already holds; past what
   * they want, shared among our commander's colours (and any the hand
   * wants), or the hand's colours without a commander, or all of them. Before it
   * every unit went to the first colour offered — white — and a red-green
   * Klauth deck's attack made a pool it couldn't spend (a live report,
   * 2026-10-08).
   */
  chooseManaSplit(
    view: ControllerView,
    colors: readonly ManaType[],
    amount: number,
  ): Readonly<Partial<Record<ManaType, number>>> {
    const state = view.state;
    const me = this.playerId;
    const want = new Map<ManaType, number>(colors.map((c) => [c, 0]));
    const castable = [
      ...state.zones.perPlayer[me].hand,
      ...state.zones.shared.command.filter((id) => state.objects[id]?.owner === me),
    ];
    for (const id of castable) {
      const name = state.objects[id]?.cardName;
      if (name === undefined || !this.registry.has(name)) continue;
      const def = this.registry.get(name);
      if (def.manaCost === null || def.types.includes("land")) continue;
      for (const [color, n] of Object.entries(parseManaCost(def.manaCost).colored)) {
        if (want.has(color as ManaType)) want.set(color as ManaType, (want.get(color as ManaType) ?? 0) + n);
      }
    }
    for (const unit of state.players[me]?.manaPool ?? []) {
      if (want.has(unit.type)) want.set(unit.type, (want.get(unit.type) ?? 0) - unitCount(unit));
    }
    const identity = new Set<ManaType>(state.players[me]?.commanderIdentity ?? []);
    const wanted = new Set(colors.filter((c) => (want.get(c) ?? 0) > 0));
    const rank = (c: ManaType): number => (identity.has(c) ? 2 : 0) + (wanted.has(c) ? 1 : 0);
    // Past what the hand wants, the rest is shared among the best-ranked
    // colours only — not spread over all five.
    const top = Math.max(...colors.map(rank));
    const spare = colors.filter((c) => rank(c) === top);
    const counts: Partial<Record<ManaType, number>> = {};
    for (let i = 0; i < amount; i += 1) {
      let best: ManaType | undefined;
      let bestShort = 0;
      for (const c of colors) {
        const short = (want.get(c) ?? 0) - (counts[c] ?? 0);
        if (short > bestShort || (short === bestShort && best !== undefined && rank(c) > rank(best))) {
          best = c;
          bestShort = short;
        }
      }
      if (best === undefined) {
        for (const c of spare) if (best === undefined || (counts[c] ?? 0) < (counts[best] ?? 0)) best = c;
      }
      if (best === undefined) break;
      counts[best] = (counts[best] ?? 0) + 1;
    }
    return counts;
  }

  /** The cheapest of what may be sacrificed — see `cheapestPermanents` —
   * unless the rest of our own effect reads which it was (`sacrificeFor`). */
  chooseSacrifices(
    view: ControllerView,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[] {
    const { state } = view;
    const rest = state.suspendedResolutions.at(-1);
    if (count === 1 && rest !== undefined && rest.effect !== null && rest.controller === this.playerId) {
      const ctx = { state, me: this.playerId, controller: this.playerId, targets: rest.targets, source: rest.source, cards: this.registry };
      const best = sacrificeFor(rest.effect, eligible, ctx);
      if (best !== null) return [best];
    }
    return this.cheapestPermanents(state, eligible, count);
  }

  /** Surplus lands first, then what the board can't cast soon — see
   * `chooseBottomOfHand`. v1 used to discard from the front of its hand. */
  chooseDiscards(
    hand: readonly GameObject[],
    count: number,
    view?: ControllerView,
  ): readonly ObjectId[] {
    const lands =
      view === undefined
        ? 0
        : view.state.zones.shared.battlefield.filter(
            (id) =>
              view.state.objects[id]?.controller === this.playerId &&
              computeCharacteristics(view.state, this.registry, id).types.includes("land"),
          ).length;
    return chooseBottomOfHand(hand, this.registry, count, lands);
  }

  /**
   * Keep or throw back the opening hand — see `bot/mulligan.ts` for the policy
   * and, in particular, for how it decides that going down a card is worth it.
   * `AutomaticController` keeps everything, including a one-lander.
   */
  mulligan(view: ControllerView, count: number): boolean {
    const hand = view.state.zones.perPlayer[this.playerId].hand.map(
      (id) => view.state.objects[id],
    );
    return shouldMulligan(
      hand,
      this.registry,
      count,
      view.state.rules,
      deckBias(view.state, this.playerId)?.mulligan,
    );
  }

  /**
   * `count` of our own cards and permanents to give up from several zones at
   * once (`exile-from-zones`): the graveyard's first, then the hand's least
   * useful (`leastUsefulTo`), then the cheapest permanents
   * (`cheapestPermanents`) — the card that asked last of all, since Lich's
   * Mastery leaving loses the game. v2's search weighs the other answers.
   */
  private leastToLoseAcrossZones(state: GameState, eligible: readonly ObjectId[], count: number): readonly ObjectId[] {
    const zone = (id: ObjectId): string | undefined => state.objects[id]?.zone;
    const source = state.decisionSource?.object;
    const graveyard = eligible.filter((id) => zone(id) === "graveyard");
    const hand = eligible.filter((id) => zone(id) === "hand");
    const permanents = eligible.filter((id) => zone(id) === "battlefield" && id !== source);
    const ordered = [
      ...graveyard,
      ...this.leastUsefulTo(state, this.playerId, hand, hand.length),
      // A stack is ranked once for each token in it; each id is picked once.
      ...new Set(this.cheapestPermanents(state, permanents, Number.MAX_SAFE_INTEGER)),
      ...eligible.filter((id) => id === source),
    ];
    return ordered.slice(0, count);
  }

  /** The spell or ability resolving now (the top of the stack), if another
   * player controls it: a choice it asks of us is one we make against them. */
  private resolvingForAnother(state: GameState): boolean {
    const top = state.objects[state.zones.shared.stack[state.zones.shared.stack.length - 1]];
    return top !== undefined && top.controller !== this.playerId;
  }

  /** The effect of the spell or ability resolving now, as text to look a
   * field up in; empty when it can't be read off a card. */
  private resolvingEffectText(state: GameState): string {
    const top = state.objects[state.zones.shared.stack[state.zones.shared.stack.length - 1]];
    const effect = top === undefined ? undefined : stackEffectOf(this.registry, top);
    return effect === undefined ? "" : JSON.stringify(effect);
  }

  /** The `count` cards of `eligible` that would do `player` the least good in
   * hand, read as `chooseBottomOfHand` reads a hand mid-game against the
   * lands `player` has out: cheap spells and ones still out of reach first. */
  /** The `count` cards of `eligible` that `player` would least want to lose:
   * all but the ones `leastUsefulTo` would give up. */
  private mostUsefulTo(
    state: GameState,
    player: PlayerId,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[] {
    if (count <= 0) return [];
    const spare = new Set(this.leastUsefulTo(state, player, eligible, Math.max(0, eligible.length - count)));
    return eligible.filter((id) => !spare.has(id)).slice(0, count);
  }

  private leastUsefulTo(
    state: GameState,
    player: PlayerId,
    eligible: readonly ObjectId[],
    count: number,
  ): readonly ObjectId[] {
    const lands = state.zones.shared.battlefield.filter(
      (id) =>
        state.objects[id]?.controller === player &&
        computeCharacteristics(state, this.registry, id).types.includes("land"),
    ).length;
    const cards = eligible.flatMap((id) => (state.objects[id] === undefined ? [] : [state.objects[id]]));
    return chooseBottomOfHand(cards, this.registry, count, lands);
  }

  /**
   * Pay a shock land's life (Stomping Ground's 2) when the land untapped lets
   * a spell be cast this turn that it wouldn't tapped, and life stays above
   * `SHOCK_LIFE_FLOOR` after paying. Otherwise let it enter tapped. The bots
   * used to never pay, so a lone Stomping Ground beside Birds of Paradise
   * came in tapped and the Birds waited a turn.
   *
   * A spell that mana left to the player would finish counts too
   * (`byHandCasts`: Gemstone Mine's counters), asked only when the payer's
   * own casts come out even; `paidForByHand` then says so, for a search that
   * can't see such a spell either (`EvalBotController.decide`).
   */
  payLifeForUntapped(view: ControllerView, source: ObjectId, life: number): boolean {
    this.paidForByHand = null;
    // It enters as it will whatever is paid (a Farseek's): nothing for the life.
    const asked = view.state.awaiting;
    if (asked?.kind === "pay-life-for-untapped" && asked.anyway !== undefined) return false;
    const have = view.state.players[this.playerId]?.life ?? 0;
    if (have - life <= SHOCK_LIFE_FLOOR) return false;
    const answer = (pay: boolean): Action => ({ type: "pay-life-for-untapped", player: this.playerId, pay });
    const castable = (pay: boolean): number => {
      const after = view.legalActionsAfter?.(answer(pay));
      if (after === null || after === undefined) return 0;
      return new Set(
        after.flatMap((a) => (a.kind === "cast-spell" && this.wouldCast(view.state, a) ? [a.card] : [])),
      ).size;
    };
    const paid = castable(true);
    const unpaid = castable(false);
    if (paid !== unpaid) return paid > unpaid;
    // A land a fetch finds enters while the fetch is still resolving, with
    // nobody to cast anything yet, so both answers read as casting nothing:
    // what its colours would pay for, then (`castGain`), in our main phase.
    const ours = view.state.turnOrder[view.state.turn.activePlayerIndex] === this.playerId;
    const main = view.state.turn.step === "precombat-main" || view.state.turn.step === "postcombat-main";
    if (paid === 0 && view.state.zones.shared.stack.length > 0 && ours && main) {
      return castGain(view.state, this.registry, this.playerId, source) >= 1;
    }
    const byHand = (pay: boolean): number => {
      const at = view.viewAfter?.(answer(pay)) ?? null;
      return at === null ? 0 : this.byHandCasts(view.state, at, at.legalActions()).length;
    };
    if (byHand(true) <= byHand(false)) return false;
    this.paidForByHand = view.state;
    return true;
  }

  /** The board on which `payLifeForUntapped` last paid for a spell only
   * by-hand mana finishes, or `null`: v2 keeps that answer unsearched. */
  protected paidForByHand: GameState | null = null;

  /** Surplus lands, then the most expensive spells — see `chooseBottomOfHand`. */
  chooseBottomOfLibrary(
    hand: readonly GameObject[],
    count: number,
    view?: ControllerView,
  ): readonly ObjectId[] {
    const bias = view === undefined ? undefined : deckBias(view.state, this.playerId)?.mulligan;
    return chooseBottomOfHand(hand, this.registry, count, 0, bias);
  }

  /** Whether this bot would cast `o` now, given the mana: none of the
   * reasons it holds a spell applies. What `act` casts from, and what a land
   * drop's `castableAfter` counts. `afterCombat` is a wipe asked about for
   * then (`savesForWipe`). */
  private wouldCast(state: GameState, o: CastSpellLegal, afterCombat = false): boolean {
    return (
      // Never asks another player to help pay (rule 702.132a): in a game of
      // opponents the help rarely comes, and a refusal leaves nothing done.
      o.assist === undefined &&
      !this.taxWouldKill(state, o) &&
      !this.leavesUsABill(state, o) &&
      !this.aimsOnlyAtWrongSide(state, o) &&
      // By the creature, with each opponent's a share of ours: not said of a
      // wipe that takes two Bears for three Craw Wurms.
      !(this.harmsOnlyUs(state, o) && !this.wipeIsDue(state, o)) &&
      !this.holdsOwnPhaseOut(state, o) &&
      !this.holdsTakeForBetter(state, o) &&
      !this.holdsRemovalForMore(state, o) &&
      !this.holdsCounterForNothing(state, o) &&
      !this.holdsCloneForMore(state, o) &&
      !this.holdsXForMore(state, o) &&
      !this.holdsForOtherFace(state, o) &&
      !this.holdsTopTutor(state, o) &&
      !this.waitsForTheStack(state, o) &&
      !this.holdsLandWipe(state, o) &&
      !this.wastedNow(state, o) &&
      !this.waitsForAttackOnUs(state, o) &&
      !this.doesNothingNow(state, o) &&
      !this.runsLibraryOut(state, o) &&
      !this.givesTooMuchFor(state, o) &&
      !this.drawsTooDear(state, o) &&
      !this.holdsForASpell(state, o) &&
      (afterCombat || !this.holdsWipeForCombat(state, o)) &&
      !this.holdsNinjaForCombat(state, o) &&
      !(this.holdsWipeForMore(state, o) && this.wipeClearsTheWay(state, o) === null) &&
      !this.holdsManaForMain(state, o) &&
      // A token-compensating removal instant waits for an opponent's turn
      // (`holdsCompensationFor`, which v2 checks against the target).
      !(compensatesTarget(this.registry, o.cardName) && activePlayerOf(state) === this.playerId && !this.neverOnTheirTurn(state, o)) &&
      !this.castEnough(state, o)
    );
  }

  /**
   * Whether `offer` is our commander's lesser face, its deck built for the
   * other: Esika, God of the Tree for three mana, a 1/4, where The Prismatic
   * Bridge at five puts a creature into play every turn. Cast as soon as there
   * was the mana for her, by both bots in every game, she was in the way of
   * it from then on: the average Esika deck won 5% of 119 quick games so, no
   * more than with no commander at all, and 13% with the Bridge alone
   * (2026-12-31). Read by what each keeps doing ({@link engineWorthDeployed});
   * not one she can turn into herself, and not for ever: a deck short of the
   * colours by {@link OTHER_FACE_BY} takes what it can have.
   */
  protected holdsForOtherFace(state: GameState, offer: LegalAction): boolean {
    if (offer.kind !== "cast-spell" || (state.turn.round ?? 0) > OTHER_FACE_BY) return false;
    const card = state.objects[offer.card];
    if (card?.isCommander !== true || card.zone !== "command" || !this.registry.has(card.cardName)) return false;
    const faces = this.registry.get(card.cardName).faces ?? [];
    const cast = faces[offer.face ?? 0];
    const other = faces[1 - (offer.face ?? 0)];
    if (faces.length !== 2 || cast === undefined || other === undefined || !this.registry.has(cast) || !this.registry.has(other)) return false;
    const [here, there] = [this.registry.get(cast), this.registry.get(other)];
    if (there.manaCost === null || there.types.some((type) => type === "land" || type === "instant" || type === "sorcery")) return false;
    if (/"kind":"(transform|become-copy)|transform/i.test(JSON.stringify([here.activated, here.triggered]))) return false;
    const opponents = state.turnOrder.filter((p) => p !== this.playerId && !state.players[p].hasLost).length;
    return engineWorthDeployed(this.registry, there, opponents) >= engineWorthDeployed(this.registry, here, opponents) + OTHER_FACE_MARGIN;
  }

  /** Whether this card has been cast as often this turn as one ability is used
   * ({@link activationsATurn}): with Tidespout Tyrant out and nobody else's
   * permanent left, Mana Vault returned Basalt Monolith and the Monolith the
   * Vault, each paying for the other, for as long as the game was let run
   * (an average Kinnan deck, 2026-12-30). */
  private castEnough(state: GameState, o: CastSpellLegal): boolean {
    const now = state.turn.number;
    let casts = 0;
    for (const entry of state.journal?.entries ?? []) if (entry.kind === "spell-cast" && entry.turn === now && entry.object === o.card) casts += 1;
    return casts >= this.activationsATurn;
  }

  /**
   * Whether an instant or sorcery's additional cost takes a creature worth
   * more than the spell is (`sacrificedFor`'s scale): the cheapest there is,
   * where that isn't spare. Koma, Cosmos Serpent went to Village Rites for
   * two cards, and Serra Angel to Infernal Plunge for three mana (2026-12-30).
   */
  private givesTooMuchFor(state: GameState, offer: CastSpellLegal): boolean {
    if (offer.sacrifice === undefined || offer.castModal !== undefined || !this.registry.has(offer.cardName)) return false;
    const def = this.registry.get(offer.cardName);
    if (def.additionalCost?.sacrifice === undefined || def.effect === null || def.effect === undefined) return false;
    const fodder = this.cheapestFodder(state, offer.sacrifice.choices);
    // Offered on a board a look past a land finds (`castsWeWouldMake`), it may
    // be a token the land makes, and no object of this one: spare enough.
    if (fodder === undefined || state.objects[fodder] === undefined) return false;
    if (!computeCharacteristics(state, this.registry, fodder).types.includes("creature") || this.isSpareFodder(state, fodder)) return false;
    const cast = this.toCastSpell(state, offer);
    if (cast.type !== "cast-spell" || finishesAnOpponent(state, def.effect, this.playerId)) return false;
    const worth = effectWorth(def.effect, {
      state,
      me: this.playerId,
      controller: this.playerId,
      targets: (cast.targets ?? []).map((t) => t ?? undefined),
      source: offer.card,
      gaveUp: [fodder],
      cards: this.registry,
    });
    const value = targetValue(state, this.registry, { kind: "object", object: fodder });
    return worth <= KILL_WORTH * Math.max(1, value / A_CARD_OF_CREATURE);
  }

  /** Whether casting `legal` (Pact of Negation) leaves a bill for our next
   * upkeep that our permanents couldn't pay, losing us the game there. */
  private leavesUsABill(state: GameState, legal: CastSpellLegal): boolean {
    return (
      this.registry.has(legal.cardName) &&
      leavesUnpayableBill(state, this.registry, this.playerId, this.registry.get(legal.cardName))
    );
  }

  /** Whether casting `legal` would pay a life-paid commander tax (Liesa,
   * Shroud of Dusk) down to 0 or below. The cast is legal (rule 119.4 lets
   * life be paid down to exactly 0), so `legalActions` offers it, but paying
   * it means losing at the next state-based check. */
  private taxWouldKill(state: GameState, legal: CastSpellLegal): boolean {
    const object = state.objects[legal.card];
    if (object === undefined || object.zone !== "command") return false;
    if (!this.registry.get(object.cardName).commanderTaxAsLife) return false;
    const player = state.players[this.playerId];
    const tax = 2 * (player.commanderCastCounts[object.cardName] ?? 0);
    return tax > 0 && player.life - tax <= 0;
  }

  act(view: ControllerView): Action {
    const action = this.propose(view);
    const proposed = this.proposedActivation;
    if (proposed !== null) this.noteActivation(view.state.turn.number, proposed.source, proposed.abilityIndex);
    return action;
  }

  /**
   * Counts an activation that is being handed to the engine, toward
   * `MAX_ACTIVATIONS_PER_TURN`. Counted there and not where it's proposed
   * (the bot audit, 2026-11-10): v2 asks this class what it would do at
   * every window (`propose`) and plays something else at most of them, and
   * each ask used to spend one of the ability's four — after four windows v1
   * stopped proposing an activation that had never happened.
   */
  protected noteActivation(turn: number, source: ObjectId, abilityIndex: number): void {
    if (turn !== this.activationTurn) {
      this.activationTurn = turn;
      this.activations.clear();
    }
    const key = `${source}:${abilityIndex}`;
    this.activations.set(key, (this.activations.get(key) ?? 0) + 1);
  }

  /** The ability `propose` last picked by worth, the pick `act` counts. */
  private proposedActivation: { readonly source: ObjectId; readonly abilityIndex: number } | null = null;

  /** What this bot would do now, with nothing counted as done: `act` for a
   * subclass that may play something else (`EvalBotController`). */
  protected propose(view: ControllerView): Action {
    this.proposedActivation = null;
    this.reachMemo = null;
    this.castMemo = { state: view.state, casts: new Map() };
    const awaited = answerAwaited(this, view);
    if (awaited !== null) return awaited;

    const player = this.playerId;
    // Not a cast that asks another player to help pay (rule 702.132a) — see
    // `wouldCast`.
    // Nor what guards our creatures for the turn, with none to guard: and aimed
    // at the ones it would save, where there are (`bot/guards.ts`).
    const options = view.legalActions().flatMap((o) => (o.kind === "cast-spell" && o.assist !== undefined ? [] : (this.guarding(view.state, o) ?? [])));

    const lands = options.filter((o): o is PlayLandLegal => o.kind === "play-land");
    const fetch = options.find(
      (o): o is ActivateAbilityLegal =>
        o.kind === "activate-ability" &&
        (this.isFreeFetch(view.state, o.source, o.abilityIndex) ||
          this.isManaLandFetchDue(view.state, o.source, o.abilityIndex)),
    );
    if (lands.length > 0 || fetch !== undefined) {
      // A landfall permanent castable now goes first, so the land drop
      // triggers it (`isLandfallPermanent`) — and so the land a fetch finds
      // does: a fetch costs no mana, so the payoff is as castable after it
      // (a live misplay, 2026-10-07: five fetches cracked before Omnath,
      // Locus of Rage).
      const landfall = options.find(
        (o): o is CastSpellLegal =>
          o.kind === "cast-spell" &&
          o.face === undefined &&
          isLandfallPermanent(this.registry, view.state.objects[o.card]?.cardName ?? "") &&
          this.wouldCast(view.state, o),
      );
      if (landfall !== undefined) return this.toCastSpell(view.state, landfall);
    }
    if (lands.length > 0) return this.toPlayLand(this.bestLand(view, lands));
    if (fetch !== undefined) return this.toActivateAbility(view.state, fetch);
    if (this.savesForWipe(view.state, options)) return passFor(player);

    // A cast payoff goes before the turn's other spells (`payoffFirst`): one it
    // would cast now, before those it would. Picked from everything on offer,
    // it was cast with our own trigger still on the stack, and for the sake of
    // a removal spell then held for a better target (2026-12-23).
    const would = options.filter((o): o is CastSpellLegal => o.kind === "cast-spell" && this.wouldCast(view.state, o));
    const casts = would.map((o) => this.toCastSpell(view.state, o));
    // A wipe we need goes before all of them, or their mana is its own.
    const wipe = would.find((o) => this.wipeIsDue(view.state, o));
    const payoff = wipe === undefined ? payoffFirst(view, this.registry, casts, (offer) => this.onceResolved(view, offer)) : null;
    if (payoff !== null) return payoff;
    // A cost reducer that lets a second spell fit this turn (`reducerFirst`).
    const reducer = wipe === undefined ? this.reducerFirst(view, casts) : null;
    if (reducer !== null) return reducer;

    const spells = would.filter((o) => !this.holdsForNextSpell(o, options));
    if (spells.length > 0) {
      // What is worth most first (`castOrderWorth`), the first of a tie; of a
      // card's sneak offers the one that takes back the attacker worth least
      // (rule 702.190a).
      const worth = new Map<CastSpellLegal, number>();
      const worthOf = (o: CastSpellLegal): number => {
        const known = worth.get(o);
        if (known !== undefined) return known;
        const cast = this.toCastSpell(view.state, o);
        const aimed = cast.type === "cast-spell" ? (cast.targets ?? []) : [];
        const value = castOrderWorth(view.state, this.registry, player, o.card, o.cardName, aimed, () => this.dangerNow(view.state));
        worth.set(o, value);
        return value;
      };
      const takesBackLess = (b: CastSpellLegal, a: CastSpellLegal): boolean =>
        a.card === b.card &&
        a.sneakReturn !== undefined &&
        b.sneakReturn !== undefined &&
        blockWorth(view.state, this.registry, b.sneakReturn.object) < blockWorth(view.state, this.registry, a.sneakReturn.object);
      const best =
        wipe ??
        spells.reduce((a, b) => (takesBackLess(b, a) || worthOf(b) > worthOf(a) ? b : a));
      const cast = this.toCastSpell(view.state, best);
      // A "dies" payoff for what the wipe takes goes first (`payoffBeforeWipe`).
      const payoff = this.payoffBeforeWipe(
        view,
        cast,
        spells.map((o) => this.toCastSpell(view.state, o)),
      );
      return payoff ?? cast;
    }

    if (view.state.turn.number !== this.activationTurn) {
      this.activationTurn = view.state.turn.number;
      this.activations.clear();
    }
    // The ability worth most (`activationWorth`), the first of a tie.
    let ability: ActivateAbilityLegal | undefined;
    let abilityWorth = -Infinity;
    for (const o of options) {
      if (
        o.kind !== "activate-ability" ||
        this.isManaOnlyAbility(o) ||
        this.isPointlessReattach(view.state, o) ||
        this.holdsManaLandFetch(view.state, o) ||
        this.holdsCreatureFetch(view.state, o) ||
        (this.activations.get(`${o.source}:${o.abilityIndex}`) ?? 0) >= this.activationsATurn ||
        this.aimsOnlyAtWrongSide(view.state, o) ||
        this.wastedNow(view.state, o) ||
        this.waitsForAttackOnUs(view.state, o) ||
        findsNothing(view.state, this.registry, player, this.offerEffect(o)) ||
        this.holdsManaForMain(view.state, o) ||
        this.activationTapsIntoCrackback(view.state, o) ||
        this.crewsForNothing(view.state, o.source, o.abilityIndex) ||
        this.inertAtZeroX(o) ||
        this.holdsForNextSpell(o, options)
      ) {
        continue;
      }
      const worth = this.activationWorth(view.state, o);
      if (worth !== null && worth > abilityWorth) {
        ability = o;
        abilityWorth = worth;
      }
    }
    if (ability !== undefined) {
      this.proposedActivation = { source: ability.source, abilityIndex: ability.abilityIndex };
      return this.toActivateAbility(view.state, ability);
    }

    return this.handManaLine(view) ?? passFor(player);
  }

  /** The card a hand-mana line is for (`handManaLine`), and the turn it was
   * begun in: `EvalBotController` casts it once its mana is there. */
  protected handManaGoal: { readonly turn: number; readonly card: ObjectId } | null = null;

  /**
   * The next step toward a spell that only **mana a card in hand makes**
   * would pay for, or `null`: Simian Spirit Guide's "exile this card from
   * your hand: add {R}" (rule 605.1a), with any free mana rock in hand
   * (Lotus Petal) cast first. The payer never reaches into a hand
   * (`Game.manaSources`), so such a spell is never among the legal casts
   * and nothing here counted it: on turn one with a land, a Petal and a
   * Spirit Guide a bot played the land and passed, its commander's {2}{R}
   * in reach (a live game, 2026-11-21). The same for mana a permanent of
   * ours keeps as counters (`paysWithStoredCounters`).
   *
   * Asked in our own main phase with an empty stack, where everything else
   * has been considered and passed over. The look plays the free rocks (each
   * resolved), then the hand's mana abilities one more at a time, and stops
   * at the first that makes castable a spell we would cast (`wouldCast`)
   * worth a card to hurry out: mana value {@link HAND_MANA_FLOOR} or more,
   * and not itself one of the cards spent. The step returned is the first
   * of that line; the next window finds the rest.
   */
  protected handManaLine(view: ControllerView): Action | null {
    // Asked twice of one window by v2, once by way of `propose`.
    if (this.byHandAsked?.view !== view) this.byHandAsked = { view, play: this.pickByHand(view, this.byHandPlays(view)) };
    const play = this.byHandAsked.play;
    if (play === null) return null;
    this.handManaGoal = { turn: view.state.turn.number, card: play.cast.card };
    return play.steps[0] ?? null;
  }

  private byHandAsked: { readonly view: ControllerView; readonly play: ByHandPlay | null } | null = null;

  /** Which of the spells by-hand mana would pay for gets it: here the first
   * one come to, the shortest line's. */
  protected pickByHand(_view: ControllerView, plays: Iterable<ByHandPlay>): ByHandPlay | null {
    for (const play of plays) return play;
    return null;
  }

  /** Every spell by-hand mana makes castable, line by line (`handManaLine`). */
  private *byHandPlays(view: ControllerView): Generator<ByHandPlay, void> {
    const state = view.state;
    const me = this.playerId;
    if (view.legalActionsAfter === undefined || state.awaiting !== null) return;
    if (state.zones.shared.stack.length > 0 || activePlayerOf(state) !== me) return;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return;
    const now = view.legalActions();
    // And **mana stored as counters** on a permanent of ours (Jeweled
    // Amulet's "{T}, Remove a charge counter: Add one mana of its last noted
    // type"): the payer leaves a cost that removes counters to the player
    // (`Game.manaSources`), so the mana was never counted either. Slicer's
    // bot died holding Insurrection with six lands and a charged Amulet, the
    // seventh mana, against an opponent it would have killed that turn (a
    // kept live game, 2026-11-22).
    const fromHand = this.byHandMana(state, now);
    if (fromHand.length === 0) return;
    const rocks = now.filter((o): o is CastSpellLegal => {
      if (o.kind !== "cast-spell" || o.face !== undefined || o.castModal !== undefined) return false;
      if (state.objects[o.card]?.zone !== "hand" || !this.registry.has(o.cardName)) return false;
      const def = this.registry.get(o.cardName);
      return (
        def.manaCost !== null &&
        manaValue(parseManaCost(def.manaCost)) === 0 &&
        def.types.includes("artifact") &&
        def.activated.some(isManaAbility)
      );
    });
    const spent = new Set<ObjectId>([...fromHand.map((ways) => ways[0].source), ...rocks.map((o) => o.card)]);
    const castable = new Set(now.flatMap((o) => (o.kind === "cast-spell" ? [o.card] : [])));
    // **A source that costs a permanent** (`sacrificesFodderForMana`) asks
    // more than a card in hand does, since its fodder is there every turn.
    // It waits for the land drop, which may pay for the same spell: Edgar
    // Markov's bot gave a creature to Phyrexian Altar with Savai Triome
    // still in hand (a decision diff, 2026-11-28). And it is for a bigger
    // spell than any we could cast without it, not one more spell.
    const fodder = new Set<ObjectId>();
    for (const [offer] of fromHand) {
      const cost = this.registry.get(offer.cardName).activated?.[offer.abilityIndex]?.cost;
      if (state.objects[offer.source]?.zone === "battlefield" && cost?.sacrifice !== undefined) fodder.add(offer.source);
    }
    const landToPlay = now.some((o) => o.kind === "play-land");
    let biggest: number | null = null;
    const biggestCastable = (): number =>
      (biggest ??= now.reduce(
        (most, o) =>
          o.kind === "cast-spell" && this.registry.has(o.cardName) && this.wouldCast(state, o)
            ? Math.max(most, this.manaValueOf(state.objects[o.card]?.cardName ?? o.cardName))
            : most,
        0,
      ));
    const order = state.turnOrder.filter((p) => !state.players[p].hasLost);
    const from = order.indexOf(me);
    const passes = [...order.slice(from), ...order.slice(0, from)].map((p) => passFor(p));
    const rockSteps = rocks.flatMap((rock) => [this.toCastSpell(state, rock), ...passes]);
    // Each source in each of its ways (`byHandLines`): a Gemstone Mine was
    // only ever tried for its first colour, white, and a second step was
    // the same Mine for blue, which the engine refuses.
    for (const line of this.byHandLines(state, fromHand)) {
      const sacrifices = line.some((step) => step.type === "activate-ability" && fodder.has(step.source));
      if (sacrifices && landToPlay) continue;
      const steps = [...rockSteps, ...line];
      const after = view.legalActionsAfter(steps);
      if (after === null || after === undefined) continue;
      for (const a of after) {
        if (
          a.kind === "cast-spell" &&
          !castable.has(a.card) &&
          !spent.has(a.card) &&
          this.registry.has(a.cardName) &&
          // By the card, not the face it would be cast as (a converted Slicer's
          // back face has no cost of its own).
          this.manaValueOf(state.objects[a.card]?.cardName ?? a.cardName) >= HAND_MANA_FLOOR &&
          (!sacrifices || this.manaValueOf(state.objects[a.card]?.cardName ?? a.cardName) > biggestCastable()) &&
          this.wouldCast(state, a)
        ) {
          yield { steps, cast: a };
        }
      }
    }
  }

  /**
   * The mana abilities among `actions` that the payer leaves to the player
   * (`handManaLine`): a card in our hand's, and one of a permanent of ours
   * that takes counters off itself (`paysWithStoredCounters`). By source,
   * each with its ways: an offer a colour for "one mana of any color".
   */
  private byHandMana(state: GameState, actions: readonly LegalAction[]): ActivateAbilityLegal[][] {
    const bySource = new Map<ObjectId, ActivateAbilityLegal[]>();
    for (const o of actions) {
      if (o.kind !== "activate-ability" || !this.registry.has(o.cardName)) continue;
      const object = state.objects[o.source];
      const ability = this.registry.get(o.cardName).activated?.[o.abilityIndex];
      if (object === undefined || ability === undefined || !isManaAbility(ability)) continue;
      const left =
        object.zone === "hand"
          ? activatesFrom(ability, "hand")
          : object.zone === "battlefield" &&
            object.controller === this.playerId &&
            (paysWithStoredCounters(ability) || this.sacrificesFodderForMana(state, o, ability));
      if (!left) continue;
      const ways = bySource.get(o.source);
      if (ways === undefined) bySource.set(o.source, [o]);
      else ways.push(o);
    }
    return [...bySource.values()];
  }

  /**
   * Whether `offer` is a mana ability paid by **sacrificing a permanent**
   * (Skirk Prospector's "Sacrifice a Goblin: Add {R}", Blood Pet's own,
   * Phyrexian Tower's with a `{T}`), with fodder worth about a mana to pay it: a token, or a
   * creature card of mana value 1 or less (not a Sol Ring to Krark-Clan
   * Ironworks), and no commander. The payer takes a `{T}` source
   * and a Treasure's sacrifice and leaves this one to the player
   * (`Game.manaSources`), so a spell that needs it was never among the legal
   * casts: Skirk Prospector, there for a turn-one Prospector into a turn-two
   * Slicer, was cast in 5 of 53 kept games and never sacrificed (a friend's
   * report, 2026-11-27). What is sacrificed is `toActivateAbility`'s pick
   * (`cheapestFodder`), read here the same way.
   */
  private sacrificesFodderForMana(state: GameState, offer: ActivateAbilityLegal, ability: ActivatedAbility): boolean {
    const cost = ability.cost;
    // A `{T}` one too when what it sacrifices is something else (Phyrexian
    // Tower's "{T}, Sacrifice a creature: Add {B}{B}", 2026-12-11): the payer
    // takes its plain `{T}: Add {C}` and never the second. One that taps and
    // sacrifices itself stays out: the payer pays those (a Treasure's shape).
    if (cost.sacrifice === undefined || (cost.tap && cost.sacrifice === "self")) return false;
    const choices = offer.sacrifice?.choices ?? [];
    const fodder = cost.sacrifice === "self" ? offer.source : choices.length > 0 ? this.cheapestFodder(state, choices, offer.source) : undefined;
    return fodder !== undefined && this.isFodder(state, fodder);
  }

  /**
   * Whether `id` is worth about a mana to sacrifice: a token, or a creature
   * card of mana value {@link FODDER_MANA_VALUE} or less, and no commander.
   */
  protected isFodder(state: GameState, id: ObjectId): boolean {
    const object = state.objects[id];
    if (object === undefined || object.isCommander) return false;
    if (object.isToken) return true;
    const name = printedCardName(object);
    return (
      this.registry.has(name) &&
      this.registry.get(name).types.includes("creature") &&
      this.manaValueOf(name) <= FODDER_MANA_VALUE
    );
  }

  /**
   * The lines of by-hand mana worth a look: the first source alone in each
   * of its ways, then the first two together, then three
   * ({@link HAND_MANA_MOST}), {@link HAND_MANA_LOOKS} lines at most. Each
   * look is a copy of the game, so the count is what a decision pays.
   */
  private byHandLines(state: GameState, sources: readonly (readonly ActivateAbilityLegal[])[]): Action[][] {
    const lines: Action[][] = [];
    let partial: ActivateAbilityLegal[][] = [[]];
    for (const ways of sources.slice(0, HAND_MANA_MOST)) {
      partial = partial.flatMap((line) => ways.map((way) => [...line, way])).slice(0, HAND_MANA_LOOKS);
      for (const line of partial) {
        if (lines.length >= HAND_MANA_LOOKS) return lines;
        lines.push(line.map((o) => this.toActivateAbility(state, o)));
      }
    }
    return lines;
  }

  /**
   * The casts `at`'s board doesn't offer (`offered`, its legal actions) that
   * by-hand mana would pay for, one offer a card: what a look ahead adds to
   * the spells the payer reaches by itself. The same spells `handManaLine`
   * would spend the mana on: worth {@link HAND_MANA_FLOOR} or more, and ones
   * we would cast (`wouldCast`, asked on `state`, the board the choice is
   * made on). Nothing when the view can't look further.
   *
   * A look ahead that counted only the payer's casts never saw these: with
   * Gemstone Mine among five lands a shock land's 2 life went unpaid for the
   * five-drop the Mine finished, and the turn was passed with Monstrous
   * Vortex out (The First Sliver's first watched game, 2026-11-24).
   */
  private byHandCasts(state: GameState, at: ControllerView, offered: readonly LegalAction[]): CastSpellLegal[] {
    if (at.legalActionsAfter === undefined) return [];
    const sources = this.byHandMana(at.state, offered);
    if (sources.length === 0) return [];
    const castable = new Set(offered.flatMap((o) => (o.kind === "cast-spell" ? [o.card] : [])));
    const spent = new Set(sources.map((ways) => ways[0].source));
    const found = new Map<ObjectId, CastSpellLegal>();
    for (const line of this.byHandLines(at.state, sources)) {
      for (const a of at.legalActionsAfter(line) ?? []) {
        if (
          a.kind === "cast-spell" &&
          !castable.has(a.card) &&
          !spent.has(a.card) &&
          !found.has(a.card) &&
          this.registry.has(a.cardName) &&
          this.manaValueOf(at.state.objects[a.card]?.cardName ?? a.cardName) >= HAND_MANA_FLOOR &&
          this.wouldCast(state, a)
        ) {
          found.set(a.card, a);
        }
      }
    }
    return [...found.values()];
  }

  /** The value (life, a planeswalker's loyalty or a battle's defense) of
   * attacking `defender` down to zero — used to aim attacks at whoever's
   * closest to losing. */
  protected defenderValue(state: GameState, defender: PlayerId | ObjectId): number {
    const asPlayer = state.players[defender as PlayerId];
    if (asPlayer !== undefined) return asPlayer.life;
    const counters = state.objects[defender as ObjectId]?.counters;
    return counters?.loyalty ?? counters?.defense ?? 0;
  }

  /** v1's attack, read inside a computed-value cache region: it reads every
   * creature's characteristics many times over (who'd die attacking, who'd
   * block what) and changes nothing, so the reads share one cache. */
  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    return withComputedCache(() => this.attackersFor(view), view.state);
  }

  private attackersFor(view: ControllerView): readonly AttackerDeclaration[] {
    const legal = view
      .legalActions()
      .find((o): o is DeclareAttackersLegal => o.kind === "declare-attackers");
    if (legal === undefined || legal.defenders.length === 0) return [];
    const state = view.state;
    const byValue = (a: PlayerId | ObjectId, b: PlayerId | ObjectId) =>
      this.defenderValue(state, a) - this.defenderValue(state, b);
    // Each attacker picks from its *own* legal defenders: a goaded creature
    // must attack a player other than its goader when it can (rule 701.15b),
    // and a creature under Vow of Duty can't attack the Vow's controller.
    // One shared target for everyone is rejected by `dispatch` the moment
    // either applies.
    // Combat damage, not power: a 0/4 wall under Arcades, the Strategist
    // deals 4.
    const wipe = this.beforeTheWipe(state);
    const able = legal.eligible.filter((id) => assignedCombatDamage(state, this.registry, id) > 0 && wipe?.paying(id) !== true);
    // Going wide for lethal: everything at a player whose blockers can't stop
    // enough of it, though each creature alone would die attacking. v1 sent
    // nothing with six 1/1s against two 2/2s and the player at 4 (the deck
    // autopsies) — and as v2's model of every opponent, it never saw that
    // swing coming at v2 either.
    const lethal = this.wideLethal(state, legal, able);
    // Never at a player who has protection from us (rule 702.16k): every
    // point of it is prevented. Kangee's bot sent 12 power at one, on the
    // arithmetic that 12 was lethal (a live game, 2026-11-21). Nor at another
    // player's Siege: its last counter gone, they cast it (rule 310.12b), and
    // with fewer counters than anybody has life it was the first choice.
    const reachable = (d: PlayerId | ObjectId): boolean =>
      state.players[d as PlayerId] !== undefined
        ? !playerProtectedFrom(state, d as PlayerId, this.playerId)
        : state.objects[d as ObjectId]?.controller === this.playerId ||
          !computeCharacteristics(state, this.registry, d as ObjectId).types.includes("battle");
    // Prefer a defender who can't eat this creature for free. Sorting on
    // life alone sent a 2/2 commander headlong into an untapped 6/4 while
    // an opponent with an empty board sat next to it — reported from a
    // real game. Life still breaks ties, so the old behaviour survives
    // wherever nobody can punish the attack.
    const safe = new Map<ObjectId, readonly (PlayerId | ObjectId)[]>();
    const safeOf = (attacker: ObjectId): readonly (PlayerId | ObjectId)[] => {
      const known = safe.get(attacker);
      if (known !== undefined) return known;
      const there = [...(legal.defendersFor[attacker] ?? [])].filter(reachable).sort(byValue);
      const lives = there.filter((d) => !this.wouldDieAttacking(state, attacker, d));
      const found = lives.length === 0 && wipe?.taken(attacker) === true ? there : lives;
      safe.set(attacker, found);
      return found;
    };
    const killing = (attacker: ObjectId): PlayerId | undefined => {
      const player = lethal?.get(attacker);
      return player !== undefined && (legal.defendersFor[attacker] ?? []).includes(player) && reachable(player) ? player : undefined;
    };
    const atPermanents = this.sentAtPermanents(state, legal, able.filter((a) => killing(a) === undefined), safeOf);
    const declared = able.flatMap((attacker): AttackerDeclaration[] => {
      const player = killing(attacker);
      if (player !== undefined) return [{ attacker, defender: player }];
      const sent = atPermanents.get(attacker) ?? [];
      const size = state.objects[attacker]?.stackCount ?? 1;
      const left = size - sent.reduce((n, d) => n + (d.count ?? size), 0);
      // Everyone can kill it: attacking anyway just hands over a creature,
      // so this one stays home — v1 used to swing regardless.
      const defender = left > 0 ? safeOf(attacker).find((d) => state.players[d as PlayerId] !== undefined) : undefined;
      if (defender === undefined) return [...sent];
      return [...sent, left === size ? { attacker, defender } : { attacker, defender, count: left }];
    });
    const limited = legal.attackTax !== undefined || legal.company?.caps !== undefined;
    return limited ? this.withinTheLimits(state, legal, declared, lethal, safeOf) : declared;
  }

  /**
   * What goes at each planeswalker or battle, of the attackers that would
   * sooner go there than at a player: as few as take its last counter
   * ({@link fewestFor}), or all of them where all of them don't.
   *
   * Each went at whoever was "closest to losing", with loyalty read as life:
   * one planeswalker on 1 took the whole team, in v1's play and in every
   * look-ahead, and its player took nothing. Of 271 attacks in the kept games
   * with a planeswalker to go at, all of v1's went at it in 112, more than it
   * took in 31 (2026-12-22).
   */
  private sentAtPermanents(
    state: GameState,
    legal: DeclareAttackersLegal,
    able: readonly ObjectId[],
    safeOf: (attacker: ObjectId) => readonly (PlayerId | ObjectId)[],
  ): ReadonlyMap<ObjectId, readonly AttackerDeclaration[]> {
    const out = new Map<ObjectId, AttackerDeclaration[]>();
    const isPlayer = (d: PlayerId | ObjectId): boolean => state.players[d as PlayerId] !== undefined;
    const permanents = legal.defenders.filter((d): d is ObjectId => !isPlayer(d));
    if (permanents.length === 0) return out;
    const choices = new Map(able.map((a) => [a, safeOf(a)] as const));
    const left = new Map(able.map((a) => [a, state.objects[a]?.stackCount ?? 1] as const));
    const done = new Set<PlayerId | ObjectId>();
    for (const target of permanents.sort((a, b) => this.defenderValue(state, a) - this.defenderValue(state, b))) {
      const pool = new Map(
        [...left].filter(([a, tokens]) => tokens > 0 && choices.get(a)!.find((d) => isPlayer(d) || !done.has(d)) === target),
      );
      if (pool.size === 0) continue;
      done.add(target);
      for (const [attacker, tokens] of this.fewestFor(state, target, pool) ?? pool) {
        left.set(attacker, left.get(attacker)! - tokens);
        const whole = tokens === (state.objects[attacker]?.stackCount ?? 1);
        out.set(attacker, [...(out.get(attacker) ?? []), whole ? { attacker, defender: target } : { attacker, defender: target, count: tokens }]);
      }
    }
    return out;
  }

  /**
   * As few of `pool` (each attacker with its tokens) as take the last counter
   * off `target`, though every untapped creature of the player defending it
   * blocks the biggest of them it can. `null` when all of them don't.
   */
  private fewestFor(state: GameState, target: ObjectId, pool: ReadonlyMap<ObjectId, number>): ReadonlyMap<ObjectId, number> | null {
    const { open, blockers } = this.lethalCheck(state, defendingPlayerOf(state, target));
    const sent = new Map<ObjectId, number>();
    let needed = this.defenderValue(state, target);
    const hitters = [...pool]
      .map(([id, tokens]) => ({ id, tokens, each: assignedCombatDamage(state, this.registry, id), open: open(id) }))
      .sort((a, b) => b.each - a.each);
    const send = (h: (typeof hitters)[number], tokens: number): void => {
      h.tokens -= tokens;
      sent.set(h.id, (sent.get(h.id) ?? 0) + tokens);
    };
    // The biggest first, and last the smallest that finishes it.
    const cover = (from: typeof hitters): void => {
      while (needed > 0) {
        const there = from.filter((h) => h.tokens > 0);
        if (there.length === 0) return;
        const last = there.filter((h) => h.each >= needed).at(-1);
        const h = last ?? there[0];
        const tokens = last !== undefined ? 1 : Math.min(h.tokens, Math.floor(needed / h.each));
        send(h, tokens);
        needed -= tokens * h.each;
      }
    };
    cover(hitters.filter((h) => h.open));
    if (needed <= 0) return sent;
    const blockable = hitters.filter((h) => !h.open);
    let blocks = blockers;
    for (const h of blockable) {
      const stopped = Math.min(blocks, h.tokens);
      if (stopped <= 0) break;
      send(h, stopped);
      blocks -= stopped;
    }
    cover(blockable);
    return needed > 0 ? null : sent;
  }

  /**
   * `declared` with the mana there is for an attack tax (rule 508.1h: Ghostly
   * Prison) spent on the attackers that do the most with it: those of a kill
   * first, then the most damage for the mana, a token stack as many as it pays
   * for. One it doesn't pay for goes at a player who costs nothing to attack,
   * if it is safe there, and otherwise stays home. The seats a cap leaves
   * (Silent Arbiter's one attacker, Crawlspace's two) go the same way.
   *
   * Left to the engine (`withinAttackTax`), which drops the last declared until
   * the rest fits, the mana went on the oldest creatures and the others went
   * nowhere, in every look-ahead as in v1's own play. In 454 of the 6,406
   * attacks of the kept games someone was behind such a tax, and in 357 the
   * mana didn't stretch to everyone (2026-12-22).
   */
  private withinTheLimits(
    state: GameState,
    legal: DeclareAttackersLegal,
    declared: readonly AttackerDeclaration[],
    killers: ReadonlyMap<ObjectId, PlayerId> | null,
    safeOf: (attacker: ObjectId) => readonly (PlayerId | ObjectId)[],
  ): readonly AttackerDeclaration[] {
    const caps = legal.company?.caps;
    const cost = (d: AttackerDeclaration): number => taxOn(legal, d.attacker, d.defender);
    const size = (d: AttackerDeclaration): number => d.count ?? state.objects[d.attacker]?.stackCount ?? 1;
    let left = legal.attackTax?.budget ?? 0;
    if (caps === undefined && declared.reduce((sum, d) => sum + cost(d) * size(d), 0) <= left) return declared;
    let seats = caps?.most ?? Infinity;
    const seatsAt = new Map<string, number>(Object.entries(caps?.perDefender ?? {}));
    const room = (defender: string): number => Math.min(seats, seatsAt.get(defender) ?? Infinity);
    const out: AttackerDeclaration[] = [];
    const send = (d: AttackerDeclaration, tokens: number): void => {
      if (tokens <= 0) return;
      seats -= tokens;
      if (seatsAt.has(d.defender)) seatsAt.set(d.defender, seatsAt.get(d.defender)! - tokens);
      out.push(tokens === (state.objects[d.attacker]?.stackCount ?? 1) ? { attacker: d.attacker, defender: d.defender } : { ...d, count: tokens });
    };
    const kills = (d: AttackerDeclaration): boolean => killers?.get(d.attacker) === d.defender;
    const hit = (d: AttackerDeclaration): number => assignedCombatDamage(state, this.registry, d.attacker);
    // What costs nothing first, where there is a seat for everyone.
    const rate = (d: AttackerDeclaration): number => (caps !== undefined ? hit(d) : cost(d) === 0 ? 1e9 : hit(d) / cost(d));
    for (const d of [...declared].sort((a, b) => Number(kills(b)) - Number(kills(a)) || rate(b) - rate(a))) {
      const each = cost(d);
      const sent = Math.min(size(d), each === 0 ? Infinity : Math.floor(left / each), room(d.defender));
      left -= sent * each;
      send(d, sent);
      if (sent === size(d)) continue;
      const free = safeOf(d.attacker).find((to) => attackIsFree(legal, d.attacker, to) && room(to) > 0);
      if (free !== undefined) send({ attacker: d.attacker, defender: free }, Math.min(size(d) - sent, room(free)));
    }
    return out;
  }

  /**
   * The kills an attack can make however they block, as which player each
   * attacker goes at, or `null` for none. One kill is everything able to
   * reach the lowest-life player it kills, piled on. Two or more are a
   * split: the players are taken lowest life first, each given the fewest
   * attackers that kill them (the smallest first, so the big ones are left
   * for the next), and a split is used only when it kills more than one.
   * Piling on would have killed one where a split kills two: Muldrotha
   * swung everything at one player while Jarad's drain had both in reach
   * (kept game QYAYL-1 turn 28, 2026-12-08), and v2's playouts, which
   * attack through this, never saw the second kill.
   */
  private wideLethal(
    state: GameState,
    legal: DeclareAttackersLegal,
    able: readonly ObjectId[],
  ): ReadonlyMap<ObjectId, PlayerId> | null {
    const players = legal.defenders
      .filter(
        (d): d is PlayerId =>
          state.players[d as PlayerId] !== undefined && !playerProtectedFrom(state, d as PlayerId, this.playerId),
      )
      .sort((a, b) => state.players[a].life - state.players[b].life);
    const reaches = (attacker: ObjectId, player: PlayerId): boolean =>
      (legal.defendersFor[attacker] ?? []).includes(player);
    const kills = new Map(players.map((player) => [player, this.lethalCheck(state, player)] as const));
    const damage = new Map(able.map((a) => [a, assignedCombatDamage(state, this.registry, a)] as const));
    // Of `pool`, what reaches `player`, and of each stack how many tokens:
    // all of them, or behind an attack tax those `mana` pays for, and under a
    // cap those there is a seat for, first what nothing there can block and
    // then the hardest hitters (`withinTheLimits`).
    const caps = legal.company?.caps;
    const sendable = (player: PlayerId, pool: readonly ObjectId[], mana: number): Map<ObjectId, number> => {
      const there = pool.filter((a) => reaches(a, player));
      const size = (id: ObjectId): number => state.objects[id]?.stackCount ?? 1;
      if (legal.attackTax === undefined && caps === undefined) return new Map(there.map((id) => [id, size(id)]));
      const { open } = kills.get(player)!;
      const out = new Map<ObjectId, number>();
      let left = mana;
      let seats = Math.min(caps?.most ?? Infinity, caps?.perDefender?.[player] ?? Infinity);
      for (const id of there.sort((a, b) => Number(open(b)) - Number(open(a)) || (damage.get(b) ?? 0) - (damage.get(a) ?? 0))) {
        const each = taxOn(legal, id, player);
        const paid = Math.min(size(id), each === 0 ? Infinity : Math.floor(left / each), seats);
        left -= paid * each;
        seats -= paid;
        if (paid > 0) out.set(id, paid);
      }
      return out;
    };
    let mana = legal.attackTax?.budget ?? 0;
    const pile = players
      .map((player) => ({ player, sent: sendable(player, able, mana) }))
      .find(({ player, sent }) => kills.get(player)!.lethal(sent));
    if (pile === undefined) return null;
    const split = new Map<ObjectId, PlayerId>();
    let pool = [...able].sort((a, b) => (damage.get(a) ?? 0) - (damage.get(b) ?? 0));
    let killed = 0;
    for (const player of players) {
      const { lethal } = kills.get(player)!;
      // Only worth building up where everything that reaches them would do.
      const most = sendable(player, pool, mana);
      if (!lethal(most)) continue;
      const sent = new Map<ObjectId, number>();
      for (const attacker of pool) {
        const tokens = most.get(attacker);
        if (tokens === undefined) continue;
        sent.set(attacker, tokens);
        if (lethal(sent)) break;
      }
      killed += 1;
      for (const [attacker, tokens] of sent) {
        split.set(attacker, player);
        mana -= tokens * taxOn(legal, attacker, player);
      }
      pool = pool.filter((a) => !split.has(a));
    }
    if (killed > 1) return split;
    return new Map([...pile.sent.keys()].map((a) => [a, pile.player] as const));
  }

  /**
   * Whether a set of attackers at `player` kills them however they block,
   * as a check made once for `player`'s blockers. Each
   * untapped creature of theirs that can block takes one attacker — the
   * biggest it could stop — and what's left must cover their life, or an
   * unblockable commander's damage the 21 they have left of it.
   * Deliberately cautious: trample is ignored, and menace too unless they
   * have fewer than two blockers (both only let more through), and a flyer
   * counts as blockable if they have any creature with flying or reach. A
   * token stack attacks token by token, each one blockable alone: `attackers`
   * says how many tokens of each are sent. `open` is whether nothing of
   * theirs can block one.
   */
  private lethalCheck(
    state: GameState,
    player: PlayerId,
  ): {
    readonly lethal: (attackers: ReadonlyMap<ObjectId, number>) => boolean;
    readonly open: (attacker: ObjectId) => boolean;
    readonly blockers: number;
  } {
    const blockers = state.zones.shared.battlefield.filter((id) => {
      const object = state.objects[id];
      if (object === undefined || object.controller !== player || object.tapped) return false;
      const it = computeCharacteristics(state, this.registry, id);
      return it.types.includes("creature") && !it.restrictions.has("cant-block");
    });
    const blockerCount = blockers.reduce((n, id) => n + (state.objects[id].stackCount ?? 1), 0);
    // As many attackers as they can block between them (Palace Guard, any number).
    const stoppable = blockers.reduce((n, id) => n + (state.objects[id].stackCount ?? 1) * blockLimitOf(state, this.registry, id), 0);
    const skyBlockers = blockers.some((id) => {
      const it = computeCharacteristics(state, this.registry, id);
      return it.keywords.has("flying") || it.keywords.has("reach");
    });
    // A blocker with lifelink gains its controller the damage it deals
    // (rule 702.15b), and first strike gains it before the rest lands: the
    // kill must cover that too. Baneslayer Angel blocking a Bear put a split
    // attack 5 short (the Jarad scenario, 2026-12-08), and Dragonlord Dromoka,
    // who deals her 7 toughness beside Felothar, 2 (kept game CD82Z-2, turn 37).
    const lifelinked = blockers.reduce((sum, id) => {
      const { keywords } = computeCharacteristics(state, this.registry, id);
      if (!keywords.has("lifelink")) return sum;
      const gained = assignedCombatDamage(state, this.registry, id) * (keywords.has("double-strike") ? 2 : 1);
      return sum + gained * (state.objects[id].stackCount ?? 1);
    }, 0);
    const life = state.players[player].life + lifelinked;
    // Nor is there any life to take from one who can't lose it, nor a commander's
    // 21 from one no damage reaches.
    const harmless = (): "life" | "all" | null => attackCantKill(state, this.registry, player);
    // A commander nobody can block: its damage alone counts toward the 21
    // (rule 903.10a), whatever the player's life.
    const taken = state.players[player].commanderDamageTaken;
    // Menace past fewer than two blockers is unblocked (rule 702.111b).
    const unblocked = (attacker: ObjectId): boolean => {
      const it = computeCharacteristics(state, this.registry, attacker);
      return (
        it.keywords.has("unblockable") ||
        (it.keywords.has("flying") && !skyBlockers) ||
        (it.keywords.has("menace") && blockerCount < 2)
      );
    };
    const lethal = (attackers: ReadonlyMap<ObjectId, number>): boolean => {
      let unblockable = 0;
      // Each attacker's damage and how many tokens deal it: a stack is one
      // entry, not one a token (a Krenko stack ran to trillions — bot:lag
      // seed 2, strong decks, 2026-11-29 — and one number a token overflowed).
      const blockable: { readonly damage: number; readonly tokens: number }[] = [];
      let commanderKill = false;
      for (const [attacker, tokens] of attackers) {
        const damage = assignedCombatDamage(state, this.registry, attacker);
        const past = unblocked(attacker);
        if (past && state.objects[attacker].isCommander === true && damage > 0 &&
            (taken[attacker] ?? 0) + damage >= COMMANDER_DAMAGE_LETHAL) {
          commanderKill = true;
        }
        // Infect's is poison and no life lost (rule 702.90b): `exact`'s to count.
        const lost = computeCharacteristics(state, this.registry, attacker).keywords.has("infect") ? 0 : damage;
        if (past) unblockable += lost * tokens;
        else blockable.push({ damage: lost, tokens });
      }
      if (commanderKill && harmless() !== "all") return true;
      // Each blocker stops the biggest hit left: what gets through is the
      // rest, the smallest ones.
      let through = blockable.reduce((sum, b) => sum + b.damage * b.tokens, unblockable);
      let blocks = stoppable;
      for (const b of [...blockable].sort((x, y) => y.damage - x.damage)) {
        if (blocks <= 0) break;
        const stopped = Math.min(blocks, b.tokens);
        through -= b.damage * stopped;
        blocks -= stopped;
      }
      return through >= life && through > 0 && harmless() === null;
    };
    // And by the block arithmetic v2 attacks by (`attackKills`): the count
    // above leaves out double strike, trample, poison, and what protection or
    // a landwalk gets past them. A team given double strike by Akroma's Will
    // or True Conviction had a player dead, and in every look-ahead stayed
    // home (2026-12-22), as ten infect power did from a player on 40, whose
    // life it was measured against (2026-12-23).
    const theirs = (): readonly CombatCreature[] => this.combatants(state, player, "blocking");
    const ours = (): readonly CombatCreature[] => this.combatants(state, this.playerId, "attacking");
    const exact = (attackers: ReadonlyMap<ObjectId, number>): boolean => {
      const left = new Map(attackers);
      const sent = ours().filter((c) => {
        const tokens = left.get(c.id) ?? 0;
        if (tokens > 0) left.set(c.id, tokens - 1);
        return tokens > 0;
      });
      return attackKills(state, this.registry, player, sent, theirs());
    };
    return {
      blockers: blockerCount,
      lethal: (attackers) => lethal(attackers) || exact(attackers),
      open: (attacker) => {
        if (blockerCount === 0 || unblocked(attacker)) return true;
        const it = ours().find((c) => c.id === attacker);
        return it !== undefined && !theirs().some((b) => canBlock(b, it));
      },
    };
  }

  /** `player`'s creatures as `combat-math.ts` reads them for a combat now,
   * one for each token of a stack: all of them, or those that could block.
   * Kept with the declaration's other reads: it is asked of each attacker and
   * each player it could go at. */
  private combatants(state: GameState, player: PlayerId, side: "attacking" | "blocking"): readonly CombatCreature[] {
    return computedCacheMemo(`v1-combatants:${player}:${side}`, () =>
      side === "attacking"
        ? combatCreatures(state, this.registry, player, false, true, true)
        : combatCreatures(state, this.registry, player, true, false, true).filter((c) => c.canBlock),
    );
  }

  /**
   * Would `attacker` die if it attacked `defender`, assuming the defender
   * blocks with whatever kills it?
   *
   * Deliberately crude — it asks only whether *some* untapped creature the
   * defending player controls that can block the attacker (`canBlock`), or two
   * of them, can kill it, and ignores first strike and trades the defender
   * might not want. v2's `combat-math.ts` does the real arithmetic; this
   * exists so that v1, which is also v2's fallback and the first candidate v2
   * scores, stops making the obviously losing attack.
   */
  private wouldDieAttacking(
    state: GameState,
    attacker: ObjectId,
    defender: PlayerId | ObjectId,
    /** `attacker` as it would attack, where it is no creature yet (a crew). */
    as?: CombatCreature,
  ): boolean {
    const me = as ?? this.combatants(state, state.objects[attacker]!.controller, "attacking").find((c) => c.id === attacker);
    if (me === undefined || damageProof(state, this.registry, attacker)) return false;
    // A planeswalker doesn't block; its controller's creatures do, and for a
    // battle its protector's (rule 310.9d), not our own.
    if (state.players[defender as PlayerId] === undefined && state.objects[defender as ObjectId] === undefined) return false;
    const theirs = this.combatants(state, defendingPlayerOf(state, defender), "blocking");
    // The untapped creatures that could block it, a stack's tokens (one after
    // another there) once: v1's dragon decks used to stay home behind any big
    // ground creature, and v2's rollouts with them. Flying alone was read then,
    // so a Dauthi Voidwalker stayed home from a Grizzly Bears, and a creature
    // with Sword of Feast and Famine from a green one (2026-12-23).
    const blockers = theirs.filter((b, i) => b !== theirs[i - 1] && canBlock(b, me));
    const tokens = (b: CombatCreature): number => state.objects[b.id]?.stackCount ?? 1;
    // Menace (rule 702.111b): one creature can't block it alone, so a lone
    // blocker, however big, kills nothing. v1 kept a menace Slicer at 20
    // commander damage home from a lone Etali for five turns (kept game
    // A2TMG-1, 2026-11-27), and v2's plans, which attack as v1 does, never
    // equipped the Beatstick that gave it menace. A token stack is as many
    // blockers as it holds.
    if (me.keywords.has("menace") && blockers.reduce((n, b) => n + tokens(b), 0) < 2) return false;
    if (blockers.some((b) => killsAlone(b, me))) return true;
    // What several deal it together. An indestructible attacker dies to
    // nothing but the -1/-1 counters of wither and infect.
    const lasts = me.keywords.has("indestructible");
    const hitters = lasts ? blockers.filter(dealsCounters) : blockers;
    const lethal = Math.max(1, lasts ? me.toughness : me.lethal);
    // Blockers it can't kill (`damageToKill`) block it together for nothing:
    // when what they deal kills it, it dies to them however many it takes.
    // Prossh's bot attacked Multani into five creatures under Vigor (kept game
    // Y9RMC, 2026-11-30), and the v1 seats in Alice's rollouts attacked as
    // surely, so her shields on Vigor read as a trap that works.
    const forNothing = hitters
      .filter((b) => damageToKill(state, this.registry, b.id, { asCounters: dealsCounters(me) }) === Infinity)
      .reduce((sum, b) => sum + b.damage * tokens(b), 0);
    if (forNothing >= lethal) return true;
    // A gang block `declareBlockers` would make: two that kill it together,
    // for less than it's worth. Two tokens of one stack are two as well.
    for (let i = 0; i < hitters.length; i += 1) {
      for (let j = tokens(hitters[i]) > 1 ? i : i + 1; j < hitters.length; j += 1) {
        const x = hitters[i];
        const y = hitters[j];
        if (x.damage + y.damage < lethal) continue;
        if (blockWorth(state, this.registry, attacker) > gangLoss(state, this.registry, attacker, x.id, y.id) + 1) return true;
      }
    }
    return false;
  }

  /** v1's blocks, inside a cache region as its attack is. */
  declareBlockers(view: ControllerView): readonly BlockerDeclaration[] {
    return withComputedCache(() => this.blockersFor(view), view.state);
  }

  private blockersFor(view: ControllerView): readonly BlockerDeclaration[] {
    const legal = view
      .legalActions()
      .find((o): o is DeclareBlockersLegal => o.kind === "declare-blockers");
    if (legal === undefined) return [];
    const state = view.state;
    // What each creature deals in combat (its power, or its toughness under
    // Doran, the Siege Tower) — the only "power" a block is judged on.
    const power = (id: ObjectId) => assignedCombatDamage(state, this.registry, id);
    // The damage that kills each (its toughness, or its power under
    // Zilortha, Strength Incarnate) — the only "toughness" a block is judged
    // on. None does (`damageToKill`'s Infinity) when all damage to it is
    // prevented (Vigor over the rest of its controller's creatures, a shield
    // on it), or it is indestructible, which deathtouch can't get past either:
    // a block it makes costs nothing. Read without the first, Prossh's bot
    // sent Multani at five such blockers expecting none (kept game Y9RMC,
    // 2026-11-30); without the second, a 14/14 indestructible Hero token was
    // passed over for the free block on a 33/31 double striker and Cid chumped
    // it instead, so every line that cast Cid read as losing it, and the deck
    // held four Cids on seven mana (kept game 745Q7-1 t25). But it dies to the
    // -1/-1 counters that `by`'s damage is with wither or infect, like any
    // other. Less what is marked on it already (rule 120.6): a 6/5 that took 4
    // in an earlier combat of the turn read as living through another 4 (the
    // user's Liliana game, 352VY-1 turn 30, 2026-12-15).
    const lethal = (id: ObjectId, by: ObjectId): number =>
      damageToKill(state, this.registry, id, { asCounters: dealsCounters(computeCharacteristics(state, this.registry, by)) });
    const damageProofHere = (id: ObjectId): boolean => damageToKill(state, this.registry, id) === Infinity;
    const has = (id: ObjectId, keyword: Keyword): boolean => computeCharacteristics(state, this.registry, id).keywords.has(keyword);
    // Which of two that fight dies (`killsAlone`, on the arithmetic above):
    // one that strikes first deals first (rule 510.4), and what it kills deals
    // nothing back; a double striker deals twice. Read without the strikes, a
    // creature dead before it hit was a trade. This stands in for our own seat
    // in the opponents' next turn, so whatever a bot thought of casting
    // blocked Tonberry there and died, and it passed with three lands open and
    // two creatures in hand (kept game R5UWA-14 turn 5, 2026-12-28).
    const strikesFirst = (id: ObjectId): boolean => has(id, "first-strike") || has(id, "double-strike");
    const deadly = (from: ObjectId, dealt: number, to: ObjectId): boolean =>
      dealt >= lethal(to, from) || (dealt > 0 && has(from, "deathtouch") && !damageProofHere(to));
    const kills = (x: ObjectId, y: ObjectId): boolean => {
      const struck = strikesFirst(y) && deadly(y, power(y), x);
      if (struck && !strikesFirst(x)) return false;
      return deadly(x, has(x, "double-strike") && !struck ? 2 * power(x) : power(x), y);
    };

    // The blockers on offer, one unit a creature. A compacted token stack is
    // one entry standing for `copies` creatures (rule 509.1a: each token
    // blocks on its own), so it is as many units as could matter: two for
    // each attacker. Taken as one blocker, a stack of ten Soldiers made one
    // block while sixteen attackers went by, and a rollout defending with
    // five of them lost nothing when four were tapped away (two watched
    // games, 2026-11-15). Under Lure a stack stays one unit: its block there
    // takes every token (below).
    type Unit = { readonly blocker: ObjectId; readonly canBlock: readonly ObjectId[] };
    const attackerCount = new Set(legal.eligible.flatMap((e) => e.canBlock)).size;
    const units: Unit[] = legal.eligible.flatMap((e) => {
      const tokens = legal.mustBlock.length > 0 ? 1 : Math.min(e.copies ?? 1, Math.max(1, 2 * attackerCount));
      return Array.from({ length: tokens }, () => ({ blocker: e.blocker, canBlock: e.canBlock }));
    });
    const chosen = new Map<Unit, ObjectId>(); // blocker -> attacker
    const used = new Set<Unit>();

    // Lure (rule 509.1c): a creature able to block a must-be-blocked
    // attacker must block one of them. One with menace forces blocks only in
    // pairs, which `obeyingLure` sorts out at the end.
    for (const entry of units) {
      const mustOptions = entry.canBlock.filter(
        (a) => legal.mustBlock.includes(a) && !legal.menaceAttackers.includes(a),
      );
      if (mustOptions.length > 0) {
        chosen.set(entry, mustOptions[0]);
        used.add(entry);
      }
    }

    // A favorable trade: this blocker kills the attacker and survives. Not one
    // already blocked — the Mardu autopsy found v2 attacking with a deathtouch
    // Snake expecting this block, at −1.9 against −32.6 once real blockers
    // answered.
    for (const entry of units) {
      if (used.has(entry)) continue;
      const taken = new Set(chosen.values());
      const favorable = entry.canBlock.find(
        (a) =>
          !taken.has(a) &&
          // Not a menace attacker: one blocker alone is illegal (rule
          // 702.111b), and taken here it was dropped at the end, the blocker
          // spent on nothing. The gang blocks below pair it up.
          !legal.menaceAttackers.includes(a) &&
          kills(entry.blocker, a) &&
          !kills(a, entry.blocker),
      );
      if (favorable !== undefined) {
        chosen.set(entry,favorable);
        used.add(entry);
      }
    }

    // Trades and gang blocks worth taking (the Grave Danger autopsy,
    // 2026-10-02). v2's attack planner predicts every defender with these
    // blocks (`simulateCombat`), and v2's own defenders make both — so while
    // v1 took neither, v2 sent its commander into blocks it never saw
    // coming: Gisa died on 32 of her 120 attacks, each time recast at +2 tax.
    // A creature's worth is `blockWorth`.
    const worth = (id: ObjectId): number => blockWorth(state, this.registry, id);
    const blocked = () => new Set(chosen.values());
    // The most damage two blockers can still deal an attacker that strikes
    // first, once it has killed what it can of them before they strike.
    const dealtBy = (x: ObjectId, y: ObjectId, attacker: ObjectId): number => {
      const both = power(x) + power(y);
      if (!strikesFirst(attacker)) return both;
      const early = [x, y].filter((b) => !strikesFirst(b) && deadly(attacker, power(attacker), b));
      const each = has(attacker, "deathtouch") ? 2 : lethal(x, attacker) + lethal(y, attacker);
      if (early.length === 2 && each <= power(attacker)) return 0;
      return both - Math.max(0, ...early.map(power));
    };
    // A blocker that kills the attacker and dies to it, for an attacker
    // worth clearly more (`tradeMargin`).
    for (const entry of units) {
      if (used.has(entry)) continue;
      const taken = blocked();
      const trade = entry.canBlock
        .filter(
          (a) =>
            !taken.has(a) &&
            !legal.menaceAttackers.includes(a) &&
            kills(entry.blocker, a) &&
            worth(a) >= worth(entry.blocker) + this.tradeMargin,
        )
        .sort((a, b) => worth(b) - worth(a))[0];
      if (trade !== undefined) {
        chosen.set(entry,trade);
        used.add(entry);
      }
    }
    // Two blockers that kill together what neither kills alone, when the
    // attacker is worth more than what its damage can take back (it kills
    // the most it can — the defender's worst case). A menace attacker is
    // paired up even when one of them kills it alone, since alone it can't
    // block: without that, a 7/7 was this bot's only block for a 2/3 with
    // menace, dropped as illegal, and v2's attack search — which predicts
    // every defender with these blocks — sent its commander at an untapped
    // 7/7 and 5/5 as though nothing would block (reported from a live game,
    // 2026-11-14: Lathril, Blade of the Elves).
    for (const attacker of [...new Set(legal.eligible.flatMap((e) => e.canBlock))]) {
      if (blocked().has(attacker)) continue;
      const menace = legal.menaceAttackers.includes(attacker);
      const able = units.filter((e) => !used.has(e) && e.canBlock.includes(attacker));
      if (!menace && able.some((e) => kills(e.blocker, attacker))) continue;
      let best: { pair: readonly [Unit, Unit]; loss: number } | null = null;
      // Tokens of one stack are the same creature: each pairing is tried once.
      const tried = new Set<string>();
      for (let i = 0; i < able.length; i += 1) {
        for (let j = i + 1; j < able.length; j += 1) {
          const x = able[i].blocker;
          const y = able[j].blocker;
          const pairing = `${x}|${y}`;
          if (tried.has(pairing)) continue;
          tried.add(pairing);
          const needed = Math.max(lethal(attacker, x), lethal(attacker, y));
          if (dealtBy(x, y, attacker) < needed && !kills(x, attacker) && !kills(y, attacker)) continue;
          const loss = gangLoss(state, this.registry, attacker, x, y);
          if (worth(attacker) > loss + 1 && (best === null || loss < best.loss)) best = { pair: [able[i], able[j]], loss };
        }
      }
      if (best !== null) {
        for (const b of best.pair) {
          chosen.set(b, attacker);
          used.add(b);
        }
      }
    }

    // A free block: a blocker that survives the attacker stops its damage for
    // nothing, so it blocks the strongest unblocked one it can — not a
    // deathtouch attacker (it kills any blocker), nor a menace one (one
    // blocker alone is illegal). Without it, v2's attack search, which
    // predicts every defender with these blocks, swung a 2/2 Scavenging Ooze
    // into an untapped 1/3 as though the 2 damage would land (capture AGB72
    // t15): it only ever tapped the Ooze.
    for (const entry of units) {
      if (used.has(entry)) continue;
      const taken = new Set(chosen.values());
      const safe = entry.canBlock
        .filter(
          (a) =>
            !taken.has(a) && !legal.menaceAttackers.includes(a) && power(a) > 0 && !kills(a, entry.blocker),
        )
        .sort((a, b) => power(b) - power(a))[0];
      if (safe !== undefined) {
        chosen.set(entry,safe);
        used.add(entry);
      }
    }

    // Chump-block the biggest remaining unblocked attackers while what they
    // would deal unblocked is lethal: on life, or on 21 from one commander
    // counting what it has dealt us already (rule 903.10a), double strike
    // counted twice (`damageThrough`, `isLethal`). Summing power against life
    // let a 5/6 double-striking Slicer at 16 commander damage of 21 through
    // at 16 life, so every rollout of v2's own turn, whose defenders block as
    // this does, read the attack as won and Kusari-Gama on Slicer — worth
    // something only when it's blocked — as nothing (a live game, TPGJ6-2
    // turn 39, 2026-11-22). An attacker lethal on its own is chumped first.
    const blockedAttackers = new Set(chosen.values());
    const active = state.turnOrder[state.turn.activePlayerIndex];
    const attackerUnits = new Map(
      (active === undefined ? [] : combatCreatures(state, this.registry, active, false)).map((c) => [c.id, asAttacker(c)]),
    );
    const lethalThrough = (attackers: readonly ObjectId[]): boolean =>
      isLethal(
        state,
        this.registry,
        this.playerId,
        damageThrough(
          attackers.flatMap((a) => attackerUnits.get(a) ?? []),
          [],
        ),
      );
    const unblocked = [...new Set(legal.eligible.flatMap((e) => e.canBlock))]
      .filter((a) => !blockedAttackers.has(a))
      .sort((a, b) => Number(lethalThrough([b])) - Number(lethalThrough([a])) || power(b) - power(a));
    // What is coming at us, the attackers nothing of ours can block among
    // them: two fliers for 12 beside a 6/6 on the ground are 18 at 16 life,
    // and the 6/6 is the one to chump. Summed over the blockable alone, it
    // read as 6, nobody blocked and the seat died, so every look-ahead that
    // sent fliers beside a ground creature took the kill for granted
    // (random-deck games, 2026-12-17).
    const coming = state.zones.shared.battlefield.filter((id) => state.objects[id]?.attacking === this.playerId && !blockedAttackers.has(id));
    let left = [...new Set([...unblocked, ...coming])];
    for (const attacker of unblocked) {
      if (!lethalThrough(left)) break;
      // The creature worth least of those free: a chump dies whatever it is
      // (the first one listed was a 5/5 commander with 2/2 tokens beside it).
      // A menace attacker takes the two worth least (rule 702.111b): one
      // alone was dropped at the end as illegal, so a lethal Slicer with
      // Beamtown Beatstick's menace went unchumped in every rollout.
      const needed = legal.menaceAttackers.includes(attacker) ? 2 : 1;
      const free = units
        .filter((e) => !used.has(e) && e.canBlock.includes(attacker))
        .sort((x, y) => worth(x.blocker) - worth(y.blocker));
      if (needed > 1 && free.length < needed) {
        // Too few free for menace: blocks made for value, each on an attacker
        // dealing less, are moved here to make up the two, the ones stopping
        // least first. A Masked Gorgon free-blocking a 2/2 left a Universal
        // Automaton alone in front of an 8/8 menace Ultimecia, lethal at 8
        // life; both on Ultimecia take 2 (a random-deck hunt, 2026-12-10).
        const movable = [...chosen]
          .filter(([unit, on]) => unit.canBlock.includes(attacker) && !legal.mustBlock.includes(on) && power(on) < power(attacker))
          .sort(([ux, x], [uy, y]) => power(x) - power(y) || worth(ux.blocker) - worth(uy.blocker));
        if (free.length + movable.length < needed) continue;
        const moved = movable.slice(0, needed - free.length);
        for (const unit of free) used.add(unit);
        for (const unit of [...free, ...moved.map(([unit]) => unit)]) chosen.set(unit, attacker);
        for (const [, was] of moved) if (![...chosen.values()].includes(was)) left.push(was);
        left = left.filter((a) => a !== attacker);
        continue;
      }
      const entry = free[0];
      if (entry === undefined) {
        // Every blocker is already on something: the one stopping the least
        // is moved here (of several, the one worth least: a 2/2 token, not
        // the 5/5 beside it), if this attacker deals more. The blocks above are
        // made for value and take a creature each, so five 2/2s each killed
        // a 1/1 Warrior while a 17/17 came through for the game at 16 life,
        // with nothing left to chump it (found by `bot:losses`, 2026-11-15).
        // Not a block the rules require, and not onto a menace attacker,
        // which one blocker can't block.
        if (legal.menaceAttackers.includes(attacker)) continue;
        const moved = [...chosen]
          .filter(([unit, on]) => unit.canBlock.includes(attacker) && !legal.mustBlock.includes(on) && power(on) < power(attacker))
          .sort(([ux, x], [uy, y]) => power(x) - power(y) || worth(ux.blocker) - worth(uy.blocker))[0];
        if (moved === undefined) continue;
        const [unit, was] = moved;
        chosen.set(unit, attacker);
        if (![...chosen.values()].includes(was)) left.push(was);
        left = left.filter((a) => a !== attacker);
        continue;
      }
      for (const unit of free.slice(0, needed)) {
        chosen.set(unit, attacker);
        used.add(unit);
      }
      left = left.filter((a) => a !== attacker);
    }

    // One token of a compacted stack per unit, never the whole stack (the
    // Mardu autopsy: a lethal attacker chumped with all nine Soldiers) — but
    // a Lure block takes every token able to block (rule 509.1c).
    const stackOf = new Map(legal.eligible.map((e) => [e.blocker, e.copies ?? 1]));
    let blocks: BlockerDeclaration[] = [...chosen].map(([{ blocker }, attacker]) => ({
      blocker,
      attacker,
      ...((stackOf.get(blocker) ?? 1) > 1 && !legal.mustBlock.includes(attacker) ? { count: 1 } : {}),
    }));
    // A menace attacker must be blocked by 0 or 2+ creatures.
    blocks = blocks.filter(
      (b) =>
        !legal.menaceAttackers.includes(b.attacker) ||
        blocks.filter((x) => x.attacker === b.attacker).length >= 2,
    );
    return obeyingLure(blocks, legal);
  }
}

/** Whether one mana from each of `sources` (the colours each makes) pays
 * `cost`: no {X}, and no pip that asks for colorless or snow mana. */
function paidBy(cost: ManaCost, sources: readonly (readonly Color[])[]): boolean {
  if (manaValue(cost) > sources.length || cost.x > 0 || cost.colorless > 0 || cost.snow > 0) return false;
  const pips = Object.entries(cost.colored).flatMap(([color, n]) => Array<Color>(n).fill(color as Color));
  const pay = (at: number, left: readonly (readonly Color[])[]): boolean =>
    at === pips.length || left.some((made, i) => made.includes(pips[at]!) && pay(at + 1, left.filter((_, j) => j !== i)));
  return pay(0, sources);
}

/** Whether `def` does nothing for us until something else is there (Hardened
 * Scales, Peter Parker's Camera, an Equipment): a permanent, no creature, that
 * makes no mana, triggers on nothing but its own entering, and says nothing of
 * other players. An instant waits too. */
function waitsForOthers(def: CardDefinition): boolean {
  if (def.types.includes("instant")) return true;
  if (def.types.includes("sorcery") || def.types.includes("creature") || def.types.includes("planeswalker")) return false;
  const others = (def.triggered ?? []).some((t) => !(t.trigger.on === "enters-battlefield" && (t.trigger as { who?: unknown }).who === "self"));
  return !others && manaPerTurn(def) === 0 && !/opponent|player/i.test(def.text);
}

/** Whether `def` is what a second turn is for: a permanent, or a sorcery that
 * puts a land onto the battlefield (Farseek). */
function developsBoard(def: CardDefinition): boolean {
  if (def.types.includes("instant") || def.subtypes.includes("Aura")) return false;
  return !def.types.includes("sorcery") || /land.*onto the battlefield|(?:plains|island|swamp|mountain|forest).*onto the battlefield/i.test(def.text);
}

/** What a creature is worth to v1's blocks and attacks — v2's evaluation in
 * small (`creatures` 2.5, `power` and `toughness` 0.5 each, doubled): five
 * for the body, plus the damage it deals and its toughness, and a commander
 * six more (the recast it would cost). Two Grizzly Bears are worth more than
 * a Craw Wurm, so they don't gang-block it to die together. */
function blockWorth(state: GameState, registry: CardRegistry, id: ObjectId): number {
  const c = computeCharacteristics(state, registry, id);
  return 5 + combatDamageOf(c) + c.toughness + (state.objects[id]?.isCommander === true ? 6 : 0);
}

/** Past this much damage a division is left to the standard split (the
 * knapsack below is blockers × damage). */
const MAX_KNAPSACK_DAMAGE = 1000;

/**
 * The bots' division of combat damage where it can't kill every blocker:
 * lethal damage to the set of blockers worth the most by {@link blockWorth}
 * whose lethal damage fits in it (a knapsack over the damage), a blocker
 * lethal damage won't destroy worth nothing; what is left goes on the
 * survivor nearest to dying. `null` where the standard split already kills
 * them all, or the damage is past {@link MAX_KNAPSACK_DAMAGE}.
 *
 * The standard split kills the cheapest to kill first, which counts kills
 * and never asks which: Kodama of the West Tree, blocked by Ironwill Forger
 * (3/3) and a Goblin token, gave the token its 1 and the Forger the 2 left,
 * and killed the token (a live report, 2026-12-10, `docs/bot-misplays.md`).
 * The bots' blocks already assumed this attacker (`gangLoss`).
 */
function worthiestKills(state: GameState, registry: CardRegistry, a: DamageAssignmentAsk): number[] | null {
  const { power, lethal } = a;
  const n = lethal.length;
  if (n < 2 || power <= 0 || power > MAX_KNAPSACK_DAMAGE) return null;
  if (lethal.reduce((sum, l) => sum + l, 0) <= power) return null;
  const worth = a.blockers.map((id, i) =>
    a.indestructible[i] === true || state.objects[id] === undefined ? 0 : blockWorth(state, registry, id),
  );
  // best[d]: the most worth killed with d damage, and the kills.
  let best: { worth: number; kills: number[] }[] = Array.from({ length: power + 1 }, () => ({ worth: 0, kills: [] }));
  for (let i = 0; i < n; i += 1) {
    const cost = Math.max(1, lethal[i]!);
    if (worth[i]! <= 0 || cost > power) continue;
    const next = best.slice();
    for (let d = cost; d <= power; d += 1) {
      const take = best[d - cost]!;
      const value = take.worth + worth[i]!;
      if (value > next[d]!.worth) next[d] = { worth: value, kills: [...take.kills, i] };
    }
    best = next;
  }
  const { kills } = best[power]!;
  const amounts = lethal.map(() => 0);
  let left = power;
  for (const i of kills) {
    amounts[i] = lethal[i]!;
    left -= lethal[i]!;
  }
  if (left > 0) {
    const survivors = lethal.map((_, i) => i).filter((i) => !kills.includes(i));
    const nearest = survivors.sort((x, y) => (lethal[x]! - amounts[x]!) - (lethal[y]! - amounts[y]!) || x - y)[0];
    amounts[nearest ?? kills[kills.length - 1] ?? 0] += left;
  }
  return amounts;
}

/** What `attacker` takes back from the gang block of `x` and `y`: the most it
 * can kill of them — the defender's worst case. */
function gangLoss(state: GameState, registry: CardRegistry, attacker: ObjectId, x: ObjectId, y: ObjectId): number {
  const it = computeCharacteristics(state, registry, attacker);
  const damage = combatDamageOf(it) * (it.keywords.has("double-strike") ? 2 : 1);
  // One no damage kills (`damageToKill`) is lost to nothing; deathtouch
  // makes 1 enough for any other.
  const needs = (b: ObjectId): number =>
    it.keywords.has("deathtouch") && damageToKill(state, registry, b) !== Infinity
      ? 1
      : damageToKill(state, registry, b, { asCounters: dealsCounters(it) });
  const [forX, forY] = [needs(x), needs(y)];
  const worth = (b: ObjectId) => blockWorth(state, registry, b);
  return forX + forY <= damage ? worth(x) + worth(y) : Math.max(forX <= damage ? worth(x) : 0, forY <= damage ? worth(y) : 0);
}

/** The least mana value a graveyard card has for a reanimation spell to be
 * spent on it (`takeSlot`): a four-drop back for one or two mana is the
 * point of the spell; a one-drop isn't. */
const TAKE_FLOOR = 4;
/** And the share of the battlefield's average creature it has to match. */
const TAKE_SHARE = 0.75;
/** A spell that reaches only small cards (Unearth's "mana value 3 or less")
 * isn't held for one it can't take: this share of the most it can is enough.
 * Held for a four-drop, it was never cast (the card census, 2026-12-16). */
const TAKE_REACH_SHARE = 0.6;

/** The most mana value a card `filter` takes can have, `Infinity` with no
 * bound read here. */
function mostManaValue(filter: CardFilter | undefined): number {
  const bound = filter?.manaValue;
  if (bound === undefined || typeof bound !== "object" || !("op" in bound) || typeof bound.n !== "number") return Infinity;
  return bound.op === "lte" || bound.op === "eq" ? bound.n : bound.op === "lt" ? bound.n - 1 : Infinity;
}
/** The least mana value a spell has for a card in hand to be spent on mana
 * for it (`handManaLine`): the Spirit Guide's own. */
const HAND_MANA_FLOOR = 3;
/** The most hand mana abilities one line spends. */
const HAND_MANA_MOST = 3;
/** The most mana value a creature card has to be sacrificed for mana by hand
 * (`sacrificesFodderForMana`): about what the mana is worth. */
const FODDER_MANA_VALUE = 1;
/** What our creatures hit for together before mass land destruction is ours
 * to cast (`holdsLandWipe`): a clock that ends the game it leaves. */
const LAND_WIPE_POWER = 6;
/** What the opponents' creatures a wipe takes hit for before it is cast
 * (`holdsWipeForMore`) is our life times one more than the opponents, over
 * this: a quarter of our life against one opponent, four rounds from our
 * death, and half in a game of four, where each opponent's creatures have
 * two other players to attack. */
const WIPE_DANGER = 8;

/** The colour a basic land type makes (rule 305.6), undefined for any other word. */
function colorOfBasic(type: string): Color | undefined {
  const colors: Readonly<Record<string, Color>> = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };
  return colors[type];
}

/** Whether a choice of a word is one of basic land types. */
export function namesBasicLandType(options: readonly string[]): boolean {
  return options.length > 1 && options.every((option) => colorOfBasic(option) !== undefined);
}

/** What a player's noncreature spells usually cost, standing in for the ones
 * not seen yet: about three spells, most at two mana. */
const USUAL_SPELL_COSTS: readonly (readonly [number, number])[] = [
  [1, 0.75],
  [2, 1.25],
  [3, 1],
];

/** The life `lifeToSpend` keeps whatever the board: what the opponents'
 * creatures hit for together, or this if it is more. */
const SPENT_LIFE_FLOOR = 8;

/** The most lines of by-hand mana one question looks down (`byHandLines`):
 * a Gemstone Mine alone is five, a colour each. */
const HAND_MANA_LOOKS = 8;

/** Whether a mana ability's cost is a fixed number of counters off its own
 * source and nothing else but tapping it (Jeweled Amulet): mana kept on the
 * permanent, which the payer leaves by hand and `handManaLine` spends. Not a
 * count chosen as it's paid (a storage land's X), counters taken from
 * elsewhere, or a cost with mana or a sacrifice in it. */
function paysWithStoredCounters(ability: ActivatedAbility): boolean {
  const cost = ability.cost;
  const counters = cost.removeCounter;
  return (
    counters !== undefined &&
    typeof counters.count === "number" &&
    counters.from === undefined &&
    counters.among === undefined &&
    counters.orKinds === undefined &&
    cost.mana === null &&
    cost.sacrifice === undefined &&
    cost.tapOthers === undefined &&
    cost.discard === undefined &&
    cost.payEnergy === undefined
  );
}
/** The most life v1 pays as an X that isn't shared out among targets it
 * kills (Toxic Deluge's -X/-X): `lifeX`. */
const LIFE_X_MOST = 8;
/** The life at or below which a reanimation spell takes whatever there is. */
const TAKE_ANYTHING_AT = 10;
/** The round by which a commander's lesser face is cast after all, and how
 * much more the other has to do a turn for it to wait: two cards
 * (`holdsForOtherFace`). */
const OTHER_FACE_BY = 10;
const OTHER_FACE_MARGIN = 8;

/** The library size at or below which a cast is asked whether it would run
 * the library out (`runsLibraryOut`): `effect-worth.ts`'s reserve. */
const LIBRARY_RUNS_OUT_AT = 15;
/** The cards left in it by a cast that draws through a permanent of ours
 * (`drawnAsCast`), each cast drawing the next. */
const LIBRARY_KEPT_CASTING = 5;
/** The least an opponent's creature is worth (`targetValue`: a Grizzly Bears
 * is 6, a vanilla 3/3 for three 9, a 4/4 for five 12) for a removal spell to
 * be spent on it (`removesTooLittle`). A 4/4 for five since 2026-12-19, where
 * it was a Grizzly Bears: over 100 games, something worth 8 more came down
 * within two rounds, with no removal left for it, after 72% of the removals
 * at a creature worth under 9, half of those from 9 to 12 and a fifth past
 * 12 (`docs/plans/removal-policy-review.md`). */
const REMOVAL_FLOOR = 12;
/** What a mass removal with an X has to be worth at that X to be cast
 * (`xTooSmall`): a Grizzly Bears, the removal floor as it was. */
const MASS_X_FLOOR = 6;
/** The same for an instant, which can wait for the creature to attack us:
 * what one that isn't attacking us has to be worth for the spell to go at
 * it anyway (a Serra Angel is 14.5, a Craw Wurm 16, a Shivan Dragon 16.5).
 * The bots spent Swords to Plowshares and Anguished Unmaking on a vanilla
 * 3/3 at the first window they had, their own main phase included, and had
 * nothing for what the next player cast (a player's report, 2026-11-25).
 * For a creature that is only a body until 2026-12-19, for any since. */
const INSTANT_REMOVAL_FLOOR = 15;
/** How far the game has to turn on a permanent (`decidesTheGame`) for removal
 * not to be kept from it, whatever its size, nor to wait: 43 life of the 50
 * Test of Endurance asks for. */
const DECIDES_NOW = 0.5;
/** The least a creature spell that is only a body is worth
 * (`plainBodyWorth`) for a counterspell to be spent on it: a 4/4 for five. */
const COUNTER_BODY_FLOOR = 12;
/** The floor for a spell that takes the creature rather than killing it, and
 * for what a Clone copies: a vanilla 3/3 for three. Under the removal floor
 * since that rose (2026-12-19): the creature taken pays the card back. */
const STEAL_FLOOR = 9;
const returnMemo = new WeakMap<CardDefinition, readonly string[] | null>();

/**
 * How a card of `def` brings itself back from the graveyard, read once a
 * card (`HeuristicBotController.returnsFromGraveyard`): `null` if it doesn't;
 * else the counters it must have none of for a "when this dies, return it"
 * to do so (persist's -1/-1, undying's +1/+1), empty where it always does.
 */
function returnOf(def: CardDefinition): readonly string[] | null {
  const known = returnMemo.get(def);
  if (known !== undefined) return known;
  const returnsItself = (effect: unknown): boolean => {
    const text = JSON.stringify(effect ?? null);
    return (
      (text.includes('"target":"source"') || text.includes('"target":"trigger-object"')) &&
      (text.includes('"kind":"put-onto-battlefield"') || text.includes('"kind":"return-to-hand"'))
    );
  };
  const inGraveyard = (zone: unknown): boolean => zone === "graveyard" || (Array.isArray(zone) && zone.includes("graveyard"));
  let found: readonly string[] | null = null;
  if (def.activated.some((ability) => inGraveyard(ability.zone) && returnsItself(ability.effect)) || inGraveyard(def.mayPlaySelf?.from)) {
    found = [];
  } else {
    for (const ability of def.triggered) {
      if (!returnsItself(ability.effect)) continue;
      if (ability.fromGraveyard === true) {
        found = [];
        break;
      }
      // "When this creature dies, return it": with no condition, or persist's
      // and undying's "if it had no counters".
      const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
      if (trigger.on !== "dies" || trigger.who !== "self") continue;
      const condition = ability.condition as
        | { readonly kind?: unknown; readonly counter?: unknown; readonly compare?: { readonly op?: unknown; readonly n?: unknown } }
        | undefined
        | null;
      if (condition === undefined || condition === null) {
        found = [];
        break;
      }
      if (condition.kind !== "self-counters" || typeof condition.counter !== "string") continue;
      if (condition.compare?.op !== "eq" || condition.compare.n !== 0) continue;
      found = [...(found ?? []), condition.counter];
    }
  }
  returnMemo.set(def, found);
  return found;
}

/** What a permanent that brings itself back from the graveyard counts for
 * among the things a sacrifice could give up (`returnsFromGraveyard`): a
 * quarter of itself, the mana and the turn it is away. */
const RETURNING_SHARE = 0.25;
/** The least X an instant or sorcery with X in its cost is cast for
 * (`xTooSmall`). */
const X_FLOOR = 3;
const counterSlotsMemo = new WeakMap<object, readonly number[]>();

/** The target slots a `counter` in `effect`'s tree acts on, nested or not
 * (Mystic Confluence's sits in an `unless`): what `countersNothing` reads. */
function counterSlots(effect: unknown): readonly number[] {
  if (effect === null || typeof effect !== "object") return [];
  const known = counterSlotsMemo.get(effect);
  if (known !== undefined) return known;
  const found = new Set<number>();
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const record = node as { readonly kind?: unknown; readonly target?: unknown };
    if (record.kind === "counter" && typeof record.target === "number") found.add(record.target);
    for (const value of Object.values(node)) walk(value);
  };
  walk(effect);
  const slots = [...found];
  counterSlotsMemo.set(effect, slots);
  return slots;
}

/** The least mana value a spell has for a counterspell to be spent on it
 * (`removesTooLittle`): a Signet or a two-mana creature isn't worth the card. */
const COUNTER_FLOOR = 3;
/** The steps of a combat under way, where a sacrifice for a turn's effect
 * has something to answer (`wastedNow`). */
const SACRIFICE_STEPS: ReadonlySet<string> = new Set(["declare-attackers", "declare-blockers", "combat-damage"]);
/** The steps before blocks are declared in which a combat is to come or under
 * way: a pump of power and toughness waits through them (`wastedNow`). */
const BEFORE_BLOCKS: ReadonlySet<string> = new Set(["precombat-main", "begin-combat", "declare-attackers"]);

/** Keywords that change nothing until combat damage is dealt: given once
 * blocks are declared they do all they could have done before
 * (`damageKeywordRider`). Not evasion (flying, menace), which has to be
 * there when blockers are chosen. */
const AFTER_BLOCKS_KEYWORDS: ReadonlySet<string> = new Set([
  "trample",
  "lifelink",
  "deathtouch",
  "first-strike",
  "double-strike",
  "indestructible",
]);

/** Whether `effect` is such a keyword until end of turn, alone or under a
 * condition ("if it's an artifact creature, it gains trample"): what rides a
 * pump without changing when the pump is best made. */
function damageKeywordRider(effect: EffectSpec): boolean {
  if (effect.kind === "conditional") {
    return damageKeywordRider(effect.then) && (effect.else === undefined || damageKeywordRider(effect.else));
  }
  return effect.kind === "grant-keyword" && effect.duration === "end-of-turn" && AFTER_BLOCKS_KEYWORDS.has(effect.keyword);
}

/** Whether `effect` only raises power and toughness until end of turn — "+2/+2",
 * "Dragons you control get +1/+0" — by fixed amounts, or with `counted` a
 * creature's by any (Bulk Up), neither lowered. A
 * keyword that matters only at damage may ride it (`damageKeywordRider`):
 * Built to Smash's +3/+3 and trample went out as attackers were declared,
 * before any block (a friend's report, 2026-11-27). */
function onlyRaisesPowerToughness(effect: EffectSpec | null | undefined, counted: boolean): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") {
    return (
      effect.effects.some((part) => onlyRaisesPowerToughness(part, counted)) &&
      effect.effects.every((part) => onlyRaisesPowerToughness(part, counted) || damageKeywordRider(part))
    );
  }
  if (effect.kind !== "modify-pt" && effect.kind !== "modify-pt-all") return false;
  if (effect.duration !== "end-of-turn") return false;
  // Bulk Up's doubled power, cast on Fire Lord Azula as she attacked, was met
  // by two blockers (2026-12-31). Not so in the main phase, where a spell may
  // count that power: kept from it, a win with Chandra's Ignition was missed
  // (7CXGM-1 turn 20). Nor a team's count, which more of them attack with.
  const fixed = typeof effect.power === "number" && typeof effect.toughness === "number";
  if (!fixed && (!counted || effect.kind === "modify-pt-all")) return false;
  const [power, toughness] = [amountSign(effect.power), amountSign(effect.toughness)];
  return power >= 0 && toughness >= 0 && power + toughness > 0;
}

/** Effect kinds with no part in who blocks whom. */
const NO_PART_IN_COMBAT: ReadonlySet<string> = new Set([
  "add-energy",
  "conditional",
  "draw",
  "gain-life",
  "lose-life",
  "look-and-choose",
  "mill",
  "scry",
  "search-library",
  "sequence",
  "surveil",
]);
/** Whether some part of `effect` may change which blocks are made, or be meant
 * to: anything but {@link NO_PART_IN_COMBAT}. */
function hasPartInCombat(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(hasPartInCombat);
  const { kind, effects, then, else: other } = effect as Readonly<Record<string, unknown>>;
  if (typeof kind === "string" && !NO_PART_IN_COMBAT.has(kind)) return true;
  return [effects, then, other].some(hasPartInCombat);
}

/** Effect kinds that can hurt or remove a creature, which a pump, a keyword
 * or an animation in response might answer (`onlyQuietOwnAbilitiesOnStack`). */
const HARMS_CREATURES: ReadonlySet<string> = new Set([
  "damage",
  "damage-all",
  "destroy",
  "exile",
  "fight",
  "modify-pt",
  "modify-pt-all",
  "return-to-hand",
  "sacrifice",
]);
/** Whether any part of `effect` is a {@link HARMS_CREATURES} kind. */
function harmsCreatures(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(harmsCreatures);
  const kind = (effect as { readonly kind?: unknown }).kind;
  if (typeof kind === "string" && HARMS_CREATURES.has(kind)) return true;
  return Object.values(effect).some(harmsCreatures);
}
/** What each -1/-1 counter costs a creature that lives through it, on
 * `targetValue`'s scale (a point of power and one of toughness). */
const BLIGHTED = 2.5;

/** The most mana value of an attacker worth returning for a Ninja: it is cast
 * again (`holdsNinjaForCombat`). */
const NINJA_RETURNS = 3;

/** The mana value a creature must pass for a bounce that could be overloaded
 * to be spent on it alone (`bouncesTooLittle`). */
const OVERLOAD_WAITS_FOR = 4;

/** Life kept while digging for cards at their mana value in life each, the
 * cards the library keeps, and a hand that has enough ({@link
 * HeuristicBotController}'s `paysForAnother`). */
const LIFE_KEPT_DIGGING = 10;
const LIBRARY_KEPT_DIGGING = 15;

/** The life an optional payment asked for as something resolves never takes us
 * below: what a small attack or a drain takes. */
const LIFE_KEPT_PAYING = 5;

/** The cards an optional pick out of our own library leaves in it: turns of
 * draws yet to come. */
const LIBRARY_KEPT_PICKING = 8;
const HAND_ENOUGH_DIGGING = 12;

/** Whether a pending question is "repeat this process?" where the process is
 * {@link buysTopCardWithLife}'s. */
export function asksToBuyAnother(awaiting: Extract<GameState["awaiting"], { readonly kind: "choose-modes" }>): boolean {
  const effect = awaiting.modes.length === 1 && awaiting.minModes === 0 ? awaiting.modes[0]?.effect : undefined;
  return effect?.kind === "repeat" && awaiting.modesController === undefined && buysTopCardWithLife(effect.effect);
}

/** Whether `effect` puts the top card of our library into our hand for life
 * equal to its mana value (Ad Nauseam's process). */
function buysTopCardWithLife(effect: EffectSpec): boolean {
  if (effect.kind !== "look-and-choose") return false;
  const look = effect as {
    readonly zone?: unknown; readonly count?: unknown; readonly destination?: unknown;
    readonly then?: { readonly kind?: unknown; readonly who?: unknown; readonly amount?: unknown };
  };
  const amount = look.then?.amount;
  return (
    look.zone === "library" &&
    look.count === 1 &&
    look.destination === "hand" &&
    look.then?.kind === "lose-life" &&
    look.then.who === "you" &&
    typeof amount === "object" &&
    amount !== null &&
    "manaValueOf" in amount
  );
}

/** The share of our life an attack has to threaten for v1 to spend a fog on
 * it: one part in this many. */
const WORTH_A_FOG = 3;

/** The steps of a combat whose damage is still to come. */
const BEFORE_DAMAGE: ReadonlySet<string> = new Set(["declare-attackers", "declare-blockers"]);

/** Whether what `effect` does to attacking creatures is done `"to"` them
 * (Aetherize, Lethargy Trap's -3/-0) or `"for"` them (Rally the Forces), or
 * `null` where it only counts them (Flurry of Wings). */
function doneToAttackers(effect: EffectSpec | null | undefined): "to" | "for" | null {
  if (effect === null || effect === undefined) return null;
  switch (effect.kind) {
    case "sequence": {
      const parts = effect.effects.map(doneToAttackers);
      return parts.includes("to") ? "to" : parts.includes("for") ? "for" : null;
    }
    case "exile-all":
    case "destroy-all":
    case "return-to-hand-all":
    case "tap-all":
    case "damage-all":
    case "put-on-libraries":
      return "to";
    case "modify-pt-all":
      return [effect.power, effect.toughness].some((n) => typeof n === "number" && n < 0) ? "to" : "for";
    case "grant-keyword-all":
    case "add-counter-all":
      return "for";
    default:
      return null;
  }
}

/** Whether `def`, a spell, brings its own card back to hand from the
 * graveyard: a trigger or an ability that works there and returns its source
 * (Spit Flame each time a Dragon enters, Punishing Fire when an opponent
 * gains life). A second cast from the graveyard (flashback) isn't this: the
 * card is still spent, in two halves. */
function returnsItself(def: CardDefinition): boolean {
  const back = (effect: unknown): boolean => {
    if (effect === null || typeof effect !== "object") return false;
    if (Array.isArray(effect)) return effect.some(back);
    const node = effect as { readonly kind?: unknown; readonly target?: unknown; readonly from?: unknown };
    if (node.kind === "return-to-hand" && node.target === "source" && node.from === "graveyard") return true;
    return Object.values(effect).some(back);
  };
  return (
    def.triggered.some((ability) => ability.fromGraveyard === true && back(ability.effect)) ||
    def.activated.some((ability) => activatesFrom(ability, "graveyard") && back(ability.effect))
  );
}

/** Whether `def` takes control of what it targets: an Aura's "you control
 * enchanted creature" (Control Magic) or a `gain-control` anywhere in its
 * effect (Mind Control's kin, Act of Treason). */
function stealsATarget(def: CardDefinition): boolean {
  if (def.controlEnchanted === true) return true;
  const has = (node: unknown): boolean => {
    if (node === null || typeof node !== "object") return false;
    if (Array.isArray(node)) return node.some(has);
    if ((node as { readonly kind?: unknown }).kind === "gain-control") return true;
    return Object.values(node).some(has);
  };
  return has(def.effect) || has(def.castModal);
}

/** Whether `effect` searches its controller's library for a card and puts
 * it on top, alone or as a step of a sequence (Vampiric Tutor's, before its
 * life loss). */
function searchesToTop(effect: EffectSpec | null | undefined): boolean {
  return topSearchOf(effect) !== null;
}

/** The search {@link searchesToTop} finds, or `null`. */
function topSearchOf(
  effect: EffectSpec | null | undefined,
): Extract<EffectSpec, { readonly kind: "search-library" }> | null {
  if (effect === null || effect === undefined) return null;
  if (effect.kind === "sequence") {
    for (const step of effect.effects) {
      const found = topSearchOf(step);
      if (found !== null) return found;
    }
    return null;
  }
  return effect.kind === "search-library" && effect.destination === "library-top" && effect.who === undefined
    ? effect
    : null;
}

/** Whether `effect` phases out the permanents its controller controls, all
 * of them ("All permanents you control phase out" — Teferi's Protection),
 * through sequences. */
function phasesOutOurs(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") return effect.effects.some(phasesOutOurs);
  return (
    effect.kind === "phase-out" &&
    effect.target === undefined &&
    effect.controlledByTarget === undefined &&
    effect.filter?.controlledBy === "you"
  );
}

/** Whether `sweep` reads the number chosen as it resolves, as its `"x"`:
 * Void's "with mana value equal to that number". */
function readsX(sweep: Sweep): boolean {
  const mentions = (value: unknown): boolean =>
    value === "x" || (typeof value === "object" && value !== null && Object.values(value).some(mentions));
  return mentions(sweep);
}

/** The sweeps `then` comes to once a number is chosen: `sweepsOf`, and those
 * of an ability it sets off (Incinerator of the Guilty's "when you do"). */
function sweepsForNumber(then: EffectSpec): Sweep[] {
  if (then.kind === "sequence") return then.effects.flatMap(sweepsForNumber);
  if (then.kind === "reflexive-trigger") return sweepsForNumber(then.effect);
  return sweepsOf(then);
}

/** Whether `then` only puts the number chosen of a counter that helps on
 * what is ours: its own source, or what it just made (Esper Terra's Saga). */
function countersOursByX(then: EffectSpec): boolean {
  if (then.kind === "add-counter") return then.target === "source" && then.amount === "x" && then.counter !== "-1/-1";
  return then.kind === "add-counter-all" && then.amount === "x" && then.counter !== "-1/-1" && then.filter.thisWay === "created";
}

/** Whether `effect` draws the number chosen as it resolves (`"x"`): plainly
 * (Diminishing Returns' "draws up to seven") or for that much life
 * (Necrodominance's "you may pay any amount of life. If you do, draw that
 * many cards"). */
function drawsX(effect: EffectSpec): { readonly paysLife: boolean } | null {
  if (effect.kind === "draw" && effect.amount === "x") return { paysLife: false };
  if (effect.kind === "may" && effect.costLife === "x" && effect.effect.kind === "draw" && effect.effect.amount === "x") {
    return { paysLife: true };
  }
  return null;
}

/** Whether `sweep` reads a creature type chosen as it resolves: a string in
 * it is `CHOSEN_CREATURE_TYPE`, the type swept (Extinction) or the one
 * spared (Kindred Dominance). */
function readsChosenType(sweep: Sweep): boolean {
  const mentions = (value: unknown): boolean =>
    value === CHOSEN_CREATURE_TYPE ||
    (typeof value === "object" && value !== null && Object.values(value).some(mentions));
  return mentions(sweep);
}

/** Whether `effect` reveals cards until one of a kind and puts it into our
 * hand (Abundance's modes). */
function revealsToHand(effect: EffectSpec): boolean {
  return effect.kind === "reveal-until" && effect.put === "hand";
}

/** An amount `sweepTakesOurs` can read without the game: a number, the X it
 * is cast for, or a product of those (Toxic Deluge's X times -1). */
function knownAmount(amount: unknown, x: number | undefined): number | undefined {
  if (typeof amount === "number") return amount;
  if (amount === "x") return x;
  if (amount !== null && typeof amount === "object" && "product" in amount && Array.isArray(amount.product)) {
    let total = 1;
    for (const factor of amount.product) {
      const value = knownAmount(factor, x);
      if (value === undefined) return undefined;
      total *= value;
    }
    return total;
  }
  return undefined;
}

/**
 * The fights and bites in `effect` between two of its own target slots
 * (`fight` with numbered `a` and `b`, rule 701.14a): the slot that is hit,
 * the slot that hits it, and the +1/+1 counters the spell puts on the hitter
 * first (Kapow!'s one).
 */
function fightsIn(effect: EffectSpec | null | undefined): { readonly a: number; readonly b: number; readonly bonus: number }[] {
  if (effect === null || effect === undefined) return [];
  if (effect.kind === "fight") {
    return typeof effect.a === "number" && typeof effect.b === "number" && effect.byToughness !== true
      ? [{ a: effect.a, b: effect.b, bonus: 0 }]
      : [];
  }
  if (effect.kind !== "sequence") return [];
  const found: { readonly a: number; readonly b: number; readonly bonus: number }[] = [];
  const counters = new Map<number, number>();
  for (const step of effect.effects) {
    if (step.kind === "add-counter" && step.counter === "+1/+1" && typeof step.target === "number" && typeof step.amount === "number") {
      counters.set(step.target, (counters.get(step.target) ?? 0) + step.amount);
    }
    for (const fight of fightsIn(step)) found.push({ ...fight, bonus: fight.bonus + (counters.get(fight.a) ?? 0) });
  }
  return found;
}
