/**
 * The `CardDefinition` shape and the `defineCard` builder.
 *
 * This is the *framework* for authoring cards — the vocabulary, not the pool.
 * The pool lives in `pool/` and `tokens/` (one file per card) and is stitched
 * together into `BUILTIN_CARDS` by the generated `generated.ts` (see
 * `scripts/gen-cards.mjs`). `cards.ts` re-exports everything here so existing
 * `import … from "./cards.js"` sites are unaffected.
 *
 * Behavior is authored declaratively (`effect`). Cards whose rules text the
 * declarative vocab can't express carry an imperative `resolve` script (the
 * escape hatch). Vanilla permanents need neither.
 */

import type { CastVia } from "../actions.js";
import type { StickerKind, StickerTally } from "../stickers.js";
import type { KeywordValue } from "../keyword-values.js";
import type { DieTest, PlanarFace, RollReroll, RollShift } from "../random-results.js";
import type { TriggerEventName } from "../trigger-events.js";
import type { ColorPatch, KeywordAbilityName, StaticPt, TypePatch } from "../characteristics-patch.js";
import type { SelfPlay, StaticPlay } from "../play-permission.js";
import type { AbilityCost, AbilityKindName, ActivatedAbility, TriggeredAbility, TriggerSpec } from "../abilities.js";
import type {
  BeholdSpec,
  CopyExceptions,
  EffectAmount,
  EffectSpec,
  GraveyardKeywordGrant,
  ModeOption,
  PlayerScope,
  SpellResolver,
  ThisWayKind,
} from "../effects.js";
import type { AggregateOf, AggregateSpec, CardFilter, ManaSpentClause, NumCompare } from "../filter.js";
import type { CardNameChoice, CardNameFilter } from "../card-names.js";
import type { CompanionCondition } from "../companion.js";
import type { Color, ManaFromSpec, ManaProductionRule, ManaType, SpendAs, XSpendOnly } from "../mana.js";
import type { Prohibition } from "../prohibitions.js";
import type { ReplacementSpec } from "../replacements.js";
import type { DelayedAt } from "../delayed-at.js";
import type { HeldPlayerCounter, PlayerCounterKind, JournalWhat, ZoneType } from "../state.js";
import type { JournalWindow } from "../journal.js";
import type { ObjectRef } from "../refs.js";
import type { TargetSpec } from "../target.js";
import type { Step } from "../turn.js";

export type CardType =
  | "land"
  | "creature"
  | "artifact"
  | "enchantment"
  | "instant"
  | "sorcery"
  | "planeswalker"
  | "battle"
  /** Kindred (rule 308 — "tribal" before 2024): always beside another card
   * type, whose rules it's cast and resolved by (308.1), and the only other
   * type that has creature types (205.3m) — Bitterblossom is a "Kindred
   * Enchantment — Faerie". Listed first on the type line. */
  | "kindred"
  /** Plane and phenomenon (rules 311, 312): Planechase's cards, never in a
   * deck or on the battlefield — only in the planar deck and face up in the
   * command zone (`cards/planes.ts`). A plane's one subtype is its planar
   * type ("Dominaria", 311.3). */
  | "plane"
  | "phenomenon";

export type Supertype = "basic" | "legendary" | "snow" | "world";

/**
 * "You may have this [permanent] enter as a copy of …" (rule 707.9) — Clone
 * and its kin, asked before it moves however it enters (rule 614.12a —
 * `Game.askEnterChoice`). Declining, or having nothing to copy, it enters as
 * itself.
 */
/** "As this enters, choose a card name" — see
 * `CardDefinition.chooseCardNameOnEnter`. */
export interface CardNameOnEnter extends CardNameChoice {
  readonly look?: "opponent-hand";
  readonly reveal?: "each-opponent-hand";
  /** "**You and an opponent each** choose a card name" (Null Chamber): its
   * controller picks which opponent first, among two or more (as
   * `chooseOnEnterBy: "an-opponent"` does), then the two name a card in
   * APNAP order (rule 101.4), the second knowing the first's name. Both
   * names are the permanent's `chosenNames`. With no opponent left, only its
   * controller names one. */
  readonly alsoAnOpponent?: true;
}

/** "As this enters, choose a [permanent]" — see
 * `CardDefinition.choosePermanentOnEnter`. */
export interface PermanentOnEnter {
  /** What may be chosen: a permanent already on the battlefield matching
   * this, read from the side of the player it's entering under — Tyrannical
   * Pitlord's "another creature you control" is `{ type: "creature",
   * controlledBy: "you" }`. Never itself, and never one entering at the same
   * time ("another"). */
  readonly filter: CardFilter;
  /** "You **may** choose" (Scheming Fence): choosing none is an answer. */
  readonly optional?: true;
  /** What the choice is for, as the prompt says it. */
  readonly prompt: string;
  /** "If you do, it enters attached to that creature" (Grifter's Blade): an
   * Equipment or Aura enters attached to the chosen permanent, if it could
   * be (rule 301.5e — an Equipment that can't enters unattached). */
  readonly attach?: true;
  /** "As this enters, put a phylactery counter on an artifact you control"
   * (Phylactery Lich): one counter of this kind goes on the chosen permanent
   * as this one enters. */
  readonly counter?: string;
}

/**
 * "As this creature transforms into [this face], it becomes a copy of a
 * creature card exiled with it, except its name is …, it's 4/4, and it's a
 * legendary blue and black Zombie in addition to its other colors and types"
 * (Olag, Ludevic's Hubris — rule 712.20): its controller chooses one of the
 * cards exiled with it (rule 607.2a; 607.1b — by either face's ability)
 * matching `filter` as it transforms, not after (the ruling), and it becomes a
 * copy of that card's printed values (rule 707.2 — a copy effect without a
 * duration, so it stays one whatever becomes of the card, the ruling) with
 * `except` (707.9b). With none exiled, it's simply this face. Asked by the
 * `transform` effect among the different names (a choose-modes; two cards of
 * one name copy the same), applied in `Game.transformPermanent` before the
 * face's `asTransformsInto` (Olag's counters).
 */
export interface CopyOnTransform {
  readonly filter: CardFilter;
  readonly except?: CopyExceptions;
}

/** One form of a {@link BecomesOnEnter}: what its controller's choice is
 * called, and what it makes the permanent — base P/T, abilities and types, as
 * a copy's exceptions say them, since these are copiable values too (rule
 * 707.2's "as … enters" abilities that set power and toughness). */
export interface BecomesOnEnterForm {
  readonly label: string;
  readonly as: CopyExceptions;
}

/**
 * "As this creature enters, it becomes your choice of a 3/3 creature with
 * flying, a 2/5 creature with vigilance, or a 0/12 creature with defender"
 * (Corrupted Shapeshifter, Primal Clay, Primal Plasma — rule 614.1c), asked
 * like every "as this enters" choice, before it moves (rule 614.12), or
 * "flip a coin. If the coin comes up heads, …" with `flip` (Molten Sentry:
 * `forms` heads first). Anywhere but the battlefield it's the 0/0 its `*`s
 * make it (the rulings). What was chosen is part of its copiable values
 * (rule 707.2): a copy of it copies that, and then — being a copy entering —
 * makes this choice of its own over it (the rulings: "a 1/6 creature with
 * flying and defender").
 */
export interface BecomesOnEnter {
  readonly forms: readonly BecomesOnEnterForm[];
  readonly flip?: true;
  /** "As this creature enters **or is turned face up**, it becomes your
   * choice of 5/1 or 1/5" (Aquamorph Entity): the choice is asked again as
   * it's turned face up, before it turns (rule 708.8 — it turns face up as
   * that form, never the 0/0 between, the ruling), the form a copiable value
   * as when it enters. Read from what it turns up as: a Vesuvan Shapeshifter
   * turning up as a copy of one chooses too (rule 708.11, the ruling). */
  readonly orTurnedFaceUp?: true;
}

export interface CopyOnEnter {
  /**
   * What it may copy: a permanent already on the battlefield matching this,
   * read from the side of the player it's entering under — Clone's "any
   * creature" is `{ type: "creature" }`, Sakashima's "another creature you
   * control" adds `controlledBy: "you"`, Phyrexian Metamorph's "any artifact
   * or creature" is a `typesAnyOf`, Vesuva's "any land" `{ type: "land" }`.
   * Never itself, and never one entering at the same time (the rulings). An
   * `{ amount }` operand is read for the entering permanent: Mockingbird's
   * "mana value less than or equal to the amount of mana spent to cast this
   * creature" is `manaValue: { op: "lte", n: { amount: { manaSpentOf:
   * "source" } } }`.
   */
  readonly filter: CardFilter;
  /**
   * Where what it copies is, when it isn't a permanent: `"graveyards"` is
   * Body Double's "any creature card in a graveyard" (every player's, with
   * `filter` read for the card there — Activated Sleeper's "that was put
   * there from the battlefield this turn" is its `putIntoGraveyardThisTurn`);
   * `"exile"` is The Master, Formed Anew's "a creature card in exile with a
   * takeover counter on it" (a face-down one can't be looked at, so it isn't
   * offered). A card has only its printed values to copy (rule 707.2). Asked
   * as a `choose-from-zone`, since a client shows those cards in a popup.
   */
  readonly from?: "graveyards" | "exile";
  /**
   * "As The Mimeoplasm enters, you may **exile two creature cards from
   * graveyards. If you do**, it enters as a copy of **one of those cards**"
   * (rule 614.1c): with `from: "graveyards"`, its controller first chooses
   * this many of the cards `filter` matches — all of them or none, since
   * fewer is "you don't" (its ruling: "You can't choose to exile just one") —
   * and they're exiled, then it copies one of those it exiled, their choice
   * (the ruling: "You choose which one The Mimeoplasm is copying"). None
   * chosen, it enters as itself. Asked as two `choose-from-zone`s, before it
   * moves (rule 614.12). The others' power is a `counters` amount,
   * `"other-exiled-power"`.
   */
  readonly exileFirst?: number;
  /** "**Raid — If you attacked this turn**, you may have this creature enter
   * as a copy" (Protean Raider): read as it's about to enter, for the player
   * it's entering under. Unmet, it isn't asked and it enters as itself. */
  readonly condition?: StaticCondition;
  /**
   * "…**When you do**, exile that card" (Superior Spider-Man), "tap the
   * copied creature and it doesn't untap …" (Wall of Stolen Identity): the
   * triggered ability written in the same paragraph (rule 603.11). It triggers
   * once it has entered having copied something — declining, it never does
   * (rule 707.9g) — and `effect` reads what it copied as `"trigger-object"`,
   * the same object still or nothing (rule 400.7). Not an enters trigger, so
   * no entering-trigger doubler sees it. No targets: "that card" isn't one.
   */
  readonly whenYouDo?: { readonly effect: EffectSpec; readonly text: string };
  /** The copy effect's exceptions (rule 707.9a–b) — part of its copiable
   * values, so anything that copies it later copies them too. */
  readonly except?: CopyExceptions;
  /** "…except **if this creature was embalmed**, the token has no mana cost,
   * it's white, and it's a Zombie in addition to its other types" (Vizier of
   * Many Faces): more exceptions, only for a token an embalm ability made
   * (rule 702.128a) — the embalm copy's own are replaced by what it copies,
   * so the card restates them. Joined to `except`. */
  readonly exceptIfEmbalmed?: CopyExceptions;
  /**
   * "…and its power and toughness are equal to **this creature's** power and
   * toughness" (Hulking Metamorph): the exception's base P/T is the entering
   * permanent's own, as printed or as a prototype's (the 7/7 or the 3/3 — its
   * ruling), rather than a number written in `except.basePt`.
   */
  readonly ownPt?: true;
  /** "If you do, it enters with additional counters on it equal to the same
   * number and kinds of counters the copied permanent has on it" (Dominion
   * Saboteur): the copied permanent's counters as it's chosen, put on as it
   * enters (rule 707.9e), so a doubler changes them. */
  readonly copiedCounters?: true;
  /** "Enter **tapped** as a copy" (Vesuva): an additional effect of copying
   * (rule 707.9e), so it enters tapped only if it copies something. */
  readonly tapped?: true;
  /** "You may have The Fourteenth Doctor enter as a copy of … **If you do,
   * it gains haste until end of turn**": an additional effect of copying
   * (rule 707.9e), as `tapped` is — only if it copies something, and not a
   * copiable value, so a later copy of it doesn't have haste. Granted as it
   * enters, with a timestamp of then (rule 613.7). */
  readonly gainsHaste?: true;
  /**
   * "…except it enters with an additional +1/+1 counter on it if it's a
   * creature" (Spark Double), "with X additional +1/+1 counters" (Altered
   * Ego, `amount: "x"` — the X it was cast with), "with a number of
   * additional +1/+1 counters on it equal to the power of the other card"
   * (The Mimeoplasm, `"other-exiled-power"` — the power of the cards
   * `exileFirst` exiled that it didn't copy, as each is in exile). An additional effect of
   * copying (rule 707.9e), not a copiable value: it happens only as this
   * permanent enters as a copy, and a later copy of it doesn't get them.
   * `ifType` is judged by what it is as it enters, copy and all (rule
   * 707.9f). Counters it enters with, so a counter doubler doubles them.
   */
  readonly counters?: readonly {
    readonly kind: string;
    readonly amount: number | "x" | "other-exiled-power";
    readonly ifType?: CardType;
    /** "…with a shield counter on it **if you control that creature**"
     * (Undercover Operative): only when the permanent copied is one the
     * player it's entering under controls as they choose it. */
    readonly ifYouControlCopied?: true;
  }[];
  /** "…become a copy of any creature on the battlefield **until end of
   * turn**" (Cursed Mirror): the copy effect, exceptions and all, ends in the
   * cleanup step (rule 514.2) and it's itself again. Its duration isn't a
   * copiable value: something that copies it meanwhile stays a copy (its
   * ruling). */
  readonly untilEndOfTurn?: true;
  /** "…**until this creature is turned face down**, it becomes a copy of
   * that creature" (Vesuvan Shapeshifter): the copy effect, exceptions and
   * all, ends as it's turned face down, however that happens, and it's
   * itself again — face down, then, until it's turned face up. */
  readonly untilTurnedFaceDown?: true;
  /**
   * "As this creature enters **or is turned face up**, you may choose another
   * creature on the battlefield" (Vesuvan Shapeshifter): the same choice, a
   * `choose-copy` of a permanent `filter` matches, asked as it's turned face
   * up however that happens — and applied while it's being turned face up,
   * not afterward (rule 708.11), so the permanent turned face up is the copy
   * (what sees it turned face up sees that). It doesn't enter (rule 708.8),
   * so nothing about entering applies: not `tapped`, `counters` or the
   * copied creature's "as this enters" or enters triggers. Declining, or with
   * nothing to copy, it's itself.
   */
  readonly orTurnedFaceUp?: true;
}

/**
 * One branch of a choice of additional costs (rule 601.2b) — see
 * `CardDefinition.additionalCost.options`.
 *
 * Exactly one field is set per option in every card authored so far, but
 * nothing depends on that: an option with two fields is paid in full, and is
 * how "discard a card **and** pay 2 life or …" would be written.
 *
 * `mana` is extra generic/coloured mana folded onto the printed cost, the
 * same mechanism kicker uses (Redirect Lightning: "pay 5 life or pay {2}").
 * It is a cost *increase*, not a replacement.
 */
/**
 * Which casts of a spell a cost modifier or a granted alternative cost reaches
 * (rule 601.2f), besides what the spell is (`applies`, a `filter`). One clause
 * for both, so a new kind of "when" is a field here rather than one on each.
 */
export interface SpellCastClause {
  /** Who has to be casting it, relative to the static's controller: `"you"`
   * ("spells you cast"), `"opponent"` ("spells your opponents cast" — Hinata),
   * `"enchanted-player"` (Curse of Silence). The actual caster, not the card's
   * controller, so a card cast from another's graveyard is the caster's. */
  readonly caster?: "you" | "opponent" | "enchanted-player";
  /** "…except during its controller's turn" (Defense Grid). */
  readonly exceptOnCastersTurn?: true;
  /** "During your turn" (Demon of Fate's Design): only on the caster's own. */
  readonly yourTurnOnly?: true;
  /** Only spells cast from this zone or these (Green Goblin's "from your
   * graveyard", Access Maze's "from your hand"). A player's own zone (graveyard,
   * hand, library) is the reader's: not a card cast from another's — unless
   * `castFromAnyones`, Aven Interrupter's "from **graveyards** or from exile". */
  readonly castFrom?: ZoneType | readonly ZoneType[];
  /** See `castFrom`. */
  readonly castFromAnyones?: boolean;
  /** "From anywhere other than your hand" (Bilbo, Sage of the Beyond): every
   * spell but one cast from its caster's own hand. */
  readonly notFromCastersHand?: true;
  /** Only a kicked spell (702.33d — announced before the total is worked out,
   * 601.2b before 601.2f): a plain kicker's, never bargain, gift or another
   * keyword's optional cost. With `firstEachTurn`, only an earlier *kicked*
   * spell uses it up — Vine Gecko's "the first kicked spell you cast each
   * turn costs {1} less to cast" (`CastSpellRecord.kicked`). */
  readonly kicked?: true;
  /** Only a spell cast this way, the cost it pays announced before the total
   * is worked out (601.2b before 601.2f): `"flashback"` is "flashback costs
   * you pay cost {2} less" (Catalyst Stone — rule 702.34a), the card's own
   * flashback or one another card grants (Snapcaster Mage's), never
   * jump-start's (702.133a), cast from the graveyard the same way. */
  readonly via?: CastVia;
  /** Only the caster's first spell each turn matching the static's filter — an
   * earlier one uses it up even if it was cast before this arrived. */
  readonly firstEachTurn?: boolean;
}

/**
 * Casualty with more than a number — see `CardDefinition.casualty`.
 *
 * `n: "x"` is "Casualty X" (Ob Nixilis, the Adversary — rule 702.153a): X is
 * announced as the spell is cast (601.2b; its ruling: "you choose whether to
 * pay its casualty cost and what the value of X will be"), offered as the
 * cast's `xCost` with `casualty` up to the greatest power among the creatures
 * the caster could sacrifice, and the creature, of power X or greater, asked
 * as any casualty's is. Not an {X} in the mana cost: the mana value doesn't
 * count it. A copy copies it (rule 707.10).
 *
 * `copyExcept` is "The copy isn't legendary" (rule 707.9b): the copy the
 * casualty trigger makes, made with these exceptions; `copyLoyaltyX` is
 * "…and has starting loyalty X" — that exception's `loyalty` the X announced.
 */
export interface CasualtySpec {
  readonly n: number | "x";
  readonly copyExcept?: CopyExceptions;
  readonly copyLoyaltyX?: true;
}

/** A kicker's non-mana cost — see `CardDefinition.kicker.also`. */
export interface KickerAlsoCost {
  readonly text: string;
  /** An action as the cost — see `AbilityCost.do`. Paid as the spell goes on
   * the stack, after its mana and its other parts (601.2h). */
  readonly do?: EffectSpec;
  readonly payLife?: number;
  readonly discard?: number;
  readonly discardAtRandom?: boolean;
  /** "Kicker—{2}{B}, Discard **a creature card**" (Dralnu's Pet): the cards
   * `discard` takes are of this kind. Offered only while the caster's hand
   * (but the spell) holds that many; which ones chosen as the cost is paid
   * (601.2h), and remembered as `{ paid: "discarded" }`. */
  readonly discardFilter?: CardFilter;
  readonly sacrifice?: { readonly filter: CardFilter; readonly count: number };
  /** "Kicker—Return a creature you control to its owner's hand" (Arctic
   * Merfolk, Chocobo Kick — rule 702.33a, any cost): `count` permanents the
   * caster controls matching `filter`, which ones chosen as the cost is paid
   * once the spell is on the stack (601.2h, the `choose-permanents`
   * decision — asked only when there's a choice), as an alternative cost's
   * `returnToHand` is. Offered only while they control that many. */
  readonly returnToHand?: { readonly filter: CardFilter; readonly count: number };
  /** "Kicker—Tap an untapped Vampire you control" (Blood Tribute): `count`
   * untapped permanents the caster controls matching `filter`, picked from
   * the kicked variant's `tapCost` offer (the `cast-spell` action's `tap`),
   * as teamwork's creatures are. A creature with summoning sickness may be
   * tapped (rule 302.6 restricts only its own {T} abilities). */
  readonly tapUntapped?: { readonly filter: CardFilter; readonly count: number };
  /** "Tap **any number of** untapped creatures you control" (Burn at the
   * Stake): as `tapUntapped`, any number of them, none too. X is how many, as
   * `ctx.x` reads it ("three times the number of creatures tapped this way"),
   * without an `{X}` in its mana cost, so its mana value doesn't count it.
   * `reducesGeneric`: "This spell costs {1} less to cast for each creature
   * tapped this way" (Explosive Singularity) — that much generic mana off
   * its total cost for each one tapped (rule 601.2f), never below its
   * coloured part, though any number may still be tapped (the ruling). */
  readonly tapAnyNumber?: { readonly filter: CardFilter; readonly reducesGeneric?: number };
  /** "Squad—Exile four cards from your graveyard" (Ruthless Radrat), "Splice
   * onto Arcane—Exile four cards from your graveyard" (Horobi's Whisper):
   * `count` cards matching `filter` from the caster's graveyard, never the
   * spell itself, chosen as the cost is paid (601.2h, `choose-from-zone`),
   * as `additionalCost.exileFromGraveyard` is. `fromTop` is "exile **the
   * top three black cards** of your graveyard rather than pay this spell's
   * mana cost" (Spinning Darkness — rule 404.2, the graveyard's order kept):
   * no choice, the first `count` matching cards down from the top, as an
   * ability cost's `fromTop` is. */
  readonly exileFromGraveyard?: { readonly count: number; readonly filter?: CardFilter; readonly fromTop?: true };
  /** "Splice onto Arcane—An opponent gains 5 life" (Roar of Jukai): an
   * opponent the caster picks as it's paid gains that much. Payable only if
   * one of them can gain life, though one whose gain is replaced with nothing
   * still can (rule 118.3, Invigorate's rulings). */
  readonly opponentGainsLife?: number;
}

/** Escalate's non-mana cost — see `CastModalSpec.alsoPerExtraMode`. A
 * sacrifice isn't among them: a spell's sacrifices are planned with its mana
 * before its modes are known to them (`spellSacrificeParts`). */
export type EscalateAlsoCost = Omit<KickerAlsoCost, "sacrifice" | "tapAnyNumber">;

export interface AdditionalCostOption {
  /** What this option is called in the UI ("Pay 3 life"). Shown on the
   * variant's button, so it has to read as an imperative on its own. */
  readonly text: string;
  readonly sacrifice?: CardFilter;
  readonly payLife?: number;
  readonly mana?: string;
  /** "Behold an Elf" (rule 701.4a — Lys Alana Dignitary's "behold an Elf or
   * pay {2}"): offered only while the caster has one to behold, and which
   * one is chosen as the cost is paid, once the spell is on the stack, with
   * the `choose-from-zone` decision (601.2h) — see {@link BeholdSpec}. */
  readonly behold?: BeholdSpec;
  /** "**Tap an untapped artifact you control** or pay {1}" (Disruption
   * Protocol): any other part of a cost this way, as `additionalCost.also`. */
  readonly also?: KickerAlsoCost;
}

export type Keyword =
  | "flying"
  | "reach"
  | "haste"
  | "vigilance"
  | "defender"
  | "first-strike"
  | "double-strike"
  | "trample"
  /** Trample over planeswalkers (rule 702.19c — Thrasta, Tempest's Roar):
   * trample's assignment (702.19b), and attacking a planeswalker, damage past
   * lethal to its blockers and its loyalty may go on to its controller
   * (`combat/damage.ts`'s `OverPlaneswalker`); a planeswalker removed from
   * combat leaves its damage to the defending player (702.19e). */
  | "trample-over-planeswalkers"
  | "deathtouch"
  | "lifelink"
  | "menace"
  | "indestructible"
  | "hexproof"
  /** Can't be the target of ANY spell or ability, even its controller's own
   * (rule 702.18 — stronger than hexproof, which only blocks opponents —
   * needed-cards P15, Lightning Greaves). */
  | "shroud"
  | "flash"
  /** Can't be blocked (Invisible Stalker). Evasion, checked in combat. */
  | "unblockable"
  /** Fear (rule 702.36) — blockable only by artifact creatures and/or black
   * creatures. */
  | "fear"
  /** Intimidate (rule 702.13) — blockable only by artifact creatures and/or
   * creatures sharing a colour with it (Vela the Night-Clad). */
  | "intimidate"
  /** Skulk (rule 702.118) — can't be blocked by creatures with greater power,
   * compared as blockers are declared (Behind the Scenes). */
  | "skulk"
  /** Shadow (rule 702.28) — can be blocked only by creatures with shadow,
   * and can block only creatures with shadow (Dauthi Voidwalker). */
  | "shadow"
  /** Horsemanship (rule 702.31) — can't be blocked by creatures without
   * horsemanship; it blocks anything (Portal Three Kingdoms' Shu Cavalry). */
  | "horsemanship"
  /** Start your engines! (rule 702.179a) — a static ability: a player who
   * controls a permanent with it and has no speed gets a speed of 1, as a
   * state-based action (704.5aa — `Game.startEngines`; see
   * `PlayerState.speed`). Read off the permanent's current keywords, so one
   * that lost its abilities starts nothing, and one whose control changed
   * starts its new controller's. "Max speed — [ability]" is the
   * `maxSpeed()` helper's static. */
  | "start-your-engines"
  /** Phasing (rule 702.26a) — a static ability that modifies the untap step:
   * as each of its controller's untap steps begins, it phases out (and what
   * phased out under that player phases in) — `Game.phasingStep`. Read off
   * the permanent's current keywords; several are redundant (702.26p). */
  | "phasing"
  /** Decayed (rule 702.147a) — "This creature can't block" (a `cant-block`
   * restriction while it has the keyword) and "When this creature attacks,
   * sacrifice it at end of combat", a triggered ability the keyword itself
   * carries (`Game.effectiveTriggeredEntries` lists `DECAYED_TRIGGER` for
   * it), so a creature that gains decayed (Gisa, Glorious Resurrector) has
   * it too, and one that loses it doesn't. */
  | "decayed"
  /** Flanking (rule 702.25) — a triggered ability: the keyword is what a
   * "creature without flanking" asks about, and the `flanking()` card helper
   * is the trigger itself, so a card lists both (Sidar Kondo of Jamuraa). */
  | "flanking"
  /** Banding (rule 702.22) — a static ability that modifies the rules for
   * combat: attacking creatures with it (and up to one without) may be
   * declared as a band (702.22c, `AttackerDeclaration.band`), blocked as one
   * (702.22h), and a creature blocking or blocked by one has its combat
   * damage divided by the banding creature's controller instead of its own
   * (702.22j-k). The rules live in `combat/banding.ts`. */
  | "banding"
  /** "Bands with other [quality]" (rule 702.22b-c) — banding's special form.
   * The quality is a `bandsWithOther` static (`StaticAbility.bandsWithOther`),
   * read into `Characteristics.bandsWithOther`; this keyword is what the
   * fold adds while any instance survives, so a creature shows it, and what
   * a `loseKeywords` names for "loses all 'bands with other' abilities"
   * (Shelkin Brownie). Losing banding loses these too (702.22b). Never
   * granted on its own. */
  | "bands-with-other"
  /** Riot (rule 702.136a) — "you may have this permanent enter with an
   * additional +1/+1 counter on it; if you don't, it gains haste". Asked as
   * it's about to enter (`Game.askEnterChoice`), printed or copied, granted by
   * a static that will reach it there (Rhythm of the Wild, rule 614.12) or
   * gained as a spell (Domri, Chaos Bringer); each instance is asked apart
   * (702.136b). */
  | "riot"
  /** Read ahead (rule 702.155), when a static gives it to a Saga: "Sagas you
   * control have read ahead" (Barbara Wright). A Saga that will have it on
   * the battlefield chooses its chapter as it enters (rules 614.12,
   * 702.155b — `Game.nextEnterChoice`), and one that has it the turn it
   * entered triggers only the chapter it stands on (702.155a). A Saga's own
   * is the card's `readAhead`. */
  | "read-ahead"
  /** Rebound (rule 702.88a), when something gives it to an instant or sorcery
   * spell: "it gains rebound" (Taigam, Ojutai Master), "have rebound" (Cast
   * Through Time). Read as the spell resolves; one printed is the card's
   * `rebound`. */
  | "rebound"
  /** Unleash (rule 702.98a) — "you may have this permanent enter with an
   * additional +1/+1 counter on it" and "this permanent can't block as long
   * as it has a +1/+1 counter on it". The first is asked as it's about to
   * enter (`Game.askEnterChoice`) when it's printed or copied, as riot's is;
   * the second is a `cant-block` restriction in the layer fold while it has
   * the keyword and any +1/+1 counter. */
  | "unleash"
  /** Storied (rule 702.195a) — a static ability: any time its controller
   * controls three or more permanents that are artifacts, Sagas and/or
   * legendary, they have an enduring story for the rest of the game
   * (`PlayerState.enduringStory`, `Game.grantEnduringStories`). Read off the
   * permanent's current keywords, so one that lost its abilities grants
   * nothing. */
  | "storied"
  /** Space sculptor (rule 702.158 — Space Beleren): while a permanent with
   * it is on the battlefield, each creature gets a sector designation
   * (`GameObject.sector`) its controller chooses, opponents first, as a
   * state-based action (704.5u, `Game.checkSectors`). */
  | "space-sculptor"
  /** Ascend (rule 702.131): on a permanent a static ability — any time its
   * controller controls ten or more permanents, they get the city's blessing
   * for the rest of the game (`PlayerState.citysBlessing`,
   * `Game.grantCitysBlessings`, read off the permanent's current keywords);
   * on an instant or sorcery a spell ability, its first instruction as it
   * resolves (702.131a). */
  | "ascend"
  /** Infect (rule 702.90): damage this deals to a player gives them that
   * many poison counters instead of costing life (120.3b), and damage it
   * deals to a creature is that many -1/-1 counters instead of marked damage
   * (120.3d) — any damage, not only combat damage, and still damage in every
   * other respect (lifelink, deathtouch, "is dealt damage", prevention). A
   * planeswalker loses loyalty as usual. Read off the source as it is, or as
   * it last existed (702.90d). `Game.dealDamage`. */
  | "infect"
  /** Wither (rule 702.80): infect's creature half alone — damage this deals
   * to a creature is that many -1/-1 counters instead of marked damage
   * (120.3d); damage to a player is life loss as usual. */
  | "wither"
  /** Umbra armor (rule 702.89a — totem armor on older printings), on an
   * Aura: "If enchanted permanent would be destroyed, instead remove all
   * damage marked on it and destroy this Aura." A replacement read off the
   * Aura's current keywords at every destruction, an effect's and the
   * lethal-damage and deathtouch state-based actions' (`Game.umbraArmorInstead`);
   * not regeneration, so "can't be regenerated" doesn't stop it, and the
   * permanent stays untapped and in combat (the rulings). */
  | "umbra-armor"
  /** Landwalk (rule 702.14) — can't be blocked as long as the defending
   * player controls a land of that type. One keyword per land type a card
   * prints: the five basic types, and Desert (Hazezon, Shaper of Sand). The
   * rule lives in `combat/eligibility.ts`'s `LANDWALK`. */
  | "plainswalk"
  | "islandwalk"
  | "swampwalk"
  | "mountainwalk"
  | "forestwalk"
  | "desertwalk"
  /** Landwalk of a kind none of those six names (rule 702.14a): "nonbasic
   * landwalk", "artifact landwalk", landwalk of a chosen Gate (Dryad
   * Sophisticate, Vectis Gloves, Traveler's Cloak). The kind is a `landwalk`
   * static (`StaticAbility.landwalk`), read into `Characteristics.landwalk`;
   * this keyword is what the fold adds while any instance survives, so a
   * creature shows it, what `blockableDespiteLandwalk` names for "as though
   * they didn't have those abilities" (Staff of the Ages), and what a
   * `become` names to take them (Hammerheim). Never granted on its
   * own. */
  | "landwalk"
  /** Daybound (rule 702.145 — ROADMAP Phase 10b): the front face of a modern
   * werewolf. As it becomes night, daybound permanents transform to their
   * nightbound back face; a daybound permanent enters transformed if it's
   * already night, and casting one makes it day if it's neither. */
  | "daybound"
  /** Nightbound (rule 702.146): the back face — it transforms back as it
   * becomes day. */
  | "nightbound"
  /**
   * Changeling (rule 702.73a): a characteristic-defining ability, "this object
   * is every creature type", in every zone (rule 604.3). Layer 4 reads it off
   * the card's copiable values (a copy of a changeling is one too) and adds
   * `EVERY_CREATURE_TYPE` to its subtypes before any other type-changing
   * effect (rule 613.3), which every subtype question then honours
   * (`subtypes.ts`'s `hasSubtype`). A creature that loses all its abilities
   * stays every creature type — layer 4 comes before the layer-6 loss (the
   * changeling rulings) — while one an effect later makes "a Frog" is just a
   * Frog. Printed, or given by a copy's exceptions (a copiable value): an
   * effect granting the keyword otherwise wouldn't change its types.
   */
  | "changeling";

/**
 * What a `loseKeywords` can name: a keyword, or one of the two keyword
 * abilities that aren't in the {@link Keyword} union because each instance
 * carries more than its name — **protection** (rule 702.16, gathered as
 * `Characteristics.protectionFrom`) and **ward** (rule 702.21, a triggered
 * ability made by the `ward` helper). Losing either takes every instance the
 * permanent had before the loss, printed or granted earlier, and a later
 * grant gives one back (rule 613.7) — Shay Cormac's "lose hexproof,
 * indestructible, protection, shroud, and ward".
 *
 * A `"protection-from-<colour>"` takes the instances of protection from that
 * one colour alone — Cephalid Snitch's "target creature loses protection
 * from black": "protection from black and from red", or from each colour, is
 * that many separate abilities (rules 702.16g, 702.16h), and the others stay.
 */
export type LosableKeyword = Keyword | "protection" | "ward" | ProtectionColorLoss;

/** Losing protection from one colour ({@link LosableKeyword}). */
export type ProtectionColorLoss =
  | "protection-from-white"
  | "protection-from-blue"
  | "protection-from-black"
  | "protection-from-red"
  | "protection-from-green";

/** The {@link ProtectionColorLoss} that takes protection from `color`. */
export const PROTECTION_COLOR_LOSS = {
  W: "protection-from-white",
  U: "protection-from-blue",
  B: "protection-from-black",
  R: "protection-from-red",
  G: "protection-from-green",
} as const satisfies Record<Color, ProtectionColorLoss>;

/** Which objects a static ability applies its continuous effect to. */
export type AffectSpec =
  | { readonly scope: "self" }
  | {
      readonly scope: "creatures-you-control";
      readonly excludeSelf?: boolean;
      /** Never: these scopes read no `filter` (use `scope: "filter"`), and
       * without this a `filter` here type-checked and was ignored. */
      readonly filter?: never;
      readonly subtype?: string;
      /**
       * Only creatures that have a counter on them — Rishkar's "each creature
       * you control **with a counter on it** has '{T}: Add {G}'". `kind`
       * omitted means a counter of any kind, which is what that wording means.
       * (Predates the `"filter"` scope, which says the same with
       * `counters`.)
       */
      readonly withCounter?: { readonly kind?: string };
      /** Only *token* creatures — "Zombie tokens you control have flying"
       * (Eternal Skylord). */
      readonly tokenOnly?: boolean;
      /** Only creatures whose colours include the source's `chosenOnEnter`
       * colour — Heraldic Banner's "creatures you control **of the chosen
       * color**". */
      readonly chosenColorOnly?: boolean;
      /**
       * Only creatures with this keyword — Sephara's "other creatures you
       * control **with flying** have indestructible".
       *
       * Matched against the creature's *current* keywords — flying from an
       * Aura or an anthem counts, a creature that lost its abilities has
       * none (rule 613.8a). `collectStaticEffects` applies keyword-scoped
       * statics in a second pass, after the grants they depend on.
       */
      readonly withKeyword?: Keyword;
    }
  /**
   * Every creature on the battlefield, whoever controls it — Gravitational
   * Shift's "creatures with flying get +2/+0". Takes the same narrowing
   * clauses as `creatures-you-control`.
   */
  | {
      readonly scope: "all-creatures";
      readonly excludeSelf?: boolean;
      readonly filter?: never;
      readonly subtype?: string;
      readonly withKeyword?: Keyword;
      /** Only creatures *without* the keyword — the other half of
       * Gravitational Shift ("creatures without flying get -2/-0"). */
      readonly withoutKeyword?: Keyword;
      /** As `creatures-you-control`'s: Gauntlet of Power's "creatures of the
       * chosen color". */
      readonly chosenColorOnly?: boolean;
    }
  /** Every land the source's controller controls (Chromatic Lantern). */
  | { readonly scope: "lands-you-control" }
  | { readonly scope: "attached" }
  /**
   * "**The chosen creature** gets +3/+3 and has flying" (Tyrannical
   * Pitlord): the permanent chosen as the source entered
   * (`GameObject.chosenPermanent` — rule 607.2d), while it's still the
   * object that was chosen (rule 400.7); nothing when none was.
   */
  | { readonly scope: "chosen" }
  /**
   * Soulbond's "as long as this creature is paired with another creature,
   * **both creatures** have …" / "**each of those creatures** has …" (rule
   * 702.95b): this permanent and the creature it's paired with, and nothing
   * while it's unpaired — the scope carries the "as long as". See `soulbond()`.
   */
  | { readonly scope: "paired" }
  /**
   * Every battlefield permanent matching `filter`, evaluated from the
   * source's controller's perspective — the general scope the fixed ones
   * above are special cases of: "artifacts you control" (`{ type: "artifact",
   * controlledBy: "you" }`), "creatures you don't control", "commander
   * creatures you own" (`{ type: "creature", isCommander: true, ownedBy:
   * "you" }`), "each creature you control but don't own" (`controlledBy:
   * "you", ownedBy: "opponent"`), "non-Equipment artifact and non-Aura
   * enchantment" (`anyOf`). `excludeSelf` is "other".
   *
   * The filter's type and subtype clauses read the target's *current* types
   * (rule 613.1d puts type-changing effects before every layer a static
   * works in); inside layer 4 itself, a type-granting static sees only the
   * types granted before it in timestamp order (see `layerFour`). A
   * `keyword` / `notKeyword` clause waits for layer 6 the way `withKeyword`
   * does. `power` / `toughness` clauses (and an `{ own }` operand) can't be
   * answered from inside the fold that computes them and fail closed.
   */
  | {
      readonly scope: "filter";
      readonly filter: CardFilter;
      readonly excludeSelf?: boolean;
    };

export type { CombatRecord, CombatRule, CombatWord } from "../combat/rules.js";
import type { CombatRule } from "../combat/rules.js";

/**
 * A dynamic quantity a characteristic-defining ability can read (rule 604.3).
 * "You" is the object's controller — its owner, off the battlefield, since a
 * CDA works in every zone.
 */
/** See `CountSpec`'s player aggregate. */
export interface StaticPlayerAggregate {
  readonly amongPlayers: "greatest" | "least";
  readonly of: { readonly lifeTotal: "each" } | { readonly countOf: CardFilter; readonly forEachPlayer: true };
  readonly who?: PlayerScope;
  /** Half of it, rounded up or down (rule 107.1a). */
  readonly half?: "up" | "down";
  /** This number minus it (Scourge of the Skyclaves's "20 minus"). */
  readonly from?: number;
}

export type CountSpec =
  /** The number this permanent chose (`GameObject.chosenOnEnter`), 0 while it
   * has none — Shapeshifter's "the last chosen number". Only a
   * `setBasePtFromCount` knows which permanent that is. */
  | "chosen-number"
  /** How many permanents this one sacrificed as it entered
   * (`CardDefinition.sacrificeOnEnter`, `GameObject.enteredDevoured`), 0 off
   * the battlefield — Wood Elemental's "equal to the number of Forests
   * sacrificed as it entered". Only a `setBasePtFromCount` knows which
   * permanent that is. */
  | "sacrificed-as-entered"
  /** How many counters of a kind are on this permanent — "power and toughness
   * are each equal to the number of lore counters on it" (Myth Realized, a
   * granted one). Only a `setBasePtFromCount` knows which permanent that is. */
  | { readonly countersOnThis: string }
  /** How many counters of a kind are on the permanent this token was created
   * with, in the stint that made it (`GameObject.createdWith`) — "this token's
   * power and toughness are each equal to the number of fade counters on
   * Saproling Burst". None once that permanent has left, and none for a copy of
   * the token, which wasn't created with it. Only a `setBasePtFromCount` knows
   * which token that is. */
  | { readonly countersOnMaker: string }
  /** The greatest mana value noted for this permanent this turn
   * (`GameObject.notedManaValue`, `StaticAbility.notesExiledManaValues`) —
   * Bell Borca, Spectral Sergeant's "power is equal to the greatest number
   * noted for it this turn". 0 before any is noted this turn, and off the
   * battlefield (its rulings). Only a `setBasePtFromCount` knows which
   * permanent that is. */
  | "greatest-noted-mana-value"
  | "cards-in-all-graveyards"
  /** How many cards are in its controller's hand (Psychosis Crawler) — its
   * owner's, off the battlefield. */
  | "cards-in-your-hand"
  /** Its controller's life total (its owner's off the battlefield) — Serra
   * Avatar's "power and toughness are each equal to your life total". A
   * negative life total sets a negative P/T: an effect that sets a
   * creature's power or toughness uses a negative result as it is (rule
   * 107.1b). */
  | "your-life-total"
  /** How many cards are in all players' hands together (Werewolf of
   * Ancient Hunger). */
  | "cards-in-all-hands"
  /** How many cards are in the hand of the opponent with the most (Adamaro,
   * First to Desire). */
  | "cards-in-largest-opponent-hand"
  /** Battlefield permanents matching a filter, a token stack counting as
   * every token in it (`permanentCount`) — Beanstalk Giant's "the number of
   * lands you control" is `{ countOf: { type: "land", controlledBy: "you" } }`.
   * The CDA's own object is counted when it matches, as the rules say. */
  | { readonly countOf: CardFilter }
  /** Cards in **all** graveyards matching a filter — Mortivore's "creature
   * cards in all graveyards". `ownedBy: "you"` narrows it to your own. */
  | { readonly countInGraveyard: CardFilter }
  /** How many counters of a kind its controller has — "power and toughness
   * are each equal to the number of experience counters you have" (Daxos the
   * Returned's Spirit). Its owner's off the battlefield. */
  | { readonly playerCounters: PlayerCounterKind }
  /** How many card types there are among cards in graveyards matching a
   * filter — Tarmogoyf's "power is equal to the number of card types among
   * cards in all graveyards" is `{ cardTypesInGraveyard: {} }` with
   * `plusToughness: 1`. See the `EffectAmount` of the same name. */
  | { readonly cardTypesInGraveyard: CardFilter }
  /** The greatest mana value among battlefield permanents matching a
   * filter, 0 with none — Karn, Legacy Reforged's "power and toughness are
   * each equal to the greatest mana value among artifacts you control" is
   * `{ greatestManaValueOf: { type: "artifact", controlledBy: "you" } }`
   * (itself among them, when it matches). `{X}` is 0 on the battlefield
   * (rule 202.3e). A mana value isn't a characteristic the layer fold
   * computes, so a CDA can read other permanents' without the dependency
   * problem a greatest *power* would have (AUTHORING §15). */
  | { readonly greatestManaValueOf: CardFilter }
  /** A sum, maximum or count of different values over permanents or
   * graveyard cards — the `EffectAmount` {@link AggregateSpec}. Awakened
   * Amalgam's "power and toughness are each equal to the number of
   * differently named lands you control" is `{ aggregate: "distinct", of:
   * "name", filter: { type: "land", controlledBy: "you" } }`. Its own
   * permanent counts when it matches. A power read here is the CDA
   * dependency problem of AUTHORING §15; names, mana values and types aren't.
   * Its set `in: "exiled-with-source"` is the face-up cards exiled with this
   * permanent in this stint (rule 607.2a): Living Lore's "each equal to the
   * exiled card's mana value", Sutured Ghoul's "the total power of the exiled
   * cards", Unlicensed Hearse's "the number of cards exiled with it" — none
   * once they've left exile, nor while it's off the battlefield.
   */
  | AggregateSpec
  /** The player aggregate (the `EffectAmount` `amongPlayers`), over the `of`
   * forms a static can answer — a life total (`{ lifeTotal: "each" }`) or a
   * battlefield count from each player's side (`{ countOf, forEachPlayer:
   * true }`): Malignus's "half the highest life total among your opponents,
   * rounded up" with `half`, Scourge of the Skyclaves's "20 minus the highest
   * life total among players" with `minus`. `test/object-sets.test.ts` keeps
   * every CDA on those forms. */
  | StaticPlayerAggregate
  /** Several counts added — "the number of Forests you control **plus** the
   * number of Treefolk you control" (Dauntless Dourbark), where one permanent
   * in both counts in each (unlike an aggregate's `plus`, which counts an
   * object two sets reach once). */
  | { readonly sum: readonly CountSpec[] }
  /** The first count minus the second, as the `EffectAmount` of the same
   * name — Roiling Horror's "your life total minus the life total of an
   * opponent with the most life" is `{ difference: ["your-life-total", {
   * amongPlayers: "greatest", of: { lifeTotal: "each" }, who:
   * "each-opponent" }] }`. Negative when the second is larger: a CDA that
   * sets power or toughness uses a negative result as it is (rule 107.1b).
   * The counts only a `setBasePtFromCount` knows (`"chosen-number"`,
   * `countersOnThis` …) read 0 inside one. */
  | { readonly difference: readonly [CountSpec, CountSpec] }
  /** Its controller's devotion to these colours (rule 700.5) — Anax,
   * Hardened in the Forge's "power is equal to your devotion to red" is `{
   * devotionTo: ["R"] }` with `only: "power"`. Two colours are "devotion to
   * [one] and [the other]": a symbol of either counts once. Devotion reads
   * mana costs, which no later layer changes (700.5a), so a CDA can read it
   * without a dependency problem; the CDA's own permanent counts. */
  | { readonly devotionTo: readonly Color[] }
  /** How many colours there are among the battlefield permanents matching a
   * filter, each once — Squawkroaster's "power is equal to the number of
   * colors among permanents you control" is `{ colorsAmong: { controlledBy:
   * "you" } }` with `only: "power"`, read in every zone (rule 604.3). Colours
   * are layer 5, so a P/T-setting CDA (layer 7a) reads them with no
   * dependency problem; its own permanent counts. See the `EffectAmount` of
   * the same name. */
  | { readonly colorsAmong: CardFilter }
  /** Domain — the number of basic land types among lands its controller
   * controls, 0 to 5 (Nishoba Brawler's "power is equal to the number of
   * basic land types among lands you control"). `characteristics.ts`'s
   * `basicLandTypesAmong`; see the `EffectAmount` of the same name. */
  | { readonly basicLandTypes: "you" }
  /** The number of creatures in its controller's party, 0 to 4 (rule 700.8 —
   * Archpriest of Iona's "power is equal to the number of creatures in your
   * party"). `characteristics.ts`'s `partySizeOf`; see the `EffectAmount` of
   * the same name. */
  | { readonly partySize: "you" }
  /** Its controller's running total this turn — Duelist of the Mind's "power
   * is equal to the number of cards you've drawn this turn" (`{ turnStat:
   * "cards-drawn" }` with `only: "power"`), read in every zone as a CDA is
   * (rule 604.3): in a hand, its owner's. See {@link TurnStat}. */
  | { readonly turnStat: TurnStat };

/**
 * A per-player running total the engine keeps for the current turn, readable
 * by a card as a condition ({@link StaticCondition}) or an amount
 * (`EffectAmount`'s `turnStat`).
 *
 * Deliberately a short list. These are the three the pool actually needs,
 * measured against the top 2000 cards and the top 500 commanders rather than
 * guessed: about ten cards each for the two life totals and three for draws.
 * Two candidates were dropped on the same evidence — "damage dealt this
 * turn" had no real users once the regex false-positives were read, and
 * "permanents that entered this turn" is a *per-object* question already
 * answered by `GameObject.enteredBattlefieldOnTurn`, not a count.
 *
 * Spells cast, creatures died and lands played are also tracked per turn,
 * but as their own `PlayerState` fields with their own conditions, and are
 * not folded in here: ~60 call sites read them, and moving those would be a
 * large mechanical change for no behaviour. `"spells-cast"` is the one
 * exception, and only as a *read* of `PlayerState.spellsCastThisTurn`, for
 * an amount ("1 life for each spell you've cast this turn").
 */
/** "Who [did this] this turn", of one player: their {@link TurnStat} has
 * reached `atLeast` (1) — "who cast a spell this turn" is `{ stat:
 * "spells-cast" }`, "who attacked with a creature this turn" `{ stat:
 * "attacked" }`. On a filter (`CardFilter.controllerThisTurn`) and on who a
 * static's prohibition binds (`PlayersWhoDid`). */
export interface TurnDid {
  readonly stat: TurnStat;
  readonly atLeast?: number;
}

/** `"spells-cast"` counts every spell the player cast this turn, countered or
 * not and whatever they controlled at the time (Aetherflux Reservoir). */
export type TurnStat =
  | "life-lost"
  | "life-gained"
  | "cards-drawn"
  | "spells-cast"
  /** Damage dealt to the player this turn, and the combat part of it —
   * "the number of opponents that were dealt combat damage this turn" (Tymna
   * the Weaver) is `{ playersWithTurnStat: "combat-damage-taken", who:
   * "each-opponent" }`. Damage, not life lost: prevented damage isn't dealt. */
  | "damage-taken"
  | "combat-damage-taken"
  /** The rest of `"damage-taken"`: damage dealt to the player this turn that
   * wasn't combat damage — Whiplash Wordsmith's "as long as an opponent was
   * dealt noncombat damage this turn". */
  | "noncombat-damage-taken"
  /** 1 once the player has declared an attacker this turn (raid). */
  | "attacked"
  /** How many different creatures the player has declared as attackers
   * this turn — Windbrisk Heights' "if you attacked with three or more
   * creatures this turn" (its ruling): one declared in two attack phases
   * counts once, one put onto the battlefield attacking never (rule 508.4 —
   * it was never declared). */
  | "attackers"
  /** Cards put into the player's graveyard from their hand or library this
   * turn — Welcome the Dead's X (discarded, milled, surveilled or cycled
   * away, whatever put them there). */
  | "cards-to-graveyard-from-hand-or-library"
  /** Cards that left the player's graveyard this turn, for anywhere — cast
   * or played from it, returned, exiled (Essence Anchor's "if a card left
   * your graveyard this turn"). */
  | "cards-left-graveyard"
  /** Times the player has tapped a land for mana this turn (rule 106.12) —
   * Desolation's "each player who tapped a land for mana this turn". */
  | "lands-tapped-for-mana"
  /** How many times the player has scried or surveilled this turn (rules
   * 701.22, 701.25) — "if you've scried or surveilled this turn" (Surveillance
   * Phantasm). A scry or surveil 0 isn't one. */
  | "scried-or-surveilled"
  /** How many times the player has surveilled this turn (rule 701.25) —
   * "as long as you've surveilled this turn" (Darkblade Agent). */
  | "surveilled"
  /** How many times the player has searched their own library this turn (rule
   * 701.23) — Archive Trap's "if an opponent searched their library this
   * turn". A search a static forbids isn't one. */
  | "own-library-searched"
  /** Cards the player owns put into exile this turn, from any zone, by anyone
   * — Ennis, Debate Moderator's "if one or more cards were put into exile this
   * turn" (`who: "any-player"`). Tokens and copies of spells aren't cards. */
  | "cards-put-into-exile"
  /** The mana the player has spent to cast spells this turn (rule 700.14,
   * expend). The "whenever you expend N" trigger is `{ on: "expend" }`. */
  | "mana-spent-on-spells"
  /** How many opponents the player has declared an attacker at this turn —
   * Militant Angel's "the number of opponents you attacked this turn", at any
   * combat of it. As melee's count (rule 702.121): whether or not those
   * creatures still attack, never one put onto the battlefield attacking, and
   * a planeswalker attacked isn't its controller. */
  | "opponents-attacked"
  /** The total power of the creatures the player declared as attackers this
   * combat, as they were declared (pack tactics' "if you attacked with
   * creatures with total power 6 or greater this combat"): what happens to
   * those creatures or their power afterwards doesn't change it, one put onto
   * the battlefield attacking never adds to it (rule 508.4), and it's 0 outside
   * the combat phase it was declared in. A negative power counts as itself
   * (rule 107.1b). */
  | "power-attacked-with-this-combat"
  /** Energy counters the player has paid or lost this turn — Blaster Hulk's
   * "for each {E} you've paid or lost this turn". */
  | "energy-paid-or-lost"
  /** Dilemmas the player has faced this turn (Star Trek: "you face a dilemma
   * as you choose one or more modes for a spell or ability") — Captain
   * Benjamin Sisko's "for each dilemma you've faced this turn", The
   * Caretaker's "if you faced a dilemma this turn". One a choice of a modal
   * spell's or ability's modes (rule 700.2), as the `faces-dilemma` trigger
   * counts them. */
  | "dilemmas-faced"
  /** Times the player has rolled the planar die this turn (Li'l Giri Saves
   * the Day): the special action's rolls and an effect's alike, though only
   * the first kind makes the next one cost more (rule 901.9). */
  | "planar-die-rolls"
  /** The player's life total as this turn began (`JournalTurn.began`) —
   * Sengir, the Dark Baron's "that player's life total as the turn began".
   * Not a running total but a value fixed when the turn began, before its
   * untap step: kept for a player who has since left the game. */
  | "life-as-turn-began"
  /** The cards in the player's hand as this turn began — Mindstorm Crown's
   * "if you had no cards in hand at the beginning of this turn". */
  | "cards-in-hand-as-turn-began"
  /** The untapped lands the player controlled as this turn began, before its
   * untap step — Power Surge's "the number of untapped lands they controlled
   * at the beginning of this turn" (its ruling: known even if Power Surge
   * wasn't on the battlefield then). */
  | "untapped-lands-as-turn-began"
  /** 1 if the player was the monarch as this turn began (rule 725), else 0 —
   * Knights of the Black Rose's "if you were the monarch as the turn began". */
  | "monarch-as-turn-began";

/**
 * Counters put on permanents this turn — the `countersPutThisTurn` amount and
 * the `counters-put-this-turn` condition. Every clause narrows it, and each
 * reads the permanent as the counters went on, so a creature that has since
 * left or changed hands still counts (`TurnHistory.countersPut`).
 *
 * `by` is who put them (default `"you"`): the controller of the effect, or the
 * permanent's own controller for counters it entered with (rule 122.6) —
 * replacement effects' extras included. `counter` is one kind (any by default):
 * Iridescent Hornbeetle's "each +1/+1 counter you've put on creatures under
 * your control this turn" is `{ counter: "+1/+1", onType: "creature",
 * onYours: true }`, Lord Jyscal Guado's "you put a counter on a creature this
 * turn" `{ onType: "creature" }`, Fairgrounds Trumpeter's "a +1/+1 counter was
 * put on a permanent under your control" `{ by: "any-player", counter: "+1/+1",
 * onYours: true }`.
 */
export interface CountersPutSpec {
  readonly by?: "you" | "any-player";
  readonly counter?: string;
  readonly onType?: CardType;
  readonly onYours?: true;
}

/**
 * A condition gating a static ability (rule 604.3 — "as long as …"). Evaluated
 * live every time characteristics are recomputed, from the perspective of the
 * static's own permanent (its controller is "you"). When false, the static
 * contributes nothing — no P/T, no keywords, no granted abilities, no cost
 * change. ROADMAP Phase 11 EG-3.
 *
 * The same union is also a triggered ability's intervening-if clause
 * ({@link TriggeredAbility.condition} — rule 603.4), where it's checked as the
 * trigger fires and again as it resolves.
 */
/** A player a condition asks about in place of its source's controller —
 * see the `of-player` condition. `"that-player"` is the player a trigger or
 * a `for-each-player` is about (the defending player of an attack trigger,
 * the player whose life changed …); `"active-player"` the player whose turn
 * it is ("at the beginning of each player's upkeep, if that player …"); a
 * target slot's player, or the controller of what a target slot points at.
 * `"defending-player"` is the player the source creature is attacking (rule
 * 802.2a — a planeswalker's controller, a battle's protector), so a static
 * can read it: Bouncing Beebles' "can't be blocked as long as defending
 * player controls an artifact". Nobody while the source isn't attacking. */
export type ConditionPlayer =
  | "that-player"
  /** The controller of the permanent the source is attached to, as it is now
   * — So Tiny's "as long as **its controller** has seven or more cards in
   * their graveyard". A static can ask this. Attached to nothing, nobody. */
  | "host-controller"
  | "active-player"
  | "defending-player"
  | { readonly target: number }
  | { readonly controllerOf: number };

/** A starting-life-total bound for `life-total`: the game's starting life
 * plus `startingPlus` (rule 103.4 — 20, or 40 in Commander). */
export interface LifeFromStarting {
  readonly startingPlus: number;
}

/** A per-player number a `player-compare` condition compares: life, cards
 * in hand, or how many permanents matching a filter the player controls
 * (the filter read with that player as its "you"), or speed — 0 for a player
 * with none (rule 702.179f): Spikeshell Harrier's "if that opponent's speed is
 * greater than each other player's speed" — or how many counters of a kind they
 * have: Raiders' Allegiance's "each player with the most point counters". */
export type ComparedStat =
  | "life"
  | "hand"
  | "speed"
  | { readonly controls: CardFilter }
  | { readonly playerCounters: PlayerCounterKind };

/** One fact of `CardDefinition.asCast`: a condition or a count, read from the
 * caster's side as the spell finishes being cast. */
export type AsCastFact = { readonly condition: StaticCondition } | { readonly amount: EffectAmount };

export type StaticCondition =
  /** You control at least `atLeast` permanents matching `filter` (Kird Ape —
   * "as long as you control a Forest"). A static's condition leaves its own
   * permanent out of the count (`ConditionOptions.includeSelf`); `countsSelf`
   * puts it back, for a count the printed text includes it in (Jetmir, Nexus
   * of Revels — "as long as you control three or more creatures", Jetmir being
   * one). Keep such a `filter` to type/subtype/colour clauses, which
   * `matchesFilter` answers without folding the source's own characteristics. */
  | {
      readonly kind: "controls";
      readonly filter: CardFilter;
      readonly atLeast: number;
      /**
       * "If you control **another** Wizard". A *static* ability's condition
       * already leaves its own permanent out (see `ConditionOptions`); this
       * is for a triggered ability's intervening-if and a `conditional`
       * effect, which count the source unless told not to. One permanent,
       * not one object: the rest of a token stack still counts.
       */
      readonly excludeSelf?: boolean;
      /** Leave out whatever target slot `excludeTarget` names — "if you
       * control a creature **other than that creature**". Only meaningful
       * where there are targets (a `conditional` effect); ignored on a
       * static ability. */
      readonly excludeTarget?: number;
      /** Leave out the object whose event fired the triggered ability asking
       * — Valakut, the Molten Pinnacle's "whenever a Mountain you control
       * enters, if you control at least five **other** Mountains": the one
       * entering doesn't count, and once it has left, the rest still do.
       * Only meaningful as a triggered ability's intervening-if. */
      readonly excludeTriggerObject?: boolean;
      /** Not the permanent the source is attached to — Favorable Destiny's
       * "as long as its controller controls **another** creature". */
      readonly excludeHost?: boolean;
      readonly countsSelf?: boolean;
      /** Count different names, not permanents — The Necrobloom's "if you
       * control seven or more lands **with different names**": several
       * permanents of one name count once (the ruling), and a permanent with
       * no name (face down) not at all. */
      readonly distinctNames?: boolean;
      /** Count only permanents that share one name (rule 201.2) — Endless
       * Atlas's "three or more lands with the same name": the most of them
       * with any one name, a permanent with two names (a Room with both doors
       * unlocked) in both groups, one with none (face down) in neither. */
      readonly sharingAName?: boolean;
      /** Count only permanents that share one creature type — Graxiplon's
       * "three or more creatures that share a creature type": the most of
       * them with any one type, a changeling counting for every type (rule
       * 702.73a). */
      readonly sharingACreatureType?: boolean;
      /** Count every player's permanents, not only yours — "if there are
       * **four or more creatures on the battlefield**" (Planar Collapse),
       * Harbor Serpent's "five or more Islands on the battlefield". The
       * filter is still read with you as its "you". */
      readonly anyController?: true;
    }
  /**
   * A sum or maximum over matching battlefield permanents compared against a
   * number — Finneas, Ace Archer's "if creatures you control have **total
   * power 10 or greater**" is `{ value: { aggregate: "sum", of: "power",
   * filter: { type: "creature", controlledBy: "you" } }, compare: { op:
   * "gte", n: 10 } }`. A token stack counts once per token in a sum.
   *
   * On a *static* ability the source's own value is left out, as every
   * board-scanning condition does (its characteristics are what is being
   * computed); a triggered ability and a `conditional` effect count it.
   */
  | {
      readonly kind: "aggregate";
      readonly value: AggregateSpec;
      /** `"prime"`: Zimone, All-Questioning's "you control a prime number of
       * lands". */
      readonly compare: NumCompare | "prime";
      /** Put the source back in a static's battlefield count, which otherwise
       * skips it (`ConditionOptions.includeSelf`): Hundred-Battle Veteran's
       * "counters among creatures you control" has its own. Keep the filter
       * to type/subtype/colour clauses, as `controls`' `countsSelf` says. */
      readonly countsSelf?: boolean;
    }
  /**
   * A most-common-color test (rule 105.2) over permanents: each is counted
   * once for each of its colors (a multicolored one for all of them, a
   * colorless or face-down one for none, a token stack once per token), the
   * source itself among them, read at layer 5 so a P/T static can ask without
   * looping. A color no permanent has isn't the most common of anything: with
   * no colored permanent at all, nothing passes.
   *
   * `color` asks about one color, or `"chosen"` the source's own choice as it
   * entered (`chooseOnEnter`): Ruham Djinn's "as long as white is the most
   * common color among all permanents or is tied for most common". `sharedBy`
   * asks instead whether an object has a most common color, "shares a color
   * with the most common color among all permanents or a color tied for most
   * common": `"attached"` the permanent this Aura enchants (Heroic Defiance),
   * `{ target: n }` a slot's target at resolution (Barrin's Unmaking). `among`
   * narrows the count: `nontoken`, and `chosenPlayer` for the permanents the
   * source's chosen player controls (`choosePlayerOnEnter` — Call to Arms).
   * `untied` fails on a tie ("… but isn't tied for most common").
   */
  | {
      readonly kind: "most-common-color";
      readonly color?: Color | "chosen";
      readonly sharedBy?: "attached" | { readonly target: number };
      readonly among?: { readonly nontoken?: true; readonly chosenPlayer?: true };
      readonly untied?: true;
    }
  /**
   * Every permanent on the battlefield matching `filter`, whoever controls
   * it and the source among them, has one color in common (rule 105.2) —
   * Common Cause's "nonartifact creatures get +2/+2 as long as they all
   * share a color": each may have others besides, but one must be on all of
   * them, so a colorless one breaks it (the ruling). Colors are read at
   * layer 5, so a P/T static can ask; keep `filter` to type, subtype and
   * color clauses. With nothing matching, nothing shares, and it fails.
   */
  | {
      readonly kind: "all-share-a-color";
      readonly filter: CardFilter;
    }
  /**
   * The source's own power / toughness / mana value is the greatest among
   * the permanents matching `filter` — "if ~'s power is **greater than each
   * other creature's power**" (`strict`, where a tie fails) or "~ has the
   * greatest power among creatures you control" (a tie still has the
   * greatest, rule-wise). Vacuously true when nothing else matches. Another
   * member of the source's own token stack is an "other" creature, and has
   * the same value.
   *
   * On a static ability the source's own value is read with that static's
   * condition switched off (the re-entrancy guard), so a static whose own
   * P/T grant would change the answer is not modeled.
   */
  | {
      readonly kind: "source-greatest";
      readonly of: AggregateOf;
      readonly filter: CardFilter;
      readonly strict?: boolean;
    }
  /**
   * You control **the** permanent matching `filter` with the greatest power
   * / toughness / mana value, **or one tied for it** — Thickest in the
   * Thicket's "if you control the creature with the greatest power or tied
   * for the greatest power": among every matching permanent on the
   * battlefield, whoever controls it, one of yours has a value no other
   * beats. False when you control none. `filter` is asked from your side
   * (`controlledBy` in it would narrow both halves — leave it out).
   */
  | {
      readonly kind: "controls-greatest";
      readonly of: AggregateOf;
      readonly filter: CardFilter;
    }
  /** *Some one* opponent controls at least `atLeast` permanents matching
   * `filter` (Defense of the Heart — "if an opponent controls three or more
   * creatures"). Each opponent is counted separately — three creatures spread
   * across two opponents doesn't satisfy `atLeast: 3`. `filter` is evaluated
   * with that opponent as its "you". needed-cards P7. */
  | {
      readonly kind: "opponent-controls";
      readonly filter: CardFilter;
      readonly atLeast: number;
      /** And no more than this many: Hagra Mauling's "if an opponent controls
       * **no** basic lands" is `{ atLeast: 0, atMost: 0 }` — some one opponent
       * whose own count is within the bounds. */
      readonly atMost?: number;
    }
  /** *Some one* opponent controls **more** permanents matching `filter` than
   * you do — Land Tax and Knight of the White Orchid's "if an opponent
   * controls more lands than you". Each opponent is compared on their own,
   * with that opponent as the filter's "you". Your side counts every matching
   * permanent you control, this one included. */
  | {
      readonly kind: "opponent-controls-more";
      readonly filter: CardFilter;
      /** Only the player whose turn it is, when that's an opponent — Keeper
       * of the Accord's "at the beginning of each opponent's end step, if
       * **that player** controls more creatures than you". */
      readonly activePlayerOnly?: boolean;
      /** At least this many more (default 1) — Isolated Watchtower's "an
       * opponent controls at least two more lands than you" is `by: 2`. */
      readonly by?: number;
    }
  /** Your opponents control at least `atLeast` permanents matching `filter`
   * *combined* (Turbulent Fen — "unless your opponents control eight or more
   * lands"; plural "opponents" sums across all of them, unlike the singular
   * "an opponent" of `opponent-controls`). `filter` is evaluated with each
   * permanent's own controller as its "you". needed-cards P17. */
  | {
      readonly kind: "opponents-control-total";
      readonly filter: CardFilter;
      readonly atLeast: number;
    }
  /**
   * You have at least `atLeast` opponents still in the game — the Battlebond
   * cycle's "unless you have two or more opponents" (Morphic Pool, Sea of
   * Clouds, ...), which is a check on the *table* rather than on any board.
   *
   * Players who have lost don't count, so a four-player game that has become
   * a duel stops satisfying it, which is what the printed card says.
   */
  | { readonly kind: "opponent-count"; readonly atLeast: number }
  /** It's your turn. */
  | { readonly kind: "your-turn" }
  /** It's your main phase, precombat or postcombat (rule 505) — Scotty, Miracle
   * Worker's "during your main phase, each card in your graveyard has beam me up". */
  | { readonly kind: "your-main-phase" }
  /** You've taken at most `atMost` turns this game, the one under way included
   * (`PlayerState.turnsTaken`: another player's turns don't count, an extra
   * turn of yours does). "Your first, second, or third turn of the game" also
   * says it's your turn, which `your-turn` beside it says (`FIRST_THREE_TURNS`
   * — Starting Town, Serra Avenger). */
  | { readonly kind: "turns-taken"; readonly atMost: number }
  /** This turn is an extra turn, whoever's it is (rule 500.7): "can't attack
   * during extra turns" (Medomai the Ageless). */
  | { readonly kind: "extra-turn" }
  /**
   * Your devotion (rule 700.5) to `colors`, inclusive bounds: the mana
   * symbols of those colours among the mana costs of permanents you control,
   * this one included. Two colours are "devotion to [one] and [the other]"
   * — a symbol that's either, or both (a `{W/B}`), counts once. A hybrid or
   * Phyrexian symbol counts for each of its colours; generic and `{X}` count
   * for none. The Theros Gods' "as long as your devotion to white is less
   * than five, Heliod isn't a creature" is `{ colors: ["W"], atMost: 4 }`
   * beside a `removeTypes: ["creature"]`; March of the Canonized's "if your
   * devotion to white and black is seven or greater" `{ colors: ["W", "B"],
   * atLeast: 7 }`. Altar of the Pantheon's `devotionBonus` adds to it.
   * Unlike the board-scanning conditions, the static's own permanent counts
   * (its rulings) — but not while it is entering: a replacement that judges
   * it as it enters is applied before it's on the battlefield (rule 614.12).
   */
  | {
      readonly kind: "devotion";
      readonly colors: readonly Color[];
      readonly atLeast?: number;
      readonly atMost?: number;
    }
  /** You have an enduring story (rule 702.195 — storied's designation):
   * "as long as you have an enduring story" (Fíli the Pathfinder), "if you
   * have an enduring story" (Balin, Loremaster). */
  | { readonly kind: "enduring-story" }
  /** You have the city's blessing (rule 702.131 — ascend's designation): "as
   * long as you have the city's blessing" (Dusk Charger), "if you have the
   * city's blessing" (Resplendent Griffin). */
  | { readonly kind: "citys-blessing" }
  /**
   * A player's speed (rule 702.179), inclusive bounds — 0 for a player with
   * none (702.179f). "Max speed — [ability]" and "if you have max speed" are
   * `atLeast: 4` (702.178a, 702.179e), "unless you have max speed" (Hazoret,
   * Godseeker) `atMost: 3`, the inherent ability's "if your speed is less
   * than 4" (702.179d) `atMost: 3`. `who` is `"you"` (default) or
   * `"that-player"`, the player a resolving effect is about — Outpace
   * Oblivion's "each player **who doesn't have max speed**", a
   * `for-each-player` over a `conditional`; only a resolution knows that
   * player, and anywhere else it's false.
   */
  | {
      readonly kind: "speed";
      readonly atLeast?: number;
      readonly atMost?: number;
      readonly who?: "you" | "that-player";
    }
  /**
   * A player has at least `atLeast` counters of a kind (rule 122.1) — you,
   * or *some one* opponent counted on their own: corrupted's "as long as an
   * opponent has three or more poison counters". See `PlayerState.counters`.
   * `"that-player"` is the player a resolving effect is about (the
   * `"that-player"` scope): impulse-exile's `whoseIf` — Ixhel, Scion of
   * Atraxa's "each opponent **who has three or more poison counters**". Only
   * a resolution knows that player; anywhere else it's false. Any other
   * {@link ConditionPlayer} names one player the same way: `{ controllerOf: 0 }`
   * is Bring the Ending's "if **its controller** has three or more poison
   * counters", the controller of the targeted spell.
   */
  | {
      readonly kind: "player-counters";
      readonly counter: HeldPlayerCounter;
      readonly who: "you" | "opponent" | ConditionPlayer;
      readonly atLeast: number;
      /** With `"that-player"`: still that player as they lose the game, for a
       * read that takes one who has left for nobody (`conditionPlayerOf`) —
       * Miss Highwater's "for as long as they have a contract counter, when
       * they lose the game". */
      readonly asTheyLeave?: true;
    }
  /** Who is the monarch (rule 720): you, or any opponent (Queen Marchesa's
   * "if an opponent is the monarch") — false while nobody is — or
   * `"nobody"`: "if there is no monarch" (M'Baku, Jabari Chieftain). */
  | { readonly kind: "monarch"; readonly who: "you" | "opponent" | "nobody" }
  /** You are the planar controller of a Planechase game (rule 311.5) — the
   * one player who may planeswalk (701.31a). What keeps "you may planeswalk"
   * (TARDIS) from asking anything it couldn't do; false in any other game. */
  | { readonly kind: "planar-controller" }
  /** "If you had [N] or more cards in your starting deck" (Whtz, the
   * Bibliophile): `PlayerState.startingDeckSize`, fixed at setup. False on a
   * board built by hand, which has no starting deck. */
  | { readonly kind: "starting-deck-size"; readonly atLeast: number }
  /** Who has the initiative (rule 726): you, or any opponent. False while
   * nobody does. */
  | { readonly kind: "initiative"; readonly who: "you" | "opponent" }
  /** Spells cast during the previous turn, whoever's it was — the Innistrad
   * werewolves' transform triggers (Hinterland Logger): `none` is "if no
   * spells were cast last turn", `byOnePlayerAtLeast: 2` "if a player cast
   * two or more spells last turn" — one player's, never several players'
   * together (the rulings). It looks at the whole previous turn, wherever the
   * source was then; on the game's first turn no spells were cast last turn.
   * Read from `GameState.spellsCastLastTurn`. */
  | { readonly kind: "spells-cast-last-turn"; readonly none?: true; readonly byOnePlayerAtLeast?: number }
  /** "If you've completed a dungeon" (rule 309.7): you've completed at least
   * one this game. `name` is "if you've completed **Tomb of Annihilation**"
   * (Acererak — under `not` for "haven't"). */
  | { readonly kind: "completed-dungeon"; readonly name?: string }
  /** How many cards are in your hand, inclusive bounds (Flubs, the Fool: "if
   * you have no cards in hand" is `atMost: 0`; hellbent the same). */
  | {
      readonly kind: "hand-size";
      readonly atMost?: number;
      readonly atLeast?: number;
      /** `"each-player"`: every player still in the game has a hand in
       * bounds — Howltooth Hollow's "if each player has no cards in hand".
       * Your own hand when absent. */
      readonly who?: "you" | "each-player";
      /** Only the cards matching this count — Land Grant's "if you have no
       * **land** cards in hand" (`atMost: 0`, `{ type: "land" }`). */
      readonly filter?: CardFilter;
    }
  /** How many cards are in a library, inclusive bounds: yours, or — with
   * `"any-player"` — some one player's still in the game, yours included
   * (Shelldock Isle: "if **a library** has twenty or fewer cards in it").
   * `compare` is a bound read as it applies, in a `conditional` effect:
   * Thassa's Oracle's "if X is greater than or equal to the number of cards
   * in your library" is `{ op: "lte", n: { amount: { devotionTo: "U" } } }`
   * (an `{ amount }` operand is bound by the resolution, and fails closed
   * anywhere else). */
  | {
      readonly kind: "library-size";
      readonly who: "you" | "any-player";
      readonly atMost?: number;
      readonly atLeast?: number;
      readonly compare?: NumCompare;
    }
  /**
   * "As long as **the top card of your library** is black" (Vampire
   * Nocturnus), "is a creature card" (Mul Daya Channelers): your library's
   * top card matches `filter`, read live — false with an empty library. It
   * asks whether or not anyone can see the card (the cards that print it
   * also say "play with the top card of your library revealed").
   */
  | {
      readonly kind: "library-top";
      readonly filter: CardFilter;
    }
  /**
   * A life total, inclusive bounds: Bilbo, Birthday Celebrant's "activate
   * only if you have 111 or more life" is `atLeast: 111`; "if you have at
   * most half your starting life total" is `atMost: "half-starting"`
   * (rounded down); "less than half their starting life total" is `atMost:
   * "below-half-starting"` — strictly under half, a fraction allowed, so a
   * starting 41's half is 20½ and 20 or less is under it (Anya, Merciless
   * Angel's ruling). `who` is `"you"` (default), `"opponent"` (some opponent
   * does), `"each-opponent"` (every opponent does) or `"that-player"` — the
   * player a trigger or a `for-each-player` is about, read as it resolves
   * (Ezio Auditore da Firenze's "if that player has 10 or less life").
   */
  | {
      readonly kind: "life-total";
      readonly who?: "you" | "opponent" | "each-opponent" | "that-player";
      /** `{ startingPlus: n }` is a bound on the starting life total (rule
       * 103.4): Righteous Valkyrie's "at least 7 life more than your starting
       * life total" is `atLeast: { startingPlus: 7 }`, Path of Bravery's
       * "greater than or equal to your starting life total" `{ startingPlus:
       * 0 }`, Cosmos Elixir's "greater than" `{ startingPlus: 1 }`. */
      readonly atLeast?: number | LifeFromStarting;
      readonly atMost?: number | "half-starting" | "below-half-starting" | LifeFromStarting;
    }
  /**
   * Another condition, read as though a different player were its "you" —
   * the player an effect or trigger is about. Ghirapur Orrery's "at the
   * beginning of each player's upkeep, if **that player** has no cards in
   * hand" is `{ player: "active-player", condition: { kind: "hand-size",
   * atMost: 0 } }`; Septic Rats' "if **defending player** is poisoned" is
   * `"that-player"` (an attack trigger's "that player" is the defending
   * player) over `player-counters`; Hidetsugu's Second Rite's "if **target
   * player** has exactly 10 life" is `{ target: 0 }`; Depopulate's "each
   * player **who controls** a multicolored creature" is a `for-each-player`'s
   * `whoIf` of `"that-player"` over `controls`.
   *
   * Everything the inner condition reads as "you" becomes that player:
   * their hand, life, graveyard, counters, turn stats, what they control
   * (and a filter's `controlledBy: "you"`), and "an opponent" is one of
   * *theirs*. Meant for a player's state; a condition about the source
   * itself (`source`, `self-kicked`) has no business inside one.
   *
   * False when the player isn't there to ask about: no "that player" known
   * (a static ability has none), an empty or non-player target slot, or, for a
   * static ability or a target, a player who has left the game. A triggered
   * ability or an effect reads that player as they last were (rule 800.4i).
   */
  | {
      readonly kind: "of-player";
      /** `"an-opponent"`: it holds for at least one opponent still in the game
       * — Guul Draz Specter's "as long as an opponent has no cards in hand" —
       * or who has left it, where what's asked is what they did (`asksWhatWasDone`,
       * Ravenous Trap).
       * `"a-player"`: for at least one player still in the game, you included
       * — Thoughtbound Primoc's "if a player controls more Wizards than each
       * other player". `"an-attacked-player"`: for at least one player a
       * creature **you** control is attacking now — the player, not their
       * planeswalker or battle (rules 506.3, 508.3a) — Undercellar Sweep's
       * "if you or **a player you're attacking** has the initiative". */
      readonly player: ConditionPlayer | "an-opponent" | "a-player" | "an-attacked-player";
      readonly condition: StaticCondition;
    }
  /**
   * One number of yours compared against other players' — Akuta, Born of
   * Ash's "if you have **more cards in hand than each opponent**" is `{
   * stat: "hand", compare: "more", than: "each-opponent" }`; Sunset
   * Revelry's "if **an opponent has more life than you**" is `{ stat:
   * "life", compare: "fewer", than: "an-opponent" }` (you have fewer than
   * some opponent); Robber of the Rich's "if **defending player has more
   * cards in hand than you**" is `{ stat: "hand", compare: "fewer", than:
   * "that-player" }`. Under `of-player`, "you" is that player: Rivalry's "if
   * that player controls more lands than each other player". In a
   * free-for-all every other player is an opponent (rule 102.3), so "each
   * other player" is `"each-opponent"`.
   *
   * `compare` is `"more"` (strictly), `"fewer"` (strictly), or `"at-least"`
   * — "the most", ties included (Tectonic Hellion's "each player who
   * controls the most lands": every player tied for most). Against
   * `"each-opponent"` it must hold against every opponent still in the game
   * (and there must be one); against `"an-opponent"`, against some one of
   * them; against a `ConditionPlayer`, against that player (false when
   * there's none, or it's you).
   *
   * `"within"`: the difference is `by` or less, either way, read as the
   * numbers actually are (a negative life total too, the ruling) — Psychic
   * Transfer's "if the difference between your life total and target
   * player's life total is 5 or less".
   */
  | {
      readonly kind: "player-compare";
      readonly stat: ComparedStat;
      readonly compare: "more" | "fewer" | "at-least" | "within";
      readonly by?: number;
      readonly than: "each-opponent" | "an-opponent" | ConditionPlayer;
    }
  /** At least `atLeast` cards in exile, every player's (face-down ones
   * included; tokens aren't cards) — Ketramose, the New Dawn's "unless there
   * are seven or more cards in exile". `filter` narrows them, from this
   * permanent's controller's side ("cards your opponents own in exile"). */
  | { readonly kind: "cards-in-exile"; readonly atLeast: number; readonly filter?: CardFilter }
  /** Threshold (rule 702.27) — seven or more cards in your graveyard. */
  | { readonly kind: "threshold" }
  /** "If it's night" / "if it's day" (rule 731.1): the game has that
   * designation now — neither before it first becomes day or night. Wolf
   * Strike. */
  | { readonly kind: "day-night"; readonly is: "day" | "night" }
  /** Coven (Midnight Hunt's ability word): "if you control three or more
   * creatures with different powers" — at least three distinct powers among
   * the creatures you control, read as it's checked. Identical tokens in a
   * stack share one power. */
  | { readonly kind: "coven" }
  /** At least `atLeast` cards in your graveyard matching `filter` — Oversold
   * Cemetery's "if you have four or more creature cards in your graveyard".
   * Threshold is this with seven and no filter. */
  | {
      readonly kind: "cards-in-graveyard";
      readonly atLeast: number;
      readonly filter?: CardFilter;
      /** Whose graveyard: yours (omitted); `"an-opponent"` — at least one
       * opponent still in the game has that many in theirs, each graveyard
       * counted on its own (Zendikar Rising's "if an opponent has eight or
       * more cards in their graveyard" — Blackbloom Rogue); `"any-player"` —
       * any one graveyard, yours included (Visions of Beyond's "if a
       * graveyard has twenty or more cards in it"); `"that-player"` — the
       * graveyard of the player a count over players is reading (Master's
       * Councillors' "+2/+0 for each graveyard with seven or more cards in
       * it", `grantPtPerCount.players`); false with no such player. */
      readonly whose?: "an-opponent" | "any-player" | "that-player";
      /** Leave out the card asking, when it's in that graveyard — Proft,
       * Sinister Mastermind's "seven or more cards in your graveyard", cast
       * from there, wants seven others (the ruling). For the total across
       * every graveyard, see `aggregate`'s `"count"` `in: "graveyards"` (Avatar
       * of Woe). */
      readonly excludeSelf?: boolean;
    }
  /** Delirium (rule 702.120) — four or more *card types* among the cards in
   * your graveyard. Counts distinct types, not cards: one artifact creature
   * is two of the four. A card's printed types are what count — layer
   * effects don't reach a graveyard. */
  | { readonly kind: "delirium" }
  /** You have a full party (rule 700.8c) — a Cleric, a Rogue, a Warrior and a
   * Wizard among the creatures you control, each a different creature (a
   * changeling fills any one role). `characteristics.ts`'s `partySizeOf`. */
  | { readonly kind: "full-party" }
  /** "If two or more players have lost the game" (Hot Pursuit). */
  | { readonly kind: "players-lost"; readonly atLeast: number }
  /** Metalcraft — you control three or more artifacts, the source among
   * them when it is one (a static counts its own permanent here). */
  | { readonly kind: "metalcraft" }
  /**
   * A per-turn running total reached `atLeast` (Y'shtola: "if a player lost
   * 4 or more life this turn"; The Gaffer: "if you gained 3 or more life
   * this turn"; Bloodchief Ascension: "if an opponent lost 2 or more").
   *
   * `who` is what the printed wording turns on, and getting it wrong
   * silently changes the card: **any-player** includes you (Y'shtola),
   * **opponent** is satisfied by any single opponent counted on their own
   * (not the sum), and **you** is only your own total. `atLeast: 1` is the
   * plain "lost life this turn".
   */
  | {
      readonly kind: "turn-stat";
      readonly stat: TurnStat;
      readonly who: "you" | "opponent" | "any-player";
      readonly atLeast: number;
    }
  /** A creature died this turn (Liliana's Devotee). Reads the journal's
   * `died` (any player's). */
  | { readonly kind: "creature-died-this-turn" }
  /**
   * Where the turn is — "activate only during combat" (`duringCombat`),
   * "during your end step" (`steps: ["end"]` with a `your-turn` elsewhere),
   * "if it's the **first combat phase** of the turn" (Karlach, Fury of
   * Avernus: `combatPhase: 1`), "your **second main phase**" (`mainPhase:
   * 2`). Every clause given has to hold. The phase counts include the one
   * under way, extra combat and main phases counted in turn order.
   */
  | {
      readonly kind: "turn-structure";
      readonly steps?: readonly Step[];
      readonly duringCombat?: boolean;
      readonly combatPhase?: number;
      readonly mainPhase?: number;
      /** "If it's the **first end step** of the turn" (Y'shtola Rhul:
       * `endStep: 1`): in an end step, this one of the turn's — an additional
       * end step counts as the next (rule 500.9). */
      readonly endStep?: number;
      /** "Cast this spell only after combat" (rule 506.8d): the turn's first
       * combat phase has ended. Never in a turn that hasn't had one. */
      readonly afterCombat?: true;
    }
  /**
   * Something of a {@link TurnHistory} list happened this turn at least
   * `atLeast` times (default 1): "if another Human entered the battlefield
   * under your control this turn" (Éowyn, Shieldmaiden: `{ what: "entered",
   * filter: { subtype: "Human" }, excludeSelf: true }`), "if a creature died
   * under your control this turn", "if you descended this turn"; revolt's
   * "if a permanent you controlled left the battlefield this turn" is `{
   * what: "left" }`, and void's "if a nonland permanent left the battlefield
   * this turn" `{ what: "left", who: "any-player", filter: { notTypes:
   * ["land"] } }`. `who` is whose (default `"you"`); `filter` narrows the
   * objects — one that has left the battlefield as it last existed there, a
   * card put into a graveyard as it is now; `excludeSelf` leaves this
   * permanent out ("another"). `"discarded"` is the cards a player discarded
   * ("if you've discarded a card this turn" — Gilt-Blade Prowler);
   * `"to-graveyard"` everything put into a player's graveyard, narrowed by
   * the zone it came from (`from` / `notFrom`, as `JournalOrigin` says):
   * "if an artifact or creature was put into a graveyard from the
   * battlefield this turn" (Ichor Shade: `{ what: "to-graveyard", who:
   * "any-player", from: ["battlefield"], filter: { typesAnyOf: ["artifact",
   * "creature"] } }`), "if three or more cards were put into your graveyard
   * from anywhere other than the battlefield this turn" (Dimir Strandcatcher:
   * `notFrom: ["battlefield"], atLeast: 3`).
   */
  /**
   * Sources a player controlled dealt at least `atLeast` damage this turn —
   * Ojer Axonil's Temple of Power: "activate only if **red sources you
   * controlled dealt 4 or more noncombat damage** this turn" (`{ colors:
   * ["R"], combat: false, atLeast: 4 }`). `who` is the controller (default
   * `"you"`), `combat` narrows the kind of damage, and `colors` the sources
   * — ones that were at least one of these colours as they dealt it.
   */
  | {
      readonly kind: "damage-dealt-this-turn";
      readonly who?: "you" | "opponent" | "any-player";
      readonly combat?: boolean;
      readonly colors?: readonly Color[];
      /** Only what was dealt to this permanent, in its stint: "if 4 or more
       * damage was dealt to it this turn" (the Zuberas, `who: "any-player"`). */
      readonly toSelf?: true;
      /** Only what this object dealt, in the stint it's in or last had (rule
       * 400.7) — to anything, combat damage included: Chandra, Fire of
       * Kaladesh's "if Chandra has dealt 3 or more damage this turn" (`who:
       * "any-player"`, whoever controlled her as she dealt it). */
      readonly bySelf?: true;
      /** Only what was dealt to this player (not a permanent of theirs) —
       * Vessel of the All-Consuming's "if it has dealt 10 or more damage to
       * **that player** this turn" (`bySelf`, `against: "that-player"`, the
       * player its trigger's damage was dealt to). Nobody to name, it doesn't
       * hold. */
      readonly against?: ConditionPlayer;
      /** One source dealt it all: the most any one source dealt this turn —
       * all of it, though it was dealt at different times and to different
       * things — reaches `atLeast`, rather than the sum of every source's.
       * Dragon Cultist's "if **a source** you controlled dealt 5 or more
       * damage this turn" (its ruling). Each object in each stint is its own
       * source (rule 400.7), and the tokens of a stack that dealt damage as
       * one share what it dealt. */
      readonly oneSource?: true;
      readonly atLeast: number;
    }
  | {
      readonly kind: "turn-history";
      readonly what: JournalWhat;
      /** Which turns it reads (`journal.ts`'s `JournalWindow`): this one by
       * default; `"last-turn"` for "if you lost life last turn". */
      readonly window?: JournalWindow;
      readonly who?: "you" | "opponent" | "any-player";
      /** One named player's history in place of `who`'s — Tunnel Ignus's
       * "whenever a land enters under an opponent's control, if **that
       * player** had another land enter the battlefield under their control
       * this turn" (`{ what: "entered", of: "that-player", filter: { type:
       * "land" }, atLeast: 2 }`: the land that fired it is one of the two).
       * Nobody to name, it doesn't hold. */
      readonly of?: ConditionPlayer;
      readonly filter?: CardFilter;
      readonly atLeast?: number;
      readonly excludeSelf?: boolean;
      /** Only this permanent, in the stint it's in or last had: Wave of Rats'
       * "if **it** dealt combat damage to a player this turn" (`what:
       * "combat-damaged-by"`, `who: "any-player"`). */
      readonly selfOnly?: boolean;
      /** Only the permanent this one is attached to now, in its current
       * stint: Shape of the Wiitigo's "if **it** [enchanted creature]
       * attacked or blocked since your last upkeep" (`what: "attackers"` or
       * `"blockers"`, `who: "any-player"`, `window: "since-your-last-upkeep"`).
       * Attached to nothing, it doesn't hold. */
      readonly attachedOnly?: true;
      /** For a view about what was done to something (`"crewers"`, whose
       * `filter` reads the Vehicle): only the entries whose doer matched this
       * as it was then — Adrestia's "if **an Assassin** crewed it this turn"
       * (`{ what: "crewers", who: "any-player", selfOnly: true, doneBy: {
       * subtype: "Assassin" } }`), each crewer as it was tapped (702.122c),
       * though it has left or changed since. */
      readonly doneBy?: CardFilter;
      /** Only what a spell or ability you (`"you"`) or an opponent of yours
       * (`"opponent"`) controlled did — Cobra Trap's "if a noncreature
       * permanent under your control was destroyed this turn by a spell or
       * ability an opponent controlled" (`{ what: "destroyed", filter: {
       * notTypes: ["creature"] }, by: "opponent" }`). Only the views whose
       * entries say who did it (`"destroyed"`'s effect destructions,
       * `"countered"` — Summoning Trap's "if a creature spell you cast this
       * turn was countered by a spell or ability an opponent controlled"). */
      readonly by?: "you" | "opponent";
      /** Only the entries about counters of this kind (`"counters-put"`,
       * `"counters-removed"`) — Churning Reservoir's "if an **oil** counter
       * was removed from a permanent you controlled this turn" (`{ what:
       * "counters-removed", counter: "oil" }`). */
      readonly counter?: string;
      readonly from?: readonly ZoneType[];
      readonly notFrom?: readonly ZoneType[];
      /** Only what was done to this player — an attack at them (the player,
       * not a planeswalker or battle of theirs), damage dealt to them: Ramses,
       * Assassin Lord's "if they were attacked this turn by an Assassin you
       * controlled" (`{ what: "attackers", filter: { subtype: "Assassin" },
       * against: "that-player" }`, the attacker matched as it was declared,
       * its controller then `who`). Nobody to name, it doesn't hold. */
      readonly against?: ConditionPlayer;
    }
  /**
   * A player declared a creature attacking you during their last turn — the
   * most recent one they took: the player, not a planeswalker of yours, and
   * never a creature put onto the battlefield attacking (the O-Kagachi,
   * Vengeful Kami ruling). Avenge's "if a player attacked you during their last
   * turn" has no `by`, some player still in the game; O-Kagachi's "if that
   * player attacked you …" is `by: "that-player"`.
   */
  | { readonly kind: "attacked-you-last-turn"; readonly by?: ConditionPlayer }
  /**
   * `of` has an opponent still in the game who isn't being attacked — no
   * creature is attacking that player now (rule 506.3: the player, not a
   * planeswalker or battle of theirs) — other than you with `another`:
   * Suppressor Skyguard's "whenever a player attacks you, if that player has
   * another opponent who isn't being attacked" (`{ of: "active-player",
   * another: true }`, the attacking player being the active one, 506.2).
   */
  | { readonly kind: "unattacked-opponent"; readonly of: ConditionPlayer; readonly another?: true }
  /**
   * "**You're attacking two or more opponents**" (Nemesis Phoenix): it's your
   * combat, and at least `atLeast` of your opponents are being attacked — the
   * players, not their planeswalkers or battles (rule 802.4 tells the two
   * apart), declared attacked this combat or attacked by a creature put onto
   * the battlefield attacking (`combat/attacked.ts`'s `playersBeingAttacked`).
   */
  | { readonly kind: "attacking-opponents"; readonly atLeast: number }
  /** At least `atLeast` (default 1) counters put this turn, as
   * {@link CountersPutSpec} narrows them — "if you put a counter on a creature
   * this turn" (Lord Jyscal Guado). */
  | ({ readonly kind: "counters-put-this-turn"; readonly atLeast?: number } & CountersPutSpec)
  /** The source's controller created a token this turn (Idol of Oblivion). */
  | { readonly kind: "created-token-this-turn" }
  /**
   * The source's controller has rolled at least `atLeast` (default 1) dice
   * this turn that pass `die` (every die when absent), counted die by die
   * (rule 706; `diceRolledThisTurn`): The Space Family Goblinson's "as long as
   * you've rolled three or more dice this turn" is `{ atLeast: 3 }` — three
   * rolled at once are three, its ruling — and Eelectrocute's "as long as
   * you've rolled a 6 this turn" `{ die: { atLeast: 6, atMost: 6 } }`, a 6 on
   * any kind of die (its ruling). A die's result is its modifier included
   * (706.2); an ignored die never happened (706.6).
   */
  | { readonly kind: "dice-rolled-this-turn"; readonly atLeast?: number; readonly die?: DieTest }
  /** The source's controller attacked with a commander this turn — declared
   * one an attacker, any player's (Neriv, Crackling Vanguard's "during any
   * turn you attacked with a commander, you may play those cards"). */
  | { readonly kind: "attacked-with-commander-this-turn" }
  /** The source's controller cast a spell from a graveyard or activated an
   * ability of a card in a graveyard this turn (Laboratory Drudge). */
  | { readonly kind: "used-graveyard-this-turn" }
  /** At least `atLeast` cards have been exiled with the source (an `exile {
   * linked }` — rule 607.2a) in the battlefield stint it's in, ever, though
   * they've left exile since — Colfenor's Urn's "if three or more cards have
   * been exiled with this artifact" (its ruling: "over the course of the
   * entire game"). False for a source not on the battlefield. See
   * `GameObject.exiledWithCount`. */
  | {
      readonly kind: "exiled-with-source";
      readonly atLeast: number;
      /** Counts the cards in exile with it **now**, not ever — "if a card is
       * exiled with it" (Redemptor Dreadnought) — narrowed by `filter`. */
      readonly now?: true;
      readonly filter?: CardFilter;
      /** With `now`: `atLeast` counts the **card types** among them, not the
       * cards — Keen-Eyed Curator's "four or more card types among cards exiled
       * with this creature" (rule 205.2a; supertypes and subtypes aren't). A
       * card exiled face down has none (406.3a). */
      readonly cardTypes?: true;
    }
  /** The negation of another condition — Titan Hunter's "**if no creatures
   * died this turn**". Cheaper than a `no-` variant of every condition, and
   * it composes. */
  | { readonly kind: "not"; readonly of: StaticCondition }
  /** Every one of these holds — "at the beginning of your second main phase,
   * if you attacked this turn" (Michelangelo, the Heart) is a `turn-structure`
   * and a `turn-stat` together. */
  | { readonly kind: "all"; readonly of: readonly StaticCondition[] }
  /** At least one of these holds — void's "if a nonland permanent left the
   * battlefield this turn **or** a spell was warped this turn" (Elegy
   * Acolyte): a `turn-history` `left` over every player and a
   * `cast-this-turn` `{ castVia: "warp" }` over every player. */
  | { readonly kind: "any"; readonly of: readonly StaticCondition[] }
  /**
   * "If you've cast a creature spell this turn": how many of the spells a
   * player — `"you"` by default, or each opponent's, or anyone's — has cast
   * this turn match `filter`, each read as it was cast
   * (`PlayerState.spellsCastThisTurnAs`). At least `atLeast` (default 1),
   * at most `atMost` if given. Eshki Dragonclaw's "both a creature spell and
   * a noncreature spell" is two of these under `all`.
   */
  /** "If you've committed a crime this turn" (rule 700.13 —
   * the journal's `crime` entries). */
  | { readonly kind: "committed-crime-this-turn" }
  | {
      readonly kind: "cast-this-turn";
      readonly who?: "you" | "opponent" | "any";
      readonly filter?: CardFilter;
      readonly atLeast?: number;
      readonly atMost?: number;
    }
  /**
   * The spell whose casting fired this triggered ability is its caster's
   * **first** spell this turn matching one of `anyOf` — Alania, Divergent
   * Storm's "if it's the first instant spell, the first sorcery spell, or
   * the first Otter spell other than Alania you've cast this turn". Each
   * spell is read as it was cast (`PlayerState.spellsCastThisTurnAs`), so a
   * later spell cast in response doesn't change the answer on resolution.
   * `otherThanSource` leaves the ability's own card out of the count of
   * earlier ones ("other than Alania"). Only a cast trigger's intervening-if
   * can answer it; anywhere else it's false.
   */
  | {
      readonly kind: "trigger-spell-first";
      readonly anyOf: readonly { readonly filter: CardFilter; readonly otherThanSource?: boolean }[];
    }
  /**
   * Increment's intervening-if (rule 702.191a): "if this permanent is a
   * creature and the amount of mana spent to cast that spell is greater than
   * this creature's power or this creature's toughness". The spell is the one
   * whose casting fired the ability — what was spent on it there, if it has
   * left the stack (countered in response) — against the source's power and
   * toughness now: as it triggers, and again as it resolves, when a source
   * that has left the battlefield (or come back as a new object) is no
   * longer "this creature". Only a cast trigger's intervening-if can answer
   * it (the `increment` helper); anywhere else it's false.
   */
  | { readonly kind: "increment" }
  /**
   * You've cast at least `atLeast` spells named `named` this game
   * (`PlayerState.spellNamesCastThisGame` — a copy isn't cast). Approach of
   * the Second Sun's "you've cast **another** spell named Approach of the
   * Second Sun this game", asked as it resolves alongside "if this spell was
   * cast", is `atLeast: 2`: the spell resolving was one of them.
   */
  | { readonly kind: "spells-cast-this-game"; readonly named: string; readonly atLeast: number }
  /**
   * "If this spell is the first spell you've cast this game": as a
   * `freeCastIf` (Once Upon a Time), asked as it's cast, you've cast none
   * yet; on resolution (First Contact's "you gain 2 life"), this spell was
   * cast — a copy never was — and no spell of yours was cast before it, so
   * one cast in response doesn't change the answer.
   */
  | { readonly kind: "first-spell-this-game" }
  /**
   * You've been dealt combat damage this game by a creature with this name,
   * as it was named then, whoever controlled it (the journal's
   * `combatDamagedBy`, kept all game). Gollum, Obsessed Stalker's "each
   * opponent dealt combat damage this game by a creature named Gollum,
   * Obsessed Stalker" asks it of each opponent: a `for-each-player` over
   * `"each-opponent"` whose effect is a `conditional` on this inside
   * `of-player` `"that-player"`.
   */
  | { readonly kind: "combat-damaged-this-game"; readonly byCreatureNamed: string }
  /**
   * You've cycled a card named `named` at least `atLeast` times this game,
   * any card of that name each time (the journal's `cycledNames`, kept all
   * game) — Yidaro, Wandering Monster's "if you've cycled a card named
   * Yidaro, Wandering Monster four or more times this game", asked as its
   * cycle trigger resolves, that cycle among them.
   */
  | { readonly kind: "cycled-this-game"; readonly named: string; readonly atLeast: number }
  /** The source's `chosenOnEnter` label equals `value` — Frontier Siege's
   * "Khans" / "Dragons" halves. Which abilities the permanent has, not an
   * "if" of the ability's: on a triggered ability it gates the triggering,
   * and holds as the ability resolves once the source has left (rule 113.7a
   * — Mirrodin Besieged destroyed in response still makes them lose). */
  | { readonly kind: "chosen-on-enter"; readonly value: string }
  /** An opponent of the source's controller has lost life this turn (Theater
   * of Horrors). Reads each player's life lost this turn (the journal) as `> 0`. */
  | { readonly kind: "opponent-lost-life-this-turn" }
  /** Portal's "Cast this spell only during the declare attackers step and
   * only if **you've been attacked this step**": it's a declare attackers
   * step, and a creature was declared attacking you — the player, not a
   * planeswalker of yours, and not one put onto the battlefield attacking
   * (rule 508.3b's "is attacked") — as this combat's attackers were
   * declared. It stays true though that creature has left combat since.
   * See `PlayerState.attackedInCombat`. */
  | { readonly kind: "attacked-this-step" }
  /** "Cast this spell only before attackers are declared" (Master Warcraft):
   * before the turn's first declare attackers step begins, its ruling says. */
  | { readonly kind: "before-attackers-declared" }
  /**
   * The object whose event fired the *triggered ability* currently resolving
   * matches `filter` — Akoum Hellkite's "Whenever a land you control enters,
   * … If that land is a Mountain, [it] deals 2 damage instead".
   *
   * Meaningful in a triggered ability: inside a `conditional` effect, or as
   * the ability's own intervening-if `condition` ("whenever a creature you
   * control dies, if it was a Bear, …" — rule 603.4, asked as it triggers
   * and again as it resolves about the same object). A *static* ability has
   * no triggering object and this is always false there. A triggering
   * permanent that has left the battlefield since is matched as it last
   * existed there (rule 608.2h — "if it was a Saproling").
   */
  | { readonly kind: "trigger-object"; readonly filter: CardFilter }
  /**
   * One amount against another, each read the way the ability reads an amount
   * — Liberator, Urza's Battlethopter's "if the amount of mana spent to cast
   * that spell is greater than Liberator's power", ED-E, Lonesome Eyebot's "if
   * the number of attacking creatures is greater than the number of quest
   * counters on ED-E". As they stand: a comparison isn't a calculation that
   * rule 107.1b turns to zero, so a power of −1 is below 0.
   *
   * Meaningful in a triggered ability, as its intervening-if `condition` (rule
   * 603.4, asked as it triggers and again as it resolves) or inside a
   * `conditional` effect. A *static* ability has nothing to read them in and
   * this is always false there.
   */
  | {
      readonly kind: "amounts";
      readonly left: EffectAmount;
      readonly op: NumCompare["op"];
      readonly right: EffectAmount;
    }
  /**
   * An amount is odd or even (zero is even, -1 odd), read as the ability
   * reads an amount: Chaos Moon's "count the number of permanents. **If the
   * number is odd**, …" (`{ kind: "amount-parity", amount: { countOf: {} },
   * parity: "odd" }`), Chaos Lord's "if the number of permanents is even".
   * Where `amounts` is answered — a triggered ability's intervening-if or a
   * `conditional` inside it; false on a static ability.
   */
  | {
      readonly kind: "amount-parity";
      readonly amount: EffectAmount;
      readonly parity: "odd" | "even";
    }
  /**
   * The object in target slot `index` matches `filter` — Scavenging Ooze's
   * "Exile target card from a graveyard. **If it was a creature card**, put a
   * +1/+1 counter on this creature and you gain 1 life."
   *
   * Like `trigger-object`, only meaningful inside a `conditional` effect,
   * where the resolution context knows the chosen targets; always false on a
   * static ability. A target that was a permanent and has left the
   * battlefield since is matched as it last existed there (rule 608.2h); any
   * other target — a card targeted in a graveyard — as it is now.
   *
   * `now`: the target as it is now wherever it went, a permanent included —
   * Deicide's "exile target enchantment. If **the exiled card** is a God
   * card": a Theros God that wasn't a creature on the battlefield had no
   * creature type there (rule 205.1b), but is a God card in exile.
   *
   * `cardTypes`: and the **card** it is has one of these types as printed,
   * whatever the permanent is on the battlefield — face down, a copy, or
   * changed by an effect. Hauntwoods Shrieker's "Reveal target face-down
   * permanent. **If it's a creature card**, you may turn it face up" is
   * `{ kind: "target", index: 0, filter: { faceDown: true }, cardTypes:
   * ["creature"] }`: a face-down permanent is always a creature (rule
   * 708.2a), so `filter` can't ask; its ruling has the answer consider only
   * the printed card (March of the Machines doesn't make a face-down
   * artifact card one). A double-faced card is its front face; a token is no
   * card (rule 111.6).
   */
  | {
      readonly kind: "target";
      readonly index: number;
      readonly filter: CardFilter;
      readonly now?: true;
      readonly cardTypes?: readonly CardType[];
    }
  /**
   * Slot `index`'s target is still legal as the spell or ability resolves
   * (rule 608.2b) — a player or an object alike. Witness the Future's
   * "target player shuffles up to four target cards from their graveyard
   * into their library": with the player gone illegal, they do nothing, and
   * the cards stay where they are (its ruling). Only a resolution can
   * answer it.
   */
  | { readonly kind: "target-legal"; readonly index: number }
  /**
   * A target was chosen for slot `index` of the resolving spell or ability —
   * still true once that target has become illegal (rule 608.2b), false only
   * for an optional slot left empty. The Earth Crystal's "distribute two
   * +1/+1 counters among one or two target creatures you control": with two
   * chosen, each gets one however they fare by resolution, and one found
   * illegal loses its counter rather than passing it on (the ruling). Only
   * meaningful inside a `conditional` effect.
   */
  | { readonly kind: "target-chosen"; readonly index: number }
  /** What was spent to activate the ability resolving (rules 602.2b, 608.2):
   * Jetmir's Fixer's "if mana from a Treasure was spent to activate this
   * ability". Only an effect's condition; nothing paid for a static. */
  | { readonly kind: "ability-mana-spent"; readonly clauses: readonly ManaSpentClause[] }
  /** You have at least `atLeast` unspent mana (rule 106.4), of `type` if given:
   * Ozai's "as long as you have six or more unspent mana". */
  | { readonly kind: "unspent-mana"; readonly atLeast: number; readonly type?: ManaType }
  /**
   * "If that object is ...": whether one object matches, read as the ref
   * reads it (rule 608.2h): "if the sacrificed creature was a Thrull" (`{ paid:
   * "sacrificed" }`), "if that Equipment was attached to a creature" (`{
   * hostOf: 0 }`). False with nothing to read.
   *
   * `now`: the object as it is **now**, in the zone it went to — the one the
   * ref would act on — not as it last existed (608.2h): Oathkeeper, Takeno's
   * Daisho's "whenever equipped creature dies, return that card to the
   * battlefield under your control **if it's a Samurai card**", asked of the
   * card in the graveyard (the ruling: its creature type there, not the
   * creature's as it died). False once it has moved on from there, a new
   * object (rule 400.7).
   */
  | { readonly kind: "object-matches"; readonly object: ObjectRef; readonly filter: CardFilter; readonly now?: true }
  /**
   * "Counter target spell **if it would destroy a land you control**"
   * (Equinox): the spell in target slot `spell`, if it resolved right now,
   * would destroy a permanent matching `filter` (its "you" this ability's
   * controller). Read off the spell's own instructions as cast (its chosen
   * modes, kicker, overload) — a `destroy` of one of its targets still legal,
   * or a `destroy-all` whose permanents include one — and only where nothing
   * else decides it: not behind a "may", a condition, a choice or a random
   * result, nor anything an ability, a sacrifice or a game rule destroys
   * (Equinox's rulings, 2004-10-04, 2008-10-01, 2013-09-20). Static: false.
   */
  | { readonly kind: "spell-would-destroy"; readonly spell: number; readonly filter: CardFilter }
  /**
   * "If this is the **Nth time this ability has resolved this turn**" (Omnath,
   * Locus of Creation; Ms. Bumbleflower; Tannuk). `n` counts the resolution
   * in progress, so a first resolution is `1`. The count belongs to one
   * ability of one object: a permanent that leaves and comes back is a new
   * object with a fresh count (rule 400.7), and an ability that's countered
   * or fizzles never resolved. See `Game.recordAbilityResolution`.
   *
   * Like `trigger-object`, only meaningful inside a `conditional` effect of
   * the ability itself; always false on a static ability.
   */
  | { readonly kind: "resolved-this-turn"; readonly n: number }
  /**
   * This ability has done its thing this turn, as its effect recorded it
   * (the journal's `done` entries): an `add-mana` with
   * `marksAbilityDone` that added at least one mana — an amount of 0 adds
   * none (rule 107.1b). Its `not` is Carpet of Flowers' "if you
   * **haven't added mana with this ability this turn**", an intervening if
   * (rule 603.4): asked as the ability triggers, so a second one doesn't
   * trigger at all, and again as it resolves. Kept per ability of one object
   * (two entries joined by `sameAbilityAs` are one), so a permanent that
   * leaves and comes back starts again (rule 400.7). Answered for a
   * triggered ability's `condition` and a `conditional` inside it; false
   * anywhere else.
   */
  | { readonly kind: "this-ability-did-this-turn" }
  /**
   * "If this ability has been activated **four or more times this turn**"
   * (Dragon Whelp): every activation counts as it's activated, whether or
   * not the earlier ones resolved, and the one resolving is among them. Kept
   * per ability of one object, as `resolved-this-turn` is (a permanent that
   * leaves and comes back starts again, rule 400.7), and only for an
   * activated ability whose effect asks (the journal's `activated` entries).
   * Only meaningful inside a `conditional` effect of the ability itself;
   * always false on a static ability.
   */
  | { readonly kind: "activated-this-turn"; readonly atLeast: number }
  /**
   * "If X is 10 or more" (Finale of Devastation): the X the resolving spell
   * or ability was cast or activated with. Only a resolution can answer it;
   * anywhere else it is false.
   */
  | { readonly kind: "x"; readonly compare: NumCompare }
  /**
   * The value the triggering event gave this triggered ability (its
   * `{ triggerValue: true }` amount) compared — "if you won" off a `clashes`
   * trigger (1 for a win, 0 for a loss: Rebellion of the Flamekin, Entangling
   * Trap). Only a triggered ability's resolution can answer it; anywhere else
   * it is false.
   */
  | { readonly kind: "trigger-value"; readonly compare: NumCompare }
  /**
   * "If a land card is discarded **this way**" (Lord Windgrace), "if you
   * **didn't** draw cards this way" (Mr. Foxglove) — a question about what the
   * resolving spell or ability has done so far, over the same cards the
   * `thisWay` amount counts. Met when there are at least `atLeast` and at
   * most `atMost` of them — `atLeast` defaults to 1, or to 0 when `atMost` is
   * given, so `{ atMost: 0 }` is "didn't". Only a resolution can answer it;
   * anywhere else it is false. `other` leaves the ability's own source out:
   * Arid Archway's "return a land you control to its owner's hand. If
   * **another** Desert was returned this way, surveil 1" — it returning
   * itself doesn't count.
   */
  /**
   * Excess damage (rule 120.4a) has been dealt so far in the resolution under
   * way — to `to`'s target, when given. Bolg of the North's "if excess damage
   * was dealt this way, amass Goblins X", Rhino's Rampage's "when excess
   * damage is dealt to the creature an opponent controls this way". The
   * amount itself is the `excessDamageThisWay` amount. Only a resolution can
   * answer it; anywhere else it's false.
   */
  | { readonly kind: "excess-damage-this-way"; readonly to?: number }
  /**
   * Damage was dealt this way — by the resolution under way, after
   * prevention (rule 615.1), so a prevented hit doesn't count: Provoke the
   * Trolls' "if a creature is dealt damage this way", The Black Arrow's "if
   * a Dragon is dealt damage this way" (with a `target` condition for the
   * Dragon), Elektra's reflexive "when you do" (rule 603.12). `to` asks
   * about that target slot's player or object only; `player` about damage
   * dealt to players only — Sonic Shrieker's "if a player is dealt damage
   * this way". Only a resolution can answer it; anywhere else it's false.
   */
  | { readonly kind: "damage-dealt-this-way"; readonly to?: number; readonly player?: boolean }
  /**
   * "As long as this permanent's impending cost was paid and it has a time
   * counter on it" (rule 702.176a): the source was cast for its impending
   * cost (`castVia`, which a zone change or a token copy doesn't carry) and
   * has a time counter. Read straight off the object, so a static it
   * conditions (`removeTypes: ["creature"]`) never loops through the layer
   * fold. See `impendingAbilities()`.
   */
  | { readonly kind: "impending" }
  | {
      readonly kind: "this-way";
      readonly what: ThisWayKind;
      readonly who?: PlayerScope;
      readonly filter?: CardFilter;
      /** `"x"`: the X of the resolving spell or ability — Helm of Obedience's
       * "until a creature card or **X cards** have been put into their
       * graveyard this way". */
      readonly atLeast?: number | "x";
      readonly atMost?: number;
      readonly other?: boolean;
      /** Inside a `repeat`, over **every pass so far** rather than the pass
       * under way, which is what "this way" otherwise means there: Tainted
       * Pact's "the same name as another card exiled this way", Helm of
       * Obedience's "until a creature card … put into their graveyard this
       * way". Outside one, as ever. */
      readonly acrossPasses?: true;
      /** "If **two cards that share a color** were milled this way"
       * (Grindstone), "…that share a card type" (The Tale of Tamiyo), "if
       * two or more of those cards have **the same name**" (Scalpelexis):
       * `atLeast` and `atMost` count the largest group of them that share
       * one — a colour, a card type, or a name — rather than all of them.
       * `"all-card-types"`: "two cards that **share all their card types**"
       * (Demonic Covenant) — the same combination of card types exactly
       * (rule 205.2a's; supertypes and subtypes aside, the ruling), so an
       * artifact creature and a creature don't. */
      readonly sharing?: "color" | "card-type" | "all-card-types" | "name";
    }
  /**
   * "If ~ is still on the battlefield" (Shirei, Shizo's Caretaker's delayed
   * return): the resolving ability's source is on the battlefield as the
   * same object it was (rule 400.7). Only a resolution can answer it.
   */
  | { readonly kind: "source-on-battlefield" }
  /**
   * "If it's an art sticker" (Goblin Airbrusher, Wee Champion — rule 123.9):
   * the sticker whose putting triggered this ability (a `puts-sticker`
   * trigger, `LastKnownRefs.stickerKind`) is of this kind. Only a
   * resolution can answer it.
   */
  | { readonly kind: "trigger-sticker"; readonly sticker: StickerKind }
  /**
   * A meld card's "if you both own and control ~ and a creature named
   * [the other card]" (rule 701.42 — Graf Rats): the source is on the
   * battlefield, and both it and a permanent matching `partner` (`{ name,
   * type }`) are owned and controlled by the ability's controller. The same
   * test the `meld` effect makes as it resolves.
   */
  | { readonly kind: "meld-ready"; readonly partner: CardFilter }
  /**
   * Echo's "if this permanent came under your control since the beginning
   * of your last upkeep" (rule 702.30a): it entered, or changed control to
   * you, after your previous upkeep began (`GameObject.controlSinceSeq`
   * against `PlayerState.previousUpkeepSeq`). Asked during your upkeep, so
   * "your last upkeep" is the one before this one — any time before your
   * first upkeep counts. See the `echo()` helper.
   */
  | { readonly kind: "source-came-under-control-since-last-upkeep" }
  /**
   * "If time gets **more votes**" (Plea for Power — rule 701.38): option
   * `option` of the `vote` this resolution held got more votes than each
   * other option. A tie isn't more, so "if knowledge gets more votes **or
   * the vote is tied**" is the `else`. Only a resolution can answer it.
   *
   * `orTied` is "with the most votes **or tied for most votes**" over named
   * options (Council Guardian's colors): no other option got more. Either
   * way an option nobody voted for hasn't won.
   */
  | { readonly kind: "vote-won"; readonly option: number; readonly orTied?: true }
  /**
   * "If **no creature got votes**" (Vault 11: Voter's Dilemma) is this under
   * a `not`: at least one vote was cast in the `vote` this resolution held.
   * Only a resolution can answer it.
   */
  | { readonly kind: "votes-cast" }
  /**
   * Of the `vote` of `for: { number }` this resolution held: `who` chose the
   * `"highest"` or `"lowest"` number chosen (equal to it, with anyone else
   * who did) — Wheel of Misfortune's "each player who chose that number"
   * under a `whoseIf`, Menacing Ogre's "if **you** are one of those players".
   * False for a player who chose none. Only a resolution can answer it.
   */
  | {
      readonly kind: "voted-number";
      readonly who: "you" | "that-player";
      readonly is: "highest" | "lowest";
    }
  /**
   * The object in target slot `index` is the ability's own source — backup's
   * "if that's **another** creature" is this under a `not` (rule 702.165a).
   * Only a resolution can answer it.
   */
  | { readonly kind: "target-is-source"; readonly index: number }
  /**
   * "If **that creature** has three or more +1/+0 counters on it" (Consuming
   * Ferocity): the permanent the effect's source is attached to as this
   * resolves — or last was, if the source has left, the same object still
   * there (rule 608.2h) — matching `filter` from the controller's side. Only
   * a resolution can answer it.
   */
  | { readonly kind: "host-now"; readonly filter: CardFilter }
  /**
   * The ability's controller controls the permanent in this target slot, or
   * did as it last existed if it has left (rule 608.2h): Azog, Moria's Ruin's
   * "destroy … **If you controlled that creature**, draw a card". Only a
   * resolution can answer it.
   */
  | { readonly kind: "target-controlled-by-you"; readonly index: number }
  /**
   * The player in this target slot is the ability's controller — The Ghoul,
   * Gunslinger's "target player gets two rad counters. **If that player is
   * you**, create a Treasure token". Asked of the target as it resolves; an
   * illegal one (blanked) is nobody. Only a resolution can answer it.
   */
  | { readonly kind: "target-is-you"; readonly index: number }
  /**
   * The trigger's "that player" is the ability's controller — Angel of
   * Destiny's "you and that player each gain that much life", which is twice
   * that much for you once your own creature's damage was redirected to you
   * (its ruling). Only a resolution can answer it.
   */
  | { readonly kind: "that-player-is-you" }
  /**
   * The ability's own source matches `filter` — "as long as ~ is equipped",
   * "if ~ is attacking", "if ~ is tapped". A triggered ability whose source
   * was a permanent that has since left (its own dies trigger) reads it as it
   * last existed on the battlefield (rule 603.10a); anything else, wherever
   * the source now is.
   */
  | { readonly kind: "source"; readonly filter: CardFilter }
  /**
   * Where the ability's own source is, as an intervening-if (rule 603.4):
   * Eminence's "if ~ is in the command zone or on the battlefield" (Edgar
   * Markov), or "if ~ is still on the battlefield".
   *
   * With `sameObject`, only the object the ability came from counts. A
   * permanent that left and came back, or a commander cast from the command
   * zone since, is a new object (rule 400.7), told apart by the stint the
   * ability recorded (`GameObject.sourceStackedStint`). Only a triggered
   * ability's resolution check has one to compare; anywhere else the source
   * is that object by definition.
   */
  | {
      readonly kind: "source-zone";
      readonly zones: readonly ZoneType[];
      readonly sameObject?: boolean;
    }
  /**
   * Was the ability's own source cast with its kicker paid? — Verix
   * Bladewing's "When this enters, **if it was kicked**, …".
   *
   * A *permanent* spell's kicker rider can't live in `CardDefinition.kicker`
   * the way an instant's does: the rider resolves after the permanent is
   * already on the battlefield, so it's an ETB trigger with an intervening-if
   * (rule 603.4) reading the `kicked` flag the cast left on the object.
   */
  | {
      readonly kind: "self-kicked";
      /** A card with two kicker costs (`kicker.second`, rule 702.33f): "if it
       * was kicked with its [A] kicker" is `"first"`, "… its [B] kicker"
       * `"second"`, and "if it was kicked twice" `"both"`. Absent, either. */
      readonly with?: "first" | "second" | "both";
    }
  /** A fact fixed as this spell was cast (`CardDefinition.asCast`, by its
   * index), read as it resolves: Steer Clear's "if you controlled a Mount as
   * you cast this spell". True when the fact is a condition that held or an
   * amount above 0; never for a copy, which wasn't cast (rule 707.10). */
  | { readonly kind: "as-cast"; readonly fact: number }
  /** At least one attacker of the declaration that fired this resolving
   * ability (an `attack-with` trigger's) was declared attacking you, the
   * player: that declaration and not the turn, read as it was declared, gone
   * since or not. Firemane Commando's "if none of those creatures attacked
   * you", under a `not`. False anywhere but a resolution. */
  | { readonly kind: "those-attackers-at-you" }
  /** Was the ability's own source cast for its spectacle cost (rule
   * 702.137)? — Rafter Demon's "When this creature enters, **if its
   * spectacle cost was paid**, …"; read like `self-kicked`. */
  | { readonly kind: "self-spectacle-paid" }
  /** Did the ability's own source devour anything as it entered (rule
   * 702.82b)? — Hellkite Hatchling's "has flying and trample if it devoured a
   * creature". */
  | { readonly kind: "self-devoured" }
  /** Was the ability's own source cast for its surge cost (rule 702.117a)?
   * "If its surge cost was paid" (Reckless Bushwhacker, Crush of Tentacles);
   * read like `self-spectacle-paid`. */
  | { readonly kind: "self-surge-paid" }
  /** Was the ability's own source cast for its prowl cost (rule 702.76)?
   * "If its prowl cost was paid" (Earwig Squad), "if this spell's prowl cost
   * was paid" (Morsel Theft); read like `self-spectacle-paid`. */
  | { readonly kind: "self-prowl-paid" }
  /** Was this spell cast for its own alternative cost (rule 118.9)? "If the
   * {2}{R}{R} cost was paid" (Fervent Mastery), not for one some other effect
   * offered it (Jodah). With `madness`, "if this spell's madness cost was
   * paid" (From Under the Floorboards, rule 702.35b). A copy has it too
   * (707.10). Read on the spell itself, so while it's on the stack. */
  | { readonly kind: "self-alternative-cost-paid"; readonly madness?: true }
  /** Was this spell cast paying the additional cost `option` (an index into
   * `additionalCost.options`, rule 601.2b)? Lethal Throwdown's "sacrifice a
   * creature or sacrifice a modified creature. … **If the modified creature
   * was sacrificed**, draw a card" is option 1: a modified creature
   * sacrificed for the first option doesn't count. A copy has it too
   * (707.10). Read on the spell itself, so while it's on the stack. */
  | { readonly kind: "self-cost-option-paid"; readonly option: number }
  /**
   * Prowl's condition (rule 702.76a): a player was dealt combat damage this
   * turn by a source that, as it dealt it, was under your control and had
   * any of the ability's source's creature types — the source's types read
   * now (a card in hand, as it's cast). A changeling on either side shares
   * them all. The `prowl(mana)` helper's alternative cost.
   */
  | { readonly kind: "prowl" }
  /** Tribute (rule 702.104b): "if tribute wasn't paid" — the opponent chosen
   * as the ability's own source entered didn't have it enter with its
   * tribute's +1/+1 counters (`CardDefinition.tribute`). Read from the
   * permanent, or as it last existed once it has left. */
  | { readonly kind: "tribute-not-paid" }
  /**
   * How many counters the ability's own source has — Undying's "**if it had
   * no +1/+1 counters on it**".
   *
   * Reads last-known information once the source has left the battlefield
   * (rule 603.10), which is the only way this question can be asked at all:
   * a dies-trigger is checked after the permanent is already in a graveyard,
   * and `moveObject` clears counters on every zone change.
   *
   * `parity` in place of `compare`: "it has an **odd** / **even number of
   * counters** on it" (Sab-Sunen, Luxa Embodied — zero is even), of
   * `counter`'s kind or, with none, of every kind together.
   */
  /** "Solved —" (rules 702.169, 719.3c): the source has the solved
   * designation — a Case's abilities that work only once it's solved. */
  | { readonly kind: "solved" }
  /**
   * "As long as it hasn't dealt damage yet" (Karakyk Guardian), since it
   * entered the battlefield: `GameObject.dealtDamage`, none of it prevented.
   * `combat`: "hasn't dealt combat damage yet" (Ruric Thar).
   */
  | { readonly kind: "self-hasnt-dealt-damage"; readonly combat?: true }
  | ({
      readonly kind: "self-counters";
      readonly counter?: string;
    } & ({ readonly compare: NumCompare } | { readonly parity: "odd" | "even" }))
  /**
   * "If the Ring has tempted you N or more times this game" (rule 701.54c —
   * Frodo, Adventurous Hobbit) — and how the Ring emblem's own later
   * abilities are gated: "as long as the Ring has tempted that player two or
   * more times, it has …". The source's controller's count.
   */
  | { readonly kind: "ring-tempted"; readonly atLeast: number }
  /**
   * The source's Class level (rule 716.2b) — `atLeast`, or `exactly` (a
   * level bar's "activate only if this Class is level N-1"). A permanent
   * with no level is level 1 (716.2d). How a Class's later levels are gated
   * (`atLevel` in `helpers.ts`): "as long as this Class is level N or
   * greater, it has [abilities]" (716.2a). Read as it last was once the
   * source has left the battlefield.
   */
  | { readonly kind: "class-level"; readonly atLeast?: number; readonly exactly?: number };

/**
 * A test of one other player a combat restriction names — the defending
 * player of an attack, the attacking player of a block (the
 * `cantAttackUnlessDefender` family). Every clause given must hold.
 */
export interface PlayerTest {
  /** They control a permanent matching this, read from their side (its
   * `controlledBy` is implied) — "controls an Island", "controls an untapped
   * creature with power 3 or greater". */
  readonly controls?: CardFilter;
  /** Any condition, read with them as its "you" (as `of-player` reads one) —
   * "is the monarch" (Crown-Hunter Hireling: `{ kind: "monarch", who: "you" }`),
   * "is poisoned" (Chained Throatseeker: `{ kind: "player-counters", who: "you",
   * counter: "poison", atLeast: 1 }`), "has seven or more cards in their
   * graveyard" (Vantress Gargoyle: `{ kind: "cards-in-graveyard", atLeast: 7 }`).
   * For a player's state: a condition about the creature itself is the static's
   * own `condition`. */
  readonly holds?: StaticCondition;
  /** "You control more [filter] than [that player]": this permanent's
   * controller has more permanents matching it than they do — Mogg Toady's
   * creatures, Monstrous Hound's lands. */
  readonly youControlMore?: CardFilter;
  /** They have the most life among this permanent's controller's opponents,
   * ties included (Galactus, Devourer of Worlds). */
  readonly mostLifeAmongYourOpponents?: true;
}

/**
 * A static ability: continuously modifies characteristics (rule 613 layers 6 /
 * 7b / 7d), and/or carries a `replacement` clause (rule 614 — applied by
 * `game.ts`, not by the layer fold).
 */
/** See `StaticAbility.combatTax`. */
export interface CombatTax {
  readonly on: readonly ("attack" | "block" | "be-blocked")[];
  readonly generic?: number | CountSpec;
  readonly life?: number;
  readonly perCounter?: string;
  readonly covers?: "you" | "you-and-planeswalkers" | "planeswalkers";
  readonly attacker?: CardFilter;
  /** Attack only: a cost paid in the attacking creature's controller's own
   * permanents — see {@link CombatPermanentTax}. */
  readonly permanents?: CombatPermanentTax;
}

/**
 * A cost to attack paid in permanents (rule 508.1h), a creature at a time:
 * "this creature can't attack unless you sacrifice a land" (Exalted Dragon),
 * "black creatures can't attack unless their controller sacrifices a land of
 * their choice for each black creature they control that's attacking"
 * (Reclamation), "… unless you return an enchantment you control to its owner's
 * hand" (Floodtide Serpent). `count` of what matches `filter`, among that
 * player's own permanents, chosen once the declaration is made (`noun` names
 * one in the prompt: "land"); `do` says what becomes of them.
 */
export interface CombatPermanentTax {
  readonly do: "sacrifice" | "return";
  readonly filter: CardFilter;
  readonly count?: number;
  readonly noun: string;
}

/*
 * Its layer 4 and 5 parts are the words of `TypePatch` and `ColorPatch`
 * (`characteristics-patch.ts`), applied in timestamp order with the
 * permanents' own changes. A static with a layer-4 part keeps the set of
 * permanents that part reached for its later layers too (rule 613.6): its
 * keywords, granted abilities and P/T apply to exactly those. A layer-4 part
 * still applies once the permanent has lost its abilities, layer 6 coming
 * later.
 */
/** What can cause a triggered ability to trigger an additional time
 * (`StaticAbility.doubleTriggers`). `"room"` is a dungeon's room ability
 * (rule 309.4c). */
export type TriggerCause =
  | "enters"
  | "leaves"
  | "attacks"
  | "combat-damage-to-player"
  | "cast-or-copy"
  | "dealt-damage"
  | "dies"
  | "draws"
  | "turned-face-up"
  | "room"
  /** The static's controller gaining life (rule 119.9 — Dr. Beverly Crusher's "if you
   * gaining life causes a triggered ability … to trigger"). No subject: no `filter`. */
  | "you-gain-life"
  | TriggerEventName;

export interface StaticAbility extends TypePatch, ColorPatch {
  /** The keyword this ability is part of (`vanishing()`). */
  readonly keywordOf?: KeywordAbilityName;
  readonly affects: AffectSpec;
  /**
   * Eminence (an ability word, rule 207.2c: no rules of its own; the text
   * says where it functions, rule 113.6b) — this static functions while its
   * card is in the **command zone** as well as on the battlefield (The
   * Ur-Dragon: "as long
   * as The Ur-Dragon is in the command zone or on the battlefield, other
   * Dragon spells you cast cost {1} less").
   *
   * Per ability, mirroring `TriggeredAbility.fromCommandZone`: a card's other
   * statics still need it on the battlefield. Only the `costModification`
   * scan honours it so far, which is the shape Eminence actually prints —
   * a command-zone card has no characteristics to hand out, so the layer
   * fold has nothing to do with it.
   */
  readonly fromCommandZone?: boolean;
  /** "Note the mana value of each card as it's put into exile" (Bell Borca,
   * Spectral Sergeant): while this permanent is on the battlefield, each card
   * put into exile, from anywhere, has its mana value there noted for it
   * (`GameObject.notedManaValue`) — 0 for one exiled face down (406.3a), X
   * as 0 (202.3e); a token is no card. Read by the `"greatest-noted-mana-value"`
   * count. Use `affects: { scope: "self" }`. */
  readonly notesExiledManaValues?: true;
  /** A condition gating this static (rule 604.3 — "as long as …"). When
   * present and false, the static contributes nothing. Re-evaluated on every
   * characteristics read, so it's live. ROADMAP Phase 11 EG-3. */
  readonly condition?: StaticCondition;
  /**
   * "As long as this card is in your graveyard, …" (Wonder, Anger, Brawn,
   * Valor, Filth): the static functions only while its card is in its
   * owner's graveyard (rule 113.6b), never on the battlefield, "you" being
   * its owner. Only a grant to permanents reaches that far yet — a keyword,
   * a P/T bonus, a restriction (`contributingStaticSources`), or an
   * activated ability: Riftstone Portal's "lands you control have '{T}: Add
   * {G} or {W}'" (`grantsActivated`, read from every graveyard by the grant
   * scans — `abilityGrantSources`, `Game.activatedGrantSources`). On the
   * battlefield such a static does nothing.
   */
  readonly fromGraveyard?: true;
  /**
   * "As long as Torrent of Lava is on the stack, each creature has '{T}:
   * …'": the static functions only while its card is a spell on the stack
   * (rule 113.6b), its controller the spell's. Only an activated-ability
   * grant reaches that far (`grantsActivated`, read off the stack by the
   * grant scans — `abilityGrantSources`, `Game.activatedGrantSources`); the
   * granted text may name the spell as `"granter"` (rule 201.5a). Anywhere
   * else such a static does nothing.
   */
  readonly onStack?: true;
  /**
   * "If this card is in a graveyard, effects from spells named Muscle Burst
   * count it as a card named Muscle Burst" (Diligent Farmhand; Pardic
   * Firecat's Flame Burst): with `fromGraveyard`, a `name` filter asked by a
   * resolving spell of that name matches this card too, wherever it's read
   * from — Muscle Burst's "the number of cards named Muscle Burst in all
   * graveyards" counts it (rule 113.6b: the ability works only there).
   * Read by `matchesFilter` through `FilterContext.spellName`.
   */
  readonly countsAsNamedFor?: string;
  /** A replacement effect (rule 614) — see `replacements.ts`. `affects` is
   * irrelevant to one: each `ReplacementSpec` names what it reaches itself
   * (`scope: "self"` is the convention). */
  readonly replacement?: ReplacementSpec;
  /** "After you roll a die, you may pay 1 life. If you do, increase or
   * decrease the result by 1" (Night Shift of the Living Dead): a modifier
   * its controller may apply to each die they roll (rule 706.2a) — see
   * `random-results.ts`'s {@link RollShift}. `affects` is unused. */
  readonly shiftsRoll?: RollShift;
  /** "Once each turn, you may pay {1} to reroll one or more dice you rolled"
   * (Monitor Monitor): a modifier that rerolls (rule 706.2b), offered after
   * each roll its controller makes, before any shift — see
   * `random-results.ts`'s {@link RollReroll}. `affects` is unused. */
  readonly rerollsRoll?: RollReroll;
  /** "If you would roll one or more six-sided dice, instead roll them and you
   * may exchange one result with this creature's base power or base
   * toughness" (Vedalken Squirrel-Whacker): offered with the shifts after
   * each roll of dice of `sides` sides its controller makes, once a roll
   * (its ruling: one result at most, however many dice). The die takes the
   * base value as its result and the creature's base power or toughness
   * becomes the die's (layer 7b, from then). Only on the battlefield. */
  readonly exchangesRoll?: { readonly sides: number };
  /** `[power, toughness]` bonus applied in layer 7d. */
  readonly grantPt?: readonly [number, number];
  /**
   * Layer 4 — the creature type this static's own permanent chose as it
   * entered (`chooseCreatureTypeOnEnter`, its `chosenCreatureType`), added to
   * the affected permanents' types: Titan of Littjara's "This creature is the
   * chosen type in addition to its other types" (`affects: { scope: "self"
   * }`). It applies as soon as the choice is made (the ruling), and adds
   * nothing while no type is chosen.
   */
  readonly addsChosenCreatureType?: true;
  /** `addsChosenCreatureType` with no "in addition": Conspiracy's "creatures
   * you control are the chosen type" — every other creature type goes (rule
   * 205.1a), and their other subtypes stay. */
  readonly setsChosenCreatureType?: true;
  /**
   * "Your devotion to each color and each combination of colors is
   * increased by one" (Altar of the Pantheon): this much more to every
   * devotion its controller has, condition or amount (rule 700.5a — effects
   * that modify devotion are taken into account).
   */
  readonly devotionBonus?: number;
  /**
   * Layer 5 — the affected permanents are exactly the colour this static's
   * own permanent chose as it entered (`chooseOnEnter` over the five
   * colours, its `chosenOnEnter`): Alloy Golem's "this creature is the
   * chosen color", Shimmerwilds Growth's "enchanted land is the chosen
   * color". Nothing changes while no colour is chosen.
   */
  readonly setsChosenColor?: true;
  /**
   * Layer 4 — the affected permanents' land types are the basic land type
   * this static's own permanent chose as it entered (`chooseOnEnter` over
   * the five — `BASIC_LAND_TYPE_CHOICES`, its `chosenOnEnter`), replacing
   * their others: Convincing Mirage's "enchanted land is the chosen type",
   * Multiversal Passage's "this land is the chosen type". Setting a land's
   * type to a basic one takes the abilities its rules text gave it (rule
   * 305.7 — `landTextLost`), as a fixed `setSubtypes` of one does (Blood
   * Moon's `["Mountain"]`). Nothing changes while none is chosen.
   * `"second"`: the second of two chosen (`chooseOnEnterCount: 2`, its
   * `chosenOnEnterAlso`) — Illusionary Terrain's "basic lands of the first
   * chosen type (`CardFilter.ofChosenLandType`) are **the second chosen
   * type**". Read through `chosenLandTypeSet`.
   */
  readonly setsChosenLandType?: true | "second";
  /**
   * Layer 4 — the basic land type this static's own permanent chose as it
   * entered (`BASIC_LAND_TYPE_CHOICES`), **in addition** to the other types
   * of what it reaches: Thran Portal's "this land is the chosen type in
   * addition to its other types". Keeps their rules text (rule 305.7 is a
   * setting effect's), and gains the type's mana ability (305.6). Nothing
   * while none is chosen.
   */
  readonly addsChosenLandType?: true;
  /**
   * Layer 7b — sets the affected permanents' base power and/or toughness
   * (Kudo: "have base power and toughness 2/2"; a lone `toughness` is "have
   * base toughness 1"). After characteristic-defining abilities, in
   * timestamp order with "becomes an N/N" effects (`PtModifier.setPt`), and
   * before counters (7c) and bonuses (7d). A value may be `"its-mana-value"`
   * (Opalescence), `{ countersOnIt: kind }` (Spark Rupture's "power and
   * toughness each equal to the number of loyalty counters on it") or
   * `{ sourceCount }`, a count read from this permanent's side (Aettir and
   * Priwen's "where X is your life total"), each read live.
   */
  readonly setBasePt?: { readonly power?: StaticPt<CountSpec>; readonly toughness?: StaticPt<CountSpec> };
  /**
   * "As long as a card exiled with this creature is a creature card, this
   * creature has the power, toughness, and creature types of the last
   * creature card exiled with it. It's still a Shapeshifter." (Duplicant):
   * while a card linked to this permanent in exile (rule 607.2a) matches
   * `filter`, the last of them to be exiled sets its base power and
   * toughness (layer 7b, so counters and bonuses still apply) and its
   * creature types (layer 4, replacing its own — rule 205.1a — but for
   * `keepCreatureTypes`). The card is read as it is in exile, live: a `*`
   * its characteristic-defining ability sets counts, nothing else does (the
   * rulings), and a changeling gives every creature type.
   */
  readonly takesLastExiledCard?: { readonly filter: CardFilter; readonly keepCreatureTypes?: readonly string[] };
  /**
   * A layer-7d bonus that *scales* with a live count — Skycat Sovereign's
   * "gets +1/+1 for each **other** creature you control with flying".
   *
   * Distinct from `setBasePtFromCount`, which is a CDA (layer 7b) that
   * replaces the printed P/T; this adds on top, so counters and other
   * anthems stack with it normally. `excludeSelf` is what "other" means.
   */
  readonly grantPtPerCount?: {
    /** What to count: battlefield permanents matching a filter, the number
     * of times the controller has cast a commander from the command zone this
     * game (Commander's Insignia), or the counters of a kind the controller
     * has ("gets +1/+1 for each experience counter you have" — Kalemne,
     * Disciple of Iroas). */
    readonly filter?: CardFilter;
    /** A sum, greatest value or count over a set of cards or permanents
     * (see {@link AggregateSpec}), from this permanent's controller's side
     * — Carrion Grub's "+X/+0, where X is the greatest power among creature
     * cards in your graveyard" is `{ aggregate: { aggregate: "max", of:
     * "power", filter: { type: "creature", ownedBy: "you" }, in:
     * "graveyards" }, pt: [1, 0] }`; the aggregate's own `excludeSelf` is
     * "other" (Emissary Escort). Clamped at 0. */
    readonly aggregate?: AggregateSpec;
    readonly commanderCasts?: boolean;
    readonly playerCounters?: PlayerCounterKind;
    /** Counters of a kind on **the affected permanent itself** — Toxrill,
     * the Corrosive's "creatures your opponents control get -1/-1 for each
     * slime counter on them": each creature by its own count. */
    readonly countersOnAffected?: string;
    /** Counters of a kind on **this permanent** — Door of Destinies'
     * "creatures you control of the chosen type get +1/+1 for each charge
     * counter on this artifact". */
    readonly countersOnSource?: string;
    /** Cards in exile matching a filter — Umbris, Fear Manifest's "+1/+1 for
     * each card your opponents own in exile" is `{ ownedBy: "opponent" }`.
     * Face-down cards count; they're still cards. */
    readonly exiled?: CardFilter;
    /** Cards in graveyards matching a filter, from this permanent's
     * controller's side — Wight of the Reliquary's "+1/+1 for each creature
     * card in your graveyard" is `{ type: "creature", ownedBy: "you" }`. */
    readonly inGraveyard?: CardFilter;
    /** Colours among battlefield permanents matching a filter, each once —
     * Sisay, Weatherlight Captain's "+1/+1 for each color among other
     * legendary permanents you control" (with `excludeSelf`). */
    readonly colorsAmong?: CardFilter;
    /**
     * The greatest mana value among this permanent's controller's
     * commanders, wherever they are — Tangleweave Armor's "+X/+X, where X is
     * the greatest mana value among your commanders" (its ruling: in the
     * command zone, a library or on the battlefield alike, read as it is
     * now, so a commander that's become a copy of something counts as that;
     * on the stack its {X} counts, rule 202.3e). 0 with none. A mana value
     * is no layer-7 characteristic, so reading it inside the layer fold
     * depends on nothing the fold computes.
     */
    readonly commanderManaValue?: "greatest";
    /** This permanent's controller's speed (rule 702.179; 0 with none,
     * 702.179f) — Samut, the Driving Force's "other creatures you control get
     * +X/+0, where X is your speed" is `{ speed: true, pt: [1, 0] }`. */
    readonly speed?: true;
    /** The number of creatures in this permanent's controller's party (rule
     * 700.8) — Ravager's Mace's "equipped creature gets +1/+0 for each
     * creature in your party" is `{ partySize: true, pt: [1, 0] }`. Reads only
     * types and controllers (layers 2 and 4), so the P/T fold doesn't recurse. */
    readonly partySize?: true;
    /** The differently named dungeons this permanent's controller has
     * completed (rule 309.7: as each is removed from the game;
     * `PlayerState.completedDungeons`, each name counted once) — Ellywick
     * Tumblestrum's emblem's "creatures you control … get +2/+2 for each
     * differently named dungeon you've completed" is `{ dungeonsCompleted:
     * "differently-named", pt: [2, 2] }`. */
    readonly dungeonsCompleted?: "differently-named";
    /** The number of cards in a hand. `true` is the hand of the player whose
     * side it counts from: Grim Strider's "this creature gets -1/-1 for each
     * card in your hand" (`pt: [-1, -1]`), Empyrial Armor's "enchanted
     * creature gets +1/+1 for each card in your hand", Nyxathid's "… in **the
     * chosen player's** hand" (with `forChosenPlayer`). `"opponents"` is
     * every card in that player's opponents' hands together (Enemy of
     * Enlightenment); `"affected-controller"` is the hand of **the affected
     * creature's** controller, each creature by its own (Righteous
     * Authority's "+1/+1 for each card in its controller's hand"). */
    readonly cardsInHand?: true | "opponents" | "affected-controller";
    /** That player's life total — Death's Shadow's "this creature gets
     * -X/-X, where X is your life total" is `{ lifeTotal: true, pt: [-1, -1]
     * }`. Not clamped: a negative life total is used as it is (rule 107.1b —
     * "if a calculation … needs to use a negative value, it does so"), so at
     * -2 life Death's Shadow gets +2/+2. */
    readonly lifeTotal?: true;
    /** Count from **the chosen player**'s side rather than this permanent's
     * controller's (`GameObject.chosenPlayer`): every "you" in the count is
     * them. No bonus with nobody chosen or once they've left the game. */
    readonly forChosenPlayer?: true;
    /** Count from **the defending player**'s side — the player this
     * permanent is attacking, or the one defending the planeswalker or battle
     * it attacks: Elturel Survivors' "as long as this creature is attacking,
     * it gets +X/+0, where X is the number of lands defending player
     * controls" is `{ filter: { type: "land", controlledBy: "you" },
     * forDefendingPlayer: true, pt: [1, 0] }`. 0 while it isn't attacking.
     * `"affected"`: the defending player of **each affected creature**, not
     * of this permanent — an Aura's "if that creature is attacking, X is the
     * number of snow lands defending player controls" (Snowblind). */
    readonly forDefendingPlayer?: true | "affected";
    /**
     * `filter` asked of **each affected permanent** rather than of this one,
     * each by its own count: `attachedTo: { isSource: true }` is then "attached
     * to it" — Thran Power Suit's "equipped creature gets +1/+1 for each Aura
     * and Equipment attached to it" — and `excludeSelf` is "other than it" —
     * Sliver Legion's "all Sliver creatures get +1/+1 for each other Sliver on
     * the battlefield".
     */
    readonly relativeToAffected?: true;
    /** With `filter`, only those that share a creature type with the affected
     * permanent (rule 205.3m's list, changelings all of it) — Coat of Arms'
     * "each creature gets +1/+1 for each other creature on the battlefield
     * that shares at least one creature type with it". */
    readonly sharesCreatureTypeWithAffected?: true;
    /** Something the affected permanent itself has, each by its own: its mana
     * value (Hedron Matrix's "+X/+X, where X is its mana value"), its colors
     * (Civic Saber's "+1/+0 for each of its colors"), or its creature types
     * (Diligent Zookeeper's, with `max`). Those are read from layers 4 and 5
     * and no layer-7 value, so the fold doesn't recurse. `{ manaSymbols }`: that
     * colour's symbols in its mana cost — Light from Within's "+1/+1 for each
     * white mana symbol in its mana cost". `"times-attacked-this-turn"`: how many
     * times it has been declared as an attacker this turn, whatever was on the
     * battlefield then, entering attacking not counting (Moraug, Fury of
     * Akoum's rulings; `GameObject.attacksThisTurn`). `"most-alike-stored-results"`:
     * the greatest number of the die results stored on it that are the same
     * value (Centaur of Attention; `GameObject.storedResults`). `"bushido"`:
     * the total of its bushido values, every instance it has (rule 702.45b) —
     * Takeno, Samurai General's "+1/+1 for each point of bushido it has" (see
     * `bushidoValue`). */
    readonly ofAffected?:
      | "bushido"
      | "mana-value"
      | "colors"
      | "creature-types"
      | "times-attacked-this-turn"
      | "most-alike-stored-results"
      | { readonly manaSymbols: Color };
    /** Counters of a kind among the permanents matching `filter` — Gleam of
     * Authority's "+1/+1 for each +1/+1 counter on other creatures you control"
     * (with `relativeToAffected` and `excludeSelf`). */
    readonly countersAmong?: { readonly counter: string; readonly filter: CardFilter };
    /** With `playerCounters`: the counters this permanent's controller's
     * opponents have, together — Vishgraz, the Doomhive's "+1/+1 for each
     * poison counter your opponents have". */
    readonly playerCountersOf?: "opponents";
    /** Every counter on this permanent, of any kind — Kyler, Sigardian
     * Emissary's "other Humans you control get +1/+1 for each counter on
     * Kyler". */
    readonly anyCountersOnSource?: true;
    /** Every counter on **the affected permanent itself**, of any kind —
     * Luxior, Giada's Gift's "equipped creature gets +1/+1 for each counter
     * on it". */
    readonly anyCountersOnAffected?: true;
    /** Stickers on this permanent, as a {@link StickerTally} says (rule
     * 123) — Fight the _____ Fight's "+0/+2 for each name sticker on this
     * Aura with eight or more letters". */
    readonly stickersOnSource?: StickerTally;
    /** That player's running total for a turn stat — Knowledge Is Power's "+X/+X,
     * where X is the number of cards you've drawn this turn". */
    readonly turnStat?: TurnStat;
    /** How many things of one of that player's this-turn journal lists there
     * are (`JournalWhat`), each matched against `filter` as it was then, so
     * one that has since left still counts — Kinbinding's "+X/+X, where X is
     * the number of creatures that entered the battlefield under your control
     * this turn" is `{ turnHistory: { what: "entered", filter: { type:
     * "creature" } }, pt: [1, 1] }`. Read from snapshots, so the P/T fold
     * doesn't recurse. */
    readonly turnHistory?: { readonly what: JournalWhat; readonly filter?: CardFilter };
    /** That player's unspent mana (rule 106.4): `{}` for all of it, `{ type:
     * "G" }` for "each unspent green mana you have" (Omnath, Locus of Mana). */
    readonly unspentMana?: { readonly type?: ManaType };
    /** Domain: the basic land types among lands that player controls — Manaforce
     * Mace's "+1/+1 for each basic land type among lands you control". */
    readonly basicLandTypes?: true;
    /** The opponents that player has still in the game. `{ where }` counts
     * only those a condition holds for, each read as `"that-player"` (the
     * `countPlayers` amount's `where`): Anya, Merciless Angel's "+3/+3 for
     * each opponent whose life total is less than half their starting life
     * total" is `{ where: { kind: "life-total", who: "that-player", atMost:
     * "below-half-starting" } }`. */
    readonly opponents?: true | { readonly where: StaticCondition };
    /** The players still in the game, that player included, a condition
     * holds for, each read as `"that-player"`: Master's Councillors' "+2/+0
     * for each graveyard with seven or more cards in it" is `{ where: { kind:
     * "cards-in-graveyard", atLeast: 7, whose: "that-player" } }` (a player
     * who left took their graveyard with them, rule 800.4a). */
    readonly players?: { readonly where: StaticCondition };
    /** Count from **the affected permanent's controller's** side: every "you"
     * in the count is them — Disturbing Conversion's "-X/-0, where X is the
     * number of cards in its controller's graveyard". */
    readonly fromAffectedController?: true;
    /** "For every seven cards": the count divided by this, rounded down (Dark
     * Matter Manipulator). */
    readonly step?: number;
    /** How `step`'s quotient rounds: down unless this says up, for both or as
     * `[power, toughness]` — Aspect of Wolf's "+X/+Y, where X is half the
     * number of Forests you control, rounded down, and Y is half …, rounded
     * up" is `{ step: 2, round: ["down", "up"], pt: [1, 1] }`. */
    readonly round?: "up" | readonly ["down" | "up", "down" | "up"];
    /** "To a maximum of 10": the count capped at this. */
    readonly max?: number;
    /**
     * "Gets -X/-Y … **Y is equal to X or to enchanted creature's toughness
     * minus 1, whichever is smaller**" (Snowblind): the toughness taken away
     * is the lesser of the count and the affected creature's toughness minus
     * this number, that toughness read after every other change layer 7c
     * makes (rule 613.4c) — the effect depends on them (613.8a), so it's
     * applied after them; two such, in timestamp order (613.8b). Read
     * literally: a creature already at toughness 0 or less is brought up to
     * this number. Only with a negative toughness `pt`.
     */
    readonly leavesToughness?: number;
    readonly pt: readonly [number, number];
    readonly excludeSelf?: boolean;
  };
  /**
   * The affected creatures **are goaded** (rule 701.15b) for as long as this
   * static applies — Baeloth Barrityl, Entertainer's "creatures your
   * opponents control with power less than Baeloth Barrityl's power are
   * goaded", an Aura's "enchanted creature … is goaded" (`affects: { scope:
   * "attached" }`). This permanent's controller is the goader: they "attack
   * a player other than you if able". Not "until your next turn" (the
   * Baeloth ruling) — it stops the moment this permanent leaves, loses the
   * ability, or its scope stops reaching the creature, so it is read live
   * (`goadersOf` in `goad.ts`) rather than marked on anything.
   *
   * A `filter` scope's `{ amount }` operand is answered here, unlike in any
   * other static, but only for this permanent's own characteristics:
   * `{ powerOf: "source" }`, `{ toughnessOf: "source" }`, `{ manaValueOf:
   * "source" }`, read as it is now. Any other amount fails closed.
   */
  readonly goads?: boolean;
  /**
   * What can't be done while this applies ("can't" beats "can", rule 101.2):
   * one {@link Prohibition} per act, its `who` and its filters from this
   * permanent's controller's side. Time it with `condition`. `affects` is
   * irrelevant. See `prohibitions.ts`.
   */
  readonly prohibits?: readonly Prohibition[];
  /** "As though they didn't have hexproof" (Glaring Spotlight, Kaya, Bane of
   * the Dead, rule 702.11): what this permanent's controller's spells and
   * abilities may target past hexproof. `object`: permanents matching it,
   * from this permanent's controller's side. `players: "opponents"`: their
   * opponents. `anyController`: anyone's spells and abilities, not only this
   * permanent's controller's (Nowhere to Run). Shroud isn't touched. */
  readonly targetsIgnoringHexproof?: {
    readonly object?: CardFilter;
    readonly players?: "opponents";
    readonly anyController?: true;
  };
  /** "You may activate abilities of creatures you control as though those
   * creatures had haste" (Thousand-Year Elixir, Shang-Chi): this permanent's
   * controller may pay {T} and {Q} on creatures matching this that they've
   * not controlled continuously since their turn began (rule 302.6). It gives
   * no haste: they still can't attack. */
  readonly activateAsThoughHaste?: CardFilter;
  /** "[The affected creature] can attack as though it had haste" (Instill
   * Energy's enchanted creature): it may be declared as an attacker though
   * its controller hasn't controlled it continuously since their turn began
   * (rules 302.6, 508.1a, 702.10b). It gives no haste — nothing that asks
   * for haste sees it, and its {T} abilities stay shut (702.10c). Read only
   * as attackers are declared (`attacksAsThoughHaste`).
   *
   * `"your-opponents"` lifts it against some defenders only: Frenzied
   * Saddlebrute's "can attack **your opponents and planeswalkers your
   * opponents control** as though those creatures had haste" — "you" this
   * permanent's controller, whoever controls the attacker. */
  readonly attackAsThoughHaste?: true | "your-opponents";
  /** "You may activate the loyalty abilities of planeswalkers you control
   * **twice each turn** rather than only once" (Oath of Teferi, rule 606.3):
   * how many times this permanent's controller may. Two of them are still
   * twice (its ruling). `{ times: 2, of: "self" }` is this permanent's own
   * loyalty abilities alone: "You may activate the loyalty abilities of
   * **Urza** twice each turn rather than only once" (Urza, Planeswalker).
   * `2` in a `timed-static` is "…twice **this turn**" (Urza Assembles the
   * Titans' chapter III), read off the emblem it rides. */
  readonly loyaltyActivationsEachTurn?: 2 | { readonly times: 2; readonly of: "self" };
  /** "Creatures you control can boast **twice** during each of your turns
   * rather than once" (Birgi, God of Storytelling, rule 702.142b): how many
   * times each boast ability of its controller's creatures may be activated
   * on that player's own turn. They must still have attacked; two of them are
   * still twice. */
  readonly boastsEachOfYourTurns?: 2;
  /** "You may cast spells as though they had flash" (Heliod, the Warped
   * Eclipse) — every spell (`true`) or ones matching a filter ("creature
   * spells"), for this permanent's controller. */
  readonly castAsThoughFlash?: true | CardFilter;
  /** `castAsThoughFlash` for **every** player, not only this permanent's
   * controller — "**Any player** may cast creature and enchantment spells as
   * though they had flash" (Vernal Equinox, Quick Sliver, Tidal Barracuda).
   * The filter is still read from this permanent's controller's side. */
  readonly castAsThoughFlashAnyPlayer?: true;
  /** `castAsThoughFlash` for only the first spell matching it that its
   * caster casts each turn — "the first creature spell you cast each turn
   * … can be cast as though it had flash" (Radagast of Rhosgobel, The Blue
   * Spirit). Spells cast earlier this turn count, even ones cast before
   * this permanent arrived (`PlayerState.spellsCastThisTurnAs`, each read
   * as it was cast — Radagast's ruling), so a matching spell already cast
   * this turn leaves nothing to grant. */
  readonly castAsThoughFlashFirstEachTurn?: true;
  /** "Each player may attack only the nearest opponent in the last chosen
   * direction and planeswalkers controlled by that player" (Pramikon, Sky
   * Rampart, with `chooseOnEnter: ["left", "right"]`). A rule for every
   * player, whatever `affects` says. The direction is this permanent's
   * `chosenOnEnter` — left is the next player in turn order, right the one
   * before, skipping anyone who has left the game — and several such permanents
   * all apply at once, so two that disagree leave nobody to attack
   * (`nearestOpponentRule`; the Pramikon ruling). */
  readonly attackOnlyNearestOpponent?: boolean;
  /**
   * "While an opponent is choosing targets as part of casting a spell they
   * control or activating an ability they control, that player must choose
   * at least one **Flagbearer on the battlefield** if able" (Standard Bearer,
   * Coalition Honor Guard, Coalition Flag): the permanents matching this
   * filter — any controller's, read from this permanent's controller's side —
   * that each opponent of this permanent's controller must name among a
   * cast's or an activation's targets whenever one of them is a legal target
   * for some slot (rule 601.2c; `requiredTargetUnmet` in targeting.ts). A
   * rule for those players, whatever `affects` says. Not a triggered
   * ability's targets, nor a copy's new ones: those aren't chosen casting or
   * activating. The offer names them (`LegalAction.mustTargetOneOf`).
   */
  readonly opponentsMustTarget?: CardFilter;
  /**
   * The affected creatures assign combat damage equal to their **toughness**
   * rather than their power — the exception to rule 510.1a that Doran, the
   * Siege Tower prints ("each creature assigns …"), Felothar the Steadfast
   * ("each creature you control …") and Arcades, the Strategist ("each
   * creature you control with defender …", an `affects.withKeyword`).
   *
   * - `"always"` — toughness, even where that's less than its power.
   * - `"if-toughness-greater"` — only while the creature's toughness is
   *   greater than its power (Ancient Lumberknot's "each creature you control
   *   **with toughness greater than its power**"; Bark of Doran's "as long as
   *   equipped creature's toughness is greater than its power"). Judged on
   *   its computed P/T, at the moment damage is sized. `"always"` from any
   *   source wins over it.
   *
   * Nothing's power changes (the rulings on all of them): anything else that
   * reads power — a fight, "damage equal to its power", a power-4-or-greater
   * trigger — reads the real value. Only combat damage is resized, wherever
   * the engine sizes it: an unblocked attacker's damage, a blocker's, the
   * split across blockers and what tramples over (`combatDamageOf` in
   * `characteristics.ts`), and the bots' combat arithmetic. Read live, like
   * any static: once the source is gone, a creature already attacking still
   * attacks and assigns damage equal to its power again (Arcades' ruling).
   */
  readonly combatDamageByToughness?: "always" | "if-toughness-greater";
  /**
   * While an affected creature's power is negative, it **assigns combat
   * damage as though its power were positive** — the absolute value — Loot,
   * the Anomaly's "If Loot's power is negative, he assigns combat damage as
   * though his power were positive" (`affects: { scope: "self" }`). Its power
   * doesn't change (the ruling): everything else that reads power, "damage
   * equal to its power" included, reads the real, negative value. Read in
   * `combatDamageOf` (`characteristics.ts`), where every combat damage
   * amount comes from (rule 510.1a); a `combatDamageByToughness` static wins
   * over it (the ruling: toughness, "even if he also has negative power").
   */
  readonly combatDamageAsPositivePower?: true;
  /**
   * The affected creatures **station** permanents using their toughness
   * rather than their power (rule 702.184a's "equal to the tapped creature's
   * power") — Tapestry Warden's "Each creature you control with toughness
   * greater than its power stations permanents using its toughness rather
   * than its power" is `"if-toughness-greater"` over `affects: { scope:
   * "creatures-you-control" }`, the twin of `combatDamageByToughness`.
   * Nothing's power changes, and crew doesn't read it (the rulings; a
   * creature's own "crews Vehicles using its toughness" is `crewsAs`).
   * Read as the station ability resolves (`Game.stationsByToughness`): this
   * static must be there then (the ruling: gone, it's the power); a tapped
   * creature that has left is read as it last existed — controlled by this
   * static's controller, a creature, its toughness greater (the ruling) —
   * for `creatures-you-control` and `all-creatures` scopes.
   */
  readonly stationsByToughness?: "always" | "if-toughness-greater";
  /**
   * Lethal damage dealt to the affected creatures is determined by their
   * **power** rather than their toughness (Zilortha, Strength Incarnate:
   * "… to creatures you control …", `affects: { scope:
   * "creatures-you-control" }`). A rule-modifying effect (rule 613.11), not
   * an ability the creatures have, so a creature that loses its abilities
   * still has it; read live, so damage already marked becomes lethal or
   * stops being so as the source comes and goes (the rulings).
   *
   * It changes every reading of lethal damage, through one place
   * (`lethalDamageOf` / `lethalDamageLeft` in `characteristics.ts`): the
   * state-based action (704.5g — damage marked at or over its power, and at
   * least 1, so a 0-power creature dies only once it has damage marked: the
   * ruling), the combat damage split and what tramples over (702.19b), the
   * excess of "excess damage" (120.4a, 120.10), and the bots' arithmetic.
   * Toughness 0 still puts it in the graveyard (704.5f, not a consequence of
   * damage — the ruling), and deathtouch still makes any damage lethal
   * (702.2b-c). See `docs/plans/lethal-damage-by-power.md`.
   */
  readonly lethalDamageByPower?: true;
  /**
   * What this creature adds to a crew cost's total power (rule 702.122a —
   * an ability marked `crew`), and with `saddles` to a saddle cost's
   * (702.171a — marked `saddle`): "This creature crews Vehicles **as though
   * its power were 2 greater**" is `{ plus: 2 }` (Hotshot Mechanic, the NEO
   * Pilot token), "…saddles Mounts and crews Vehicles as though…" `{ plus:
   * 2, saddles: true }` (Dynamite Diver, the DFT Pilot token), "…crews
   * Vehicles **using its toughness rather than its power**" `{ toughness:
   * true }` (Giant Ox; Interface Ace with `saddles`). Only `affects: {
   * scope: "self" }` — an ability of the creature, so it's gone once the
   * creature loses its abilities (layer 6). Its power doesn't change for
   * anything else (the rulings): a 0-power Pilot still adds 2, and teamwork
   * (702.194a) or any other total-power cost reads the real power. Read as
   * the cost is offered (`Game.tapCostPower`), into the offer's `power`.
   *
   * `times`: "as though its power were **tripled**" `{ times: 3 }`, before
   * any `plus`; `stations`: it stations Spacecraft so too (rule 702.184a,
   * read as the station ability resolves — Sulu, Heroic Helmsman's "stations
   * Spacecraft and crews Vehicles as though his power were tripled" is `{
   * times: 3, stations: true }`). A station ability's own power read is
   * `{ powerOf, stationing }`.
   */
  readonly crewsAs?: {
    readonly plus?: number;
    readonly times?: number;
    readonly toughness?: true;
    readonly saddles?: true;
    readonly stations?: true;
  };
  /**
   * "If this creature would be destroyed, regenerate it" (rule 701.19b —
   * Mossbridge Troll, Knight of the Holy Nimbus): every destruction is
   * replaced by being tapped, removed from combat and having its damage
   * removed, with no shield and no limit. "Can't be regenerated" stops it
   * (701.19c), as it stops a shield. Only `affects: { scope: "self" }`, and
   * gone once it has lost its abilities.
   */
  readonly regeneratesInstead?: true;
  /**
   * The affected creatures "can attack as though they didn't have defender"
   * (Arcades, the Strategist; Felothar the Steadfast; High Alert). A
   * permission rather than a restriction, so it lifts only defender's "can't
   * attack" (rule 702.3b): summoning sickness, tapped creatures and every
   * `"cant-attack"` restriction still apply, and the creature still *has*
   * defender for anything that asks. Only consulted when a creature is
   * declared as an attacker — once attacking, it stays attacking if the
   * permission ends mid-combat (Arcades' ruling).
   *
   * `"players-who-attacked-you"` lifts it against some defenders only:
   * Weathered Sentinels' "can attack **players who attacked you during
   * their last turn** as though it didn't have defender" — a player (never a
   * planeswalker) who declared a creature attacking the creature's
   * controller during their own most recent turn
   * (`attackedYouDuringTheirLastTurn`).
   */
  readonly canAttackAsThoughNoDefender?: boolean | "players-who-attacked-you";
  /**
   * "You may have [the affected creature] assign its combat damage as though
   * it weren't blocked" (Thorn Elemental on `"self"`, Indomitable Might's
   * enchanted creature, Siege Behemoth's creatures you control while it's
   * attacking): as combat damage is assigned, a blocked creature's
   * controller may have it assign all of it to the player, planeswalker or
   * battle it's attacking (rule 510.1b) instead of to its blockers (510.1c)
   * — even when no blocker is left. A rule about how it assigns damage, not
   * an ability it has. The one-shot form is the `assign-as-though-unblocked`
   * effect (Gurzigost, Predatory Focus, Outmaneuver's mandatory one).
   */
  readonly assignAsThoughUnblocked?: true;
  /**
   * "You may assign this creature's combat damage divided as you choose among
   * defending player and/or any number of creatures they control" (Butcher
   * Orgg, on `"self"`): as combat damage is assigned (rule 510.1), the
   * attacker's controller is first asked whether to (`mayDivide`), blocked or
   * not, and if so divides it among the defending player and that player's
   * creatures (`dividing`), the blockers among them or not — any division,
   * with no lethal damage owed to anything. A blocked attacker whose blockers
   * have all gone deals no combat damage, so isn't asked (its ruling).
   */
  readonly divideCombatDamageAmongDefender?: true;
  /**
   * The affected permanents can't be sacrificed — Alexios, Deimos of
   * Kosmos's "~ can't be sacrificed" (`"self"`), Zurgo, Thunder's Decree's
   * "during your end step, Warrior tokens you control have 'This token can't
   * be sacrificed'" (a `filter` scope with a `turn-structure` condition).
   * Rule 701.21a: sacrificing is a move its controller makes, and one that
   * can't be sacrificed isn't moved — "sacrifice it" does nothing to it
   * (`sacrifice-source`'s "if you do" then fails), an edict or a "sacrifice
   * a creature" cost never offers it (another must be chosen, if there is
   * one), and a cost that names it ("Sacrifice ~", a Treasure's) can't be
   * paid, so that ability can't be activated. A completed Saga that can't be
   * sacrificed stays (rule 714.4). An ability like any other (layer 6): lost
   * with the rest when the permanent loses its abilities.
   */
  readonly cantBeSacrificed?: boolean;
  /**
   * "This Equipment can be attached only to a creature with power 3 or
   * greater" (O-Naginata; Gate Smasher's "toughness 4 or greater"), with
   * `affects: { scope: "self" }`: a permanent not matching this, from its
   * controller's side, is one it can't legally equip (rule 301.5c) — an
   * equip ability or other effect targeting one resolves without moving it
   * (701.3b), and it becomes unattached from a creature that stops matching
   * (704.5n). Lost with its other abilities.
   */
  readonly attachOnlyTo?: CardFilter;
  /**
   * "Can block an additional creature each combat" (rule 509.1a lets a
   * creature block one attacker; this is how many more): `1` for Brave the
   * Sands' and Two-Headed Giant of Foriys', `99` for Hundred-Handed One's
   * "an additional ninety-nine", `"any"` for "can block any number of
   * creatures" (Avatar of Hope). Several add up, and any number beats them
   * all. An ability (layer 6), lost with the rest; the effect form is the
   * `block-additional` effect. A creature blocking several attackers divides
   * its combat damage among them (510.1d).
   */
  readonly blockAdditional?: number | "any";
  /** "Can block an additional creature each combat **for each** [permanent]"
   * (Kemba's Legion's "for each Equipment attached to this creature"): the
   * battlefield's permanents matching this, read with this permanent as
   * `"source"` whenever its block limit is — so as blockers are declared
   * (509.1a, the ruling). In place of `blockAdditional`. */
  readonly blockAdditionalPer?: CardFilter;
  /**
   * "The 'legend rule' doesn't apply to [the affected permanents]" (rule
   * 704.5j): Sakashima of a Thousand Faces' "to permanents you control" is
   * `affects: { scope: "filter", filter: { controlledBy: "you" } }`, The
   * Master, Multiplied's "to creature tokens you control" adds `type` and
   * `token`, Mirror Gallery's "doesn't apply" an empty filter. A permanent it
   * reaches isn't one of the legendary permanents the rule counts, so it
   * neither goes nor makes another go. A rule change, not a characteristic:
   * nothing becomes nonlegendary, and it stops the moment this permanent
   * leaves or loses its abilities — when the rule applies again at once (the
   * Sakashima ruling). Read by `exemptFromLegendRule`.
   */
  readonly legendRuleOff?: true;
  /**
   * "Planeswalkers you control aren't put into their owners' graveyards for
   * having 0 loyalty" (Sanctum Lurker; `affects` the planeswalkers it
   * reaches): the state-based action of rule 704.5i passes over them, as
   * `legendRuleOff` does 704.5j's. Nothing else changes: damage still
   * removes their loyalty counters, and a loyalty ability that costs more
   * loyalty than they have still can't be activated (rule 606.6). Read by
   * `survivesZeroLoyalty`.
   */
  readonly zeroLoyaltySurvives?: true;
  /**
   * "If damage dealt to a planeswalker you control of the chosen type would
   * result in all loyalty counters on it being removed, instead all but one
   * of those counters are removed" (Deification; `affects` the planeswalkers
   * it reaches, `condition` its "as long as you control a creature"): a
   * replacement (rule 614.1a) of what the damage does (120.3c), not of the
   * damage — all of it is still dealt, lifelink and "whenever … deals
   * damage" included (the ruling). Read by `damageLeavesOneLoyalty`.
   */
  readonly damageLeavesOneLoyalty?: true;
  /**
   * "If this creature would leave the battlefield, exile it instead of
   * putting it anywhere else" as an ability of its own (rule 614.1a — Magar
   * of the Magic Strings' face-down 3/3, whose ability it is, so a copy of
   * it has it too): `affects: { scope: "self" }`. Read by
   * `hasExileIfLeavesAbility` beside the granted kind
   * (`PtModifier.grantsExileIfLeaves`), and lost with its abilities.
   */
  readonly exileIfLeaves?: true;
  /**
   * "[This] isn't legendary if it's a token" (Aeve, Progenitor Ooze): a
   * type-changing effect on itself (layer 4), so while this permanent is a
   * token on the battlefield it has no legendary supertype — not for the
   * legend rule, not for "legendary" filters. A storm copy is a token once
   * it resolves (rule 707.10f); the spell copy on the stack isn't one yet.
   * Applied before a layer-6 loss of abilities could take it away. Read
   * through `supertypesOf`; `affects` is irrelevant.
   */
  readonly notLegendaryIfToken?: true;
  /** "Spells you cast have delve" (Teval, Arbiter of Virtue): every spell
   * this permanent's controller casts, from anywhere, has delve (rule
   * 702.66) as it's cast, as if printed (`CardDefinition.delve`). */
  readonly spellsHaveDelve?: boolean;
  /** Keywords granted in layer 6. */
  readonly grantKeywords?: readonly Keyword[];
  /**
   * "~ has flying as long as an exiled card used to craft it has flying. The
   * same is true for first strike, double strike, …" (Wretched Bonemass;
   * Urborg Scavengers' "a card exiled with it"): each of `keywords` that some
   * card in `from` has now, granted in layer 6 for as long as one does. `from`
   * is the cards in exile linked to the static's source (rule 607.2a;
   * 702.167c for craft), matching `filter` if given.
   *
   * `"hexproof"` among them brings each "hexproof from [quality]" ability
   * those cards have too (a hexproof ability, rule 702.11d-e; Kathril, Aspect
   * Warper's ruling). `protection` is "protection" in the list: every
   * protection ability those cards have (rule 702.16a; Cairn Wanderer's
   * ruling), read as this static's source's own. A card "has" what its text
   * gives itself without condition; a quality only a choice made on the
   * battlefield names ("the chosen color") is nothing in exile.
   *
   * `landwalk` is "landwalk" in the list (Death-Mask Duplicant): every
   * landwalk ability those cards have (rule 702.14a, its ruling) — the named
   * ones (swampwalk) as keywords, any other ("nonbasic landwalk") as its land.
   * The static's `affects` says who has them: `"self"`, or `"attached"` for
   * "equipped creature has …" (Eater of Virtue).
   *
   * `from: { graveyard }` is the cards matching it in every graveyard instead
   * — "as long as a creature card with flying is in a graveyard, this creature
   * has flying. The same is true for …" (Cairn Wanderer: `{ graveyard: { type:
   * "creature" } }`; its ruling: all cards in all graveyards, each landwalk and
   * protection ability among them).
   *
   * `from: { exile }` is the cards in exile matching it, whoever owns them
   * and whatever exiled them — "as long as an **exiled creature card with a
   * blood counter on it** has flying, Rayami has flying. The same is true for
   * …" (Rayami, First of the Fallen: `{ exile: { type: "creature", counters:
   * { kind: "blood", … } } }`). A face-down exiled card has no characteristics
   * (rule 708.2a), so it matches no such filter.
   *
   * `from: "delved"` is the cards this card's printed delve exiled as it was
   * cast, **as they were** in exile then (Soulflayer's "if a creature card
   * with flying was exiled with this creature's delve ability"): matched
   * against `filter` and read as the spell is cast, kept on the permanent it
   * becomes (`GameObject.delvedKeywords`), so a card that later leaves exile
   * still counts. Keywords and "hexproof from" only; not `protection` or
   * `landwalk`.
   */
  readonly sharesKeywords?: {
    readonly from: "exiled-with-source" | "delved" | { readonly graveyard: CardFilter } | { readonly exile: CardFilter };
    readonly filter?: CardFilter;
    readonly keywords: readonly Keyword[];
    readonly protection?: true;
    readonly landwalk?: true;
  };
  /** Keywords it takes away in layer 6 — "equipped creature … **loses
   * flying**" (Starforged Sword). A loss applies at the static's timestamp
   * (rule 613.7): it removes the keyword from what had it before — printed,
   * or granted earlier — and a grant after it gives the keyword back.
   * `"protection"` and `"ward"` take every instance of those
   * ({@link LosableKeyword}). */
  readonly loseKeywords?: readonly LosableKeyword[];
  /**
   * Keywords the affected objects **can't have** — "creatures your opponents
   * control lose flying and can't have or gain flying" (the Archetypes). No
   * timestamp beats it: whatever would give the keyword, printed, granted
   * before or after, or a keyword counter, gives nothing while this applies,
   * so it already covers the "lose". A static grant comes back once this
   * stops applying; a grant made by a resolving spell or ability while it
   * applied never existed, and doesn't (the Archetypes' rulings). "Can't have
   * hexproof" takes every "hexproof from" too (rule 702.11e).
   */
  readonly cantHaveKeywords?: readonly Keyword[];
  /**
   * Layer 6 — the affected permanents **lose all abilities** (rule 613.1f):
   * Humility's "All creatures lose all abilities", an Aura's "Enchanted
   * creature loses all abilities" (Lignify, Darksteel Mutation, Kenrith's
   * Transformation beside a `setTypes`/`setSubtypes`/`setColors`/`setBasePt`).
   * Their printed abilities go, and so does every ability granted before the
   * static's timestamp; what is granted after it — by this same permanent
   * ("…and has '{T}: Add {C}'", `grantsActivated` / `grantKeywords`), or by a
   * later effect — stays (rule 613.7). A loss reaching another such static's
   * permanent takes that static away first (dependency, rule 613.8a); see
   * `staticAbilityLosses`. The static counterpart of the `become`
   * effect.
   */
  readonly loseAllAbilities?: true;
  /** "If this … leaves the battlefield, this effect continues until end of
   * turn" (Titania's Song): as its permanent leaves the battlefield with this
   * static working, the static carries on as a timed static (an
   * `EmblemState.expires` one, like the `timed-static` effect) controlled by
   * whoever controlled the permanent, until the cleanup step. Like the
   * static itself it reaches what comes along later (rule 611.3a). */
  readonly lingersAfterLeaving?: "end-of-turn";
  /** With `loseAllAbilities`: "…lose all abilities **except mana abilities**"
   * (Blood Sun). What it reaches keeps its mana abilities (rule 605.1a),
   * printed and granted alike, and loses every other one; a full loss beside
   * it still takes them (`manaAbilitiesLostAt`). */
  readonly exceptManaAbilities?: true;
  /** "…named Legitimate Businessperson" (Witness Protection): the name of what
   * this reaches, with `affects: { scope: "attached" }`, its only name for as
   * long as this applies. A copy of it isn't named that (rule 707.2). */
  readonly setName?: string;
  /** `setName` read off this static's permanent: "its name is **the last
   * chosen name**" (Psychic Paper) — the last of `GameObject.chosenNames`.
   * Nothing while none is chosen. */
  readonly setsChosenName?: true;
  /** "Equipped creature … has **all names of nonlegendary creature cards in
   * addition to its name**" (Spy Kit, with `affects: { scope: "attached" }`):
   * what this reaches has every name of the catalogue matching the filter
   * (`nameableCardNames` — every card a game here can hold) beside its own,
   * kept on `GameObject.allNames` by `refreshStaticNames`. So "with the same
   * name" reads, chosen names (Pithing Needle) and the legend rule (704.5j)
   * see each of them. A copy of it doesn't have them (rule 707.2). */
  readonly addsAllNames?: CardNameFilter;
  /**
   * "Enchanted creature is a copy of the chosen creature" (Metamorphic
   * Alteration, with `affects: { scope: "attached" }` and a
   * `choosePermanentOnEnter`): a copy effect (layer 1, rule 707.2) on what
   * this permanent is attached to, of the chosen permanent's copiable values
   * locked in as it was chosen (`GameObject.chosenCopy` — the rulings: not
   * what it becomes later, and whatever happens to it). Begun as this
   * becomes attached to a permanent (its timestamp then, rule 613.7e), kept
   * as one of that permanent's `temporaryCopies` for as long as this stays
   * attached to it, and ended while this has lost its abilities
   * (`Game.refreshStaticCopies`). A copy effect that begins later still
   * wins (613.7a).
   */
  readonly copyOfChosen?: true;
  /**
   * Toxic N granted in layer 6 (rule 702.164) — Karumonix, the Rat King's
   * "Other Rats you control have toxic 1". One more instance of toxic on each
   * affected creature, adding N to its total toxic value (702.164b) beside a
   * printed one (`CardDefinition.toxic`) and any other grant.
   */
  readonly grantToxic?: number;
  /** Activated abilities this static grants to every object it `affects`
   * (Chromatic Lantern: "Lands you control have '{T}: Add one mana of any
   * color.'"; Cryptolith Rite does the same for creatures). Rule 613 layer 6 —
   * ability enumeration (`legalActions` / `manaSources` / `activateAbility`)
   * consults these on top of a permanent's printed `activated`, appended after
   * them so printed-ability indices stay stable. */
  readonly grantsActivated?: readonly ActivatedAbility[];
  /**
   * "[This] has all activated abilities of [each matching object in a zone]"
   * (rule 613.1f, layer 6), granted to every object it `affects` like
   * `grantsActivated` — read live, so an object that stops matching takes
   * its abilities with it:
   *
   * - `zone: "graveyard"` — the cards in every graveyard matching `filter`
   *   (Necrotic Ooze's "all creature cards in all graveyards"; Thranduil, the
   *   Elvenking's "Elf cards in **your** graveyard" adds `ownedBy: "you"`);
   * - `zone: "library-top"` — the top card of this permanent's controller's
   *   library, while it matches (Skill Borrower's "as long as the top card of
   *   your library is an artifact or creature card");
   * - `zone: "battlefield"` — every other permanent matching (Experiment
   *   Kraj's "each other creature with a +1/+1 counter on it"; Marvin,
   *   Murderous Mimic's "creatures you control that don't have the same name
   *   as this creature" — `sameNameAsSource: false`), with all the abilities
   *   each has: its printed ones (unless it lost them), its basic land types'
   *   (rule 305.6) and those granted to it. Two such statics that read each
   *   other apply in dependency order, a loop in timestamp order (rule 613.8);
   * - `zone: "exile"` — every face-up card in exile matching (Rex, Cyber-Hound's
   *   "all cards in exile with brain counters on them", a `counters` filter;
   *   Mairsil, the Pretender's "all cards you own" adds `ownedBy: "you"`);
   * - `zone: "exiled-with"` — the face-up cards exiled **with this permanent**
   *   in this stint (rule 607.2a: an `exile` `linked` or `untilSourceLeaves`),
   *   matching: Steward of the Harvest's "creatures you control have all
   *   activated abilities of all land cards exiled with this creature", Hazel's
   *   Brewmaster's "Foods you control … all creature cards exiled with this
   *   creature". A typed land's printed mana ability is its intrinsic one (rule
   *   305.6), so a Forest card gives "{T}: Add {G}";
   * - `zone: "chosen-exiled"` — the card this permanent last chose with
   *   `choose-exiled-card`, while it stays in exile (Koh, the Face Stealer's
   *   "the last chosen card");
   * - `zone: "source"` — **this permanent itself**, given to the others it
   *   `affects` (Kasmina, Enigma Sage's "each other planeswalker you control
   *   has the loyalty abilities of Kasmina", `affects` other planeswalkers
   *   you control, `only: "loyalty"`, `filter: {}`): all it has, as
   *   `"battlefield"` reads each permanent — its printed abilities unless it
   *   lost them, and those granted to it (a Talent's on it included). Each
   *   granted ability works from the permanent that has it — its "this
   *   planeswalker" is that one (rule 201.5b; Kasmina's ruling) — and so is
   *   paid from that one's loyalty.
   *
   * `withTriggered` takes the cards' triggered abilities too ("all activated
   * and triggered abilities of the exiled card": Idris, Soul of the TARDIS),
   * for any zone holding cards rather than permanents. A trigger that works
   * only from another zone (`fromGraveyard`, `whileSuspended`,
   * `fromCommandZone`) isn't granted (rule 113.6).
   *
   * `onceEach` is "You may activate each of those abilities only once each
   * turn" (Mairsil): each card's ability has its own limit, kept per card so
   * it holds however the list shifts (the journal's `activated` entries).
   *
   * The permanent applying it is never one of the objects read. A card's
   * abilities that work only from another zone (`zone` — unearth, channel)
   * do nothing on the battlefield and aren't granted (rule 113.6). An ability
   * naming its card means the object that has it (rule 201.5b): Necrotic
   * Ooze's "Sacrifice Llanowar Elves" sacrifices the Ooze. `except` leaves
   * out mana abilities (Sharkey, Tyrant of the Shire) or loyalty abilities
   * (Scheming Fence); `only: "loyalty"` takes nothing else (Nicol Bolas,
   * Dragon-God). A loyalty ability gained this way is still one per
   * permanent per turn (rule 606.3), paid from this permanent's loyalty.
   */
  readonly grantsActivatedOf?: {
    readonly zone: "battlefield" | "graveyard" | "library-top" | "exile" | "exiled-with" | "chosen-exiled" | "source";
    readonly filter: CardFilter;
    readonly except?: "mana" | "loyalty";
    readonly only?: "loyalty";
    readonly withTriggered?: true;
    readonly onceEach?: true;
  };
  /**
   * **Static** abilities this static grants to every object it `affects`
   * (rule 613.1f, layer 6) — Inspiring Leader's "commander creatures you own
   * have 'Creature tokens you control get +2/+2'", Rune of Might's "as long
   * as enchanted permanent is an Equipment, it has 'Equipped creature gets
   * +1/+1 and has trample'", Sedge Sliver's "all Sliver creatures have 'This
   * creature gets +1/+1 as long as you control a Swamp'".
   *
   * Each granted static works from the object that has it, as its own would
   * (rule 113.10 — the granted text's "this creature" and "you" are that
   * object and its controller, "equipped creature" what it's attached to),
   * its effects timestamped by the later of that object's and this static's
   * source's (rule 613.7a). A loss of all abilities on the object later than
   * the grant takes it away (613.7). Read through `grantedStatics`, so every
   * scan that reads a `grant-static`'s statics reads these: P/T, keywords and
   * restrictions in the layer fold, "you can't lose the game", untap
   * restrictions and block rules, and (through `Game.staticsOfSource`) damage
   * replacements and prevention (Caduceus, Staff of Hermes), cost
   * modifications, play permissions and prohibitions. Not a layer-4 part (no
   * card grants one), or another `grantsStatic`.
   */
  readonly grantsStatic?: readonly StaticAbility[];
  /**
   * Triggered abilities this static grants to every object it `affects` —
   * Tyrant's Familiar's Lieutenant clause, "… and has 'Whenever this creature
   * attacks, it deals 7 damage to target creature defending player
   * controls.'"
   *
   * The mirror of `grantsActivated` in layer 6: `detectTriggers` consults
   * these on top of a permanent's printed `triggered`, appended after them so
   * a printed ability's index — which `PendingTrigger.abilityIndex` and the
   * stack object both carry — stays stable.
   */
  readonly grantsTriggered?: readonly TriggeredAbility[];
  /**
   * A permission (rule 601.3): while this permanent has this ability, its
   * controller may play the cards it reaches from `from`, on these terms. See
   * {@link StaticPlay}. `affects` is ignored: this changes what a player may
   * do, not a characteristic. Everything else (timing, a land drop, targets,
   * costs) is the cast's own. It lapses the moment the permanent leaves.
   */
  readonly mayPlay?: StaticPlay;
  /**
   * Keywords with costs this permanent gives cards in a **hand** (rule 604.1):
   * "each creature card in your hand has ninjutsu {2}{U}{B}" (Satoru Umezawa),
   * "each instant and sorcery card in your hand has miracle {2}" (Lorehold), "each
   * Vampire creature card you own that isn't on the battlefield has madness"
   * (Falkenrath Gorger: madness does nothing outside a hand, rule 702.35a).
   * `eachPlayer` reaches every player's hand, not just this permanent's
   * controller's (Homing Sliver). A card with the keyword printed has both.
   */
  readonly grantsToHand?: {
    readonly filter: CardFilter;
    readonly keywordValues: readonly KeywordValue[];
    readonly eachPlayer?: true;
  };
  /**
   * Keywords this permanent gives cards in its controller's **graveyard**
   * (rule 604.1 — a static ability reaches another zone when its text says
   * so): "each instant and sorcery card in your graveyard has flashback. The
   * flashback cost is equal to its mana cost" (Iroh, Grand Lotus, whose
   * "during your turn" is a `your-turn` `condition`), "each enchantment card
   * in your graveyard has escape. The escape cost is equal to the card's
   * mana cost plus exile three other cards from your graveyard" (The Master
   * of Keys). A `cost` of `"mana-cost"` is the card's own mana cost, so a
   * card with none gets nothing; a card with a printed flashback or escape
   * keeps its own. The grant ends the moment this permanent leaves, but a
   * spell already cast with it is still exiled as it leaves the stack.
   *
   * `eachPlayer` reaches every player's graveyard, not only this permanent's
   * controller's: "instant and sorcery cards **in graveyards** have
   * flashback" (Otaria). Whoever owns the card is the one who may use what
   * it's given, and the `filter`'s "you".
   */
  readonly grantsToGraveyard?: {
    readonly filter: CardFilter;
    readonly eachPlayer?: true;
    /** With `keyword: "beam-me-up"` and `returnToHand`, beam me up (Scotty,
     * Miracle Worker: "each card in your graveyard has beam me up. The beam
     * me up cost is equal to that spell's mana cost. Scotty can't be beamed
     * up to cast a spell this way" — `isSource: false` in the return's filter
     * is this permanent). With `keyword: "jump-start"` and `discard: 1`,
     * jump-start (rule 702.133a — Niv-Mizzet, Supreme's "each instant and
     * sorcery card in your graveyard that's exactly two colors has
     * jump-start"): `cost: "mana-cost"`, a card discarded beside it, as a
     * printed jump-start's. */
    readonly flashback?: {
      readonly cost: string | "mana-cost";
      readonly keyword?: "beam-me-up" | "jump-start";
      readonly discard?: number;
      readonly returnToHand?: { readonly filter: CardFilter; readonly count: number };
    };
    readonly escape?: { readonly cost: string | "mana-cost"; readonly exileCount: number };
    /** Mayhem (rule 702.187) — Green Goblin's "each nonland card in your
     * graveyard has mayhem. The mayhem cost is equal to its mana cost": cast
     * from the graveyard the turn it was discarded, for this cost. A card
     * with mayhem of its own uses its own. */
    readonly mayhem?: { readonly cost: string | "mana-cost" };
    /** Dredge N (rule 702.52) — The Necrobloom's "land cards in your
     * graveyard have dredge 2". A card with dredge of its own uses its own. */
    readonly dredge?: number;
    /**
     * Any other keyword ability, each with its cost (see
     * {@link GraveyardKeywordGrant}): "each artifact card in your graveyard
     * has unearth {1}{B}{R}" (Mishra, Tamer of Mak Fawa), "… has encore. Its
     * encore cost is equal to its mana cost" (Wire Surgeons), "… has encore
     * {X}, where X is its mana value" (Graywater's Fixer, `cost:
     * "mana-value"`), "Merfolk and Druid cards in your graveyard have
     * retrace" (Deeproot Historian). The ability goes with this permanent; a
     * spell already cast or an ability already activated with it carries on.
     */
    readonly keywords?: readonly GraveyardKeywordGrant[];
  };
  /**
   * "You may cast creature spells from your graveyard using their sneak
   * abilities" (Ninja Teen): this permanent's controller may cast the
   * matching cards in their graveyard with sneak (rule 702.190a) — a sneak of
   * their own or one `grantsToGraveyard` gives them — in their declare
   * blockers step, as from their hand.
   */
  readonly castWithSneakFromGraveyard?: { readonly filter: CardFilter };
  /**
   * Layer 4 off the battlefield (rule 604.1, the static reaching other zones
   * as its text says): cards of the card type `ofType` this permanent's
   * controller owns that aren't on the battlefield, and such spells they
   * control, get these types — "the same is true for creature spells you
   * control and creature cards you own that aren't on the battlefield"
   * (Arcane Adaptation, Maskwood Nexus, Biotransference). `zones` narrows the
   * reach — "each creature card in your graveyard has the chosen creature
   * type" (Ashes of the Fallen). A face-down card has no types to add to
   * (rule 708.2). Beside a battlefield half's own `addsChosenCreatureType` /
   * `addSubtypes` / `addTypes`, or alone under `affects: { scope: "self" }`.
   */
  /**
   * "As long as [this] isn't on the battlefield, it's a 1/1 Insect creature in
   * addition to its other types" (Grist, the Hunger Tide): this card's own
   * layer 4 and base P/T everywhere but the battlefield (rule 113.6c), a card
   * or a spell. A face-down one has no types to add to (rule 708.2).
   */
  readonly selfOutsideBattlefield?: {
    readonly addTypes: readonly CardType[];
    readonly addSubtypes: readonly string[];
    readonly power: number;
    readonly toughness: number;
  };
  readonly outsideBattlefield?: TypePatch & ColorPatch & {
    /** Every player's cards and spells ("All cards that aren't on the
     * battlefield", Mycosynth Lattice), where the default is yours: a spell
     * you control, a card you own. */
    readonly whose?: "all";
    /** Only cards and spells that are one of these card types, as they
     * stand without this. */
    readonly ofType?: readonly CardType[];
    /** And not this card type ("nonland permanent cards", Encroaching
     * Mycosynth). */
    readonly notType?: CardType;
    readonly zones?: readonly ("hand" | "library" | "graveyard" | "exile" | "command" | "stack")[];
    readonly addsChosenCreatureType?: true;
    /** "Are the chosen type" with no "in addition" (Conspiracy): every other
     * creature type goes (rule 205.1a). */
    readonly setsChosenCreatureType?: true;
    /** Layer 7c off the battlefield: "creature spells you control and
     * creature cards you own in any zone other than the battlefield or the
     * stack get +3/+3" (The Muckslinger Gang) — what a P/T-reading filter, a
     * "power 2 or less" tutor or reanimation, then sees. */
    readonly grantPt?: readonly [number, number];
    /** Layer 6 off the battlefield: "creature cards you own that aren't on
     * the battlefield **have flash**" (Teferi, Mage of Zhalfir) — a keyword
     * the cards themselves have (rule 113.6), so every timing check and every
     * `hasKeyword` filter sees it wherever the card may be cast from, where
     * `castAsThoughFlash` is only a permission of its controller's. Gone
     * while the source has lost its abilities. */
    readonly keywords?: readonly Keyword[];
  };
  /**
   * An alternative cost (rule 118.9) for the spells this permanent's
   * controller casts — Jodah, Archmage Eternal's "you may pay
   * {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast",
   * narrowed by `filter` when given. Offered as the `altCost` cast variant
   * of any spell cast for its mana cost (not one already cast for another
   * alternative cost — flashback, escape, foretell, a free cast); a card
   * with an alternative cost of its own (Sephara) offers that one instead.
   *
   * `energy`: energy paid with it (rule 107.14) — Nissa, Worldsoul
   * Speaker's "you may pay eight {E} rather than pay the mana cost for
   * permanent spells you cast" is `mana: "{0}"`, `energy: 8`; offered only
   * while the caster has that much, and paid as the spell is cast. An {X}
   * in the spell's mana cost is then 0 (rule 107.3b). `flash`: a spell cast
   * for this cost may be cast as though it had flash (Primal Prayers' "if
   * you cast a spell this way, you may cast it as though it had flash" —
   * rule 601.3c: it may be begun any time an instant could).
   *
   * `payLifeManaValue`: "by paying life equal to its mana value rather than
   * paying its mana cost" with `mana: "{0}"` (Demon of Fate's Design, Access
   * Maze): X is 0 and a spell's face counts its own (rules 107.3b, 119.4).
   * `oncePerTurn` + `yourTurnOnly` is "once during each of your turns", spent
   * per permanent as it's cast; `fromHand` is "cast a spell from your hand"
   * (and Tamiyo, Field Researcher's emblem's "you may cast spells from your
   * hand without paying their mana costs", `mana: "{0}"`; Omniscience).
   *
   * `fromZones` is a zone of another kind it reaches: "a creature spell you
   * cast from exile" (Tlincalli Hunter) is `["exile"]`, and beside `fromHand`,
   * "from your hand or the top of your library" (One with the Multiverse)
   * `["library"]` — the top card, under a permission to cast it. `anyPlayer`
   * is "any player may cast …" (Aluren): the spells of every player, this
   * permanent's controller's as well. `filter` is judged as the spell it would
   * be (rule 601.3e: the face cast, X 0), against this permanent: an operand
   * `{ amount }` reads it, so "mana value X or less, where X is the number of
   * time counters on this" (As Foretold) and "… the number of creatures you
   * control" (Omnipresence) are `manaValue: { op: "lte", n: { amount } }`.
   *
   * `discard` is a card discarded from the caster's hand as the cost: Dream
   * Halls' "rather than pay the mana cost for a spell, its controller may
   * discard a card that shares a color with that spell" (`mana: "{0}"`,
   * `anyPlayer`, `discard: { sharesColor: true, text }`). Chosen as the cost
   * is paid, the spell on the stack (601.2h); `sharesColor` is a color in
   * common with the spell as it's cast (rule 105.2 — its face, rule 601.3e),
   * so a colorless spell has no such card and isn't offered it, and
   * `filter` narrows the card further. Only the mana cost is replaced: the
   * spell's additional costs are still paid (its ruling).
   *
   * `collectEvidence` is Conspiracy Unraveler's "you may collect evidence 10
   * rather than pay the mana cost for spells you cast" (`mana: "{0}"`): the
   * caster exiles cards with total mana value that much or more from their
   * graveyard (rule 701.59a), chosen as the cost is paid, the spell already
   * on the stack (601.2h) — so a spell cast from the graveyard is never among
   * them. Offered only while the graveyard holds that much besides the
   * spell (701.59b); beside a spell's own "you may collect evidence N"
   * (Crimestopper Sprite) both are paid, from cards set apart, and the
   * evidence is collected twice. It isn't that spell's "if evidence was
   * collected" (rule 701.59c: linked to its own cost).
   *
   * `manaIsManaValue` is Kentaro, the Smiling Cat's "you may pay {X} rather
   * than pay the mana cost for Samurai spells you cast, where X is that
   * spell's mana value" (`mana: "{X}"`, which it replaces): the cost is
   * that many generic mana, the mana value of the spell it would be (its
   * face, rule 601.3e; an {X} in its cost counted as 0, rule 107.3b).
   */
  readonly alternativeCostForSpells?: {
    readonly mana: string;
    readonly manaIsManaValue?: true;
    readonly filter?: CardFilter;
    readonly discard?: { readonly filter?: CardFilter; readonly sharesColor?: true; readonly text: string };
    readonly collectEvidence?: number;
    readonly energy?: number;
    readonly flash?: true;
    readonly payLifeManaValue?: true;
    readonly oncePerTurn?: true;
    /** Which casts it reaches ("from your hand", "from exile", "during your
     * turn") — see {@link SpellCastClause}. Read from the caster's side. */
    readonly when?: SpellCastClause;
    readonly anyPlayer?: true;
  };
  /** "Each power-up ability of permanents you control can be activated an
   * additional time" (Wonder Man, Hollywood Hero): each power-up ability its
   * controller's permanents have may be activated this many more times, in the
   * time power-up's own "only once" gives. */
  readonly additionalPowerUps?: number;
  /** "During your turn, as long as you haven't activated an exhaust ability
   * this turn, you may activate exhaust abilities as though they haven't been
   * activated" (Elvish Refueler): its controller's exhaust abilities skip
   * their "activate only once" while it's their turn and they haven't begun
   * to activate an exhaust ability this turn (rule 702.177b — the journal's
   * `activated` entries `how: "exhaust"`). Only abilities exhaust itself
   * marks: an "activate only once" that isn't exhaust isn't one (702.177a). */
  readonly exhaustReactivation?: true;
  /** "You may pay {0} rather than pay the echo cost for permanents you
   * control" (Thick-Skinned Goblin): each echo trigger (rule 702.30a, the
   * `echo()` helper's `unless` with `echoCost`) of a permanent this one's
   * controller controls offers a {0} beside the echo cost, paid by
   * acknowledging it (rule 118.5). */
  readonly echoCostMayBeZero?: true;
  /**
   * "You may pay `mana` rather than pay the [kind] cost of …" (rule 602.2b):
   * the abilities of that kind this permanent's controller could activate have
   * a second one at `mana`, beside the first, which is how the player chooses.
   * `kind` is `"cycling"` (New Perspectives; a typecycling cost is a cycling
   * cost too, 702.29f — X is 0 in it, and it still discards the card, since
   * only the `[Cost]` of "[Cost], Discard this card" is replaced), `"equip"`
   * (Forge Anew; an equip variant is an equip ability, 702.6c; reconfigure
   * isn't) or `"power-up"` (Advancing the Spirit). The cost replaced is the whole
   * cost; what raises or lowers it still applies. `firstEachTurn` is "of the
   * first [kind] ability you activate each turn", counting every one this
   * player has activated this turn, before this arrived too (Gavi; the
   * static's `condition` says "during each of your turns").
   *
   * `"crew"` is Heart of Kiran's "You may remove a loyalty counter from a
   * planeswalker you control rather than pay Heart of Kiran's crew cost":
   * each crew ability of this permanent alone (702.122a) has a second one at
   * `cost` — any cost, not only mana — `costText` naming it after the
   * ability's own text. It's still a crew ability (`crew`), so it crews the
   * Vehicle with none of its creatures (702.122c) and its resolving makes the
   * Vehicle "become crewed" (702.122e); a counter removed for it is no
   * loyalty ability (the ruling).
   */
  readonly alternativeAbilityCost?:
    | {
        readonly kind: "cycling" | "equip" | "power-up";
        readonly mana: string;
        readonly firstEachTurn?: true;
      }
    | {
        readonly kind: "crew";
        /** The whole cost paid instead. */
        readonly cost: AbilityCost;
        /** How `cost` reads: "Remove a loyalty counter from a planeswalker
         * you control". */
        readonly costText: string;
      };
  /**
   * "Damage can't be prevented" (rule 615.12 — Leyline of Punishment, `{}`):
   * prevention effects prevent none of the damage it covers (their other
   * effects still happen, and a shield isn't used up). `by` narrows it to
   * damage from sources matching a filter from this permanent's
   * controller's side (Questing Beast's "creatures you control"), `fromSelf`
   * to this permanent's own damage (Excruciator), `combat` to combat damage
   * (Frenzied Baloth).
   */
  readonly damageCantBePrevented?: {
    readonly by?: CardFilter;
    readonly fromSelf?: true;
    readonly combat?: true;
  };
  /**
   * "Black and/or red permanents and spells are colorless sources of damage"
   * (Ghostly Flame, `{ anyOf: [{ colors: ["B"] }, { colors: ["R"] }] }`): a
   * permanent or a spell matching this filter, from this permanent's
   * controller's side, is a colorless source as anything looks at the damage
   * it would deal or deals — protection (702.16e), a prevention or
   * replacement effect's source filter ("a red source"), a chosen source's
   * shield rechecking its filter (609.7b) — while its own colours stay as
   * they are for everything else (targeting, and a trigger on a red spell
   * dealing damage still triggers: the rulings). A source that has left the
   * battlefield is read as it last existed there. `Game.damageSourceColorless`
   * (`isColorlessDamageSource` in prohibitions.ts).
   */
  readonly colorlessDamageSources?: CardFilter;
  /**
   * "This creature can't be destroyed by lethal damage unless lethal damage
   * dealt by a single source is marked on it" (Ogre Enforcer, `affects: {
   * scope: "self" }`): the lethal-damage state-based action (704.5g) destroys
   * it only once one source's share of the damage marked on it
   * (`GameObject.damageMarkedBy`) is lethal by itself — sources don't add up
   * (the ruling). Deathtouch (704.5h) and 0 toughness (704.5f) are untouched.
   */
  readonly lethalDamageFromOneSource?: true;
  /**
   * "All damage is dealt as though its source had wither" (Everlasting
   * Torment, `{ keyword: "wither" }`): every source's damage, from any zone,
   * whoever controls it, is dealt as a source with that keyword deals it
   * (rules 120.3d, 702.80a; `"infect"` 702.90b-c as well) — without the
   * source having the keyword, so nothing that asks whether it has wither
   * sees it. `to: "you"` is only the damage dealt to this permanent's
   * controller: Phyrexian Unlife's "as long as you have 0 or less life, all
   * damage is dealt to you as though its source had infect" (with a
   * `life-total` `condition`), poison counters in place of loss of life
   * (702.90b). Damage dealt at once is read as it stood before any of it:
   * the damage that takes you to 0 or less is all loss of life.
   */
  readonly damageAsThoughSourceHad?: { readonly keyword: "wither" | "infect"; readonly to?: "you" };
  /** "Blitz costs you pay cost {1} less for each time you've cast your
   * commander from the command zone this game" (Henzie): every blitz cost
   * this permanent's controller pays, printed or granted, less that much
   * generic mana. */
  readonly blitzCostReductionPerCommanderCast?: boolean;
  /**
   * "**As you cascade**, you may put a land card from among the exiled cards
   * onto the battlefield tapped" (Averna, the Chaos Bloom): an effect this
   * permanent's controller applies in each of their cascades (rule 702.85a),
   * after the last card is exiled and before they choose whether to cast the
   * card found — or with nothing found, before the exiled cards go to the
   * bottom (its rulings). The cascade's exiled cards are the resolution's
   * `"exiled-this-way"`. Each such static applies once a cascade.
   */
  readonly asYouCascade?: EffectSpec;
  /**
   * Keywords and abilities the spells this permanent's controller casts have
   * while they're on the stack (rule 113.6 — a spell's abilities work there):
   * Abaddon the Despoiler's "during your turn, spells you cast from your hand
   * with mana value X or less have cascade" (a `your-turn` `condition`,
   * `castFrom: ["hand"]`, a `manaValue` compare on an `{ amount }` operand,
   * and a `this-cast` cascade trigger in `triggered`), The First Sliver's
   * "Sliver spells you cast have cascade", "spells you cast have lifelink".
   * `filter` is matched against the spell, from this permanent's
   * controller's side. A granted `this-cast` trigger fires as the spell is
   * cast; granted keywords are the spell's own (lifelink and deathtouch on
   * the damage it deals).
   */
  readonly grantsToSpells?: {
    readonly filter?: CardFilter;
    readonly castFrom?: readonly ZoneType[];
    readonly keywords?: readonly Keyword[];
    /** Keywords with costs the spells have as they're cast (see
     * {@link KeywordValue}): "each creature spell you cast has emerge. The
     * emerge cost is equal to its mana cost" (Herigast), "artifact spells you
     * cast have replicate {2}{U}" (Hugh), blitz, evoke, offspring, prowl,
     * freerunning, web-slinging. Judged as the card would be cast
     * (`castGrantReaches`, rule 601.2b), beside any printed one. */
    readonly keywordValues?: readonly KeywordValue[];
    readonly triggered?: readonly TriggeredAbility[];
    /** The spells have split second (rule 702.61) while they're on the stack
     * — Shadow the Hedgehog's "each spell you cast has split second if mana
     * from an artifact was spent to cast it" (`filter: { manaFrom: { type:
     * "artifact" } }`). Read wherever a printed split second is. */
    readonly splitSecond?: boolean;
    /** The spells **can't be countered** (rule 101.2): Prowling
     * Serpopard's "creature spells you control can't be countered"
     * (`filter: { type: "creature" }`), Hexing Squelcher's "spells you
     * control" (no filter). Read where a printed "this spell can't be
     * countered" is, as the counter would happen — a spell that stops
     * matching, or whose granting permanent leaves, can be countered again.
     * Every spell its controller controls counts, a copy too, and not only
     * ones cast from the hand. */
    readonly cantBeCountered?: boolean;
    /** With `cantBeCountered`: **abilities** can't be countered either —
     * Spider-Punk's "spells **and abilities** can't be countered" (with
     * `allSpells`). Every activated and triggered ability on the stack (rule
     * 113.1b's objects there; mana abilities never are), whoever's when
     * `allSpells`, otherwise this permanent's controller's; `filter` and
     * `castFrom`, which describe a spell, don't apply to them. Still
     * targetable by "counter target ability" — it just isn't countered
     * (the card's ruling). Read where a spell's grant is
     * (`spellCantBeCountered`). */
    readonly andAbilities?: boolean;
    /** Every player's spells, not just this permanent's controller's —
     * Lier, Disciple of the Drowned's "**Spells** can't be countered". */
    readonly allSpells?: boolean;
    /** The spells have casualty N (rule 702.153) — Silverquill, the
     * Disputant's "each instant and sorcery spell you cast has casualty 1":
     * as one is cast its caster may sacrifice a creature with power N or
     * greater, and if they do, it's copied. One more instance beside a
     * printed one (`CardDefinition.casualty`) or another grant, each paid
     * and copying separately (702.153b). Read as the spell is cast. */
    readonly casualty?: number;
    /** The spells have conspire (rule 702.78) — Wort, the Raidmother's
     * "each red or green instant or sorcery spell you cast has conspire":
     * one more instance beside a printed one, each paid and copying
     * separately (702.78b). Read as the spell is cast. */
    readonly conspire?: boolean;
    /** The spells have **convoke** (rule 702.51) — Chief Engineer's
     * "artifact spells you cast have convoke", Hoarding Broodlord's "spells
     * you cast from exile" (`castFrom: ["exile"]`). Judged as the spell is
     * cast, where the card is then; several instances are redundant
     * (702.51b). With improvise too (printed or granted), the caster taps
     * creatures for convoke and artifacts for improvise in one payment. */
    readonly convoke?: true;
    /** The spells have **improvise** (rule 702.126) — Inspiring Statuary's
     * "nonartifact spells you cast have improvise": each artifact tapped
     * pays {1}. Read as `convoke` is. */
    readonly improvise?: true;
    /** "As an additional cost to cast creature spells, you may pay any
     * amount of mana. If you do, that creature enters with that many
     * additional +1/+1 counters on it" (Chorus of the Conclave, `filter: {
     * type: "creature" }`): an optional additional cost (rule 601.2b) of
     * any amount of mana, generic in the total cost (601.2f), so anything
     * that pays generic mana pays it (convoke, the ruling). Offered as one
     * cast per amount the caster's mana could reach
     * (`KeywordCostsPaid.anyAmountOfMana`), and as many `counter`s go on the
     * permanent it becomes (`GameObject.entersWithCounters`). Only spells
     * cast while this is on the battlefield (the rulings: not itself, nor a
     * creature put onto the battlefield). */
    readonly anyAmountOfMana?: { readonly counter: string };
    /** "As an additional cost to cast creature spells, you may pay {3}. If
     * you do, when that creature enters, …" (Jace's Bloomburrow, `filter: {
     * type: "creature" }`): an optional additional cost (rule 601.2b) of a
     * fixed amount of mana, so beside any other cost (118.9d), offered as a
     * second way to cast each spell it reaches (`KeywordCostsPaid
     * .optionalCost`). Paying it sets up `whenEnters`, a delayed trigger
     * (603.7a) that fires once, as the permanent that spell becomes enters.
     * Its source is the object with this static and its controller that
     * object's as the cost was paid (603.7g): it still triggers once this has
     * left, whatever the permanent's own abilities, and a copy of the spell
     * has none. In it `"trigger-object"` is the permanent that entered. */
    readonly optionalCost?: {
      readonly mana: string;
      readonly whenEnters: { readonly targets: readonly TargetSpec[]; readonly effect: EffectSpec; readonly text: string };
    };
    /** Only the first spell matching `filter` its controller casts each turn
     * — Anhelo, the Painter's "**the first** instant or sorcery spell you
     * cast each turn has casualty 2". Spells cast earlier this turn count,
     * even ones cast before this permanent arrived (`PlayerState
     * .spellsCastThisTurnAs`, each read as it was cast). */
    readonly firstEachTurn?: boolean;
  };
  /** "You have no maximum hand size" (Thought Vessel, Reliquary Tower). A
   * property of the *controller*, not of anything this ability `affects`, so
   * it's read straight off the battlefield at cleanup rather than through the
   * layer system. `"each-player"` is Folio of Fancies' "players have no maximum
   * hand size". */
  readonly noMaxHandSize?: boolean | "each-player";
  /** "You may look at an additional two cards each time you surveil"
   * (Enhanced Surveillance: `2`): its controller's surveils of one or more
   * look at that many more cards, which are among those that may go to the
   * graveyard or stay on top in any order (rule 701.25b). Not a replacement
   * effect, and a surveil of 0 isn't one to enlarge (701.25c). Several add
   * up. Always taken — every card looked at may stay where it was. Read in
   * `Game.beginScry`. */
  readonly surveilAdditional?: number;
  /** "If a creature you control would connive, instead you draw a card,
   * then that creature connives" (Leader, Super-Genius): a replacement
   * (rule 614.1a) its controller applies once per such ability (614.5 — each
   * modifies the event once), read as the creature connives, of the player
   * who controls it then (as it last existed if it has left, 701.50b). */
  readonly conniveDrawsFirst?: true;
  /** "You don't lose unspent red mana as steps and phases end" (Leyline
   * Tyrant): mana of these types in the controller's pool isn't emptied as
   * each step and phase ends (rule 500.4) — cleanup included, so it lasts
   * into later turns while this is on the battlefield (the ruling). Gone, the
   * mana is lost as the step or phase it left in ends. Like `noMaxHandSize`,
   * a property of the player, read off the battlefield. */
  readonly keepsUnspentMana?: readonly ManaType[];
  /** With `keepsUnspentMana`: **every** player keeps that mana, not just this
   * permanent's controller — Upwelling's "players don't lose unspent mana as
   * steps and phases end" (every type). */
  readonly keepsUnspentManaEachPlayer?: true;
  /** "If you would lose unspent mana, that mana becomes **black** instead"
   * (Omnath, Locus of All; Ozai, the Phoenix King's red) — Kruphix's
   * replacement to another type, or to `"C"` itself (Kruphix): every unit
   * its controller would lose as a step or phase ends stays, that type, its
   * restrictions and riders kept. Where several would apply to the same
   * mana, one does (rule 616.1 — the controller's to choose; the engine takes
   * the newest). Read off the battlefield like `keepsUnspentMana`. */
  readonly unspentManaBecomes?: ManaType;
  /** "A player losing unspent mana causes that player to lose that much
   * life" (Yurlok of Scorch Thrash): as each step and phase ends (rule
   * 500.4), every player loses 1 life for each mana actually emptied from
   * their pool — none for mana a keep or a "becomes" replacement saved. Not
   * damage. Once per such permanent (a token stack is that many). Read off
   * the battlefield, whoever controls it. */
  readonly manaLossCausesLifeLoss?: true;
  /** "If a land is tapped for mana, it produces {B} instead of any other
   * type" (Infernal Darkness), "if tapped for mana, Plains produce {R},
   * Swamps produce {G}, …" (Reality Twist): a replacement on the mana a
   * land's {T} mana ability makes (rules 106.12, 614.1a) — every unit it
   * would make is that type instead, the amount and any restriction kept.
   * Each entry is one land kind (`filter`, absent for any land) and what it
   * produces; `tapper: "you"` only when this permanent's controller taps it,
   * `"any"` whoever does. Mana triggered abilities add on the tap isn't the
   * land's and isn't changed. Where several would apply to one tap, one does
   * (rule 616.1 — the tapping player's to choose; the engine takes the
   * newest). Read off the battlefield. */
  readonly manaProduction?: readonly ManaProductionRule[];
  /** "While voting, you may vote an additional time" (Tivit, Seller of
   * Secrets — rule 701.38d): as its controller votes, they may cast one more
   * vote for each of these they control, at the same time (the extra vote is
   * optional, asked after their first). Read off the battlefield, and off a
   * plane or an emblem (Crime Scene); `affects` is ignored. */
  readonly votesAdditionalTime?: boolean;
  /** "While voting, you get an additional vote" (Brago's Representative —
   * rule 701.38d): as its controller votes, they cast one more vote for each
   * of these they control, at the same time — not optional, unlike
   * `votesAdditionalTime`'s. Read off the battlefield the same way; `affects`
   * is ignored. */
  readonly getsAdditionalVote?: true;
  /** "The first spell you cast during each of your turns has assist" (Yume,
   * Chronicler of Valor — rule 702.132): its controller's spell cast while
   * it's their turn and they've cast no other spell this turn. Read off the
   * battlefield like `votesAdditionalTime`; `affects` is ignored. */
  readonly assistFirstSpellOfYourTurns?: true;
  /** "Reveal the first card you draw on each of your turns" (Keranos, God of
   * Storms — rule 701.20a): as its controller draws their first card of a
   * turn of theirs, every player sees it. Its "whenever you reveal a land
   * card this way" triggers are `draws` triggers (`nthEachTurn: 1`) whose
   * `whileCondition` asks that it's your turn and what the card is. Read off
   * the battlefield like `keepsUnspentMana`. `"each-turn"`: "Reveal the
   * first card you draw each turn", whoever's turn it is (Rowen, Primitive
   * Etchings), its "this way" triggers `draws` with `nthEachTurn: 1` and a
   * drawn-card `filter` alone. */
  readonly revealsFirstDrawEachTurn?: boolean | "each-turn";
  /** "**The chosen player** reveals each card they draw" (Booby Trap — rule
   * 701.20a): every card the player this permanent chose as it entered
   * (`choosePlayerOnEnter`, `GameObject.chosenPlayer`) draws is shown to
   * every player as it's drawn, so a `draws` trigger on what it is ("when
   * the chosen player draws a card with the chosen name") reads a public
   * card. Read off the battlefield, whoever controls it, and off the command
   * zone. `"each-player"`: "**Players** reveal each card they draw" (Sea of
   * Sand). */
  readonly revealsDraws?: "chosen-player" | "each-player";
  /** "**You draw cards from the bottom of your library** rather than the
   * top" (River Song's Meet in Reverse): every card this permanent's
   * controller draws, by any draw — the draw step's, an effect's, a cost's —
   * is the bottom card of their library, not the top one rule 121.1 names.
   * Otherwise a draw like any other (the ruling): a replacement of the draw
   * still applies, it counts as drawn, and an empty library is still an
   * attempt to draw from one. Read off the battlefield like
   * `revealsFirstDrawEachTurn`. */
  readonly drawsFromBottom?: "you";
  /** "**You** have hexproof" (rule 702.11d — Shalai, Voice of Plenty): this
   * permanent's controller can't be the target of spells or abilities their
   * opponents control. Like `noMaxHandSize`, a property of the player, read
   * off the battlefield as a target is checked (`playerHasHexproof`);
   * `affects` is ignored. */
  readonly playerKeywords?: readonly ("hexproof" | "shroud")[];
  /**
   * "**You** have protection from …" (rule 702.16 — Serra's Emissary's "you
   * … have protection from the chosen card type", Runed Halo's "from the
   * chosen card name", Gor Muldrak's "from Salamanders"): this permanent's
   * controller can't be the target of a spell with the quality or an
   * ability from a source with it (702.16b), can't be enchanted by an Aura
   * with it — a Curse already on them falls off as a state-based action
   * (702.16c) — and damage a source with it would deal them is prevented
   * (702.16e). The qualities are `protection`'s, ORed, with `chosenColor` /
   * `chosenCardType` read off this permanent's `chosenOnEnter` and a
   * `filter` read with this permanent as its source (`chosenName`). Like
   * `playerHexproof`, a property of the player read off the battlefield
   * (`playerProtectionBlocks`); `affects` is ignored.
   */
  readonly playerProtection?: {
    readonly colors?: readonly Color[];
    readonly types?: readonly CardType[];
    readonly filter?: CardFilter;
    readonly chosenColor?: true;
    readonly chosenCardType?: true;
    /** Protection from players, as `protection`'s (rule 702.16k — Absolute
     * Virtue's "you have protection from each of your opponents"). */
    readonly fromPlayers?: "opponents" | "chosen";
  };
  /**
   * "**You control your opponents while they're searching their libraries**"
   * (rule 723.2 — Opposition Agent): that search's choice is this permanent's
   * controller's to make (`searchControlOver`). Of several, the one most
   * recently entered (the ruling). `affects` is ignored.
   */
  readonly controlsOpponentsSearching?: true;
  /**
   * "**While an opponent is searching their library, they exile each card they
   * find. You may play those cards for as long as they remain exiled**, and you
   * may spend mana as though it were mana of any color to cast them" (Opposition
   * Agent): whatever the search said to do with its finds, in any zone it
   * covers, and its other instructions can't see them there (the rulings). With
   * two such permanents the found card's owner chooses which applies (rule
   * 616.1), and they're being controlled (`searchExileFor`). `affects` is
   * ignored.
   */
  readonly exilesOpponentsFinds?: { readonly spendAs?: SpendAs };
  /**
   * "**If an opponent would search a library, that player searches the top four
   * cards of that library instead**" (Aven Mindcensor): `top` cards, the same
   * ones all through the search, and it's still a search of that library, which
   * is still shuffled (the rulings). `affects` is ignored.
   */
  readonly opponentsSearchTop?: { readonly top: number };
  /**
   * "**Damage that would reduce your life total to less than N reduces it to N
   * instead**" (Ali from Cairo, 1; Elderscale Wurm, 7), for this permanent's
   * controller: the static form of `player-effect`'s `damageLifeFloor`, read
   * by `playerDamageLifeFloor` as damage is dealt. The damage is still dealt in
   * full, a total already below N drops as normal (which is all Elderscale
   * Wurm's "as long as you have 7 or more life" says), and a loss or payment of
   * life isn't damage. `condition` for Worship's "if you control a creature".
   * `affects` is ignored.
   */
  readonly damageLifeFloor?: number;
  /**
   * "Creatures can't attack you unless their controller pays {N} for each
   * creature they control that's attacking you" (Ghostly Prison,
   * Propaganda): a cost to attack this permanent's controller (rule
   * 508.1h), per attacking creature. `affects` is ignored; a `condition`
   * turns it on and off (Archangel of Tithes' "as long as this creature is
   * untapped").
   *
   * - `generic`: that much mana a creature — a number, or a count read live
   *   from this permanent's controller's side (Sphere of Safety's "where X is
   *   the number of enchantments you control", Collective Restraint's domain).
   * - `life`: that much life a creature instead, or as well (rule 119.4).
   * - `phyrexian`: one Phyrexian mana pip of that colour a creature, as
   *   well (Norn's Annex's "pays {W/P} for each of those creatures"): each
   *   paid with that mana or 2 life (rule 107.4f), the attacker choosing
   *   for each (its ruling) — the declaration's `phyrexianLife` says how
   *   many go in life; omitted, mana pays what it can.
   * - `covers`: which attacks it taxes. Absent, `"you"`: only the player, so
   *   a creature attacking their planeswalker pays nothing (Ghostly Prison's
   *   ruling). `"you-and-planeswalkers"` is "you or planeswalkers you control"
   *   (Baird, Steward of Argive); `"planeswalkers"` is "planeswalkers you
   *   control" alone (Onakke Oathkeeper). A battle is none of them.
   *
   * For a while rather than as long as it's on the battlefield: the
   * `player-effect` effect's `attackTax` (Forbidding Spirit, Sivitri, War Tax).
   */
  readonly attackTax?: {
    readonly generic?: number | CountSpec;
    readonly life?: number;
    readonly phyrexian?: Color;
    readonly covers?: "you" | "you-and-planeswalkers" | "planeswalkers";
  };
  /**
   * "No more than `most` creatures can attack …" each combat (rule 508.1c,
   * `combat/limits.ts`), on `covers`: `"all"` is every attack on anything (Silent
   * Arbiter), `"you"` this permanent's controller and not their planeswalkers
   * (Crawlspace, Mirri's ruling), `"self"` this planeswalker (The Eternal Wanderer;
   * granted, Tomik). What must attack obeys it first (508.1d).
   */
  readonly attackLimit?: { readonly most: number; readonly covers: "all" | "you" | "self" };
  /**
   * "No more than `most` creatures can block each combat" (rule 509.1b — Silent
   * Arbiter), counted over every defending player.
   */
  readonly blockLimit?: { readonly most: number };
  /**
   * A cost on the creatures this static reaches (`affects`), where
   * `attackTax` is one on attacking a player whatever attacks: "this creature
   * can't attack unless you pay {1} for each +1/+1 counter on it" (Phyrexian
   * Marauder), "enchanted creature can't attack or block unless its
   * controller pays {3}" (Brainwash, Oppressive Rays). A cost to attack (rule
   * 508.1h) or to block (509.1d): added up, locked in and paid as the
   * declaration is made, and never obliged by a requirement (508.1d, 509.1c).
   *
   * - `on`: what it taxes. `"attack"` and `"block"` are the reached creature
   *   attacking or blocking, its controller paying, once a creature however
   *   many attackers it blocks ("for each blocking creature they control");
   *   `"be-blocked"` the reached creature being blocked, the defending player
   *   paying for each creature blocking it (Awesome Presence).
   * - `generic`, `life`: the cost, a `CountSpec` read from this permanent's
   *   controller's side (Cowed by Wisdom's "{1} for each card in your hand").
   * - `perCounter`: `generic` is per counter on the taxed creature, read as
   *   the cost is determined — of that kind, or any for `"any"` (Nils,
   *   Discipline Enforcer's "pays {X}, where X is the number of counters on
   *   that creature").
   * - `covers`: only attacking these, as on `attackTax`, "you" being this
   *   permanent's controller (Nils). Absent: anyone.
   * - `attacker`: only blocking an attacker matching this, "you" being this
   *   permanent's controller (Hipparion's "creatures with power 3 or
   *   greater", Heat Wave's "creatures you control").
   * - `permanents`: on an attack, a cost in the attacker's controller's own
   *   permanents (Exalted Dragon's "sacrifice a land"), for each creature
   *   reached; see {@link CombatPermanentTax}.
   */
  readonly combatTax?: CombatTax;
  /**
   * A maximum hand size, read at cleanup like `noMaxHandSize`: `who`'s
   * becomes `set` less the live count `minus` (a `CountSpec`, from this
   * permanent's controller's side), and `adjust` changes it by that much.
   * "Your maximum hand size is eleven" is `{ who: "you", set: 11 }`; Winter,
   * Misanthropic Guide's "each opponent's maximum hand size is equal to seven
   * minus the number of those card types" is `{ who: "opponents", set: 7,
   * minus: { cardTypesInGraveyard: { ownedBy: "you" } } }` behind its
   * delirium `condition`. These and every `noMaxHandSize` apply in timestamp
   * order (rule 613.11): a "twenty" newer than a "no maximum" wins, and the
   * other way round (Twenty-Toed Toad). Never below 0.
   */
  readonly maxHandSize?: {
    /** `"chosen-player"`: the player chosen for this static's permanent
     * (`GameObject.chosenPlayer` — Cursed Rack's "the chosen player's
     * maximum hand size is four"). */
    readonly who: "you" | "opponents" | "chosen-player";
    /** A number, or a count read as it applies, from this permanent's
     * controller's side, `countersOnThis` meaning this permanent's own
     * (Midnight Oil: "your maximum hand size is equal to the number of hour
     * counters on this enchantment" is `{ who: "you", set: { countersOnThis:
     * "hour" } }`). */
    readonly set?: number | CountSpec;
    readonly minus?: CountSpec;
    readonly adjust?: number;
  };
  /** "This artifact doesn't untap during your untap step" (Mana Vault, Basalt
   * Monolith). Only its controller's own untap step: something that untaps
   * it during another player's (Seedborn Muse) still does. `affects` is
   * ignored — it is always the permanent carrying it. */
  readonly doesntUntap?: boolean;
  /** "Damage isn't removed from this creature during cleanup steps"
   * (Ancient Adamantoise): the cleanup step's damage removal (rule 514.2)
   * passes it by, while it's on the battlefield phased in with this ability
   * (the ruling: phased out, it loses its damage). Other effects that remove
   * damage — regeneration (rule 701.19a) — still do. `affects` is ignored:
   * it is always the permanent carrying it. */
  readonly keepsDamageInCleanup?: true;
  /** "You may choose not to untap [this] during your untap step" (rule
   * 502.3 — Ashnod's Battle Gear, Phyrexian Gremlins): as its controller's
   * untap step untaps their permanents, they choose which of these to leave
   * tapped (the `choose-permanents` decision, asked only when one would
   * untap); no player gets priority (502.4). `affects` is ignored. Usually
   * beside an effect lasting `"while-source-tapped"`. */
  readonly mayChooseNotToUntap?: true;
  /** "Skip your draw step" (Necropotence, Damia, Sage of Stone), "players skip
   * their untap steps" (Stasis), "players skip their upkeep steps" (Eon Hub)
   * — rule 614.10's skip as a static: each of `who`'s (from this permanent's
   * controller's side) steps of these kinds is passed as though it didn't
   * exist (500.11) while this applies — time it with `condition` (Gibbering
   * Descent's hellbent). A "next" skip (`skip-step`) isn't used up by a step
   * this skips: it waits for the first one that isn't skipped (614.10a).
   * One already under way can't be skipped (614.10): read as each begins.
   * `affects` is ignored. */
  readonly skipsSteps?: {
    readonly who: "you" | "opponents" | "each-player";
    readonly steps: readonly ("untap" | "upkeep" | "draw")[];
  };
  /** "Each blank roll of the planar die is a {CHAOS} roll" (Chaotic Aether's
   * timed static: `{ blank: "chaos" }`): a planar die, whoever rolled it,
   * that came up a face named here rolled the one beside it instead, for
   * everything that reads the roll (rules 901.9a-c). Read by
   * `Game.rollPlanarDie`, off the command zone too (rule 901.7). `affects`
   * is ignored. */
  readonly planarDieAs?: Readonly<Partial<Record<PlanarFace, PlanarFace>>>;
  /** "If you would begin your draw step, **you may skip that step instead.
   * If you do**, you gain 2 life" (Fasting) — an optional skip (rules
   * 614.1b, 614.10) of this permanent's controller's own steps of this kind:
   * as each would begin, they're asked (a `choose-modes`, one mode per such
   * permanent and one not to skip, `awaiting.optionalSkip`), and a skip
   * taken runs `then`, by this permanent's controller, before the turn goes
   * on (614.10b). Asked before any other skip of the step: taking it leaves a
   * "next" skip waiting (614.10a); declining it leaves the step to the
   * others. `affects` is ignored. */
  readonly maySkipStep?: {
    readonly step: "upkeep" | "draw";
    readonly then?: EffectSpec;
  };
  /** "**Any time you could cast a sorcery, you may** exile a nonland card from
   * your hand with X time counters on it" (Talon Gates): a special action of
   * this permanent's controller, as often as they like — it doesn't use the
   * stack, and they have priority again afterwards (rules 116.1, 116.3).
   * `sorcerySpeed`: in their own main phase with the stack empty, whatever
   * stops them casting a sorcery (rule 307.5); without it, any time they have
   * priority ("any time you could cast an instant"). `effect` is done at
   * once, as theirs; what it can't be done without goes in the static's
   * `condition` (a nonland card in hand), so it isn't offered then. Offered,
   * and taken, as a resolved `pay-any-time` effect is (Guardian Angel), for
   * {0} and with the static's `text`. `affects` is ignored. */
  readonly mayAnyTime?: {
    readonly sorcerySpeed?: true;
    readonly effect: EffectSpec;
  };
  /** "[The permanents `affects` reaches] can't be regenerated" (rule
   * 701.19c): their regeneration shields, and a static's regeneration,
   * aren't applied while this reaches them — read as each would be
   * (`cantBeRegeneratedByStatic`). Not an ability they have, so it follows
   * them through a loss of abilities. As a `timed-static`, Runesword's "if
   * the creature deals damage to a creature this turn, the creature dealt
   * damage can't be regenerated this turn": `affects` a filter with
   * `damagedThisTurnBy: { source: { target: 0 } }`. */
  readonly cantBeRegenerated?: true;
  /** Who may see which hidden or face-down cards while this ability applies
   * — read by `viewFor`, the per-seat view, so nothing in the rules changes
   * but what a player knows. `who` is from this permanent's controller's side,
   * as `skipsSteps`'s is. Time it with `condition`, or give it through
   * `grantsStatic` or a `grant-static` ("until end of turn, you may look …").
   * `affects` is ignored.
   *
   * - `handsRevealed`: "**Your opponents play with their hands revealed**"
   *   (Telepathy, rules 701.18c, 701.20c), "players …" (Wandering Eye): those
   *   hands, to every player.
   * - `libraryTopRevealed`: "**Players play with the top card of their
   *   libraries revealed**" (Wizened Snitches, rule 401.5), to every player.
   *   The card's own `revealsOwnLibraryTop` is the common "you" form.
   * - `looksAtFaceDownCreatures`: "**You may look at face-down creatures you
   *   don't control any time**" (Keeper of the Lens, Found Footage, past rule
   *   708.5): this permanent's controller alone, creatures on the battlefield
   *   alone, never a face-down spell (the rulings).
   * - `looksAtOwnLibraryTop`: "you may look at the top card of your library
   *   any time" as a static, for a permanent that has it by a grant (Glowcap
   *   Lantern) or only under a `condition` (Case of the Locked Hothouse's
   *   "Solved —", Ranger Class's level 3) — the card's own
   *   `looksAtOwnLibraryTop` is the unconditional printed form.
   */
  readonly visibility?: {
    readonly handsRevealed?: "you" | "opponents" | "each-player";
    readonly libraryTopRevealed?: "you" | "opponents" | "each-player";
    readonly looksAtFaceDownCreatures?: true;
    readonly looksAtOwnLibraryTop?: true;
  };
  /** "Players can't untap more than one land during their untap steps"
   * (Winter Orb, Mungha Wurm's "you", Dovin Baan's emblem's "your
   * opponents"): in each of `who`'s (from this permanent's controller's
   * side) untap steps, at most `count` of the permanents about to untap that
   * match `filter` (any permanent without one) do — the player chooses which
   * (rule 502.3), as a `choose-permanents`. It leaves the rest tapped and asks
   * nothing else of them: a player untaps all this allows. Several limits are
   * cumulative, and two alike are redundant (Winter Moon's ruling, Static
   * Orb's). Read as the step's untapping is decided, before anything untaps,
   * so a tapped Winter Orb (`condition: { kind: "source", filter: { tapped:
   * false } }`) limits nothing even as it untaps itself (its ruling). Only
   * the step's own untapping is limited: an effect untapping at any other
   * time isn't (Damping Field's ruling), nor another player's Seedborn Muse.
   * `affects` is ignored. */
  readonly untapLimit?: {
    readonly who: "you" | "opponents" | "each-player";
    readonly count: number;
    readonly filter?: CardFilter;
  };
  /** "Each player chooses artifact, creature, or land during their untap
   * step. That player can untap only permanents of the chosen type this step"
   * (Storage Matrix): each of `who`'s untap steps asks them for one of these
   * types, as a `choose-modes`, and only permanents with it may untap — one
   * with several types if any is chosen, and it overrides nothing that keeps
   * a permanent tapped, while a limit (`untapLimit`) still counts among them
   * (its rulings). Asked per permanent saying so. `affects` is ignored. */
  readonly untapOnlyChosenType?: {
    readonly who: "you" | "opponents" | "each-player";
    readonly types: readonly CardType[];
  };
  /** "Creatures with swampwalk can be blocked as though they didn't have
   * swampwalk" (Legends' Quagmire, Lord Magnus — rule 702.14): every
   * creature's landwalk of these kinds is ignored when a block is declared,
   * whoever controls the creature or this. `affects` is ignored. */
  readonly blockableDespiteLandwalk?: readonly Keyword[];
  /** "Rather than the attacking player, you assign the combat damage of each
   * creature attacking you" (Defensive Formation — rule 510.1c's choice,
   * handed over): this static's controller makes every choice about how a
   * creature attacking that player assigns its combat damage — the division
   * among its blockers, what tramples over, and "as though it weren't
   * blocked" (the card's ruling) — as `combat/banding.ts`'s `damageAssigner`
   * reads it. A creature attacking their planeswalker or battle isn't
   * attacking them (rule 508.1b: it attacks one or the other). `affects` is
   * ignored. */
  readonly assignsAttackersCombatDamage?: true;
  /** "Can block creatures with landwalk abilities as though they didn't have
   * those abilities" (Street Savvy — rule 702.14): the blocker's side of it,
   * for what `affects` picks out and of every kind of landwalk. */
  readonly blocksDespiteLandwalk?: true;
  /** The affected creatures "can block creatures with shadow as though [it]
   * had shadow" (Wall of Diffusion), or "as though they didn't have shadow"
   * (Aether Web): a permission on the blocker (rule 702.28b). It widens what
   * it may block and leaves everything else, so it still can't be blocked by
   * nor block what it couldn't. */
  readonly blocksAsThoughShadow?: true;
  /** The affected creatures "can block [the attackers this filter picks out]
   * as though [they] had reach" (Dragon Hunter: Dragons): a permission on the
   * blocker past flying's "can't be blocked except by creatures with flying
   * and/or reach" (rule 702.9b), for those attackers alone. It grants no
   * reach: nothing that reads the keyword sees one. The filter is read with
   * the static's controller as "you". */
  readonly blocksAsThoughReach?: CardFilter;
  /** The affected creatures "can block as though they were untapped" (Masako
   * the Humorless): a permission on the blocker past rule 509.1a's "must be
   * untapped". It lifts that one requirement and nothing else — a tapped
   * creature that can't block, or can't block a flier, still can't (Masako's
   * ruling). */
  readonly blocksAsThoughUntapped?: true;
  /** Landwalk of a kind (rule 702.14) for the affected creatures, its land as
   * a filter: "nonbasic landwalk" is `{ type: "land", notSupertype: "basic" }`
   * (Dryad Sophisticate, Trailblazer's Boots), "artifact landwalk" `{ types:
   * ["artifact", "land"] }` (Vectis Gloves); `"chosen-land-type"` is "landwalk
   * of the chosen type", the land type chosen as this permanent entered
   * (`chooseOnEnter` — Traveler's Cloak), nothing while none was. Unblockable
   * while the defending player controls a land that matches; adds the
   * `"landwalk"` keyword while it applies. A land type alone with a keyword
   * of its own, chosen or written (`{ type: "land", subtype: "Island" }` —
   * Illusionary Presence's `grant-static`), gives that keyword instead: it is
   * islandwalk. */
  readonly landwalk?: CardFilter | "chosen-land-type";
  /** "You may activate loyalty abilities of [this] on any player's turn any
   * time you could cast an instant" (Teferi, Master of Time): its loyalty
   * abilities aren't held to sorcery timing (rule 606.3) — still one per
   * turn, each turn. `affects` is ignored — it is always the permanent
   * carrying it, or on an emblem every planeswalker its owner controls
   * (Teferi, Temporal Archmage). */
  readonly loyaltyAtInstantSpeed?: boolean;
  /** "You may activate equip abilities any time you could cast an instant"
   * (Leonin Shikari; Forge Anew's "during your turn", the static's `condition`):
   * this permanent's controller's equip abilities (rule 702.6a) aren't held to
   * sorcery timing. Any other restriction on them still applies (its ruling). */
  readonly equipAtInstantSpeed?: true;
  /**
   * "You may exert this creature as it attacks" (rule 701.43d — Glorybringer):
   * an optional cost to attack (508.1g), asked of its controller once its
   * attack has been declared, before anything triggers on it, as a
   * `choose-modes` of one mode (exerting it) or none. The linked "when you
   * do" is an `exerted` trigger with `asItAttacks`. `unlessExertedThisTurn`
   * is Combat Celebrant's "if this creature hasn't been exerted this turn".
   * `affects` is ignored — it is always the permanent carrying it.
   */
  readonly exertAsItAttacks?: { readonly unlessExertedThisTurn?: true };
  /**
   * Enlist (rule 702.154a — the `enlist()` helper): "as this creature
   * attacks, you may tap up to one untapped creature you control that you
   * didn't choose to attack with and that either has haste or has been under
   * your control continuously since this turn began. When you do, this
   * creature gets +X/+0 until end of turn, where X is the tapped creature's
   * power." An optional cost to attack (702.154b, 508.1g), asked of its
   * controller as the attack is declared — after the attackers tap and
   * before any of them becomes attacking or anything triggers on the attack
   * (`Game.promptNextEnlist`, a `choose-permanents` of up to one) — and its
   * linked "when you do" (607.2h), which the engine adds itself as a
   * reflexive trigger reading the enlisted creature's power as it resolves.
   * One instance per creature is asked (702.154d's several aren't). A
   * creature that enlists another "enlists" it (702.154c): the `enlists`
   * trigger, and the `enlistedThisCombat` filter clause. `affects` is
   * ignored — it is always the permanent carrying it.
   */
  readonly enlist?: true;
  /**
   * "Rasputin can't have more than seven dream counters on it" (rule
   * 122.4): counters of `kind` put on the permanent carrying it stop at
   * `max` (the ruling: "brought to seven instead"), and past it — a copy, an
   * ability gained — all but `max` come off as a state-based action (rule
   * 704.5r). Its own or one granted it, while it has its abilities.
   * `affects` is ignored — it is always the permanent carrying it.
   */
  readonly counterCap?: { readonly kind: string; readonly max: number };
  /**
   * "Spells your opponents cast that target this creature cost an additional
   * 3 life to cast" (Terror of the Peaks): an additional cost of the spell,
   * part of its total cost as it's cast (rule 601.2f) — once per spell
   * however many of its targets name this, never for an ability or a copy,
   * and not payable with less life than it asks (119.4), so an opponent that
   * low can't target it with a spell at all. `affects` is ignored: it is
   * always the permanent carrying it.
   *
   * `payGeneric` is the same in mana — "cost {2} more to cast" (Boreal
   * Elemental, Sphinx of New Prahv): a cost increase, added before any
   * reduction (rule 601.2f), and a target its caster can't afford this way
   * isn't offered. Carried by a grant as well as printed (`grantsStatic` —
   * Callaphe, Jubilant Skybonder): one instance per permanent named, so a
   * spell aiming at two such creatures pays for each and one aiming at the
   * same creature twice pays once (Callaphe's rulings).
   *
   * `targeting` is "that target **a Merfolk you control**" (Kopala), "one or
   * more commanders you control" (Esior): what the spell's targets are read
   * against, from this static's controller's side, in place of the permanent
   * carrying it. Once per spell however many of its targets match (their
   * rulings).
   */
  readonly targetedBySpellsCost?: {
    readonly payLife?: number;
    readonly payGeneric?: number;
    readonly targeting?: CardFilter;
    /** "That target **you**, or a permanent you control" (Monastery Siege,
     * with `targeting`): this static's controller, as a target, counts as
     * well. Once per spell, like `targeting`. */
    readonly targetingYou?: boolean;
    /** "As long as Kaervek's Torch is on the stack, spells that target it
     * cost {2} more to cast": the static works from a spell on the stack
     * (rule 113.6 — an instant's or sorcery's abilities function while it's
     * on the stack; 113.6b, where its text names the zone), and only there. Every
     * caster's spell pays, its own controller's too — there's no "your
     * opponents" — once per spell however many of its slots name it. */
    readonly whileOnStack?: true;
  };
  /**
   * Untap during each **other** player's untap step, as well as your own:
   * `"self"` is Bender's Waterskin ("untap this artifact"), a `CardFilter` is
   * every permanent you control matching it — Seedborn Muse's `{}` ("all
   * permanents you control"), Unwinding Clock's `{ type: "artifact" }`. The
   * filter's "you" is this permanent's controller. `affects` is ignored. An
   * emblem's filter form is read too (Teferi, Who Slows the Sunset's "untap
   * all permanents you control during each opponent's untap step").
   *
   * `{ everyones }` is every permanent matching, whoever controls it: Horizon
   * Boughs' "All permanents untap during each player's untap step" is
   * `{ everyones: {} }`, read off the plane. One that doesn't untap during
   * its controller's untap step still untaps during another player's.
   */
  readonly untapsDuringOthersUntap?: "self" | CardFilter | { readonly everyones: CardFilter };
  /**
   * "You draw a card during each opponent's draw step" (Teferi, Who Slows the
   * Sunset's emblem): no trigger and no stack — as an opponent's draw step
   * begins, after that player's own draw (rule 504.1), this permanent's or
   * emblem's controller draws a card, before any player has priority (the
   * card's ruling). One draw for each such ability. `affects` is ignored.
   */
  readonly drawsInOpponentsDrawStep?: true;
  /**
   * "The attacking player chooses how each creature blocks each combat"
   * (Invasion Plans): each defending player's declare-blockers decision is
   * made by the attacking player — the active player (rule 506.2) — for as
   * long as this is on the battlefield. Not who the decision is for (rule
   * 509.1a's declaration stays the defending player's), only who answers it:
   * `Game` names that player on the `blockers` decision (`chosenBy`), and
   * `player-control.ts`'s `answeringPlayer` reads it. A "you choose how
   * those creatures block" effect with a later timestamp (Master Warcraft,
   * resolved after this entered) works instead. `affects` is ignored.
   */
  readonly attackingPlayerChoosesBlocks?: true;
  /** Combat restrictions imposed on the affected objects (Pacifism, Juggernaut). */
  readonly restrictions?: readonly CombatRule[];
  /**
   * "For each {B} in a cost, you may pay 2 life rather than pay that mana"
   * (K'rrik, Son of Yawgmoth): how this permanent's controller may pay every
   * mana cost they pay, the mana costs of spells, activation costs and those
   * of special actions alike (the card's ruling). It changes how a cost may be
   * paid, never the cost; a hybrid pip counts if it may be paid as this colour.
   * The player says how many as a Phyrexian pip's (`phyrexianPips`); life pays
   * one otherwise only where mana can't. `affects` is ignored.
   */
  readonly payLifeForPips?: Color;
  /**
   * "You may spend mana as though it were mana of any color" (Chromatic
   * Orrery, `as: "any-color"`) / "you can spend mana of any type to cast
   * creature spells" (Vizier of the Menagerie, `as: "any-type"` with `spell:
   * { type: "creature" }`): how this permanent's controller may pay (rules
   * 118.14, 609.4b) — every mana cost they pay, or with `spell` only to cast
   * a spell matching it. Changes how a cost may be paid, never the cost or
   * what mana was spent. `affects` is ignored.
   *
   * `activating` narrows it to activating this permanent's abilities:
   * `"this"` every one of them (Sharkey, Tyrant of the Shire's "mana of any
   * type can be spent to activate Sharkey's abilities"; Manascape
   * Refractor's "to pay the activation costs of this artifact's
   * abilities"), `"granted"` only those its own `grantsActivatedOf` gives it
   * (Drana and Linvala's "to activate **those** abilities").
   */
  readonly spendManaAs?: {
    /** "**Players** may spend mana as though" (Mycosynth Lattice): every player, not only this permanent's controller. */
    readonly everyone?: true;
    readonly as: SpendAs;
    readonly spell?: CardFilter;
    readonly activating?: "this" | "granted";
    /** Only to activate abilities of the permanents matching this, from this
     * permanent's controller's side — Agatha's Soul Cauldron's "to activate
     * abilities of creatures you control". */
    readonly activatingOf?: CardFilter;
    /** "You may spend other mana only as though it were colorless mana"
     * (Celestial Dawn), beside an `as` of `{ unit: <a colour>, as:
     * "any-color" }`: mana of every other type pays only generic and `{C}`
     * (rule 118.14), and outweighs any permission to spend it as a colour
     * (rule 101.2) — `mana-payment.ts`'s `costAsOnlyColorless`. Every payment
     * its controller makes, whatever it's for. */
    readonly othersOnlyAsColorless?: true;
    /** "**For one spell** this turn, you may spend mana as though it were
     * mana of any type **to pay that spell's mana cost**. (Additional costs
     * are still paid normally.)" (North Star, a `timed-static`): only a
     * spell's payment, and only as many of its symbols as its mana cost has
     * (`ManaPlanningView.spendAsWithin`); used up by the first spell cast
     * while it lasts that can't be paid without it — the spell its
     * controller would choose it for, as one a payment manages without it
     * gains nothing by it (`Game.castSpell`). */
    readonly oneSpell?: true;
  };
  /** Protection (rule 702.16) — the affected object can't be targeted,
   * blocked, enchanted/equipped, or damaged by a source whose colour or type
   * matches (White Knight: `{ colors: ["B"] }`).
   *
   * The three clauses are **ORed**, because each is a separate quality:
   * "protection from black and from green" is two protections, not one
   * compound one. `filter` covers the qualities a colour or a card type
   * can't name — a subtype (Yawgmoth: `{ filter: { subtype: "Human" } }`),
   * multicoloured (Stonecoil Serpent), colourless — and, since a `CardFilter`
   * with no clauses matches everything, `{ filter: {} }` is "protection from
   * everything" (rule 702.16e).
   *
   * A `filter` is only evaluated when the engine knows *which object* the
   * source is. That is always true of a permanent and of a spell on the
   * stack; where it isn't, the colour and type clauses still apply and the
   * filter conservatively doesn't block. See `protectionBlocks`. */
  readonly protection?: {
    readonly colors?: readonly Color[];
    readonly types?: readonly CardType[];
    readonly filter?: CardFilter;
    /** "Protection from **the chosen color**" — the colour chosen for the
     * static's source as it entered (`chooseOnEnter` over the colours —
     * Flickering Ward's "As this Aura enters, choose a color"). Nothing
     * while none was chosen. */
    readonly chosenColor?: true;
    /** "Protection from **the chosen card type**" — the card type chosen
     * for the static's source as it entered (`chooseOnEnter` over
     * `CARD_TYPE_CHOICES` — Serra's Emissary). Nothing while none was
     * chosen. */
    readonly chosenCardType?: true;
    /** "Protection from **each of its colors**" (Earnest Fellowship's "Each
     * creature has …"): for each affected permanent, protection from each
     * colour that permanent is now (layer 5's answer, read as layer 6 is
     * folded, rule 613.1f) — none while it's colourless (rule 105.2c). The
     * shape of `hexproofFrom.ownColors`. */
    readonly ownColors?: true;
    /** "Protection from **each of the exiled card's card types**" (Mirror
     * Golem): the card types of the cards in exile linked to the static's
     * source (rule 607.2a, `exiled-with-source`), as long as they stay there.
     * Nothing while none is. */
    readonly exiledCardTypes?: true;
    /** "Protection from **each color that's not in your commander's color
     * identity**" (Commander's Plate), the static's controller's as it is now
     * (rule 903.4; both commanders' together for a pair): every colour for a
     * colourless commander, and nothing with no commander at all (rule 903.4f
     * and the card's rulings). */
    readonly outsideCommanderIdentity?: true;
    /** Protection from players (rule 702.16k): `"opponents"` is "each of your
     * opponents", the static's controller's as it is now (Figure of Fable);
     * `"chosen"` "the chosen player", `GameObject.chosenPlayer` of the
     * static's source (True-Name Nemesis). The object they control — or, with
     * no controller (a card in a graveyard), own — is what it's protected
     * from, whatever its characteristics, and a spell or ability they control
     * can't target it. */
    readonly fromPlayers?: "opponents" | "chosen";
    /** "This effect doesn't remove this Aura" (rule 702.16n): this
     * instance doesn't make the static's own Aura fall off as a
     * state-based action; it still stops everything else, and any other
     * instance of the same quality removes the Aura as normal. Reads its
     * colours and card types (Tattoo Ward), not a filter. */
    readonly doesntRemoveSource?: true;
    /** "This effect **doesn't remove Auras**" (rule 702.16n — Spectra Ward):
     * the same for every Aura on the creature, not this one alone; another
     * instance of the same quality still removes them, and an Aura spell still
     * can't target it. */
    readonly doesntRemoveAuras?: true;
    /** "This effect **doesn't remove Auras and Equipment you control that are
     * already attached to it**" (rule 702.16p — Benevolent Blessing): the
     * Auras and Equipment the static's controller controls that were on the
     * creature when this protection started to apply, the static's own Aura
     * among them, don't fall off as a state-based action. "Already attached"
     * is read off timestamps: an attachment gets a new one each time it
     * becomes attached (rule 613.7e), so one no later than the source's own
     * was there first, and one moved off and back was not. Nothing with the
     * quality can become attached afterwards, and another instance of the
     * same quality removes them as normal. */
    readonly doesntRemoveAttached?: true;
    /** "Protection from **each color among permanents you control**" (Pledge of
     * Loyalty): the colours of the permanents matching this filter, from the
     * static's controller's side, as they are now. */
    readonly colorsAmong?: CardFilter;
    /** "Protection from **each mana value among artifacts you control**"
     * (Rebbec, Architect of Ascension): the mana values of the permanents
     * matching this filter, from the static's controller's side, as they are
     * now — a token that isn't a copy is 0, and so is an {X} on the
     * battlefield (rule 202.3e) — matched against a source's own mana value
     * (a spell's X counted, the rulings). Nothing with none. */
    readonly manaValuesAmong?: CardFilter;
    /** "Protection from **each mana value other than the chosen number**"
     * (Haktos the Unscarred): every mana value but the number chosen for the
     * static's source as it entered (`chooseOnEnter`). Nothing while none was
     * chosen (the ruling). */
    readonly manaValuesExceptChosen?: true;
  };
  /** Hexproof from a quality (rule 702.11d-e) — the affected permanent can't
   * be the target of a matching spell, or an ability from a matching source,
   * that an opponent of its controller controls. Sporeweb Weaver's "hexproof
   * from blue" is `{ colors: ["U"] }`; "hexproof from each color" all five;
   * Nevinyrral's "hexproof from artifacts, creatures, and enchantments"
   * `{ types: [...] }`; a `filter` the qualities neither names (Thrun's
   * "nongreen": `{ filter: { notColors: ["G"] } }`). The clauses are ORed
   * and evaluated as `protection`'s are (`protectionBlocks`). Unlike
   * protection it stops targeting only — not blocking, enchanting or damage.
   *
   * The printed "can't be the target of …" statics that aren't the keyword
   * (a restriction on the legal targets a player may choose — rules 601.2c,
   * 602.2b)
   * are the same instance with qualifiers: `spellsOnly` ("…of black or red
   * **spells** your opponents control" — Fiendslayer Paladin; Tetsuo
   * Umezawa's "Aura spells", `filter: { subtype: "Aura" }`),
   * `abilitiesOnly` ("…of **abilities** from artifact sources" — Artifact
   * Ward), and `anyController` (no "your opponents control": every
   * player's, its own controller's included — Mercenary Informer's "black
   * spells or abilities from black sources"). With no colour, type or
   * filter it names every spell or ability ("can't be the target of
   * spells" — Spectral Shield, Dense Foliage). */
  readonly hexproofFrom?: {
    readonly colors?: readonly Color[];
    readonly types?: readonly CardType[];
    readonly filter?: CardFilter;
    /** "Hexproof from **each of its colors**" (Tam, Mindful First-Year): for
     * each affected permanent, hexproof from each colour that permanent is
     * now (layer 5's answer, read as layer 6 is folded) — none while it's
     * colourless (rule 105.2c), all five once it "becomes all colors". */
    readonly ownColors?: true;
    readonly spellsOnly?: true;
    readonly abilitiesOnly?: true;
    readonly anyController?: true;
    /** Not a hexproof ability: the printed "~ can't be the target of
     * abilities your opponents control" (Shanna, Sisay's Legacy), which an
     * effect that makes a permanent lose hexproof doesn't take away — unlike
     * the keyword "hexproof from [quality]" (rule 702.11e: Volatile
     * Stormdrake's "hexproof from activated and triggered abilities"). */
    readonly notHexproof?: true;
  };
  /** "Bands with other [quality]" (rule 702.22b-c) for the affected
   * creatures, the quality as a filter: the Legends lands' "bands with other
   * legendary creatures" is `{ supertype: "legendary", type: "creature" }`,
   * Wolves of the Hunt's "bands with other creatures named Wolves of the
   * Hunt" `{ type: "creature", name: "Wolves of the Hunt" }`. Adds the
   * `"bands-with-other"` keyword while it applies; see `combat/banding.ts`. */
  readonly bandsWithOther?: CardFilter;
  /** Adjust the generic-mana cost of matching *spells* as they're cast
   * (Foundry Inspector: `{ applies: { type: "artifact", controlledBy: "you" },
   * reduceGeneric: 1 }`; Thalia: `{ applies: { notTypes: ["creature"] },
   * increaseGeneric: 1 }`). Rule 601.2f. `affects` is ignored — the filter
   * `applies` says what it hits. */
  readonly costModification?: {
    readonly applies: CardFilter;
    /** "**Other** Dragon spells you cast cost {1} less" (The Ur-Dragon) —
     * the source's own card doesn't get its own discount. Matters most for
     * an Eminence cost-reduction, which is live while the card is in the
     * command zone and so would otherwise discount casting itself. */
    readonly otherOnly?: boolean;
    /** An amount read as the cost is worked out, with this static's source as
     * the source, its controller as "you" and the spell being priced as the
     * `"priced"` reference (Temur Battlecrier: "{1} less for each creature you
     * control with power 4 or greater"). Never below 0. */
    readonly reduceGeneric?: EffectAmount;
    /** As `reduceGeneric`, added before anything is taken off (601.2f). */
    readonly increaseGeneric?: EffectAmount;
    /** This much more for each other spell the **caster** has cast this turn
     * (Damping Sphere): read for whoever is casting, where `increaseGeneric`
     * reads from this permanent's side. */
    readonly increasePerOtherSpellByCaster?: number;
    /** `increaseGeneric` and `reduceGeneric` read with the **caster** as
     * "you", not this static's controller: Hum of the Radix's "Each artifact
     * spell costs {1} more to cast for each artifact its controller
     * controls" (`{ count: { type: "artifact", controlledBy: "you" } }`). The
     * spell's controller is the player casting it (rule 601.2a); its total
     * cost is worked out as it's cast (601.2f). */
    readonly amountsReadByCaster?: true;
    /** "Each spell that would cost less than three mana to cast costs three
     * mana to cast" (Trinisphere: `{ applies: {}, minimumMana: 3 }`): an
     * effect that directly affects the total cost, applied once it has been
     * determined — after every increase and reduction (rule 601.2f), whatever
     * cost the spell is cast for (an alternative cost, "without paying its
     * mana cost"), and before delve, convoke and the like pay for it. A total
     * whose mana comes to fewer than this many gets the difference as generic
     * mana; a hybrid or Phyrexian symbol is one mana of it. */
    readonly minimumMana?: number;
    /** Which casts it reaches, besides `applies` — see {@link SpellCastClause}. */
    readonly when?: SpellCastClause;
    /** Coloured pips added to the cost ("Black spells you cast cost {B} more
     * to cast" — Derelor), as a mana string of coloured symbols: an increase,
     * so applied before any reduction (rule 601.2f), and to whatever cost the
     * spell is being cast for, an alternative one included (118.9d). The
     * spell's mana value is untouched: it reads the mana cost (rule 202.3). */
    readonly increaseColored?: string;
    /** Also require the spell's subtype to match this permanent's own
     * `chosenCreatureType` (Urza's Incubator: "creature spells of the chosen
     * type" — needed-cards P14). No effect (matches nothing) before the
     * ETB choice is made. */
    readonly matchesChosenCreatureType?: boolean;
    /** "…cost {1} less to cast **for each target**" (Hinata, Dawn-Crowned):
     * `reduceGeneric` / `increaseGeneric` are multiplied by the number of
     * distinct players and objects the spell targets as it's cast (Hinata's
     * ruling: two "target creature"s aimed at one creature count once). The
     * cost is locked in after targets are chosen (rule 601.2c before
     * 601.2f), so `legalActions` offers such a spell with the `targetCount`
     * range it is affordable at. With `targeting`, the number of its
     * targets matching that — Battlefield Thaumaturge's "for each creature
     * it targets". */
    readonly perTarget?: boolean;
    /** Only a spell with a target matching this, from this static's
     * controller's side — Killian, Ink Duelist's "spells you cast that target
     * a creature cost {2} less". Read off the chosen targets (rule 601.2c
     * before 601.2f); a spell its caster can only afford with the reduction is
     * offered with only the targets that earn it, as `targetCostReduction`'s
     * is. A reduction: "cost more" is `targetedBySpellsCost`. */
    readonly targeting?: CardFilter;
    /** Only a spell with this permanent among its targets — Spellwild Ouphe's
     * "spells that target this creature cost {2} less". */
    readonly targetingSource?: boolean;
    /** Only a spell with the player this Aura enchants among its targets —
     * Infectious Curse's "spells you cast that target enchanted player cost
     * {1} less to cast". Read off the chosen targets, as `targetingSource` is,
     * and offered the same way: a spell affordable only with it is offered
     * with only the targets that earn it. */
    readonly targetingEnchantedPlayer?: boolean;
    /** Coloured pips removed from the cost ("Cleric spells you cast cost
     * {W}{B} less" — Edgewalker), as a mana string of coloured symbols.
     * Each symbol takes a matching coloured pip, else a hybrid pip that
     * includes that colour (rule 118.7e — paid as that colour), else, per
     * rule 118.7b/c, one generic — unless `coloredOnly`. */
    readonly reduceColored?: string;
    /** `reduceColored` that many times — "{U} (or {1}) less to cast **for
     * each** land you control with a flood counter on it" (Eluge, the
     * Shoreless Sea): every {U} of the spell's cost first, then generic
     * (its ruling). Read as the cost is worked out. */
    readonly reduceColoredTimes?: EffectAmount;
    /** "This effect reduces only the amount of colored mana you pay"
     * (Edgewalker, Morophon): a coloured reduction with nothing coloured
     * left to take is lost rather than taken off the generic part. */
    readonly coloredOnly?: boolean;
    /** "As an additional cost to cast green permanent spells, you may pay 2
     * life. Those spells cost {G} less to cast if you paid life this way"
     * (the Defilers — Defiler of Vigor): an optional additional cost of this
     * much life the caster of each matching spell may pay (rule 601.2b), once
     * a spell for each such ability (its rulings), and the reduction this
     * modification otherwise makes applies only if they did (601.2f). The cast
     * names the sources it pays (`cast-spell`'s `optionalLife`); each way is a
     * legal action of its own. */
    readonly optionalLife?: number;
  };
  /** "All morph costs cost {2} more" (Exiled Doomsayer): generic mana on
   * turning a permanent up for its morph or megamorph cost, whoever's — a
   * megamorph cost is a morph cost (rule 702.37b), a disguise cost isn't, nor
   * the {3} to cast one face down (its reminder text). `affects` is ignored. */
  readonly morphCostIncrease?: number;
  /** "Buyback costs cost {2} less" (Memory Crystal): generic mana off every
   * buyback cost paid (rule 702.27a), whoever's, only that cost's own generic
   * mana — never the rest of the spell's cost, never below {0} (its rulings).
   * `affects` is ignored. */
  readonly buybackCostReduction?: number;
  /** "Plotting cards from your hand costs {2} less" (Doc Aurlock, Grizzled
   * Genius): generic mana off the plot cost its controller pays to plot a
   * card from hand (rule 702.170a, a special action, 116.2k), never coloured
   * mana (rule 118.7a). `affects` is ignored. */
  readonly plotCostReduction?: number;
  /** Foretelling changed for this permanent's controller — the special action
   * of paying {2} and exiling a card with foretell from their hand face down,
   * on their own turn (rules 702.143a, 116.2h). Read only while it's on the
   * battlefield (Cosmos Charger's ruling). `affects` is ignored.
   * - `less`: "Foretelling cards from your hand costs {1} less" (Cosmos
   *   Charger) — generic mana off the {2}, each such static its own (two
   *   Chargers make it {0}, the ruling), never below {0}.
   * - `anyTurn`: "…and can be done on any player's turn" (Cosmos Charger):
   *   any time they have priority.
   * - `firstEachTurnFree`: "The first card you foretell each turn costs {0}
   *   to foretell" (Ranar the Ever-Watchful): while they haven't foretold a
   *   card this turn (the journal's `foretold`; casting a foretold card isn't
   *   foretelling — rule 702.143c and the ruling). */
  readonly foretelling?: { readonly less?: number; readonly anyTurn?: true; readonly firstEachTurnFree?: true };
  /** "You may plot nonland cards from the top of your library" (Fblthp, Lost
   * on the Range): its controller may take plot's special action (rule
   * 702.170a, 116.2k) on the top card of their library matching `filter`, as
   * from a hand, if that card has plot — printed, or given by a
   * `grantsToLibraryTop`. A hand's `plotCostReduction` doesn't apply.
   * `affects` is ignored. */
  readonly plotsFromLibraryTop?: { readonly filter: CardFilter };
  /** Keywords with costs this permanent gives the **top card of its
   * controller's library** (rule 604.1): "the top card of your library has
   * plot. The plot cost is equal to its mana cost" (Fblthp, Lost on the
   * Range). Only `plot` is read there. A card with the keyword printed has
   * both (the card's ruling). `affects` is ignored. */
  readonly grantsToLibraryTop?: {
    readonly filter: CardFilter;
    readonly keywordValues: readonly KeywordValue[];
  };
  /**
   * Changes what activated abilities cost to activate (rule 602.2b, which
   * applies rule 601.2f's cost modifications to activation costs):
   * "Activated abilities of Foods you control cost {1} less to activate"
   * (Sam, Loyal Attendant) is `{ applies: { subtype: "Food", controlledBy:
   * "you" }, reduceGeneric: 1 }`. `applies` is matched against the ability's
   * source, with this static's controller as "you", and only while that
   * source is a permanent: "activated abilities of artifacts you control"
   * never reaches a card's ability in a hand or graveyard (Forensic
   * Gadgeteer's ruling — cycling isn't reduced). Generic mana only, added
   * before anything is taken off, and never below {0}; an increase puts a
   * cost on an ability that had no mana in it. Mana abilities are modified
   * too (a Signet's `{1}`), both when activated by hand and as the payment
   * planner prices a converter, unless `exceptManaAbilities` says "…unless
   * they're mana abilities" (Suppression Field). `affects` is ignored.
   */
  readonly abilityCostModification?: {
    readonly applies: CardFilter;
    readonly reduceGeneric?: EffectAmount;
    readonly increaseGeneric?: EffectAmount;
    /**
     * "This effect can't reduce the mana in that cost to less than one mana"
     * (Training Grounds, Forensic Gadgeteer): `reduceGeneric` stops where
     * the cost — generic, coloured, colourless and hybrid symbols together —
     * is down to one mana, and takes nothing off a cost that had none. So
     * `{3}` less 2 is `{1}`, `{1}{G}` is `{G}`, and `{1}` stays `{1}`. These
     * reductions go before any unlimited one, the order that leaves the
     * least to pay (rule 601.2f lets the payer apply reductions in any order).
     */
    readonly leavesOneMana?: boolean;
    readonly exceptManaAbilities?: boolean;
    /** Only ninjutsu abilities this static's controller activates (Silver-Fur
     * Master: "Ninjutsu abilities you activate cost {1} less to activate"),
     * from the hand or the command zone — the one kind that reaches a card
     * that isn't a permanent. `applies` still filters the card. */
    readonly ninjutsu?: true;
    /** Not an ability's cost but a Room's unlock costs (rule 709.5e) this
     * static's controller pays — Inquisitive Glimmer's "Unlock costs you pay
     * cost {1} less". `applies` filters the Room. */
    readonly unlock?: true;
    /** "Activated abilities of **sources** with the chosen name" (Skyseer's
     * Chariot): abilities of cards in every zone, not only permanents'.
     * With `applies: { inZone: "graveyard", ownedBy: "you" }`, "activated
     * abilities of [creature] cards in your graveyard" (Embalmer's Tools,
     * Convergence of Dominion): totalled while the card is still there,
     * before a cost that exiles it is paid (rules 602.2b, 601.2f). */
    readonly anyZone?: true;
    /**
     * Only abilities of one kind, named by its keyword or symbol (rule
     * 602.2b): `"equip"` (702.6 — Bureau Headmaster's "Equip abilities you
     * activate cost {1} less", `isEquipAbility`), `"exhaust"` (702.177 —
     * Boom Scholar), `"cycling"` (702.29 — Fluctuator; a card in a hand, so
     * this kind reaches a card that isn't a permanent, as `ninjutsu` does)
     * and `"loyalty"` (606 — Eidolon of Obstruction's "loyalty abilities of
     * planeswalkers your opponents control cost {1} more"). `applies` still
     * filters the ability's source.
     */
    readonly abilityKind?: AbilityKindName;
    /** "…you activate" (Fluctuator, Bureau Headmaster, Carth the Lion): only
     * abilities this static's controller activates. */
    readonly byYou?: true;
    /** "Equip abilities you activate **that target this creature**" (Dwarven
     * Mauler): only an activation with this static's source among its chosen
     * targets — fixed once they are (rule 601.2c, before 601.2f's total).
     * Offered before targets are chosen, the best single target is assumed,
     * and an activation affordable only through it is offered only with the
     * targets that earn it. */
    readonly targetingSource?: true;
    /** "Abilities your opponents activate" (Kopala): only abilities a player
     * other than this static's controller activates. */
    readonly byOpponents?: true;
    /** "…**that target a Merfolk you control**" (Kopala): only an activation
     * with a target matching this, from this static's controller's side; once
     * however many match (its ruling). Triggered abilities are never reached
     * (rule 602: this is an activation's cost). With `increaseGeneric`, an
     * offer leaves out a target its activator can't afford this way; with
     * `reduceGeneric`, one affordable only through the reduction is offered
     * only with targets that earn it. */
    readonly targeting?: CardFilter;
    /** With `targeting`: "**The first** activated ability you activate
     * during your turn that targets a creature you control costs {2} less"
     * (Professor Hojo, with `byYou`, `anyZone` and the static's `your-turn`
     * condition) — only while its activator hasn't yet activated an ability
     * this turn with such a target, each earlier target read as it was then
     * (the journal's `activated` entries; rules 602.2b and 601.2c fix the
     * targets before 601.2f totals the cost). Earlier activations are judged by their activator
     * and targets alone, not by `applies` or `abilityKind`.
     *
     * Without `targeting`, the first ability of a permanent matching
     * `applies` its activator activates each turn: "the first activated
     * ability of an artifact you activate each turn costs {2} less"
     * (Tezzeret, Betrayer of Flesh, with `byYou`) — mana abilities included,
     * paid by hand or while paying a cost, each permanent read as it was
     * then (the journal's `activated` entries, `how: "ability"`), and
     * whether or not this static was there yet. */
    readonly firstEachTurn?: true;
    /** A loyalty cost change with `abilityKind: "loyalty"`: "cost an
     * additional [+1] to activate" (Carth the Lion) is `increaseLoyalty: 1`.
     * Combined with the ability's own loyalty cost into one (rule 606.5): a
     * [+1] costs [+2], a [−4] costs [−3], a [−X] removes X−1; 606.6's "at
     * least that many loyalty counters" reads the combined cost. */
    readonly increaseLoyalty?: number;
    /** "Mana abilities of this land **cost an additional 1 life** to
     * activate" (Thran Portal, with `abilityKind: "mana"` and `applies: {
     * isSource: true }`): life added to the ability's own (rule 118.3 — none
     * paid with less than that much), its intrinsic land-type ones included
     * (rule 305.6). Paid by hand and priced by the payment planner, as a
     * horizon land's `payLife` is. */
    readonly increaseLife?: number;
  };
  /** Layer 7b: set base power and toughness to a dynamic count (+ the given
   * offsets). Only meaningful with `affects.scope === "self"` (a CDA). */
  readonly setBasePtFromCount?: {
    readonly countOf: CountSpec;
    readonly plusPower: number;
    readonly plusToughness: number;
    /** Its toughness goes down as the count goes up: `plusToughness` minus
     * the count — Shapeshifter's "7 minus that number". */
    readonly toughnessMinusCount?: true;
    /** A CDA that defines only its power (Eluge, the Shoreless Sea: a star
     * over a printed 5 — "power is equal to the number of Islands you
     * control") or only its toughness; the other stays as printed. */
    readonly only?: "power" | "toughness";
    /** Count from **the chosen player**'s side rather than its
     * controller's (`GameObject.chosenPlayer`, `choosePlayerOnEnter`) —
     * Lost Order of Jarkeld's "1 plus the number of creatures **the chosen
     * player** controls", Entropic Specter's "cards in the chosen player's
     * hand". 0 with nobody chosen (off the battlefield) or once they've left
     * the game (rule 800.4a). */
    readonly forChosenPlayer?: true;
    /** Count from **the defending player**'s side (rules 506.2, 310.9d —
     * the player it's attacking, or who defends the planeswalker or battle
     * it attacks): Gaea's Liege's "as long as Gaea's Liege is attacking, its
     * power and toughness are each equal to the number of Forests defending
     * player controls", a `{ kind: "source", filter: { attacking: true } }`
     * static. 0 while it isn't attacking, or once that player has left. A
     * static conditional like that one isn't a CDA (rule 604.3a(5)), so its
     * `condition` should also hold it to the battlefield. */
    readonly forDefendingPlayer?: true;
  };
  /** Additional land drops per turn for this permanent's controller (rule
   * 305.2c-adjacent — needed-cards P16, Azusa, Lost but Seeking / Icetill Explorer).
   * `affects` is ignored — folded into the controller's land-drop budget,
   * or with `extraLandsForEachPlayer` into every player's: Rites of
   * Flourishing's "each player may play an additional land on each of their
   * turns". `{ chose }` is only the players who last chose that word, this
   * permanent's controller among them only if they did ("each player **who
   * last chose green anchor** may play an additional land during each of
   * their turns" — Two Streams Facility; `GameObject.chosenOnEnterBy`). */
  readonly extraLandsPerTurn?: number;
  readonly extraLandsForEachPlayer?: boolean | { readonly chose: string };
  /** "You may play any number of lands on each of your turns" (Naya,
   * Fastbond): no limit on this permanent's controller's land drops (rule
   * 305.2 — `Game.maxLandsFor` is `Infinity`, the view's
   * `maxLandsThisTurn` `null`). Lands are played on your own turn alone
   * (305.3), so "on each of your turns" needs nothing more. */
  readonly anyNumberOfLands?: true;
  /** Panharmonicon-style doubling (needed-cards P15 — Starfield Vocalist:
   * "If a permanent entering the battlefield causes a triggered ability of a
   * permanent you control to trigger, that ability triggers an additional
   * time"). `filter`, when present, narrows which *entering* permanent counts
   * (Panharmonicon: artifact or creature); omitted = any permanent.
   * `affects` is ignored — this only ever doubles its own controller's
   * `enters-battlefield` triggers. */
  readonly doubleEntryTriggers?: { readonly filter?: CardFilter };
  /**
   * "If [something happening] causes a triggered ability of a permanent you
   * control to trigger, that ability triggers an additional time" — any
   * trigger that event causes, not just one kind. `cause` names the event:
   *
   * - `"enters"`: a permanent entering (Yarok, the Desecrated; Elesh Norn,
   *   Mother of Machines). `filter` narrows the entering permanent.
   * - `"attacks"`: a creature attacking (Isshin, Two Heavens as One). Covers
   *   per-attacker triggers and "whenever you attack" ones alike. Leave
   *   `filter` off for Isshin: a whole-declaration event has no one attacker
   *   to test.
   * - `"combat-damage-to-player"`: a creature dealing combat damage to a
   *   player (Felix Five-Boots). `filter` narrows the damage source.
   * - `"cast-or-copy"`: a spell being cast or copied (Veyran, Voice of
   *   Duality: "you casting or copying an instant or sorcery spell" is
   *   `filter: { typesAnyOf: ["instant", "sorcery"], controlledBy: "you" }`).
   *   `filter` narrows the spell, or the copy.
   * - `"dealt-damage"`: a permanent being dealt damage ("a creature you
   *   control being dealt damage" — `filter` narrows the permanent). Any
   *   trigger that damage causes, from either end of it.
   * - `"dies"`: a permanent dying (Teysa Karlov: "a creature dying"),
   *   `filter` matched as it last existed on the battlefield. Its dies and
   *   leaves-the-battlefield triggers alike.
   * - `"draws"`: a player drawing a card (Krang, the All-Powerful). `filter`
   *   narrows the card drawn.
   *
   * Only its controller's triggers. Stacks with `doubleEntryTriggers`,
   * `doubleTriggersOf` and itself (two sources, three times).
   */
  readonly doubleTriggers?: {
    /** What caused it: one cause or several ("entering or leaving", Gandalf
     * the White). Beside the named causes, any `TRIGGER_EVENTS` row, whose
     * subject the `filter` reads (rule 603.2). */
    readonly cause: TriggerCause | readonly TriggerCause[];
    /** Matched against what caused it. */
    readonly filter?: CardFilter;
    /** Whose ability, matched from this static's controller's side, beside
     * the cause: "… of an Equipment you control". */
    readonly source?: CardFilter;
    /** "A triggered ability of this creature or an emblem you own" (The
     * Masamune's grant): only this static's own permanent's abilities and
     * those of emblems its controller owns (rule 114.4) — not another
     * permanent's. Without it, an emblem's ability is never doubled: the
     * others say "of a permanent". */
    readonly selfOrEmblems?: true;
  };
  /**
   * "If a triggered ability of [a permanent] triggers, that ability triggers
   * an additional time" — keyed on **whose** ability it is rather than on
   * what caused it: Katara, the Fearless's "an Ally you control" (`filter`),
   * Delney, Streetwise Lookout's "a creature you control with power 2 or
   * less", Cloud, Midgar Mercenary's "Cloud or an Equipment attached to it"
   * (`selfAndEquipment`, with a `condition` for "as long as Cloud is
   * equipped"). A doubler that leaves in the event the ability triggers on
   * still doubles it, read as it last existed (rule 603.10a, as Teysa
   * Karlov's ruling has it for the cause-keyed ones): Cloud dying under
   * Skullclamp draws four, Delney dying in a wrath doubles a small
   * creature's dies ability. Of its conditions, only "equipped" and an
   * enduring story are asked of one that has gone. The permanent is matched from this static's controller's
   * side, as it is as the ability triggers — or, for its own
   * leaves-the-battlefield ability, as it last existed there. Only abilities
   * of permanents: a spell's "when you cast this" isn't one, and nor is a
   * command-zone card's. Only its controller's triggers, but for an
   * Equipment on it (`selfAndEquipment`), whoever controls that; stacks with
   * the cause-keyed doublers. The filter reads this static's permanent as its
   * source — Roaming Throne's "another creature you control **of the chosen
   * type**" (`ofChosenType`), with `others` leaving the doubler itself out.
   */
  readonly doubleTriggersOf?: {
    readonly filter?: CardFilter;
    readonly selfAndEquipment?: boolean;
    /** "Another …": the filter never matches this static's own permanent. */
    readonly others?: true;
    /** "… of a [filter] **spell** you control or [filter] permanent you
     * control" (Echoes of Eternity): a spell's own triggers too, its "when you
     * cast this spell" and cascade. Each additional instance makes its own
     * choices as it goes on the stack (its ruling). */
    readonly spells?: true;
    /** "If a triggered ability of **equipped creature** triggers" (Wizard's
     * Staff): the permanent this static's own permanent is attached to —
     * whoever controls it, since the line says nothing of "you control" —
     * its own triggered abilities and those it's been granted (the Staff's
     * prowess) alike. A leaves-the-battlefield ability of the creature
     * counts too: it looks back (rule 603.10a) to a moment the Equipment
     * was still attached. */
    readonly host?: true;
    /** "If an ability of **your commander** would trigger" (The Command
     * Zone): an ability of anything `filter` matches, not of "a permanent you
     * control" — wherever it triggers from (a commander's eminence in the
     * command zone, a spell's own cast trigger), and whoever controls it, a
     * commander another player has taken included. Read off the battlefield
     * and off a plane or an emblem; `filter` is the only other field it
     * takes. */
    readonly anywhere?: true;
  };
  /**
   * "Permanents entering don't cause abilities of permanents your opponents
   * control to trigger" (Elesh Norn, Mother of Machines; `"everyone"` for
   * every controller). Suppresses every trigger an entering permanent would
   * cause for the named permanents' controllers. The object form narrows
   * what is entering — Torpor Orb's "**creatures** entering don't cause
   * abilities to trigger" is `{ who: "everyone", entering: { type:
   * "creature" } }`, matched against the permanent as it entered.
   *
   * `dying` does the same for a permanent dying (Hushbringer's "creatures
   * entering **or dying** don't cause abilities to trigger" adds `dying: {
   * type: "creature" }`), matched as the permanent last existed on the
   * battlefield (rule 603.10a): its `dies` and leaves-the-battlefield
   * triggers, batched ones with it left out, and "put into a graveyard"
   * triggers. Not what caused the death — a `sacrifice` or `destroyed`
   * trigger still fires (the card's rulings). A static that dies in the same
   * event still applies, looking back like the dying permanents' own
   * leaves-the-battlefield abilities do — except to a "from anywhere"
   * graveyard trigger, which doesn't look back and so sees it gone, and
   * which a dying card's own such ability ignores. With `dying` alone,
   * entering is left alone.
   */
  readonly suppressEntryTriggers?:
    | "opponents"
    | "everyone"
    | {
        readonly who: "opponents" | "everyone";
        readonly entering?: CardFilter;
        readonly dying?: CardFilter;
      };
  /**
   * "Ward abilities of [these permanents] don't trigger" (Nowhere to Run's
   * "Ward abilities of those creatures don't trigger" — creatures your
   * opponents control): a ward ability (rule 702.21a, the `ward` effect) of a
   * permanent matching the filter, read from this static's controller,
   * doesn't trigger while the static applies. Whether it triggers is decided
   * as the permanent becomes a target (rule 603.2), so the static leaving
   * later starts no ward trigger (the card's ruling).
   */
  readonly suppressWardTriggers?: CardFilter;
  readonly text: string;
}

/** A targeted modal spell's modes — see {@link CardDefinition.castModal}. */
export interface CastModalSpec {
  readonly minModes: number;
  readonly maxModes: number;
  /** A higher `maxModes` while a condition holds as the spell is cast (rule
   * 601.2b, where the modes are chosen) — Will of the Sultai's "If you
   * control a commander as you cast this spell, you may choose both
   * instead." Asked of the card being cast, so `controls` reads its caster. */
  readonly maxModesIf?: { readonly condition: StaticCondition; readonly maxModes: number };
  /** "Choose one. If this spell was cast using teamwork, choose both
   * instead" (HULK SMASH!): exactly this many modes when the spell is kicked
   * (its teamwork cost paid — `CardDefinition.kicker`), both chosen as it's
   * cast (rule 601.2b). A range is "choose one. If this spell was kicked,
   * choose any number instead" (the Inscriptions). */
  readonly kickedModes?: number | { readonly min: number; readonly max: number };
  /** "You may choose the same mode more than once" (rule 700.2d — the
   * Confluences): the chosen modes may repeat, and the spell is treated as
   * though a mode chosen n times appeared n times in sequence, each copy with
   * its own target slots, which may name the same target or different ones. */
  readonly repeatModes?: true;
  /**
   * "**Choose X.** You may choose the same mode more than once" (Doomsday
   * Confluence, `{X}{X}{B}`): exactly X modes, X the spell's own — both
   * announced as it's cast (rule 601.2b). `minModes` and `maxModes` are
   * written 0 and not read: a cast takes 0 to as many modes as the X it can
   * pay for (the offer's `maxModes`, with `modesX`), and its X is the number
   * of modes it chose — a cast naming another X is read at that one. A free
   * cast's X is 0 (rule 107.3b), so no modes.
   */
  readonly modesX?: true;
  /**
   * "Choose up to five {P} worth of modes" (rule 700.2i): any number of modes,
   * none included (the Seasons' ruling), whose `ModeOption.pawprints` add up to
   * at most this. Goes with `minModes: 0` and `maxModes` this budget; a Season
   * also has `repeatModes`.
   */
  readonly pawprintBudget?: number;
  /**
   * The chosen modes are one instruction, not one each: "Choose up to two.
   * Return those cards from your graveyard to your hand" (Call Damage
   * Control's modes only pick targets, and what follows returns them all at
   * once), so what they move moves in one event. Nothing in them stops to ask.
   */
  readonly simultaneous?: true;
  /**
   * Escalate (rule 702.120a): "For each mode you choose beyond the first as
   * you cast this spell, you pay an additional [cost]." This mana, once per
   * mode chosen beyond the first — an additional cost, so it's paid on top of
   * an alternative cost or a free cast too (rule 118.9d; Collective
   * Resistance's ruling). The offer's `castModal.maxModes` is capped at the
   * most modes the caster can pay for. What isn't mana is
   * {@link alsoPerExtraMode}.
   */
  readonly costPerExtraMode?: string;
  /**
   * Escalate's cost when it isn't mana (rule 702.120a, paid as additional
   * costs are, 601.2f–h): "Escalate—Tap an untapped creature you control"
   * (Collective Effort), "Escalate—Discard a card" (Collective Brutality) —
   * a kicker's `also`, paid once per mode chosen beyond the first, beside
   * `costPerExtraMode`'s mana when there's both. A tap is picked from the
   * variant's `tapCost` offer, which says `perExtraMode` (its `count` is for
   * each extra mode — `tapCountForModes`); a discard is chosen as it's paid,
   * once the spell is on the stack. The offer's `maxModes` is capped at the
   * most modes all of it can pay for.
   */
  readonly alsoPerExtraMode?: EscalateAlsoCost;
  /**
   * "**An opponent chooses** one —" (Misfortune, Library of Lat-Nam): the
   * modes are chosen by an opponent, when the caster would choose them
   * (rule 700.2e) — as it's cast (601.2b), the caster naming which opponent
   * (the cast's `otherChooser`, a variant per opponent). That opponent is
   * asked with `choose-modes`, the cast waiting on it, and is "that player"
   * of the modes (`"that-player"`) as the spell resolves. A mode with
   * targets has them chosen by the caster once the opponent has answered
   * (rule 601.2c follows 601.2b): Fatal Lore's "up to two target creatures
   * **that player** controls" is `controlledBy: "chooser"`, the opponent
   * who chose (`Game.askCasterForModeTargets`). Every mode must stay
   * choosable whatever the board ("up to" targets), since the opponent is
   * offered them all.
   */
  readonly chosenBy?: "opponent";
  /** Spree (rule 702.172a) is each mode's `ModeOption.spreeCost`: "choose
   * one or more modes; as an additional cost to cast this spell, pay the
   * costs associated with those modes". */
  readonly modes: readonly ModeOption[];
}


/**
 * A morph, megamorph or disguise cost (rules 702.37, 702.168): `cost` is its
 * mana (`""` for none), `also` the parts that aren't mana — "Morph—Pay 5
 * life" (Zombie Cutthroat), "Morph—Sacrifice another creature" (Gift of
 * Doom), "Morph—Discard a Zombie card" (Putrid Raptor), "Morph—Return a Bird
 * you control to its owner's hand" (Raven Guild Initiate). Paid as the
 * permanent is turned face up (702.37e), the choices made then: a face-down
 * permanent has no name or subtypes, so it never pays its own cost (it isn't
 * a Bird or an Island while face down). `text` is the cost as printed, which
 * the turn-face-up offer shows. An `{X}` in `cost` (Bane of the Living,
 * Aurelia's Vindicator) is announced as it's turned up, and its abilities read
 * that X (702.37f, 702.168e) as a "turned face up" trigger's `{ triggerValue:
 * true }`. `costReduction` is "This cost is reduced by {1} for each …"
 * (Fugitive Codebreaker), read as it's turned up, generic mana only.
 */
export interface MorphCost {
  readonly keyword: "morph" | "megamorph" | "disguise";
  readonly cost: string;
  readonly costReduction?: EffectAmount;
  readonly also?: {
    readonly payLife?: number;
    /** "Morph—Reveal a white card in your hand" (Watcher of the Roost): `count`
     * cards from your hand matching `filter`, your choice, which stay there.
     * `text` names them in the prompt, as `AbilityCost.reveal`'s does. */
    readonly reveal?: { readonly count: number; readonly filter: CardFilter; readonly text: string };
    /** Permanents you control matching `filter`, `count` of them, all at once. */
    readonly sacrifice?: { readonly filter: CardFilter; readonly count: number };
    /** Cards from your hand matching `filter`, your choice. */
    readonly discard?: { readonly count: number; readonly filter?: CardFilter };
    /** Permanents you control matching `filter`, returned to their owner's hand. */
    readonly returnToHand?: { readonly count: number; readonly filter: CardFilter };
  };
  readonly text?: string;
}
/** Printed characteristics of a card. Immutable reference data. */
/**
 * One reduction a spell prints on itself ({@link CardDefinition.selfCostReduction}):
 * rule 601.2f, judged as its cost is worked out, from the card's side.
 */
export interface SelfCostReduction {
  readonly condition: StaticCondition;
  /** Generic mana taken off: a fixed number or a live count. */
  readonly reduceGeneric?: EffectAmount;
  /** Generic mana **added** instead, under the same condition: "During turns
   * other than yours, this spell costs {3} more to cast" (Hurkyl's Final
   * Meditation, `{ condition: { kind: "not", of: { kind: "your-turn" } },
   * increaseGeneric: 3 }`), put on before any reduction (rule 601.2f). */
  readonly increaseGeneric?: EffectAmount;
  /** Coloured mana taken off, as a mana string — Ertai's Scorn's "{U} less",
   * Stormwing Entity's "{2}{U} less" (`reduceGeneric: 2, reduceColored: "{U}"`).
   * Each symbol takes a pip of its colour, else a hybrid pip with it (rule
   * 118.7e), else, by 118.7b/c, one generic, unless `coloredOnly`. */
  readonly reduceColored?: string;
  /** `reduceColored` that many times — Khalni Hydra's "{G} less for each green
   * creature you control". */
  readonly reduceColoredTimes?: EffectAmount;
  /** See `reduceColored`. */
  readonly coloredOnly?: boolean;
  /** "This spell costs {X} less to cast **this way**" after a flashback cost
   * (the Visions cycle): only when it's that printed flashback cost being paid
   * (`flashback.cost`), not when another effect lets it be cast from the
   * graveyard for something else. */
  readonly thisWay?: "flashback";
}

/** A card's own cycling ability (`CardDefinition.cycling`). */
export interface CyclingAbility {
  /** The mana in its cost, `""` for none. An `{X}` (Shark Typhoon's "Cycling
   * {X}{1}{U}") is announced as it's activated (rules 107.3a, 602.2b), and a
   * "when you cycle this card" trigger reads it as `{ triggerValue: true }`. */
  readonly cost: string;
  /**
   * **Landcycling / typecycling** (rules 702.29e–f — Migratory Route's "Basic
   * landcycling {2}"): instead of drawing, search your library for a card
   * matching this filter, reveal it and put it into your hand.
   *
   * Same ability as ordinary cycling — pay, discard, then this instead of
   * the draw as it resolves.
   */
  readonly search?: CardFilter;
  /** The rest of a cost that isn't only mana: "Cycling—Pay 2 life" (Street
   * Wraith) is `{ payLife: 2 }`, "Cycling—Sacrifice a land" (Edge of Autumn) `{
   * sacrifice: { filter: { type: "land" } } }`. Paid as any activated
   * ability's is, beside discarding the card. */
  readonly also?: Omit<AbilityCost, "mana" | "tap">;
  /** What the cost reads as where `cost` doesn't say it all: `"Pay 2 life"`. */
  readonly costText?: string;
  /** Its name, where it isn't the plain "Cycling" or "Landcycling": what tells
   * two on one card apart (`CardDefinition.moreCycling`), "Swampcycling". */
  readonly name?: string;
}

/** One printing of an Attraction card (rule 717.1): its collector number
 * ("200a") and the numbers lit up on it, ascending. */
export interface AttractionPrinting {
  readonly collector: string;
  readonly lights: readonly number[];
}

/** Devour's N (rule 702.82a): a number, or `"devoured"` for "Devour X, where
 * X is the number of creatures devoured this way" — X counters for each one
 * devoured (Thromok the Insatiable). */
export type DevourMultiplier = number | "devoured";

/** `CardDefinition.sacrificeOnEnter`: what may be sacrificed as it enters,
 * read from its controller's side. */
export interface SacrificeOnEnter {
  readonly filter: CardFilter;
  /** "Its power becomes the total power of those creatures and its
   * toughness becomes their total toughness" (Dracoplasm): an "as … enters"
   * ability's P/T, so a copiable value (rule 707.2), set from what was
   * sacrificed as it last existed. */
  readonly setsPt?: "total";
}

/** The +1/+1 counters a devour ability gives for `devoured` permanents
 * sacrificed (rule 702.82a). */
export function devourCounters(multiplier: DevourMultiplier, devoured: number): number {
  return devoured * (multiplier === "devoured" ? devoured : multiplier);
}

export interface CardDefinition {
  readonly name: string;
  /**
   * A token's name in the game, where it isn't `name`: the registry is keyed
   * by name, so a token named after a real card (Murmuration's "named Storm
   * Crow", Mutable Explorer's "a tapped Mutavault token") is defined under a
   * " Token" key and gets its real name from this as it's created — a copiable
   * value of the token (rule 111.3), read by every "named …" and "same name"
   * check (`nameOf`). Every token its maker names under such a key needs it
   * ("named Meteorite", "create Ravage, a legendary …"). One its maker doesn't
   * name needs none: `namesOf` names it for its subtypes plus "Token" (rule
   * 111.4), whatever its key says.
   */
  readonly tokenName?: string;
  /**
   * A Scryfall link pinning this card's art to a specific printing, or `null`
   * to fall back to the by-name art lookup. Accepts any of:
   *   - a card page URL — `https://scryfall.com/card/dmu/120/...`
   *   - an API URL — `https://api.scryfall.com/cards/dmu/120`
   *   - a direct image URL — `https://cards.scryfall.io/art_crop/...`
   *   - a bare Scryfall card UUID
   * The client (`client/src/ui/art.ts`) resolves it to an image URL; no lookup
   * happens engine-side. Useful for made-up cards and tokens with no real
   * printing, or to lock in a preferred illustration.
   */
  readonly art: string | null;
  /** `null` is no mana cost — an unpayable one (rule 118.6), so the card is
   * cast only for an alternative cost or without paying it (118.6a):
   * Ancestral Vision is only ever suspended. */
  readonly manaCost: string | null;
  readonly colors: readonly Color[];
  readonly supertypes: readonly Supertype[];
  readonly types: readonly CardType[];
  readonly subtypes: readonly string[];
  /**
   * Creature types a characteristic-defining ability adds (rule 604.3) —
   * Veteran Adventurer's "is also a Cleric, Rogue, Warrior, and Wizard". Like
   * changeling, it applies first in layer 4, in every zone, from the copiable
   * values, and a loss of abilities (layer 6) doesn't undo it — see
   * `characteristics.ts`'s `withChangeling`. Its line is an ability, so it's
   * in the card's `text` but not its printed type line. On a land, land
   * types: Planar Nexus's "this land is every nonbasic land type" lists the
   * twelve that aren't basic (rule 205.3i) — no marker like "every land
   * type", which would make it a Forest too.
   */
  readonly alsoSubtypes?: readonly string[];
  readonly power: number | null;
  readonly toughness: number | null;
  readonly keywords: readonly Keyword[];
  /**
   * Toxic N (rule 702.164 — Karumonix, the Rat King's "Toxic 1"): the N its
   * printed toxic ability has, 0 for none. Not a {@link Keyword}, because
   * toxic is parameterised and cumulative (702.164b): a creature's "total
   * toxic value" is the sum of every instance it has, this one and any a
   * static grants (`StaticAbility.grantToxic`), folded in layer 6 as
   * `Characteristics.toxic`. Combat damage it deals a player gives that
   * player that many poison counters (120.3g, 702.164c).
   */
  readonly toxic: number;
  /**
   * Dredge N (rule 702.52 — Life from the Loam's "Dredge 3"): while this
   * card is in its owner's graveyard, each time they would draw a card
   * they may mill N cards instead and return this card to their hand — not
   * with fewer than N cards in their library (702.52b). Asked before each
   * draw, one at a time (`Game.drawCard`). 0 for none.
   */
  readonly dredge: number;
  readonly text: string;
  /** Target slots, in order. Chosen when the spell is cast. Empty for a
   * `castModal` spell (its targets come from the chosen modes). */
  readonly targets: readonly TargetSpec[];
  /** A *targeted* modal spell (rule 700.2 — ROADMAP Phase 11 EG-2): the
   * caster picks `minModes..maxModes` modes *as it's cast* (601.2b), then
   * targets for those modes (601.2c). Each mode's `effect` applies with its
   * own target slice. `null` for a non-modal card; a non-targeted modal spell
   * uses the resolution-time `modal` {@link EffectSpec} instead. */
  readonly castModal: CastModalSpec | null;
  /**
   * An **additional cost** to cast this spell (rule 601.2f/h) — paid as it's
   * cast, so it happens even if the spell is later countered, and the spell
   * can't be cast at all if it can't be paid. `null` for none. needed-cards P8.
   *
   * `sacrifice`: "As an additional cost to cast this spell, sacrifice a land"
   * (Harrow, Crop Rotation). The caster picks which matching permanent, as a
   * `sacrifice` on the `cast-spell` action — the same shape an activated
   * ability's `AbilityCost.sacrifice: { filter }` uses.
   *
   * `discard`: "…, discard a card" (Thrill of Possibility, Cathartic Reunion).
   * Paid as the spell is cast, so — unlike a `discard` *effect* — it happens
   * even if the spell is countered, and a hand too small to pay makes the
   * spell uncastable. Which cards go is the caster's choice, raised as the
   * ordinary `discard` decision once the spell is on the stack.
   * `"x"` is "discard **X** cards" (Sickening Dreams, Firestorm): it makes the
   * spell an `{X}` spell the way `payLifeX` does, X announced as it's cast
   * (rule 601.2b) and capped by the other cards in hand, then that many
   * discarded as the cost is paid (601.2h) — at random with `discardAtRandom`
   * (Devastating Dreams). An "X target …" group binds to it as to a mana X.
   *
   * `payLife`: "…, pay 3 life" (Bitter Triumph's second half). A player may
   * always pay life they have, down to 0 — paying below it is what's illegal
   * (rule 118.4), so this gates castability on `life >= payLife`.
   *
   * `payLifeX`: "…, pay **X** life" (Toxic Deluge), where X is the caster's
   * own choice. It makes the spell an `{X}` spell without an `{X}` in its
   * mana cost: `xCost.maxX` becomes the caster's life total rather than what
   * their lands can pay, `ctx.x` reads the chosen value as usual, and the
   * life is paid as the spell is cast.
   *
   * `sacrificeCount`: the `sacrifice` takes several permanents — "sacrifice
   * **X** creatures" (Eliminate the Competition) is `"x"`, which makes it an
   * `{X}` spell the way `payLifeX` does, X capped by what there is to
   * sacrifice once the mana is paid. Which ones is chosen as the cost is paid
   * (rule 601.2h), with the ordinary `sacrifice` decision once the spell is on
   * the stack — not on the action — exactly as an ability's sacrifice of
   * several (`AbilityCost.sacrifice`'s `count`).
   *
   * `sacrificeReduces` (with `sacrificeCount: "x"`): "you **may** sacrifice
   * **any number** of creatures. This spell costs {2} less to cast for each
   * creature sacrificed this way" (Awaken the Blood Avatar, Dargo, the
   * Shipwrecker) — the count is announced as X as the spell is cast (rule
   * 601.2b), each one taking this much generic off the total cost (601.2f,
   * never its colored part — the rulings), and they're sacrificed as the
   * cost is paid (601.2h). X here is only that count: nothing else reads
   * it, and the spell's mana value is its own. Any number may be
   * sacrificed, even past what reduces the cost further (the rulings).
   *
   * More than one may be set, and all of them are paid.
   */
  readonly additionalCost: {
    readonly sacrifice?: CardFilter;
    /** `sacrifice`'s one chosen permanent is **exiled** instead — "As an
     * additional cost to cast this spell, exile a creature you control"
     * (Necrotic Fumes, Soul Exchange). Offered and named as a sacrifice is and
     * read back as `{ paid: "sacrificed" }`, but it's no sacrifice: nothing stops or sees
     * one (rule 701.21a). */
    readonly exilesSacrifice?: true;
    readonly sacrificeCount?: number | "x";
    readonly sacrificeReduces?: number;
    /**
     * With an `also.do` act that reads X: "you **may remove any number of
     * +1/+1 counters from among creatures you control. This spell costs {2}
     * less to cast for each counter removed this way**" (Hierophant
     * Bio-Titan — `also.do: { kind: "remove-counters", count: "x", among }`)
     * — `sacrificeReduces`' shape for an act as the cost: how many is
     * announced as X as it's cast (rule 601.2b), each one taking this much
     * generic off the total cost (601.2f, never its colored part — the
     * ruling), and the act done as the cost is paid (601.2h). X is only that
     * count, and any number may be chosen, even past what lowers the cost
     * further (the ruling). Offered as `xCost.removesCounters` when the act
     * removes counters.
     *
     * With `exileFromGraveyard` of `count: "x"` instead: "you may **exile any
     * number of creature cards from your graveyard. This spell costs {2}
     * less to cast for each card exiled this way**" (Gorex, the Tombshell) —
     * X is how many, up to the matching cards there, offered from the fewest
     * that pay to the most there are.
     */
    readonly reducesPerX?: number;
    /**
     * With `sacrificeCount: "x"`: "you may sacrifice one or more creatures.
     * **When you do, copy this spell for each creature sacrificed this way**"
     * (Plumb the Forbidden) — a reflexive trigger (rule 603.12) of the
     * casting, there only when X is 1 or more, making X copies as it resolves
     * — with the original's targets, as the text offers no new ones (rule
     * 707.10c). One trigger, not one per creature: replicate's shape (rule
     * 702.56a).
     */
    readonly copyForEachSacrificed?: true;
    /**
     * "As an additional cost to cast this spell, you may **exile any number of
     * blue cards from your hand. This spell costs {2} less to cast for each
     * card exiled this way**" (the March cycle — Kamigawa: Neon Dynasty): named
     * as the spell is cast, on the `cast-spell` action's `delve` from its
     * offer (`delve.fromHand`), which is delve's shape (rule 601.2f): `each`
     * generic off the total cost, never its colored part, and any number may
     * go past what lowers it further (the rulings). Unlike
     * `sacrificeReduces` it leaves X alone, so a real {X} is still announced.
     * Exiled as the cost is paid (601.2h), for good even if it's countered.
     */
    readonly exileFromHandReduces?: { readonly filter: CardFilter; readonly each: number };
    readonly discard?: number | "x";
    /** `discard`'s cards are discarded at random rather than chosen (Sonic
     * Burst: "As an additional cost to cast this spell, discard a card at
     * random") — nothing to ask, so it happens as the cost is paid. */
    readonly discardAtRandom?: boolean;
    /** `discard`'s cards must match this: "discard a land card" (Magmatic
     * Insight), "discard X land cards" (Scorched Earth), X capped by the
     * matching cards. */
    readonly discardFilter?: CardFilter;
    readonly payLife?: number;
    readonly payLifeX?: boolean;
    /**
     * "As an additional cost to cast this spell, **choose a number between 0
     * and 5**" (Liquid Fire — the ruling: "you choose the number as you cast
     * the spell"): it makes the spell an `{X}` spell the way `payLifeX` does,
     * X announced as it's cast (rule 601.2b), from `min` to `max`, and `ctx.x`
     * reading it. Not a modal spell (rule 700.2) and not an {X} in its mana
     * cost, so its mana value doesn't count it.
     */
    readonly chooseNumber?: { readonly min: number; readonly max: number };
    /** "This spell costs **3 life more** to cast **for each target**"
     * (Phyrexian Purge — a cost increase, rule 601.2f): this much life for
     * each distinct target, the targets chosen before the cost is locked in
     * (601.2c). The offer's `targetCount` range is what the caster's life
     * can pay (rule 119.4). */
    readonly payLifePerTarget?: number;
    /** "As an additional cost to cast this spell, **collect evidence X,
     * where X is the total mana value of the permanents this spell
     * targets**" (Urgent Necropsy — rule 701.59a): X fixed with the targets
     * (601.2c), each permanent counted once; paid once the spell is on the
     * stack (601.2h), the cards chosen then. The offer's `targetEvidence`
     * says what each target adds and what the graveyard holds (701.59b), so
     * a target past it isn't offered and a set too dear together is refused. */
    readonly collectEvidenceTargetsManaValue?: true;
    /**
     * "As an additional cost to cast this spell, **waterbend {5}**" (rule
     * 701.67a — Water Whip): the generic mana is added to the total cost
     * (601.2f), and for each of it the caster may tap an untapped artifact
     * or creature they control instead of paying it — named on the
     * `cast-spell` action's `waterbend`, offered as the variant's
     * `waterbend` (`WaterbendOffer`). Only that much of the total
     * cost's generic may be paid by tapping, whatever else adds to or takes
     * off it (701.67b). `"x"` is "waterbend {X}" (Crashing Wave): it makes
     * the spell an `{X}` spell the way `payLifeX` does — X announced as it's
     * cast, `ctx.x` reading it — without an `{X}` in its mana cost, so its
     * mana value doesn't count it. "You may waterbend {N}" is a kicker:
     * `kicker.keyword: "waterbend"`.
     */
    readonly waterbend?: number | "x";
    /**
     * "Behold an Elemental and exile it" (rule 701.4a — Champion of the
     * Path): a mandatory behold, castable only with one to behold, chosen as
     * the cost is paid once the spell is on the stack (601.2h). With
     * `exile`, the card or permanent is exiled linked to the permanent the
     * spell becomes (rule 607.2q) — "return the exiled card" is that
     * permanent's `return-exiled-by-source { linked: "hand" }`. A spell
     * countered keeps it in exile for good (the rulings). See
     * {@link BeholdSpec}.
     */
    readonly behold?: BeholdSpec;
    /**
     * "As an additional cost to cast this spell, **exile two creature cards
     * from your graveyard**" (Skaab Ruinator; rule 601.2b): castable only
     * with `count` matching cards in the caster's graveyard (never the spell
     * itself, cast from there), and which ones is chosen as the cost is paid,
     * once the spell is on the stack (601.2h), with the `choose-from-zone`
     * decision — the same payment as an activated ability's
     * `AbilityCost.exileFromGraveyard`. No more matching cards than that is
     * no choice. Exiled for good even if the spell is countered.
     *
     * `count: "x"` is "exile X [creature] cards from your graveyard" (Harvest
     * Pyre, Chill Haunting): X announced as it's cast (rule 107.3a), at most
     * the matching cards there, and the same X as a `{X}` in its mana cost
     * (Skeletal Scrying). `optional` is "you **may** exile" (Redemptor
     * Dreadnought): asked even with few cards there, none an answer. `linked`
     * makes what's exiled "exiled with" the permanent the spell becomes (rule
     * 607.2a). "The exiled card" of the spell's effect is the `ObjectRef`
     * `{ paid: "exiled" }` (Corpse Explosion); of the permanent's, an
     * `exiled-with-source` read.
     */
    readonly exileFromGraveyard?: {
      readonly count: number | "x";
      readonly filter?: CardFilter;
      readonly optional?: true;
      readonly linked?: true;
    };
    /**
     * "As an additional cost to cast this spell, **put a card an opponent
     * owns from exile into that player's graveyard**" (Processor Assault;
     * rule 601.2b): castable only with `count` such cards in exile, which
     * ones chosen as the cost is paid, once the spell is on the stack
     * (601.2h) — the same payment as an activated ability's
     * `AbilityCost.putFromExile`. Exactly `count`, never more (its ruling).
     */
    readonly putFromExile?: number;
    /**
     * "As an additional cost to cast this spell, **return X Swamps** you
     * control to their owner's hand" (Infernal Harvest): it makes the spell an
     * `{X}` spell the way `payLifeX` does, X announced as it's cast (rule
     * 601.2b) and capped by what there is to return (rule 118.3), `ctx.x`
     * reading it. Which ones is chosen as the cost is paid (601.2h), once the
     * spell is on the stack, with `also.returnToHand`'s `choose-permanents` —
     * asked only when there's a choice. Lands tapped for the spell's own mana
     * may be among them. Not an {X} in its mana cost, so its mana value
     * doesn't count it. A fixed number is `also.returnToHand`.
     */
    readonly returnToHandX?: CardFilter;
    /**
     * Any other part of a cost, in the one shape every keyword's non-mana cost
     * has ({@link KickerAlsoCost}), paid the way a kicker's is: "tap two
     * untapped creatures and/or lands you control" (Fear of Exposure,
     * `tapUntapped`, chosen on the `cast-spell` action's `tap` from the
     * variant's `tapCost`), "tap any number of untapped creatures" (Burn at
     * the Stake, `tapAnyNumber`), "return a land you control to its owner's
     * hand" (Deprive, `returnToHand`). Additional costs are paid however the
     * spell's cast, an alternative cost or flashback included (rule 118.9d).
     */
    readonly also?: KickerAlsoCost;
    /**
     * A **choice** between whole costs, of which the caster pays exactly one
     * (Bitter Triumph: "discard a card **or** pay 3 life").
     *
     * Distinct from a cost whose *filter* happens to span two types — Deadly
     * Dispute's "sacrifice an artifact or creature" is one cost with a
     * `typesAnyOf` filter and was expressible all along. The difference is
     * whether the two halves are the same *kind* of payment.
     *
     * Each option is enumerated as its own castable variant, the way kicker
     * and overload are, so the choice is made by picking which `cast-spell`
     * to send rather than by a decision raised mid-cast. The fields beside
     * this one are paid as well, on top of whichever option is chosen.
     */
    readonly options?: readonly AdditionalCostOption[];
    /**
     * "As an additional cost to cast this spell, **choose a creature type**"
     * (Caller of the Hunt): the type is chosen as the cost is paid (rule
     * 601.2h), before anyone gets priority (the `choose-creature-type`
     * decision's `forCost`), and becomes the spell's `chosenCreatureType` —
     * which the permanent it becomes keeps (rule 607.2j: its "the chosen
     * type" refers to the choice made as it was cast), read through
     * `CardFilter.ofChosenType`.
     */
    readonly chooseCreatureType?: true;
  } | null;
  /**
   * Splice onto [quality] [cost] (rule 702.47): while this card is in its
   * owner's hand, as they cast a spell of that quality they may reveal it and
   * pay `cost` as an additional cost; the spell gains this card's text — its
   * `targets` (chosen with the spell's, after its own — 702.47d) and its
   * `effect`, followed after the spell's own instructions (702.47b). `onto`:
   * `"arcane"` (an Arcane spell) or `"instant-or-sorcery"`. `cost` is mana
   * (`""` for none), `also` the part that isn't: "Splice onto Arcane—Sacrifice
   * two Mountains" (Torrent of Stone), paid as a kicker's `also` is, its `text`
   * what the offer shows.
   * The card's own `effect` and `targets` are what is spliced: write them as
   * for any instant. `null` for none.
   */
  readonly splice: {
    readonly onto: "arcane" | "instant-or-sorcery";
    readonly cost: string;
    readonly also?: KickerAlsoCost;
  } | null;
  /**
   * Kicker (rule 702.33 — needed-cards P8): an **optional** additional cost
   * announced as the spell is cast (601.2b), before targets are chosen, that
   * changes what the spell does. `null` for none.
   *
   * `cost` is folded onto the printed mana cost when kicked. `targets` /
   * `effect` replace the unkicked ones when kicked — Tear Asunder exiles an
   * artifact or enchantment normally, "instead exile target permanent" when
   * kicked, so the *target spec itself* differs and must be known before
   * targeting. Omit either to leave it unchanged.
   */
  readonly kicker: {
    readonly cost: string;
    /** "Kicker {X}. X can't be 0": the least X the kicker may be paid with
     * (Thieving Skydiver). Unkicked, X doesn't matter. */
    readonly minX?: number;
    readonly targets?: readonly TargetSpec[];
    readonly effect?: EffectSpec;
    /**
     * Another keyword that is the same optional additional cost under its
     * own name — Offspring (rule 702.175a: "You may pay an additional [cost]
     * as you cast this spell"). Paying it is what `self-kicked` asks about
     * (the `offspringTrigger()` helper's "if its offspring cost was paid"),
     * and the offer says `kickerKeyword` so it's labelled for what it is. A
     * spell cast this way is not a *kicked* spell to anything else.
     *
     * `"gift"` (rule 702.174a) is "as an additional cost to cast this
     * spell, you may choose an opponent": `cost` is `""`, promising it is
     * the kicked variant (702.174k), `targets` / `effect` are what the
     * spell does "if the gift was promised" (702.174m — its targets are
     * chosen only then), `effect` opening with the `gift` effect
     * (702.174j); `self-kicked` is "if the gift was promised" on a
     * permanent, whose gift is the `giftTrigger` helper. The opponent is
     * chosen as the cost is paid — see `GiftAsk`.
     *
     * `"waterbend"` is "as an additional cost to cast this spell, **you may
     * waterbend {N}**" (rule 701.67a — Spirit Water Revival): `cost` is
     * `"{N}"`, and the kicked variant is the one that waterbends — up to N of
     * its total cost's generic may be paid by tapping untapped artifacts and
     * creatures (701.67b; the `cast-spell` action's `waterbend`). "If this
     * spell's additional cost was paid" is the spell being kicked.
     *
     * `"squad"` (rule 702.157a) is "as an additional cost to cast this
     * spell, you may pay [cost] any number of times": with `multi: true`,
     * multikicker under another name; its enters trigger is the
     * `squadTrigger` helper's. A cost that isn't only mana goes in `also`
     * (Ruthless Radrat's `cost: ""`, Thrill-Kill Disciple's `{1}` and a
     * discard), paid each time over.
     *
     * `"bargain"` (rule 702.166a) is "as an additional cost to cast this
     * spell, you may sacrifice an artifact, enchantment, or token": `cost`
     * is `""`, and the kicked variant is the bargained one (702.166b),
     * offered only while the caster has one to sacrifice once the mana is
     * paid. Which one is the `sacrifice` decision, asked as the cost is paid
     * once the spell is on the stack (601.2h); a token stack offers each of
     * its tokens. "If this spell was bargained" is the spell being kicked —
     * `targets` / `effect` (its targets chosen only then, 702.166d) — and
     * "if it was bargained" on a permanent is `self-kicked`.
     *
     * `"buyback"` (rule 702.27a) is "you may pay an additional [cost] as you
     * cast this spell. If you do, put this card into your hand as it
     * resolves": the kicked variant pays it, and the spell goes to its
     * owner's hand instead of the graveyard as it resolves — not when it's
     * countered or fizzles (it doesn't resolve). A mana cost only.
     *
     * `"reveal"` is "as an additional cost to cast this spell, you may
     * reveal a [quality] card from your hand": `cost` is `""`, `behold` the
     * quality with `fromHand`, and the kicked variant the one that reveals,
     * offered only with such a card in hand (the spell itself, already on the
     * stack, never one). See `orControls`.
     *
     * `"flash"` is "you may cast this spell as though it had flash **if you
     * pay {N} more** to cast it" (Rout, Harbinger of the Tides): `cost` is
     * `"{N}"`, with `flash: true`. It's a cost to begin it at that time (rule
     * 601.3c), not kicker: the spell isn't a kicked one to anything else.
     *
     * `"additional cost"` is the same choice with no keyword at all: "As an
     * additional cost to cast this spell, you may pay {2}{R}" (Undergrowth,
     * rule 118.8). "If this spell's additional cost was paid" is the spell
     * being kicked, to itself alone, as for bargain.
     */
    readonly keyword?: "offspring" | "gift" | "teamwork" | "blight" | "behold" | "waterbend" | "squad" | "collect-evidence" | "bargain" | "entwine" | "buyback" | "reveal" | "flash" | "additional cost" | "offering";
    /**
     * "This spell costs {N} less to cast if it's bargained" (Ice Out,
     * Hamlet Glutton): N generic off the kicked variant's total cost, after
     * any increase (rule 601.2f), never below none.
     */
    readonly reduceGeneric?: number;
    /**
     * With `keyword: "behold"` and `cost: ""`: "As an additional cost to
     * cast this spell, you may behold a Dragon" (rule 701.4a — Dispelling
     * Exhale). The kicked variant is the one that beholds, offered only
     * while the caster has one to behold; which is chosen as the cost is
     * paid, once the spell is on the stack, with the `choose-from-zone`
     * decision (601.2h). "If a Dragon was beheld" (701.4b) and "if this
     * spell's additional cost was paid" are both the spell being kicked:
     * `targets` / `effect` say what changes.
     */
    readonly behold?: BeholdSpec;
    /**
     * With `keyword: "reveal"` (`cost: ""`, `behold` a `fromHand` spec):
     * Dragons of Tarkir's "as an additional cost to cast this spell, you may
     * reveal a Dragon card from your hand" (rule 601.2b), whose bonus is "if
     * you revealed a Dragon card **or controlled a Dragon** as you cast this
     * spell" — `orControls` is that quality. A cast that doesn't reveal is
     * kicked anyway when its caster controls a matching permanent as the
     * casting finishes (its ruling: once the costs are paid, so a Dragon
     * sacrificed for mana while casting doesn't count; one lost afterwards
     * still does). So every "if you revealed … or controlled …" is the spell
     * being kicked — `targets` / `effect`, `self-kicked` on a permanent —
     * and a spell kicked this way is not a *kicked* spell to anything else.
     */
    readonly orControls?: CardFilter;
    /**
     * The kicked variant may be cast as though it had flash (Molten
     * Exhale's "you may cast this spell as though it had flash if you behold
     * a Dragon as an additional cost to cast it" — rule 601.3c: it may be
     * begun as though it had flash, the additional cost then paid).
     */
    readonly flash?: boolean;
    /**
     * With `keyword: "offering"`, `cost: ""` and `flash: true` (rule 702.48a,
     * "as an additional cost to cast this spell, you may sacrifice a [quality]
     * permanent"): that quality, Patron of the Kitsune's `{ subtype: "Fox" }`.
     * The kicked variant is offered once a permanent, chosen as the spell is
     * cast (702.48b) and named as the action's `sacrifice`, with its total
     * cost less that permanent's mana cost (702.48c), so one that can't make
     * it affordable isn't offered.
     */
    readonly offering?: CardFilter;
    /**
     * With `keyword: "blight"` and `cost: ""`: "As an additional cost to
     * cast this spell, you may blight N" (rule 701.68a — Burning
     * Curiosity). The kicked variant is the one that blights, offered only
     * while the caster controls a creature (701.68b); which creature is
     * chosen as the cost is paid, once the spell is on the stack, with the
     * `choose-permanents` decision (601.2h). "If this spell's additional
     * cost was paid" is the spell being kicked: `targets` / `effect` say
     * what changes, and `self-kicked` asks it on a permanent.
     */
    readonly blight?: number;
    /**
     * With `keyword: "collect-evidence"` and `cost: ""`: "As an additional
     * cost to cast this spell, you may collect evidence N" (rule 701.59a —
     * Crimestopper Sprite). The kicked variant collects, offered only while
     * the caster's graveyard holds that much mana value (701.59b); which
     * cards, chosen as the cost is paid once the spell is on the stack (the
     * `choose-from-zone` decision). "If evidence was collected" (701.59c) is
     * the spell being kicked: `targets` / `effect` say what changes, and
     * `self-kicked` asks it on a permanent.
     */
    readonly collectEvidence?: number;
    /**
     * The part of the kicker's cost that isn't mana, paid with it when the
     * spell is kicked — buyback's non-mana costs (rule 702.27a: "Buyback
     * [cost]" is any cost): Slaughter's "Buyback—Pay 4 life", Pegasus
     * Stampede's "Buyback—Sacrifice a land", Forbid's "Buyback—Discard two
     * cards", Flowstone Flood's "Buyback—Pay 3 life, Discard a card at
     * random". `cost` holds the mana part (`""` for none). The kicked
     * variant is offered only while every part can be paid: the life (rule
     * 119.4), the cards in hand other than the spell itself (601.2h), the
     * permanents to sacrifice. The life and a random discard are paid as
     * the spell is cast; a chosen discard and the sacrifice are asked for
     * then, the spell on the stack (601.2h), like the additional cost's.
     * `text` labels the kicked variant ("Pay 4 life").
     */
    readonly also?: KickerAlsoCost;
    /**
     * Teamwork N (rule 702.194a): "as an additional cost to cast this spell,
     * you may tap any number of creatures you control with total power N or
     * more" — with `keyword: "teamwork"` and `cost: ""`. The creatures are
     * picked from the offer's `tapCost` (crew's `totalPower` form, summoning
     * sick ones included), and "cast using teamwork" (702.194b) is the spell
     * being kicked: `targets` / `effect` / `CastModalSpec.kickedModes` say
     * what changes.
     */
    readonly teamwork?: number;
    /**
     * Multikicker (rule 702.33c): "you may pay an additional [cost] any
     * number of times as you cast this spell". The spell is offered once per
     * affordable number of times (`LegalAction.kickCount`), and a spell
     * kicked at least once is kicked (702.33d); how many times is
     * `GameObject.timesKicked`, read by an `enters-battlefield` replacement's
     * `counters.amount: "times-kicked"` (Everflowing Chalice).
     */
    readonly multi?: boolean;
    /**
     * A second kicker cost (rule 702.33b: "Kicker [cost 1] and/or [cost 2]"
     * means "Kicker [cost 1], kicker [cost 2]" — the volvers, Archangel of
     * Wrath): `cost` is the first, this the second, each payable once. The
     * spell is offered with the first, the second and both
     * (`LegalAction.kickCount` 1, 2 and 3 — which kickers, not how many
     * times); it's kicked with either (702.33d), twice with both, and
     * `GameObject.kickedWith` remembers which, for `self-kicked`'s `with`
     * ("if it was kicked with its [A] kicker", 702.33f). Not with `targets`
     * or `effect`: what each kicker does is a `conditional` on `self-kicked`
     * (Illuminate) or a trigger's condition.
     *
     * With `multi` (and `keyword: "additional cost"`, rule 118.8): two costs
     * each paid any number of times and counted apart — Primitive Justice's
     * "you may pay {1}{R} and/or {1}{G} any number of times". Offered once
     * per affordable pair of counts (`kickCount` holds both: the first's
     * times plus 256 times the second's), `timesKicked` the total and
     * `GameObject.timesKickedSecond` the second's, read by `{ timesKicked:
     * "source", ofSecond: true }`. Not `kickedWith`.
     */
    readonly second?: string;
  } | null;
  /**
   * Overload (rule 702.126 — Cyclonic Rift): an alternative cost that
   * *replaces* the mana cost entirely (unlike kicker, which adds to it) and
   * targets nothing at all — "change all instances of the word 'target' in
   * its text to 'each' and you can't choose targets for it." `effect` is
   * therefore always the whole-battlefield ("each ...") version of the
   * card's effect (typically a `-all` `EffectSpec` variant), applied with no
   * targets chosen. `null` for no overload cost.
   *
   * Cleave (rule 702.148) is the same thing with targets: an alternative cost
   * that rewrites the spell's text — "remove all text found within square
   * brackets" — written `cleave: { cost, targets, effect }` (the bracketless
   * version) and held here with `keyword: "cleave"`. Its `targets` are chosen
   * in place of the printed ones; a copy of a cleaved spell is cleaved too
   * (707.10 — it copies the alternative cost paid), as an overloaded one is.
   *
   * Awaken N—[cost] (rule 702.113a) is the same thing again, `keyword:
   * "awaken"`: cast for [cost] rather than the mana cost, the spell also
   * puts N +1/+1 counters on target land you control and makes it a 0/0
   * Elemental creature with haste — its `targets` the printed ones and then
   * that land, its `effect` the printed one and then that. Written with the
   * `awaken()` helper.
   */
  readonly overload: {
    readonly cost: string;
    readonly effect: EffectSpec;
    readonly targets?: readonly TargetSpec[];
    readonly keyword?: "cleave" | "mutate" | "awaken" | "bestow";
    /** The cost also asks "collect evidence N" (rule 701.59a) — Detective's
     * Phoenix's "Bestow—{R}, Collect evidence 6": the cards chosen as it's
     * paid, the spell on the stack (601.2h), so never the card itself; not
     * offered without that much in the graveyard besides it. */
    readonly collectEvidence?: number;
  } | null;
  /**
   * A conditional free-cast permission printed on the spell itself (the CMM
   * commander-precon cycle: "If you control a commander, you may cast this
   * spell without paying its mana cost."). Unlike `overload` this doesn't
   * change the spell's targets or effect at all — same targets, same
   * resolution — only the cost (checked live, from the card's own
   * controller's perspective, same as `selfCostReduction`). It's *in
   * addition to* the normal cast, not instead of it: a player who doesn't
   * meet the condition (or simply prefers to) can still pay the printed mana
   * cost. `null` for no such permission.
   *
   * `flash: true` is "you may cast this creature without paying its mana
   * cost **and as though it had flash**" (Qasali Ambusher): the free cast
   * alone may begin any time an instant could be cast, while the condition
   * holds (rule 601.3c, 601.3d) — a paid cast keeps its own timing.
   */
  readonly freeCastIf: { readonly condition: StaticCondition; readonly flash?: true } | null;
  /**
   * A conditional flash printed on the spell itself: "You may cast this
   * spell as though it had flash if you control a Human" (Bard's Company),
   * "This spell has flash as long as you control a Merfolk" (Crashing Tide),
   * "…if it targets a permanent you control" (Flash Photography), "…if it
   * targets a commander" (Timely Ward). Every part given must hold:
   *
   * - `condition`: read from the card's own controller's side, as
   *   `freeCastIf`'s is. If it holds when the cast begins, the spell may be
   *   cast any time its controller could cast an instant (rule 601.3d), and
   *   the cast goes on even if it stops holding meanwhile — say, the
   *   permanent it counted sacrificed as a cost (601.6a).
   * - `targets`: one of the spell's chosen targets matches this filter
   *   (`you` the caster). The cast may begin if some choice of targets could
   *   satisfy it (601.3b), and is illegal if the targets chosen don't
   *   (601.6) — so where only this permission allows the cast now, the one
   *   target slot that can hold such a target is offered only those.
   * - `xAtMost`: the X announced is this or less — Silver Scrutiny's "if X
   *   is 3 or less". The cast may begin, since X could be chosen so
   *   (601.3b), and announcing more is illegal (601.2b) — so where only this
   *   permission allows the cast now, the offer's X stops here.
   *
   * Like every "as though it had flash" it changes only timing, and only for
   * a cast that timing would otherwise stop. Functions wherever the card can
   * be cast from (a flashback cast included).
   */
  readonly flashIf?: {
    readonly condition?: StaticCondition;
    readonly targets?: CardFilter;
    readonly xAtMost?: number;
  };
  /**
   * An alternative cost that replaces the mana cost and also taps permanents
   * (rule 601.2b) — Sephara, Sky's Blade's "You may pay {W} and tap four
   * untapped creatures you control with flying rather than pay this spell's
   * mana cost."
   *
   * Offered as a second `cast-spell` variant (`altCost: true`), the same
   * "one entry per playable variant" shape `kicked` / `overload` / `free`
   * use, whose `tapCost` offers the creatures to tap; the caster picks them
   * (`tap` on the action).
   *
   * The pitch spells' "you may [pay 1 life and] exile a blue card from your
   * hand rather than pay this spell's mana cost" (Force of Will, Snapback,
   * Fury of the Horde's two red cards): `mana` `"{0}"` with `exileFromHand`
   * (a `fromHand` behold that exiles, chosen once the spell is on the stack,
   * rule 601.2h — never the spell itself) and `payLife`. `condition` gates
   * it on the card's controller's view as it's cast ("If it's not your turn"
   * — Force of Negation, Force of Vigor). Offered only when all of it can be
   * paid (rule 601.2h), so never with no other card to exile.
   *
   * `keyword: "spectacle"` is **Spectacle [cost]** (rule 702.137a — Skewer
   * the Critics): `{ mana, keyword: "spectacle", condition: SPECTACLE }`,
   * the condition "an opponent lost life this turn"; a spell cast this way
   * answers `self-spectacle-paid`. `keyword: "surge"` is **Surge [cost]**
   * (rule 702.117a — Crush of Tentacles): `surge(mana)`, the condition "you
   * have cast another spell this turn"; it answers `self-surge-paid`.
   * `keyword: "prowl"` is **Prowl [cost]** (rule 702.76a — Earwig Squad):
   * `prowl(mana)`, the `prowl` condition; it answers `self-prowl-paid`.
   *
   * `sacrifice` is "you may sacrifice a Mountain rather than pay this
   * spell's mana cost" (Crash, Fireblast's "two Mountains"): `mana` `"{0}"`,
   * `sacrifice: { filter, count?, text }` (`text` "a Mountain"), offered
   * only while the caster controls that many, and which ones is chosen as
   * the cost is paid, once the spell is on the stack (601.2h) — a cost
   * sacrifice of several, as `additionalCost.sacrificeCount`'s is.
   * `returnToHand` is "you may return three Islands you control to their
   * owner's hand rather than pay" (Thwart, Gush; the Borderposts' "pay {1}
   * and return a basic land you control" with `mana` `"{1}"`): the same,
   * paid as an activated ability's `returnToHand` cost is. Neither goes
   * beside another cost that asks as it's paid.
   *
   * `exileFromHand.manaValueX` is the Shoals' "you may exile a red card
   * **with mana value X** from your hand rather than pay this spell's mana
   * cost" (Blazing Shoal): the variant is offered once per X a matching card
   * in hand has (`xCost` `minX` = `maxX`), X is that announced value (rule
   * 601.2b, 107.3 — the spell's mana value on the stack counts it, 202.3e),
   * and the card exiled must have that mana value.
   *
   * `discard` is "you may discard a Plains card rather than pay this spell's
   * mana cost" (Abolish): `mana` `"{0}"`, `discard: { filter, text }`, and
   * `others` more cards of any kind besides — Foil's "an Island card **and
   * another card**". Offered only while the hand holds them besides the
   * spell; which ones is chosen as the cost is paid, once the spell is on
   * the stack (601.2h), the filtered card first.
   *
   * `revealHand` is Land Grant's "if you have no land cards in hand, you may
   * **reveal your hand** rather than pay this spell's mana cost" (with that
   * `condition`): every player sees the caster's hand as the cost is paid
   * (rule 701.20a), the spell already on the stack.
   */
  readonly alternativeCost: {
    readonly mana: string;
    readonly keyword?: "spectacle" | "surge" | "prowl";
    readonly tapCreatures?: { readonly count: number; readonly filter: CardFilter };
    readonly exileFromHand?: {
      readonly filter: CardFilter;
      readonly count?: number;
      readonly text: string;
      readonly manaValueX?: true;
    };
    readonly discard?: { readonly filter: CardFilter; readonly others?: number; readonly text: string };
    readonly revealHand?: true;
    readonly sacrifice?: { readonly filter: CardFilter; readonly count?: number; readonly text: string };
    readonly returnToHand?: { readonly filter: CardFilter; readonly count?: number; readonly text: string };
    readonly payLife?: number;
    /** "You may have an opponent gain 3 life" (Invigorate; the caster names
     * which, a cast variant per opponent), "each other player gain 6 life"
     * (Reverent Silence): `mana: "{0}"`. The gain is paid as the cost is; one
     * who can't gain life can't pay it, one whose gain is replaced can
     * (rule 118.3 and Invigorate's rulings). */
    readonly othersGainLife?: { readonly amount: number; readonly who: "an-opponent" | "each-other-player" };
    /** The rest of the cost, in the shape a keyword's non-mana cost has: "You
     * may pay {1}{W} **and exile a creature card from your graveyard** rather
     * than pay this spell's mana cost" (Stalwart Valkyrie). Paid in full as
     * the spell's costs are (601.2h), and the cast isn't offered while it
     * can't all be. */
    readonly also?: KickerAlsoCost;
    readonly condition?: StaticCondition;
    /** "You may pay {R}{G} rather than pay this spell's mana cost. **Spend
     * only mana produced by Treasures to cast it this way**" (Security Rhox):
     * a cast for this cost may spend only mana whose source matched as it
     * made it (`ManaOrigin`), floating mana too — the card's own
     * `spendOnlyManaFrom`, for this way alone. */
    readonly spendOnlyManaFrom?: ManaFromSpec;
  } | null;
  /**
   * Convoke (rule 702.51 — Chord of Calling): "Your creatures can help cast
   * this spell. Each creature you tap while casting this spell pays for
   * {1} or one mana of that creature's color." A pure payment-method
   * choice made as the spell is cast (`Action.convoke`) — it doesn't change
   * the printed cost, targets, or effect at all, unlike `overload`/`kicker`.
   */
  readonly convoke: boolean;
  /**
   * Improvise (rule 702.126a — Maverick Thopterist): "For each generic mana
   * in this spell's total cost, you may tap an untapped artifact you control
   * rather than pay that mana." Paid through convoke's machinery
   * (`Action.convoke`, each entry paying `"generic"`), with artifacts as the
   * candidates; not an additional or alternative cost (702.126b).
   */
  readonly improvise: boolean;
  /** "If it's neither day nor night, it becomes day as this creature
   * enters" (rule 731.1 — Midnight Hunt's day/night cards that aren't
   * daybound): it becomes day as the permanent enters, if it's neither. A
   * daybound card does this through its keyword (702.145d). */
  readonly becomesDayAsEnters: boolean;
  /**
   * Delve (rule 702.66 — Treasure Cruise): "For each generic mana in this
   * spell's total cost, you may exile a card from your graveyard rather than
   * pay that mana." Like convoke, a payment choice made as the spell is cast
   * (`Action.delve`), applied once the total cost is determined (702.66b).
   */
  readonly delve: boolean;
  /**
   * Assist (rule 702.132a — Charging Binox): "Another player can pay up to
   * {N} of this spell's cost." As it's cast, its caster may choose another
   * player (the cast's `assist`), who may pay any amount of the generic mana
   * in its total cost before the caster pays the rest (601.2g–h) — the
   * assisting player's `choose-number`, the cast waiting on it (`Game`'s
   * `requestAssist`). Not a cost change: the spell's mana cost and mana
   * value are its own.
   */
  readonly assist: boolean;
  /**
   * The target slots **an opponent** chooses — "destroy target nonbasic land
   * you don't control and target nonbasic land **of an opponent's choice**
   * you don't control" (Volcanic Offering: `[1, 3]`), "gain control of target
   * creature **of an opponent's choice they control**" (Evangelize: `[0]`).
   * As it's cast its caster names the opponent (the cast's `otherChooser`, a
   * variant per opponent — rule 700.2e's way, as for a mode), chooses the
   * other targets, and that opponent then chooses these, still as part of
   * announcing the targets (rule 601.2c) — the `choose-targets` decision,
   * the cast waiting on it. The targets stay the caster's, legal or not as
   * the caster would choose them; "they control" is a slot's filter's
   * `controlledBy: "chooser"`. Empty for most cards.
   */
  readonly opponentChoosesTargets: readonly number[];
  /**
   * A cost reduction printed on the spell itself, gated on a board-state
   * condition (rule 601.2f — Ferocious: "if you control a creature with
   * power 4 or greater, this spell costs {2} less to cast"). Unlike
   * {@link StaticAbility.costModification} (a *permanent*'s ability reducing
   * *other* spells) this is evaluated for the card being cast itself, from
   * whatever zone it's cast from — so it applies before the card could ever
   * reach the battlefield to grant anything. `null` for none. needed-cards P10.
   * `reduceGeneric` accepts a live count (`{ countOf: CardFilter }`, evaluated
   * against the *whole* battlefield — Blasphemous Act: "costs {1} less to
   * cast for each creature on the battlefield", no `controlledBy` clause so
   * every player's creatures count) mirroring {@link StaticAbility.costModification}'s
   * `reduceGeneric`. needed-cards P19.
   *
   * A list is several independent reductions (Assassin's Ink's "{1} less if
   * you control an artifact and {1} less if you control an enchantment"): each
   * is judged alone and they add up. See {@link SelfCostReduction} for the
   * coloured ones and the ones tied to one way of casting.
   */
  readonly selfCostReduction: SelfCostReduction | readonly SelfCostReduction[] | null;
  /**
   * "X can't be greater than …" on a spell with {X} in its cost: a ceiling on
   * the X the caster may announce (rule 601.2b), read from their side as they
   * choose it and not again (Open the Way's "the number of players in the
   * game", `{ playersInGame: true }`, and its ruling).
   */
  readonly maxX?: EffectAmount;
  /**
   * "Spend only black mana on X" on a spell with {X} in its mana cost
   * (Consume Spirit): the X part of its total cost is paid with mana of this
   * colour alone — each X one mana of it, as a coloured symbol is (rule
   * 107.4a), so the X offered goes only as high as that mana does. As an
   * activated ability's `AbilityCost.xSpendOnly`: what lowers the cost's
   * generic mana takes the rest of the generic part first, then X
   * (`Game.castingCostOf`); a cost with no {X} (an alternative cost, X 0,
   * rule 107.3b) has nothing it restricts. Several colours are "black and/or
   * red" (Soul Burn: `["B", "R"]`), each X a symbol any of them pays.
   */
  readonly xSpendOnly?: XSpendOnly;
  /**
   * "X can't be 0" on a spell with {X} in its mana cost (Mind Grind): the
   * least X its caster may announce (rule 601.2b). Cast while paying neither
   * its mana cost nor an alternative cost with X in it, the only legal X is 0
   * (rule 107.3b), so it can't be cast that way at all (Mind Grind's ruling).
   */
  readonly minX?: number;
  /**
   * The X of a spell with {X} in its mana cost **defined by its own text**,
   * read as it's cast (rule 107.3c: the caster doesn't choose it) — Spoils of
   * War's "X is the number of artifact and/or creature cards in an
   * opponent's graveyard as you cast this spell". `amount` is read from the
   * caster's side; with `ofAnOpponent` from each opponent's in turn (that
   * opponent is "you" in it), the opponent being the caster's to name as it's
   * cast, so X is any one of their values. The spell is offered once per X
   * (`xCost.minX === maxX`), and any other X is refused. Being defined, X is
   * that value however the spell is cast, free included (107.3b is for an X
   * the text doesn't define).
   */
  readonly xIs?: { readonly amount: EffectAmount; readonly ofAnOpponent?: true };
  /**
   * "This spell costs {1} more to cast for each target beyond the first"
   * (Fireball; Strive — Twinflame's {2}{R}): this cost, once per distinct
   * target after the first. A cost increase (rule 601.2f), so it's added to
   * whatever cost is paid, an alternative one included, before any
   * reduction; the spell is offered at every target count its caster can
   * afford (`LegalAction.targetCount`). `null` for none.
   */
  readonly costPerExtraTarget: string | null;
  /**
   * "This spell costs {N} less to cast if it targets [a permanent or spell
   * matching `filter`]" (Price of Fame: `{ supertype: "legendary", type:
   * "creature" }`, Magnificent End's tapped creature). The total cost is
   * fixed once the targets are chosen (rules 601.2c, 601.2f): the reduction
   * is the cast's when any one of its targets matches, from the caster's
   * side ("a Hero **you control**"). An offer the caster can only afford with
   * the reduction offers only the targets that earn it, in the one slot that
   * can. `reduceColored` is what it takes of the cost's coloured pips (Brush
   * Off's "{1}{U} less": `reduceGeneric: 1, reduceColored: "{U}"`), as
   * {@link SelfCostReduction}'s does. `null` for none.
   */
  readonly targetCostReduction: {
    readonly filter: CardFilter;
    readonly reduceGeneric: number;
    readonly reduceColored?: string;
  } | null;
  /**
   * "This spell costs {N} **more** to cast if it targets [a permanent matching
   * `filter`]" (Dragon's Prey: `{ subtype: "Dragon" }`, Vanish into Eternity's
   * creature). A cost increase, added before any reduction (rule 601.2f) and
   * fixed once the targets are (601.2c); a target its caster can't afford this
   * way isn't offered, as a `targetedBySpellsCost`'s isn't. Once however many
   * of its targets match. `null` for none.
   */
  readonly targetCostIncrease: { readonly filter: CardFilter; readonly increaseGeneric: number } | null;
  /**
   * Casualty N (rule 702.153a — Cut Your Losses' "Casualty 2"): "As an
   * additional cost to cast this spell, you may sacrifice a creature with
   * power N or greater" and "When you cast this spell, if a casualty cost
   * was paid for it, copy it. If the spell has any targets, you may choose
   * new targets for the copy." The caster is asked once the spell is on the
   * stack, as a `choose-permanents` of up to one such creature (the optional
   * cost is paid with the rest of the costs, rule 601.2h); paying it queues
   * the copy, which resolves first. A static grants more with
   * `grantsToSpells.casualty` (Silverquill, the Disputant). `null` for none.
   * A {@link CasualtySpec} for casualty X, or a copy made with exceptions.
   */
  readonly casualty: number | CasualtySpec | null;
  /**
   * Conspire (rule 702.78a — Gleeful Sabotage): "As an additional cost to
   * cast this spell, you may tap two untapped creatures you control that
   * each share a color with it" and "When you cast this spell, if its
   * conspire cost was paid, copy it. If the spell has any targets, you may
   * choose new targets for the copy." Asked once the spell is on the stack,
   * as casualty is: first whether to pay, then which two creatures (summoning
   * sick ones too — no {T} symbol, rule 302.6). A static grants more with
   * `grantsToSpells.conspire` (Wort, the Raidmother); each instance is paid
   * and copies separately (702.78b).
   */
  readonly conspire: boolean;
  /** Declarative resolution effect, or `null`. */
  readonly effect: EffectSpec | null;
  /** Imperative resolution script (takes precedence over `effect`), or `null`. */
  readonly resolve: SpellResolver | null;
  /** Activated abilities, in the order they appear on the card. */
  readonly activated: readonly ActivatedAbility[];
  /** Triggered abilities, in the order they appear on the card. */
  readonly triggered: readonly TriggeredAbility[];
  /** Static abilities (continuous effects). */
  readonly static: readonly StaticAbility[];
  /** While this permanent is on the battlefield, its controller's top library
   * card is public knowledge (rule-text like Oracle of Mul Daya's "play with
   * the top card of your library revealed") — a zone-visibility effect, not
   * a characteristic, so it lives outside the `static` (layers 6/7) vocab. */
  readonly revealsOwnLibraryTop: boolean;
  /** While this permanent is on the battlefield, its controller "may look at
   * the top card of [their] library any time" (Glarb, Calamity's Augur;
   * rule 401.5): the card is shown to them alone — `viewFor` hands it to its
   * owner's view only, where `revealsOwnLibraryTop` shows it to every
   * player. Not while the permanent has lost its abilities. */
  readonly looksAtOwnLibraryTop: boolean;
  /** An Aura whose controller controls the enchanted permanent for as long as
   * it stays attached (Mind Control — rule 613.1b, layer 2). `"monarch"`:
   * the monarch controls it instead (Fealty to the Realm — rule 725), read
   * each time control is recomputed, the effect's timestamp still the Aura's
   * (its ruling); with no monarch, the effect does nothing. */
  readonly controlEnchanted: boolean | "monarch";
  /** "You can't cast this spell unless …" — checked from whatever zone it's
   * cast, the command zone included, from the caster's side: Rakdos, Lord of
   * Riots' "unless an opponent lost life this turn" is `{ kind: "turn-stat",
   * stat: "life-lost", who: "opponent", atLeast: 1 }`. `null` for none. */
  readonly castOnlyIf: StaticCondition | null;
  /** Facts about the board fixed as this spell finishes being cast (rule
   * 601.2i), read as it resolves through the condition `{ kind: "as-cast",
   * fact }` and the amount `{ asCast: fact }`, whatever has changed since —
   * "if you controlled a Mount as you cast this spell" (Steer Clear), "for
   * each modified creature you controlled as you cast this spell" (Lethal
   * Exploit). A spell's only: it's asked once its mana and its costs named up
   * front are paid, and a copy has none (it wasn't cast). */
  readonly asCast: readonly AsCastFact[];
  /** Split second (rule 702.61): as long as this spell is on the stack,
   * players can't cast other spells or activate abilities that aren't mana
   * abilities. Triggered abilities still trigger. A condition is "**if**
   * [it holds], this spell has split second" — Molten Disaster's "if this
   * spell was kicked" (`{ kind: "self-kicked" }`) — read from the spell's
   * side whenever split second is asked, as `cantBeCountered`'s is. */
  readonly splitSecond: boolean | StaticCondition;
  /** This permanent may enter as a copy of another permanent its controller
   * chooses (Clone — rule 707.9) — see {@link CopyOnEnter}. `null` for a
   * normal card. */
  readonly copyOnEnter: CopyOnEnter | null;
  /** "As this enters, it becomes your choice of …" — see
   * {@link BecomesOnEnter}. `null` for a normal card. */
  readonly becomesOnEnter: BecomesOnEnter | null;
  /** "As this enters, you may exchange its text box and another creature's"
   * (Deadpool, Trading Card — rule 612.5, a layer-3 text-changing effect):
   * what it may exchange with, a permanent already on the battlefield
   * matching this from its controller's side, never itself. Each then has
   * the other's rules text as it was — every ability, keyword and static —
   * for as long as it stays on the battlefield (`GameObject.textFrom`).
   * `null` for a normal card. */
  readonly exchangeTextOnEnter: CardFilter | null;
  /**
   * "If this would be put into a graveyard from anywhere, reveal it and
   * shuffle it into its owner's library instead" (Blightsteel Colossus,
   * Nexus of Fate, Progenitus) — the card's own replacement effect, from
   * every zone: a death, a discard, a mill, a countered or resolved spell.
   * Not while it's a permanent that has lost its abilities. Beside another
   * replacement (Rest in Peace), the order its owner would pick: this one
   * (rule 616.1). A commander shuffled this way is still offered the
   * command zone (903.9b).
   */
  readonly shufflesIntoLibraryInstead: boolean;
  /**
   * Devour N (rule 702.82): "As this object enters, you may sacrifice any
   * number of creatures. This permanent enters with N +1/+1 counters on it
   * for each creature sacrificed this way." `filter` is what may be devoured
   * — `{ type: "creature" }`, or "devour land 3" / "devour Food 3"'s quality
   * (702.82b), read from its controller's side; `multiplier` is N, or
   * `"devoured"` for "Devour X, where X is the number of creatures devoured
   * this way" (Thromok the Insatiable: n devoured, n×n counters). Asked as
   * it's about to enter (rule 614.12) and sacrificed then, before it's on the
   * battlefield. `null` for none.
   */
  readonly devour: { readonly multiplier: DevourMultiplier; readonly filter: CardFilter } | null;
  /**
   * "As this creature enters, sacrifice any number of untapped Forests"
   * (Wood Elemental) — not devour, but asked and sacrificed as devour is
   * (rule 614.12: before it's on the battlefield, however it enters; any
   * number is none too). What it sacrificed is kept as `enteredDevoured`,
   * read by the `"sacrificed-as-entered"` count of a `setBasePtFromCount`
   * CDA. Absent for none (a rare field).
   */
  readonly sacrificeOnEnter?: SacrificeOnEnter;
  /**
   * Amplify N (rule 702.38a): "As this object enters, reveal any number of
   * cards from your hand that share a creature type with it. This permanent
   * enters with N +1/+1 counters on it for each card revealed this way. You
   * can't reveal this card or any other cards that are entering the
   * battlefield at the same time as this card." N, or `null` for none. Asked
   * as it's about to enter (rule 614.12), of the player it enters under.
   */
  readonly amplify: number | null;
  /**
   * Tribute N (rule 702.104a): "As this creature enters, choose an opponent.
   * That player may put an additional N +1/+1 counters on it as it enters."
   * Asked as it's about to enter (rule 614.12): its controller picks the
   * opponent, who answers; "if tribute wasn't paid" is the `tribute-not-paid`
   * condition. `null` for none.
   */
  readonly tribute: number | null;
  /** "As this enters, choose a creature type" (Urza's Incubator — needed-cards
   * P14). The permanent's `chosenCreatureType` is set once its controller
   * answers; a `costModification.matchesChosenCreatureType` reads it back. */
  readonly chooseCreatureTypeOnEnter: boolean;
  /** With `chooseCreatureTypeOnEnter`: only these types are offered, "As this
   * land enters, choose Elemental, Elf, Faerie, Giant, Goblin, Kithkin, Merfolk,
   * or Treefolk" (Eclipsed Realms). `null` for every creature type. */
  readonly chooseCreatureTypeMenu: readonly string[] | null;
  /** "Spend only mana produced by creatures to cast this spell" (Myr Superion),
   * "… by basic lands" (Imperiosaur): every unit that pays for casting this,
   * floating mana too, was made by a source matching this as it made it
   * (`ManaOrigin`). `null` for no such limit. */
  readonly spendOnlyManaFrom: ManaFromSpec | null;
  /**
   * "As this enters, choose a card name" (rule 201.4, asked as it's about to
   * enter — 614.12): Pithing Needle, Meddling Mage, Runed Halo. The answer is
   * the permanent's `chosenNames[0]`, which a `chosenName` filter reads in
   * its statics and triggers ("sources with the chosen name", "spells with
   * the chosen name"). `filter` limits the names ("a nonland card name");
   * `aim` is what it's for (`CardNameAim`). Before naming:
   *
   * - `look: "opponent-hand"` — "look at an opponent's hand, then choose"
   *   (Sorcerous Spyglass, Anointed Peacekeeper): the opponent is chosen
   *   first among two or more, and their hand is seen by the chooser alone.
   * - `reveal: "each-opponent-hand"` — "each opponent reveals their hand.
   *   You choose the name of a nonland card revealed this way" (Alhammarret,
   *   High Arbiter): only those names may be chosen, and with none, nothing
   *   is.
   *
   * `null` for none.
   */
  readonly chooseCardNameOnEnter: CardNameOnEnter | null;
  /**
   * "As this permanent enters, choose …" (rule 614.1c) — Heraldic Banner
   * ("choose a color"), Frontier Siege ("choose Khans or Dragons"). The
   * answer lands on `GameObject.chosenOnEnter`, which the card's own statics,
   * mana abilities and trigger conditions then read.
   */
  readonly chooseOnEnter: readonly string[] | null;
  /**
   * "As this permanent enters, **look at an opponent's hand, then** choose …"
   * (Arachne, Psionic Weaver), before its `chooseOnEnter`: the opponent is
   * chosen first among two or more (`chooseCardNameOnEnter`'s `look` asks the
   * same way), and the hand is shown to the chooser alone, beside the options
   * (`looked` on the `choose-creature-type`). `null` for none.
   */
  readonly chooseOnEnterLook: "opponent-hand" | null;
  /**
   * "As this creature enters, **choose a number**" with nothing bounding it
   * (Sanctum Prelate): any number, 0 or more (rules 107.1b-c), asked as a
   * `choose-number` decision rather than a menu, and kept as
   * `GameObject.chosenOnEnter` the way `chooseOnEnter`'s answer is — read back
   * by the `{ chosenNumber: true }` amount. A bounded choice ("between 1 and
   * 10", Talion) is a `chooseOnEnter` menu.
   */
  readonly chooseNumberOnEnter?: true;
  /**
   * "As this permanent enters, choose a player" (rule 614.1c — Saskia the
   * Unyielding, Stuffy Doll) or "choose an opponent" (Black Vise, Cursed
   * Rack): asked of its controller among the players still in the game —
   * opponents first, in turn order from the next — and kept as
   * `GameObject.chosenPlayer`, which a `"chosen-player"` scope, trigger
   * subject (`who: "chosen-player"`) or `maxHandSize` reads. With one player
   * to choose nobody is asked; with none, nobody is chosen. `null` for none.
   */
  readonly choosePlayerOnEnter: "player" | "opponent" | null;
  /**
   * "As this creature enters, **secretly** choose an opponent" (Guardian
   * Archon, Emissary of Grudges), with `choosePlayerOnEnter`: the player is
   * kept hidden as `GameObject.secretChoice` until a `revealChosen` cost shows
   * it, and asked without the answer reaching the log.
   */
  readonly secretChoiceOnEnter?: true;
  /**
   * "As this creature enters, choose **two** players" (Sower of Discord),
   * with `choosePlayerOnEnter: "player"`: after the first, a second,
   * different player (its ruling — its controller may be either), kept as
   * `GameObject.otherChosenPlayer`. Read by the `"chosen-players"` damage
   * recipient and the `"other-chosen-player"` scope.
   */
  readonly chooseTwoPlayersOnEnter?: true;
  /**
   * "As this artifact enters, choose **two** colors" (Tablet of the Guilds,
   * Seal of the Guildpact), with `chooseOnEnter` over the options: that many
   * different options, one after another, each later one from those not yet
   * chosen (the rulings: two different colours). The first is
   * `GameObject.chosenOnEnter`, the rest `chosenOnEnterAlso`; `ofChosenColor`
   * matches any of them, and `colorsOf`'s `chosen` counts them. Absent for
   * one.
   */
  readonly chooseOnEnterCount?: number;
  /**
   * "As this creature enters, **an opponent** chooses a creature type"
   * (Callous Oppressor), with `chooseCreatureTypeOnEnter` or a
   * `chooseOnEnter` menu: the choice is that opponent's, made as it is about
   * to enter (rule 614.12) and kept on it as its own would be. Which opponent
   * is its controller's pick, asked first among two or more (as an "an
   * opponent chooses" of a resolving effect is — Guided Passage's ruling).
   * Absent for its controller's own choice.
   *
   * `"each-player"`: "As this creature enters, **each player** chooses war or
   * peace" (Archangel of Strife), with a `chooseOnEnter` menu: every player
   * still in the game chooses, the active player first and then the others in
   * turn order (rule 101.4), each answer kept as `GameObject.chosenOnEnterBy`
   * (none as `chosenOnEnter`) and read by `CardFilter.controllerChoseOnEnter`.
   */
  readonly chooseOnEnterBy?: "an-opponent" | "each-player";
  /**
   * "As this creature enters, choose 2, 3, or 4 **at random**" (Haktos the
   * Unscarred), with `chooseOnEnter` over the options: nobody is asked — one
   * is drawn from the game's seeded randomness, each equally likely, and
   * announced as a `chosen-at-random` event — before it enters, so it is never
   * on the battlefield without the choice (the ruling). Absent for a choice.
   */
  readonly chooseOnEnterAtRandom?: true;
  /**
   * "As it enters, choose a card type **shared among two exiled cards used to
   * craft it**" (Apex Observatory), with `chooseOnEnter: CARD_TYPE_CHOICES`:
   * only the options that two or more of the cards exiled with it share are
   * offered — the cards in exile linked to it in the stint it enters from
   * (rule 607.2a; craft's materials, 702.167c, which `craft-return` carries on
   * to the permanent it becomes). With none (a token was a material, so it
   * isn't in exile — the ruling), nothing is asked and nothing is chosen.
   */
  readonly chooseOnEnterSharedByExiled?: true;
  /**
   * "This enters **under the control of an opponent of your choice**" (Xantcha,
   * Sleeper Agent; Captive Audience), with `choosePlayerOnEnter: "opponent"`: a
   * replacement (rule 614.1d), so no player gets to act while it's yours. Asked
   * as it's about to enter (614.12), of the player it would otherwise enter
   * under, and it enters under the one chosen: their default control (rule
   * 110.2), so every trigger of the entry sees them as its controller, and it's
   * exiled if they leave the game (800.4a). With nobody to choose, it enters
   * as usual.
   */
  readonly entersUnderChosenPlayer?: true;
  /**
   * "As this enters, choose another creature you control" (rule 614.1c —
   * Tyrannical Pitlord, Dauntless Bodyguard): asked of its controller among
   * the permanents matching the filter — not targeted — and kept as
   * `GameObject.chosenPermanent` for "the chosen creature" (rule 607.2d),
   * which the `"chosen"` {@link ObjectRef} and a static's `{ scope:
   * "chosen" }` read. With nothing to choose, nothing is. See
   * {@link PermanentOnEnter} for its `attach` and `counter`. `null` for none.
   */
  readonly choosePermanentOnEnter: PermanentOnEnter | null;
  /** Starting loyalty for a planeswalker (rule 306.5b — it enters with this
   * many loyalty counters). `null` for a non-planeswalker. `defineCard`
   * synthesizes the enters-with-counters replacement from this. */
  readonly loyalty: number | null;
  /** A battle's printed defense (rule 310.4): it enters with this many
   * defense counters (310.4b), and its defense on the battlefield is how many
   * it has (310.4c). `defineCard` synthesizes the enters-with-counters
   * replacement from this. `null` for a non-battle. */
  readonly defense: number | null;
  /**
   * Mayhem (rule 702.187) — while its owner discarded it this turn
   * (`GameObject.discardedOnTurn`), it may be cast from their graveyard for
   * `cost` rather than its mana cost (an alternative cost, 702.187b), timing
   * rules and all; with no `cost`, played from there (702.187c — a land is
   * a land play). `null` for a card without mayhem.
   */
  readonly mayhem: { readonly cost?: string } | null;
  /**
   * Rebound (rule 702.88) — an instant or sorcery cast from its owner's hand
   * is exiled as it resolves instead of going to the graveyard, and at the
   * beginning of its controller's next upkeep they may cast it from exile
   * without paying its mana cost. Not as it's countered or doesn't resolve,
   * and never for a copy (not cast from a hand).
   */
  readonly rebound: boolean;
  /**
   * Cipher (rule 702.99) — an instant or sorcery represented by a card: as
   * the last step of its resolution its controller may exile it encoded on a
   * creature they control, which then has "Whenever this creature deals
   * combat damage to a player, you may copy the encoded card and you may cast
   * the copy without paying its mana cost" for as long as the card stays
   * exiled and the creature on the battlefield (702.99c). Never for a copy.
   */
  readonly cipher: boolean;
  /**
   * Aftermath (rule 702.127a), on one half of a split card (`split`, the
   * half's own definition): that half may be cast from its owner's graveyard
   * (`via: "aftermath"`), can't be cast from any other zone, and a spell cast
   * from a graveyard is exiled whenever it would leave the stack. For its
   * mana cost — no alternative cost.
   */
  readonly aftermath: boolean;
  /**
   * Fuse (rule 702.102), on a split card's whole (face 0, `split`): cast from
   * its owner's hand, the card may be cast as both halves at once — a fused
   * split spell with the whole card's characteristics (702.102b), for both
   * halves' mana costs (702.102c). The whole's `targets` are the left half's
   * then the right half's, and its `effect` follows the left half's
   * instructions then the right's (702.102d), each reading its own target
   * slots. Each half is still cast on its own as well (rule 709.3).
   */
  readonly fuse: boolean;
  /**
   * Sneak (rule 702.190) — "any time you could cast an instant during your
   * declare blockers step, you may cast this spell by paying `cost` and
   * returning an unblocked creature you control to its owner's hand rather
   * than paying its mana cost" (an alternative cost, from the hand or — a
   * commander — the command zone). A permanent spell cast this way enters
   * tapped and attacking what that creature was attacking (702.190b). `null`
   * for none.
   */
  readonly sneak: { readonly cost: string } | null;
  /**
   * Web-slinging (rule 702.188a) — "you may cast this spell by paying `cost`
   * and returning a tapped creature you control to its owner's hand rather
   * than paying its mana cost": an alternative cost (601.2b, 601.2f–h), from
   * the hand or — a commander — the command zone, under every normal timing
   * rule. Offered once per tapped creature the caster controls
   * (`LegalAction.webSlingingReturn`); a creature tapped for mana floats it
   * first, then is returned (the ruling). The spell's `castVia` is
   * `"web-slinging"` ("if it was cast using web-slinging"), and the returned
   * creature's last-known mana value rides on it
   * (`GameObject.webSlingingManaValue` — `counters.amount:
   * "web-slinging-mana-value"`). `null` for none.
   */
  readonly webSlinging: { readonly cost: string } | null;
  /**
   * Emerge (rule 702.119a) — "you may cast this spell by paying `cost` and
   * sacrificing a creature rather than paying its mana cost", its total cost
   * then reduced by an amount of generic mana equal to the sacrificed
   * creature's mana value (601.2f, after any increase). An alternative cost
   * (118.9a), from the hand or — a commander — the command zone, under every
   * normal timing rule. Offered once per creature the caster could sacrifice
   * (`LegalAction.emergeSacrifice`), each priced with that creature's mana
   * value off, and echoed back as the cast's `sacrifice`: the creature is
   * chosen as the cost is chosen (702.119c) and sacrificed as it's paid,
   * after it has tapped for mana where it can (601.2g). `from` is "Emerge
   * from [quality]" (702.119b): a permanent matching it rather than a
   * creature. The spell's `castVia` is `"emerge"`. `null` for none.
   */
  /** Replicate (rule 702.56a): "as an additional cost to cast this spell, you
   * may pay [cost] any number of times", and "when you cast this spell, if a
   * replicate cost was paid for it, copy it for each time its replicate cost
   * was paid". A cost that isn't only mana goes in `also` (Exterminate!'s
   * "tap an untapped Dalek you control", `cost: ""`), paid each time over. */
  readonly replicate: { readonly cost: string; readonly also?: KickerAlsoCost } | null;
  readonly emerge: { readonly cost: string; readonly from?: CardFilter } | null;
  /** Flashback (rule 702.34) — this instant/sorcery may be cast from its
   * owner's graveyard for `cost` instead of its mana cost; a spell so cast is
   * exiled instead of going anywhere else from the stack. `null` for a card
   * without flashback. */
  readonly flashback: {
    readonly cost: string;
    /** Life paid alongside the mana — Deep Analysis's "Flashback—{1}{U}, Pay
     * 3 life". Part of the cost, so it's paid as the spell is cast and stands
     * even if the spell is countered. */
    readonly payLife?: number;
    /** Permanents sacrificed as (or with) the flashback cost — Dread
     * Return's "Flashback—Sacrifice three creatures", whose `cost` is `""`.
     * Chosen as the cost is paid, as `additionalCost.sacrificeCount`'s are.
     * `count: "x"` is Firecat Blitz's "Flashback—{R}{R}, Sacrifice X Mountains":
     * an X announced for this cast though the flashback's mana has none,
     * which the spell then reads (rules 107.3a, 601.2b). */
    readonly sacrifice?: { readonly filter: CardFilter; readonly count: number | "x" };
    /** Beholding as part of the flashback cost — Kindle the Inner Flame's
     * "Flashback—{1}{R}, Behold three Elementals" (rule 701.4a). Castable
     * that way only with as many to behold; which ones is chosen as the cost
     * is paid, as `additionalCost.behold`'s are. */
    readonly behold?: BeholdSpec;
    /** Cards discarded as part of the cost, chosen as it's paid: "Flashback—
     * {1}{U/R}{U/R}, Discard a card" (Twinned Vision). `"x"` is Conflagrate's
     * "Flashback—{R}{R}, Discard X cards", an X announced for this cast though
     * the flashback's mana has none, which the spell then reads (rules 107.3a,
     * 601.2b). With `keyword: "jump-start"` it's **jump-start** (rule 702.133a —
     * Radical Idea): "cast this card from your graveyard by discarding a card in
     * addition to paying its other costs", so `cost` is the card's own mana
     * cost and `discard` 1; exiled as it leaves the stack, like flashback. */
    readonly discard?: number | "x";
    /** Permanents the caster controls returned to their owner's hand as part
     * of the cost, chosen as it's paid (601.2h), as `additionalCost.also`'s
     * `returnToHand` are. With `keyword: "beam-me-up"` it's Star Trek's
     * **Beam me up** — "you may cast this card from your graveyard for [cost]
     * if you also return a creature you control to its owner's hand. Then
     * exile this spell." (Adversary by Algorithm): `cost` the beam-me-up
     * cost, `returnToHand` one creature; exiled as it leaves the stack, like
     * flashback. */
    readonly returnToHand?: { readonly filter: CardFilter; readonly count: number };
    /** `"jump-start"`, `"beam-me-up"`: the keyword this graveyard cast is
     * printed as, for its label. */
    readonly keyword?: "jump-start" | "beam-me-up";
    /** "As long as [this holds] and this card is in your graveyard, it has
     * flashback" (Viral Spawning's corrupted): the card has the flashback
     * only while the condition holds, read live from the card's side — cast
     * with it only then (`Game.flashbacksOf`), and "a card with flashback"
     * only then and only in its owner's graveyard (`hasKeyword`). */
    readonly if?: StaticCondition;
    /** Untapped creatures tapped as part of the cost, chosen with the cast (its
     * offer's `tapCost`), as an alternative cost's `tapCreatures` are:
     * "Flashback—Tap three untapped white creatures you control" (Battle
     * Screech), summoning-sick ones too (rule 302.6 asks only of {T} costs). */
    readonly tapCreatures?: { readonly count: number; readonly filter: CardFilter };
    /** Cards exiled from the caster's graveyard as part of the cost, chosen as
     * it's paid (rule 601.2h) and never the spell itself, as
     * `additionalCost.exileFromGraveyard`'s are — but only on this cast, not
     * one from hand. `"x"` is Summons of Saruman's "Flashback—{3}{U}{R}, Exile
     * X cards from your graveyard": an X announced for this cast though the
     * flashback's mana has none, which the spell then reads (rules 107.3a,
     * 601.2b), at most the other matching cards there (rule 118.3). */
    readonly exileFromGraveyard?: { readonly count: number | "x"; readonly filter?: CardFilter };
    /** Any other part of the flashback cost, paid with it on that cast alone
     * as an additional cost's `also` is (601.2h) — Light Up the Night's
     * "Flashback—{3}{R}, Remove X loyalty counters from among planeswalkers
     * you control" (`do` a `remove-counters` of `count: "x"`, `among`): an X
     * announced for this cast though the flashback's mana has none, which the
     * spell then reads (rules 107.3a, 601.2b), at most what the act could pay. */
    readonly also?: KickerAlsoCost;
    /** "If you cast this spell this way, X can't be 0" (Light Up the Night):
     * the least X announced on a flashback cast (rule 601.2b). */
    readonly minX?: number;
  } | null;
  /** Harmonize (rule 702.180a) — this card may be cast from its owner's
   * graveyard for `cost`, tapping up to one untapped creature they control,
   * whose power comes off the total cost's generic mana; a spell so cast is
   * exiled instead of going anywhere else from the stack. Each creature it
   * could tap is its own cast variant (`harmonizeTap`), chosen as the cost is
   * (702.180b). `null` for a card without harmonize. */
  readonly harmonize: { readonly cost: string } | null;
  /** Retrace (rule 702.81a) — this card may be cast from its owner's
   * graveyard by discarding a land card as an additional cost, besides its
   * other costs (its mana cost, kicker and the rest). Unlike flashback the
   * spell isn't exiled: it goes back to the graveyard, to be cast again.
   * The cast's `castVia` is `"retrace"`. */
  readonly retrace: boolean;
  /** Madness (rule 702.35a) — "If a player would discard this card, that
   * player discards it, but exiles it instead of putting it into their
   * graveyard", and "When this card is exiled this way, its owner may cast it
   * by paying [cost] rather than paying its mana cost. If that player
   * doesn't, they put this card into their graveyard." `cost` is the madness
   * cost; `also` its part that isn't mana ("Madness—{2}{B}, Pay 8 life":
   * Shadowgrange Archfiend), paid with it as the spell is cast (601.2h). `null`
   * for a card without madness. */
  readonly madness: { readonly cost: string; readonly also?: KickerAlsoCost } | null;
  /** "If a spell or ability an opponent controls causes you to discard this
   * card, put it onto the battlefield [with two +1/+1 counters on it] instead
   * of putting it into your graveyard" (Obstinate Baloth, Dodecapod): a
   * replacement that works from the hand (rule 113.6), whoever chose the card
   * (the ruling). It's still discarded: "whenever you discard a card" sees it,
   * and "the discarded card" is the permanent (the rulings). The owner's choice
   * between this and a replacement of a card going to their graveyard
   * (rule 616.1 — Leyline of the Void) isn't asked: this one is taken. `null`
   * for a card without it. */
  readonly discardedByOpponentEnters: { readonly withCounters?: { readonly kind: string; readonly amount: number } } | null;
  /** Miracle (rule 702.94a) — "You may reveal this card from your hand as
   * you draw it if it's the first card you've drawn this turn. When you
   * reveal this card this way, you may cast it by paying [cost] rather than
   * its mana cost." `cost` is the miracle cost; `Game` queues the trigger as
   * the card is drawn (`cards/miracle.ts`). `null` for a card without it. */
  readonly miracle: { readonly cost: string } | null;
  /**
   * "You may cast this card from your graveyard [as long as …]", "… or from
   * exile": the card's own permission, which functions from there (rule
   * 113.6f), for its owner. See {@link SelfPlay}: `if` is read as it's cast and
   * never again (Gravecrawler's ruling).
   */
  readonly mayPlaySelf?: SelfPlay;
  /** "While you're searching your library, you may cast this card from your
   * library" (Panglacial Wurm — rule 601.3): offered, as a `cast-now`, at the
   * start of each search of its owner's own library, at its normal cost and
   * ignoring timing, the search going on afterwards. */
  readonly castWhileSearchingLibrary?: true;
  /** More Than Meets the Eye (rule 702.162a): "you may cast this card
   * converted by paying `cost` rather than its mana cost" — an alternative
   * cost (`via: "more-than-meets-the-eye"`) that puts the card on the stack
   * with its back face up (712.11a), so it enters converted. On a
   * transforming double-faced card's faces (read off its front). From the
   * hand, or a commander from the command zone, as the other alternative
   * costs that cast from a hand are offered. */
  readonly moreThanMeetsTheEye?: { readonly cost: string };
  /** "This spell can't be copied" (See Double, Choreographed Sparks): an
   * effect that would copy it on the stack (rule 707.10 — Twincast, storm,
   * replicate, a copy of its own) makes nothing; it's still a legal target
   * for one. An ability's is `ActivatedAbility.cantBeCopied`. */
  readonly cantBeCopied?: true;
  /** Compleated (rule 702.150a): it enters with two fewer loyalty counters for
   * each Phyrexian mana symbol its caster paid life for (Nahiri, the
   * Unforgiving). A replacement of how many it enters with, ordered among the
   * others by its controller (616.1 — `Game.counterStepsOn`). */
  readonly compleated?: true;
  /** "~ is all colors. This ability doesn't affect its color identity"
   * (Fallaji Wayfarer): `colors` holds what its characteristic-defining
   * ability says (rule 604.3, in every zone, like Transguild Courier's), and
   * `colorIdentityOf` leaves them out — an exception the card itself makes to
   * rule 903.4, so only its mana symbols count. */
  readonly colorsOutsideIdentity?: true;
  /** "If ~ is your commander, choose a color before the game begins. ~ is
   * the chosen color." (Clara Oswald, The Prismatic Piper): the colour is
   * chosen during deck construction and revealed as the commander goes into
   * the command zone (rules 903.4b, 103.2c) — `DeckList.commanderColors` —
   * it's part of the commander's colour identity, and the commander is that
   * colour in every zone for the whole game (a characteristic-defining
   * ability, 604.3, linked to the choice, 607.2p). The card in the 99, or a
   * copy of it, has no choice and stays its printed colours. */
  readonly chooseColorAsCommander?: true;
  /** "You can't spend mana to cast this spell" (Hogaak, Arisen Necropolis):
   * its total cost (rule 601.2f) is paid by what its convoke and delve pay
   * (702.51a, 702.66a) or not at all — whatever they leave can't be paid
   * (601.2h), so the cast is refused. Cast without paying its mana cost,
   * there's nothing to pay. */
  readonly cantSpendManaToCast?: true;
  /** "You may discard this card any time you could cast an instant"
   * (Circling Vultures): a special action (rule 116.2e) its owner may take
   * any time they have priority with it in their hand — no stack, priority
   * kept (116.3) — the `discard-at-will` action. A discard like any other
   * (madness, "whenever you discard"). */
  readonly discardAnyTime?: true;
  /** An Attraction card's printings (rule 717.1): each lights a different set
   * of the numbers 1-6 ("Note that multiple Attraction cards with the same
   * English name may have different numbers lit up"), by collector number.
   * A deck's entry picks one (`DeckList.attractions`), the first by default;
   * the card object keeps its own (`GameObject.lights`). Set exactly on the
   * cards with an Astrotorium back, which is what makes one go to its owner's
   * junkyard (717.6). */
  readonly attractionLights?: readonly AttractionPrinting[];
  /** Foretell (rule 702.143 — ROADMAP Phase 6b) — during your turn you may pay
   * `{2}` to exile this card from your hand face-down; on a later turn you may
   * cast it from exile for `cost`. `null` for a card without foretell. */
  readonly foretell: { readonly cost: string } | null;
  /** Plot (rule 702.170a) — any time you have priority during your main
   * phase while the stack is empty, you may pay `cost` and exile this card
   * from your hand, a special action (116.2k). It becomes plotted
   * (`GameObject.plottedOnTurn`): on a later turn its owner may cast it from
   * exile without paying its mana cost, as a sorcery (702.170d — the
   * `"plot"` cast). `null` for a card without plot. */
  readonly plot: { readonly cost: string } | null;
  /**
   * Warp (rule 702.185 — Starfield Vocalist): "You may cast this card from
   * your hand for its warp cost. Exile this [permanent] at the beginning of
   * the next end step, then you may cast it from exile on a later turn." An
   * alternative cost, offered as its own `cast-spell` (`via: "warp"`); the
   * exile is a delayed triggered ability made as the permanent enters, and
   * the exiled card's owner may cast it for its mana cost after that turn
   * has ended, for as long as it stays exiled. `null` for none.
   */
  readonly warp: {
    readonly cost: string;
    /** Life paid alongside the mana — Timeline Culler's "Warp—{B}, Pay 2
     * life". Part of the warp cost (rule 601.2h), so it's paid as the spell
     * is cast, stands if the spell is countered, and can't be paid by a
     * player who can't pay life (rule 119.4). */
    readonly payLife?: number;
    /** "You may cast this card from your graveyard using its warp ability"
     * (Timeline Culler): its owner may also cast it from their graveyard for
     * the warp cost — a graveyard cast in every way (a spell cast from a
     * graveyard, stopped by what stops those), and exiled at the next end
     * step like any warped permanent. */
    readonly fromGraveyard?: true;
  } | null;
  /**
   * Blitz (rule 702.152a — Star Athlete): "You may cast this card by paying
   * [cost] rather than its mana cost"; a permanent cast that way has haste
   * and "When this permanent is put into a graveyard from the battlefield,
   * draw a card", and is sacrificed at the beginning of the next end step (a
   * delayed trigger). An alternative cost from the hand, offered as its own
   * `cast-spell` (`via: "blitz"`). A copy of it gets none of that (the
   * rulings). `null` for none.
   */
  readonly blitz: {
    readonly cost: string;
    /** The blitz cost's part that isn't mana — "Blitz—{2}{R}{R}, Discard a
     * card" (Sabin, Master Monk), "Blitz—{2}{B}{B}, Pay 2 life" (Tenacious
     * Underdog): paid with the mana as the spell is cast (rule 601.2h), as a
     * kicker's `also` is, and gating the cast as the mana does (119.4). */
    readonly also?: KickerAlsoCost;
    /** "You may cast this card from your graveyard using its blitz ability"
     * (Sabin, Tenacious Underdog): its owner may also cast it from their
     * graveyard for its blitz cost — a spell cast from a graveyard in every
     * way, stopped by what stops those. */
    readonly fromGraveyard?: true;
  } | null;
  /**
   * Dash (rule 702.109a — Ragavan, Nimble Pilferer): "You may cast this card
   * by paying [cost] rather than its mana cost"; a permanent cast that way has
   * haste for as long as it stays this permanent, and is returned to its
   * owner's hand at the beginning of the next end step (a delayed trigger). An
   * alternative cost from the hand, or a commander from the command zone,
   * offered as its own `cast-spell` (`via: "dash"`). A copy of it gets none
   * of that. `null` for none.
   */
  readonly dash: { readonly cost: string } | null;
  /**
   * Impending (rule 702.176a — Overlord of the Mistmoors: "Impending 4—
   * {2}{W}{W}"): "You may choose to pay [cost] rather than pay this spell's
   * mana cost" and "If you chose to pay this permanent's impending cost, it
   * enters with N time counters on it" — offered as its own `cast-spell`
   * (`via: "impending"`) from the hand, the counters put on as it enters,
   * before anything sees it arrive. Its other two abilities — "as long as
   * … it has a time counter on it, it's not a creature" and the end step's
   * counter removal — are the card's own, `impendingAbilities()` in
   * helpers.ts, on the `impending` condition. `null` for none.
   */
  readonly impending: { readonly count: number; readonly cost: string } | null;
  /**
   * Freerunning (rule 702.173a — Eagle Vision: "Freerunning {1}{U}"): "You
   * may pay [cost] rather than pay this spell's mana cost if a player was
   * dealt combat damage this turn by a creature that, at the time it dealt
   * that damage, was an Assassin creature or a commander under your
   * control." An alternative cost, offered as its own `cast-spell`
   * (`via: "freerunning"`) from the hand once that has happened this turn
   * (`TurnHistory.freerunning`). "If this spell's freerunning cost was paid"
   * is a `source` condition on `{ castVia: "freerunning" }`. `null` for none.
   *
   * `also` is the cost's part that isn't mana, as blitz's: "Freerunning—
   * Return a blue creature you control to its owner's hand" (Escape
   * Detection) is `cost: "{0}"` with `also: { text, returnToHand }` — paid
   * as the spell is cast (601.2h), which ones chosen once it's on the stack,
   * and offered only while it can be paid. A granted freerunning is its mana
   * alone.
   */
  readonly freerunning: { readonly cost: string; readonly also?: KickerAlsoCost } | null;
  /**
   * Evoke (rule 702.74 — Mulldrifter): "You may cast this spell by paying
   * [cost] rather than paying its mana cost" and "When this permanent
   * enters, if its evoke cost was paid, its controller sacrifices it." An
   * alternative cost, offered as the cast's `evoke` variant wherever the
   * card may be cast for its mana cost; the sacrifice trigger is given to
   * the permanent as it enters. `null` for none.
   *
   * `exileFromHand` is the Incarnations' "Evoke—Exile a white card from
   * your hand" (Solitude, Endurance): the evoke cost is that exile, with
   * `cost` `""` — the card exiled chosen once the spell is on the stack
   * (rule 601.2h), and the evoke offered only with another such card in
   * hand.
   */
  readonly evoke: {
    readonly cost: string;
    readonly exileFromHand?: { readonly filter: CardFilter; readonly count?: number; readonly text: string };
  } | null;
  /**
   * Prototype (rule 718 — Combat Thresher: "Prototype {2}{W} — 1/1"): it may
   * be cast with this mana cost and power/toughness instead, and the colors
   * of that cost. Not an alternative cost — offered as its own `cast-spell`
   * variant (`prototype: true`), combinable with one. The spell and the
   * permanent it becomes have those characteristics as copiable values; on
   * any other move it's back to normal. `null` for none.
   */
  readonly prototype: {
    readonly cost: string;
    readonly power: number;
    readonly toughness: number;
  } | null;
  /**
   * Morph, megamorph or disguise (rules 702.37, 702.168): the card may be
   * cast face down as a 2/2 creature spell with no name, text, subtypes or
   * mana cost for {3} (the `cast-spell` variant with `via: "face-down"`),
   * and the face-down permanent turned face up any time its controller has
   * priority for `cost` (the `turn-face-up` special action). Disguise's
   * face-down 2/2 has ward {2} (702.168a); megamorph puts a +1/+1 counter on
   * it as it's turned face up for its megamorph cost (702.37b). A morph
   * cost that isn't mana, or isn't only mana ("Morph—Sacrifice another
   * creature"), is `also` beside it — see {@link MorphCost}. `null` for none.
   */
  readonly morph: MorphCost | null;
  /**
   * "As this creature is turned face up, put N +1/+1 counters on it" (Hooded
   * Hydra): a replacement on turning it face up (rule 708.8 — it doesn't
   * enter), however it's turned. `effect` is anything else it says happens
   * as it's turned face up, done by its controller before anyone can act and
   * with nothing targeted (Gift of Doom's "you may attach it to a creature":
   * an `attach` to a host chosen `among`). Absent for none. `counters` may
   * be a count, read from its controller's side as it's turned face up:
   * "as this creature enters or is turned face up, put X +1/+1 counters on
   * it, where X is the number of other creatures you control" (Crowd-Control
   * Warden: `{ countOf: { type: "creature", controlledBy: "you" },
   * excludeSelf: true }`, beside an `enters-battlefield` replacement for the
   * entering half).
   */
  readonly asTurnedFaceUp?: { readonly counters: EffectAmount } | { readonly effect: EffectSpec };
  /**
   * "**As this Equipment becomes attached** to a creature, choose a creature
   * card name and a creature type" (Psychic Paper): a static ability that
   * does `effect` as the permanent becomes attached to something, however it
   * does — equipped, attached by an effect, entering attached — done by its
   * controller with this permanent as the effect's source (so a `remember`
   * keeps the answer on it), before anyone gets priority and before the
   * state-based actions are next checked, as an "as this is turned face up"
   * is (rule 614.1e). Absent for none.
   */
  readonly asBecomesAttached?: { readonly effect: EffectSpec };
  /** Escape (rule 702.139 — ROADMAP Phase 6b) — cast from your graveyard for
   * `cost` plus exiling `exileCount` other cards from your graveyard as an
   * additional cost. Unlike flashback the spell resolves normally (it can be
   * escaped again). `null` for a card without escape.
   *
   * `counters` is the "this creature escapes with N +1/+1 counters on it"
   * rider (Underworld Rage-Hound, Uro): put on only when the permanent
   * actually arrives via escape, so a copy cast from hand gets nothing. */
  readonly escape: {
    readonly cost: string;
    readonly exileCount: number;
    /** "Exile any number of other cards from your graveyard **with four or
     * more card types among them**" (Nethergoyf): in place of a count
     * (`exileCount: 0`), as many cards as the caster likes whose card types,
     * each counted once (rule 205.2a), number this many or more. Castable
     * only while the other cards in the graveyard have that many; which,
     * chosen once the spell is on the stack, as the cost is paid (601.2h). */
    readonly exileTypesAmong?: number;
    readonly counters?: { readonly kind: string; readonly amount: number };
    /** "This creature escapes with **your choice of** a +1/+1 counter or a
     * flying counter on it" (Tizerus Charger; rule 702.138c): one of these,
     * chosen as it enters (its ruling), and only if it escaped. */
    readonly counterChoice?: readonly string[];
    /** The cards this escape exiles are linked to the permanent it becomes
     * (rule 607.2a), for the ability it escapes with (rule 702.138d): Skyway
     * Robber's "from among cards exiled with this creature". Only those of the
     * last time it escaped, by this escape and not a granted one (its ruling). */
    readonly exileLinked?: true;
    /** The printed escape cost's other part (rule 702.138a: "[cost]" is any
     * cost): Lunar Hatchling's "Escape—{4}{G}{U}, **Exile a land you
     * control**, Exile five other cards from your graveyard" is a `do` of one
     * `choose-permanents` that exiles it. Paid as the spell is cast, after
     * its mana (601.2h), which ones chosen once it's on the stack, and the
     * escape offered only while it can be paid, as freerunning's `also` is.
     * A granted escape is its mana and graveyard exile alone. */
    readonly also?: KickerAlsoCost;
  } | null;
  /** Suspend (rule 702.62 — ROADMAP Phase 6b) — instead of casting this from
   * your hand you may pay `cost` to exile it with `n` time counters; one comes
   * off at each of your upkeeps, and at zero it's cast for free (with haste if
   * it's a creature). `null` for a card without suspend.
   *
   * `n: "x"` is "Suspend X—{X}{W}{W}. X can't be 0." (Benalish Commander): the
   * player announces X with the action (rule 107.3a), at least 1, pays the
   * cost at that X and exiles the card with X time counters. */
  readonly suspend: { readonly n: number | "x"; readonly cost: string } | null;
  /** Cycling (rule 702.29a) — "`cost`, Discard this card: Draw a card", an
   * activated ability from the hand, any time you could cast an instant: the
   * cost paid and the card discarded as it's activated (a real discard, seen
   * by every `discards` trigger — Archfiend of Ifnir's "whenever you cycle or
   * discard another card"), the draw on the stack (`cyclingAbility`), where a
   * "when you cycle this card" trigger (`this-cycled` — Dismantling Wave)
   * goes on above it and resolves first (the rulings). `null` for a card
   * without cycling. */
  readonly cycling: CyclingAbility | null;
  /** A card's other cycling abilities, each its own (rule 702.29, the player
   * choosing as it's activated): Valley Rannet's "Mountaincycling {2},
   * forestcycling {2}", the mountaincycling being `cycling`. Absent with one. */
  readonly moreCycling?: readonly CyclingAbility[];
  /** Saga chapters (rule 714 — ROADMAP Phase 10). A Saga enters with one lore
   * counter and gains one at the start of its controller's precombat main
   * phase; each `SagaChapter` fires when the lore count reaches any number in
   * its `at`. After the final chapter's ability leaves the stack the Saga is
   * sacrificed (an SBA). `null` for a non-Saga. */
  readonly chapters: readonly SagaChapter[] | null;
  /** Read ahead (rule 702.155): "as this Saga enters, choose a number between
   * one and its final chapter number"; it enters with that many lore counters
   * instead of one (714.3b), and the turn it entered a chapter ability
   * triggers only if the Saga has exactly that chapter's number of lore
   * counters (702.155a) — so the chapters it skipped never trigger. The choice
   * is the card's `chooseOnEnter` ("1" to the final chapter), which
   * `defineCard` fills in. */
  readonly readAhead: boolean;
  /** The faces of a multi-face card (rule 712 — ROADMAP Phase 10a/10b), by
   * name, front face first. Each name is registered under its own
   * `CardDefinition` like any card. A card with `faces` is cast/played by
   * choosing a face (`cast-spell` / `play-land` carry `face`); a transform
   * effect flips `GameObject.face` in place. `null` (or length < 2) for a
   * single-faced card. Every face's own `CardDefinition` should carry the same
   * `faces` list so `registry.get(backName).faces` works too. */
  readonly faces: readonly string[] | null;
  /** "This spell can't be countered." (rule 101.2) — a `counter` effect / a
   * ward "counter it" clause does nothing to this spell. `false` for normal
   * cards. */
  /** A condition is "**if** [it holds], this spell can't be countered" (Spell
   * mastery — Exquisite Firecraft), read from the spell's side at the moment
   * something would counter it. */
  readonly cantBeCountered: boolean | StaticCondition;
  /** "You may cast this spell as though it had flash. If you cast it any time
   * a sorcery couldn't have been cast, the controller of the permanent it
   * becomes sacrifices it at the beginning of the next cleanup step" (the
   * Mirage block: Armor of Thorns, Parapet, Spider Climb). Its own permission
   * to ignore sorcery timing (rule 601.3c); the sacrifice is owed only when
   * that permission is what let it be cast — not when it's cast at sorcery
   * timing, or through another effect's flash (the ruling: Leyline of
   * Anticipation, Vedalken Orrery), which the caster would always choose.
   * The permanent gets a delayed trigger at "next-cleanup" (rule 514.3a).
   * `false` for normal cards. */
  readonly flashThenSacrifice: boolean;
  /** The commander tax is paid in life instead of mana (Liesa, Shroud of
   * Dusk: "Rather than pay {2} for each previous time you've cast this spell
   * from the command zone this game, pay 2 life that many times."). Only a
   * cast from the command zone owes any tax at all, so casting the card from
   * anywhere else costs neither. Life can be paid down to exactly 0 (rule
   * 119.4). `false` for normal cards. */
  readonly commanderTaxAsLife: boolean;
  /** "Exile ~" as a printed clause of a non-permanent spell's own resolution
   * text (Genesis Ultimatum) — it goes to exile instead of the graveyard
   * after resolving, unconditionally. Distinct from flashback/disturb/
   * adventure, which redirect to exile only for a spell cast *that way*; this
   * applies no matter how the spell was cast. `false` for normal cards.
   * needed-cards P19. */
  readonly exileOnResolve: boolean;
  /** "Shuffle ~ into its owner's library" as the last part of the spell's own
   * resolution (White Sun's Zenith). Only on resolving: a *countered* one goes
   * to the graveyard like any other spell, because the shuffle is an
   * instruction the spell never got to carry out. */
  readonly shuffleIntoLibraryOnResolve: boolean;
  /** "Counters remain on ~ as it moves to any zone other than a player's
   * hand or library" (Skullbriar, the Walking Grave). A static ability that
   * functions in every zone, so `moveObject` keeps `counters` across any move
   * except one to a hand or library, including graveyard -> battlefield and
   * command zone -> stack -> battlefield. Everything else rule 400.7 resets
   * still resets. A permanent that has lost its abilities as it leaves the
   * battlefield loses its counters as usual. `false` for normal cards. */
  readonly countersPersistAcrossZones: boolean;
  /** True for a *transforming* double-faced card (rule 712.4 — ROADMAP Phase
   * 10b): it's only ever cast/played as its front face, and turns over in
   * place via a transform effect / a day-night change (werewolves) / an
   * "enters transformed" clause. A modal DFC (`faces` set, `transform` false)
   * is cast by choosing a face and never turns over. Set on both faces. */
  readonly transform: boolean;
  /** "As this permanent transforms into [this face], …" (rule 712.20), on the
   * face named: applied while the permanent is transforming, not afterward —
   * no trigger, nothing on the stack, nothing to respond to, and not when a
   * permanent enters already showing this face. It can't target or ask
   * anything (Sephiroth, One-Winged Angel's emblem). `null` for normal cards. */
  readonly asTransformsInto: EffectSpec | null;
  /** "As this creature transforms into [this face], choose an opponent"
   * (rule 712.20 — Shinryu, Transcendent Rival), on the face named: its
   * controller chooses among the players still in the game (`"opponent"`:
   * their opponents), asked by the `transform` effect as it resolves and
   * only among two or more, and the one chosen is kept as
   * `GameObject.chosenPlayer` — what a `"chosen-player"` trigger subject,
   * scope or filter reads. Not when it enters showing this face (it didn't
   * transform). A day/night change asks it of a daybound card too
   * (`Game.raiseNextDayNightTransform`), the transform waiting for the
   * answer; on an Aura face only players it could enchant are offered —
   * Curse of Leeches' "attach it to a player", its `asTransformsInto`
   * attaching it to `"chosen-player"`. Unset for normal cards. */
  readonly choosePlayerOnTransform?: "player" | "opponent";
  /** "As this creature transforms into [this face], it becomes a copy of a
   * creature card exiled with it, except …" (rule 712.20 — Olag, Ludevic's
   * Hubris), on the face named. See {@link CopyOnTransform}. Unset for
   * normal cards. */
  readonly copyOnTransform?: CopyOnTransform;
  /** A flip card (rule 710): `faces` is its normal half then its alternative
   * (upside-down) half, each its own `CardDefinition` with this flag. It is
   * cast and lives everywhere as its normal half (710.2); a `flip` effect
   * gives the permanent the flipped status (`GameObject.flipped`), and from
   * then on it has the alternative half's name, text, type line and P/T
   * (710.1b). The alternative half is authored with the normal half's mana
   * cost and colors, which don't change (710.1c). It is not double-faced and
   * never transforms (a `transform` effect does nothing to it). Set on both
   * halves. */
  readonly flip: boolean;
  /** The combined back face of a meld pair (rules 712.4, 712.5): the two
   * front faces' names, the one without the melding ability first (as rule
   * 712.5 lists them — "Midnight Scavengers and Graf Rats meld to form
   * Chittering Host"). Never a card of its own: no decklist names it, nothing
   * casts it, and it exists only as the face of a melded permanent
   * (`GameObject.melded`, put there by the `meld` effect), whose mana value
   * is the fronts' summed (712.8g). Its own `manaCost` is `null`, so a copy
   * of it has mana value 0 (202.3c). `null` for every other card. */
  readonly meldOf: readonly [string, string] | null;
  /** One of a meld pair's two front faces (rule 712.4): a double-faced card
   * (712.1) though it has no `faces`, its back half being on the pair's
   * `meldOf` definition. Read by `CardFilter`'s `doubleFaced`. */
  readonly meldCard: boolean;
  /** Disturb (rule 702.150 — ROADMAP Phase 10) — a transforming DFC whose back
   * face may be cast from the graveyard for `cost`; a spell so cast is exiled
   * instead of going anywhere else (like flashback), and a permanent back face
   * enters transformed. Set on the front face's def. `null` without disturb. */
  readonly disturb: { readonly cost: string } | null;
  /** Adventure (rule 715 — ROADMAP Phase 10) — a creature card with an
   * instant/sorcery "adventure" as its second `faces` entry. Casting the
   * adventure exiles the card (rather than graveyard) with a "you may cast the
   * creature later from exile" permission. `true` on both faces. */
  readonly adventure: boolean;
  /** An omen card (rule 720): a creature card with an instant or sorcery
   * Omen as its second `faces` entry, cast as either (720.3). An Omen spell
   * resolving is shuffled into its owner's library instead of going to the
   * graveyard (720.3d) — a copy of one ceases to exist, its owner still
   * shuffling (the ruling); countered, or fizzling, it goes to the graveyard
   * as any spell does. `true` on both faces. */
  readonly omen: boolean;
  /**
   * A preparation card (rule 722): the registry key of its prepare spell —
   * the instant or sorcery in its inset frame, alternative characteristics
   * it never has in any zone (722.4) and is never cast as (722.3). While the
   * permanent is prepared, its controller may cast a copy of it from exile
   * (722.3c — `GameObject.prepared`). A spell that is a card of its own
   * (Demonic Tutor, Reanimate) is that card's definition, its Oracle text
   * the same; one that isn't (Enroot) is a definition with
   * `prepareSpellOnly`. Copiable (722.2b): a token copy has it too.
   */
  readonly prepareSpell: string | null;
  /** A prepare spell that is no card of its own (Enroot, Soul Tether): its
   * definition exists only to be copied for a preparation card (rule
   * 722.3c), so it is never in a deck or the library. */
  readonly prepareSpellOnly: boolean;
  /**
   * A split card (rule 709): `faces` is `[the card, left half, right half]`.
   * Face 0 is the whole card — what it is in every zone but the stack, both
   * halves' characteristics combined (709.4: both names, the combined mana
   * cost, both colours and types) — and is never cast; casting picks a half,
   * face 1 or 2, and only that half exists on the stack (709.3). `true` on
   * all three definitions. A whole with `fuse` is also cast whole, from a
   * hand, as a fused split spell.
   */
  readonly split: boolean;
  /**
   * "N damage divided as you choose among" the targets of the "any number
   * of" group at target slot `slot` (rule 601.2d — Magma Opus): the caster
   * announces the division as they choose targets, at least 1 to each, all
   * `total` of it. Carried on the spell (`GameObject.division`, a copy keeps
   * it) and dealt by a `damage-divided` effect. `null` for every other card.
   * `x: true` is "X damage divided as you choose" (Fire Covenant): the total
   * is the X the spell is cast with, and `total` is ignored. A `total` that
   * is an amount is read as the spell is cast, when the division is announced
   * (rule 601.2d) — "X damage …, where X is the number of creatures on the
   * battlefield as you cast this spell" (Volcanic Wind: `{ countOf: … }`),
   * "the greatest power among creatures you control as you cast this spell"
   * (Monstrous Onslaught) — and fixed from then on. Give its group no `max`:
   * the total caps it (at least 1 each). An amount reading X other than a
   * plain X — Meteor Shower's "X plus 1" (`{ sum: ["x", 1] }`), Shatterskull
   * Smashing's "twice X if X is 6 or more" (an `ifCondition` on `{ kind:
   * "x" }`) — is read at the X the spell is cast with; the offer carries it
   * at every X (`divide.totalByX`), and the number of targets each X allows
   * (`xCost.minXByTargetCount`: at least 1 each).
   */
  readonly divided: { readonly total: EffectAmount; readonly slot: number; readonly of?: string; readonly x?: true } | null;
  /** The partner-family abilities that let this card be one of *two*
   * commanders (rule 702.124), as printed, or none for a card that can only
   * command alone. Nearly always one; Amy Pond has two ("Partner with Rory
   * Williams" and Doctor's companion), of which a deck uses either (rule
   * 702.124g: "you may choose which one to use … but you can't use both").
   * A deckbuilding rule, read by `deck-validation.ts`'s `canPairCommanders`
   * and nothing in play. Authored as `pairing`, one or a list. See
   * {@link CommanderPairing}. */
  readonly pairings: readonly CommanderPairing[];
  /** "[This card] can be your commander." (rule 903.3a) — what lets a
   * legendary card that is neither a creature, a Vehicle nor a Spacecraft
   * with power/toughness (a planeswalker, say) command a deck. A
   * deckbuilding rule, read by `deck-validation.ts`'s `canCommandAlone`. */
  readonly canBeCommander: boolean;
  /** "A deck can have any number of cards named ~." (`"any"`) or "…up to seven
   * cards named ~." (the number): the card's own exception to the copy limit
   * (rules 100.2a and 903.5b; the card wins, rule 101.1), `null` for a card
   * with none. A deckbuilding rule, read by `deck-validation.ts`'s
   * {@link copiesAllowed} and nothing in play. */
  readonly deckCopies: "any" | number | null;
  /** "Rulebreaker — A deck with this commander can have …" (Mystery Booster
   * Commander Edition): the commander's own exception to the deckbuilding
   * rules (rules 903.4–903.5; the card wins, rule 101.1), `null` for a card
   * with none. Read by `deck-validation.ts` and nothing in play: a
   * Rulebreaker ability has no effect during a game. See {@link Rulebreaker}. */
  readonly rulebreaker: Rulebreaker | null;
  /** "Companion—[Condition]" (rule 702.139), `null` for a card without it. It
   * functions outside the game alone: the condition is read as the card is
   * offered for revealing (103.2b, `companion.ts`), and in the deck the card
   * has no effect at all (the rulings). */
  readonly companion: CompanionCondition | null;
  /** "If this card is in your opening hand, you may begin the game with it
   * on the battlefield" (rule 103.6a — the Leylines): once every hand is
   * kept, its owner is asked, starting player first, which such cards to put
   * onto the battlefield (`Game.beginOpeningHandActions`). A
   * {@link BeginsOnBattlefieldWith} is the same permission with more to it
   * (Gemstone Caverns). */
  readonly beginsOnBattlefield: boolean | BeginsOnBattlefieldWith;
  /** "You may reveal this card from your opening hand. If you do, at the
   * beginning of the first upkeep, …" (rule 103.6b — the Chancellors, Sphinx
   * of Foresight): once every hand is kept, its owner is asked, starting
   * player first, which such cards to reveal; each one revealed sets up a
   * delayed triggered ability (rule 603.7) its owner controls, firing `at`
   * the first such step of the game — `{ step: "upkeep" }` for "the first
   * upkeep", `{ step: "upkeep", whose: "you" }` for "your first upkeep",
   * `{ step: "main", whose: "you" }` for "your first main phase of the game". The
   * card stays in the hand (`Game.beginOpeningHandActions`). */
  readonly openingHandReveal: OpeningHandReveal | null;
  /** "Any time you could mulligan and this card is in your hand, you may …"
   * (rule 103.5b — Serum Powder): offered beside keep and mulligan each time
   * its holder is asked to declare, as many times as a card with it is in
   * the hand. See `decisions/mulligan.ts` and {@link MulliganHandAbility}. */
  readonly mulliganHandAbility: MulliganHandAbility | null;
}

/**
 * What a card does from the hand while its holder could mulligan. It happens
 * at once, not on the stack, in a phase with no priority and no permanents,
 * so it's a named action rather than an `EffectSpec`:
 * - `"exile-hand-draw-that-many"`: "exile all the cards from your hand, then
 *   draw that many cards" — not a mulligan: none is counted, nothing shuffled.
 */
export type MulliganHandAbility = "exile-hand-draw-that-many";

/** See {@link CardDefinition.beginsOnBattlefield}: Gemstone Caverns' "…and
 * you're not the starting player, you may begin the game with [it] on the
 * battlefield with a luck counter on it. If you do, exile a card from your
 * hand." */
export interface BeginsOnBattlefieldWith {
  /** "…and you're not the starting player": not offered to the player who is. */
  readonly notStartingPlayer?: true;
  /** "…with a luck counter on it". */
  readonly counters?: readonly { readonly kind: string; readonly amount: number }[];
  /** "If you do, exile a card from your hand": that many, the player's choice
   * of what's left of the hand once the card has gone. */
  readonly thenExileFromHand?: number;
}

/** See {@link CardDefinition.openingHandReveal}. */
export interface OpeningHandReveal {
  /** The first such step of the game, or `{ whenever }`: "**when each
   * opponent casts their first spell of the game**, counter that spell unless
   * that player pays {1}" (Chancellor of the Annex) is a watch for the rest of
   * the game (`until: "permanent"`), firing each time the trigger does — a
   * `cast-spell` of `who: "opponent"`, `nthThisGame: 1`, once per opponent
   * (the rulings). */
  readonly at: DelayedAt | { readonly whenever: TriggerSpec };
  readonly effect: EffectSpec;
  /** The delayed ability's text, for the log and the stack. */
  readonly text: string;
}

/**
 * Which parts of a card are abilities (rule 113) — what "a creature with **no
 * abilities**" (Jasmine Boreal of the Seven) asks about the card itself. A
 * mapped type over every `CardDefinition` field, so one added there fails the
 * build until it's classified here.
 *
 * `false`: a characteristic or bookkeeping — name, cost, colours, types, P/T,
 * starting loyalty, `text` (what the client prints; the structured fields are
 * what the card does), and the layout flags. A double-faced card's other face
 * and an adventurer card's Adventure aren't this face's abilities (rules
 * 712.8a, 715.4).
 *
 * A function: that part is an ability whenever it's set — a keyword (rule
 * 702), an activated, triggered or static ability (113.3), a spell's own
 * instructions (a spell ability, 113.3a), an Aura's targets (its enchant
 * ability, 702.5), a Saga's chapter abilities (714.2b), something printed that
 * works on the stack or from another zone ("As an additional cost …", "you may
 * pay … rather than …", "can't be countered" — rule 604.5, and flashback,
 * cycling and their kin), an "as this enters, choose …" replacement (614.12),
 * or a partner-family ability (702.124).
 */
const PRINTED_ABILITY: {
  readonly [K in keyof CardDefinition]-?: false | ((def: CardDefinition) => boolean);
} = {
  name: false,
  tokenName: false,
  art: false,
  manaCost: false,
  colors: false,
  supertypes: false,
  types: false,
  subtypes: false,
  alsoSubtypes: (def) => (def.alsoSubtypes?.length ?? 0) > 0,
  power: false,
  toughness: false,
  keywords: (def) => def.keywords.length > 0,
  toxic: (def) => def.toxic > 0,
  dredge: (def) => def.dredge > 0,
  text: false,
  targets: (def) => def.targets.length > 0,
  castModal: (def) => def.castModal !== null,
  additionalCost: (def) => def.additionalCost !== null,
  kicker: (def) => def.kicker !== null,
  splice: (def) => def.splice !== null,
  overload: (def) => def.overload !== null,
  freeCastIf: (def) => def.freeCastIf !== null,
  flashIf: (def) => def.flashIf !== undefined,
  alternativeCost: (def) => def.alternativeCost !== null,
  convoke: (def) => def.convoke,
  improvise: (def) => def.improvise,
  becomesDayAsEnters: (def) => def.becomesDayAsEnters,
  delve: (def) => def.delve,
  assist: (def) => def.assist,
  opponentChoosesTargets: (def) => def.opponentChoosesTargets.length > 0,
  selfCostReduction: (def) => def.selfCostReduction !== null,
  maxX: (def) => def.maxX !== undefined,
  xSpendOnly: (def) => def.xSpendOnly !== undefined,
  minX: (def) => def.minX !== undefined,
  xIs: (def) => def.xIs !== undefined,
  costPerExtraTarget: (def) => def.costPerExtraTarget !== null,
  targetCostReduction: (def) => def.targetCostReduction !== null,
  targetCostIncrease: (def) => def.targetCostIncrease !== null,
  casualty: (def) => def.casualty !== null,
  conspire: (def) => def.conspire,
  effect: (def) => def.effect !== null,
  resolve: (def) => def.resolve !== null,
  activated: (def) => def.activated.length > 0,
  triggered: (def) => def.triggered.length > 0,
  static: (def) => def.static.length > 0,
  revealsOwnLibraryTop: (def) => def.revealsOwnLibraryTop,
  looksAtOwnLibraryTop: (def) => def.looksAtOwnLibraryTop,
  controlEnchanted: (def) => def.controlEnchanted !== false,
  castOnlyIf: (def) => def.castOnlyIf !== null,
  asCast: (def) => def.asCast.length > 0,
  splitSecond: (def) => def.splitSecond !== false,
  asTransformsInto: (def) => def.asTransformsInto !== null,
  choosePlayerOnTransform: (def) => def.choosePlayerOnTransform !== undefined,
  copyOnTransform: (def) => def.copyOnTransform !== undefined,
  copyOnEnter: (def) => def.copyOnEnter !== null,
  becomesOnEnter: (def) => def.becomesOnEnter !== null,
  exchangeTextOnEnter: (def) => def.exchangeTextOnEnter !== null,
  shufflesIntoLibraryInstead: (def) => def.shufflesIntoLibraryInstead,
  devour: (def) => def.devour !== null,
  sacrificeOnEnter: (def) => def.sacrificeOnEnter !== undefined,
  amplify: (def) => def.amplify !== null,
  tribute: (def) => def.tribute !== null,
  chooseCreatureTypeOnEnter: (def) => def.chooseCreatureTypeOnEnter,
  chooseCreatureTypeMenu: (def) => def.chooseCreatureTypeMenu !== null,
  spendOnlyManaFrom: (def) => def.spendOnlyManaFrom !== null,
  chooseCardNameOnEnter: (def) => def.chooseCardNameOnEnter !== null,
  chooseOnEnter: (def) => def.chooseOnEnter !== null,
  chooseOnEnterLook: (def) => def.chooseOnEnterLook !== null,
  chooseNumberOnEnter: (def) => def.chooseNumberOnEnter === true,
  choosePlayerOnEnter: (def) => def.choosePlayerOnEnter !== null,
  secretChoiceOnEnter: false,
  chooseTwoPlayersOnEnter: false,
  chooseOnEnterCount: false,
  chooseOnEnterBy: false,
  chooseOnEnterAtRandom: false,
  chooseOnEnterSharedByExiled: false,
  entersUnderChosenPlayer: false,
  choosePermanentOnEnter: (def) => def.choosePermanentOnEnter !== null,
  loyalty: false,
  defense: false,
  flashback: (def) => def.flashback !== null,
  mayhem: (def) => def.mayhem !== null,
  rebound: (def) => def.rebound,
  cipher: (def) => def.cipher,
  aftermath: (def) => def.aftermath,
  fuse: (def) => def.fuse,
  sneak: (def) => def.sneak !== null,
  webSlinging: (def) => def.webSlinging !== null,
  emerge: (def) => def.emerge !== null,
  harmonize: (def) => def.harmonize !== null,
  retrace: (def) => def.retrace,
  madness: (def) => def.madness !== null,
  discardedByOpponentEnters: (def) => def.discardedByOpponentEnters !== null,
  miracle: (def) => def.miracle !== null,
  foretell: (def) => def.foretell !== null,
  plot: (def) => def.plot !== null,
  warp: (def) => def.warp !== null,
  blitz: (def) => def.blitz !== null,
  dash: (def) => def.dash !== null,
  impending: (def) => def.impending !== null,
  freerunning: (def) => def.freerunning !== null,
  evoke: (def) => def.evoke !== null,
  prototype: (def) => def.prototype !== null,
  morph: (def) => def.morph !== null,
  asTurnedFaceUp: (def) => def.asTurnedFaceUp !== undefined,
  asBecomesAttached: (def) => def.asBecomesAttached !== undefined,
  escape: (def) => def.escape !== null,
  suspend: (def) => def.suspend !== null,
  cycling: (def) => def.cycling !== null,
  moreCycling: (def) => def.moreCycling !== undefined,
  mayPlaySelf: (def) => def.mayPlaySelf !== undefined,
  castWhileSearchingLibrary: (def) => def.castWhileSearchingLibrary !== undefined,
  moreThanMeetsTheEye: (def) => def.moreThanMeetsTheEye !== undefined,
  cantBeCopied: (def) => def.cantBeCopied !== undefined,
  compleated: (def) => def.compleated !== undefined,
  colorsOutsideIdentity: (def) => def.colorsOutsideIdentity === true,
  chooseColorAsCommander: (def) => def.chooseColorAsCommander === true,
  // A static ability that functions on the stack (rule 604.5).
  cantSpendManaToCast: (def) => def.cantSpendManaToCast === true,
  // Works from the hand (rule 116.2e), as cycling does.
  discardAnyTime: (def) => def.discardAnyTime === true,
  attractionLights: (def) => def.attractionLights !== undefined,
  chapters: (def) => def.chapters !== null && def.chapters.length > 0,
  readAhead: (def) => def.readAhead,
  faces: false,
  cantBeCountered: (def) => def.cantBeCountered !== false,
  flashThenSacrifice: (def) => def.flashThenSacrifice,
  commanderTaxAsLife: (def) => def.commanderTaxAsLife,
  exileOnResolve: (def) => def.exileOnResolve,
  shuffleIntoLibraryOnResolve: (def) => def.shuffleIntoLibraryOnResolve,
  countersPersistAcrossZones: (def) => def.countersPersistAcrossZones,
  transform: false,
  flip: false,
  meldOf: false,
  meldCard: false,
  disturb: (def) => def.disturb !== null,
  replicate: (def) => def.replicate !== null,
  adventure: false,
  omen: false,
  // Neither is an ability (rule 722.2: alternative characteristics, cast
  // only as a copy) — "enters prepared" is the card's own replacement.
  prepareSpell: false,
  prepareSpellOnly: false,
  split: false,
  divided: false,
  pairings: (def) => def.pairings.length > 0,
  canBeCommander: (def) => def.canBeCommander,
  deckCopies: (def) => def.deckCopies !== null,
  rulebreaker: (def) => def.rulebreaker !== null,
  companion: (def) => def.companion !== null,
  beginsOnBattlefield: (def) => def.beginsOnBattlefield !== false,
  openingHandReveal: (def) => def.openingHandReveal !== null,
  mulliganHandAbility: (def) => def.mulliganHandAbility !== null,
};

const PRINTED_ABILITY_TESTS: readonly ((def: CardDefinition) => boolean)[] = Object.values(
  PRINTED_ABILITY,
).filter((test): test is (def: CardDefinition) => boolean => test !== false);

/** Whether the spell has "Casualty X", its X announced as it's cast — see
 * {@link CasualtySpec}. */
export function casualtyReadsX(def: CardDefinition): boolean {
  return typeof def.casualty === "object" && def.casualty !== null && def.casualty.n === "x";
}

/** Whether a card has any ability of its own, as printed — see
 * {@link PRINTED_ABILITY}. What it has been granted, or lost, is
 * `characteristics.ts`'s `hasAnyAbility`. */
export function printedHasAbility(def: CardDefinition): boolean {
  return PRINTED_ABILITY_TESTS.some((test) => test(def));
}

/**
 * A partner-family ability (rule 702.124). Each kind pairs only with its own
 * kind — "different partner abilities are distinct from one another" — so a
 * plain Partner commander can't team up with a "Partner with" one, nor a
 * Friends forever one with a Survivors one:
 *
 * - `partner` — plain "Partner": pairs with any other card that has it.
 * - `partner-with` — "Partner with [name]": pairs only with the card it names,
 *   and only if that card's own Partner with names this one back. The
 *   ability's enters trigger (a tutor for the partner) is a separate
 *   `triggered` entry — `partnerWithTrigger` in `cards/helpers.ts`.
 * - `partner-group` — "Partner—[text]" and its forerunners Friends forever
 *   and Character select: pairs only with a card carrying the *same*
 *   `group` text ("Father & son", "Survivors", "Friends forever",
 *   "Character select").
 * - `choose-a-background` — pairs with a legendary Background enchantment,
 *   which then counts as a commander itself even though it isn't a creature.
 *   The Background needs no `pairing` of its own: its type line is enough.
 * - `doctors-companion` — pairs with a legendary Time Lord Doctor creature
 *   that has no other creature types; the Doctor needs no `pairing` either.
 */
export type CommanderPairing =
  | { readonly kind: "partner" }
  | { readonly kind: "partner-with"; readonly name: string }
  | { readonly kind: "partner-group"; readonly group: string }
  | { readonly kind: "choose-a-background" }
  | { readonly kind: "doctors-companion" };

/**
 * Cards a Rulebreaker commander lets its deck have "of any color identity":
 * a card is one when it has every type, supertype and subtype listed (a
 * subtype by `hasSubtype`'s rule — a changeling is every creature type) and,
 * with `minManaValue`, at least that mana value. "Any basic land cards" is
 * `{ supertypes: ["basic"], types: ["land"] }`; "artifact creature and
 * Equipment cards" is two of these.
 */
export interface RulebreakerCards {
  readonly types?: readonly CardType[];
  readonly supertypes?: readonly Supertype[];
  readonly subtypes?: readonly string[];
  readonly minManaValue?: number;
}

/**
 * A commander's Rulebreaker ability (Mystery Booster Commander Edition): an
 * exception to the deckbuilding rules for a deck it commands — never more
 * than one of either commander's. Each part is optional:
 * - `anyIdentity` — those cards may be outside the commanders' colour
 *   identity (903.5c). Singleton (903.5b) still holds.
 * - `extraColorFor` — "the color identity of instant and sorcery cards in
 *   your deck can include one color of your choice not in your commander's
 *   color identity" (Tolabow): one colour, the same for every such card,
 *   chosen as the deck is built — so a deck is legal when some one colour
 *   covers them all. The commanders' own identity is unchanged in play.
 * - `noMaximumSize` — "has no maximum deck size" (Whtz): the hundred
 *   (903.5a) is a minimum.
 */
export interface Rulebreaker {
  readonly anyIdentity?: readonly RulebreakerCards[];
  readonly extraColorFor?: readonly CardType[];
  readonly noMaximumSize?: true;
}

/** One chapter ability of a Saga (rule 714.2c). `at` lists the lore-counter
 * counts that fire it — usually `[1]` / `[2]` / `[3]`, but a shared "I, II"
 * ability uses `[1, 2]`. Shaped like a targeted triggered ability.
 * `divided` is a triggered ability's (rule 603.3d): "II — Distribute seven
 * +1/+1 counters among any number of target creatures you control" (The
 * Grand Evolution), split as the chapter ability is put on the stack. */
export interface SagaChapter {
  readonly at: readonly number[];
  readonly targets: readonly TargetSpec[];
  readonly divided?: TriggeredAbility["divided"];
  readonly effect: EffectSpec | null;
  readonly resolve: SpellResolver | null;
  readonly text: string;
}

interface CardDraft {
  name: string;
  /** See {@link CardDefinition.tokenName}. */
  tokenName?: string;
  /** A Scryfall link (page / API / image URL, or a bare card UUID) pinning
   * this card's art to a specific printing. See {@link CardDefinition.art}. */
  art?: string;
  manaCost?: string;
  colors?: readonly Color[];
  supertypes?: readonly Supertype[];
  types: readonly CardType[];
  subtypes?: readonly string[];
  /** See {@link CardDefinition.alsoSubtypes}. */
  alsoSubtypes?: readonly string[];
  power?: number;
  toughness?: number;
  keywords?: readonly Keyword[];
  /** See {@link CardDefinition.toxic}. */
  toxic?: number;
  /** See {@link CardDefinition.dredge}. */
  dredge?: number;
  text?: string;
  targets?: readonly TargetSpec[];
  castModal?: CastModalSpec;
  additionalCost?: {
    readonly chooseNumber?: { readonly min: number; readonly max: number };
    readonly sacrifice?: CardFilter;
    readonly exilesSacrifice?: true;
    readonly sacrificeCount?: number | "x";
    readonly sacrificeReduces?: number;
    readonly reducesPerX?: number;
    readonly copyForEachSacrificed?: true;
    readonly exileFromHandReduces?: { readonly filter: CardFilter; readonly each: number };
    readonly discard?: number | "x";
    readonly discardAtRandom?: boolean;
    readonly discardFilter?: CardFilter;
    readonly payLife?: number;
    readonly payLifeX?: boolean;
    readonly payLifePerTarget?: number;
    readonly collectEvidenceTargetsManaValue?: true;
    readonly waterbend?: number | "x";
    readonly behold?: BeholdSpec;
    readonly exileFromGraveyard?: {
      readonly count: number | "x";
      readonly filter?: CardFilter;
      readonly optional?: true;
      readonly linked?: true;
    };
    readonly putFromExile?: number;
    readonly returnToHandX?: CardFilter;
    readonly also?: KickerAlsoCost;
    readonly options?: readonly AdditionalCostOption[];
    readonly chooseCreatureType?: true;
  };
  splice?: { readonly onto: "arcane" | "instant-or-sorcery"; readonly cost: string; readonly also?: KickerAlsoCost };
  kicker?: {
    readonly cost: string;
    /** See `CardDefinition.kicker.minX`. */
    readonly minX?: number;
    readonly targets?: readonly TargetSpec[];
    readonly effect?: EffectSpec;
    readonly keyword?: "offspring" | "gift" | "teamwork" | "blight" | "behold" | "waterbend" | "squad" | "collect-evidence" | "bargain" | "entwine" | "buyback" | "reveal" | "flash" | "additional cost" | "offering";
    readonly reduceGeneric?: number;
    readonly behold?: BeholdSpec;
    readonly orControls?: CardFilter;
    readonly flash?: boolean;
    readonly offering?: CardFilter;
    readonly blight?: number;
    readonly collectEvidence?: number;
    readonly also?: KickerAlsoCost;
    readonly teamwork?: number;
    readonly multi?: boolean;
    readonly second?: string;
  };
  overload?: {
    readonly cost: string;
    readonly effect: EffectSpec;
  };
  /** Cleave (rule 702.148): `targets` and `effect` are the spell with its
   * bracketed text removed, cast for `cost` — see `CardDefinition.overload`. */
  cleave?: {
    readonly cost: string;
    readonly targets: readonly TargetSpec[];
    readonly effect: EffectSpec;
  };
  /** Mutate [cost] (rule 702.140a): "you may pay [cost] rather than pay
   * this spell's mana cost. If you do, it becomes a mutating creature spell
   * and targets a non-Human creature with the same owner as this spell" —
   * held as `overload` with `keyword: "mutate"` and {@link MUTATE_TARGET}.
   * Resolving with a legal target, it merges with it (702.140c, rule 730 —
   * `Game.mergeMutatingSpell`); with an illegal one it's an ordinary
   * creature spell (702.140b). */
  mutate?: string;
  /** Bestow [cost] (rule 702.103a): "as you cast this spell, you may choose
   * to cast it bestowed. If you do, you pay [cost] rather than its mana
   * cost" — held as `overload` with `keyword: "bestow"` and
   * {@link BESTOW_TARGET}. Cast that way it's an Aura spell with enchant
   * creature (702.103b — `GameObject.bestowed`, {@link bestowedDefinition}),
   * and the Aura it becomes is a creature again once it's unattached
   * (702.103e-f). Its "enchanted creature gets …" is an ordinary static with
   * `affects: { scope: "attached" }`. A cost that also collects evidence
   * ("Bestow—{R}, Collect evidence 6") is `{ cost, collectEvidence }`. */
  bestow?: string | { readonly cost: string; readonly collectEvidence: number };
  freeCastIf?: NonNullable<CardDefinition["freeCastIf"]>;
  /** See {@link CardDefinition.flashIf}. */
  flashIf?: NonNullable<CardDefinition["flashIf"]>;
  alternativeCost?: NonNullable<CardDefinition["alternativeCost"]>;
  convoke?: boolean;
  improvise?: boolean;
  becomesDayAsEnters?: boolean;
  delve?: boolean;
  /** Assist (rule 702.132a) — see {@link CardDefinition.assist}. */
  assist?: boolean;
  /** See {@link CardDefinition.opponentChoosesTargets}. */
  opponentChoosesTargets?: readonly number[];
  selfCostReduction?: SelfCostReduction | readonly SelfCostReduction[];
  /** See {@link CardDefinition.maxX}. */
  maxX?: EffectAmount;
  /** See {@link CardDefinition.xSpendOnly}. */
  xSpendOnly?: XSpendOnly;
  /** See {@link CardDefinition.minX}. */
  minX?: number;
  /** See {@link CardDefinition.xIs}. */
  xIs?: CardDefinition["xIs"];
  costPerExtraTarget?: string;
  /** See {@link CardDefinition.targetCostReduction}. */
  targetCostReduction?: { readonly filter: CardFilter; readonly reduceGeneric: number; readonly reduceColored?: string };
  /** See {@link CardDefinition.targetCostIncrease}. */
  targetCostIncrease?: { readonly filter: CardFilter; readonly increaseGeneric: number };
  /** See {@link CardDefinition.casualty}. */
  casualty?: number | CasualtySpec;
  /** See {@link CardDefinition.conspire}. */
  conspire?: boolean;
  effect?: EffectSpec;
  resolve?: SpellResolver;
  activated?: readonly ActivatedAbility[];
  triggered?: readonly TriggeredAbility[];
  static?: readonly StaticAbility[];
  revealsOwnLibraryTop?: boolean;
  looksAtOwnLibraryTop?: boolean;
  controlEnchanted?: boolean | "monarch";
  castOnlyIf?: StaticCondition;
  asCast?: readonly AsCastFact[];
  splitSecond?: boolean | StaticCondition;
  asTransformsInto?: EffectSpec;
  choosePlayerOnTransform?: "player" | "opponent";
  copyOnTransform?: CopyOnTransform;
  copyOnEnter?: CopyOnEnter;
  becomesOnEnter?: BecomesOnEnter;
  exchangeTextOnEnter?: CardFilter;
  shufflesIntoLibraryInstead?: boolean;
  devour?: { readonly multiplier: DevourMultiplier; readonly filter: CardFilter };
  sacrificeOnEnter?: SacrificeOnEnter;
  amplify?: number;
  tribute?: number;
  chooseCreatureTypeOnEnter?: boolean;
  chooseCreatureTypeMenu?: readonly string[];
  spendOnlyManaFrom?: ManaFromSpec;
  chooseCardNameOnEnter?: CardNameOnEnter;
  chooseOnEnter?: readonly string[];
  chooseOnEnterLook?: "opponent-hand";
  /** See {@link CardDefinition.chooseNumberOnEnter}. */
  chooseNumberOnEnter?: true;
  /** See {@link CardDefinition.chooseOnEnterAtRandom}. */
  chooseOnEnterAtRandom?: true;
  /** See {@link CardDefinition.chooseOnEnterSharedByExiled}. */
  chooseOnEnterSharedByExiled?: true;
  choosePlayerOnEnter?: "player" | "opponent";
  secretChoiceOnEnter?: true;
  chooseTwoPlayersOnEnter?: true;
  chooseOnEnterCount?: number;
  /** See {@link CardDefinition.chooseOnEnterBy}. */
  chooseOnEnterBy?: "an-opponent" | "each-player";
  entersUnderChosenPlayer?: true;
  choosePermanentOnEnter?: PermanentOnEnter;
  loyalty?: number;
  /** See {@link CardDefinition.compleated}. */
  compleated?: true;
  defense?: number;
  mayhem?: { readonly cost?: string };
  rebound?: boolean;
  cipher?: boolean;
  aftermath?: boolean;
  fuse?: boolean;
  sneak?: { readonly cost: string };
  webSlinging?: { readonly cost: string };
  emerge?: NonNullable<CardDefinition["emerge"]>;
  flashback?: NonNullable<CardDefinition["flashback"]>;
  mayPlaySelf?: SelfPlay;
  castWhileSearchingLibrary?: true;
  moreThanMeetsTheEye?: { readonly cost: string };
  /** See {@link CardDefinition.cantBeCopied}. */
  cantBeCopied?: true;
  /** See {@link CardDefinition.colorsOutsideIdentity}. */
  colorsOutsideIdentity?: true;
  /** See {@link CardDefinition.chooseColorAsCommander}. */
  chooseColorAsCommander?: true;
  /** See {@link CardDefinition.cantSpendManaToCast}. */
  cantSpendManaToCast?: true;
  /** See {@link CardDefinition.discardAnyTime}. */
  discardAnyTime?: true;
  /** See {@link CardDefinition.attractionLights}. */
  attractionLights?: readonly AttractionPrinting[];
  harmonize?: { readonly cost: string };
  retrace?: boolean;
  madness?: NonNullable<CardDefinition["madness"]>;
  discardedByOpponentEnters?: NonNullable<CardDefinition["discardedByOpponentEnters"]>;
  miracle?: { readonly cost: string };
  foretell?: { readonly cost: string };
  plot?: { readonly cost: string };
  warp?: NonNullable<CardDefinition["warp"]>;
  blitz?: NonNullable<CardDefinition["blitz"]>;
  dash?: { readonly cost: string };
  impending?: { readonly count: number; readonly cost: string };
  freerunning?: NonNullable<CardDefinition["freerunning"]>;
  evoke?: NonNullable<CardDefinition["evoke"]>;
  prototype?: { readonly cost: string; readonly power: number; readonly toughness: number };
  morph?: MorphCost;
  asTurnedFaceUp?: { readonly counters: EffectAmount } | { readonly effect: EffectSpec };
  asBecomesAttached?: { readonly effect: EffectSpec };
  suspend?: { readonly n: number | "x"; readonly cost: string };
  cycling?: CyclingAbility;
  moreCycling?: readonly CyclingAbility[];
  escape?: {
    readonly cost: string;
    readonly exileCount: number;
    readonly exileTypesAmong?: number;
    readonly counters?: { readonly kind: string; readonly amount: number };
    readonly counterChoice?: readonly string[];
    readonly exileLinked?: true;
    readonly also?: KickerAlsoCost;
  };
  chapters?: readonly SagaChapter[];
  /** See {@link CardDefinition.readAhead}. */
  readAhead?: true;
  faces?: readonly string[];
  cantBeCountered?: boolean | StaticCondition;
  /** See {@link CardDefinition.flashThenSacrifice}. */
  flashThenSacrifice?: true;
  commanderTaxAsLife?: boolean;
  exileOnResolve?: boolean;
  shuffleIntoLibraryOnResolve?: boolean;
  countersPersistAcrossZones?: boolean;
  transform?: boolean;
  /** See {@link CardDefinition.flip}. */
  flip?: true;
  /** See {@link CardDefinition.meldOf}. */
  meldOf?: readonly [string, string];
  /** See {@link CardDefinition.meldCard}. */
  meldCard?: true;
  split?: boolean;
  divided?: { readonly total: EffectAmount; readonly slot: number; readonly of?: string; readonly x?: true };
  disturb?: { readonly cost: string };
  replicate?: NonNullable<CardDefinition["replicate"]>;
  adventure?: boolean;
  omen?: boolean;
  prepareSpell?: string;
  prepareSpellOnly?: boolean;
  /** Its partner-family ability, or both of a card that prints two (Amy
   * Pond) — `CardDefinition.pairings`. */
  pairing?: CommanderPairing | readonly CommanderPairing[];
  canBeCommander?: boolean;
  deckCopies?: "any" | number;
  rulebreaker?: Rulebreaker;
  companion?: CompanionCondition;
  beginsOnBattlefield?: boolean | BeginsOnBattlefieldWith;
  openingHandReveal?: OpeningHandReveal;
  mulliganHandAbility?: MulliganHandAbility;
}

/** Build a {@link CardDefinition} from a partial draft, filling in defaults. */
/** A read-ahead Saga's "choose a number between one and this Saga's final
 * chapter number" (rule 714.3b) as `chooseOnEnter` options; `null` for any
 * other card. The final chapter number is the greatest in any chapter's `at`
 * (714.2d). */
function readAheadChoices(draft: CardDraft): readonly string[] | null {
  if (draft.readAhead !== true) return null;
  const final = Math.max(0, ...(draft.chapters ?? []).flatMap((chapter) => chapter.at));
  return Array.from({ length: final }, (_, i) => String(i + 1));
}

/** A mutating creature spell's target (rule 702.140a): "a non-Human creature
 * with the same owner as this spell" — `ownedBy` reads the spell's
 * controller, who is its owner when cast. */
export const MUTATE_TARGET: TargetSpec = {
  kind: "permanent",
  whose: "any",
  filter: { type: "creature", notSubtypes: ["Human"], ownedBy: "you" },
};

/** A bestowed Aura spell's target (rule 702.103b): the "enchant creature"
 * it gains — any creature. */
export const BESTOW_TARGET: TargetSpec = {
  kind: "permanent",
  whose: "any",
  filter: { type: "creature" },
};

const bestowedDefinitions = new WeakMap<CardDefinition, CardDefinition>();

/**
 * A card with bestow as a bestowed Aura spell or permanent (rule 702.103b):
 * "it becomes an Aura enchantment and gains enchant creature" — no longer a
 * creature, so none of its creature types (205.1a: they went with it), its
 * only subtype Aura, and its enchant ability {@link BESTOW_TARGET}. What
 * every Aura question (`Game.canEnchant`, the entering Aura's host) is asked
 * of for an object whose `bestowed` is set; the layer fold reads the same
 * types and subtypes as its starting point (`characteristics.ts`). Not a
 * copiable value (the rulings: a copy of a bestowed Aura is the creature).
 */
export function bestowedDefinition(def: CardDefinition): CardDefinition {
  const known = bestowedDefinitions.get(def);
  if (known !== undefined) return known;
  const bestowed: CardDefinition = {
    ...def,
    types: def.types.filter((t) => t !== "creature"),
    subtypes: ["Aura"],
    targets: [BESTOW_TARGET],
  };
  bestowedDefinitions.set(def, bestowed);
  return bestowed;
}

const licidDefinitions = new WeakMap<CardDefinition, CardDefinition>();

/**
 * A Licid while its ability's effect lasts (`GameObject.licid`): "an Aura
 * enchantment with enchant creature" — an enchantment and no longer a
 * creature, its only subtype Aura (205.1a), its enchant ability
 * {@link BESTOW_TARGET}'s. What every Aura question (`Game.canEnchant`, the
 * Aura state-based actions) is asked of for it; the layer fold reaches the
 * same types at the effect's timestamp (`characteristics.ts`).
 */
export function licidDefinition(def: CardDefinition): CardDefinition {
  const known = licidDefinitions.get(def);
  if (known !== undefined) return known;
  const licid: CardDefinition = { ...def, types: ["enchantment"], subtypes: ["Aura"], targets: [BESTOW_TARGET] };
  licidDefinitions.set(def, licid);
  return licid;
}

const becameAuraDefinitions = new WeakMap<CardDefinition, CardDefinition>();

/**
 * A permanent that "becomes an Aura with 'enchant creature put onto the
 * battlefield with [it]'" (Necromancy; Cloudform's "with enchant creature" — `GameObject.enchantSwap`'s
 * `becameAura`): its own definition with the subtype Aura added, what the
 * Aura questions (`Game.canEnchant`, the Aura state-based actions) are asked
 * of. Its enchant ability is `enchantSwap`'s, not its target slot; the
 * layer fold adds the subtype at the effect's timestamp (`characteristics.ts`).
 */
export function becameAuraDefinition(def: CardDefinition): CardDefinition {
  const known = becameAuraDefinitions.get(def);
  if (known !== undefined) return known;
  const aura: CardDefinition = { ...def, subtypes: def.subtypes.includes("Aura") ? def.subtypes : [...def.subtypes, "Aura"] };
  becameAuraDefinitions.set(def, aura);
  return aura;
}

const lostAuraDefinitions = new WeakMap<CardDefinition, CardDefinition>();

/**
 * An Aura card that entered "as a non-Aura enchantment. It loses 'enchant
 * creature'" (Takklemaggot — `GameObject.enchantSwap`'s `lostAura`): its own
 * definition without the subtype Aura or its enchant ability (the slot its
 * spell targets), what the Aura questions are asked of — so it's no Aura to
 * the state-based check (704.5m) and can enchant nothing. The layer fold
 * takes the subtype off at the effect's timestamp (`characteristics.ts`).
 */
export function lostAuraDefinition(def: CardDefinition): CardDefinition {
  const known = lostAuraDefinitions.get(def);
  if (known !== undefined) return known;
  const plain: CardDefinition = { ...def, subtypes: def.subtypes.filter((s) => s !== "Aura"), targets: [] };
  lostAuraDefinitions.set(def, plain);
  return plain;
}

/**
 * A card an effect puts onto the battlefield as "an Aura enchantment with
 * enchant" `enchant` (`EnterTypes.enchant` — Harold and Bob, First Numens):
 * its own definition as an Aura enchantment with that enchant ability, what
 * the question of what it may enchant as it enters (rule 303.4f,
 * `Game.canEnchant`) is asked of. Once it's there, `GameObject.enchantSwap`
 * holds the enchant ability and the layer fold the types.
 */
export function enteringAuraDefinition(def: CardDefinition, enchant: TargetSpec): CardDefinition {
  return { ...def, types: ["enchantment"], subtypes: ["Aura"], targets: [enchant] };
}

/**
 * Whether an Aura's enchant ability — the slot its spell targets (rule
 * 303.4a) — is a card in a graveyard, not a permanent or a player: Animate
 * Dead's "Enchant creature card in a graveyard". Such an Aura enters
 * attached to that card, and is legally attached to it while it's there.
 */
export function enchantsGraveyardCard(def: CardDefinition): boolean {
  const spec = def.targets[0];
  return typeof spec === "object" && spec.kind === "card-in-graveyard";
}

const GRAVEYARD_ORDER_READERS = new WeakMap<CardDefinition, boolean>();

/** Whether a card's text says "the top card of a graveyard" — the
 * `top-of-graveyard` effect or a `fromTop` cost anywhere in it — so that
 * cards reaching a graveyard together are arranged in a game with it (rule
 * 404.3, `Game.graveyardOrderIsRead`). Read from the definition's data, once. */
export function readsGraveyardOrder(def: CardDefinition): boolean {
  let reads = GRAVEYARD_ORDER_READERS.get(def);
  if (reads === undefined) {
    reads = /"kind":"top-of-graveyard"|"fromTop":true|"topOfGraveyard":(?:true|\d)|"aboveSourceInGraveyard":"directly"/.test(
      JSON.stringify(def),
    );
    GRAVEYARD_ORDER_READERS.set(def, reads);
  }
  return reads;
}

export function defineCard(draft: CardDraft): CardDefinition {
  const loyalty = draft.loyalty ?? null;
  // A planeswalker enters with `loyalty` loyalty counters (rule 306.5b) —
  // synthesized as an enters-with-counters self-replacement so the existing
  // `moveObject` / Doubling Season machinery applies unchanged.
  const loyaltyStatic: readonly StaticAbility[] =
    loyalty === null
      ? []
      : [
          {
            affects: { scope: "self" },
            replacement: {
              event: "enters-battlefield",
              counters: { kind: "loyalty", amount: loyalty },
            },
            text: `${draft.name} enters with ${loyalty} loyalty counters.`,
          },
        ];
  // A battle enters with its printed defense in defense counters (rule
  // 310.4b), the same way.
  const defense = draft.defense ?? null;
  const defenseStatic: readonly StaticAbility[] =
    defense === null
      ? []
      : [
          {
            affects: { scope: "self" },
            replacement: { event: "enters-battlefield", counters: { kind: "defense", amount: defense } },
            text: `${draft.name} enters with ${defense} defense counters.`,
          },
        ];
  // At 128 entries V8 stops sharing a hidden class between the objects this
  // makes: nothing fails, but the pool imports 4x slower and every rules read
  // of a definition goes megamorphic (test/card-definition-shape.test.ts). So a
  // new field that most cards don't set goes in `rareCardFields`.
  return {
    name: draft.name,
    art: draft.art ?? null,
    manaCost: draft.manaCost ?? null,
    colors: draft.colors ?? [],
    supertypes: draft.supertypes ?? [],
    types: draft.types,
    subtypes: draft.subtypes ?? [],
    power: draft.power ?? null,
    toughness: draft.toughness ?? null,
    keywords: draft.keywords ?? [],
    toxic: draft.toxic ?? 0,
    dredge: draft.dredge ?? 0,
    text: draft.text ?? "",
    targets: draft.targets ?? [],
    castModal: draft.castModal ?? null,
    additionalCost: draft.additionalCost ?? null,
    kicker: draft.kicker ?? null,
    splice: draft.splice ?? null,
    overload:
      draft.overload ??
      (draft.cleave !== undefined
        ? { ...draft.cleave, keyword: "cleave" }
        : draft.mutate !== undefined
          ? { cost: draft.mutate, keyword: "mutate", targets: [MUTATE_TARGET], effect: { kind: "sequence", effects: [] } }
          : draft.bestow !== undefined
            ? {
                ...(typeof draft.bestow === "string" ? { cost: draft.bestow } : draft.bestow),
                keyword: "bestow",
                targets: [BESTOW_TARGET],
                effect: { kind: "sequence", effects: [] },
              }
            : null),
    freeCastIf: draft.freeCastIf ?? null,
    alternativeCost: draft.alternativeCost ?? null,
    convoke: draft.convoke ?? false,
    improvise: draft.improvise ?? false,
    becomesDayAsEnters: draft.becomesDayAsEnters ?? false,
    delve: draft.delve ?? false,
    assist: draft.assist ?? false,
    opponentChoosesTargets: draft.opponentChoosesTargets ?? [],
    selfCostReduction: draft.selfCostReduction ?? null,
    costPerExtraTarget: draft.costPerExtraTarget ?? null,
    targetCostReduction: draft.targetCostReduction ?? null,
    targetCostIncrease: draft.targetCostIncrease ?? null,
    casualty: draft.casualty ?? null,
    conspire: draft.conspire ?? false,
    effect: draft.effect ?? null,
    resolve: draft.resolve ?? null,
    activated: draft.activated ?? [],
    triggered: draft.triggered ?? [],
    static: [...(draft.static ?? []), ...loyaltyStatic, ...defenseStatic],
    revealsOwnLibraryTop: draft.revealsOwnLibraryTop ?? false,
    looksAtOwnLibraryTop: draft.looksAtOwnLibraryTop ?? false,
    controlEnchanted: draft.controlEnchanted ?? false,
    castOnlyIf: draft.castOnlyIf ?? null,
    asCast: draft.asCast ?? [],
    splitSecond: draft.splitSecond ?? false,
    asTransformsInto: draft.asTransformsInto ?? null,
    copyOnEnter: draft.copyOnEnter ?? null,
    becomesOnEnter: draft.becomesOnEnter ?? null,
    exchangeTextOnEnter: draft.exchangeTextOnEnter ?? null,
    shufflesIntoLibraryInstead: draft.shufflesIntoLibraryInstead ?? false,
    devour: draft.devour ?? null,
    amplify: draft.amplify ?? null,
    tribute: draft.tribute ?? null,
    chooseCreatureTypeOnEnter: draft.chooseCreatureTypeOnEnter ?? false,
    chooseCreatureTypeMenu: draft.chooseCreatureTypeMenu ?? null,
    spendOnlyManaFrom: draft.spendOnlyManaFrom ?? null,
    chooseCardNameOnEnter: draft.chooseCardNameOnEnter ?? null,
    chooseOnEnter: draft.chooseOnEnter ?? readAheadChoices(draft),
    chooseOnEnterLook: draft.chooseOnEnterLook ?? null,
    choosePlayerOnEnter: draft.choosePlayerOnEnter ?? null,
    choosePermanentOnEnter: draft.choosePermanentOnEnter ?? null,
    loyalty,
    defense,
    flashback: draft.flashback ?? null,
    mayhem: draft.mayhem ?? null,
    rebound: draft.rebound ?? false,
    cipher: draft.cipher ?? false,
    aftermath: draft.aftermath ?? false,
    fuse: draft.fuse ?? false,
    sneak: draft.sneak ?? null,
    webSlinging: draft.webSlinging ?? null,
    emerge: draft.emerge ?? null,
    harmonize: draft.harmonize ?? null,
    retrace: draft.retrace ?? false,
    madness: draft.madness ?? null,
    discardedByOpponentEnters: draft.discardedByOpponentEnters ?? null,
    miracle: draft.miracle ?? null,
    foretell: draft.foretell ?? null,
    plot: draft.plot ?? null,
    warp: draft.warp ?? null,
    blitz: draft.blitz ?? null,
    dash: draft.dash ?? null,
    impending: draft.impending ?? null,
    freerunning: draft.freerunning ?? null,
    evoke: draft.evoke ?? null,
    prototype: draft.prototype ?? null,
    morph: draft.morph ?? null,
    suspend: draft.suspend ?? null,
    cycling: draft.cycling ?? null,
    escape: draft.escape ?? null,
    chapters: draft.chapters ?? null,
    readAhead: draft.readAhead === true,
    faces: draft.faces ?? null,
    cantBeCountered: draft.cantBeCountered ?? false,
    flashThenSacrifice: draft.flashThenSacrifice === true,
    commanderTaxAsLife: draft.commanderTaxAsLife ?? false,
    exileOnResolve: draft.exileOnResolve ?? false,
    shuffleIntoLibraryOnResolve: draft.shuffleIntoLibraryOnResolve ?? false,
    countersPersistAcrossZones: draft.countersPersistAcrossZones ?? false,
    transform: draft.transform ?? false,
    flip: draft.flip === true,
    meldOf: draft.meldOf ?? null,
    meldCard: draft.meldCard === true,
    disturb: draft.disturb ?? null,
    adventure: draft.adventure ?? false,
    omen: draft.omen ?? false,
    prepareSpell: draft.prepareSpell ?? null,
    prepareSpellOnly: draft.prepareSpellOnly ?? false,
    split: draft.split ?? false,
    divided: draft.divided ?? null,
    pairings: draft.pairing === undefined ? [] : "kind" in draft.pairing ? [draft.pairing] : draft.pairing,
    canBeCommander: draft.canBeCommander ?? false,
    deckCopies: draft.deckCopies ?? null,
    rulebreaker: draft.rulebreaker ?? null,
    companion: draft.companion ?? null,
    beginsOnBattlefield: draft.beginsOnBattlefield ?? false,
    openingHandReveal: draft.openingHandReveal ?? null,
    mulliganHandAbility: draft.mulliganHandAbility ?? null,
    ...rareCardFields(draft),
  };
}

/** The fields a definition carries only when its card sets them, kept out of
 * `defineCard`'s literal to stay under its limit (see there). */
function rareCardFields(draft: CardDraft) {
  return {
    replicate: draft.replicate ?? null,
    ...(draft.sacrificeOnEnter !== undefined ? { sacrificeOnEnter: draft.sacrificeOnEnter } : {}),
    ...(draft.tokenName !== undefined ? { tokenName: draft.tokenName } : {}),
    ...(draft.alsoSubtypes !== undefined ? { alsoSubtypes: draft.alsoSubtypes } : {}),
    ...(draft.flashIf !== undefined ? { flashIf: draft.flashIf } : {}),
    ...(draft.maxX !== undefined ? { maxX: draft.maxX } : {}),
    ...(draft.xSpendOnly !== undefined ? { xSpendOnly: draft.xSpendOnly } : {}),
    ...(draft.minX !== undefined ? { minX: draft.minX } : {}),
    ...(draft.xIs !== undefined ? { xIs: draft.xIs } : {}),
    ...(draft.secretChoiceOnEnter === true ? { secretChoiceOnEnter: true as const } : {}),
    ...(draft.chooseNumberOnEnter === true ? { chooseNumberOnEnter: true as const } : {}),
    ...(draft.chooseOnEnterAtRandom === true ? { chooseOnEnterAtRandom: true as const } : {}),
    ...(draft.chooseOnEnterSharedByExiled === true ? { chooseOnEnterSharedByExiled: true as const } : {}),
    ...(draft.chooseTwoPlayersOnEnter === true ? { chooseTwoPlayersOnEnter: true as const } : {}),
    ...(draft.chooseOnEnterCount !== undefined && draft.chooseOnEnterCount > 1 ? { chooseOnEnterCount: draft.chooseOnEnterCount } : {}),
    ...(draft.chooseOnEnterBy !== undefined ? { chooseOnEnterBy: draft.chooseOnEnterBy } : {}),
    ...(draft.choosePlayerOnTransform !== undefined ? { choosePlayerOnTransform: draft.choosePlayerOnTransform } : {}),
    ...(draft.copyOnTransform !== undefined ? { copyOnTransform: draft.copyOnTransform } : {}),
    ...(draft.entersUnderChosenPlayer === true ? { entersUnderChosenPlayer: true as const } : {}),
    ...(draft.asTurnedFaceUp !== undefined ? { asTurnedFaceUp: draft.asTurnedFaceUp } : {}),
    ...(draft.asBecomesAttached !== undefined ? { asBecomesAttached: draft.asBecomesAttached } : {}),
    ...(draft.moreCycling !== undefined ? { moreCycling: draft.moreCycling } : {}),
    ...(draft.mayPlaySelf !== undefined ? { mayPlaySelf: draft.mayPlaySelf } : {}),
    ...(draft.castWhileSearchingLibrary !== undefined ? { castWhileSearchingLibrary: draft.castWhileSearchingLibrary } : {}),
    ...(draft.moreThanMeetsTheEye !== undefined ? { moreThanMeetsTheEye: draft.moreThanMeetsTheEye } : {}),
    ...(draft.cantBeCopied !== undefined ? { cantBeCopied: draft.cantBeCopied } : {}),
    ...(draft.compleated === true ? { compleated: true as const } : {}),
    ...(draft.colorsOutsideIdentity === true ? { colorsOutsideIdentity: true as const } : {}),
    ...(draft.chooseColorAsCommander === true ? { chooseColorAsCommander: true as const } : {}),
    ...(draft.cantSpendManaToCast === true ? { cantSpendManaToCast: true as const } : {}),
    ...(draft.discardAnyTime === true ? { discardAnyTime: true as const } : {}),
    ...(draft.attractionLights !== undefined ? { attractionLights: draft.attractionLights } : {}),
  };
}
