/**
 * Actions a player (or agent) submits to the engine via `Game.dispatch`.
 *
 * Every decision the rules ask a player for is one of these — including combat
 * declarations and the cleanup discard — so a UI, a bot, and a replay all drive
 * the engine through the same entry point.
 */

import type { KeywordCostsPaid } from "./keyword-values.js";
import type { CardType } from "./cards/define.js";
import type { CombatCompany } from "./combat/company.js";
import type { AttackCaps } from "./combat/limits.js";
import type { PileFateWord } from "./effects.js";
import type { CardFilter } from "./filter.js";
import type { Color, ManaType } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { EVERY_CREATURE_TYPE, hasSubtype, isCreatureType } from "./subtypes.js";
import type { TargetRef, TargetSpec } from "./target.js";
import type { TargetCountRange, TargetTaxShare } from "./target-count.js";
import type { OverPlaneswalker, ReplacementOrderOption, TriggerOrderEntry } from "./state.js";
import type { StickerCount, StickerOption, StickerRef } from "./stickers.js";
import type { ZoneChoiceTogether } from "./zone-choice-together.js";

/** One creature tapped to help pay a convoke cost (rule 702.51a): it pays
 * for `{1}` (`"generic"`) or one mana of one of its own colors — the
 * player's choice per creature, made as the spell is cast. Omit `pays` to
 * leave it to the engine: one of the cost's coloured pips the creature can
 * pay that's still unpaid, else a generic one. A compacted token stack can
 * be named once per token, up to its size. */
export interface ConvokePayment {
  readonly creature: ObjectId;
  readonly pays?: "generic" | Color;
}

/** An alternative permission a spell can be cast under, from a zone other than
 * the hand and/or for a cost other than its mana cost (ROADMAP Phase 6):
 * `"flashback"` / `"escape"` cast an instant/sorcery from the graveyard,
 * `"foretell"` casts a card foretold (exiled face-down) on an earlier turn.
 * `"disturb"` casts a transforming DFC's back face from the graveyard (rule
 * 702.150 — ROADMAP Phase 10), `"adventure"` casts the creature half of an
 * adventure card that was exiled by its adventure resolving (rule 715).
 * `"suspend"` (last time counter came off) and `"cascade"` (revealed off the
 * top of the library — ROADMAP Phase 8) are the engine casting a card for
 * free; never dispatched by a player. */
export type CastVia =
  | "flashback"
  | "escape"
  | "foretell"
  /** A foretold card that has a printed foretell cost and was given another
   * (rule 702.143d — Ethereal Valkyrie's ruling), for the one it was given:
   * `"foretell"` is the printed one then. */
  | "foretell-given"
  | "disturb"
  | "adventure"
  /** A prepared permanent's copy of its prepare spell (rule 722.3c), cast
   * from exile by that permanent's controller for its own cost, keeping
   * every timing rule. */
  | "prepared"
  /** Mayhem (rule 702.187b) — from the caster's graveyard, a card they
   * discarded this turn, for its mayhem cost: an alternative cost. */
  | "mayhem"
  /** For its sneak cost (rule 702.190a): from the hand or the command zone,
   * during the caster's declare blockers step, returning an unblocked
   * creature they control to its owner's hand (`sneakReturn`). An
   * alternative cost; timing is an instant's. */
  | "sneak"
  /** For its web-slinging cost (rule 702.188a): from the hand or the
   * command zone, returning a tapped creature the caster controls to its
   * owner's hand (`webSlingingReturn`). An alternative cost (601.2b,
   * 601.2f–h); every timing rule still applies. */
  | "web-slinging"
  /** For its emerge cost (rule 702.119a): from the hand or the command
   * zone, sacrificing a creature (the cast's `sacrifice`) whose mana value
   * comes off the total cost. An alternative cost; every timing rule still
   * applies. */
  | "emerge"
  /** For its More Than Meets the Eye cost (rule 702.162a): from the hand or
   * the command zone, converted — its back face up on the stack (712.11a),
   * so the cast names `face: 1`. An alternative cost; every timing rule
   * still applies, judged on the back face (712.11c, 712.11d). */
  | "more-than-meets-the-eye"
  | "suspend"
  | "cascade"
  /** Harmonize (rule 702.180a) — cast from a graveyard for its harmonize
   * cost, tapping up to one creature (`harmonizeTap`). */
  | "harmonize"
  /** Retrace (rule 702.81a) — cast from the caster's graveyard for its
   * normal costs plus discarding a land card, an additional cost. Nothing
   * exiles it afterwards: it goes back to the graveyard and can be cast
   * again. */
  | "retrace"
  /** Aftermath (rule 702.127a) — the aftermath half of a split card, from
   * the caster's graveyard, for its mana cost; exiled whenever it would
   * leave the stack. */
  | "aftermath"
  /** "Impulse draw" (Dream Pillager, Tectonic Giant, Theater of Horrors) — a
   * card exiled face-up with permission to play it, for its normal cost —
   * or one a `playFromExile` static lets its controller play (Grolnok, the
   * Omnivore's croak counters). */
  | "impulse"
  /** From another player's hand, under a resolved permission for the turn
   * (Sen Triplets — `PlayerEffect.playFromHandsOf`), paying every cost and
   * keeping every timing rule. The caster controls it; its owner still owns
   * it (rule 108.3). */
  | "other-hand"
  /** From the top of the caster's library, under a `castFromLibraryTop`
   * static (Glarb, Calamity's Augur; Sigarda, Font of Blessings), paying
   * every cost and keeping every timing rule. */
  | "library-top"
  /** Cast now, from wherever it is, because a resolving spell or ability
   * says "you may cast it" (the `cast-now` decision — Chandra, Acolyte of
   * Flame): timing is ignored (rule 608.2g). Only as that decision's answer. */
  | "effect"
  /** Warp (rule 702.185): cast from the hand for the card's warp cost, an
   * alternative cost — exiled at the next end step, castable from exile on a
   * later turn (which is an `"impulse"` cast). */
  | "warp"
  /** Blitz (rule 702.152a) — cast from the hand for its blitz cost. */
  | "blitz"
  /** Dash (rule 702.109a) — cast from the hand (or a commander from the
   * command zone) for its dash cost: haste, and back to its owner's hand at
   * the next end step. */
  | "dash"
  /** Impending (rule 702.176a) — cast from the hand (or a commander from
   * the command zone) for its impending cost, an alternative cost: the
   * permanent enters with N time counters and isn't a creature while it has
   * one. */
  | "impending"
  /** Freerunning (rule 702.173a) — cast from the hand for its freerunning
   * cost, an alternative cost, once a player was dealt combat damage this
   * turn by an Assassin creature or a commander the caster controlled. */
  | "freerunning"
  /** Airbend (rule 701.65a): a card airbended into exile (`GameObject
   * .airbended`), cast from there by its owner for {2} rather than its mana
   * cost — an alternative cost, so no other goes with it (118.9a), though
   * additional costs are paid on top (118.9d) and X is 0 (107.3b). Timing
   * is the card's own. */
  | "airbend"
  /** Plot (rule 702.170d): a plotted card (`GameObject.plottedOnTurn`),
   * cast from exile by its owner without paying its mana cost — an
   * alternative cost, though additional costs are paid on top (118.9d) and X
   * is 0 (107.3b) — during their main phase while the stack is empty, on a
   * turn after the one it became plotted: sorcery timing, even for an
   * instant. */
  | "plot"
  /** Morph, megamorph or disguise (rules 702.37c, 702.168a) — cast from the
   * hand face down, as a 2/2 creature spell with no name, text, subtypes or
   * mana cost, for {3}: an alternative cost. It resolves into a face-down
   * permanent (708.4). */
  | "face-down"
  /** Cast from your graveyard for its normal cost, under a permission a
   * permanent you control grants (Gisa and Geralf: "you may cast a Zombie
   * creature spell from your graveyard"). Unlike flashback, nothing exiles
   * it afterwards — a countered one goes back to the graveyard. */
  | "graveyard-permission";

/**
 * Which permission a card is being played from a graveyard under, when more
 * than one could apply (Karador and Gisa and Geralf both offering the same
 * Zombie; Muldrotha offering an artifact creature as either type).
 *
 * `source` is the permanent whose `castFromGraveyard` static grants it, or
 * **the card itself** for a one-shot permission that lives on the card
 * (Silas Renn, Emry: "choose target artifact card in your graveyard. You may
 * cast that card this turn"). `asType` is the permanent type whose allowance
 * a per-type grant (Muldrotha) spends — the player's choice for a card with
 * several (rule: "if a card has multiple permanent types, choose one as you
 * play it"). `asColor` is the color whose allowance a per-color grant (Neon
 * Graveyard) spends, chosen the same way for a multicolored spell.
 *
 * A `LegalAction` carries one per variant, and the driver echoes it back.
 * An action that omits it is played under the first permission that
 * applies — an unlimited one (Ramunap Excavator) before a limited one.
 */
export interface GraveyardGrant {
  readonly source: ObjectId;
  readonly asType?: CardType;
  readonly asColor?: Color;
}

export interface AttackerDeclaration {
  readonly attacker: ObjectId;
  /** A player, or an opponent's planeswalker to attack (rule 508.1). */
  readonly defender: PlayerId | ObjectId;
  /** How many of a compacted token stack (`GameObject.stackCount`) attack
   * with this entry. Absent: every token in it (up to the engine's wake-up
   * cap). Attacking is optional for each creature (rule 508.1a), so a
   * player may hold part of a stack back, and several entries may name the
   * same stack — each with a `count` — to send its tokens at different
   * defenders; the counts may total no more than the stack holds. */
  readonly count?: number;
  /** Which band this attacker is in (rule 702.22c): entries with the same
   * number are one band, every token of a stack's entry with it. A band of
   * one creature is no band. Absent: in none. See `combat/banding.ts`. */
  readonly band?: number;
}

/** A cost to attack or to block, in generic mana and in life (rules 508.1h,
 * 509.1d). */
export interface CombatCost {
  readonly generic: number;
  readonly life: number;
}

/**
 * What a creature costs on its own to attack (rule 508.1h): the mana and life,
 * and any cost paid in permanents (Exalted Dragon's "sacrifice a land", Floodtide
 * Serpent's "return an enchantment you control") — `among` is what can pay each
 * as the offer was read. Which ones is asked once the declaration is made.
 */
export interface AttackCost extends CombatCost {
  readonly permanents?: readonly AttackPermanentCost[];
}

/** One cost to attack paid in permanents, for one creature: `count` of `among`,
 * sacrificed or returned to their owners' hands. `noun` names one for the
 * prompt and the client's running cost ("land", "Island"). */
export interface AttackPermanentCost {
  readonly do: "sacrifice" | "return";
  readonly count: number;
  readonly noun: string;
  readonly among: readonly ObjectId[];
}

/** One tax on one creature blocking: paid once for it, however many attackers
 * it blocks, if it blocks any of `attackers` (absent: any at all). */
export interface BlockerTax extends CombatCost {
  readonly attackers?: readonly ObjectId[];
}

/** What blocking costs: `onBlocker`, each creature's own taxes; `onAttacker`,
 * what each creature blocking that attacker costs. */
export interface BlockTaxRates {
  readonly onBlocker?: Readonly<Record<ObjectId, readonly BlockerTax[]>>;
  readonly onAttacker?: Readonly<Record<ObjectId, CombatCost>>;
}

export interface BlockerDeclaration {
  readonly blocker: ObjectId;
  readonly attacker: ObjectId;
  /** How many of a compacted token stack (the offer's `copies`) block with
   * this entry — see {@link AttackerDeclaration.count}, which works the same
   * way (rule 509.1a). Absent: every token in it. */
  readonly count?: number;
  /**
   * Which token of an attacking token stack this blocks, when `attacker` is
   * one (the offer's `attackerTokens`): entries naming the same number block
   * the same token, so two creatures can block one (menace). Absent: each
   * blocking creature blocks a token of its own (rule 509.1a lets a player
   * block any attacker with any blocker). The tokens are identical, so the
   * number only says which blocks share one: 0 up to the stack's count.
   */
  readonly attackerMember?: number;
}

/**
 * A "tap N untapped … you control" cost's offer (an ability's
 * `AbilityCost.tapOthers`, or Sephara's alternative cost): the driver taps
 * exactly `count` of `choices` and echoes them back as the action's `tap`.
 *
 * A compacted token stack is one id here, and naming it *n* times taps *n* of
 * its tokens; `copies` says how many it has, and lists only stacks, so it's
 * absent on an ordinary board — the same shape as the `sacrifice` decision's.
 *
 * `choices` leaves out any permanent the mana half of the same cost has to
 * tap: one creature can't pay both, since it's no longer untapped. Any
 * `count` of what's left can be tapped with the mana still payable.
 */
export interface TapCostOffer {
  readonly count: number;
  readonly choices: readonly ObjectId[];
  readonly copies?: Readonly<Record<ObjectId, number>>;
  /** Crew (rule 702.122a): instead of exactly `count` (then 0), **any
   * number** of `choices` whose powers add up to at least this. `power` is
   * each choice's power now (one token's, for a stack). */
  readonly totalPower?: number;
  readonly power?: Readonly<Record<ObjectId, number>>;
  /** "Tap any number of untapped creatures you control" (Burn at the Stake):
   * instead of exactly `count`, any number of `choices`, none too — or, for
   * a spell that costs {1} less for each one tapped (Explosive Singularity),
   * at least `count`, the fewest whose reduction leaves the mana payable. */
  readonly anyNumber?: true;
  /** With `anyNumber`, a per-tap reduction's: past this many picks nothing
   * more comes off the cost (though more may still be tapped — Explosive
   * Singularity's ruling), so a driver that doesn't choose taps no more. */
  readonly enough?: number;
  /** "That share a creature type" (Weight of Conscience): each choice's
   * subtypes, marker and all (`subtypes.ts`). The picks must have one creature
   * type in common; `choices` holds only those with enough others to do it. */
  readonly creatureTypes?: Readonly<Record<ObjectId, readonly string[]>>;
  /** Escalate's "Tap an untapped creature you control" (rule 702.120a —
   * Collective Effort): `count` is for **each mode chosen beyond the first**,
   * so the picks are `count` times that many — see {@link tapCountForModes}. */
  readonly perExtraMode?: true;
}

/** How many picks `offer` wants once the cast's modes are chosen: its `count`,
 * or for an escalate offer (`perExtraMode`) that many for each mode beyond the
 * first — none for one mode. */
export function tapCountForModes(offer: TapCostOffer, modes: readonly number[] | undefined): number {
  return offer.perExtraMode === true ? offer.count * Math.max(0, (modes?.length ?? 1) - 1) : offer.count;
}

/** The power a set of tap picks adds up to under a crew offer (each id once
 * per token it names). */
export function tapPicksPower(offer: TapCostOffer, picks: readonly ObjectId[]): number {
  return picks.reduce((sum, id) => sum + (offer.power?.[id] ?? 0), 0);
}

/** Whether the permanents with these subtype lists have a creature type in
 * common — a changeling's list has every one (rule 702.73a), a creature with
 * none shares nothing. */
export function shareACreatureType(lists: readonly (readonly string[])[]): boolean {
  if (lists.length === 0) return true;
  if (lists.some((list) => !hasSubtype(list, EVERY_CREATURE_TYPE))) return false;
  // Any one that isn't a changeling names the candidates; all changelings
  // share every type.
  const named = lists.find((list) => !list.includes(EVERY_CREATURE_TYPE));
  if (named === undefined) return true;
  return named.some((type) => isCreatureType(type) && lists.every((list) => hasSubtype(list, type)));
}

/** A share offer's choices by creature type, each list only those with that
 * type (a changeling in every one, or one of its own if it's all there is), in
 * offer order; `null` for an offer with no such constraint. */
function tapShareGroups(offer: TapCostOffer): ObjectId[][] | null {
  const types = offer.creatureTypes;
  if (types === undefined) return null;
  const named = new Set<string>();
  for (const id of offer.choices) for (const type of types[id] ?? []) if (isCreatureType(type)) named.add(type);
  const groups = [...named].map((type) => offer.choices.filter((id) => hasSubtype(types[id] ?? [], type)));
  // Nothing but changelings.
  if (named.size === 0) groups.push(offer.choices.filter((id) => (types[id] ?? []).includes(EVERY_CREATURE_TYPE)));
  return groups;
}

/** A share offer's groups with enough tokens between them to make `count`. */
function tapShareGroupsFilling(offer: TapCostOffer): ObjectId[][] | null {
  return (
    tapShareGroups(offer)?.filter((group) => group.reduce((n, id) => n + (offer.copies?.[id] ?? 1), 0) >= offer.count) ??
    null
  );
}

/** The choices a share offer's picks may come from: one type's whose tokens
 * make `count`, the `pick`th of those there are (the first by default);
 * everything for an offer with no such constraint. */
export function tapShareChoices(offer: TapCostOffer, pick: (n: number) => number = () => 0): readonly ObjectId[] {
  const groups = tapShareGroupsFilling(offer);
  if (groups === null) return offer.choices;
  return groups.length === 0 ? [] : groups[pick(groups.length)];
}

/** Every choice of a share offer that has enough others to share a type with. */
export function tapShareFit(offer: TapCostOffer): ReadonlySet<ObjectId> {
  return new Set((tapShareGroupsFilling(offer) ?? [offer.choices]).flat());
}

/**
 * The picks a driver that doesn't choose gets — the engine's own answer,
 * and what a bot assumes it will be: `preferFirst` (the summoning-sick ones,
 * which couldn't attack anyway) before the rest, in offer order; then, for a
 * crew offer, only until the power is enough. Short of `count` (or of the
 * power) when the offer can't be met.
 */
export function defaultTapPicks(offer: TapCostOffer, preferFirst: (id: ObjectId) => boolean): ObjectId[] {
  const from = tapShareChoices(offer);
  const order = [...from.filter(preferFirst), ...from.filter((id) => !preferFirst(id))];
  const picked: ObjectId[] = [];
  // "Any number" has no enough: a driver that doesn't choose taps them all —
  // up to the last a per-tap reduction takes anything off (`enough`).
  const enough = (): boolean =>
    offer.anyNumber === true
      ? offer.enough !== undefined && picked.length >= offer.enough
      : offer.totalPower !== undefined ? tapPicksPower(offer, picked) >= offer.totalPower : picked.length >= offer.count;
  for (const id of order) {
    for (let i = 0; i < (offer.copies?.[id] ?? 1) && !enough(); i += 1) {
      // Under crew, a creature with no power to give isn't worth tapping.
      if (offer.totalPower !== undefined && (offer.power?.[id] ?? 0) <= 0) break;
      picked.push(id);
    }
  }
  return picked;
}

/**
 * What a waterbend cost may tap (rule 701.67a): "Pay [cost]. For each generic
 * mana in that cost, you may tap an untapped artifact or creature you control
 * rather than pay that mana." On a `cast-spell` offer whose total cost has a
 * waterbend part (`additionalCost.waterbend`, a `waterbend` kicker) and on an
 * `activate-ability` offer whose cost is one (`AbilityCost.waterbend`). The
 * driver taps any `max` or fewer of `choices` and sends them as the action's
 * `waterbend`; each pays {1} of the total cost's generic, the mana paying the
 * rest — `[]` pays it all with mana. **Omitted**, the engine taps `proof`'s
 * worth itself, for a driver that doesn't choose.
 *
 * A compacted token stack is one id in `choices`, named once per token
 * tapped; `copies` lists only stacks, so it's absent on an ordinary board.
 */
export interface WaterbendOffer {
  /** Every untapped artifact and creature the player controls that may
   * tap — the ones that don't make mana first. An ability's own source is
   * left out when its cost also has `{T}`. */
  readonly choices: readonly ObjectId[];
  readonly copies?: Readonly<Record<ObjectId, number>>;
  /** The most that may tap: the waterbend part's generic mana, no more than
   * the total cost has left to pay (rule 701.67b). For a `{X}` waterbend, at
   * the largest X offered — `byX` has each. */
  readonly max: number;
  /** Taps known to work: the fewest, from the front of `choices`, that
   * leave the rest payable with mana — empty when mana alone pays. At the
   * least X offered, for an `{X}` cost. */
  readonly proof: readonly ObjectId[];
  /** For a cost with `{X}`: `max` and `proof` at each X from 0 to the
   * offer's `xCost.maxX` ({@link waterbendAt} reads it). */
  readonly byX?: readonly { readonly max: number; readonly proof: readonly ObjectId[] }[];
  /** Not waterbend: "for each mana in this ability's activation cost, you may
   * tap an untapped **creature** you control rather than pay that mana"
   * (Heirloom Epic, `AbilityCost.tapCreaturesForMana`) — `choices` are
   * creatures alone, and `max` is the total cost's generic mana. */
  readonly creaturesOnly?: true;
}

/** Which permanents may tap to pay an ability's mana: waterbend's artifacts
 * and creatures (rule 701.67a), or creatures alone (Heirloom Epic). */
export type TapToPay = "artifact-or-creature" | "creature";

/** "X mana in any combination of `colors`" at a live X of `amount`, too many
 * splits to list: the player picks the split (an `activate-ability`
 * offer's `manaSplit`). */
export interface ManaSplitOffer {
  readonly colors: readonly ManaType[];
  readonly amount: number;
}

/** A waterbend offer's `max` and `proof` at `x` — the offer's own when its
 * cost has no `{X}`. */
export function waterbendAt(
  offer: WaterbendOffer,
  x = 0,
): { readonly max: number; readonly proof: readonly ObjectId[] } {
  if (offer.byX === undefined) return offer;
  const at = offer.byX[Math.max(0, Math.min(offer.byX.length - 1, Math.floor(x)))];
  return at ?? offer;
}

export type Action =
  | { readonly type: "pass-priority"; readonly player: PlayerId }
  /** Mark where a loop to repeat begins (rule 732.2a,
   * `docs/plans/loop-shortcuts.md`): at our priority with nothing waiting.
   * Marking again starts the loop afresh. */
  | { readonly type: "mark-loop"; readonly player: PlayerId }
  /** Propose repeating the marked loop `times` more times (rule 732.2a): back
   * at the marked position, at our priority. */
  | { readonly type: "propose-shortcut"; readonly player: PlayerId; readonly times: number }
  /** Answer another player's proposed shortcut (rule 732.2b): accept it, or
   * with `stopAfter` shorten it to at most that many repeats. */
  | { readonly type: "answer-shortcut"; readonly player: PlayerId; readonly stopAfter?: number }
  | {
      readonly type: "play-land";
      readonly player: PlayerId;
      readonly card: ObjectId;
      /** Which face of a multi-face card to play (rule 712 — ROADMAP Phase
       * 10). Index into `CardDefinition.faces`; `0` / omitted = the front. */
      readonly face?: number;
      /** The graveyard permission this land is played under — see
       * {@link GraveyardGrant}. */
      readonly graveyardGrant?: GraveyardGrant;
    }
  | {
      /** Suspend a card from hand (rule 702.62): a special action, pay the
       * suspend cost, exile it with N time counters. */
      readonly type: "suspend";
      readonly player: PlayerId;
      readonly card: ObjectId;
      /** See `phyrexianLife` on `cast-spell`. */
      readonly phyrexianLife?: number;
      /** "Suspend X": the X announced (rule 107.3a), within the offer's
       * `xCost`. Omitted, its least. */
      readonly xValue?: number;
    }
  | {
      /** Foretell a card from hand (rule 702.143): a special action on your
       * turn, pay `{2}`, exile it face-down to be cast later for its foretell
       * cost. */
      readonly type: "foretell";
      readonly player: PlayerId;
      readonly card: ObjectId;
    }
  | {
      /** "You may discard this card any time you could cast an instant"
       * (Circling Vultures): a special action (rule 116.2e) any time the
       * player has priority — no stack, and they keep priority (116.3). */
      readonly type: "discard-at-will";
      readonly player: PlayerId;
      readonly card: ObjectId;
    }
  | {
      /** Plot a card from hand (rule 702.170a): a special action (116.2k)
       * any time you have priority in your main phase with the stack empty —
       * pay its plot cost and exile it; it becomes plotted, to be cast free
       * on a later turn. Or from the top of the library, where a permanent
       * allows it (Fblthp, Lost on the Range). */
      readonly type: "plot";
      readonly player: PlayerId;
      readonly card: ObjectId;
      /** Which of the card's plot costs (an offer's `cost`), where it has
       * more than one — its own and one a static gives it (Fblthp's ruling).
       * The first payable one when absent. */
      readonly cost?: string;
      /** See `phyrexianLife` on `cast-spell`. */
      readonly phyrexianLife?: number;
    }
  | {
      /** Turn a face-down permanent you control face up (rules 701.40b,
       * 701.58b): a special action any time you have priority, paying its
       * card's mana cost — or, with `morph`, its morph, megamorph or
       * disguise cost (702.37e, 702.168d), the only way for one cast face
       * down, and a second way for a manifested card with morph (701.40c).
       * Echoed from the offer. */
      readonly type: "turn-face-up";
      readonly player: PlayerId;
      readonly permanent: ObjectId;
      readonly morph?: boolean;
      /** See `phyrexianLife` on `cast-spell`. */
      readonly phyrexianLife?: number;
      /** The X announced for a morph or disguise cost with an `{X}`. */
      readonly xValue?: number;
    }
  | {
      /** Pay {3} and put your revealed companion into your hand (rule
       * 702.139a): a special action, once a game, any time you could cast a
       * sorcery (116.2g). A player has one companion, so it names no card. */
      readonly type: "take-companion";
      readonly player: PlayerId;
    }
  | {
      /** Unlock a locked door of a Room you control (rule 709.5e): a special
       * action, paying that half's mana cost (its "unlock cost"), any time
       * you could cast a sorcery — your main phase, the stack empty. */
      readonly type: "unlock-door";
      readonly player: PlayerId;
      readonly permanent: ObjectId;
      readonly door: "left" | "right";
      /** See `phyrexianLife` on `cast-spell`. */
      readonly phyrexianLife?: number;
    }
  | {
      /** Roll the planar die (rules 116.2i, 901.9): a special action of the
       * active player's in a Planechase game, any time they have priority
       * with the stack empty in a main phase of their turn, costing {N} for
       * the N times they've taken it this turn. */
      readonly type: "roll-planar-die";
      readonly player: PlayerId;
    }
  | {
      /** End a Licid's Aura effect (its "you may pay [cost] to end this
       * effect"): a special action any time you have priority (rule
       * 116.2c), paying that cost — it's a creature again, unattached. */
      readonly type: "end-licid-effect";
      readonly player: PlayerId;
      readonly permanent: ObjectId;
      /** See `phyrexianLife` on `cast-spell`. */
      readonly phyrexianLife?: number;
    }
  | {
      /** Ignore a permanent's static effect until end of turn (rule 116.2d —
       * Leonin Arbiter's "any player may pay {2} …"): a special action any time
       * you have priority, whoever controls the permanent. */
      readonly type: "ignore-static-effect";
      readonly player: PlayerId;
      readonly permanent: ObjectId;
    }
  | {
      /** Pay to stop a delayed ability from triggering — "… unless they pay
       * {2} before that step" (Sabertooth Cobra): a special action any time
       * you have priority while it waits (rule 116.2c). `delayed` is its id. */
      readonly type: "pay-delayed-deadline";
      readonly player: PlayerId;
      readonly delayed: string;
    }
  | {
      /** Pay a cost an effect lets you pay "any time you could cast an
       * instant" this turn (Guardian Angel's {1}, rule 116.2c): a special
       * action any time you have priority. `payment` is its offer's id. */
      readonly type: "pay-any-time";
      readonly player: PlayerId;
      readonly payment: string;
    }
  | {
      /** Activate a mana ability the player has rather than a permanent
       * (Channel's "any time you could activate a mana ability, you may pay
       * 1 life. If you do, add {C}" — rule 605.3a): `ability` is its offer's.
       * Resolves at once, and the player keeps priority. */
      readonly type: "player-mana-ability";
      readonly player: PlayerId;
      readonly ability: number;
    }
  | {
      /** Cycle a card from hand (rule 702.29): pay its cycling cost, discard
       * it, draw a card. Any time you could cast an instant. */
      readonly type: "cycle";
      readonly player: PlayerId;
      readonly card: ObjectId;
      /** See `phyrexianLife` on `cast-spell`. */
      readonly phyrexianLife?: number;
    }
  | {
      readonly type: "cast-spell";
      readonly player: PlayerId;
      readonly card: ObjectId;
      readonly targets?: ChosenTargets;
      /** How a divided amount is split among the targets of the card's
       * `divided` group (rule 601.2d — Magma Opus), one number per member in
       * order, each at least 1, summing to the total. Absent: as evenly as it
       * goes, the earlier targets taking the remainder. */
      readonly division?: readonly number[];
      /** The modes chosen for a targeted modal spell (rule 700.2 — ROADMAP
       * Phase 11 EG-2): indices into `CardDefinition.castModal.modes`, distinct
       * unless the spell lets a mode repeat (`castModal.repeatModes`, rule 700.2d).
       * `targets` are then the concatenation of those modes' target slots, in
       * mode order. Required (and only meaningful) for a `castModal` card. */
      readonly modes?: readonly number[];
      /** The chosen value for `{X}` in the spell's mana cost. Required (and
       * only meaningful) when the card's cost contains `{X}`; ignored
       * otherwise. */
      readonly xValue?: number;
      /** Which face of a multi-face card to cast (rule 712 — ROADMAP Phase
       * 10). Index into `CardDefinition.faces`; `0` / omitted = the front. */
      readonly face?: number;
      /** Cast under an alternative permission rather than from the hand for the
       * printed cost (ROADMAP Phase 6): `"flashback"` / `"escape"` from the
       * graveyard, `"foretell"` from face-down exile. */
      readonly via?: CastVia;
      /** The permanent to sacrifice for a `CardDefinition.additionalCost`
       * sacrifice (rule 601.2f — Harrow, Crop Rotation). Required (and only
       * meaningful) when the card has one. needed-cards P8. */
      readonly sacrifice?: ObjectId;
      /** Pay the card's kicker cost (rule 702.33), announced as the spell is
       * cast and *before* targets are chosen — it can change the target specs.
       * Only meaningful for a card with `CardDefinition.kicker`. P8. */
      readonly kicked?: boolean;
      /** With `kicked`, for a multikicker card (rule 702.33c): how many times
       * the kicker cost is paid. 1 when absent. Echoed from the offer. */
      readonly kickCount?: number;
      /** Cards in the caster's hand spliced onto this spell (rule 702.47):
       * revealed, their splice costs paid as additional costs, their text
       * added in this order after the spell's own. Echoed from the offer's
       * `splice`; `targets` then hold the spell's own targets followed by
       * each spliced card's. */
      readonly splice?: readonly ObjectId[];
      /** The keyword costs this cast pays beyond kicker: a granted offspring,
       * each replicate instance's count (rules 702.175b, 702.56b). Echoed from
       * the offer's `keywordCosts`. */
      readonly keywordCosts?: KeywordCostsPaid;
      /** Which emerge cost it pays, when it has more than one (rule 702.119a).
       * Echoed from the offer's `emergeCost`. */
      readonly emergeCost?: string;
      /** The permanents whose optional "you may pay 2 life" additional cost
       * this cast pays (a `costModification`'s `optionalLife` — the Defilers,
       * rule 601.2b), each taking its reduction off too. Echoed from the
       * offer's `optionalLife`; omitted, none is paid. */
      readonly optionalLife?: readonly ObjectId[];
      /** Cast for its evoke cost (rule 702.74) instead of its mana cost —
       * printed, or granted (Ashling, the Limitless). Echoed from the
       * offer's `evoke`, with `evokeCost` naming which evoke when it has
       * more than one (the first when left out). */
      readonly evoke?: boolean;
      readonly evokeCost?: string;
      /** Cast it prototyped (rule 718): with its prototype mana cost, colors
       * and power/toughness. Only for a card with `CardDefinition.prototype`. */
      readonly prototype?: boolean;
      /** Cast for the card's overload cost (rule 702.126) instead of its mana
       * cost — replaces "target" with "each" and takes no targets. Only
       * meaningful for a card with `CardDefinition.overload`. */
      readonly overload?: boolean;
      /** Cast for free under `CardDefinition.freeCastIf`'s permission (Fierce
       * Guardianship: "if you control a commander, you may cast this spell
       * without paying its mana cost") instead of paying the mana cost.
       * Targets are unchanged — only the cost differs. */
      readonly free?: boolean;
      /** Casting for `CardDefinition.alternativeCost` (Sephara) — a second
       * variant, like `free`, whose mana cost is replaced and which taps
       * creatures as part of the cost. The driver echoes it back. */
      readonly altCost?: boolean;
      /** Which of the alternative costs on offer an `altCost` cast pays, past
       * the first (rules 118.9a, 601.2b): Echoed back from the `LegalAction`. */
      readonly altCostIndex?: number;
      /** Which branch of a choice of additional costs is being paid — an
       * index into `CardDefinition.additionalCost.options` (Bitter Triumph:
       * 0 to discard, 1 to pay 3 life). Echoed back from the `LegalAction`
       * variant the driver picked; required when the card has options. */
      readonly costOption?: number;
      /** Creatures tapped to help pay a convoke cost (rule 702.51), each
       * with its chosen contribution. Only meaningful for a card with
       * `CardDefinition.convoke`. */
      readonly convoke?: readonly ConvokePayment[];
      /** The artifacts and creatures tapped to pay the waterbend part of the
       * total cost (rule 701.67a), each paying {1} of its generic — a stack
       * named once per token. `[]` pays it all with mana; omitted, the
       * engine taps the offer's `proof` — see {@link WaterbendOffer}. */
      readonly waterbend?: readonly ObjectId[];
      /** Cards in the caster's graveyard exiled for delve (rule 702.66a),
       * each paying {1} of the total cost's generic mana, picked from the
       * variant's `delve` offer — and a March's matching cards from hand
       * (`additionalCost.exileFromHandReduces`), each taking its amount off.
       * Only for a card with `CardDefinition.delve` or that cost; omitted,
       * nothing is exiled. */
      readonly delve?: readonly ObjectId[];
      /** What an `altCost` cast taps (Sephara's "tap four untapped creatures
       * you control with flying"), picked from the variant's `tapCost` offer.
       * Omitted, the engine picks for a driver that doesn't choose. */
      readonly tap?: readonly ObjectId[];
      /** For `via: "sneak"` (rule 702.190a): the unblocked creature returned
       * to its owner's hand as part of the cost — the offer's `sneakReturn`.
       * Omitted, the engine returns the first eligible one. */
      readonly sneakReturn?: ObjectId;
      /** For `via: "web-slinging"` (rule 702.188a): the tapped creature
       * returned to its owner's hand as part of the cost — the offer's
       * `webSlingingReturn`. Omitted, the engine returns the first eligible
       * one. */
      readonly webSlingingReturn?: ObjectId;
      /** For `via: "escape"`: the other cards in the caster's graveyard
       * exiled to pay the escape cost (rule 702.139a — "exile N other cards
       * from your graveyard"), picked from the variant's `escapeExile` offer:
       * exactly `count` distinct cards, never the escaping card itself.
       * Omitted, the engine picks the oldest, for a driver that doesn't
       * choose. */
      readonly escapeExile?: readonly ObjectId[];
      /** For `via: "graveyard-permission"`: which permission pays for it —
       * see {@link GraveyardGrant}. Echoed back from the variant. For
       * `via: "impulse"`, only its `asType` counts: the card type a card
       * spends of its permission's `perType` group (Aminatou's Augury — an
       * artifact creature as either), `source` the card itself. */
      readonly graveyardGrant?: GraveyardGrant;
      /** How many of the cost's Phyrexian pips to pay with 2 life each
       * rather than mana (rule 107.4f) — at most the offer's
       * `phyrexianPips`, and only as many as the player's life covers.
       * Omitted, life pays a Phyrexian pip only when mana can't. */
      readonly phyrexianLife?: number;
      /** Assist (rule 702.132a): the other player chosen to help pay — the
       * offer's `assist`, echoed. The cast then waits on that player's
       * `choose-number` (how much of the total cost's generic mana they
       * pay), and the caster pays the rest; if the caster can't, the cast is
       * reversed (rule 733.1). Only for a spell with assist cast from
       * priority. */
      readonly assist?: PlayerId;
      /** The opponent who chooses some of its targets (rule 601.2c —
       * `CardDefinition.opponentChoosesTargets`) or its modes (rule 700.2e —
       * `CastModalSpec.chosenBy`): the offer's `otherChooser`, echoed.
       * `targets` then hold only the caster's own slots, in order (and
       * `modes` nothing); the cast waits on that opponent's answer and goes
       * on with it. Required for such a spell, meaningless for any other. */
      readonly otherChooser?: PlayerId;
      /** Pay with what's untapped, and leave the mana already floating where
       * it is, for something later in the same step or phase (rules 106.4
       * and 601.2g-h: which of their mana pays is the player's own choice).
       * Where what's untapped can't pay alone, it is paid as it would be
       * without this, so it never makes a cast illegal. No offer lists it:
       * `Game.sparesPool` says whether it would change the payment. */
      readonly sparePool?: boolean;
      /** Permanents the payment leaves untapped where it can (a creature kept
       * to attack or block, or one the spell itself would then destroy): paid
       * without them first, as though tapped for something else, then as
       * usual, so it never makes a cast illegal. One action's
       * `PermanentPreference.protectFromAutoPay`. Only what the payer would
       * tap for mana: a cost that taps them itself still does. */
      readonly keepUntapped?: readonly ObjectId[];
    }
  | {
      readonly type: "activate-ability";
      readonly player: PlayerId;
      readonly source: ObjectId;
      readonly abilityIndex: number;
      readonly targets?: ChosenTargets;
      /** The opponent who chooses some of its targets — see the cast's
       * `otherChooser` (`ActivatedAbility.opponentChoosesTargets`). */
      readonly otherChooser?: PlayerId;
      /** A modal ability's modes ("{2}, {T}: Choose one —"), chosen as it's
       * activated (rules 602.2b, 700.2b): indices into its `modal` effect's
       * modes, distinct, in listed order — the offer's `modes`, echoed back.
       * Its `targets` are then those modes' targets, in that order. Required
       * for such an ability, meaningless for any other. */
      readonly modes?: readonly number[];
      /** The permanent to sacrifice, when the ability's cost is a
       * `"creature-you-control"` sacrifice. Ignored for a `"self"` sacrifice
       * (the source is always what's sacrificed) or no sacrifice. */
      readonly sacrifice?: ObjectId;
      /** Which branch of the cost's choice of costs is paid
       * (`AbilityCost.options` — the offer's `costOption`, echoed back).
       * Required for such an ability, meaningless for any other. */
      readonly costOption?: number;
      /** The graveyard card "exile … and pay its mana cost" names
       * (`exileFromGraveyard.payItsManaCost` — Back from the Brink), named
       * as it's activated: the offer's `costCard.card`, echoed back. */
      readonly costCard?: ObjectId;
      /** What the cost's "tap N untapped … you control" taps
       * (`AbilityCost.tapOthers` — Gravespawn Sovereign's five Zombies),
       * picked from the offer's `tapCost`. Omitted, the engine picks for a
       * driver that doesn't choose. */
      readonly tap?: readonly ObjectId[];
      /** The artifacts and creatures tapped to pay a waterbend cost (rule
       * 701.67a — `AbilityCost.waterbend`), each paying {1} of its generic.
       * `[]` pays it all with mana; omitted, the engine taps the offer's
       * `proof` — see {@link WaterbendOffer}. */
      readonly waterbend?: readonly ObjectId[];
      /** How many of the cost's Phyrexian pips to pay with 2 life each
       * rather than mana (rule 107.4f) — at most the offer's
       * `phyrexianPips`, and only as many as the player's life covers.
       * Omitted, life pays a Phyrexian pip only when mana can't. */
      readonly phyrexianLife?: number;
      /** The chosen value for `{X}` in the ability's mana cost (ROADMAP Phase
       * 11 EG-3). Required (and only meaningful) when the cost contains `{X}`;
       * ignored otherwise. Folded into the generic portion when paid and
       * stamped on the ability object so `ctx.x` reads it. */
      readonly xValue?: number;
      /** The colour(s) chosen for a mana ability that produces "one mana of
       * any color" / "N mana in any combination of …" — one entry per mana
       * produced — followed by one per triggered mana ability that adds mana
       * with a choice in it as the permanent is tapped (Mirari's Wake's "any
       * type that land produced" off a land that made two). Only meaningful
       * when activating such an ability on its own; a mana ability
       * activated *to pay a cost* is planned by the engine and never carries
       * this. Omitting it keeps the old fixed default (white, or the first
       * listed colour). */
      readonly manaColors?: readonly ManaType[];
      /** The player a mana ability's "a player of your choice adds" names —
       * the offer's `manaFor`, echoed back. Absent: its controller. */
      readonly manaFor?: PlayerId;
      /** How the ability's divided amount is split among the targets of its
       * `divided` group (rules 602.2b, 601.2d — Skarrgan Hellkite), as for a
       * cast's `division`. Absent: as evenly as it goes. */
      readonly division?: readonly number[];
      /** Pay with what's untapped and leave the floating mana where it is:
       * the cast's `sparePool`. */
      readonly sparePool?: boolean;
      /** Permanents the payment leaves untapped where it can: the cast's
       * `keepUntapped`. */
      readonly keepUntapped?: readonly ObjectId[];
    }
  | {
      readonly type: "declare-attackers";
      readonly player: PlayerId;
      readonly attackers: readonly AttackerDeclaration[];
      /** How many of what attacking costs in Phyrexian mana (Norn's Annex's
       * {W/P} a creature — the offer's `attackTax.phyrexianPerCreature`) to
       * pay with 2 life each rather than its mana (rule 107.4f; the attacker
       * chooses for each, its ruling). Omitted, life pays a pip only when
       * mana can't. */
      readonly phyrexianLife?: number;
    }
  | {
      readonly type: "declare-blockers";
      readonly player: PlayerId;
      readonly blocks: readonly BlockerDeclaration[];
    }
  | {
      readonly type: "discard";
      readonly player: PlayerId;
      readonly cards: readonly ObjectId[];
    }
  | {
      /** Answers a pending "look at N cards, choose some" decision (e.g. look
       * at the top of your library, or search your graveyard). */
      readonly type: "choose-from-zone";
      readonly player: PlayerId;
      readonly chosen: readonly ObjectId[];
    }
  | {
      /** Answers a pending mulligan decision: keep the current hand, or
       * shuffle it back and draw a fresh one (the London mulligan). */
      readonly type: "mulligan";
      readonly player: PlayerId;
      readonly keep: boolean;
    }
  | {
      /** Uses a card's "any time you could mulligan" ability (rule 103.5b —
       * Serum Powder) instead of declaring yet: the same player declares
       * afterwards, over the hand that leaves them with. */
      readonly type: "mulligan-hand-ability";
      readonly player: PlayerId;
      readonly card: ObjectId;
    }
  | {
      /** Answers a pending "put N cards on the bottom of your library"
       * decision after keeping a mulliganed hand. */
      readonly type: "put-on-bottom";
      readonly player: PlayerId;
      readonly cards: readonly ObjectId[];
    }
  | {
      /** Answers a pending commander-replacement decision (rule 903.9): put
       * the commander into the command zone, or leave it in the graveyard or
       * exile it's in (903.9a) / let it go to the hand or library it's headed
       * for (903.9b). */
      readonly type: "commander-replacement";
      readonly player: PlayerId;
      readonly toCommandZone: boolean;
    }
  | {
      /** Answers a pending shock-land decision: `pay` = pay the life, so that
       * it doesn't enter tapped for want of it. */
      readonly type: "pay-life-for-untapped";
      readonly player: PlayerId;
      readonly pay: boolean;
    }
  | {
      /** Answers a pending miracle reveal (rule 702.94a): `reveal` = reveal
       * the drawn card, putting its miracle trigger on the stack. */
      readonly type: "miracle-reveal";
      readonly player: PlayerId;
      readonly reveal: boolean;
    }
  | {
      /** Answers a pending reveal-land decision: `reveal` is the card, one of
       * the offered options, revealed from hand so the land enters untapped,
       * or `null` to reveal nothing and have it enter tapped. */
      readonly type: "reveal-for-untapped";
      readonly player: PlayerId;
      readonly reveal: ObjectId | null;
    }
  | {
      /** Answers a pending "choose what this Clone copies" decision (rule 707).
       * `copy` is a permanent from the offered options, or `null` to copy
       * nothing. */
      readonly type: "choose-copy";
      readonly player: PlayerId;
      readonly copy: ObjectId | null;
    }
  | {
      /** Answers a pending "choose what this Aura enchants" decision (rule
       * 303.4f): one of the offered permanents, or one of the offered
       * players for an "Enchant player" Aura. */
      readonly type: "choose-enchant";
      readonly player: PlayerId;
      readonly enchant: ObjectId | PlayerId;
    }
  | {
      /** Answers a pending legend-rule decision (rule 704.5j): the one of the
       * offered legendary permanents to keep. */
      readonly type: "legend-rule";
      readonly player: PlayerId;
      readonly keep: ObjectId;
    }
  | {
      /** Answers a pending `order-triggers` decision (rule 603.3b): the
       * offered triggers by index, in the order they're to resolve — the
       * first resolves first, so it goes on the stack last. */
      readonly type: "order-triggers";
      readonly player: PlayerId;
      readonly order: readonly number[];
    }
  | {
      /** Answers a pending "as this enters, choose a creature type" decision
       * (Urza's Incubator — needed-cards P14). `creatureType` must be one of
       * the offered options. */
      readonly type: "choose-creature-type";
      readonly player: PlayerId;
      readonly creatureType: string;
    }
  | {
      /** Answers a pending `choose-number` decision: a whole number from the
       * offer's `min`, up to its `max` when it has one. */
      readonly type: "choose-number";
      readonly player: PlayerId;
      readonly number: number;
    }
  | {
      /** Answers a pending `choose-card-name` decision (rule 201.4): `name`
       * must be one the offer allows. */
      readonly type: "choose-card-name";
      readonly player: PlayerId;
      readonly name: string;
    }
  | {
      /** Answers a pending `separate-piles` decision (rule 700.3): two
       * piles (the offer's `pileCount`, with that), every offered object in
       * exactly one of them (any may be empty). With a face-down pile,
       * `piles[0]` is it. */
      readonly type: "separate-piles";
      readonly player: PlayerId;
      readonly piles: readonly (readonly ObjectId[])[];
    }
  | {
      /** Answers a pending `replacement-order` decision: the index of the
       * effect to apply first (rule 616.1). */
      readonly type: "replacement-order";
      readonly player: PlayerId;
      readonly option: number;
    }
  | {
      /** Answers a pending `choose-pile` decision: the index of the pile
       * chosen. */
      readonly type: "choose-pile";
      readonly player: PlayerId;
      readonly pile: number;
    }
  | {
      /** Answers a pending `choose-permanent-or-player` decision: the one
       * permanent or player chosen. */
      readonly type: "choose-permanent-or-player";
      readonly player: PlayerId;
      readonly choice: TargetRef;
    }
  | {
      /** Answers a pending `put-sticker` decision: the sticker to put
       * (`null` for none, when that's allowed) and, for a name sticker, after
       * how many of the object's words it goes (0, the beginning, to its word
       * count, the end; 0 for any other kind). Asked only for the position,
       * `sticker` is the one already chosen; asked only for the sticker,
       * `position` is 0. */
      readonly type: "put-sticker";
      readonly player: PlayerId;
      readonly sticker: StickerRef | null;
      readonly position: number;
    }
  | {
      /** Answers a pending `choose-modes` decision (a modal spell/ability, or
       * a "you may" clause): the indices into the mode list to apply, distinct,
       * between the decision's `minModes` and `maxModes`. An empty array
       * declines an optional ("you may") mode. */
      readonly type: "choose-modes";
      readonly player: PlayerId;
      readonly modes: readonly number[];
      /** The value chosen for `{X}` when the decision's own cost contains one
       * — Flameblast Dragon's "you may pay {X}{R}". Ignored otherwise. */
      readonly xValue?: number;
      /** See `phyrexianLife` on `cast-spell`: of the decision's own cost. */
      readonly phyrexianLife?: number;
      /** The artifacts and creatures tapped to pay the decision's waterbend
       * cost (the offer's `waterbend` — "unless you waterbend {2}", rule
       * 701.67a), each paying {1}, the mana the rest; `[]` pays it all with
       * mana. Omitted, the engine taps the offer's `proof`. */
      readonly waterbend?: readonly ObjectId[];
      /** Give the same answer to every identical trigger still on the stack
       * under this one (the offer's `sameForAll`), each as it resolves —
       * see `GameState.standingModeAnswers`. Ignored when none is offered. */
      readonly forAll?: boolean;
    }
  | {
      /** Answers a pending `choose-targets` decision (a triggered ability, or a
       * suspended spell — ROADMAP Phase 11 EG-1): one `TargetRef` per unfilled
       * target slot, in `awaiting.specs` order. */
      readonly type: "choose-targets";
      readonly player: PlayerId;
      readonly targets: ChosenTargets;
      /** How a triggered ability's divided amount is split among the targets
       * of the offer's `divide` group (rule 603.3d — Dragonlord Atarka), one
       * number per member in order, each at least 1, summing to the total.
       * Absent: as evenly as it goes, the earlier targets taking the
       * remainder. */
      readonly division?: readonly number[];
    }
  | {
      /** Answers a pending `cast-now` decision: the cast, built from one of
       * the offer's `casts` exactly as a `cast-spell` from priority is (it
       * has `via: "effect"`, or `"face-down"` for a card with morph cast so),
       * or `null` to decline ("you *may* cast"). A
       * decision that lets its player *play* the card answers one of its
       * `lands` as a `play-land` (rule 305.2a — it uses a land play). */
      readonly type: "cast-now";
      readonly player: PlayerId;
      readonly cast: Extract<Action, { type: "cast-spell" }> | Extract<Action, { type: "play-land" }> | null;
    }
  | {
      /** Answers a pending `assign-combat-damage` decision (rule 510.1c —
       * ROADMAP Phase 11 EG-4a): one amount per blocker in `awaiting.blockers`
       * order. `power − sum` (≥ 0, and 0 unless the attacker has trample) is
       * dealt to the defending player / planeswalker. */
      readonly type: "assign-combat-damage";
      readonly player: PlayerId;
      readonly assignment: readonly number[];
      /** The same split for every attacker still to assign in the same
       * situation as this one (the legal action's `alike`): a stack of
       * attacking tokens each blocked alike answered once. Each is still its
       * own assignment, checked on its own. */
      readonly forAll?: true;
      /** Answers a `mayUnblocked` offer yes: the attacker assigns all its
       * combat damage as though it weren't blocked, to what it's attacking
       * (rule 510.1b); `assignment` is then ignored. Leaving it off answers
       * no. */
      readonly asThoughUnblocked?: true;
      /** Answers a `mayDivide` offer yes: the attacker divides its combat
       * damage among the defending player and their creatures (Butcher
       * Orgg), asked next as a `dividing` offer; `assignment` is ignored.
       * Leaving it off answers no. */
      readonly divide?: true;
    }
  | {
      /** Answers a pending `sacrifice` decision (a sacrifice effect — Diabolic
       * Edict): the permanents this player sacrifices. */
      readonly type: "sacrifice";
      readonly player: PlayerId;
      readonly permanents: readonly ObjectId[];
    }
  | {
      /** Answers a pending `enter-attacking` decision (rule 508.4): what
       * each creature put onto the battlefield attacking attacks — one of its
       * offered options, for every creature offered. */
      readonly type: "enter-attacking";
      readonly player: PlayerId;
      readonly assignments: readonly {
        readonly object: ObjectId;
        readonly target: PlayerId | ObjectId;
      }[];
    }
  | {
      /** Answers a pending `choose-permanents` decision ("untap up to two
       * lands"): the permanents chosen, a token stack named once per token. */
      readonly type: "choose-permanents";
      readonly player: PlayerId;
      readonly permanents: readonly ObjectId[];
    }
  | {
      /** Answers a pending `proliferate` decision (rule 701.34): the
       * permanents and/or players to give another counter of each kind they
       * already have. Any subset of `awaiting.eligible`, **including the
       * empty one** — "any number" includes none. */
      readonly type: "proliferate";
      readonly player: PlayerId;
      readonly chosen: readonly TargetRef[];
    }
  | {
      /** Answers a pending `time-travel` decision (rule 701.56a): of
       * `awaiting.eligible`, the ones to put a time counter on (`add`) and
       * the ones to remove one from (`remove`) — no object in both, and
       * either or both may be empty ("for each … you may"). */
      readonly type: "time-travel";
      readonly player: PlayerId;
      readonly add: readonly ObjectId[];
      readonly remove: readonly ObjectId[];
    }
  | {
      /** Answers a pending `remove-counters` decision: how many counters of
       * which kind come off each object — every entry one of the offer's
       * `eligible`, its kind one it has, and the counts adding up to between
       * the offer's `min` and `max`. */
      readonly type: "remove-counters";
      readonly player: PlayerId;
      readonly removals: readonly { readonly object: ObjectId; readonly kind: string; readonly count: number }[];
    }
  | {
      /** Answers a pending `venture` decision (rule 701.49): the dungeon to
       * enter, or the room (an index into the dungeon's rooms) to move into
       * at a fork — whichever the offer asks. */
      readonly type: "venture";
      readonly player: PlayerId;
      readonly dungeon?: string;
      readonly room?: number;
    }
  | {
      /** Answers a pending `split-mana` decision: how many of each offered
       * colour, every count a whole number and their sum the decision's
       * `amount`. A colour left out is none. */
      readonly type: "split-mana";
      readonly player: PlayerId;
      readonly counts: Readonly<Partial<Record<ManaType, number>>>;
    }
  | {
      /** Answers a pending `scry` / `surveil` decision: the looked-at cards to
       * move away from the top — to the bottom of the library (scry) or the
       * graveyard (surveil). The rest stay on top in their current order. */
      readonly type: "scry";
      readonly player: PlayerId;
      readonly away: readonly ObjectId[];
    };

/** A `cast-spell` offer's convoke part — see `LegalAction`. */
export type ConvokeOffer = NonNullable<Extract<LegalAction, { kind: "cast-spell" }>["convoke"]>;

/**
 * A convoke payment `offer` proves works when the spell is cast with
 * `xValue` as its X: `proof` for a spell without `{X}`, else
 * `xProof.payments` with the generic entries a smaller X doesn't need
 * dropped from the end. What's left is still enough: every generic dropped
 * is one the cost no longer has, and with fewer creatures tapped the mana
 * can pay whatever remains as well as it could before. With `delved` cards
 * exiled for delve as well, the payment proved for that many
 * (`proofByDelve`), where the offer has one, and no more generic entries than
 * the cards leave generic mana for. With `modes` that add to the cost, the
 * payment proved for that set (`byModes`).
 */
export function convokeProofFor(
  offer: ConvokeOffer,
  xValue = 0,
  targetCount?: number,
  delved?: number,
  modes?: readonly number[],
): ConvokePayment[] {
  const withModes = modes === undefined ? undefined : offer.byModes?.[[...modes].sort((a, b) => a - b).join()];
  if (withModes !== undefined) return [...withModes.proof];
  const withDelve = delved === undefined ? undefined : offer.proofByDelve?.[delved];
  if (withDelve !== undefined) return [...withDelve];
  // Where the cost turns on how many targets are chosen (`proof` is for the
  // dearest count): the payment proved for this many.
  const counted = targetCount === undefined ? undefined : offer.proofByTargetCount?.[targetCount];
  if (counted !== undefined) return [...counted];
  const x = offer.xProof;
  if (x === undefined) return [...offer.proof];
  const { atX, payments } = (targetCount === undefined ? undefined : x.byTargetCount?.[targetCount]) ?? x;
  const at = Math.max(0, Math.floor(xValue));
  const room = offer.maxGeneric + at * x.genericPerX - (delved ?? 0);
  let drop = Math.max((atX - at) * x.genericPerX, payments.filter((p) => p.pays === "generic").length - room);
  const out: ConvokePayment[] = [];
  for (let i = payments.length - 1; i >= 0; i -= 1) {
    const p = payments[i];
    if (p.pays === "generic" && drop > 0) {
      drop -= 1;
      continue;
    }
    out.push(p);
  }
  return out.reverse();
}

/**
 * As many of a modal spell's modes as it allows, taken from `usable` (the
 * modes a driver would choose, best first), in mode order — or `null` when
 * they don't make its minimum. Where a mode may be chosen more than once
 * (rule 700.2d — `castModal.repeatModes`), the usable modes are taken again
 * in turn until the most is reached: Fiery Confluence with one good mode is
 * that mode three times.
 */
export function fillModes(
  usable: readonly number[],
  minModes: number,
  maxModes: number,
  repeatModes: boolean,
): number[] | null {
  if (!repeatModes || usable.length === 0) {
    if (usable.length < minModes) return null;
    return usable.slice(0, Math.max(minModes, Math.min(maxModes, usable.length))).sort((a, b) => a - b);
  }
  return Array.from({ length: Math.max(minModes, maxModes) }, (_v, i) => usable[i % usable.length]).sort((a, b) => a - b);
}

/**
 * The modes to cast a spree spell with (rule 702.172a), out of the sets its
 * offer can pay for (`castModal.modeSets`): the largest made only of modes in
 * `wanted`, which lists the modes a driver would choose, best first — between
 * two sets of a size, the one whose modes come earlier in it. `null` when no
 * payable set is made of wanted modes alone.
 */
export function fitModeSet(
  modeSets: readonly (readonly number[])[],
  wanted: readonly number[],
): number[] | null {
  const rank = new Map(wanted.map((mode, i) => [mode, i]));
  const ranks = (set: readonly number[]): number[] =>
    set.map((mode) => rank.get(mode) ?? Infinity).sort((a, b) => a - b);
  let best: readonly number[] | null = null;
  for (const set of modeSets) {
    if (set.length === 0 || !set.every((mode) => rank.has(mode))) continue;
    if (best === null || set.length > best.length) {
      best = set;
      continue;
    }
    if (set.length < best.length) continue;
    const mine = ranks(set);
    const theirs = ranks(best);
    const first = mine.findIndex((r, i) => r !== theirs[i]);
    if (first >= 0 && mine[first] < theirs[first]) best = set;
  }
  return best === null ? null : [...best];
}

export const actionPlayer = (action: Action): PlayerId => action.player;

/**
 * A thing the player may legally do right now. `targetOptions[i]` lists every
 * legal target for target slot `i`, so a UI can highlight without guessing.
 */
/**
 * Chosen targets, one entry per declared slot. `null` marks an **optional**
 * slot the player chose to leave empty (`TargetSpec` `{ kind: "optional" }` —
 * "up to one target creature"); the engine turns it into a hole so an effect
 * reading `ctx.targets[i]` sees `undefined`, which every effect already
 * checks for. A `null` in a non-optional slot is rejected.
 */
export type ChosenTargets = readonly (TargetRef | null)[];

/** A dungeon as a driver draws it (rule 309.4): its name, and each room's
 * name, printed effect and the rooms its arrows lead to (by index; none for
 * the bottommost). Public information — what's printed on the card. */
export interface DungeonMap {
  readonly name: string;
  readonly rooms: readonly { readonly name: string; readonly text: string; readonly next: readonly number[] }[];
}

/**
 * An ability of a card in a player's hand that works from there (channel,
 * ninjutsu, forecast) and can't be activated right now: what a client shows
 * greyed out beside the ones `legalActions` offers, so the player sees the
 * ability is there and why it isn't on offer (`Game.unavailableHandAbilities`).
 * A player left a game holding Colossal Skyturtle with one of its two
 * channel abilities missing: their graveyard was empty, and nothing said so
 * (2026-11-24).
 */
export interface UnavailableAbility {
  readonly source: ObjectId;
  readonly abilityIndex: number;
  readonly cardName: string;
  /** The ability's text, as an `activate-ability` offer's. */
  readonly text: string;
  /** Why not, in a player's words: "No card in your graveyard to target". */
  readonly why: string;
}

export type LegalAction =
  | { readonly kind: "pass-priority" }
  /** The marked loop has come round (`GameState.loopMark`): repeat it, up to
   * `max` times (rule 732.2a). Offered only then. */
  | { readonly kind: "propose-shortcut"; readonly steps: readonly string[]; readonly max: number }
  /** A shortcut another player proposed — see `AwaitingDecision`'s
   * `answer-shortcut`. */
  | {
      readonly kind: "answer-shortcut";
      readonly proposer: PlayerId;
      readonly times: number;
      readonly steps: readonly string[];
    }
  | {
      readonly kind: "play-land";
      readonly card: ObjectId;
      readonly cardName: string;
      /** Set when `card` is a multi-face card — the face this action plays.
       * The driver echoes it back in the `play-land` action. */
      readonly face?: number;
      /** Set when the land is played from a graveyard under a limited
       * permission (Muldrotha's land allowance) — one variant per permission
       * that applies. The driver echoes it back. */
      readonly graveyardGrant?: GraveyardGrant;
    }
  | {
      readonly kind: "suspend";
      readonly card: ObjectId;
      readonly cardName: string;
      /** Time counters it enters exile with (`"x"`: Suspend X, one per X, with
       * X in `xCost`), and the suspend cost. */
      readonly n: number | "x";
      readonly cost: string;
      readonly xCost?: { readonly maxX: number; readonly minX?: number };
      /** See `phyrexianPips` on `cast-spell`. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
    }
  | {
      readonly kind: "foretell";
      readonly card: ObjectId;
      readonly cardName: string;
    }
  | {
      /** A card in hand its owner may discard at will (rule 116.2e —
       * Circling Vultures). */
      readonly kind: "discard-at-will";
      readonly card: ObjectId;
      readonly cardName: string;
    }
  | {
      /** A card in hand, or on top of the library, can be plotted (rule
       * 702.170a) for `cost`: one offer per cost it has. */
      readonly kind: "plot";
      readonly card: ObjectId;
      readonly cardName: string;
      readonly cost: string;
      /** See `phyrexianPips` on `cast-spell`. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
    }
  | {
      /** One of your face-down permanents can be turned face up — its card
       * (which only you may see, rule 708.5) and the cost to pay: its mana
       * cost, or with `morph` its morph, megamorph or disguise cost (one
       * offer each where both apply). */
      readonly kind: "turn-face-up";
      readonly permanent: ObjectId;
      readonly cardName: string;
      readonly cost: string;
      readonly morph?: "morph" | "megamorph" | "disguise";
      /** A morph or disguise cost with an `{X}` (Bane of the Living): the most
       * X the mana reaches, the X asked for as it's turned up (rule 107.3a). */
      readonly xCost?: { readonly maxX: number; readonly minX?: number };
      /** See `phyrexianPips` on `cast-spell`. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
    }
  | {
      /** A locked door of one of your Rooms can be unlocked (rule 709.5e):
       * the door's name (its half's) and the unlock cost to pay, after any
       * reduction (Inquisitive Glimmer). */
      readonly kind: "unlock-door";
      readonly permanent: ObjectId;
      readonly door: "left" | "right";
      readonly doorName: string;
      readonly cost: string;
      /** See `phyrexianPips` on `cast-spell`. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
    }
  | {
      /** The planar die can be rolled (rule 901.9), for `cost` ("{0}" the
       * first time each turn). */
      readonly kind: "roll-planar-die";
      readonly cost: string;
    }
  | {
      /** Your revealed companion can go into your hand for `cost` (rule
       * 702.139a). */
      readonly kind: "take-companion";
      readonly card: ObjectId;
      readonly cardName: string;
      readonly cost: string;
    }
  | {
      /** A Licid's Aura effect you may end (rule 116.2c) by paying `cost`. */
      readonly kind: "end-licid-effect";
      readonly permanent: ObjectId;
      readonly cardName: string;
      readonly cost: string;
      /** See `phyrexianPips` on `cast-spell`. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
    }
  | {
      /** A permanent's static effect you may ignore until end of turn (rule
       * 116.2d) by paying `cost`. */
      readonly kind: "ignore-static-effect";
      readonly permanent: ObjectId;
      readonly cardName: string;
      readonly cost: string;
    }
  | {
      /** A delayed ability you may pay `cost` to stop from triggering (rule
       * 116.2c): `cardName` is its source's, `text` what it would do. */
      readonly kind: "pay-delayed-deadline";
      readonly delayed: string;
      readonly cardName: string;
      readonly cost: string;
      readonly text: string;
    }
  | {
      /** A cost an effect lets you pay any time you have priority this turn
       * (rule 116.2c — Guardian Angel): pay `cost`, and `text` is done.
       * `cardName` is the effect's source's. Also what a static says you may
       * do any time you could cast a sorcery or an instant (`mayAnyTime`:
       * Talon Gates), its `cost` `"{0}"`. */
      readonly kind: "pay-any-time";
      readonly payment: string;
      readonly cardName: string;
      readonly cost: string;
      readonly text: string;
    }
  | {
      /** A mana ability the player has rather than a permanent (rule 605.3a
       * — Channel), offered whenever they have priority: pay `payLife` life,
       * add `mana`. Echo `ability` back. Payments reach for it themselves. */
      readonly kind: "player-mana-ability";
      readonly ability: number;
      readonly text: string;
      readonly payLife: number;
      readonly mana: readonly ManaType[];
    }
  | {
      readonly kind: "cycle";
      readonly card: ObjectId;
      readonly cardName: string;
      /** The cycling cost, e.g. `"{2}"`. */
      readonly cost: string;
      /** The ability's keyword, as printed: "Cycling", "Basic landcycling",
       * "Islandcycling" (`cyclingName`). What a button names it by. */
      readonly name?: string;
      /** See `phyrexianPips` on `cast-spell`. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
    }
  | {
      readonly kind: "cast-spell";
      /** A splice variant (rule 702.47): the cards in hand spliced onto it,
       * in order, each with its splice cost — echoed back as the cast's
       * `splice` (their ids). `targetSpecs` include their targets after the
       * spell's own. */
      readonly splice?: readonly { readonly object: ObjectId; readonly cardName: string; readonly cost: string }[];
      /** How many Phyrexian pips its cost has that the player could pay
       * with 2 life each instead (rule 107.4f) — a driver may send
       * `phyrexianLife` up to this. Absent when there are none or the player
       * can't pay life. */
      readonly phyrexianPips?: number;
      /** Offered only by `Game.offersFor`: mana can't pay it, and life only by
       * going to 0 (rule 119.4), so this many must be named. Bots never see it. */
      readonly phyrexianLifeAtLeast?: number;
      /** An assist variant (rule 702.132a): cast asking this other player to
       * help pay, echoed back as the cast's `assist`. Listed when the caster
       * could pay the rest with `assistMax` — the most of the total cost's
       * generic mana that player's mana could pay now — paid for them; the
       * plain variant comes first when the caster can pay alone. */
      readonly assist?: PlayerId;
      readonly assistMax?: number;
      /** A variant naming the opponent who chooses some of its targets (rule
       * 601.2c) or its modes (rule 700.2e) — one per opponent who could,
       * echoed back as the cast's `otherChooser`. Its `targetSpecs` /
       * `targetOptions` are then only the caster's own slots, and a spell
       * whose modes the opponent chooses has no `castModal`. */
      readonly otherChooser?: PlayerId;
      readonly card: ObjectId;
      readonly cardName: string;
      readonly targetSpecs: readonly TargetSpec[];
      readonly targetOptions: readonly (readonly TargetRef[])[];
      /** The card divides `total` among the targets of the group at target
       * slot `slot` — the cast's `division` says how (Magma Opus). With
       * `x`, the total is the X the cast chooses (Fire Covenant). */
      readonly divide?: {
        readonly total: number;
        readonly slot: number;
        readonly of?: string;
        readonly x?: true;
        /** A total read from X other than plain X — Meteor Shower's "X plus
         * 1", Shatterskull Smashing's "twice X if X is 6 or more" — at each
         * X from 0 (index X) to the offer's `xCost.maxX`: the cast with
         * `xValue` X divides `totalByX[X]` (rule 601.2d, after X is chosen
         * in 601.2b). `total` is the X = 0 one. */
        readonly totalByX?: readonly number[];
        /** The shares may add up to less than `total` (each still at least 1). */
        readonly upTo?: true;
      };
      /** A harmonize variant (rule 702.180a): the creature it taps, whose
       * power comes off the cost — the cast echoes it as `tap: [object]`.
       * Absent on the variant that taps none. */
      readonly harmonizeTap?: { readonly object: ObjectId; readonly cardName: string; readonly power: number };
      /** A sneak variant's unblocked attacker to return (rule 702.190a): one
       * offer per creature that could be, echoed back as `sneakReturn`. */
      readonly sneakReturn?: { readonly object: ObjectId; readonly cardName: string };
      /** A web-slinging variant's tapped creature to return (rule 702.188a):
       * one offer per creature that could be, echoed back as
       * `webSlingingReturn`. */
      readonly webSlingingReturn?: { readonly object: ObjectId; readonly cardName: string };
      /** An emerge variant's creature to sacrifice (rule 702.119a), or an
       * offering variant's permanent (702.48a): one offer per permanent that
       * could be, priced with its mana value (an offering's: its mana cost)
       * off and echoed back as the cast's `sacrifice` (the offer's `sacrifice`
       * choices are just it). A driver names it on a button of its own, never
       * a click on the card that sacrifices silently. */
      readonly emergeSacrifice?: { readonly object: ObjectId; readonly cardName: string; readonly manaValue: number };
      /** Set for a *targeted modal* spell (rule 700.2 — ROADMAP Phase 11 EG-2):
       * the driver picks `minModes..maxModes` of `modes` (each a text label +
       * its own target specs), then targets for the chosen modes, then echoes
       * `modes` + `targets` in the `cast-spell` action. `targetSpecs` /
       * `targetOptions` above are empty in this case. */
      readonly castModal?: {
        readonly minModes: number;
        readonly maxModes: number;
        readonly modes: readonly {
          readonly text: string;
          readonly targetSpecs: readonly TargetSpec[];
          /** Legal `TargetRef`s per slot of this mode, right now. A slot with an
           * empty list has no legal target — the mode can't be chosen. */
          readonly targetOptions: readonly (readonly TargetRef[])[];
          /** Spree (rule 702.172a): the additional cost this mode adds if
           * it's chosen, for labelling. */
          readonly cost?: string;
          /** Rule 700.2i: the pawprints this mode counts for. */
          readonly pawprints?: number;
        }[];
        /** "Choose up to N {P} worth of modes" (rule 700.2i): N. `modeSets`
         * lists what that allows, for labelling only. */
        readonly pawprintBudget?: number;
        /**
         * Spree (rule 702.172a): what the modes chosen cost depends on which
         * they are, so this lists every set of modes this variant can be
         * cast with right now — each payable with its modes' costs added,
         * and each of its modes with a legal target — ascending, smallest
         * sets first. The `modes` a cast sends must be one of them
         * (`fitModeSet`). Pawprints (rule 700.2i) likewise: every multiset of
         * modes with legal targets within the budget, the empty one first.
         * Absent for any other modal spell, where any `minModes..maxModes` of
         * the modes with legal targets will do.
         */
        readonly modeSets?: readonly (readonly number[])[];
        /** "You may choose the same mode more than once" (rule 700.2d): the
         * `modes` a cast sends may repeat an index, each copy taking its own
         * target slots (`CastModalSpec.repeatModes`). */
        readonly repeatModes?: true;
        /** "Choose X" (`CastModalSpec.modesX`, rule 601.2b): the cast's X is
         * the number of modes it sends — 0 to `maxModes`, the most X it can
         * pay for — so a driver asks no X of its own. */
        readonly modesX?: true;
      };
      /** Set when the spell's cost contains `{X}`. `maxX` is the largest value
       * of X this player could currently pay for (0 when only X=0 is
       * affordable). A driver must include `xValue` in the `cast-spell`
       * action; anything from 0 to `maxX` is legal — but where the cost also
       * depends on the number of targets (`targetCount` — Fireball's "{1}
       * more for each target beyond the first"), X and that number trade off:
       * `maxXByTargetCount[i]` is the largest X payable with `targetCount.min
       * + i` distinct targets, and `maxX` is the largest of them. See
       * `maxXForTargets` / `targetCountAtX`.
       *
       * A spell whose targets are tied to its X (rule 601.2b–c: X is chosen
       * first) narrows it the other way too. "Up to X target …" (Pest
       * Infestation) and "X target …" (Curse of the Swine) set
       * `minXByTargetCount` — the least X that many targets allow — beside
       * `maxXByTargetCount` (`minXForTargets`). A target filter that reads
       * X ("target creature with mana value X" — Stolen by the Fae) is
       * offered once per X with a legal set of targets, `minX` = `maxX` =
       * that X and `targetOptions` for it.
       *
       * A cast permission whose filter reads the spell's mana value (Glarb,
       * Calamity's Augur's "mana value 4 or greater" from the top of the
       * library — `via: "library-top"`) allows no X below the least one that
       * gets there: `minX` is that floor, and with `minXByTargetCount` no
       * count's entry is below it either (counts that can't reach it are
       * left off `targetCount`). */
      readonly xCost?: {
        readonly maxX: number;
        readonly minX?: number;
        /** See `XCostOffer.sacrifice`. */
        readonly sacrifice?: true;
        /** See `XCostOffer.removesCounters`. */
        readonly removesCounters?: true;
        /** X is how many cards the cast exiles from its controller's
         * graveyard, each making it cost less (Gorex, the Tombshell; Harvest
         * Pyre): the prompt asks how many to exile, not "X". */
        readonly exilesFromGraveyard?: true;
        /** X is "Casualty X"'s (`CasualtySpec` — Ob Nixilis, the Adversary),
         * nothing paid for it: the creature sacrificed, if any, is asked once
         * the spell is on the stack, of power X or greater. */
        readonly casualty?: true;
        /** X is a number chosen as an additional cost, nothing paid for it
         * (`CardDefinition.additionalCost.chooseNumber` — Liquid Fire). */
        readonly chosenNumber?: true;
        /** X is paid in life alone (`additionalCost.payLifeX` — Toxic Deluge),
         * so `maxX` is the life total: a bot tries X across its range
         * (`bot/candidates.ts`), not only at the top. */
        readonly paidInLife?: true;
        readonly maxXByTargetCount?: readonly number[];
        readonly minXByTargetCount?: readonly number[];
        /** See `XCostOffer.maxXUnreduced`. */
        readonly maxXUnreduced?: number;
        readonly reducingTargets?: readonly (ObjectId | PlayerId)[];
        /** See `XCostOffer.targetTaxes`. */
        readonly targetTaxes?: readonly { readonly object: ObjectId; readonly x: number }[];
        /** See `XCostOffer.payableX`. */
        readonly payableX?: number;
      };
      /** Set when what the spell costs depends on how many targets it has — a
       * "for each target" cost modification reaches it (Hinata,
       * Dawn-Crowned). The spell is affordable only with a number of
       * *distinct* targets (players and objects, each counted once however
       * many slots name it — bar a token stack, which is a target per slot
       * up to its size, `copies`) from `min` to `max`; a driver has to choose
       * targets inside that range (`fitTargetCount`), or the cast is
       * refused. The range is what X=0 affords; with an `{X}`, see
       * `xCost.maxXByTargetCount`. A group tied to X (Curse of the Swine)
       * sets it too, as its number of members: after another slot
       * (Spinning Wheel Kick) it counts from the group's (`from`), so read
       * it through `rangeTargetCount`. */
      readonly targetCount?: TargetCountRange;
      /** Set when the spell is affordable only with its "costs {N} less if
       * it targets …" reduction (`targetCostReduction`) and more than one
       * slot, or an optional one, could earn it: one of the cast's targets
       * must be among these, or the cast is refused (`fitCastTargets` keeps
       * one). An X spell says it in `xCost.reducingTargets` instead. A
       * player is one by id: the one a Curse enchants (Infectious Curse's
       * "spells you cast that target enchanted player cost {1} less"). */
      readonly reducingTargets?: readonly (ObjectId | PlayerId)[];
      /** How many of `reducingTargets` the cast must name, when one isn't
       * enough (two Spellwild Ouphes at once — rule 601.2f). */
      readonly reducingTargetsAtLeast?: number;
      /** Set when an opponent's Standard Bearer (`opponentsMustTarget`) has
       * the caster choose at least one Flagbearer on the battlefield if able
       * (rule 601.2c): the ones some slot offers — of a modal spell, some
       * slot of some mode. Whenever a slot of the modes chosen offers one,
       * the targets must name one of these, or the cast is refused
       * (`withRequiredTarget` fits a choice to it; `fitCastTargets` does). */
      readonly mustTargetOneOf?: readonly ObjectId[];
      /** Set when some offered target makes the spell cost more
       * (`targetedBySpellsCost`'s mana — Boreal Elemental): what each adds,
       * and the most generic mana the caster can add at the X this was
       * judged at. A target past that isn't offered at all; several that
       * pass alone can still be too dear together, and that cast is refused
       * (`targetsWithinTaxes`, which `fitCastTargets` reads). */
      readonly targetTaxes?: {
        readonly taxes: readonly { readonly object: ObjectId; readonly generic: number; readonly once?: readonly TargetTaxShare[] }[];
        readonly afford: number;
      };
      /** Set when the spell's additional cost collects evidence equal to the
       * total mana value of the permanents it targets (Urgent Necropsy —
       * `additionalCost.collectEvidenceTargetsManaValue`): each offered
       * permanent's mana value, and the total its caster's graveyard holds.
       * A target past it isn't offered; several too dear together are
       * refused (`targetsWithinTaxes` reads this beside `targetTaxes`). */
      readonly targetEvidence?: {
        readonly taxes: readonly { readonly object: ObjectId; readonly generic: number }[];
        readonly afford: number;
      };
      /** Present when this is an alternative-permission cast (not from the hand
       * for the printed cost — `"flashback"` / `"escape"` from the graveyard,
       * `"foretell"` from face-down exile). The driver must echo `via` back in
       * the `cast-spell` action. */
      readonly via?: CastVia;
      /** For `via: "graveyard-permission"`: the permission this variant is
       * cast under. A card castable under several (two grantors, or one
       * multi-typed card under Muldrotha) is enumerated once per permission.
       * The driver echoes it back. See {@link GraveyardGrant}. */
      readonly graveyardGrant?: GraveyardGrant;
      /** Set when `card` is a multi-face card — the face this action casts.
       * The driver echoes it back in the `cast-spell` action. */
      readonly face?: number;
      /** Present when casting this costs an additional sacrifice (rule 601.2f
       * — Harrow "sacrifice a land"): `choices` is every permanent that could
       * pay it. The driver picks one and echoes it as `sacrifice`. P8.
       * `maxX`, on a spell with {X}: the most X that is left to pay with each
       * of those given up that would have paid for some of it itself, less
       * than `xCost.maxX` (Reshape and a Treasure). See `castGiving`. */
      readonly sacrifice?: {
        readonly choices: readonly ObjectId[];
        readonly exile?: true;
        readonly unattach?: true;
        readonly maxX?: Readonly<Record<ObjectId, number>>;
      };
      /** A kickable spell (rule 702.33) is enumerated **twice**, once unkicked
       * and once with `kicked: true` and the kicker cost folded in — the same
       * "one entry per playable variant" shape `via` / `face` already use, so a
       * driver just shows both. `targetSpecs` are the kicked ones when set.
       * The driver echoes `kicked` back in the `cast-spell` action. P8. */
      readonly kicked?: boolean;
      /** The kicker cost this variant pays, for labelling. Set with `kicked`. */
      readonly kickerCost?: string;
      /** A multikicker spell (rule 702.33c) is enumerated once per number of
       * times its kicker is affordable, each with `kicked: true`, this count,
       * and `kickerCost` the cost paid that many times over. The driver
       * echoes it back as the action's `kickCount`. */
      readonly kickCount?: number;
      /** The keyword that optional cost goes by when it isn't kicker —
       * `"offspring"` (rule 702.175), `"gift"` (702.174: the variant that
       * promises the gift; to whom is asked once it's cast) — for
       * labelling — `"blight"` (701.68a: the variant that blights, with
       * `kickerCost` its N), `"behold"` (701.4a: the variant that beholds,
       * with `kickerCost` what — "a Dragon"), `"waterbend"` (701.67a: the
       * variant that waterbends, with `kickerCost` its `{N}`), `"bargain"`
       * (702.166a: the variant that sacrifices an artifact, enchantment or
       * token — which, asked once it's cast; `kickerCost` empty), `"offering"`
       * (702.48a: the variant that sacrifices the permanent `kickerCost` names,
       * and what comes off for it). */
      readonly kickerKeyword?: "offspring" | "gift" | "teamwork" | "blight" | "behold" | "waterbend" | "squad" | "collect-evidence" | "bargain" | "entwine" | "buyback" | "reveal" | "flash" | "additional cost" | "offering";
      /** A variant that pays these keyword costs beyond kicker: echoed back
       * as the action's `keywordCosts`; `keywordCostsText` for labelling. */
      readonly keywordCosts?: KeywordCostsPaid;
      readonly keywordCostsText?: string;
      /** Which emerge cost this variant pays, when it has more than one. */
      readonly emergeCost?: string;
      /** A variant that pays these permanents' optional life costs as well
       * (the Defilers' "you may pay 2 life", rule 601.2b) — echoed back as the
       * action's `optionalLife`; `optionalLifeText` for labelling ("paying 2
       * life for Defiler of Vigor"). */
      readonly optionalLife?: readonly ObjectId[];
      readonly optionalLifeText?: string;
      /** A variant cast for its evoke cost (rule 702.74) — echoed back as
       * the action's `evoke` and `evokeCost` (one offer per distinct evoke
       * cost: Mulldrifter under Ashling has {2}{U} and {4}). */
      readonly evoke?: true;
      readonly evokeCost?: string;
      /** A prototyped cast (rule 718) — echoed back as the action's
       * `prototype`; `prototypeCost` is the cost it pays, for labelling. */
      readonly prototype?: true;
      readonly prototypeCost?: string;
      /** An overloadable spell (rule 702.126) is enumerated **twice**, once
       * normal and once with `overload: true` — this variant's `targetSpecs`
       * is always `[]` (you can't choose targets for an overloaded spell).
       * The driver echoes `overload` back in the `cast-spell` action. */
      readonly overload?: boolean;
      /** The overload cost this variant pays (replaces the mana cost
       * entirely), for labelling. Set with `overload`. */
      readonly overloadCost?: string;
      /** `"cleave"` when this `overload` variant is a cleave (rule 702.148 —
       * `CardDefinition.overload.keyword`), whose `targetSpecs` are the
       * cleaved text's; `"awaken"` an awaken cast (rule 702.113), whose
       * `targetSpecs` add the land; for labelling. */
      readonly overloadKeyword?: "cleave" | "mutate" | "awaken" | "bestow";
      /** A conditional free-cast permission (`CardDefinition.freeCastIf`) is
       * enumerated **twice** when its condition is currently met — once
       * paying the printed cost, once free — the same "one entry per
       * playable variant" shape as `kicked`/`overload`. `targetSpecs` are
       * unchanged (only the cost differs). The driver echoes `free` back in
       * the `cast-spell` action. */
      readonly free?: boolean;
      /** Casting for `CardDefinition.alternativeCost` (Sephara) — a second
       * variant, like `free`, whose mana cost is replaced and which taps
       * creatures as part of the cost. The driver echoes it back. */
      readonly altCost?: boolean;
      /** Which alternative cost this `altCost` variant pays, past the first:
       * one the caster picks among (Demon of Fate's Design beside Jodah), or
       * another opponent to gain the life (Invigorate). Echoed back. */
      readonly altCostIndex?: number;
      /** The opponent this variant has gain the life — "you may have an
       * opponent gain 3 life" (Invigorate). Informational, for the label. */
      readonly altCostGainer?: PlayerId;
      /** An alternative cost's words, for the offer's label — the `altCost`
       * variant's "pay 1 life, exile a blue card from your hand" (Force of
       * Will) or an `evoke` variant's "exile a white card from your hand"
       * (Solitude). Informational: nothing echoes it back. */
      readonly altCostText?: string;
      /** The words for this way of casting it where its `via` alone doesn't
       * say: jump-start (a `"flashback"` cast), retrace's discard, a given
       * foretell cost. Informational, for the label. */
      readonly viaText?: string;
      /** The mana this way of casting it costs before anything raises or
       * lowers it (rule 601.2f): the mana cost, or the alternative cost this
       * offer is for (flashback, blitz, `{0}` for a free cast), with the
       * additional mana it has chosen (a kicker, a mana branch of a choice
       * of costs). Absent for a card with no mana cost to pay. For a label
       * that tells one way from another: nothing echoes it back. */
      readonly manaCost?: string;
      /** What the `altCost` variant may tap, and how many — see
       * {@link TapCostOffer}. */
      readonly tapCost?: TapCostOffer;
      /** Set on a `via: "escape"` variant: the escape cost exiles `count`
       * other cards from the caster's graveyard, and `choices` is every one
       * that could pay it, in graveyard order (oldest first). The driver
       * picks `count` of them and sends them as the action's `escapeExile`. */
      readonly escapeExile?: {
        readonly count: number;
        readonly choices: readonly ObjectId[];
      };
      /** Set on a variant of a card with delve (rule 702.66a): the cards in
       * the caster's graveyard it could exile (`choices`, oldest first), and
       * how many — at most `maxCards`, one per generic mana of the total
       * cost; at least `minCards`, the fewest that leave the rest payable
       * with mana. The driver sends its picks as the action's `delve`. */
      readonly delve?: {
        readonly choices: readonly ObjectId[];
        readonly minCards: number;
        readonly maxCards: number;
        /** How many of the last `choices` the cast's other costs would take
         * from the graveyard (escape's, Stitched Drake's own): one of them may be
         * delved where another pays in its place, never both. */
        readonly kept?: number;
        /** For a spell with `{X}` (delve pays X too, and `xCost.maxX`
         * counts it): `minCards` and `maxCards` at each X from 0 to
         * `xCost.maxX`, the driver reading the X it chose. */
        readonly byX?: readonly {
          readonly minCards: number;
          readonly maxCards: number;
          readonly generic?: number;
          readonly needed?: number;
        }[];
        /** With cards from both zones on offer (a March under Teval, `fromHand`
         * beside delve), counts don't settle it: the total cost's generic mana
         * and the least of it that must come off, for `delvePicksFit`. */
        readonly generic?: number;
        readonly needed?: number;
        /** A March's "you may exile any number of blue cards from your hand,
         * {2} less for each" (`additionalCost.exileFromHandReduces`): the first
         * `count` of `choices` are those cards in hand, each taking `each`
         * generic off; `maxCards` lets all of them go, past what lowers the
         * cost further (the rulings). */
        readonly fromHand?: { readonly count: number; readonly each: number };
      };
      /** One branch of a choice of additional costs (Bitter Triumph's
       * "discard a card or pay 3 life"). The card is enumerated once per
       * affordable branch, the way a kickable spell is enumerated kicked and
       * unkicked, so the choice is made by picking a variant rather than by
       * answering a decision mid-cast. `costOptionText` is that branch's
       * label, for the button. */
      readonly costOption?: number;
      readonly costOptionText?: string;
      /** A convokable spell (rule 702.51): every untapped creature the
       * player controls is a legal convoke payer. The driver builds a
       * `ConvokePayment[]` (which candidates, and what each pays) and echoes
       * it back as `convoke` in the `cast-spell` action; `[]` or omitted
       * pays the ordinary mana cost in full. `maxGeneric` is the cost's
       * generic amount — an upper bound on how many candidates can validly
       * all pay `"generic"` at once (a driver that doesn't want to reason
       * about colors can always pick any subset of candidates up to this
       * many and have every one pay `"generic"`; paying a specific color
       * instead needs no such cap beyond that color's own pip count, which
       * isn't echoed here — a driver that wants to pay colors reads them
       * off `PlayerView`). Simplest of all is to name the creatures and omit
       * `pays`: the engine then puts each where it helps most. */
      readonly convoke?: {
        readonly candidates: readonly ObjectId[];
        readonly maxGeneric: number;
        /**
         * A payment that is known to work: what `legalActions` itself found
         * as it decided this spell is castable at all (`Game.tapsThatPay`).
         *
         * This matters because a convoke-only-affordable spell is offered on
         * the strength of that payment, and it may pay *coloured* pips
         * with matching creatures, and leave a permanent out that is needed
         * for its mana. A driver that taps the same creatures but
         * has them all pay `"generic"` can therefore still fail to cover the
         * cost — which is correct rules behaviour, and used to crash the
         * fuzzer. A driver with no opinion should echo this back verbatim.
         * Empty when `manaAffordable`: nothing need convoke.
         */
        readonly proof: readonly ConvokePayment[];
        /** For a spell whose cost turns on how many targets it has (Strive,
         * `TargetCountRange`), a payment that works for each count on
         * offer: `proof` is for the dearest, and overpays the others (a
         * cast with too many creatures tapped is refused, rule 702.51a).
         * Keyed by distinct target count. */
        readonly proofByTargetCount?: Readonly<Record<number, readonly ConvokePayment[]>>;
        /** For a spell with delve as well (Hogaak, Arisen Necropolis — whose
         * "you can't spend mana to cast this spell" leaves the two to pay it
         * all) that mana alone can't pay: a payment that works with that many
         * cards delved (the delve offer's first ones), keyed by the count,
         * for each count that works — `[]` where delve and mana do it alone.
         * `proof` is for none delved. */
        readonly proofByDelve?: Readonly<Record<number, readonly ConvokePayment[]>>;
        /** For a modal spell whose modes add to its cost (spree, escalate): a
         * payment that works with each set of them on offer, `[]` where mana does
         * it alone, and the most that can help. Keyed by the modes in order,
         * "0,2". `proof` is for none that adds anything. */
        readonly byModes?: Readonly<Record<string, { readonly proof: readonly ConvokePayment[]; readonly maxCreatures: number }>>;
        /** Whether the spell can be paid for with mana alone. When it can't,
         * convoking isn't optional, and `proof` is a set that works. */
        readonly manaAffordable: boolean;
        /** Improvise (rule 702.126a), not convoke: the candidates are
         * artifacts, and each pays one generic mana. */
        readonly improvise?: true;
        /** Convoke **and** improvise (one printed, one granted — Inspiring
         * Statuary on a convoke spell): the candidates are creatures and
         * artifacts; a creature pays generic or one of its colours, an
         * artifact that isn't a creature only generic. */
        readonly alsoImprovise?: true;
        /** The most creatures that can help pay — every generic and
         * coloured pip in the cost, at the largest X offered (`xCost.maxX`)
         * when it has one. Each pays one; past that, a creature has nothing
         * left to pay. */
        readonly maxCreatures: number;
        /**
         * For a spell with `{X}` in its cost: `payments` is known to work
         * with X at `atX` (the offer's `xCost.maxX`), which may be
         * affordable only by convoking for X (Chord of Calling) — `proof`
         * is sized for X=0 and pays nothing towards X. Each unit less of X
         * is `genericPerX` fewer generic to pay (two for `{X}{X}`), so for a
         * smaller X drop that many generic entries per unit —
         * {@link convokeProofFor} does this. Absent when the cost has no
         * `{X}`, but for a spell that costs less for each permanent given up
         * (Rottenmouth Viper), where X is how many and `genericPerX` is
         * below zero: `payments` work at the fewest, `atX`, and each more
         * drops as many from the end.
         */
        readonly xProof?: {
          readonly atX: number;
          readonly genericPerX: number;
          readonly payments: readonly ConvokePayment[];
          /** The same for each number of distinct targets on offer, where the
           * cost turns on it too (Fireball under Inspiring Statuary): what is
           * above is for the dearest. */
          readonly byTargetCount?: Readonly<Record<number, { readonly atX: number; readonly payments: readonly ConvokePayment[] }>>;
        };
        /** How many tokens each compacted stack among `candidates` has —
         * a stack is named once per token convoking. Only stacks appear, so
         * this is absent on an ordinary board. */
        readonly copies?: Readonly<Record<ObjectId, number>>;
      };
      /** The variant's total cost has a waterbend part (rule 701.67a) —
       * what may tap for it. See {@link WaterbendOffer}. */
      readonly waterbend?: WaterbendOffer;
    }
  | {
      readonly kind: "activate-ability";
      /** How many Phyrexian pips its cost has that the player could pay
       * with 2 life each instead (rule 107.4f) — a driver may send
       * `phyrexianLife` up to this. Absent when there are none or the player
       * can't pay life. */
      readonly phyrexianPips?: number;
      /** Offered only by `Game.offersFor`: mana can't pay it, and life only by
       * going to 0 (rule 119.4), so this many must be named. Bots never see it. */
      readonly phyrexianLifeAtLeast?: number;
      readonly source: ObjectId;
      readonly abilityIndex: number;
      readonly cardName: string;
      readonly text: string;
      /** A variant naming the opponent who chooses some of its targets, as a
       * cast's (`ActivatedAbility.opponentChoosesTargets`): echoed back as
       * the action's `otherChooser`, its `targetSpecs` only the activator's
       * own slots. */
      readonly otherChooser?: PlayerId;
      readonly targetSpecs: readonly TargetSpec[];
      readonly targetOptions: readonly (readonly TargetRef[])[];
      /** A cast's `mustTargetOneOf`, for an activation (rule 602.2b): the
       * Flagbearers its slots offer, one of which its targets must name. */
      readonly mustTargetOneOf?: readonly ObjectId[];
      /** Present when the cost includes sacrificing a creature you control:
       * `choices` is every permanent that could be sacrificed to pay it. A
       * `"self"` sacrifice is implicit (no field) — the source is always used. */
      readonly sacrifice?: {
        readonly choices: readonly ObjectId[];
        readonly exile?: true;
        readonly unattach?: true;
        /** The one permanent a mana ability's `untapOthers` cost untaps
         * (Benthic Explorers), named on the action as a sacrifice is. */
        readonly untap?: true;
      };
      /** One branch of a choice of costs (`AbilityCost.options` — Bullseye,
       * Death Dealer's "Sacrifice an artifact or discard a nonland card"):
       * the ability is offered once per branch that can be paid, as a
       * cast's `costOption` is. Echoed back as the action's `costOption`;
       * `costOptionText` is the branch's label, for the button. */
      readonly costOption?: number;
      readonly costOptionText?: string;
      /** The graveyard card this variant exiles and pays the mana cost of
       * (`exileFromGraveyard.payItsManaCost` — Back from the Brink): one
       * offer per card whose cost can be paid, `manaCost` that cost as paid.
       * Echoed back as the action's `costCard`. */
      readonly costCard?: { readonly card: ObjectId; readonly cardName: string; readonly manaCost: string };
      /** Present when the cost taps other permanents ("Tap five untapped
       * Zombies you control") — see {@link TapCostOffer}. */
      readonly tapCost?: TapCostOffer;
      /** Present when the cost is a waterbend cost (rule 701.67a) — see
       * {@link WaterbendOffer}. */
      readonly waterbend?: WaterbendOffer;
      /** Present for a planeswalker loyalty ability — the loyalty counters it
       * adds (negative = removes), so a UI can label it "+1" / "−3"; `"-x"`
       * for a "−X" cost, whose X is the offer's `xCost` choice. Any
       * "additional [+1]" is folded in (Carth the Lion, rule 606.5): a [+1]
       * offers `2`. */
      readonly loyalty?: number | "-x";
      /** A modal ability's modes this offer chooses (rule 700.2b) — the
       * ability is offered once per choice, each with those modes' targets
       * as its `targetSpecs` and its `text` naming them. Echo it back as the
       * action's `modes`. */
      readonly modes?: readonly number[];
      /** Set when this is a mana ability (rule 605.1a), printed or granted —
       * Citanul Hierophants' "{T}: Add {G}" on every creature included, which
       * a lookup of the source's printed abilities can't see. */
      readonly manaAbility?: true;
      /** The mana this variant of an "any color" / "any combination" mana
       * ability would produce — see the `activate-ability` action's
       * `manaColors`. Such an ability is enumerated once per choice, so a
       * client can offer them as separate menu entries; absent for an ability
       * whose output is fixed. */
      readonly manaColors?: readonly ManaType[];
      /** "A player of your choice adds {C}" (Victory Chimes — `add-mana`'s
       * `playerOfChoice`): the player this offer gives the mana to. The
       * ability is offered once per player still in the game; echo it back
       * as the action's `manaFor`. */
      readonly manaFor?: PlayerId;
      /** Set on the one extra variant of "X mana in any combination of …"
       * offered when a live X has too many splits to list (the rest are all
       * of one type each): the player picks how many of each of `colors`,
       * `amount` in all, and activates with those picks as `manaColors`'
       * first `amount` entries — any picks after them (a triggered mana
       * ability's) as this variant has them. */
      readonly manaSplit?: ManaSplitOffer;
      /** Set when this is nothing but "{T}: Add [this one mana]" — no other
       * cost, no restriction, no rider (`plainTapMana`). Two offers of one
       * source with the same `plainMana` tap it for the same mana (a City of
       * Brass that's every basic land type: its "any color" and the
       * intrinsic "{T}: Add {W}", rule 305.6), so a menu may show one. */
      readonly plainMana?: ManaType;
      /** Set when the ability's cost contains `{X}` (ROADMAP Phase 11 EG-3).
       * `maxX` is the largest value of X this player could currently pay for
       * (0 when only X=0 is affordable). The driver must include `xValue` in
       * the `activate-ability` action; anything from `minX` (0 when absent)
       * to `maxX` is legal.
       *
       * An ability whose target filter reads X (Rydia, Summoner of Mist's
       * "target Saga card with mana value X") is enumerated once per X that
       * has a legal set of targets, with `minX` = `maxX` = that X and
       * `targetOptions` for it. */
      readonly xCost?: { readonly maxX: number; readonly minX?: number };
      /** The ability divides `total` among the targets of the group at target
       * slot `slot` — the activation's `division` says how (Skarrgan
       * Hellkite). */
      readonly divide?: {
        readonly total: number;
        readonly slot: number;
        readonly of?: string;
        readonly x?: true;
        /** The shares may add up to less than `total` (each still at least 1). */
        readonly upTo?: true;
      };
    }
  | {
      readonly kind: "declare-attackers";
      readonly eligible: readonly ObjectId[];
      /** The union of every attacker's legal defenders — each non-eliminated
       * opponent, plus every planeswalker those opponents control (a
       * planeswalker's id, not a player id). Enough to decide who can be
       * attacked *at all*; use `defendersFor` to build a real declaration. */
      readonly defenders: readonly (PlayerId | ObjectId)[];
      /**
       * Legal defenders **per attacker**, keyed by attacker id.
       *
       * Not every eligible attacker may be sent at every defender: a goaded
       * creature has to attack a player other than its goader when it can
       * (rules 701.15b, 508.1d). `defenders` alone can't say that, and a caller that
       * picks from it uniformly — the fuzzer, or a UI letting you drag an
       * attacker onto any player — builds declarations `dispatch` rejects.
       */
      readonly defendersFor: Readonly<
        Record<ObjectId, readonly (PlayerId | ObjectId)[]>
      >;
      /**
       * The eligible attackers that must attack if able (rule 508.1d —
       * "attacks each combat if able", goad, encore). A declaration has to
       * include every one of them, each at one of its `defendersFor`; which
       * one is the player's choice. `combat/attacking.ts` checks it.
       */
      readonly mustAttack: readonly ObjectId[];
      /**
       * Creatures that must attack if able only when one of `when` is declared
       * attacking (`attacksIfAttacks` — Viashino Bey, rule 508.1d):
       * `attackingViolations` asks once the declaration is known. Only ones it
       * would cost nothing to send. Absent when there are none.
       */
      readonly attackIf?: readonly { readonly attacker: ObjectId; readonly when: readonly ObjectId[] }[];
      /**
       * What attacking costs (rule 508.1h — Ghostly Prison, Propaganda):
       * `perCreature` is the generic mana each creature attacking that defender
       * costs, for every taxed defender, a player or a planeswalker (Baird);
       * `budget` is how much of it
       * the attacker can surely pay — the generic mana their sources make
       * without any creature that would tap to attack. Within the budget a
       * declaration is always payable; past it the engine checks exactly.
       * `lifePerCreature` is the same in life (Sivitri), for a defender that
       * costs any, and `lifeBudget` the life the attacker can pay: their life
       * total, or 0 when they can't pay life at all (rule 119.4b). Paying all
       * of it is legal (119.4); `withinAttackTax` stops one short.
       * `tokens` is each compacted token stack's size among `eligible`, since
       * an entry without a `count` sends all of it. `perAttacker` is what a
       * creature costs on its own, on top of its defender's rate (Brainwash,
       * Nils — `StaticAbility.combatTax`): per attacker, per defender, only
       * the pairs that cost something, permanents included (Exalted Dragon).
       * `phyrexianPerCreature` is the Phyrexian mana a creature attacking
       * that defender costs as well, as symbols (Norn's Annex's "{W/P}"):
       * each pip that colour's mana or 2 life (rule 107.4f), the
       * declaration's `phyrexianLife` saying how many go in life; a driver
       * that doesn't choose counts each as 2 life against `lifeBudget`,
       * which is then present, and mana pays what it can.
       * Absent when nothing is taxed.
       */
      readonly attackTax?: {
        readonly perCreature: Readonly<Record<string, number>>;
        readonly phyrexianPerCreature?: Readonly<Record<string, string>>;
        readonly perAttacker?: Readonly<Record<ObjectId, Readonly<Record<string, AttackCost>>>>;
        readonly budget: number;
        readonly lifePerCreature?: Readonly<Record<string, number>>;
        readonly lifeBudget?: number;
        readonly tokens?: Readonly<Record<ObjectId, number>>;
      };
      /**
       * The eligible attackers that can lead a band (rule 702.22c): each with
       * banding, or with a "bands with other [quality]" (its qualities as
       * filters). A band needs one of them; `combat/banding.ts` says which
       * other attackers may join. Absent when none can.
       */
      readonly banding?: Readonly<Record<ObjectId, { readonly banding: boolean; readonly bandsWithOther: readonly CardFilter[] }>>;
      /**
       * Restrictions keyed to the other attackers (`combat/company.ts`):
       * `limits` for each eligible creature with one, `tokens` the size of
       * each stack among `eligible`, `required` every eligible creature with a
       * requirement to attack. With these in play `mustAttack` holds only the
       * ones in every declaration obeying the most requirements (rule 508.1d),
       * and `attackCompanyViolations` checks the rest. `eligible` leaves out
       * a creature with no group it could attack in. `caps`: how many may
       * attack at all, or attack one defender (`combat/limits.ts`), which also
       * make this present. Absent when no creature has one and nothing limits
       * attacks.
       */
      readonly company?: {
        readonly limits: Readonly<Record<ObjectId, CombatCompany>>;
        readonly tokens: Readonly<Record<ObjectId, number>>;
        readonly required: readonly ObjectId[];
        readonly caps?: AttackCaps;
        /** Rule 508.1d: creatures whose requirement aims them at capped
         * defenders with too few seats for them all (a goaded creature and a
         * full Crawlspace), and those defenders. Each may go elsewhere (in
         * `defendersFor`), but as many as `aimedSeats` tokens must be seated. */
        readonly aimed?: Readonly<Record<ObjectId, readonly string[]>>;
        readonly aimedSeats?: number;
        /** Rule 508.1d: "must attack [you or a planeswalker you control]
         * with at least one creature each combat if able" (Seeker of
         * Slaanesh, Trove of Temptation) — each one requirement, obeyed by
         * any of `members` attacking one of `defenders` (anything it may,
         * absent). They make `company` present; `attackCompanyViolations`
         * counts them with `required`'s. */
        readonly groups?: readonly {
          readonly members: readonly ObjectId[];
          readonly defenders?: readonly (PlayerId | ObjectId)[];
        }[];
      };
    }
  | {
      readonly kind: "declare-blockers";
      readonly eligible: readonly {
        readonly blocker: ObjectId;
        readonly canBlock: readonly ObjectId[];
        /** How many creatures this entry is: a compacted token stack, woken
         * up into that many on declaration. It blocks as every token in it
         * unless a declaration's `count` sends fewer. Absent for an ordinary
         * one-creature permanent. */
        readonly copies?: number;
        /** How many attackers it may block at once, when more than one ("can
         * block an additional creature", `blockAdditional`; rule 509.1a):
         * name it once per attacker, each a different one. "Any number" is
         * every attacker it can block. Absent: one. */
        readonly maxBlocks?: number;
      }[];
      /** Attackers with menace — or any other "can't be blocked except by
       * two or more creatures": block them with 0 or 2+ creatures, never 1. */
      readonly menaceAttackers: readonly ObjectId[];
      /** Those of `menaceAttackers` that need **more** than two ("can't be
       * blocked except by three or more creatures" — Pathrazer of Ulamog,
       * `blockedByAtLeast`), with how many: 0 or that many. Absent when
       * there are none. */
      readonly minBlockers?: Readonly<Record<ObjectId, number>>;
      /** Attackers that "can't be blocked unless all creatures defending
       * player controls block" them (Tromokratis): blocked by every
       * creature of this defender's, or by none. Only ones each of them can
       * block are listed — otherwise none of them can. Absent when there are
       * none. */
      readonly blockedByAll?: readonly ObjectId[];
      /** Attackers that "can't be blocked by more than one creature"
       * (Challenger Troll — rule 509.1b): 0 or 1 creature on each. One
       * that must also be blocked (Lure) is listed under
       * `mustBeBlockedIfAble` instead of `mustBlock`: only one creature can
       * obey, so it's blocked by one if one can (509.1c). Absent when there
       * are none. */
      readonly singleBlockerAttackers?: readonly ObjectId[];
      /** Attacking token stacks among the attackers, and how many tokens
       * each is: it attacks as one object, and each creature blocking it
       * blocks a token of its own unless a declaration's `attackerMember`
       * puts several on one. Absent when there are none. */
      readonly attackerTokens?: Readonly<Record<ObjectId, number>>;
      /** Restrictions keyed to the other blockers (`combat/company.ts`): how
       * many others each eligible creature with one needs beside it,
       * `blockCompanyViolations` checking them. `eligible` leaves out a creature
       * with no group it could block in. Absent when no creature has one. */
      readonly blockCompany?: Readonly<Record<ObjectId, number>>;
      /** "Can't block unless a creature with greater power also blocks"
       * (Okk): for each eligible creature with it, the eligible creatures
       * with greater power, one of which must block beside it
       * (`blockCompanyViolations`). It's in `blockCompany` too, needing one
       * other. Absent when none has it. */
      readonly blockJoinedBy?: Readonly<Record<ObjectId, readonly ObjectId[]>>;
      /** How many creatures this player may declare as blockers at most
       * (`combat/limits.ts`, rule 509.1b), `tooManyBlockers` checking it. An
       * attacker that needs more than this to be blocked is in no `canBlock`.
       * Requirements obey it first (509.1c). Absent with no limit. */
      readonly blockMost?: number;
      /** What blocking costs (rule 509.1d — Hipparion, Awesome Presence, War
       * Cadence), `blockTaxTotal` adding it up for a declaration: the rates,
       * with `budget` the generic mana this player can surely pay and
       * `lifeBudget` the life they can (rule 119.4b). A creature that would
       * cost something to block isn't obliged to by a requirement (509.1c).
       * Absent when no block is taxed. */
      readonly blockTax?: BlockTaxRates & { readonly budget: number; readonly lifeBudget: number };
      /** Attackers that must be blocked (Lure — rule 509.1c): as many of this
       * defender's creatures as can be must block one of these. With no menace
       * among them, that's every creature able to block one; one with menace
       * forces blocks only in pairs. `combat/blocking.ts`'s `lurePlan` works
       * out how many. */
      readonly mustBlock: readonly ObjectId[];
      /** Attackers that must be blocked **if able** (Anzrag, the
       * Quake-Mole): each has to be blocked by at least one creature (two,
       * with menace) whenever this defender's creatures not needed for
       * `mustBlock` can manage it — `combat/blocking.ts`'s `ifAblePlan`
       * works out how many of them can be at once. Absent when there are
       * none. */
      readonly mustBeBlockedIfAble?: readonly ObjectId[];
      /** Those of `mustBeBlockedIfAble` that only certain creatures can obey
       * (Slayer's Cleaver's "by an Eldrazi"): the attacker, and which of this
       * defender's it needs among its blockers. Absent when there are none. */
      readonly mustBeBlockedByOneOf?: Readonly<Record<ObjectId, readonly ObjectId[]>>;
      /** An attacker under two or more different such filters: each its own
       * requirement (rule 509.1c), which of this defender's obey each. Absent
       * where one list says it all. */
      readonly mustBeBlockedByEach?: Readonly<Record<ObjectId, readonly (readonly ObjectId[])[]>>;
      /** Those of `mustBeBlockedIfAble` that "must be blocked by exactly one
       * creature if able" (Nacatl War-Pride): two on it obey it no more than
       * none. Absent when there are none. */
      readonly mustBeBlockedByExactlyOne?: readonly ObjectId[];
      /** Those of `mustBeBlockedIfAble` under "must be blocked by N or more
       * creatures if able" (Gorm the Great's 2): each requirement on it no
       * filter narrows, as the fewest blockers that obey it — 1 for a plain
       * "must be blocked if able" beside it — each its own (rule 509.1c).
       * Its `mustBeBlockedByOneOf`/`ByEach` requirements are beside these.
       * Absent when there are none. */
      readonly mustBeBlockedByAtLeast?: Readonly<Record<ObjectId, readonly number[]>>;
      /** Creatures of this defender's that have to block if able — any
       * attacker, or `attacker` (provoke, rule 702.39a) — from the
       * `block-if-able` effect (`GameState.blockRequirements`). Only the
       * ones still able to: a requirement on a creature that can't block,
       * or can't block that attacker, is left out. `combat/blocking.ts`
       * weighs them against the rest (rule 509.1c). Absent when there are
       * none. */
      readonly blockRequirements?: readonly { readonly blocker: ObjectId; readonly attacker?: ObjectId }[];
    }
  | {
      /** A blocked attacker's controller assigns its combat damage (rule
       * 510.1c — ROADMAP Phase 11 EG-4a). Answer with one amount per blocker
       * in `blockers` order; `power − sum` (0 unless `trample`) tramples over
       * to the defender. `lethal[i]` is lethal damage to `blockers[i]`: any
       * division is legal, but every blocker needs its lethal before any
       * damage tramples over (702.19b). `indestructible[i]` says lethal damage
       * won't destroy it. */
      readonly kind: "assign-combat-damage";
      readonly attacker: ObjectId;
      readonly blockers: readonly ObjectId[];
      /** How much combat damage the attacker assigns: its power, or its
       * toughness under a `combatDamageByToughness` static (Doran, the
       * Siege Tower). */
      readonly power: number;
      readonly lethal: readonly number[];
      readonly trample: boolean;
      readonly indestructible: readonly boolean[];
      /** How many attackers still to assign after this one are in the same
       * situation — the same attacker and power, the same blockers by name
       * in order with the same lethal and indestructible, trample alike — so
       * the action's `forAll` gives them this split too. */
      readonly alike?: number;
      /** A blocker dividing its damage among the band it blocks (510.1d,
       * 702.22h): `attacker` is the blocker, `blockers` the attackers. */
      readonly blocking?: true;
      /** The player answering doesn't control the creature (banding — rules
       * 702.22j-k), so their interest is its damage killing as little as it
       * can (`combat/banding.ts`'s `opposedAssignment`). */
      readonly forOpponent?: true;
      /** The answer may instead be `asThoughUnblocked`: all the attacker's
       * combat damage to `defender`, what it's attacking (Thorn Elemental). */
      readonly mayUnblocked?: true;
      /** What the attacker is attacking — a player, or a planeswalker or
       * battle's id — with `mayUnblocked`. */
      readonly defender?: PlayerId | ObjectId;
      /** The whole question: divide the attacker's combat damage among this
       * player — the defending player — and their creatures (Butcher Orgg)?
       * Yes is the action's `divide`; `blockers` is empty. */
      readonly mayDivide?: PlayerId;
      /** That division: `blockers` is every creature this player — the
       * defending player — controls, and `power − sum` goes to them; any
       * division is legal. */
      readonly dividing?: PlayerId;
      /** Trample over planeswalkers (rule 702.19c): the attacker — blocked or
       * not, so `blockers` may be empty — attacks this planeswalker, and
       * the answer has one amount more, last: what goes to its controller,
       * only past lethal on every blocker and `loyaltyLeft` on it. `power`
       * less all the amounts goes to the planeswalker. */
      readonly overPlaneswalker?: OverPlaneswalker;
    }
  | {
      readonly kind: "discard";
      readonly count: number;
      /** "…unless they discard a land card": any one of these alone is an
       * answer too (Compulsive Research). */
      readonly orOneOf?: readonly ObjectId[];
      /** The kind of card `orOneOf` names ("land", "artifact"), when it's one
       * card type — for the prompt. */
      readonly orOneKind?: string;
      /** "Discard any number of cards": any number up to `count`, none
       * included (Neheb, Dreadhorde Champion). */
      readonly upTo?: true;
      readonly from: readonly ObjectId[];
      /** "Discard three cards with different names" (Ormos, Archive
       * Keeper): each card's name, in `from`'s order — no two cards
       * discarded may share one. */
      readonly differentNames?: readonly string[];
      /** "Discard two nonland cards with the same name" (Sphinx of the
       * Chimes): each card's name, in `from`'s order — every card discarded
       * must have the same one (each in `from` has enough namesakes). */
      readonly sameNames?: readonly string[];
    }
  | {
      readonly kind: "choose-from-zone";
      /** Candidates, already revealed to this player. */
      readonly ids: readonly ObjectId[];
      /** The subset of `ids` that may actually be chosen (equal to `ids`
       * when the effect doesn't restrict the choice). */
      readonly eligible: readonly ObjectId[];
      readonly min: number;
      readonly max: number;
      /** Where the chosen cards go — what a client tells the chooser.
       * `"library-top"` puts them back in the order chosen, the first chosen
       * on top (Ponder, Brainstorm); `"library-bottom"` on the bottom in the
       * order chosen, the first chosen highest and the last on the very
       * bottom (Valakut Awakening). `"exile"` exiles them face up — a cost's
       * "exile two cards from your graveyard" (Varina, Lich Queen), or
       * imprint's "exile a card from your hand" (Chrome Mox). `"behold"`
       * moves nothing (rule 701.4a): a card chosen from the hand is
       * revealed, a permanent chosen stays where it is. */
      readonly destination:
        | "battlefield"
        | "hand"
        | "exile"
        | "exile-playable"
        | "exile-face-down"
        | "manifest"
        | "cloak"
        | "library-top"
        | "library-bottom"
        | "graveyard"
        | "behold"
        /** The chosen cards are revealed and stay in the hand (the Scents'
         * "reveal any number of green cards in your hand"). */
        | "reveal"
        /** `forPlayer` discards the chosen cards from their hand (Duress). */
        | "discard"
        /** The chosen cards stay where they are, for what follows — a
         * search's find cast from the library (Knowledge Exploitation). */
        | "stay";
      /** What the choice is for, when `destination` can't say it — a
       * `choose-among-targets`' "Choose one: it goes to Alice's hand, the
       * other onto the battlefield". A client shows it instead. */
      readonly prompt?: string;
      /** What each answer does, in words for its buttons: `take` for the
       * cards picked, `decline` for none — an "instead" beside an exile, which
       * applies first (rule 616.1, `graveyardInstead.ordered`). */
      readonly answerLabels?: { readonly take: string; readonly decline: string };
      /** Cards that go with the chosen ones whatever is picked: the
       * graveyard's matches of a search for "all cards with that name"
       * (rule 701.23b — Cranial Extraction). */
      readonly alsoTaken?: readonly ObjectId[];
      /** A behold (rule 701.4a): `ids` are cards in the chooser's hand and
       * permanents they control at once — "reveal a card from your hand or
       * choose a permanent you control". `destination` is `"behold"`, or
       * `"exile"` for "behold an Elf and exile it" (the Champions). */
      readonly behold?: true;
      /** Before turn 1 (rule 103.6a): the cards in the chooser's opening hand
       * that may begin the game on the battlefield (the Leylines), or, with
       * `destination` `"reveal"`, that may be revealed from it (the
       * Chancellors, rule 103.6b), or the chooser's companion to reveal from
       * outside the game (rule 103.2b). */
      readonly openingHand?: true;
      /** The cards picked are shown for another player to choose among — a
       * `discard-chosen`'s `reveals` (Blackmail) — so a bot shows its worst. */
      readonly revealForChoice?: true;
      /** The cards picked are the ones at stake (`look-and-choose`'s
       * `givesUp` — Sylvan Library), so a bot picks its worst. */
      readonly givesUp?: true;
      /** A split tutor (Cultivate): only the first chosen card goes to
       * `destination`, the rest elsewhere. */
      readonly split?: true;
      /** Where a split's other cards go, for the prompt to say ("the first
       * you pick goes onto the battlefield, the rest into your hand"). */
      readonly rest?: "hand" | "battlefield";
      /** Only an **order** is being asked (rule 401.4 — "the rest on the
       * bottom of your library in any order", a scry's kept cards): every
       * card in `ids` is picked (`min` = `max` = all of them), and the order
       * they're picked in is where each goes, per `destination`. */
      readonly order?: true;
      /** A search's library is shuffled right after this choice, so where a
       * chosen card goes on it means nothing (Threats Undetected's "shuffle
       * the chosen cards into your library"): no order to show. */
      readonly shuffledIn?: true;
      /** `ids` are a library search's finds (rule 701.23), and that library
       * is shuffled afterwards: the order they're listed in means nothing, so
       * a client may sort them and show identical cards as one. A look at the
       * top of a library has no such flag: there the order is information. */
      readonly search?: true;
      /** The picks enter the battlefield tapped (Rampant Growth). */
      readonly tapped?: true;
      /** Where the cards not picked go, where they move at all (Genesis
       * Ultimatum's "the rest into your hand", Forbidden Alchemy's graveyard). */
      readonly leftover?: "hand" | "graveyard" | "bottom-random" | "bottom-any-order" | "exile";
      /** The spell or ability this choice pays a cost of (Force of Will's
       * "exile a blue card from your hand"). */
      readonly forCostOf?: ObjectId;
      /** A rule the chosen cards must obey as a set (Myriad Landscape's
       * "that share a land type"): `fitsTogether` says whether a pick does. */
      readonly together?: ZoneChoiceTogether;
      /** The player the chosen cards go to, when it isn't the chooser —
       * an opponent picking the card for your hand (Tasigur, the Golden
       * Fang). */
      readonly forPlayer?: PlayerId;
    }
  | {
      readonly kind: "mulligan";
      /** Mulligans already taken; this decision would be number `count + 1`. */
      readonly count: number;
      /** Present when the hand may only be kept: one more mulligan would
       * leave nothing to keep (rule 103.5). */
      readonly mustKeep?: true;
      /** Hands this player has replaced some other way while deciding
       * (`MulliganHandState.redraws`), when any. */
      readonly redraws?: number;
    }
  | {
      /** A card in the hand whose "any time you could mulligan" ability may
       * be used now (rule 103.5b). */
      readonly kind: "mulligan-hand-ability";
      readonly card: ObjectId;
    }
  | {
      readonly kind: "put-on-bottom";
      readonly count: number;
      readonly from: readonly ObjectId[];
    }
  | {
      readonly kind: "commander-replacement";
      readonly commander: ObjectId;
      /** Where the commander stays if the offer is declined — the graveyard
       * or exile it's already in (rule 903.9a) — or goes: the hand or library
       * it hasn't been put into yet (903.9b). */
      readonly intendedZone: "graveyard" | "exile" | "hand" | "library";
      /** The commander is in the command zone now, and something is putting
       * it into a hand or library from there (Command Beacon, Campfire):
       * accepting the offer leaves it where it is (rule 903.9b). */
      readonly fromCommandZone?: true;
    }
  | {
      /** A shock land is about to enter — pay `life`, or it enters tapped?
       * `anyway`: how it enters either way (`AwaitingDecision`'s). */
      readonly kind: "pay-life-for-untapped";
      readonly source: ObjectId;
      readonly life: number;
      readonly anyway?: "tapped" | "untapped";
    }
  | {
      /** A card with miracle was just drawn as its owner's first this turn —
       * reveal it to cast it for `cost`? (rule 702.94a; "{B} or {B}{B}" for a
       * card whose faces have their own, `miracleByFace`) With `by`, the
       * first card drawn this turn, revealed for that permanent's ability
       * (God-Eternal Kefnet), and no `cost`. */
      readonly kind: "miracle-reveal";
      readonly source: ObjectId;
      readonly cost?: string;
      readonly by?: ObjectId;
    }
  | {
      /** A reveal land is about to enter — reveal one of `options` from hand
       * to have it enter untapped, or nothing to have it enter tapped. */
      readonly kind: "reveal-for-untapped";
      readonly source: ObjectId;
      readonly options: readonly ObjectId[];
    }
  | {
      readonly kind: "choose-copy";
      readonly source: ObjectId;
      /** Permanents this Clone may copy; `null` (copy nothing) is also legal. */
      readonly options: readonly ObjectId[];
      /** Asked as a copy of this card, what it chose first (`AwaitingDecision`'s). */
      readonly as?: string;
    }
  | {
      /** The Aura `source` is entering without being cast: choose one of
       * `options`, the permanents it could enchant, for it to enter
       * attached to. */
      readonly kind: "choose-enchant";
      readonly source: ObjectId;
      readonly options: readonly ObjectId[];
      /** The players it could enchant instead — an "Enchant player" Aura
       * (a Curse). Absent when none. */
      readonly players?: readonly PlayerId[];
    }
  | {
      /** The legend rule: keep one of `options` — legendary permanents you
       * control named `name`, the one you've controlled longest first. */
      readonly kind: "legend-rule";
      readonly name: string;
      readonly options: readonly ObjectId[];
    }
  | {
      /** Order your simultaneous triggers (rule 603.3b): answer with every
       * index of `triggers` once, the one to resolve first first.
       * `triggers` is listed in the engine's own order. */
      readonly kind: "order-triggers";
      readonly triggers: readonly TriggerOrderEntry[];
      /** Why a player who's asked only when it matters is asked now. */
      readonly why?: string;
    }
  | {
      readonly kind: "choose-creature-type";
      readonly source: ObjectId;
      readonly options: readonly string[];
      /** `options` is the full creature-type catalog (a search picker), not a
       * short fixed menu (buttons). See `AwaitingDecision`. */
      readonly catalog: boolean;
      /** What the choice is, in words (tribute's), when set. */
      readonly prompt?: string;
      /** The hand looked at for this choice (Arachne, Psionic Weaver), shown
       * beside the options: `AwaitingDecision`'s, for the chooser alone. */
      readonly looked?: readonly ObjectId[];
      /** A resolving spell's or ability's choice (a `choose-value` colour or
       * card type, Tideshaper Mystic's land type): what it does next hangs on
       * the answer, so a bot searches the options. */
      readonly resolving?: true;
      /** The same for a catalog's word (Distant Melody's creature type): a bot
       * searches the `suggested` ones alone. */
      readonly resolvingType?: true;
      /** Riot's "+1/+1 counter or haste", or unleash's counter, as `source`
       * is about to enter (rules 702.136a, 702.98a). Which answer is right
       * is the board's to say (haste is an attack this turn; an unleashed
       * creature can't block), so a bot searches the two as it does a
       * resolving choice's. `"word"` is the permanent's own short menu, asked
       * the same way (`CardDefinition.chooseOnEnter`: Ashling's Prerogative's
       * "odd or even", a colour, a Siege's two names), and searched for the
       * same reason while it is short. */
      readonly entersWith?: "riot" | "unleash" | "word";
      /**
       * The creature types most represented among the chooser's own cards
       * (hand, library, graveyard, command zone) and everything on the
       * battlefield, most common first. Empty for a non-catalog menu.
       *
       * Only ever computed here, in `legalActions` for the deciding player:
       * it reads their library, so putting it on shared game state would
       * tell opponents what's in their deck.
       */
      readonly suggested: readonly string[];
    }
  | {
      /** Choose a card name (rule 201.4) — see `AwaitingDecision`. */
      readonly kind: "choose-card-name";
      readonly source: ObjectId;
      /** Every name that may be chosen, alphabetical: the whole catalogue
       * `filter` allows (a search picker), or a few revealed cards' names. */
      readonly options: readonly string[];
      /** "A nonland card name" — what may be named, in words. */
      readonly label: string;
      /** The names to offer first, best first (`suggestedCardNames`): what
       * the choice is aimed at, the cards just looked at leading. Computed
       * only here, for the chooser — it reads their hand and library. */
      readonly suggested: readonly string[];
      /** The cards looked at for this choice (Sorcerous Spyglass), which the
       * chooser can see in their view. */
      readonly looked?: readonly ObjectId[];
    }
  | {
      /** Separate objects into two piles (rule 700.3) — see
       * `AwaitingDecision`'s `separate-piles`. */
      readonly kind: "separate-piles";
      readonly source: ObjectId;
      readonly objects: readonly ObjectId[];
      /** Who will choose a pile. */
      readonly chooser: PlayerId;
      /** `chooser` only stands in: you'll name the opponent once the piles
       * are made. */
      readonly anOpponentChooses?: true;
      /** Pile 0 is face down, pile 1 face up; `"both"`, both face down
       * (Phyrexian Portal). */
      readonly faceDown?: true | "both";
      /** How many piles to make: two when absent, three for Whims of the
       * Fates. */
      readonly pileCount?: number;
      /** Nobody chooses: one pile is picked at random (Whims of the Fates). */
      readonly atRandom?: true;
      /** What happens to the chosen pile and to the other. */
      readonly fates: { readonly chosen: PileFateWord; readonly rest?: PileFateWord };
      /** How much each object is worth to its controller or owner, by the
       * engine's rough measure (mana value, a land 1.5): for a bot weighing
       * splits. */
      readonly worth: Readonly<Record<ObjectId, number>>;
      /** Who controls (a permanent) or owns (a card) each object. */
      readonly whose: Readonly<Record<ObjectId, PlayerId>>;
    }
  | {
      /** Choose a number as a spell or ability resolves — see
       * `AwaitingDecision`'s `choose-number`. */
      readonly kind: "choose-number";
      readonly source: ObjectId;
      readonly min: number;
      /** Absent: no upper bound ("choose a number"). */
      readonly max?: number;
      readonly prompt?: string;
      /** Numbers in the range that may not be chosen (The Toymaker's Trap's
       * ones already chosen). */
      readonly except?: readonly number[];
    }
  | {
      /** Which replacement or prevention effect applies first — see
       * `AwaitingDecision`'s `replacement-order`. */
      readonly kind: "replacement-order";
      readonly event: string;
      readonly options: readonly ReplacementOrderOption[];
      /** The option the engine would take itself. */
      readonly best: number;
    }
  | {
      /** Choose one of two piles — see `AwaitingDecision`'s `choose-pile`. */
      readonly kind: "choose-pile";
      readonly source: ObjectId;
      readonly piles: readonly (readonly ObjectId[])[];
      readonly separator: PlayerId;
      /** Pile 0 is face down; `piles[0]` is then the chooser's to see only
       * when they looked at the cards. `"both"`: every pile is (Phyrexian
       * Portal). */
      readonly faceDown?: true | "both";
      readonly fates: { readonly chosen: PileFateWord; readonly rest?: PileFateWord };
      /** As `separate-piles`' — a face-down card the chooser can't see is
       * left out. */
      readonly worth: Readonly<Record<ObjectId, number>>;
      /** Who controls (a permanent) or owns (a card) each object. */
      readonly whose: Readonly<Record<ObjectId, PlayerId>>;
    }
  | {
      /** Choose one permanent or player as an effect resolves — see
       * `AwaitingDecision`'s `choose-permanent-or-player`. */
      readonly kind: "choose-permanent-or-player";
      readonly source: ObjectId;
      readonly eligible: readonly TargetRef[];
      readonly prompt: string;
      /** Whether what's done to the one chosen helps or harms it (the
       * `then`'s slot 0, `target-polarity.ts`), for a bot's ranking. */
      readonly polarity: "harm" | "help" | "take" | "either";
    }
  | {
      /** Put a sticker on `object` — see `AwaitingDecision`'s `put-sticker`.
       * `stickers` are those to choose among (the one already chosen, when
       * only its place is asked), each with its ticket cost (`free`: those up
       * to that cost are put without paying it); `names[i][p]` is the
       * object's name with sticker `i` after `p` of its words — for a name
       * sticker; one entry when someone else will place it, or there's only
       * one place, and for any other kind the name as it is. `optional`: none
       * is an answer. `fill` is the place a blank line in its name waits for
       * words (rule 123.6a), else 0. `tickets` is what the putter has. */
      readonly kind: "put-sticker";
      readonly source: ObjectId;
      readonly object: ObjectId;
      readonly stage: "choose" | "place";
      readonly stickers: readonly StickerOption[];
      readonly names: readonly (readonly string[])[];
      readonly optional: boolean;
      readonly fill: number;
      readonly tickets: number;
      readonly free?: number;
      /** What the card counts on the sticker, if anything ("that sticker"). */
      readonly count?: StickerCount;
    }
  | {
      readonly kind: "choose-modes";
      readonly source: ObjectId;
      readonly minModes: number;
      readonly maxModes: number;
      /** No mode at all is also an answer ("you may choose two" — Shadrix
       * Silverquill): zero, or `minModes` to `maxModes`. */
      readonly orNone?: true;
      /** The player the question is about, when there is one per player
       * (myriad's "for each opponent … you may"): a driver shows it beside
       * the prompt. See the `may` effect's `aboutThatPlayer`. */
      readonly about?: PlayerId;
      /** The words of the ability (or spell) asking, where the question alone
       * doesn't say what answering does: a "may" asked as yes or no, and a
       * punisher's "unless" — The Tabernacle at Pendrell Vale's granted
       * "destroy this creature unless you pay {1}" asks only "Pay {1}",
       * Esper Sentinel's opponent isn't told that declining draws its
       * controller a card. A driver shows it beside the question. Absent
       * where there are no words to give (a delayed or reflexive trigger). */
      readonly context?: string;
      /** See `phyrexianPips` on `cast-spell`: of the decision's own cost. */
      readonly phyrexianPips?: number;
      readonly phyrexianLifeAtLeast?: number;
      /** The permanent the question is about, when there's one per permanent
       * (`for-each-unless` — Killing Wave): a driver points at it, the name
       * in the mode's text not saying which of two with the same name. */
      readonly aboutObject?: ObjectId;
      /** The card the question is about, when there is one per card
       * (Sylvan Library's "for each of those cards"): an id, as a card in a
       * hand is named only to whoever may see it. See the `may` effect's
       * `aboutTarget`. */
      readonly aboutCard?: ObjectId;
      /** Present when the decision's cost contains `{X}` (Flameblast
       * Dragon): the largest X the chooser could pay for right now. The
       * driver echoes its pick back as `xValue`. `energy`: X is paid in
       * energy (a `may`'s `costEnergyX` — "you may pay one or more {E}",
       * `minX` 1, or "any amount of {E}", where choosing no mode pays 0 and
       * the mode still happens). `times`: X is how many times this cost is
       * paid (a `may`'s `costTimes` — "you may pay {1}{G} any number of
       * times", `minX` 1). */
      readonly xCost?: { readonly maxX: number; readonly minX?: number; readonly energy?: true; readonly times?: string };
      /** Present when the decision's cost is a waterbend cost ("discard a
       * card unless you waterbend {2}" — rule 701.67a): what may tap for it.
       * See {@link WaterbendOffer}. */
      readonly waterbend?: WaterbendOffer;
      /** Only mana the chooser makes by hand would pay for a yes (a Goblin
       * sacrificed to Skirk Prospector for a Rhystic Study's {1}), and it isn't
       * there yet: a yes is refused until it is. The mana abilities that make
       * it are offered beside this (rule 605.3a). */
      readonly payFirst?: true;
      /** Rules text of each mode, in order — index into this is what the
       * `choose-modes` action submits. */
      readonly modeTexts: readonly string[];
      /** The player each mode names, in the same order, when the modes are a
       * choice among players ("you choose an opponent", Tasigur, the Golden
       * Fang) — `null` for a mode that names none. The text says
       * "Choose Bob" after the seat; a driver labels the mode with the
       * player's own name from this instead. */
      readonly modePlayers?: readonly (PlayerId | null)[];
      /** A triggered ability's "you may", or its choice among several modes
       * as it resolves, with identical triggers still on the stack under it:
       * how many. The answer's `forAll` gives each of them the same answer.
       * Their targets were chosen as each went on the stack, so only the
       * yes-or-no, or the modes, are shared. */
      readonly sameForAll?: number;
      /** A ward payment (rule 702.21a): mode 0 pays the ward cost of
       * `source`, and choosing none lets `spell` — the chooser's own spell or
       * ability that targeted it — be countered. */
      readonly ward?: { readonly spell: ObjectId };
    }
  | {
      readonly kind: "sacrifice";
      readonly count: number;
      /** Permanents this player controls that could be sacrificed. */
      readonly eligible: readonly ObjectId[];
      /**
       * How many permanents an entry stands for, where that is more than one:
       * a compacted token stack is a single id here, and naming it *n* times
       * in the answer sacrifices *n* of its tokens (the engine peels one off
       * per occurrence). Only stacks appear, so this is absent on an ordinary
       * board.
       *
       * Without it, "sacrifice three" with nine Goblins compacted into one
       * stack offered one entry against a count of three and **no answer was
       * accepted at all** — the game stalled there.
       */
      readonly copies?: Readonly<Record<ObjectId, number>>;
      /** The cost **exiles** what's chosen rather than sacrificing it (The
       * Book of Vile Darkness's "Exile … artifacts you control named …"):
       * the prompt says "Exile". */
      readonly exile?: true;
    }
  | {
      /** Proliferate (rule 701.34) — choose any number of `eligible`,
       * including none. No `count`: that is the point of the card. */
      readonly kind: "proliferate";
      readonly eligible: readonly TargetRef[];
      /** How many tokens each compacted stack in `eligible` is, for those
       * of two or more. The answer names a stack once per token it reaches
       * (rule 701.34a chooses permanents, and each token is one). */
      readonly copies?: Readonly<Record<ObjectId, number>>;
    }
  | {
      /** Which counters to remove, from which of `eligible` — a cost's
       * "remove a +1/+1 counter from a creature you control", a
       * `remove-counters` effect's (see the `remove-counters` awaiting). */
      readonly kind: "remove-counters";
      readonly prompt: string;
      /** Each object that may give up counters, with the ones of an allowed
       * kind it has. */
      readonly eligible: readonly {
        readonly object: ObjectId;
        readonly counters: Readonly<Record<string, number>>;
        /** Who controls it (who owns it, for a suspended card) — the bots'
         * answer takes an opponent's best counters, its own worst. */
        readonly controller?: PlayerId;
      }[];
      readonly min: number;
      readonly max: number;
      /** All of them from one object. */
      readonly single?: true;
      /** At most this many from each object. */
      readonly perObject?: number;
    }
  | {
      /** Time travel (rule 701.56a) — for each of `eligible` (a permanent
       * you control or a suspended card you own, each with a time counter),
       * put a time counter on it, remove one, or neither. */
      readonly kind: "time-travel";
      readonly eligible: readonly ObjectId[];
    }
  | {
      /** A venture's choice (rule 701.49) — which of `dungeons` to enter, or,
       * at a fork in `maps[0]` (the player's dungeon), which of `rooms` to
       * move into from `from`. `maps` is every dungeon the choice is about,
       * rooms and arrows included, so a driver can draw it: the candidates
       * when entering, the current dungeon at a fork. */
      readonly kind: "venture";
      readonly source: ObjectId;
      readonly dungeons?: readonly string[];
      readonly from?: number;
      readonly rooms?: readonly number[];
      readonly maps: readonly DungeonMap[];
    }
  | {
      /** "Add N mana in any combination of …": how many of each of `colors`,
       * summing to `amount`. */
      readonly kind: "split-mana";
      readonly colors: readonly ManaType[];
      readonly amount: number;
    }
  | {
      /** Choose what each of these creatures, put onto the battlefield
       * attacking, attacks (rule 508.4): every one needs an answer, from its
       * own `options` (a defending player or a planeswalker one controls). */
      readonly kind: "enter-attacking";
      readonly creatures: readonly {
        readonly object: ObjectId;
        readonly options: readonly (PlayerId | ObjectId)[];
      }[];
    }
  | {
      /** Choose from `min` to `max` of `eligible` as an effect resolves —
       * "untap up to two lands". Not targeting. */
      readonly kind: "choose-permanents";
      readonly eligible: readonly ObjectId[];
      readonly min: number;
      readonly max: number;
      /** What is being chosen for — "Untap up to two lands". */
      readonly prompt: string;
      /** The player whose permanents this question is about, when it's asked
       * once for each player (Chaos Defiler's "choose a nonland permanent" of
       * each): a driver names them beside the prompt, as they're named there. */
      readonly about?: PlayerId;
      /** As `sacrifice`'s: how many a compacted token stack stands for. */
      readonly copies?: Readonly<Record<ObjectId, number>>;
      /** The most total power the picks may have (Slaughter the Strong's 4),
       * a negative power subtracting; absent for no such limit. With it,
       * each eligible permanent's power (`powers`). */
      readonly maxTotalPower?: number;
      readonly powers?: Readonly<Record<ObjectId, number>>;
      /** What the picks must be as a set — "with different powers" (Sigarda's
       * Vanguard), "with different names" (Battle for Bretagard). */
      readonly together?: ZoneChoiceTogether;
      /** Set when it's which creature blights this many (rule 701.68a):
       * exactly one, and the counters go on it. */
      readonly blight?: number;
      /** Set when it's which of the least-toughness creatures bolsters this
       * many (rule 701.39a): exactly one, and the +1/+1 counters go on it. */
      readonly bolster?: number;
      /** The mana each one chosen costs, paid as this is answered ("pay {2}
       * for each creature chosen this way" — Dream Tides); `max` is no more
       * than the chooser could pay for. */
      readonly payEach?: string;
    }
  | {
      readonly kind: "scry";
      readonly mode: "scry" | "surveil";
      /** The top cards of the library, in order — revealed to this player. */
      readonly cards: readonly ObjectId[];
    }
  | {
      /** "You may cast [a card]" during a resolution (the `cast-now`
       * decision): every way to cast each card on offer, each an ordinary
       * `cast-spell` offer with `via: "effect"` naming its card, or
       * `"face-down"` for a card with morph (rule 702.37c). Answer with a
       * `cast-now` action. */
      readonly kind: "cast-now";
      /** What's resolving — the spell or ability offering the cast. */
      readonly source: ObjectId;
      /** The cards on offer, each with at least one way in `casts`. */
      readonly cards: readonly ObjectId[];
      /** Cards the player looks at to choose among — the top of their
       * library — castable or not. Absent when they're where the player can
       * see them anyway (a hand, a graveyard, exile). */
      readonly looked?: readonly ObjectId[];
      /** "Without paying its mana cost": every cast on offer is free. */
      readonly free: boolean;
      /** …and costs a card discarded instead (The Infamous Cruelclaw's "by
       * discarding a card rather than paying its mana cost"), chosen as
       * it's paid. */
      readonly byDiscarding?: true;
      /** …and costs energy equal to the spell's mana value instead (Amped
       * Raptor's "by paying an amount of {E} equal to its mana value rather
       * than paying its mana cost"). */
      readonly byPayingEnergy?: true;
      /** …and costs life equal to the spell's mana value instead (Bismuth
       * Mindrender). */
      readonly byPayingLife?: true;
      /** …for this mana rather than its mana cost (Blue Mage's Cane's {3}). */
      readonly byPaying?: string;
      /** …for this mana on top of its other costs (Ogre Battlecaster's {R}{R}). */
      readonly alsoPaying?: string;
      /** …and mana of any type can be spent to cast it (Tinybones, rule 118.14). */
      readonly anyMana?: true;
      /** "If able": declining isn't an answer — see the effect's `mustCast`. */
      readonly mustCast?: true;
      /** With `mustCast`: the cast it's held to, whole and found legal as it was
       * raised, what a controller that won't choose answers with. */
      readonly forcedCast?: Extract<Action, { type: "cast-spell" }>;
      /** …for its madness cost rather than its mana cost (rule 702.35a): the
       * madness cost, the only way offered. */
      readonly madness?: string;
      /** …for its miracle cost rather than its mana cost (rule 702.94a). */
      readonly miracle?: string;
      /** With `miracle`: each face's own cost, by a cast's `face` (0 for
       * none), where a card's faces have their own (`CastNowAsk.miracleByFace`). */
      readonly miracleByFace?: Readonly<Record<number, string>>;
      /** …for each card's own suspend cost rather than its mana cost (The Face
       * of Boe); the `casts` read as the words for it. */
      readonly suspendCost?: true;
      readonly casts: readonly CastSpellOffer[];
      /** "You may **play**" (hideaway): each land card on offer, as the face
       * it'd be played as — played during the resolution, it uses a land
       * play (rule 305.2a). Answered with a `play-land` as the `cast`. */
      readonly lands?: readonly PlayLandOffer[];
      /** "Up to N": how many more spells may be cast, this one included. */
      readonly castsLeft?: number;
      /** Where a card offered and not cast goes, for the "Don't cast" button
       * to say: discover's "into your hand" (rule 701.57a), cascade's bottom
       * in a random order (702.85a), a `cast-now`'s `rest`. Absent where the
       * card stays where it was or the effect doesn't say. */
      readonly ifNotCast?: "bottom-random" | "bottom-any-order" | "hand" | "graveyard";
      /** "Total mana value N or less": how much is left to spend; every cast
       * on offer fits it. */
      readonly manaValueLeft?: number;
    }
  | {
      /** A triggered ability / suspended spell needs targets — one per
       * `specs`/`options` slot (ROADMAP Phase 11 EG-1). */
      readonly kind: "choose-targets";
      readonly source: ObjectId;
      readonly cardName: string;
      readonly specs: readonly TargetSpec[];
      /** For a modal trigger whose chosen modes bring their own targets
       * (rule 700.2 — Shadrix Silverquill, Balor), the words of the mode each
       * slot is for (`null` for the ability's own): a driver says which
       * mode's target it's asking for. */
      readonly slotModes?: readonly (string | null)[];
      readonly options: readonly (readonly TargetRef[])[];
      /** New targets for a copy of a spell (rule 707.10c): the target each
       * slot has now, which may be kept — see the decision's `current`. */
      readonly current?: readonly TargetRef[];
      /** The ability divides `total` among the targets of the group at
       * answer slot `slot` — the answer's `division` says how (Dragonlord
       * Atarka). */
      readonly divide?: {
        readonly total: number;
        readonly slot: number;
        readonly of?: string;
        readonly x?: true;
        /** The shares may add up to less than `total` (each still at least 1). */
        readonly upTo?: true;
      };
      /** What's being asked, when it isn't a copy's or a trigger's targets
       * ("Change the target of Lightning Bolt") — see the decision's. */
      readonly prompt?: string;
      /** One slot's answer differs from `current` — see the decision's. */
      readonly changeOne?: true | "may";
      /** Whose targets these are, when not the chooser's (the decision's
       * `targetsFor`): `specs` read from that player's side ("your
       * graveyard" is theirs), so a client names them. */
      readonly targetsFor?: PlayerId;
      /** A trigger's targets: how many more triggers of the same source
       * and controller wait to be put on the stack after this one
       * (Panharmonicon's second, a Blood Artist's fifth). */
      readonly sameStillWaiting?: number;
    };

/** A `cast-spell` offer — what a `cast-now` decision lists as its `casts`. */
export type CastSpellOffer = Extract<LegalAction, { kind: "cast-spell" }>;

/**
 * What a cast of `offer` says to be taken as that offer: each way to cast a
 * spell is an offer of its own (kicked, for its flashback cost, with this
 * creature going back to its owner's hand for sneak), and a cast that leaves
 * out what tells it apart is another of them, or refused. What is still open —
 * targets, modes, X, a sacrifice, creatures to tap for convoke, cards to delve
 * — is the driver's to add.
 *
 * One list for every driver in the engine. While each wrote its own, all three
 * left out `sneakReturn`, so whichever offer a bot took, its oldest attacker
 * went back; v2 left out `otherChooser` and had every cast of Fatal Lore it
 * thought of refused; and the fuzzer's `cast-now` left out `splice`
 * (2026-12-23).
 */
export function echoedChoices(offer: CastSpellOffer): Partial<Extract<Action, { type: "cast-spell" }>> {
  return {
    ...(offer.via !== undefined ? { via: offer.via } : {}),
    ...(offer.graveyardGrant !== undefined ? { graveyardGrant: offer.graveyardGrant } : {}),
    ...(offer.face !== undefined ? { face: offer.face } : {}),
    ...(offer.kicked === true ? { kicked: true } : {}),
    ...(offer.kickCount !== undefined ? { kickCount: offer.kickCount } : {}),
    ...(offer.keywordCosts !== undefined ? { keywordCosts: offer.keywordCosts } : {}),
    ...(offer.emergeCost !== undefined ? { emergeCost: offer.emergeCost } : {}),
    ...(offer.optionalLife !== undefined ? { optionalLife: offer.optionalLife } : {}),
    ...(offer.evoke === true ? { evoke: true, evokeCost: offer.evokeCost } : {}),
    ...(offer.prototype === true ? { prototype: true } : {}),
    ...(offer.overload === true ? { overload: true } : {}),
    ...(offer.free === true ? { free: true } : {}),
    // Sephara's alternative cost: without the flag it is a cast at the printed
    // cost, which this offer never said could be paid.
    ...(offer.altCost === true ? { altCost: true } : {}),
    ...(offer.altCostIndex !== undefined ? { altCostIndex: offer.altCostIndex } : {}),
    // A branch of a choice of additional costs: a cast that names none is refused.
    ...(offer.costOption !== undefined ? { costOption: offer.costOption } : {}),
    // The spliced cards (rule 702.47).
    ...(offer.splice !== undefined ? { splice: offer.splice.map((s) => s.object) } : {}),
    // The creature harmonize taps (rule 702.180a), and those web-slinging and
    // sneak return (702.188a, 702.190a): an offer for each that could be.
    ...(offer.harmonizeTap !== undefined ? { tap: [offer.harmonizeTap.object] } : {}),
    ...(offer.webSlingingReturn !== undefined ? { webSlingingReturn: offer.webSlingingReturn.object } : {}),
    ...(offer.sneakReturn !== undefined ? { sneakReturn: offer.sneakReturn.object } : {}),
    // The player asked to help pay (assist, rule 702.132a), and the opponent
    // named to choose some of its targets or its modes (601.2c, 700.2e).
    ...(offer.assist !== undefined ? { assist: offer.assist } : {}),
    ...(offer.otherChooser !== undefined ? { otherChooser: offer.otherChooser } : {}),
  };
}

/** A `play-land` offer — what a `cast-now` decision that lets its player
 * *play* the card lists as its `lands`. */
export type PlayLandOffer = Extract<LegalAction, { kind: "play-land" }>;

/**
 * Whether these picks are a legal mix, with cards from hand and from the
 * graveyard both on offer. The cards from hand are a cost reduction, part of
 * the total cost (rule 601.2f); delve applies only after that's determined
 * (702.66b) and pays only generic mana in it (702.66a). So the graveyard cards
 * must fit what the hand's left, and together they must take off what mana can't
 * pay. Always true for an offer with no such `generic` and `needed`, whose
 * `minCards` and `maxCards` say it all. `range` is the offer, or its `byX` entry.
 */
export function delvePicksFit(
  offer: NonNullable<Extract<LegalAction, { kind: "cast-spell" }>["delve"]>,
  range: { readonly generic?: number; readonly needed?: number },
  picked: readonly ObjectId[],
): boolean {
  if (offer.fromHand === undefined || range.generic === undefined || range.needed === undefined) return true;
  const fromHand = offer.choices.slice(0, offer.fromHand.count);
  const hand = picked.filter((id) => fromHand.includes(id)).length;
  const left = Math.max(0, range.generic - hand * offer.fromHand.each);
  const graveyard = picked.length - hand;
  return graveyard <= left && range.generic - left + graveyard >= range.needed;
}

/**
 * A driver's delve picks from a cast offer's `delve` (rule 702.66a), at the
 * X it casts for: `"most"` exiles as many as the cost allows, oldest cards
 * first (the bots — the mana saved buys another play); `"fewest"` only
 * what mana can't pay, newest first (the fuzzer, so both ends are walked).
 * `undefined` when that's none. An offer with cards from hand (`fromHand` — a
 * March) is always only what mana can't pay, from the start of its list: a card
 * in hand is worth more than the mana it would save.
 */
export function delvePicks(
  offer: NonNullable<Extract<LegalAction, { kind: "cast-spell" }>["delve"]>,
  xValue: number,
  take: "most" | "fewest",
): ObjectId[] | undefined {
  const range = offer.byX?.[Math.max(0, Math.min(xValue, offer.byX.length - 1))] ?? offer;
  if (offer.fromHand !== undefined) return range.minCards <= 0 ? undefined : offer.choices.slice(0, range.minCards);
  const n = take === "most" ? range.maxCards : range.minCards;
  if (n <= 0) return undefined;
  const spare = offer.choices.length - (offer.kept ?? 0);
  return take === "most" ? offer.choices.slice(0, n) : offer.choices.slice(spare - n, spare);
}
