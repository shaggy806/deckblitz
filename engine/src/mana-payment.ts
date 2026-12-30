/**
 * Working out how to pay a mana cost: which permanents to tap, which face of
 * a dual to take, how much life a Phyrexian pip costs. All of it is a **pure**
 * read over a snapshot of the board — every function here returns a *plan*,
 * and nothing applies one. Carrying a plan out stays on `Game`
 * (`useManaSource`/`executePayment`), which remains the only writer of
 * `GameState`.
 *
 * That split is why this is its own module rather than another few hundred
 * lines of `game.ts`: the solver was the largest piece of the engine that
 * never needed to be a method, reaching for only four facts about the board.
 * {@link ManaPlanningView} names those four, so what the planner may know is
 * a declaration instead of whatever `this` happened to expose.
 */

import type { ActivatedAbility } from "./abilities.js";
import type { EffectSpec, ManaListSpec } from "./effects.js";
import { COLORS, MANA_TYPES, differentManaSplits, manaValue, poolCounts, poolEntry, poolSize, poolTotal, unitCount } from "./mana.js";
import type { Color, HybridOption, HybridPip, ManaCost, ManaFromSpec, ManaType, ManaUnit, SpendUnitAs, WideSpendAs } from "./mana.js";
import type { ObjectId } from "./primitives.js";

/** One possible output of a single mana-ability activation: `fixed` is the
 * concrete mana it makes, `anyColor` is how many "one mana of any colour"
 * units it adds on top (Arcane Signet, Command Tower, Treasure). `pain` is the
 * damage the source deals to its controller when this option is used (a
 * painland's coloured option — Karplusan Forest); `lifeCost` is a `Pay N life`
 * on the ability's cost (a trikeland); both 0 for the ordinary case. */
export interface ManaOption {
  readonly fixed: readonly ManaType[];
  readonly anyColor: number;
  readonly pain: number;
  readonly lifeCost: number;
  /**
   * Generic mana this activation *costs* — a Signet's "{1}, {T}: Add {B}{R}",
   * an Odyssey filter land's "{1}, {T}: Add {G}{G}, {G}{U}, or {U}{U}",
   * Prismatic Lens's "{1}, {T}: Add one mana of any color".
   *
   * These are "converter" sources: colour-fixing, often net-positive in
   * count, and unlike everything else here they can't pay for themselves.
   * See `planManaPayment`, which funds a converter from other sources (never
   * from itself, so nothing is circular) and activates it after them.
   */
  readonly genericCost: number;
  /**
   * The pips of one or two types this activation *costs*, each paid with any
   * type it lists: a coloured or `{C}` pip is one type (Ceta Disciple's
   * `{G}`), a two-colour hybrid pip two (a Shadowmoor filter land's `{G/U}`).
   * Funded like `genericCost`, from another source and never this one; a
   * source with one is a converter too. Absent for none.
   */
  readonly hybridCost?: readonly (readonly ManaType[])[];
  /**
   * The provenance stamped on every unit this activation makes — a spend
   * restriction, a spend rider, a "doesn't empty" permission (rule 106.6b /
   * 106.12). Resolved here rather than at spend time because the pieces that
   * aren't printed (the creature type named as the permanent entered, the
   * commander's types) are read off the board, and the board is what this is
   * looking at.
   *
   * The planner reads `tag.restriction` to avoid tapping a source whose mana
   * couldn't pay for the thing being paid for — otherwise it would produce
   * mana and then be refused it.
   */
  readonly tag?: Omit<ManaUnit, "type">;
  /**
   * Narrows the `anyColor` units to these types — "X mana in any combination
   * of {U} and/or {R}" (Vivi Ornitier) is `anyColor: X, anyColorOf: ["U",
   * "R"]`, each unit chosen independently as it's spent. Absent means the
   * five colours, as for Arcane Signet.
   *
   * This is what keeps a *live* amount affordable to plan with: enumerating
   * every split of X mana over two colours is X+1 options, and X is a
   * creature's power, which a token stack or a doubling effect can make
   * enormous. The compressed form is one option whatever X is.
   */
  readonly anyColorOf?: readonly ManaType[];
  /**
   * The ability doesn't have `{T}` in its cost (Vivi Ornitier's "{0}: Add
   * …"), so using it leaves the permanent untapped — and a tapped or
   * summoning-sick permanent can still use it. Only ever admitted together
   * with {@link ManaOption.oncePerTurn}, which is what makes "one activation
   * per payment" true of it.
   */
  readonly untapped?: true;
  /** "Activate only once each turn" (rule 602.5g): the ability's index on its
   * permanent, recorded as used when the payment is carried out. */
  readonly oncePerTurn?: number;
  /** "If this ability has been activated four or more times this turn"
   * (Initiates of the Ebon Hand): the ability's index on its permanent, its
   * activation journaled when the payment uses it and its `rider` reading
   * the count. */
  readonly countsActivation?: number;
  /** What else the mana ability does — `add-mana`'s `also` — applied when
   * the payment uses it. */
  readonly rider?: EffectSpec;
  /** What the mana ability does before its mana — `add-mana`'s `first`
   * (Empowered Autogenerator's charge counter) — applied when the payment
   * uses it, ahead of the mana it adds. */
  readonly first?: EffectSpec;
  /** The extra mana triggered mana abilities add as this source is tapped
   * (rule 605.1b), one entry per unit — those units are theirs, not this
   * source's (see `ManaOrigin`), and carry none of its `tag` (Mirari's Wake's
   * and Kinnan's rulings: the source's restrictions and riders don't apply
   * to them). A unit with a `type` is one of the last entries of `fixed`, in
   * order; one without is one of the `anyColor` units. */
  readonly extras?: readonly ManaExtraUnit[];
  /** Counters the activation puts on the source as its cost (Wall of Roots'
   * "Put a -0/-1 counter on this creature") — `AbilityCost.addCounter`, put
   * on when the payment uses it. */
  readonly counterCost?: { readonly kind: string; readonly count: number };
  /** Extra units this payment can't spend, so not counted among the option's
   * mana: they're still made as the source is tapped, and float. See
   * {@link optionKeepingExtras}. */
  readonly floating?: readonly ManaExtraUnit[];
  /** The other permanents the activation taps as its cost — "Tap an untapped
   * legendary creature you control: Add one mana of any color" (Relic of
   * Legends), "{T}, Tap an untapped creature you control" (Springleaf Drum)
   * — picked as the sources are listed (`Game.manaSources`). Two options of one
   * list share only what is a source there itself (Sol Ring, tapped for its own
   * mana or for Urza's), which a plan taps once. A token stack's id appears once
   * per token it gives. Tapped when the payment uses it. */
  readonly tapsOthers?: readonly ObjectId[];
  /** All that `tapsOthers` could be instead, the least useful first, what
   * another option picked and what has mana of its own to make with the rest:
   * {@link searchPayment} chooses for itself. */
  readonly tapsFrom?: readonly ObjectId[];
  /** Nobody was left to pick for `tapsOthers`, or the one picked is tapped for
   * the cost being paid: for {@link searchPayment} alone, which picks another. */
  readonly lastTry?: true;
  /** One of `tapsOthers` would make mana by its own tap: used after what gives
   * nothing up ({@link priceOf}). A Treasure isn't one, which its own mana
   * would use up. */
  readonly tapsSource?: true;
  /** What making it by hand takes, in a payment only asked about
   * (`Game.handManaSources`): one of these permanents or cards, or every card of
   * the `hand`. None of them is there to be paid for, or with. */
  readonly takes?: readonly ObjectId[] | "hand";
  /** The activation sacrifices the source ("{T}, Sacrifice this artifact: Add
   * …", a Treasure). The option's own, since a permanent may have an ability
   * that does beside one that doesn't: Crystal Vein, or a Treasure under Jaheira,
   * Friend of the Forest. */
  readonly sacrifices?: true;
}

/** `o` with only the extra units `keep` admits counted toward a payment; the rest
 * still made, and left floating ("spend only mana produced by creatures": the
 * extra {G} an Aura's trigger adds as a creature taps isn't that) — unless they
 * were the player's to decline ({@link ManaExtraUnit.may}), since mana this
 * payment can't spend is no reason to take them. */
export function optionKeepingExtras(o: ManaOption, keep: (extra: ManaExtraUnit) => boolean): ManaOption {
  const extras = o.extras ?? [];
  const left = extras.filter((extra) => !keep(extra));
  if (left.length === 0) return o;
  const floating = left.filter((extra) => extra.may !== true);
  const kept = extras.filter(keep);
  const typed = extras.filter((extra) => extra.type !== undefined).length;
  const { extras: _extras, ...rest } = o;
  return {
    ...rest,
    fixed: [
      ...o.fixed.slice(0, o.fixed.length - typed),
      ...kept.flatMap((extra) => (extra.type === undefined ? [] : [extra.type])),
    ],
    anyColor:
      o.anyColor - (extras.length - typed) + kept.filter((extra) => extra.type === undefined).length,
    ...(kept.length > 0 ? { extras: kept } : {}),
    ...(floating.length > 0 ? { floating } : {}),
  };
}

/** `o` for a payment that nothing its source makes itself may be spent on
 * ("spend this mana only to cast a creature spell"), but what triggered mana
 * abilities add may, being free of that (the rulings of Kinnan and Mirari's
 * Wake): only those units count, and `source`'s own are made with them and left
 * floating. */
export function optionOfExtras(o: ManaOption, source: ObjectId, preferred: readonly ManaType[]): ManaOption {
  const extras = o.extras ?? [];
  const typed = extras.flatMap((extra) => (extra.type === undefined ? [] : [extra.type]));
  const flexible = extras.length - typed.length;
  const own = [
    ...o.fixed.slice(0, o.fixed.length - typed.length),
    ...Array<ManaType>(o.anyColor - flexible).fill(defaultUnitOf(o, preferred)),
  ];
  const { tag, ...rest } = o;
  return {
    ...rest,
    fixed: typed,
    anyColor: flexible,
    floating: [...(o.floating ?? []), ...own.map((type) => ({ from: source, type, ...(tag !== undefined ? { tag } : {}) }))],
  };
}

/** One unit of a {@link ManaOption.extras}: whose it is, and its type when
 * that's fixed. */
export interface ManaExtraUnit {
  /** The triggered ability's permanent; among {@link ManaOption.floating}, the
   * mana source itself for a unit of its own ({@link optionOfExtras}). */
  readonly from: ObjectId;
  readonly type?: ManaType;
  /** The extra's own "spend this mana only to …" (Snowfall) and the like, as
   * {@link ManaOption.tag} is the source's. */
  readonly tag?: Omit<ManaUnit, "type">;
  /** "May add": the player's to decline (Snowfall). */
  readonly may?: true;
}

/** {@link ManaPlanStep.extraTagOf} for these extras, spreadable. */
function extraTagsOf(extras: readonly ManaExtraUnit[]): { readonly extraTagOf?: Record<ObjectId, Omit<ManaUnit, "type">> } {
  const tagged = extras.filter((e) => e.tag !== undefined);
  return tagged.length === 0 ? {} : { extraTagOf: Object.fromEntries(tagged.map((e) => [e.from, e.tag])) as Record<ObjectId, Omit<ManaUnit, "type">> };
}

/** Whether one of `o`'s flexible units can be `m`. */
export function anyUnitMakes(o: ManaOption, m: ManaType): boolean {
  if (o.anyColor === 0) return false;
  return o.anyColorOf === undefined ? m !== "C" : o.anyColorOf.includes(m);
}

/** The type a flexible unit of `o` takes when nothing asks for a particular
 * one — generic, or surplus left floating: the first of `preferred` (the
 * payer's deck colours, best first) the source can make. "Any colour" is one
 * of the five colours (rule 106.1b), never `{C}`; a narrowed source has to
 * make one of its own types, since the card can't make anything else. */
function defaultUnitOf(
  o: { readonly anyColorOf?: readonly ManaType[] },
  preferred: readonly ManaType[],
): ManaType {
  const makes = o.anyColorOf ?? COLORS;
  return preferred.find((m) => makes.includes(m)) ?? makes[0];
}

/** Whether mana with this tag may pay an ability's cost, a converter's among
 * them: unrestricted, or deny-list mana ("can't be spent to cast nonartifact
 * spells"). */
const paysAbilities = (tag: Omit<ManaUnit, "type"> | undefined): boolean =>
  tag?.restriction === undefined || tag.restriction.notSpell !== undefined;

/** One of `player`'s permanents that can produce mana right now. `options` is
 * the set of alternative single-activation outputs — one tap picks one of them
 * (rule 605.1a): a basic land has one option, a dual land offers "{R}" or
 * "{G}", a Chromatic-Lantern'd basic offers its own colour or "any colour". */
export interface ManaSource {
  readonly id: ObjectId;
  /** A stack of tokens, each with the ability (seventeen Soldiers under
   * Cryptolith Rite): how many may be used, one a step. Absent: one permanent. */
  readonly count?: number;
  /** The most mana it adds to what the others make, where that is less than it
   * makes: none, for Urza's use of Sol Ring, which makes no less by itself.
   * Counted by what bounds the largest X. */
  readonly adds?: number;
  readonly isLand: boolean;
  /** A creature, whose tapping costs an attack or a block: generic mana
   * reaches for one last. Absent reads as not one. */
  readonly isCreature?: boolean;
  readonly options: readonly ManaOption[];
  /** A snow permanent: the mana it makes can pay an `{S}` pip (rule
   * 107.4h). Absent reads as not one. */
  readonly snow?: boolean;
  /** Tapping it for mana gives up a better use this turn — a hideaway land
   * with its card waiting (`Game.holdsFreeSpell`): reached for after every
   * other source, the last resorts included, and still taken if nothing
   * else pays. Absent reads as not. */
  readonly reserved?: boolean;
  /** Its tap has another use — a `{T}` ability that isn't a mana ability
   * (Homeward Path's "each player gains control of all creatures they own",
   * Rogue's Passage): tapped for mana, that use is gone for the round, so
   * generic mana reaches for it after a source the rest of the hand needs no
   * more than it. Absent reads as not. */
  readonly otherUse?: boolean;
}

/** One entry of a mana-payment plan: activate `source`, adding the concrete
 * `mana` list to the pool; `sacrifice` if it's a Treasure-style ability;
 * `pain` damage / `lifeCost` life paid by the controller (a painland's or
 * trikeland's coloured tap). */
export interface ManaPlanStep {
  readonly source: ObjectId;
  readonly mana: readonly ManaType[];
  readonly sacrifice: boolean;
  readonly pain: number;
  readonly lifeCost: number;
  /**
   * The exact mana this step spends from the pool before adding its own — a
   * Signet's `{1}`, resolved at planning time to the specific unit the plan
   * took from another source. Empty for every ordinary source.
   *
   * Spelled out rather than left as "one generic" because a colour-blind
   * deduction can consume a colour the spell still needs: two Islands, two
   * Swamps and an Azorius Signet paying `{3}{W}{U}` underflow if the Signet's
   * `{1}` eats an Island's `{U}`.
   */
  readonly spends: readonly ManaType[];
  /** The provenance to stamp on the mana this step makes — see
   * {@link ManaOption.tag}. */
  readonly tag?: Omit<ManaUnit, "type">;
  /** See {@link ManaOption.untapped}. */
  readonly untapped?: true;
  /** See {@link ManaOption.oncePerTurn}. */
  readonly oncePerTurn?: number;
  /** See {@link ManaOption.countsActivation}. */
  readonly countsActivation?: number;
  /** See {@link ManaOption.rider}. */
  readonly rider?: EffectSpec;
  /** See {@link ManaOption.first}. */
  readonly first?: EffectSpec;
  /** Whose the extra units are (see {@link ManaOption.extras}): the last
   * `extraFrom.length` units of `mana` are theirs, one id per unit, and
   * carry no `tag` of this source's. */
  readonly extraFrom?: readonly ObjectId[];
  /** The {@link ManaExtraUnit.tag} of the extra units of each id in `extraFrom`
   * that has one (one permanent's extras from one tap are all alike: Snowfall's
   * two abilities never both trigger). */
  readonly extraTagOf?: Readonly<Record<ObjectId, Omit<ManaUnit, "type">>>;
  /** See {@link ManaOption.counterCost}. */
  readonly counterCost?: { readonly kind: string; readonly count: number };
  /** See {@link ManaOption.floating}. */
  readonly floating?: readonly ManaExtraUnit[];
  /** See {@link ManaOption.tapsOthers}. */
  readonly tapsOthers?: readonly ObjectId[];
  /** See {@link ManaOption.takes}. */
  readonly takes?: ManaOption["takes"];
}

/** One unit a plan has a source make: its type, and whose it is when a
 * triggered mana ability adds it ({@link ManaOption.extras}). */
interface PlannedUnit {
  readonly m: ManaType;
  readonly extra: ObjectId | undefined;
}

/** The step that uses `src` for `o`: `units` is all it makes, used or left
 * floating, `spends` what a converter's own cost takes from the pool. */
function planStep(src: ManaSource, o: ManaOption, units: readonly PlannedUnit[], spends: readonly ManaType[]): ManaPlanStep {
  const extra = units.filter((u) => u.extra !== undefined);
  return {
    source: src.id,
    sacrifice: o.sacrifices === true,
    pain: o.pain,
    lifeCost: o.lifeCost,
    spends,
    // Its own units first, then the extra ones, which are `extraFrom`'s.
    mana: [...units.filter((u) => u.extra === undefined), ...extra].map((u) => u.m),
    ...(o.tag !== undefined ? { tag: o.tag } : {}),
    ...(o.untapped !== undefined ? { untapped: o.untapped } : {}),
    ...(o.oncePerTurn !== undefined ? { oncePerTurn: o.oncePerTurn } : {}),
    ...(o.countsActivation !== undefined ? { countsActivation: o.countsActivation } : {}),
    ...(o.rider !== undefined ? { rider: o.rider } : {}),
    ...(o.first !== undefined ? { first: o.first } : {}),
    ...(extra.length > 0 ? { extraFrom: extra.map((u) => u.extra as ObjectId) } : {}),
    ...extraTagsOf(o.extras ?? []),
    ...(o.counterCost !== undefined ? { counterCost: o.counterCost } : {}),
    ...(o.floating !== undefined ? { floating: o.floating } : {}),
    ...(o.tapsOthers !== undefined ? { tapsOthers: o.tapsOthers } : {}),
    ...(o.takes !== undefined ? { takes: o.takes } : {}),
  };
}

/** A fully-worked-out way to pay a cost: which sources to tap ({@link
 * ManaPlanStep}), how much life to pay for Phyrexian pips, and the cost with
 * every hybrid pip resolved to a concrete colour / generic amount — which is
 * what {@link Game.spendFromPool} actually deducts. */
export interface ManaPayment {
  readonly steps: readonly ManaPlanStep[];
  readonly life: number;
  /** How much of `life` paid no Phyrexian symbol ({@link withLifeForPips}):
   * what compleated (rule 702.150a) doesn't count. */
  readonly lifeRather?: number;
  readonly resolved: ManaCost;
  /** What was tapped toward the cost itself, not for mana ({@link
   * searchPayment}'s `tappers`): `resolved` is what they left. */
  readonly taps?: readonly CostTap[];
  /** What this payment is for, so restricted mana knows whether it may pay
   * (rule 106.6b) and a spend rider knows what it was spent on. Carried on
   * the payment rather than passed to {@link Game.executePayment} separately,
   * so no caller has to remember to thread it twice. */
  readonly purpose: ManaPurpose;
}

/**
 * What a mana payment is being made for — the thing a restriction like
 * "spend this mana only to cast a creature spell" is tested against.
 *
 * `null` means "no particular spell or ability" (a ward tax probe, a cost
 * check with nothing concrete behind it). Restricted mana never pays for
 * that: there is no printed restriction that a nameless payment satisfies,
 * and treating unknown as permitted is the failure mode where the
 * restriction quietly does nothing.
 */
export type ManaPurpose =
  /** A spell being cast. `card` is still in its pre-cast zone at payment
   * time, so a filter over it reads printed characteristics — which is
   * exactly what "a creature spell" means. */
  | {
      readonly kind: "cast";
      readonly card: ObjectId;
      /** The face being cast, when it isn't the card's front (an Adventure,
       * a split half, a modal back face): a restriction reads that face's
       * characteristics (rule 715.3 — Bathe in Gold is an instant, not the
       * Dragon creature card it's on, so Haven of the Spirit Dragon's
       * Dragon-only mana can't pay for it). */
      readonly face?: number;
      /** Cast for its bestow cost (rule 702.103b): a restriction reads it as
       * the Aura spell it is, not the creature card. */
      readonly bestow?: true;
      /** Cast for its disturb cost: "spend this mana only to pay a disturb
       * cost" (`ManaSpendPurpose`); or for flashback, what "spells with
       * flashback" reads whichever way it has it (`ManaCastFrom`). */
      readonly via?: "disturb" | "flashback";
      /** With its kicker paid (rule 702.33d): "to cast kicked spells". */
      readonly kicked?: true;
      /** Cast face down (`via: "face-down"`, rule 708.4): "to cast face-down
       * spells" (`"face-down-spell"`). */
      readonly faceDown?: true;
      /** The total cost being paid has `{X}` in it — an alternative cost's or
       * a kicker's counts, and a mana cost's doesn't when an alternative cost
       * replaced it (Rosheen Meanderer's ruling). */
      readonly xCost?: true;
      /** The total cost being paid has `{C}` in it (`"cost-with-c"`). */
      readonly cCost?: true;
      /** Cast for its own alternative cost, which says "spend only mana
       * produced by Treasures to cast it this way" (Security Rhox —
       * `alternativeCost.spendOnlyManaFrom`): only mana whose origin matches
       * pays, as a card's own `spendOnlyManaFrom` does for every cast. */
      readonly onlyFrom?: ManaFromSpec;
    }
  /** An activated ability of `source` being paid for. */
  | {
      readonly kind: "ability";
      readonly source: ObjectId;
      /** Which of its abilities — what a `spendManaAs` static's `activating:
       * "granted"` asks about (Drana and Linvala's "to activate those
       * abilities"). */
      readonly ability?: ActivatedAbility;
      /** The X it's activated with, for a "pay X life" beside the mana. */
      readonly x?: number;
    }
  /** Neither: something a restriction names (`"turn-face-up"`, `"unlock-door"`,
   * `"foretell"`, `"cumulative-upkeep"`), or a cost with `{X}` or `{C}` in it
   * that's neither a spell's nor an ability's (`"other"` — a suspend cost, one
   * asked for as something resolves). `xCost` and `cCost` as a cast's. */
  | {
      readonly kind: "special";
      readonly action: "turn-face-up" | "unlock-door" | "foretell" | "cumulative-upkeep" | "other";
      /** A `"turn-face-up"`'s way (rules 702.37e, 702.168d, 701.40b, 701.58b):
       * a morph or megamorph cost, a disguise cost, or a manifested or cloaked
       * permanent's mana cost. */
      readonly faceUpBy?: "morph" | "disguise" | "manifest" | "cloak";
      readonly xCost?: true;
      readonly cCost?: true;
    }
  | null;

/**
 * Everything the planner may look at: floating mana, life, what can make mana
 * right now, and whether a given unit is allowed to pay for the thing being
 * paid for (rule 106.6b). Built by `Game.manaPlanningView`.
 *
 * A snapshot rather than a live handle — planning never mutates, so nothing
 * here can go stale mid-plan, and `sources` is resolved once per payment
 * instead of once per hybrid-pip trial the way it was as a method call.
 */
export interface ManaPlanningView {
  /** Unfiltered floating mana; {@link ManaPlanningView.canPay} decides which
   * of it this payment may actually touch. */
  readonly pool: readonly ManaUnit[];
  /** The payer's current life, which caps what a painland option or a
   * Phyrexian pip is allowed to cost them — less any life the same cost
   * already spends outside the mana (Liesa's commander tax), so it can be 0. */
  readonly life: number;
  /** The payer can't pay life at all (rule 119.8 — "players can't lose life
   * this turn"): no Phyrexian pip is paid with life and no `Pay N life` mana
   * option is taken. A painland's damage is still fine — it's dealt, and
   * simply changes nothing. */
  readonly cantPayLife?: boolean;
  /** No Phyrexian pip is paid with life, though a mana ability's own life
   * cost still is (Karn's Sylex: "abilities that aren't mana abilities"). */
  readonly cantPayLifeForPips?: boolean;
  /** The payer is at a quarter of the game's starting life or less (10 in
   * Commander): a Treasure goes before a point of life, where above that the
   * point of life goes first. Absent reads as not. */
  readonly lowLife?: boolean;
  /** How many Phyrexian pips the payer chose to pay with 2 life each (rule
   * 107.4f — the action's `phyrexianLife`), taken before any mana is
   * tried for them; as many as their life allows. Absent: life pays a
   * Phyrexian pip only when mana can't. */
  readonly phyrexianLife?: number;
  /** "For each {B} in a cost, you may pay 2 life rather than pay that mana"
   * (K'rrik): the colours this payer's permanents say that of
   * ({@link withLifeForPips}). */
  readonly lifeForPips?: readonly Color[];
  /** Every permanent that could produce mana right now. */
  readonly sources: readonly ManaSource[];
  /** How many permanents an id stands for, a token stack's tokens: what a mana
   * ability that taps others may tap of it. Absent: one of each. */
  tokens?(id: ObjectId): number;
  /** Rule 106.6b: may this unit pay for what this payment is for? Closes over
   * the purpose, so the planner never has to carry it. */
  canPay(unit: ManaUnit): boolean;
  /**
   * The colours to make, best first, when the cost leaves the choice open (a
   * generic pip paid by a dual land or a Command Tower): the payer's deck
   * colours. Without it a dual land paying `{1}` made whichever colour its
   * card lists first — white, as often as not, in a deck with no white cards.
   */
  readonly preferred: readonly ManaType[];
  /**
   * The costs of the payer's other cards — the rest of their hand and their
   * commanders waiting in the command zone. Generic mana is paid from the
   * source whose colours the ones still castable after this payment want
   * least (their mana value within the sources left), so a `{2}` isn't paid
   * with the only Islands while a `{1}{U}` waits in hand (a bug report,
   * 2026-10-06: Fervor tapped both Islands, and Roiling Dragonstorm couldn't
   * be cast). A nine-drop's pips don't count: it can't be cast with what's
   * left anyway (the user's refinement). Absent: list order, as before.
   */
  readonly keepCosts?: readonly ManaCost[];
  /**
   * An effect lets this payment spend mana "as though it were mana of any
   * color" (`"any-color"` — Haldan, Avid Arcanist, Chromatic Orrery) or
   * "mana of any type" (`"any-type"` — Gonti, Canny Acquisitor; rule
   * 118.14: any colour *or* colourless). See {@link costAsSpendable}.
   */
  readonly spendAs?: WideSpendAs;
  /** As `spendAs`, but for the symbols of `pips` alone — a spell's mana cost,
   * its additional costs still paid normally (North Star's "to pay that
   * spell's mana cost"). See {@link costAsSpendableWithin}. */
  readonly spendAsWithin?: { readonly as: WideSpendAs; readonly pips: ManaCost };
  /** An effect lets one type of mana be spent as a colour it isn't (Sunglasses
   * of Urza, Abstruse Appropriation). See {@link pipsAsSpendable}. */
  readonly spendUnits?: readonly SpendUnitAs[];
  /** "You may spend other mana only as though it were colorless mana" beside
   * "you may spend **this colour's** mana as though it were mana of any color"
   * (Celestial Dawn's white): see {@link costAsOnlyColorless}. Set, it
   * outweighs `spendAs` and `spendUnits` (rule 101.2). */
  readonly onlyAsColorless?: Color;
}

/** The more generous of two spending permissions (either may be absent):
 * `"any-type"` covers everything `"any-color"` does. */
export function widerSpendAs(a: WideSpendAs | undefined, b: WideSpendAs | undefined): WideSpendAs | undefined {
  if (a === "any-type" || b === "any-type") return "any-type";
  return a ?? b;
}

/**
 * `cost` as a payment allowed `spendAs` sees it: the pips any unit may pay
 * folded into generic — every coloured pip, and with `"any-type"` every
 * `{C}` pip too. Rule 609.4b: this changes only *how* the cost may be paid,
 * not the cost and not what mana is actually spent, so it's applied at
 * planning and spending only (the spell keeps its real mana cost, and
 * `manaSpentColors` still records the units that paid). Hybrid pips are
 * left alone — {@link resolveHybridCost} lowers them first, to a coloured
 * pip this then folds the same way.
 */
export function costAsSpendable(cost: ManaCost, spendAs: WideSpendAs | undefined): ManaCost {
  if (spendAs === undefined) return cost;
  const colored = COLORS.reduce((n, c) => n + cost.colored[c], 0);
  const colorless = spendAs === "any-type" ? cost.colorless : 0;
  if (colored === 0 && colorless === 0) return cost;
  return {
    ...cost,
    generic: cost.generic + colored + colorless,
    colored: { W: 0, U: 0, B: 0, R: 0, G: 0 },
    colorless: cost.colorless - colorless,
  };
}

/**
 * `cost` as the payment `view` describes may pay it: {@link costAsSpendable}
 * for its `spendAs`, and first, for its `spendAsWithin`, only as many of the
 * cost's symbols as `pips` has of each kind — a coloured one of the mana
 * cost's colour, or any coloured one for each of its hybrid symbols, and
 * with `"any-type"` its `{C}` ones (the rest are an additional cost's, paid
 * normally). Rule 609.4b: how the cost may be paid, never the cost.
 */
export function costAsSpendableWithin(cost: ManaCost, view: Pick<ManaPlanningView, "spendAs" | "spendAsWithin">): ManaCost {
  const within = view.spendAsWithin;
  if (within === undefined || view.spendAs === "any-type") return costAsSpendable(cost, view.spendAs);  const colored = { ...cost.colored };
  let folded = 0;
  for (const c of COLORS) {
    const n = Math.min(colored[c], within.pips.colored[c]);
    colored[c] -= n;
    folded += n;
  }
  // A hybrid symbol of the mana cost was paid as one of its colours.
  let hybrid = within.pips.hybrid.length;
  for (const c of COLORS) {
    const n = Math.min(colored[c], hybrid);
    colored[c] -= n;
    hybrid -= n;
    folded += n;
  }
  const colorless = within.as === "any-type" ? Math.min(cost.colorless, within.pips.colorless) : 0;
  const narrowed: ManaCost = {
    ...cost,
    generic: cost.generic + folded + colorless,
    colored,
    colorless: cost.colorless - colorless,
  };
  return costAsSpendable(narrowed, view.spendAs);
}

/**
 * `cost` as a payer who "may pay 2 life rather than pay that mana" for each pip
 * of `colors` sees it (K'rrik): each such pip, a plain one first (the only way
 * it could be paid in life, so what a chosen number of life is put to before a
 * pip mana has more ways to pay), becomes one of that colour or 2 life. A hybrid
 * pip with that colour in it counts, since it may be paid as that colour (the
 * card's ruling), and generic mana never does: a generic half, or an {X} that
 * only that colour may pay (another of its rulings). Only a step of a payment: it
 * changes how the cost may be paid, never the cost. A Phyrexian symbol of that
 * colour becomes the same: paid as its colour and that in life, it pays no
 * Phyrexian symbol (702.150a).
 */
export function withLifeForPips(cost: ManaCost, colors: readonly Color[] | undefined): ManaCost {
  if (colors === undefined || colors.length === 0) return cost;
  const rather: HybridOption = { kind: "phyrexian", rather: true };
  const colored = { ...cost.colored };
  const plain: HybridPip[] = [];
  for (const color of colors) {
    const onX = Math.min(colored[color], cost.coloredOnX?.[color] ?? 0);
    for (let n = colored[color]; n > onX; n -= 1) plain.push([{ kind: "color", color }, rather]);
    colored[color] = onX;
  }
  const hybrid = cost.hybrid.map((pip): HybridPip => {
    if (!pip.some((o) => o.kind === "color" && colors.includes(o.color) && o.onX !== true)) return pip;
    return [...pip.filter((o) => o.kind !== "phyrexian"), rather];
  });
  return { ...cost, colored, hybrid: [...plain, ...hybrid] };
}

/**
 * `cost` as a payment allowed `units` sees it: each coloured pip one of them
 * covers becomes a hybrid pip of its own colour and the mana spent as it
 * (rule 609.4b), so {@link resolveHybridCost} settles it like any other, its
 * own colour first. A printed hybrid pip gains the same halves, and the
 * Phyrexian or twobrid halves it had stay. Only ever a step of a payment: what
 * the spell costs doesn't change, and a resolved payment has no hybrid left.
 */
export function pipsAsSpendable(cost: ManaCost, units: readonly SpendUnitAs[] | undefined): ManaCost {
  if (units === undefined || units.length === 0) return cost;
  // Mana from a snow source pays the pip as an `{S}` pip would (Draugr
  // Necromancer), so the planner picks snow sources for it.
  const extraFor = (color: Color): HybridOption[] =>
    units
      .filter((u) => u.unit !== color && (u.as === "any-color" || u.as === color))
      .map((u): HybridOption =>
        u.unit === "C" ? { kind: "colorless" } : u.unit === "snow" ? { kind: "snow" } : { kind: "color", color: u.unit },
      );
  const colored = { ...cost.colored };
  const widened: HybridPip[] = cost.hybrid.map((pip) => {
    const options = [...pip];
    for (const option of pip) {
      if (option.kind !== "color") continue;
      for (const extra of extraFor(option.color)) {
        const already = options.some(
          (o) => o.kind === extra.kind && (o.kind !== "color" || extra.kind !== "color" || o.color === extra.color),
        );
        if (!already) options.push(extra);
      }
    }
    return options;
  });
  for (const color of COLORS) {
    const extra = extraFor(color);
    if (extra.length === 0 || colored[color] === 0) continue;
    const symbols = colored[color] - (cost.coloredOnX?.[color] ?? 0);
    for (let i = 0; i < colored[color]; i += 1) {
      widened.push([{ kind: "color", color, ...(i >= symbols ? { onX: true as const } : {}) }, ...extra]);
    }
    colored[color] = 0;
  }
  return { ...cost, colored, hybrid: widened };
}

/**
 * `cost` as a payer sees it who "may spend `color` mana as though it were mana
 * of any color" and "may spend other mana only as though it were colorless
 * mana" (Celestial Dawn): a coloured pip, and a hybrid's coloured half, only
 * `color` mana pays; a `{C}` pip any mana but `color` pays (rule 118.14:
 * spent as colorless, it pays `{C}` too) — and `color` also, when the payer
 * may spend mana as though it were mana of any type. The "only" is a
 * restriction, so it outweighs a permission to spend other mana as a colour
 * (rule 101.2). Only a step of a payment: the cost and the mana spent stay
 * what they are (609.4b).
 */
export function costAsOnlyColorless(cost: ManaCost, color: Color, anyType: boolean): ManaCost {
  const coloredPips = COLORS.reduce((n, c) => n + cost.colored[c], 0);
  const colorlessPip: HybridPip = [
    { kind: "colorless" },
    ...COLORS.filter((c) => c !== color || anyType).map((c): HybridOption => ({ kind: "color", color: c })),
  ];
  const hybrid = cost.hybrid.map((pip): HybridPip => {
    const options: HybridOption[] = [];
    for (const option of pip) {
      // A `distinct` pip stays one (Emblazoned Golem's X under Celestial Dawn).
      const narrowed: readonly HybridOption[] =
        option.kind === "color" ? [{ ...option, color }] : option.kind === "colorless" ? colorlessPip : [option];
      for (const o of narrowed) {
        const already = options.some((x) => x.kind === o.kind && (x.kind !== "color" || o.kind !== "color" || x.color === o.color));
        if (!already) options.push(o);
      }
    }
    return options;
  });
  return {
    ...cost,
    colored: { W: 0, U: 0, B: 0, R: 0, G: 0, [color]: coloredPips },
    colorless: 0,
    hybrid: [...hybrid, ...Array.from({ length: cost.colorless }, () => colorlessPip)],
  };
}

/** `concrete` with one more pip paid by `option`, when it's one a payment can
 * simply add (a colour, or colorless or snow mana on a widened pip). */
function withOptionPaid(concrete: ManaCost, option: HybridOption): ManaCost | null {
  if (option.kind === "colorless") return { ...concrete, colorless: concrete.colorless + 1 };
  if (option.kind === "snow") return { ...concrete, snow: concrete.snow + 1 };
  if (option.kind !== "color") return null;
  return { ...concrete, colored: { ...concrete.colored, [option.color]: concrete.colored[option.color] + 1 } };
}

/**
 * The distinct outputs of activating `ability` on its own, when it's a mana
 * ability whose colour isn't fixed — `null` for every other ability, which is
 * the overwhelmingly common case.
 *
 * "Any combination of" (a short `oneOf` list) is enumerated exhaustively. "One
 * mana of any color" is enumerated as one option *per colour*, all `amount`
 * units the same: that's exactly right for the "N mana of any one color"
 * cards, and it keeps a five-colour source from producing 126 menu entries for
 * a rider nothing prints.
 */
export function standaloneManaChoices(
  ability: ActivatedAbility,
  /** The concrete colours a `oneOf` or a list read off the board names right
   * now — resolved by the caller, which has the board; see `Game.manaOneOf`. */
  oneOf: (mana: ManaListSpec) => readonly ManaType[],
  /** How much a *live* amount (Vivi Ornitier's power) comes to right now —
   * `null` when the caller can't size it, which offers the ability once
   * with the engine's default colour, as before live amounts existed. */
  liveAmount?: () => number | null,
): ManaType[][] | null {
  const effect = ability.effect;
  if (effect === null || effect.kind !== "add-mana") return null;
  const mana = effect.mana;
  if (mana !== "any-color" && typeof mana !== "object") return null;
  // "Add {W}{U}" has one outcome, so it's offered once — and so has "for
  // each color among permanents you control, add one mana of that color".
  if (typeof mana === "object" && ("all" in mana || "eachColorAmong" in mana)) return null;
  // "Two mana of different colors": an offer per pairing.
  if (typeof mana === "object" && "oneOf" in mana && mana.different !== undefined) {
    return typeof effect.amount === "number" ? differentManaSplits(oneOf(mana), effect.amount, mana.different) : null;
  }
  if (typeof effect.amount !== "number") {
    const amount = liveAmount?.() ?? null;
    if (amount === null || amount < 1) return null;
    // "Any color" is any one colour, however much is made.
    if (mana === "any-color") return COLORS.map((c) => Array<ManaType>(amount).fill(c));
    const colors = oneOf(mana);
    if (colors.length === 0) return null;
    // "X {G} or X {W}": all of one of them.
    if ("same" in mana && mana.same === true) return colors.map((c) => Array<ManaType>(amount).fill(c));
    // A live amount can be large, and every split of it is a separate menu
    // entry of `amount` units. Which split to float is the player's choice
    // (a 20-power Vivi floating ten of each), so every one is offered while
    // the whole list stays within a budget of units — for two colours, X up
    // to 22. Past that, offer just "all of one type" per type; the splits a
    // *payment* needs, the planner makes itself without this list.
    if (splitCount(colors.length, amount) * amount <= MAX_STANDALONE_UNITS) {
      return manaCombinations(colors, amount);
    }
    return colors.map((c) => Array<ManaType>(amount).fill(c));
  }
  if (effect.amount < 1) return null;
  if (mana === "any-color") {
    return COLORS.map((c) => Array<ManaType>(effect.amount as number).fill(c));
  }
  if ("same" in mana && mana.same === true) {
    return oneOf(mana).map((c) => Array<ManaType>(effect.amount as number).fill(c));
  }
  // The same budget as a live amount's: Cascading Cataracts' "five mana in any
  // combination of colors" is 126 splits, so all of one type per type, and
  // `standaloneManaSplit` asks for the rest.
  const colors = oneOf(mana);
  if (splitCount(colors.length, effect.amount) * effect.amount > MAX_STANDALONE_UNITS) {
    return colors.map((c) => Array<ManaType>(effect.amount as number).fill(c));
  }
  return manaCombinations(colors, effect.amount);
}

/**
 * `option` as a mana replacement makes it — "if you tap a permanent for mana,
 * it produces twice as much of that mana instead" (Mana Reflection), `times`
 * being every such multiplier together. Each unit becomes `times` units of
 * its own type (rule 106.6a: whatever the mana carries, all of it does), so
 * an "any colour" unit becomes `times` of **one** colour: an option per
 * colour, or per split of several such units. Enumerating those splits is
 * kept small — past {@link MAX_MULTIPLIED_SPLITS} the option is left out of
 * the auto-payer, and the ability is activated by hand. Called before any
 * triggered mana ability's extras are added: they aren't multiplied (the
 * ruling).
 */
export function multipliedManaOption(option: ManaOption, times: number): ManaOption[] {
  const scale = (types: readonly ManaType[]): ManaType[] => types.flatMap((t) => Array<ManaType>(times).fill(t));
  if (option.anyColor === 0) return [{ ...option, fixed: scale(option.fixed) }];
  const colors = option.anyColorOf ?? COLORS;
  if (splitCount(colors.length, option.anyColor) > MAX_MULTIPLIED_SPLITS) return [];
  const { anyColorOf: _flexible, ...rest } = option;
  return manaCombinations(colors, option.anyColor).map((split) => ({
    ...rest,
    fixed: scale([...option.fixed, ...split]),
    anyColor: 0,
  }));
}

/**
 * The split a player picks for themselves when {@link standaloneManaChoices}
 * has too many to list — "X mana in any combination of …" with a live X, or
 * Cascading Cataracts' five, past {@link MAX_STANDALONE_UNITS}, offered there
 * as all of one type per type —
 * or `null` when the list has every split (or there's no split to pick). A
 * client asks how many of each and activates with those picks
 * (`activate-ability`'s `manaColors`, one per unit), which the engine takes
 * as it takes any listed variant's.
 */
export function standaloneManaSplit(
  ability: ActivatedAbility,
  oneOf: (mana: ManaListSpec) => readonly ManaType[],
  liveAmount: () => number | null,
): { readonly colors: readonly ManaType[]; readonly amount: number } | null {
  const effect = ability.effect;
  if (effect === null || effect.kind !== "add-mana") return null;
  const mana = effect.mana;
  if (typeof mana !== "object" || "all" in mana || "eachColorAmong" in mana) return null;
  if ("same" in mana && mana.same === true) return null;
  if ("different" in mana && mana.different !== undefined) return null;
  const amount = typeof effect.amount === "number" ? effect.amount : liveAmount();
  if (amount === null || amount < 1) return null;
  const colors = oneOf(mana);
  if (colors.length < 2 || splitCount(colors.length, amount) * amount <= MAX_STANDALONE_UNITS) return null;
  return { colors, amount };
}

/** See {@link multipliedManaOption}. */
const MAX_MULTIPLIED_SPLITS = 70;

/** What each card past the one wanting most of a colour adds to how much the
 * rest of the hand wants that colour kept (`keep`, in `planPayment`). */
const KEEP_EXTRA = 0.1;

/** The most mana units, summed over every "any combination of" split of a
 * live amount, offered as separate standalone activations — see
 * {@link standaloneManaChoices}. */
export const MAX_STANDALONE_UNITS = 512;

/** How many multisets of size `amount` there are over `kinds` types —
 * C(amount + kinds - 1, kinds - 1), stopping early once it's past any cap
 * anyone asks about, so a huge amount costs nothing to size. */
function splitCount(kinds: number, amount: number): number {
  let n = 1;
  for (let i = 1; i < kinds; i += 1) {
    n = (n * (amount + i)) / i;
    if (n > 1_000_000) return Infinity;
  }
  return Math.round(n);
}

/** Every multiset of size `amount` drawn from `colors` (order-independent,
 * "combinations with repetition") — Orcish Lumberjack's "three mana in any
 * combination of {R} and/or {G}" over `["R", "G"]`/`3` yields `[R,R,R]`,
 * `[R,R,G]`, `[R,G,G]`, `[G,G,G]`. Small by construction (a handful of
 * colours, a handful of mana), so no need to worry about blowup. needed-cards
 * P20 — `add-mana`'s `{ oneOf }` mana form. */
export function manaCombinations(colors: readonly ManaType[], amount: number): ManaType[][] {
  if (amount === 0) return [[]];
  const [first, ...rest] = colors;
  if (first === undefined) return [];
  if (rest.length === 0) return [Array<ManaType>(amount).fill(first)];
  const out: ManaType[][] = [];
  for (let useFirst = amount; useFirst >= 0; useFirst -= 1) {
    for (const tail of manaCombinations(rest, amount - useFirst)) {
      out.push([...Array<ManaType>(useFirst).fill(first), ...tail]);
    }
  }
  return out;
}
/**
 * Resolve every hybrid / twobrid / Phyrexian pip in `cost` to a concrete
 * payment, returning the pip-free cost plus the life owed for Phyrexian pips
 * (or `null` if a pip can't be paid at all). Greedy and auto-pilot: for each
 * pip, prefer a coloured half the player can still afford, then the twobrid
 * `{2}`, then paying 2 life — and never take yourself below 1 life. Each
 * tentative choice is re-checked against the running total with
 * {@link planManaPayment}.
 *
 * A cost carrying a `twobridReduction` — a generic reduction that outran the
 * generic part and is left for the `{2}` halves of twobrid pips paid
 * generically (the Spectral Procession ruling) — has every pip offered its
 * colour first, and the ones that can't be paid that way go generic after them
 * all, the reduction taken off. That is what keeps the answer "can this be
 * paid at all" right: the reduction only ever helps a generic half, so it's
 * best kept for the pips that have to be paid generically. Then any reduction
 * still spare pays a colour-paid pip's generic half outright, handing its land
 * back.
 *
 * The pips are settled in the cost's order and each in its symbol's, and where
 * that finds no way, once more so that they leave most for one another
 * ({@link leavingMostForOthers}): first come, one may have taken the mana (or
 * the reduction) another had no way without.
 */
export function resolveHybridCost(
  view: ManaPlanningView,
  cost: ManaCost,
  avoid?: ObjectId,
  exclude?: ObjectId,
): ReturnType<typeof settleHybrids> {
  const settled = settleHybrids(view, cost, avoid, exclude);
  if (settled !== null) return settled;
  const hybrid = leavingMostForOthers(cost.hybrid);
  if (hybrid.every((pip, i) => pip === cost.hybrid[i])) return null;
  return settleHybrids(view, { ...cost, hybrid }, avoid, exclude);
}

/**
 * `pips`, each taking first the mana the fewest of them could be paid with, and
 * those life can pay after the rest. Ulalek, Fused Atrocity's {C/W}{C/U}… take
 * their colours before the {C} all five could: in the printed order the first
 * four took four Wastes, and an Island was no use to the {C/G}. A pip this
 * changes nothing in is the same one.
 */
function leavingMostForOthers(pips: readonly HybridPip[]): readonly HybridPip[] {
  const isMana = (o: HybridOption): boolean => o.kind === "color" || o.kind === "colorless" || o.kind === "snow";
  const takes = (pip: HybridPip, what: HybridOption): boolean =>
    pip.some((o) => o.kind === what.kind && (o.kind !== "color" || what.kind !== "color" || o.color === what.color));
  const wanted = (what: HybridOption): number => pips.filter((pip) => takes(pip, what)).length;
  const turned = pips.map((pip) => {
    const mana = pip.filter(isMana);
    const leastFirst = [...mana].sort((a, b) => wanted(a) - wanted(b));
    return leastFirst.every((o, i) => o === mana[i]) ? pip : [...leastFirst, ...pip.filter((o) => !isMana(o))];
  });
  const lifePays = (pip: HybridPip): boolean => pip.some((o) => o.kind === "phyrexian");
  return [...turned.filter((pip) => !lifePays(pip)), ...turned.filter(lifePays)];
}

/** {@link resolveHybridCost}, the pips in the order `cost` has them. */
function settleHybrids(
  view: ManaPlanningView,
  cost: ManaCost,
  avoid: ObjectId | undefined,
  exclude: ObjectId | undefined,
): { concrete: ManaCost; life: number; lifeRather?: number } | null {
  if (cost.hybrid.length === 0) return { concrete: cost, life: 0 };

  let concrete: ManaCost = {
    generic: cost.generic,
    colored: { ...cost.colored },
    colorless: cost.colorless,
    snow: cost.snow,
    x: 0,
    hybrid: [],
  };
  let life = 0;
  const startingLife = view.life;

  // What's left of the reduction for the pips' generic halves.
  let spare = cost.twobridReduction ?? 0;
  const reduced = spare > 0;
  const genericHalf = (pip: HybridPip): number | undefined =>
    pip.find((o): o is Extract<HybridOption, { kind: "generic" }> => o.kind === "generic")?.amount;
  const inColour: { readonly pip: HybridPip; readonly color: Color }[] = [];
  const notInColour: HybridPip[] = [];

  let lifeFirst = view.phyrexianLife ?? 0;
  let lifeRather = 0;
  const rather = (pip: HybridPip): boolean => pip.some((o) => o.kind === "phyrexian" && o.rather === true);
  // A pip no colour pays: its generic half, less what's left of the reduction,
  // else 2 life. Whether either could.
  const payOtherwise = (pip: HybridPip): boolean => {
    const half = genericHalf(pip);
    if (half !== undefined) {
      const off = Math.min(half, spare);
      const trial: ManaCost = { ...concrete, generic: concrete.generic + half - off };
      if (planManaPayment(view, trial, avoid, exclude) !== null) {
        concrete = trial;
        spare -= off;
        return true;
      }
    }
    if (pip.some((o) => o.kind === "phyrexian") && view.cantPayLifeForPips !== true && view.cantPayLife !== true && startingLife - life - 2 >= 1) {
      life += 2;
      if (rather(pip)) lifeRather += 2;
      return true;
    }
    return false;
  };
  // Life by choice goes first on what mana couldn't pay anyway, so choosing
  // to pay some in life doesn't leave a pip of a colour they lack to take more.
  const noManaFor = (pip: HybridPip): boolean =>
    !pip.some((o) => {
      const trial = o.kind === "phyrexian" ? null : withOptionPaid(concrete, o);
      return trial !== null && planManaPayment(view, trial, avoid, exclude) !== null;
    });
  const pips =
    lifeFirst > 0 ? [...cost.hybrid.filter(noManaFor), ...cost.hybrid.filter((pip) => !noManaFor(pip))] : cost.hybrid;
  // "No more than one mana of each color may be spent this way" (Emblazoned
  // Golem): the colours the `distinct` pips have been paid with so far, each
  // closed to the rest of them, whichever of a pip's options paid it.
  const distinctUsed = new Set<Color>();
  const isDistinct = (pip: HybridPip): boolean => pip.some((o) => o.kind === "color" && o.distinct === true);
  for (const pip of pips) {
    const distinctPip = isDistinct(pip);
    // Paid with life by choice (rule 107.4f): any life they have, down to 0
    // if they choose (119.4).
    if (
      lifeFirst > 0 &&
      pip.some((o) => o.kind === "phyrexian") &&
      view.cantPayLife !== true &&
      view.cantPayLifeForPips !== true &&
      startingLife - life >= 2
    ) {
      life += 2;
      if (rather(pip)) lifeRather += 2;
      lifeFirst -= 1;
      continue;
    }
    let paid = false;
    for (const option of pip) {
      if (distinctPip && option.kind === "color" && distinctUsed.has(option.color)) continue;
      const trial = withOptionPaid(concrete, option);
      if (trial === null) continue;
      if (planManaPayment(view, trial, avoid, exclude) !== null) {
        concrete = trial;
        if (option.kind === "color") {
          inColour.push({ pip, color: option.color });
          if (distinctPip) distinctUsed.add(option.color);
        }
        paid = true;
        break;
      }
    }
    if (paid) continue;
    if (reduced) notInColour.push(pip);
    else if (!payOtherwise(pip)) return null;
  }
  for (const pip of notInColour) if (!payOtherwise(pip)) return null;
  for (const { pip, color } of inColour) {
    const half = genericHalf(pip);
    if (half === undefined || half > spare) continue;
    concrete = { ...concrete, colored: { ...concrete.colored, [color]: concrete.colored[color] - 1 } };
    spare -= half;
  }
  return { concrete, life, ...(lifeRather > 0 ? { lifeRather } : {}) };
}
/**
 * How the player behind `view` would pay `cost` from their mana sources, or
 * `null` if they can't.
 * `cost.hybrid` is ignored here — {@link resolveHybridCost} lowers hybrid
 * pips to concrete colour / generic needs before this runs.
 * Existing floating mana is spent first; then colored pips, then `{C}` pips,
 * then generic are covered in turn, tapping a fresh source only when the
 * already-tapped ones can't. A source that makes more than one mana (Sol
 * Ring) or "any colour" (Signet, Treasure) has its surplus applied to later
 * needs before another source is touched.
 */
export function planManaPayment(
  view: ManaPlanningView,
  rawCost: ManaCost,
  avoid?: ObjectId,
  exclude?: ObjectId,
): ManaPlanStep[] | null {
  // Mana only some spells may spend is the mana to spend on one of them, a
  // land's being good for anything: casting Wan Shi Tong (a Spirit) on eleven
  // lands, the payment took five Islands and left Séance Board's nine
  // Spirit-or-instant mana untapped (kept game G9TFZ, 2026-11-25: the Board
  // reached 26 soul counters and was tapped four times in 111 turns). Tried
  // first where this payment may use such a source; where it finds nothing,
  // the payment is planned as it was without it, so the preference never
  // fails a payment that would have worked.
  if (!restrictedFirst && view.sources.some((s) => isRestrictedSource(view, s))) {
    restrictedFirst = true;
    try {
      const first = planManaPaymentPlain(view, rawCost, avoid, exclude);
      if (first !== null) return first;
    } finally {
      restrictedFirst = false;
    }
  }
  return planManaPaymentPlain(view, rawCost, avoid, exclude);
}

/** Whether {@link planManaPayment} is on its restricted-first try: read by
 * `planManaPaymentOrdered`'s source orders. Set only around that one
 * synchronous call, so a nested plan (snow's) reads the same try. */
let restrictedFirst = false;

/** Whether every option of `source` this payment may use makes mana with a
 * spend restriction (rule 106.6): mana only some spells and abilities can
 * spend. A source with an unrestricted option (Plaza of Heroes' {C}) isn't. */
function isRestrictedSource(view: ManaPlanningView, source: ManaSource): boolean {
  let usable = false;
  for (const o of source.options) {
    if (o.tag?.restriction === undefined) return false;
    if (view.canPay({ type: "C", ...o.tag })) usable = true;
  }
  return usable;
}

function planManaPaymentPlain(
  view: ManaPlanningView,
  rawCost: ManaCost,
  avoid?: ObjectId,
  exclude?: ObjectId,
): ManaPlanStep[] | null {
  const plan = planManaPaymentAs(view, rawCost, avoid, exclude);
  if (plan !== null) return plan;
  // A plan takes the narrowest option that covers a pip and doesn't come back:
  // a Swamp with both {B} and an emblem's "{T}: Add {B}{B}{B}{B}" (Liliana of
  // the Dark Realms) would pay {B} and be spent, a cost of {2}{B} left unpaid.
  // Failing that way, try again with only such a source's richer option — one
  // making mana only some spells may be paid for with included, where this
  // payment may use it (rule 106.6): Eldrazi Temple's {C}{C} on a
  // Thought-Knot Seer's {3}{C}, not the {C} it makes for anything.
  let richer = false;
  const usable = (o: ManaOption): boolean => o.tag?.restriction === undefined || view.canPay({ type: "C", ...o.tag });
  const sources = view.sources.map((source) => {
    const options = source.options.filter((o) => !source.options.some((p) => isRicherOption(p, o) && usable(p)));
    if (options.length === source.options.length) return source;
    richer = true;
    return { ...source, options };
  });
  const fromRicher = richer ? planManaPaymentAs({ ...view, sources }, rawCost, avoid, exclude) : null;
  return fromRicher ?? planMatchingPips(view, rawCost, avoid, exclude);
}

/**
 * The last try at a payment, where every pass above found nothing: each of
 * them takes the pips in WUBRG order and never takes one back, so Fellwar Stone
 * (making {W} and {R}) and Silent Clearing ({W} or {B}) can't pay {W}{R}: the
 * Stone goes on the {W} for free and nothing is left for the {R}. Here the
 * coloured pips are matched to sources first ({@link matchPips}). It only runs
 * where nothing else did, so it can't change a payment that worked.
 *
 * All pips of one kind can't be misplaced, so such a cost is spared the pass.
 */
function planMatchingPips(
  view: ManaPlanningView,
  rawCost: ManaCost,
  avoid: ObjectId | undefined,
  exclude: ObjectId | undefined,
): ManaPlanStep[] | null {
  if (rawCost.snow > 0) return null;
  const cost = costAsSpendableWithin(rawCost, view);
  if (COLORS.filter((c) => cost.colored[c] > 0).length + (cost.colorless > 0 ? 1 : 0) < 2) return null;
  return (
    planManaPaymentOrdered(view, cost, avoid, exclude, "plain-first", false, true) ??
    (view.sources.some(hasCostedOption)
      ? planManaPaymentOrdered(view, cost, avoid, exclude, "converters-first", false, true)
      : null)
  );
}

/** Which source to take each coloured or `{C}` pip from, so that every pip has
 * one: a bipartite matching by augmenting paths, a source holding as many pips
 * as its largest option makes units. Sources that cost no life are tried first.
 * `null` if some pip can have no source, which is the cheap answer for a cost
 * that truly can't be paid. The units of one option are counted without asking
 * whether they're the right ones (a {W}{U} pair holding two {W} pips), so a
 * match is a plan to try, not a proof. */
function matchPips(
  need: Readonly<Record<ManaType, number>>,
  sources: readonly ManaSource[],
): Record<ManaType, ObjectId[]> | null {
  const pips = (["W", "U", "B", "R", "G", "C"] as const).flatMap((m) => Array<ManaType>(need[m]).fill(m));
  const toll = (s: ManaSource): number => Math.min(...s.options.map((o) => o.pain + o.lifeCost));
  const byToll = [...sources].sort((a, b) => toll(a) - toll(b));
  const capacity = (s: ManaSource): number => (s.count ?? 1) * Math.max(...s.options.map((o) => o.fixed.length + o.anyColor));
  const makes = (s: ManaSource, m: ManaType): boolean =>
    s.options.some((o) => o.fixed.includes(m) || anyUnitMakes(o, m));
  const held = new Map<ObjectId, number[]>();
  const place = (pip: number, seen: Set<ObjectId>): boolean => {
    for (const s of byToll) {
      if (seen.has(s.id) || !makes(s, pips[pip])) continue;
      seen.add(s.id);
      const holds = held.get(s.id) ?? [];
      if (holds.length < capacity(s)) {
        held.set(s.id, [...holds, pip]);
        return true;
      }
      for (let i = 0; i < holds.length; i += 1) {
        if (place(holds[i], seen)) {
          holds[i] = pip;
          return true;
        }
      }
    }
    return false;
  };
  for (let pip = 0; pip < pips.length; pip += 1) if (!place(pip, new Set())) return null;
  const bound: Record<ManaType, ObjectId[]> = { W: [], U: [], B: [], R: [], G: [], C: [] };
  for (const [id, holds] of held) for (const pip of holds) bound[pips[pip]].push(id);
  return bound;
}

/** `rich` makes all `poor` does and more, for the same price — whatever its
 * mana may be spent on, which is for the asker to weigh. `evenDearer`: though
 * it uses its source up, where the other doesn't (Crystal Vein's {C}{C}). */
function isRicherOption(rich: ManaOption, poor: ManaOption, evenDearer = false): boolean {
  if (rich === poor || rich.fixed.length <= poor.fixed.length || rich.anyColor !== 0 || poor.anyColor !== 0) return false;
  if (!evenDearer && priceOf(rich) > priceOf(poor)) return false;
  if (rich.pain !== poor.pain || rich.lifeCost !== poor.lifeCost || rich.genericCost !== poor.genericCost) return false;
  if ((rich.hybridCost ?? []).length > 0 || (poor.hybridCost ?? []).length > 0) return false;
  if (rich.counterCost !== undefined || poor.counterCost !== undefined) return false;
  const left = [...rich.fixed];
  return poor.fixed.every((m) => {
    const at = left.indexOf(m);
    if (at < 0) return false;
    left.splice(at, 1);
    return true;
  });
}

function planManaPaymentAs(
  view: ManaPlanningView,
  rawCost: ManaCost,
  avoid?: ObjectId,
  exclude?: ObjectId,
): ManaPlanStep[] | null {
  if (rawCost.snow > 0) return planSnowPayment(view, rawCost, avoid, exclude);
  // Mana that may be spent as though it were any colour (or type) pays a
  // coloured pip as freely as a generic one (rule 609.4b).
  const cost = costAsSpendableWithin(rawCost, view);
  const hasCosted = view.sources.some(hasCostedOption);
  const weighingLife = (): ManaPlanStep[] | null => planWeighingLife(view, cost, avoid, exclude, hasCosted);
  if (!view.sources.some((s) => s.options.some((o) => o.pain + o.lifeCost > 0))) return weighingLife();
  const lifeLast = (): ManaPlanStep[] | null => {
    const spared =
      planManaPaymentOrdered(view, cost, avoid, exclude, "plain-first", true) ??
      (hasCosted ? planManaPaymentOrdered(view, cost, avoid, exclude, "converters-first", true) : null);
    return spared !== null && hasCosted ? leavingMoreMana(view, cost, avoid, exclude, spared, true) : spared;
  };
  // At low life, life is the dearest thing a payment can spend. Weighing it as
  // before is only for what that can't find: a {W}{R} out of a painland's {W}
  // and a Treasure needs the Treasure on the {R}, and a Treasure spent first on
  // the {W} would leave no red.
  if (view.lowLife === true) return lifeLast() ?? weighingLife();
  // Otherwise a point of life is worth less than a Treasure, so a plan paying
  // less life is taken only if it spends nothing more for it: Boromir's {2}{W}
  // paying its {W} from the Treasure already paying its {2} (a bug report,
  // 2026-11-03).
  // Nor is it worth two lands: Chaos Warp's {2}{R} off Shivan Reef, seven more
  // lands and Baxter Building tapped four of them into the Building's four
  // mana of any colour, and lost one, for the 1 damage the Reef deals (kept
  // game CHU9L-1 turn 32, 2026-12-28).
  const plan = weighingLife();
  if (plan === null) return lifeLast();
  if (planToll(plan) === 0) return plan;
  const spared = lifeLast();
  if (spared === null || planToll(spared) >= planToll(plan) || planSpends(spared) > planSpends(plan)) return plan;
  const kept = manaLeftAfter(view, plan, exclude).mana - manaLeftAfter(view, spared, exclude).mana;
  return kept >= MANA_FOR_A_LIFE * (planToll(plan) - planToll(spared)) ? plan : spared;
}

/** The mana left untapped that a point of life isn't worth, above a quarter of
 * the starting life. One isn't enough: the life may be all it is for. */
const MANA_FOR_A_LIFE = 2;

/** The life a plan's mana costs. */
const planToll = (steps: readonly ManaPlanStep[]): number => steps.reduce((n, s) => n + s.pain + s.lifeCost, 0);

/** How many of a plan's sources are used up or marked by using them. */
const planSpends = (steps: readonly ManaPlanStep[]): number =>
  steps.filter((s) => s.sacrifice || s.counterCost !== undefined).length;

/** {@link planManaPayment} with life weighed as any other source's cost. */
function planWeighingLife(
  view: ManaPlanningView,
  cost: ManaCost,
  avoid: ObjectId | undefined,
  exclude: ObjectId | undefined,
  hasCosted: boolean,
): ManaPlanStep[] | null {
  const plan = planManaPaymentOrdered(view, cost, avoid, exclude, "plain-first", false);
  if (plan !== null) return hasCosted ? leavingMoreMana(view, cost, avoid, exclude, plan) : plan;
  // Reaching for a converter last can strand it: two Islands and an Izzet
  // Signet are three mana, but a `{3}` cost spends both Islands before it
  // gets to the Signet, and then there's nothing left to pay the Signet's
  // `{1}`. So a failed plan gets a second try with converters funded first.
  // It only ever runs where the first try found nothing, so it can't change
  // a payment that already worked. A filter land counts, though its `{C}` is
  // free: a Plains spent on a {W} pip first leaves nothing for Mystic Gate's
  // `{W/U}`, and Glorious Anthem off a Gate, a Plains and a Swamp wants the
  // Plains on the gate (a bug report, 2026-10-13).
  if (!hasCosted) return null;
  const routed =
    planManaPaymentOrdered(view, cost, avoid, exclude, "converters-first", false) ??
    // And a last try with a Treasure where it went before converters were put
    // ahead of it, so no payment that worked then fails now.
    planManaPaymentOrdered(view, cost, avoid, exclude, "last-resort-early", false);
  return routed === null ? null : leavingMoreMana(view, cost, avoid, exclude, routed);
}

/**
 * A plain-first plan, or the converters-first one where it leaves more mana
 * to spend afterwards. Plain sources first can strand a Signet even when it
 * pays: a {2} off a Plains, a Swamp and an Orzhov Signet taps both lands and
 * leaves the Signet up with nothing to fund it, where a land through the
 * Signet pays the same and keeps the other land (a bot left one up that way,
 * 2026-11-23). Only where the cost takes two mana or more — a {1} put through
 * a Signet wastes the second, unless it's left unfed — and only for a plan that pays no more life and
 * uses up no more permanents.
 *
 * Asked again without each source it taps where a converter would still be
 * left with nothing to fund it: 20 of 2,422 casts beside one in the kept games.
 */
function leavingMoreMana(
  view: ManaPlanningView,
  cost: ManaCost,
  avoid: ObjectId | undefined,
  exclude: ObjectId | undefined,
  plan: ManaPlanStep[],
  lifeLast = false,
): ManaPlanStep[] {
  const pips = COLORS.reduce((n, c) => n + cost.colored[c], cost.colorless + cost.generic);
  let best = plan;
  let after = manaLeftAfter(view, plan, exclude);
  if (pips < 2 && !after.unfed) return plan;
  const weigh = (other: ManaPlanStep[] | null): void => {
    if (other === null || planToll(other) > planToll(plan) || planSpends(other) > planSpends(plan)) return;
    const left = manaLeftAfter(view, other, exclude);
    if (left.mana > after.mana) [best, after] = [other, left];
  };
  weigh(planManaPaymentOrdered(view, cost, avoid, exclude, "converters-first", lifeLast));
  if (!after.unfed) return best;
  // Neither order feeds them all: a {3} off a Swamp, Sol Ring and a Rakdos
  // Signet taps the Swamp either way, where the Ring's second mana feeds the
  // Signet and the Swamp is kept (a player's report, 2026-12-24). So the same
  // without each source tapped in turn. Never by tapping instead what is worth
  // more untapped.
  const dear = new Set(view.sources.filter((s) => s.isCreature === true || s.reserved === true || s.otherUse === true || s.id === avoid).map((s) => s.id));
  const dearIn = (steps: readonly ManaPlanStep[]): number => steps.filter((step) => dear.has(step.source)).length;
  const most = dearIn(plan);
  for (const id of new Set(best.map((step) => step.source))) {
    const without = { ...view, sources: view.sources.filter((s) => s.id !== id) };
    const others = (["plain-first", "converters-first"] as const).map((order) =>
      planManaPaymentOrdered(without, cost, avoid, exclude, order, lifeLast),
    );
    // Fewer sources for as many colours: {W}{U}{B} off a Plains, a Swamp and
    // an Azorius Signet is only found with the pips matched first.
    if (!others.some((other) => other !== null)) others.push(planMatchingPips(without, cost, avoid, exclude));
    for (const other of others) if (other !== null && dearIn(other) <= most) weigh(other);
    if (!after.unfed) break;
  }
  return best;
}

/**
 * How much mana the sources a plan leaves untouched could still make: each
 * plain source its largest free option, and each converter what it makes
 * beyond its cost, as long as the plain mana left can fund it (the planner
 * never funds one converter with another's mana, so neither does this).
 * `unfed`: one is left that nothing can.
 */
function manaLeftAfter(
  view: ManaPlanningView,
  steps: readonly ManaPlanStep[],
  exclude: ObjectId | undefined,
): { readonly mana: number; readonly unfed: boolean } {
  const made = (o: ManaOption): number => o.fixed.length + o.anyColor;
  const price = (o: ManaOption): number => o.genericCost + (o.hybridCost?.length ?? 0);
  let plain = 0;
  const gains: { readonly price: number; readonly gain: number }[] = [];
  for (const source of sourcesLeft(view, steps)) {
    if (source.id === exclude || source.reserved === true) continue;
    // What taps another source for its mana adds nothing to that one's own.
    const free = Math.max(0, ...source.options.filter((o) => !costsMana(o) && o.tapsSource !== true).map(made));
    plain += free * (source.count ?? 1);
    const best = source.options
      .filter(gainfulOption)
      .map((o) => ({ price: price(o), gain: made(o) - price(o) - free }))
      .filter((g) => g.gain > 0)
      .sort((a, b) => b.gain - a.gain || a.price - b.price)[0];
    if (best !== undefined) gains.push(best);
  }
  let left = plain;
  let funds = plain;
  let unfed = false;
  for (const g of gains.sort((a, b) => a.price - b.price)) {
    if (g.price > funds) {
      unfed = true;
      continue;
    }
    funds -= g.price;
    left += g.gain;
  }
  return { mana: left, unfed };
}

/** How many permanents `id` is: a token stack's tokens. */
const tokensOf = (view: ManaPlanningView, id: ObjectId): number => view.tokens?.(id) ?? 1;
/** Whether the permanents `taps` names can be tapped, so many of each being
 * tapped already. */
const canTurn = (view: ManaPlanningView, taps: readonly ObjectId[], turned: ReadonlyMap<ObjectId, number>): boolean =>
  taps.every((id) => (turned.get(id) ?? 0) + taps.filter((other) => other === id).length <= tokensOf(view, id));

/** The sources of `view` as `steps` leave them: without those they use, those
 * they tap for another's ability, and any option that would tap one of either. */
function sourcesLeft(view: ManaPlanningView, steps: readonly ManaPlanStep[]): readonly ManaSource[] {
  const gone = new Map<ObjectId, number>();
  for (const step of steps) {
    for (const id of [step.source, ...(step.tapsOthers ?? [])]) gone.set(id, (gone.get(id) ?? 0) + 1);
  }
  return view.sources.flatMap((s) => {
    const count = (s.count ?? 1) - (gone.get(s.id) ?? 0);
    const options = s.options.filter((o) => canTurn(view, o.tapsOthers ?? [], gone));
    if (count <= 0 || options.length === 0) return [];
    if (options.length === s.options.length && count === (s.count ?? 1)) return [s];
    return [{ ...s, options, ...(s.count !== undefined ? { count } : {}) }];
  });
}

/** Whether `unit` is snow mana: made by a snow source (rule 107.4h), as
 * `ManaUnit.from` recorded when it was made. */
export const isSnowMana = (unit: ManaUnit): boolean => unit.from?.supertypes.includes("snow") === true;

/** The most snow-source combinations {@link planSnowPayment} tries before
 * giving up — far more than any real board has (a few snow lands choose `{S}`
 * pips' worth, and most costs have one to three). */
const SNOW_COMBINATIONS_TRIED = 400;

/**
 * Plans a cost with `{S}` pips (rule 107.4h): each is one mana of any type
 * from a snow source. The rest of the planner chooses by mana *type*, which
 * snow isn't, so the pips are paid first and the rest of the cost is planned
 * as ever with what's left:
 *
 * - floating snow mana this payment may spend, the types the rest of the
 *   cost wants least first;
 * - then one activation per remaining pip of an untapped snow source, every
 *   combination tried in turn (the sources the rest of the cost needs least
 *   first) until the rest can be paid too. Whatever such an activation makes
 *   beyond the one unit — Icy Manalith's is exactly one — floats for the rest.
 *
 * `spendFromPool` matches the same way when the mana is spent: coloured and
 * `{C}` pips take non-snow units where they can, `{S}` pips take snow ones.
 * Only an option that costs no mana pays a pip (a converter's cost would
 * need planning of its own).
 */
function planSnowPayment(
  view: ManaPlanningView,
  cost: ManaCost,
  avoid: ObjectId | undefined,
  exclude: ObjectId | undefined,
): ManaPlanStep[] | null {
  const rest: ManaCost = { ...cost, snow: 0 };
  const wants = (m: ManaType): number => (m === "C" ? rest.colorless : rest.colored[m]);
  const floating = view.pool
    .filter((unit) => view.canPay(unit) && isSnowMana(unit))
    .sort((a, b) => wants(a.type) - wants(b.type));
  // The first `cost.snow` units of those, a run's units one at a time.
  const pool = [...view.pool];
  let fromPool = 0;
  for (const unit of floating) {
    const n = Math.min(cost.snow - fromPool, unitCount(unit));
    if (n <= 0) break;
    const left = unitCount(unit) - n;
    pool.splice(pool.indexOf(unit), 1, ...(left > 0 ? [poolEntry(unit, left)] : []));
    fromPool += n;
  }
  const pips = cost.snow - fromPool;
  if (pips === 0) return planManaPayment({ ...view, pool }, rest, avoid, exclude);

  // Each snow source's best free activation: no pain or life where one is
  // free of it, the type the rest of the cost wants least.
  const free = (o: ManaOption): boolean =>
    o.genericCost === 0 &&
    (o.hybridCost?.length ?? 0) === 0 &&
    !(o.lifeCost > 0 && view.cantPayLife === true) &&
    (o.pain + o.lifeCost === 0 || o.pain + o.lifeCost < view.life) &&
    o.tapsSource !== true &&
    (o.tag?.restriction === undefined || view.canPay({ type: "C", ...o.tag }));
  const ownUnits = (o: ManaOption): ManaType[] => {
    const typedExtras = (o.extras ?? []).filter((e) => e.type !== undefined).length;
    const anyExtras = (o.extras ?? []).length - typedExtras;
    return [
      ...o.fixed.slice(0, o.fixed.length - typedExtras),
      ...Array.from({ length: o.anyColor - anyExtras }, () => defaultUnitOf(o, view.preferred)),
    ];
  };
  const wanted = (o: ManaOption): number => ownUnits(o).reduce((n, m) => n + wants(m), 0);
  const candidates = view.sources
    .filter((s) => s.snow === true && s.id !== exclude)
    .flatMap((s) => {
      const best = s.options
        .filter((o) => free(o) && ownUnits(o).length > 0)
        .sort((a, b) => a.pain + a.lifeCost - (b.pain + b.lifeCost) || priceOf(a) - priceOf(b) || wanted(a) - wanted(b))[0];
      return best === undefined ? [] : Array.from({ length: Math.min(s.count ?? 1, pips) }, () => ({ src: s, option: best }));
    })
    // The activated permanent last (`avoid`), then the sacrificed ones
    // (a Treasure), then the rest of the cost's least-wanted sources first.
    .sort(
      (a, b) =>
        Number(a.src.id === avoid) - Number(b.src.id === avoid) ||
        Number(a.option.sacrifices === true) - Number(b.option.sacrifices === true) ||
        wanted(a.option) - wanted(b.option),
    );
  if (candidates.length < pips) return null;

  const stepOf = ({ src, option: o }: (typeof candidates)[number]): ManaPlanStep =>
    planStep(
      src,
      o,
      [
        ...ownUnits(o).map((m) => ({ m, extra: undefined })),
        ...(o.extras ?? []).map((e) => ({ m: e.type ?? defaultUnitOf(o, view.preferred), extra: e.from })),
      ],
      [],
    );
  // What a chosen activation leaves floating once its one unit pays a pip:
  // the rest of its own units (snow mana) and any extra units (not).
  const SNOW_ORIGIN = { types: [], subtypes: [], supertypes: ["snow" as const] };
  const leftover = (step: ManaPlanStep): ManaUnit[] => {
    const own = step.mana.length - (step.extraFrom?.length ?? 0);
    return step.mana.slice(1).map((type, i) =>
      i + 1 < own ? { type, ...step.tag, from: SNOW_ORIGIN } : { type },
    );
  };

  let tried = 0;
  const chosen: number[] = [];
  const search = (start: number): ManaPlanStep[] | null => {
    if (chosen.length === pips) {
      if ((tried += 1) > SNOW_COMBINATIONS_TRIED) return null;
      const steps = chosen.map((i) => stepOf(candidates[i]));
      const toll = planToll(steps);
      if (toll > 0 && toll >= view.life) return null;
      const plan = planManaPayment(
        {
          ...view,
          life: view.life - toll,
          pool: [...pool, ...steps.flatMap(leftover)],
          sources: sourcesLeft(view, steps),
        },
        rest,
        avoid,
        exclude,
      );
      return plan === null ? null : [...steps, ...plan];
    }
    for (let i = start; i <= candidates.length - (pips - chosen.length); i += 1) {
      chosen.push(i);
      const plan = search(i + 1);
      chosen.pop();
      if (plan !== null) return plan;
      if (tried > SNOW_COMBINATIONS_TRIED) return null;
    }
    return null;
  };
  return search(0);
}

/** Whether `o` costs mana to activate: a converter's option. */
const costsMana = (o: ManaOption): boolean => o.genericCost > 0 || (o.hybridCost?.length ?? 0) > 0;

/** A converter: a source every option of which costs mana (a Signet, a
 * filter land). */
const isConverterSource = (s: ManaSource): boolean => s.options.every(costsMana);

/** A source with an option that costs mana, whatever its others: a converter,
 * or a filter land with its free `{C}` beside. What `"converters-first"`
 * reaches for first. */
const hasCostedOption = (s: ManaSource): boolean => s.options.some(costsMana);

/** Whether a paid option makes more mana than it costs: a Signet's two for
 * one, a filter land's. One that only fixes a colour (Prismatic Lens's one
 * for one, Celestial Prism's one for two) is reached for after the sources
 * that make a colour for free, in every order. */
const gainfulOption = (o: ManaOption): boolean =>
  costsMana(o) && o.fixed.length + o.anyColor > o.genericCost + (o.hybridCost?.length ?? 0);
const gainful = (s: ManaSource): boolean => s.options.some(gainfulOption);

/** Whether using `o` costs its source: sacrificed (a Treasure), or a counter
 * put on it (Wall of Roots). */
const usesUp = (o: ManaOption): boolean => o.sacrifices === true || o.counterCost !== undefined;

/** Whether what a mana ability does beside its mana is a price of using it: a
 * life for each opponent (Grove of the Burnwillows), an untap step missed
 * (Cinder Marsh), a depletion counter, poison. Not what its controller wants of
 * it (Pristine Talisman's life, Chocobo Camp's Bird). */
function hurtsToUse(rider: EffectSpec | undefined): boolean {
  if (rider === undefined) return false;
  switch (rider.kind) {
    case "tap":
      return rider.doesntUntapNext === true;
    case "return-to-hand-during-next-untap":
    case "sacrifice-source":
    case "choose-opponent":
      return true;
    case "add-counter":
      return rider.counter === "depletion";
    case "add-player-counters":
      return rider.counter === "poison" && rider.who === "you";
    case "gain-life":
    case "add-mana":
      return rider.who === "each-opponent";
    case "lose-life":
    case "damage":
      return rider.who === "you";
    case "conditional":
      return hurtsToUse(rider.then);
    case "delayed-trigger":
      return hurtsToUse(rider.effect);
    default:
      return false;
  }
}

/** What `o` gives up beside mana and life: nothing; the mana of another
 * permanent it taps, Sol Ring's for Urza's {U}, or whatever else its ability
 * does to its controller ({@link hurtsToUse}); or its own source. */
const priceOf = (o: ManaOption): 0 | 1 | 2 => (usesUp(o) ? 2 : o.tapsSource === true || hurtsToUse(o.rider) ? 1 : 0);
/** The least any of `options` gives up: a source all of whose options use it up
 * is a last resort, reached for when nothing else pays. A Treasure under Jaheira
 * isn't one, which taps for {G} and stays. */
const leastPrice = (options: readonly ManaOption[]): number => options.reduce((n, o) => Math.min(n, priceOf(o)), 2);

/** A last resort spent ahead of life: a permanent whose one job is one mana (a
 * Treasure, Lotus Petal). Not a land or a creature sacrificed for its mana,
 * which is worth more than a point of life, nor Black Lotus's three or Crystal
 * Vein's two, most of it lost on the pip a point of life would have paid. */
const spentBeforeLife = (s: ManaSource): boolean =>
  s.options.some((o) => o.sacrifices === true) &&
  !s.isLand &&
  s.isCreature !== true &&
  s.options.every((o) => o.fixed.length + o.anyColor === 1 && o.counterCost === undefined);

/**
 * The order a payment reaches for sources in:
 *
 * - `"plain-first"`: plain sources, then converters, then the last resorts —
 *   a Treasure after a filter land a land can fund. One was sacrificed for {U}
 *   beside a Flooded Grove a Forest could have fed (a bug report, 2026-10-10).
 * - `"converters-first"`: converters and filter lands making more than they
 *   cost (`gainful`), then plain sources, then converters that only fix a
 *   colour, then the last resorts (see `planManaPayment`).
 * - `"last-resort-early"`: a last resort among the plain sources, converters
 *   last — the order before converters went ahead of Treasures.
 *
 * `lifeLast` moves whatever would cost life for the mana wanted behind every
 * free source, a Treasure included (`spentBeforeLife`), and ahead of the other
 * last resorts (`planManaPayment` says when).
 */
type SourceOrder = "plain-first" | "converters-first" | "last-resort-early";

function planManaPaymentOrdered(
  view: ManaPlanningView,
  cost: ManaCost,
  avoid: ObjectId | undefined,
  exclude: ObjectId | undefined,
  order: SourceOrder,
  lifeLast: boolean,
  /** Each coloured pip goes to the source {@link matchPips} gives it. */
  matchingPips = false,
): ManaPlanStep[] | null {
  // Floating mana this payment is actually allowed to use. Restricted
  // units `view.canPay` turns down are invisible here, so the planner
  // taps as though they weren't there rather than planning around mana it
  // will then be refused — and `spendFromPool` applies the same filter, so
  // the plan and the spend can't disagree.
  const pool = poolCounts(view.pool.filter((unit) => view.canPay(unit)));

  const need: Record<ManaType, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  for (const color of COLORS) {
    need[color] = Math.max(0, cost.colored[color] - pool[color]);
  }
  need.C = Math.max(0, cost.colorless - pool.C);
  // The floating units the coloured and `{C}` pips don't take: they pay the
  // generic, and what the generic leaves can fund a converter
  // (`coverGenericFrom`).
  // Mana that can't pay generic (Jegantha, the Wellspring) pays its own
  // type's pips first (`spendFromPool`), and none of it is spare.
  const forGeneric = poolCounts(view.pool.filter((unit) => view.canPay(unit) && unit.notGeneric !== true));
  const spare: Record<ManaType, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  for (const color of COLORS) {
    spare[color] = Math.min(forGeneric[color], pool[color] - Math.min(cost.colored[color], pool[color]));
  }
  spare.C = Math.min(forGeneric.C, pool.C - Math.min(cost.colorless, pool.C));
  // Of those, the units a converter's own cost may take: a converter pays
  // for an ability, not the spell, so mana kept for a kind of spell ("only
  // to cast a creature spell") can't fund it — only an unrestricted unit or
  // deny-list mana can (`Game.removeMana`'s rule). Fuzzer seed 27 tapped a
  // Skycloud Expanse with the creature-only {W} beside a plain {C}.
  const fundable = poolCounts(
    view.pool.filter(
      (unit) =>
        view.canPay(unit) &&
        unit.notGeneric !== true &&
        (unit.restriction === undefined || unit.restriction.notSpell !== undefined),
    ),
  );
  const MANA_TYPES_ORDER = ["W", "U", "B", "R", "G", "C"] as const;
  const spareTotal = (): number => MANA_TYPES_ORDER.reduce((n, m) => n + spare[m], 0);
  let genericNeed = Math.max(0, cost.generic - spareTotal());

  // `avoid` (the permanent whose ability is being activated) goes last, so a
  // man-land paying its own `{1}: becomes a creature` cost taps something
  // else and stays free to attack — but still taps itself if nothing else
  // can cover the cost.
  // The auto-payer won't spend life it can't safely afford (a painland /
  // trikeland option whose toll would drop it to 0 or below, alone here and
  // on top of the tolls already taken in `tollBearable`) — a human's
  // casts are auto-paid too, and "kill yourself to cast a spell" is never
  // the intent; a person who means it can tap the lands by hand. Consistent with `resolveHybridCost`'s Phyrexian "never
  // below 1 life" rule. A toll-free option always stays: `view.life` can be
  // 0 when the rest of the cost spends every point of life (Liesa's
  // commander tax paid down to exactly 0), and a Plains costs none of it.
  const currentLife = view.life;
  // Both filters hand a source back as it is when they drop none of its
  // options, which is nearly every source of nearly every payment: a copy of
  // each for each plan was most of what a plan allocated, and on a board of
  // 370 sources `legalActions` makes a thousand plans.
  const keeping = (s: ManaSource, keep: (o: ManaOption) => boolean): ManaSource =>
    s.options.every(keep) ? s : { ...s, options: s.options.filter(keep) };
  const affordableOptions = (s: ManaSource): ManaSource =>
    keeping(s, (o) => {
      if (o.lifeCost > 0 && view.cantPayLife === true) return false;
      const toll = o.pain + o.lifeCost;
      return toll === 0 || toll < currentLife;
    });
  // Drop options whose mana couldn't pay for what's being paid for (rule
  // 106.6b). Done at the *option* level rather than the source level
  // because a card can offer both — Plaza of Heroes taps for {C} freely and
  // for a colour only toward a legendary spell — and dropping the whole
  // permanent would lose the unrestricted half.
  const usableOptions = (s: ManaSource): ManaSource =>
    keeping(s, (o) => o.tag?.restriction === undefined || view.canPay({ type: "C", ...o.tag }));
  const all = view.sources
    .map(affordableOptions)
    .map(usableOptions)
    .filter((s) => s.options.length > 0 && s.id !== exclude);
  // A converter (a Signet) is only reached once the plain sources are
  // exhausted: it costs mana someone else has to make, and on a board with
  // none of them nothing below behaves any differently than it did before
  // converters existed. A last resort (a Treasure) comes after both
  // (`SourceOrder`).
  const isConverter = isConverterSource;
  const ordered =
    avoid === undefined
      ? all
      : [...all.filter((s) => s.id !== avoid), ...all.filter((s) => s.id === avoid)];
  /** Where `s` falls in `order`: the groups a payment reaches for in turn.
   * A reserved source (`ManaSource.reserved`) comes after all of them. One used
   * here by an option of this `price` ({@link priceOf}): a Treasure under Jaheira
   * is a plain source of {G} and a last resort for {R}, and tapping Sol Ring for
   * Urza's {U} comes after what makes {U} by itself. */
  const groupOf = (s: ManaSource, price: number): number => {
    if (s.reserved === true) return 3;
    const converter = isConverter(s);
    const last = !converter && price === 2;
    const behind = !converter && price === 1;
    const lastGroup = lifeLast && !spentBeforeLife(s) ? 2.75 : 2;
    switch (order) {
      case "plain-first":
        return converter ? 1 : last ? lastGroup : behind ? 0.5 : 0;
      case "converters-first":
        // Only one that makes more than it costs goes first; one that only
        // fixes a colour comes after the plain sources here too.
        return gainful(s) ? 0 : converter ? 1.5 : last ? lastGroup : behind ? 1.25 : 1;
      case "last-resort-early":
        return converter ? 1 : behind ? 0.5 : 0;
    }
  };
  /** `groupOf`, for a source whose mana here would cost `toll` life: behind
   * the Treasures when life is weighed last (`SourceOrder`). */
  const groupAt = (s: ManaSource, toll: number, among: readonly ManaOption[] = s.options): number => {
    const price = leastPrice(among);
    const group = price === leastPrice(s.options) ? (groups.get(s) ?? groupOf(s, price)) : groupOf(s, price);
    return lifeLast && toll > 0 && group < 2 ? 2.5 : group;
  };
  // A stable sort: within a group, the order the sources came in. Each
  // source's group is read once, not once a comparison.
  const groups = new Map<ManaSource, number>();
  for (const s of ordered) groups.set(s, groupOf(s, leastPrice(s.options)));
  const sources = [...ordered].sort((a, b) => (groups.get(a) ?? 0) - (groups.get(b) ?? 0));
  /** 0 for a source whose every option left here makes restricted mana, on
   * {@link planManaPayment}'s restricted-first try (`usableOptions` has
   * already dropped the options this payment can't spend); 1 otherwise.
   * Read after a source's group and toll, so a Treasure stays a last resort
   * and a land's free mana still goes before life. */
  const restrictedRank = (s: ManaSource): number =>
    restrictedFirst && s.options.every((o) => o.tag?.restriction !== undefined) ? 0 : 1;
  const pipSources = matchingPips ? matchPips(need, sources) : null;
  if (matchingPips) {
    // No more passes than can help, where a cost truly can't be paid.
    const units = sources.reduce((n, s) => n + (s.count ?? 1) * Math.max(...s.options.map((o) => o.fixed.length + o.anyColor)), 0);
    if (pipSources === null || units < MANA_TYPES_ORDER.reduce((n, m) => n + need[m], genericNeed)) return null;
  }

  /** A unit paying the cost itself: a coloured or `{C}` pip's (repaid in
   * kind), or the generic's (repaid with any unit). */
  interface Lent {
    readonly m: ManaType;
    readonly generic: boolean;
  }
  interface Tapped {
    readonly src: ManaSource;
    readonly opt: ManaOption;
    readonly produced: ManaType[];
    /** Parallel to `produced`: whose each unit is, when it's an extra unit a
     * triggered mana ability added (`ManaOption.extras`). */
    readonly producedExtra: (ObjectId | undefined)[];
    readonly freeFixed: ManaType[];
    /** Parallel to `freeFixed`, as `producedExtra` is. */
    readonly freeFixedExtra: (ObjectId | undefined)[];
    freeAny: number;
    /** Whose the extra units among `freeAny` are — taken last. */
    readonly freeAnyExtra: ObjectId[];
    /** For a converter, the exact mana taken from other sources to pay its
     * own cost — spent back verbatim by `useManaSource`. */
    readonly spends: ManaType[];
    /** Units of `produced` paying the cost itself (not funding a converter):
     * what a converter may borrow to fund itself, paying the unit back out of
     * its own output (`coverGenericFrom`). */
    readonly lendable: Lent[];
  }
  // Colours this cost still wants, for `coverGenericFrom`'s preference.
  const wantedColors = new Set<ManaType>(
    (["W", "U", "B", "R", "G", "C"] as const).filter((m) => need[m] > 0),
  );
  const tapped: Tapped[] = [];
  // How often each source is in `tapped`, kept beside it (`open`, `untapFrom`):
  // asked of every source for every unit of generic, a scan of `tapped` made a
  // plan cubic in its sources.
  const uses = new Map<ObjectId, number>();
  // Where one permanent has more than one use here — a stack's tokens, one
  // each, or an artifact that taps for its own mana or for Urza's — how many of
  // each are tapped, for its own or as another's cost. Kept only then.
  const shared = sources.some((s) => s.count !== undefined || s.options.some((o) => o.tapsOthers !== undefined));
  const turned = new Map<ObjectId, number>();
  const turnedBy = (src: ManaSource, opt: ManaOption): readonly ObjectId[] => [
    ...(opt.untapped === true ? [] : [src.id]),
    ...(opt.tapsOthers ?? []),
  ];
  const count = (tally: Map<ObjectId, number>, id: ObjectId, by: 1 | -1): void => {
    tally.set(id, (tally.get(id) ?? 0) + by);
  };
  /** Whether `src` can still be used for `opt`, one of its options. */
  const canUse = (src: ManaSource, opt: ManaOption): boolean => {
    if ((uses.get(src.id) ?? 0) >= (src.count ?? 1)) return false;
    return !shared || canTurn(view, turnedBy(src, opt), turned);
  };
  // The sources with no use left, and by permanent the sources that are it or
  // would tap it, which its being tapped may leave so: worked out as one is
  // opened or put back, not each time a source is asked about, which is every
  // source for every unit of generic.
  const usedUp = new Set<ObjectId>();
  const touching = new Map<ObjectId, ManaSource[]>();
  if (shared) {
    for (const s of sources) touching.set(s.id, [s]);
    for (const s of sources) {
      for (const o of s.options) {
        for (const id of o.tapsOthers ?? []) {
          const known = touching.get(id);
          if (known === undefined) touching.set(id, [s]);
          else if (!known.includes(s)) known.push(s);
        }
      }
    }
  }
  /** `src` used once more for `opt`, or once less. */
  const noteUse = (src: ManaSource, opt: ManaOption, by: 1 | -1): void => {
    count(uses, src.id, by);
    if (!shared) {
      resupply(src);
      return;
    }
    const taps = turnedBy(src, opt);
    for (const id of taps) count(turned, id, by);
    for (const id of opt.untapped === true ? [src.id, ...taps] : taps) {
      for (const s of touching.get(id) ?? []) {
        if (s.options.some((o) => canUse(s, o))) usedUp.delete(s.id);
        else usedUp.add(s.id);
        resupply(s);
      }
    }
  };
  const isTapped = (src: ManaSource): boolean => (shared ? usedUp.has(src.id) : (uses.get(src.id) ?? 0) > 0);
  /** Forget every source opened since `tapped` was `mark` long. */
  const untapFrom = (mark: number): void => {
    for (let i = mark; i < tapped.length; i += 1) noteUse(tapped[i].src, tapped[i].opt, -1);
    tapped.length = mark;
  };
  // Which of a source's alternative outputs to commit to as it's tapped:
  // for a specific need, an option that makes that colour directly, else an
  // "any colour" one; for a generic need (or no match), the richest option,
  // spending the fewest "any colour" units so they stay available for a
  // later coloured need. A free option always beats an equally-useful one
  // that costs life (a painland taps for `{C}` for free before it hurts).
  const lifeToll = (o: ManaOption): number => o.pain + o.lifeCost;
  /** Whether this option's toll, on top of the tolls already taken, leaves
   * the payer alive: `affordableOptions` for the payment as a whole. Silent
   * Clearing and Caves of Koilos are 1 life each and, together, all of 2. */
  const tollBearable = (o: ManaOption): boolean =>
    lifeToll(o) === 0 || tapped.reduce((n, t) => n + lifeToll(t.opt), lifeToll(o)) < currentLife;
  /** A source's options in the order to try them: the first is the one to
   * commit to, and the rest are what `openFunded` falls back on when an
   * option's own cost can't be funded — a filter land's free `{C}` after its
   * `{W/U}: Add {W}{W}` (a bug report, 2026-10-13: Mystic Gate and an Island
   * didn't cast Think Twice, because the gate was given up on whole). */
  const optionsFor = (src: ManaSource, want: ManaType | null): ManaOption[] => {
    // Among otherwise equal options, the one making the payer's colours.
    const rank = (o: ManaOption): number =>
      Math.min(
        view.preferred.length,
        ...o.fixed.map((m) => {
          const i = view.preferred.indexOf(m);
          return i < 0 ? view.preferred.length : i;
        }),
      );
    const richest = [...src.options].sort(
      (a, b) =>
        lifeToll(a) - lifeToll(b) ||
        priceOf(a) - priceOf(b) ||
        b.fixed.length + b.anyColor - (a.fixed.length + a.anyColor) ||
        a.anyColor - b.anyColor ||
        rank(a) - rank(b),
    );
    if (want === null) return richest;
    // For a specific need, an option that makes that colour directly, else an
    // "any colour" one — each free of life before one that costs it.
    const making = (pred: (o: ManaOption) => boolean): ManaOption[] => [
      ...src.options.filter((o) => lifeToll(o) === 0 && pred(o)),
      ...src.options.filter((o) => lifeToll(o) !== 0 && pred(o)),
    ];
    // Of those making several units at once (Firemind Vessel's pairs, Orcish
    // Lumberjack's splits), the one covering the most of what's still needed:
    // {U} first for Baleful Strix's {U}{B} must not commit to {W}{U}.
    const covered = (o: ManaOption): number => {
      const left = { ...need };
      let n = 0;
      for (const m of o.fixed) {
        if (left[m] > 0) {
          left[m] -= 1;
          n += 1;
        }
      }
      return n;
    };
    const direct = making((o) => o.fixed.includes(want));
    const ranked =
      direct.length > 1 && direct.some((o) => o.fixed.length > 1)
        ? [...direct].sort((a, b) => lifeToll(a) - lifeToll(b) || covered(b) - covered(a))
        : direct;
    // One that uses its source up comes after one that doesn't.
    const first = [...ranked, ...making((o) => anyUnitMakes(o, want))].sort((a, b) => priceOf(a) - priceOf(b));
    return [...new Set([...first, ...richest])];
  };
  const open = (src: ManaSource, opt: ManaOption): Tapped => {
    // The extras' fixed units are the last of `fixed`, in order.
    const extraFixed = (opt.extras ?? []).filter((e) => e.type !== undefined);
    const ownFixed = opt.fixed.length - extraFixed.length;
    const t: Tapped = {
      src,
      opt,
      produced: [],
      producedExtra: [],
      freeFixed: [...opt.fixed],
      freeFixedExtra: opt.fixed.map((_, i) => (i < ownFixed ? undefined : extraFixed[i - ownFixed].from)),
      freeAny: opt.anyColor,
      freeAnyExtra: (opt.extras ?? []).filter((e) => e.type === undefined).map((e) => e.from),
      spends: [],
      lendable: [],
    };
    tapped.push(t);
    noteUse(src, opt, 1);
    return t;
  };

  /**
   * Open `src` with the first of its options (`optionsFor`) whose activation
   * cost can be met — free for an ordinary option; for a converter's, its
   * `genericCost` and `hybridCost` covered from *other* sources first (never
   * from itself, and only from what's already tapped or a source's free
   * option, which is what keeps this from recursing).
   *
   * Each option that can't be funded is rolled back before the next is
   * tried, and if none can, `src` leaves no trace and the caller moves on.
   */
  /** While `openFunded` funds a converter, the units it borrowed from the
   * cost's own (`Tapped.lendable`), to pay back out of its output. */
  let borrowedFor: Lent[] | null = null;
  const openFunded = (src: ManaSource, want: ManaType | null): Tapped | null => {
    for (const opt of optionsFor(src, want)) {
      if (!tollBearable(opt) || !canUse(src, opt)) continue;
      const mark = tapped.length;
      // Only an option that must be funded takes anything from the sources
      // already open, the pool or the cost, so only it needs them kept to
      // put back: a free one is undone by forgetting it. (Kept for every
      // option, a {300} from Treasures copied each open Treasure as each
      // next one opened.)
      const funds = costsMana(opt);
      const taken = funds ? tapped.map((t) => ({ t, ...snapshotOf(t) })) : [];
      const spareBefore = funds ? { ...spare } : spare;
      const fundableBefore = funds ? { ...fundable } : fundable;
      const genericBefore = genericNeed;
      const t = open(src, opt);
      const owed: Lent[] = [];
      borrowedFor = owed;
      let funded = true;
      for (let i = 0; funded && i < opt.genericCost; i += 1) {
        const m = coverGenericFrom(src.id, null);
        if (m === null) funded = false;
        else t.spends.push(m);
      }
      for (const pip of opt.hybridCost ?? []) {
        if (!funded) break;
        const m = coverGenericFrom(src.id, pip);
        if (m === null) funded = false;
        else t.spends.push(m);
      }
      borrowedFor = null;
      // What it borrowed from the cost, paid back out of its own output.
      for (const lent of owed) {
        if (!funded) break;
        const m = lent.generic ? takeGeneric(t) : takeSpecific(t, lent.m) ? lent.m : null;
        if (m === null) funded = false;
        else t.lendable.push({ m, generic: lent.generic });
      }
      // And it must still make what it was opened for: a Celestial Prism
      // that pays a borrowed unit back has nothing left.
      const gives = want === null ? t.freeFixed.length > 0 || t.freeAny > 0 : canStillMake(t, want);
      if (funded && gives) return t;
      // Undone: the sources this opened, and what it took from those
      // already open.
      untapFrom(mark);
      for (const { t: before, ...was } of taken) restore(before, was);
      if (funds) {
        Object.assign(spare, spareBefore);
        Object.assign(fundable, fundableBefore);
      }
      genericNeed = genericBefore;
    }
    return null;
  };
  /** What funding a converter can take from a source already open — its
   * free units — so a failed attempt can put them back. */
  const snapshotOf = (t: Tapped) => ({
    lendable: [...t.lendable],
    produced: [...t.produced],
    producedExtra: [...t.producedExtra],
    freeFixed: [...t.freeFixed],
    freeFixedExtra: [...t.freeFixedExtra],
    freeAny: t.freeAny,
    freeAnyExtra: [...t.freeAnyExtra],
  });
  const restore = (t: Tapped, was: ReturnType<typeof snapshotOf>): void => {
    t.lendable.splice(0, Infinity, ...was.lendable);
    t.produced.splice(0, Infinity, ...was.produced);
    t.producedExtra.splice(0, Infinity, ...was.producedExtra);
    t.freeFixed.splice(0, Infinity, ...was.freeFixed);
    t.freeFixedExtra.splice(0, Infinity, ...was.freeFixedExtra);
    t.freeAny = was.freeAny;
    t.freeAnyExtra.splice(0, Infinity, ...was.freeAnyExtra);
  };
  /** Take one of `t`'s flexible units as `m` — its own before an extra one. */
  const takeAny = (t: Tapped, m: ManaType): void => {
    t.freeAny -= 1;
    t.produced.push(m);
    t.producedExtra.push(t.freeAny < t.freeAnyExtra.length ? t.freeAnyExtra.shift() : undefined);
  };
  /** Take `t`'s fixed unit at `i`. */
  const takeFixed = (t: Tapped, i: number): ManaType => {
    const [m] = t.freeFixed.splice(i, 1);
    const [extra] = t.freeFixedExtra.splice(i, 1);
    t.produced.push(m);
    t.producedExtra.push(extra);
    return m;
  };
  /** Whether `takeSpecific(t, m)` would succeed, taking nothing. */
  const canStillMake = (t: Tapped, m: ManaType): boolean =>
    t.freeFixed.includes(m) ||
    (t.freeAny > 0 && anyUnitMakes(t.opt, m));
  const takeSpecific = (t: Tapped, m: ManaType): boolean => {
    const i = t.freeFixed.indexOf(m);
    if (i >= 0) {
      takeFixed(t, i);
      return true;
    }
    if (t.freeAny > 0 && anyUnitMakes(t.opt, m)) {
      takeAny(t, m);
      return true;
    }
    return false;
  };
  /** Take one generic from `t`, returning *which* mana type it turned out
   * to be — a converter has to spend exactly that back, not "one generic",
   * or it can eat a colour the cost still needs. */
  const takeGeneric = (t: Tapped): ManaType | null => {
    if (t.freeFixed.length > 0) return takeFixed(t, 0);
    if (t.freeAny > 0) {
      const m = defaultUnitOf(t.opt, view.preferred);
      takeAny(t, m);
      return m;
    }
    return null;
  };
  /** Take `m` from `t` toward the cost itself, recording it as lendable. */
  const payWith = (t: Tapped, m: ManaType): boolean => {
    if (!takeSpecific(t, m)) return false;
    t.lendable.push({ m, generic: false });
    return true;
  };
  const coverSpecific = (m: ManaType): boolean => {
    for (const t of tapped) if (payWith(t, m)) return true;
    const matchedId = pipSources?.[m].shift();
    const matched = sources.find((s) => s.id === matchedId && !isTapped(s));
    if (matched !== undefined) {
      const t = openFunded(matched, m);
      if (t !== null && payWith(t, m)) return true;
    }
    const makes = (o: ManaOption): boolean => o.fixed.includes(m) || anyUnitMakes(o, m);
    const canMake = (s: ManaSource): boolean => s.options.some(makes);
    // Within its group (`SourceOrder` — a Treasure stays a last resort), a
    // source making the colour for free before one that must be funded to:
    // an Island pays {U} before Prismatic Lens turns a Swamp blue.
    const freely = (s: ManaSource): boolean => s.options.some((o) => !costsMana(o) && makes(o));
    // Then one making it without costing life before one that does: a Forest
    // or Llanowar Elves pays {G} before Mana Confluence or a painland's {G}
    // (a bug report, 2026-10-15).
    const makers = sources.flatMap((s) => {
      if (isTapped(s) || !canMake(s)) return [];
      const making = s.options.filter(makes);
      const toll = Math.min(...making.map(lifeToll));
      return [{ s, group: groupAt(s, toll, making), paid: Number(!freely(s)), toll, restricted: restrictedRank(s) }];
    });
    makers.sort((a, b) => a.group - b.group || a.paid - b.paid || a.toll - b.toll || a.restricted - b.restricted);
    for (const { s: next } of makers) {
      const t = openFunded(next, m);
      if (t !== null && payWith(t, m)) return true;
    }
    return false;
  };
  /**
   * Cover one unit of a converter's own cost — a generic (`of` null) or a
   * hybrid pip (`of` its colours) — never drawing on `exclude`, the converter
   * itself. This is what funds a converter.
   *
   * Floating mana goes first, a unit the cost's own pips don't take: the red
   * left by tapping a Mountain by hand funds Mossfire Valley's `{1}`, whose
   * {R}{G} pays Rampant Growth (a bug report, 2026-10-10: the spell wasn't
   * offered, and the window passed as mana-only). A unit the generic was
   * counting on hands that unit of the generic back to the sources.
   *
   * Then a source that can't make any colour this cost still wants before one
   * that can: the whole point of tapping a Signet is that the board is short
   * on a colour, and funding it with the one land that made that colour
   * defeats the exercise (two Islands and a Signet paying `{W}{U}{U}` — fund
   * from a Swamp, not from an Island). Then a source not yet open, with a
   * free option only. A Treasure funds one only when nothing plain can.
   */
  const coverGenericFrom = (exclude: ObjectId, of: readonly ManaType[] | null): ManaType | null => {
    // The kinds this unit may be, the payment's least wanted first.
    const kinds = (of ?? MANA_TYPES_ORDER).filter(() => true).sort(
      (a, b) => Number(wantedColors.has(a)) - Number(wantedColors.has(b)),
    );
    const floating = kinds.find((m) => spare[m] > 0 && fundable[m] > 0);
    if (floating !== undefined) {
      const countedForGeneric = spareTotal() <= cost.generic;
      spare[floating] -= 1;
      fundable[floating] -= 1;
      if (countedForGeneric) genericNeed += 1;
      return floating;
    }
    // Anything already open but the converter being funded — another
    // converter's leftover too: a Plains funds one Mystic Gate, whose {U}{U}
    // funds a second. Everything open was funded before this one, so there's
    // no cycle, and `steps` below activates funders first. Not a source
    // whose mana is kept for a kind of spell: a converter's cost is an
    // ability's, which that mana can't pay (`fundable` above, `Game.removeMana`
    // — fuzzer seed 20 funded a Twilight Mire with a land's creature-only {B}).
    const eligible = (t: Tapped): boolean => t.src.id !== exclude && paysAbilities(t.opt.tag);
    const dull = (src: ManaSource): boolean =>
      src.options.every(
        (o) => o.anyColor === 0 && !o.fixed.some((m) => wantedColors.has(m)),
      );
    const take = (t: Tapped): ManaType | null => {
      if (of === null) return takeGeneric(t);
      for (const m of kinds) if (takeSpecific(t, m)) return m;
      return null;
    };
    for (const t of tapped) {
      if (!eligible(t) || !dull(t.src)) continue;
      const m = take(t);
      if (m !== null) return m;
    }
    for (const t of tapped) {
      if (!eligible(t)) continue;
      const m = take(t);
      if (m !== null) return m;
    }
    // A source opened here is never funded itself, so only its free options
    // count: a filter land funds another with its {C}, or not at all.
    const freeOptions = (s: ManaSource): ManaOption[] =>
      s.options.filter((o) => !costsMana(o) && paysAbilities(o.tag) && tollBearable(o) && canUse(s, o));
    const priced = sources.flatMap((s) => {
      if (isTapped(s) || s.id === exclude) return [];
      const making = freeOptions(s).filter((o) => of === null || of.some((m) => o.fixed.includes(m) || anyUnitMakes(o, m)));
      return making.length === 0 ? [] : [{ s, price: leastPrice(making) }];
    });
    const free = priced.map(({ s }) => s);
    // Sol Ring's own mana before Urza's {U} for tapping it.
    const cheapest = Math.min(1, ...priced.map(({ s, price }) => (s.reserved === true ? 2 : price)));
    const plainFree = priced.filter(({ s, price }) => price <= cheapest && s.reserved !== true).map(({ s }) => s);
    // Life weighed last: a toll-free source funds it, then a Treasure, then
    // one that would cost life.
    const paysToll = (s: ManaSource): boolean => Math.min(...freeOptions(s).map(lifeToll)) > 0;
    const painless = lifeLast ? plainFree.filter((s) => !paysToll(s)) : plainFree;
    const treasures = lifeLast ? free.filter(spentBeforeLife) : [];
    const from =
      painless.length > 0 ? painless : treasures.length > 0 ? treasures : plainFree.length > 0 ? plainFree : free;
    const next = from.find(dull) ?? from[0];
    if (next === undefined) return borrow();
    const want =
      of === null
        ? null
        : (kinds.find((m) => freeOptions(next).some((o) => o.fixed.includes(m) || anyUnitMakes(o, m))) ?? null);
    const opt = optionsFor({ ...next, options: freeOptions(next) }, want)[0];
    return take(open(next, opt));
    // Last, a unit already paying the cost, if the converter being funded
    // pays it back out of its output (`openFunded`): two Mystic Gates and a
    // Plains are {W}{W}{W} — the Plains funds the first gate, and one of its
    // {W}, already counted toward the spell, funds the second, whose {W}{W}
    // stand in for it.
    function borrow(): ManaType | null {
      if (borrowedFor === null) return null;
      for (const m of kinds) {
        for (const t of tapped) {
          if (!eligible(t)) continue;
          const i = t.lendable.findIndex((lent) => lent.m === m);
          if (i < 0) continue;
          const [lent] = t.lendable.splice(i, 1);
          borrowedFor.push(lent);
          return m;
        }
      }
      return null;
    }
  };
  // What a source's colours are worth keeping for the rest of the hand
  // (`ManaPlanningView.keep`): a fresh source for generic mana is the
  // cheapest of these to give up, then the one making fewest colours, then
  // list order.
  // What the other cards still castable after this payment want, colour by
  // colour (`ManaPlanningView.keepCosts`): castable meaning a mana value
  // within the sources and floating mana this payment leaves.
  // A colour is wanted as much as the one card wanting most of it: that many
  // sources of it cast any of those cards. More cards wanting it add only a
  // tenth each (`KEEP_EXTRA`), a tie-break. Summed, two cards wanting {W}
  // each outweighed the one wanting {U}, and a {2} was paid with the only
  // Island while two white sources stayed — Bruce Banner then couldn't be
  // cast (a bug report, kept game 25ATN, 2026-11-28).
  const keep: Partial<Record<ManaType, number>> | undefined = (() => {
    if (view.keepCosts === undefined || view.keepCosts.length === 0) return undefined;
    const left = poolTotal(pool) + sources.reduce((n, s) => n + (s.count ?? 1), 0) - manaValue(cost);
    const most: Partial<Record<ManaType, number>> = {};
    const total: Partial<Record<ManaType, number>> = {};
    for (const other of view.keepCosts) {
      if (manaValue(other) > left) continue;
      for (const c of COLORS) {
        if (other.colored[c] <= 0) continue;
        most[c] = Math.max(most[c] ?? 0, other.colored[c]);
        total[c] = (total[c] ?? 0) + other.colored[c];
      }
    }
    const out: Partial<Record<ManaType, number>> = {};
    for (const c of COLORS) {
      const top = most[c];
      if (top !== undefined) out[c] = top + KEEP_EXTRA * ((total[c] ?? top) - top);
    }
    return out;
  })();
  // Kept for the whole plan: a source's options don't change, and `nextByKeep` asks
  // about every source for every unit of generic (80 Treasures and an {X} spell
  // spent seconds here, 2026-11-09).
  const made = new Map<ManaSource, Set<ManaType>>();
  const makesOf = (src: ManaSource): Set<ManaType> => {
    const known = made.get(src);
    if (known !== undefined) return known;
    const makes = new Set<ManaType>();
    for (const o of src.options) {
      for (const m of o.fixed) makes.add(m);
      if (o.anyColor > 0) for (const m of o.anyColorOf ?? COLORS) makes.add(m);
    }
    made.set(src, makes);
    return makes;
  };
  // How many sources this payment leaves making each colour: a colour wanted
  // once and made by one Swamp is scarce, one wanted three times and made by
  // twenty Islands isn't. Counted as the payment goes, not once up front: a
  // fixed count scored all three Forests below either Island, and a {3} took
  // every Forest (a live bot misplay, 2026-10-07: Urza's Incubator, then no
  // green for Miirym). Counted up the first time it's asked, then changed as a
  // source is opened or put back (`noteUse`): `supplied` is what each adds.
  const supply: Record<ManaType, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  const supplied = new Map<ManaSource, number>();
  function resupply(src: ManaSource): void {
    if (supplied.size === 0) return;
    const now = isTapped(src) ? 0 : (src.count ?? 1) - (uses.get(src.id) ?? 0);
    const was = supplied.get(src) ?? 0;
    if (now === was) return;
    supplied.set(src, now);
    for (const m of makesOf(src)) supply[m] += now - was;
  }
  const supplyLeft = (m: ManaType): number => {
    if (supplied.size === 0) {
      for (const src of sources) supplied.set(src, 0);
      sources.forEach(resupply);
    }
    return supply[m];
  };
  // A source's worth to the rest of the hand: for each colour it makes, how
  // much that colour is wanted over how many untapped sources still make it.
  // A colour nothing wants adds nothing, and isn't counted.
  const keepScore = (wants: readonly ManaType[]): number => {
    let score = 0;
    for (const m of wants) score += (keep?.[m] ?? 0) / Math.max(1, supplyLeft(m));
    return score;
  };
  // How many colours `src` can make (a fixed {C} isn't one), as bits: a set
  // built from every option of every source was a third of a plan's time on
  // a wide board.
  const MANA_BIT: Record<ManaType, number> = { W: 1, U: 2, B: 4, R: 8, G: 16, C: 32 };
  const colourCount = (src: ManaSource): number => {
    let bits = 0;
    for (const o of src.options) {
      for (const m of o.fixed) if (m !== "C") bits |= MANA_BIT[m];
      if (o.anyColor > 0) for (const m of o.anyColorOf ?? COLORS) bits |= MANA_BIT[m];
    }
    let count = 0;
    for (; bits !== 0; bits &= bits - 1) count += 1;
    return count;
  };
  // Sorted within each group only: converters and the last resorts stay
  // where `order` put them, which the plan depends on.
  // Then `avoid` last (a man-land paying its own animation stays untapped to
  // attack), a source that costs life after every one that doesn't — even a
  // creature (a bug report, 2026-10-15: Mana Confluence paid 1 life beside an
  // untapped Llanowar Elves; a painland's free {C} costs none), a creature
  // after the rest (its tap costs an attack or a block),
  // and among the rest the source the hand needs least, then one whose tap
  // has no other use (`ManaSource.otherUse`: Homeward Path made only {C}, so
  // it paid before every Mountain and its ability was never there on another
  // player's turn — kept live games, 2026-11-27: tapped at the end of 25 of
  // its controller's 31 turns, six times with another land untapped), then
  // the one making fewest colours:
  // with no other card to weigh, Sol Ring's colourless pays an Arcane Signet
  // before two coloured lands do (a bug report, 2026-10-06: the lands went
  // first, in battlefield order, as `Game.manaSources` lists them).
  // The keep score is read afresh for each unit of generic, as sources go.
  interface Ranked {
    readonly src: ManaSource;
    readonly i: number;
    readonly group: number;
    readonly avoided: number;
    readonly toll: number;
    readonly creature: number;
    readonly restricted: number;
    readonly otherUse: number;
    readonly colours: number;
    /** The colours it makes that the rest of the hand wants. */
    readonly wants: readonly ManaType[];
  }
  // Read when the first unit of generic asks: a cost with none never does.
  let rankedOnce: Ranked[] | null = null;
  const ranked = (): Ranked[] => {
    rankedOnce ??= sources.map((src, i) => {
      let toll = Infinity;
      for (const o of src.options) toll = Math.min(toll, lifeToll(o));
      return {
        src,
        i,
        group: groupAt(src, toll),
        avoided: src.id === avoid ? 1 : 0,
        toll,
        creature: src.isCreature === true ? 1 : 0,
        restricted: restrictedRank(src),
        otherUse: src.otherUse === true ? 1 : 0,
        colours: colourCount(src),
        wants: keep === undefined ? [] : [...makesOf(src)].filter((m) => (keep[m] ?? 0) !== 0),
      };
    });
    return rankedOnce;
  };

  // What puts one source ahead of another whatever is tapped, before a keep
  // score is asked: the sources in tiers of those alike in it, the first tier to
  // be given up first. Sorted once a plan, and then only looked through. Sorted
  // by score for every unit, a {300} from 370 sources sorted them 300 times, and
  // so did a large X with Urza beside fifteen Treasures, each of which moves the
  // supply of {U}.
  const before = (a: Ranked, b: Ranked): number =>
    a.group - b.group || a.avoided - b.avoided || a.toll - b.toll || a.creature - b.creature || a.restricted - b.restricted;
  let tiersOnce: Ranked[][] | null = null;
  const tiers = (): readonly (readonly Ranked[])[] => {
    if (tiersOnce !== null) return tiersOnce;
    tiersOnce = [];
    for (const e of [...ranked()].sort(before)) {
      const last = tiersOnce[tiersOnce.length - 1];
      if (last !== undefined && before(last[0], e) === 0) last.push(e);
      else tiersOnce.push([e]);
    }
    return tiersOnce;
  };
  /** The untapped source to give up next for one generic, `passed` left out. */
  const nextByKeep = (passed: ReadonlySet<ManaSource>): ManaSource | undefined => {
    for (const tier of tiers()) {
      let next: Ranked | undefined;
      let score = 0;
      for (const e of tier) {
        if (isTapped(e.src) || passed.has(e.src)) continue;
        const its = keepScore(e.wants);
        if (next === undefined || (its - score || e.otherUse - next.otherUse || e.colours - next.colours || e.i - next.i) < 0) {
          next = e;
          score = its;
        }
      }
      if (next !== undefined) return next.src;
    }
    return undefined;
  };
  /** Take one generic from `t` toward the cost itself, recording it as
   * lendable. */
  const payGenericWith = (t: Tapped): boolean => {
    const m = takeGeneric(t);
    if (m === null) return false;
    t.lendable.push({ m, generic: true });
    return true;
  };
  const coverGeneric = (): boolean => {
    for (const t of tapped) if (payGenericWith(t)) return true;
    const passed = new Set<ManaSource>();
    for (let next = nextByKeep(passed); next !== undefined; next = nextByKeep(passed)) {
      const t = openFunded(next, null);
      if (t !== null && payGenericWith(t)) return true;
      passed.add(next);
    }
    return false;
  };

  for (const color of COLORS) {
    for (let i = 0; i < need[color]; i += 1) if (!coverSpecific(color)) return null;
  }
  for (let i = 0; i < need.C; i += 1) if (!coverSpecific("C")) return null;
  for (let i = 0; i < genericNeed; i += 1) if (!coverGeneric()) return null;

  // Converters last, each spending from the pool: every ordinary source
  // first, then the converters in the order they were opened — one funded by
  // another's leftover was opened after it (`coverGenericFrom`), so the mana
  // is there when `useManaSource` runs. A stable sort keeps that order.
  // A sacrificed source goes after the sources it isn't funding, so Spire of
  // Industry's "only if you control an artifact" still holds when its one
  // artifact is the Treasure paying beside it.
  const stepRank = (t: Tapped): number => (t.spends.length > 0 ? 2 : t.opt.sacrifices === true ? 1 : 0);
  const steps = [...tapped].sort((a, b) => stepRank(a) - stepRank(b));
  return steps.map((t) => {
    // Everything it makes, used or left floating — its own units first, then
    // the extra ones, which are `extraFrom`'s.
    const leftAny = defaultUnitOf(t.opt, view.preferred);
    const ownAny = t.freeAny - t.freeAnyExtra.length;
    const units: readonly PlannedUnit[] = [
      ...t.produced.map((m, i) => ({ m, extra: t.producedExtra[i] })),
      ...t.freeFixed.map((m, i) => ({ m, extra: t.freeFixedExtra[i] })),
      ...Array.from({ length: t.freeAny }, (_, i) => ({
        m: leftAny,
        extra: i < ownAny ? undefined : t.freeAnyExtra[i - ownAny],
      })),
    ];
    return planStep(t.src, t.opt, units, [...t.spends]);
  });
}

/**
 * {@link planPayment} for a spell that reads the colours spent on it (converge,
 * sunburst): its generic mana asked for in a colour not spent yet, one colour
 * after another, for as long as that can be paid with no more life. `null` if
 * the plain cost can't be paid. Painful Truths took {2}{B} from two colours
 * with four on the board (2026-12-16).
 */
export function planColorfulPayment(
  view: ManaPlanningView,
  cost: ManaCost,
  purpose: ManaPurpose,
  avoid?: ObjectId,
  exclude?: ObjectId,
): ManaPayment | null {
  let best = planPayment(view, cost, purpose, avoid, exclude);
  if (best === null) return null;
  let asked = cost;
  for (const color of COLORS) {
    if (asked.generic === 0) break;
    if (asked.colored[color] > 0) continue;
    const wider = { ...asked, generic: asked.generic - 1, colored: { ...asked.colored, [color]: 1 } };
    const plan = planPayment(view, wider, purpose, avoid, exclude);
    if (plan === null || lifeSpent(plan) > lifeSpent(best)) continue;
    best = plan;
    asked = wider;
  }
  return best;
}

/**
 * The full worked-out payment for `cost` — hybrid pips resolved, sources
 * chosen, life counted — or `null` if it can't be paid. Every caster,
 * activator and ward check reaches this through `Game.payMana`; feed the
 * result to `Game.executePayment`.
 *
 * `avoid` is a preference: that source is tried last, so a permanent isn't
 * casually tapped for its own ability's mana cost when something else could
 * pay. `exclude` is a fact: that source cannot be used at all, because it is
 * already being tapped to pay a `{T}` cost and rule 602.2a doesn't let one
 * permanent pay two tap costs at once.
 */
export function planPayment(
  view: ManaPlanningView,
  cost: ManaCost,
  purpose: ManaPurpose,
  avoid?: ObjectId,
  exclude?: ObjectId,
): ManaPayment | null {
  if (view.onlyAsColorless !== undefined) {
    // Celestial Dawn: the pips rewritten as only its mana may pay them, and
    // no other permission left to widen them again (rule 101.2).
    const { onlyAsColorless, spendAs, spendUnits: _units, spendAsWithin: _within, ...rest } = view;
    return planPayment(rest, costAsOnlyColorless(cost, onlyAsColorless, spendAs === "any-type"), purpose, avoid, exclude);
  }
  const plain = withoutLastTries(view);
  const resolved = resolveHybridCost(plain, withLifeForPips(pipsAsSpendable(cost, view.spendUnits), view.lifeForPips), avoid, exclude);
  // The life the pips take comes out of what the tolls may spend.
  const steps =
    resolved === null ? null : planManaPayment({ ...plain, life: view.life - resolved.life }, resolved.concrete, avoid, exclude);
  if (resolved === null || steps === null) {
    const found = searchPayment(view, cost, purpose, { avoid, exclude });
    if (found !== null) return found;
    // What the search leaves to the passes, once more with Crystal Vein's {C}{C}
    // and not its {C}: the passes take the one that keeps it.
    const sources = view.sources.map((s) => {
      const options = s.options.filter((o) => !s.options.some((p) => isRicherOption(p, o, true)));
      return options.length === s.options.length ? s : { ...s, options };
    });
    return sources.some((s, i) => s !== view.sources[i]) ? planPayment({ ...view, sources }, cost, purpose, avoid, exclude) : null;
  }
  // What `spendFromPool` takes: the cost as this payment may pay it, so a
  // unit spent "as though it were mana of any color" isn't asked to be the
  // colour it isn't. Same total, so the mana spent counts the same.
  return {
    steps,
    life: resolved.life,
    ...(resolved.lifeRather !== undefined && resolved.lifeRather > 0 ? { lifeRather: resolved.lifeRather } : {}),
    resolved: costAsSpendableWithin(resolved.concrete, view),
    purpose,
  };
}

/** The life `p` costs in all: its symbols paid so, and what its sources take. */
const lifeSpent = (p: ManaPayment): number => p.steps.reduce((n, s) => n + s.pain + s.lifeCost, p.life);

/** `plan`, a payment about to be made, off fewer of its sources where some of them
 * pay and give up no more. A plan takes sources symbol by symbol, and a filter
 * land or a Signet makes more than it was used for: {W}{U}{B} tapped two Plains,
 * Darkwater Catacombs and Mystic Gate, where one Plains does. */
export function leanest(
  plan: ManaPayment,
  view: ManaPlanningView,
  cost: ManaCost,
  purpose: ManaPurpose,
  how: { readonly avoid?: ObjectId; readonly exclude?: ObjectId },
): ManaPayment {
  // Where no mana is left over, and none only changed color, all of it is needed.
  const nets = plan.steps.map((step) => step.mana.length - step.spends.length);
  if (nets.every((n) => n > 0) && nets.reduce((n, net) => n + net, poolSize(view.pool)) <= manaValue(plan.resolved)) return plan;
  const isLost = ({ sacrifice, counterCost }: ManaPlanStep): boolean => sacrifice || counterCost !== undefined;
  const lost = (p: ManaPayment): number => p.steps.filter(isLost).length;
  const used = view.sources.filter((s) => plan.steps.some((step) => step.source === s.id));
  // The one that gives up the most is the first to go, and then what comes last.
  const givesUp = (s: ManaSource): number =>
    plan.steps.reduce((n, step) => (step.source === s.id ? n + (isLost(step) ? 100 : 0) + step.pain + step.lifeCost : n), 0) +
    (s.reserved === true || s.id === how.avoid ? 1000 : 0) +
    (s.isCreature === true ? 0.5 : 0) +
    (s.otherUse === true ? 0.25 : 0);
  for (const s of [...used].reverse().sort((a, b) => givesUp(b) - givesUp(a))) {
    const others = { ...view, sources: used.filter((other) => other !== s) };
    const less = searchPayment(others, cost, purpose, how);
    // A stack of tokens is one source, however many of them are tapped.
    if (less !== null && less.steps.length < plan.steps.length && lifeSpent(less) <= lifeSpent(plan) && lost(less) <= lost(plan)) {
      return leanest(less, others, cost, purpose, how);
    }
  }
  return plan;
}

/** `view` as the passes read it: no option that is {@link searchPayment}'s
 * alone (`ManaOption.lastTry`). */
function withoutLastTries(view: ManaPlanningView): ManaPlanningView {
  if (!view.sources.some((s) => s.options.some((o) => o.lastTry === true))) return view;
  return {
    ...view,
    sources: view.sources.flatMap((s) => {
      const options = s.options.filter((o) => o.lastTry !== true);
      return options.length === 0 ? [] : [options.length === s.options.length ? s : { ...s, options }];
    }),
  };
}

// --- the last try: every way to pay ------------------------------------

/** A permanent that may be tapped toward a cost itself rather than for mana: a
 * creature convoking (rule 702.51a) pays {1} or one mana of a colour of its
 * own, an artifact improvising (702.126a) {1}. `count`: a token stack's
 * tokens, one each. */
export interface CostTapper {
  readonly id: ObjectId;
  readonly colors: readonly Color[];
  readonly count: number;
}

/** What one tap of a {@link CostTapper} pays. */
export interface CostTap {
  readonly id: ObjectId;
  readonly pays: "generic" | Color;
}

/** How many choices {@link searchPayment} makes before it gives up. A cost that
 * can be paid takes a few dozen; one that can't, where the numbers and the
 * colours leave it open, may come to this. */
const SEARCH_LIMIT = 1500;
/** And how many times it puts a source to use, since every choice counts the
 * board over again: all 1500 come to under this off a dozen sources, and off
 * fifty they were 550,000, a third of a second for a cost a little past what
 * they make. With an {X} spell in hand there were 196 of those for one list of
 * legal plays, 27 seconds (Kinnan, Bonder Prodigy beside Enduring Vitality and
 * Nyxbloom Ancient, 2026-12-30). At 100,000 it lost two payable costs in 9,000. */
const SEARCH_WORK = 250_000;

/** Mana types as bits, to ask whether a unit can be one of several at once. */
const TYPE_BIT: Readonly<Record<ManaType, number>> = { W: 1, U: 2, B: 4, R: 8, G: 16, C: 32 };
const ANY_TYPE = 63;
const typeBits = (types: readonly ManaType[]): number => types.reduce((bits, m) => bits | TYPE_BIT[m], 0);
/** Beside the colours, of what may be tapped toward a symbol: anything that may
 * be tapped toward the cost, the symbol being generic mana. */
const ANY_TAPPER = 64;

/** A {@link ManaOption} as the search reads it: each unit it makes, as the types
 * it can be, whether it may pay a converter's cost and whose it is when it's an
 * extra one; and each unit of mana it costs, as the types that pay it. */
interface Making {
  readonly option: ManaOption;
  readonly units: readonly { readonly can: number; readonly funds: boolean; readonly extra: ObjectId | undefined }[];
  readonly price: readonly number[];
  readonly toll: number;
}
/** Kept with the option, which one list of sources hands to every payment. */
const makingsRead = new WeakMap<ManaOption, Making>();
function makingOf(option: ManaOption): Making {
  const known = makingsRead.get(option);
  if (known !== undefined) return known;
  const extras = option.extras ?? [];
  const typed = extras.filter((e) => e.type !== undefined);
  const flexible = extras.filter((e) => e.type === undefined);
  const funds = paysAbilities(option.tag);
  const anyBits = typeBits(option.anyColorOf ?? COLORS);
  const making: Making = {
    option,
    units: [
      ...option.fixed.slice(0, option.fixed.length - typed.length).map((m) => ({ can: TYPE_BIT[m], funds, extra: undefined })),
      ...Array.from({ length: option.anyColor - flexible.length }, () => ({ can: anyBits, funds, extra: undefined })),
      ...typed.map((e) => ({ can: TYPE_BIT[e.type ?? "C"], funds: paysAbilities(e.tag), extra: e.from })),
      ...flexible.map((e) => ({ can: anyBits, funds: paysAbilities(e.tag), extra: e.from })),
    ],
    price: [...(option.hybridCost ?? []).map(typeBits), ...Array<number>(option.genericCost).fill(ANY_TYPE)],
    toll: option.pain + option.lifeCost,
  };
  makingsRead.set(option, making);
  return making;
}
/** The most of something one source gives, used `uses` times: by the best of its
 * makings, or by the `tapped` it pays tapped toward the cost, or by both where a
 * making leaves it untapped (Vivi Ornitier's). */
const bestOf = (makings: readonly Making[], of: (making: Making) => number, uses: number, tapped: number): number =>
  makings.reduce((best, m) => Math.max(best, of(m) * uses + (m.option.untapped === true ? tapped : 0)), tapped);
/** Whom an option taps that taps nobody else: one way to. */
const NOBODY: readonly (readonly ObjectId[])[] = [[]];
/** How many other permanents `option` taps as its cost, and which it may. */
const tapsHowMany = (option: ManaOption): number => option.tapsOthers?.length ?? 0;
const lendersOf = (option: ManaOption): readonly ObjectId[] => option.tapsFrom ?? option.tapsOthers ?? [];
/** One text for the sources that make the same, kept with their options:
 * whichever permanent each was to tap as its cost, which is chosen here. */
const optionTexts = new WeakMap<readonly ManaOption[], string>();
function optionsText(options: readonly ManaOption[]): string {
  let text = optionTexts.get(options);
  if (text === undefined) {
    text = JSON.stringify(
      options.map((o) => ({
        ...o,
        takes: undefined,
        ...(o.tapsOthers === undefined ? {} : { tapsOthers: tapsHowMany(o), tapsFrom: lendersOf(o), tapsSource: undefined, lastTry: undefined }),
      })),
    );
    optionTexts.set(options, text);
  }
  return text;
}

/** One permanent of an {@link Alike}, or a stack of tokens, and what of it is
 * used. */
interface AlikeMember {
  readonly id: ObjectId;
  readonly kind: Alike;
  readonly source: ManaSource | undefined;
  /** Its own options, in the order of the kind's `makings`. */
  readonly makings: readonly Making[];
  /** How many of it are used for mana, of `count` that may be. */
  readonly count: number;
  used: number;
  /** How many are tapped, of the `tokens` it is: for its own mana, toward the
   * cost, or as another option's. */
  readonly tokens: number;
  tapped: number;
  /** How many of those may be tapped toward the cost, and are: of a stack, no
   * more than its player named. */
  readonly toward: number;
  helping: number;
}

/** Permanents that do the same for a payment, so that which of them is used
 * makes no difference and is never tried twice. */
interface Alike {
  readonly members: AlikeMember[];
  /** The first member's: the others' are the same but for what they tap. */
  readonly makings: readonly Making[];
  readonly snow: boolean;
  /** The colours each pays tapped toward the cost, {@link ANY_TAPPER} with
   * them; 0 for one that can't be. */
  readonly taps: number;
  /** Reached for in this order, the least first (`RANK`). */
  readonly rank: number;
}
/** What puts a source, or one way to use it, behind the others: the sum. Its
 * life costs less than a permanent used up, but for a payer low on life. */
const RANK = { otherUse: 1, creature: 2, converter: 4, tapsSource: 5, life: 8, lastResort: 16, lifeWhenLow: 24, avoided: 32, reserved: 64 } as const;

/** A source put to use: what each unit it makes was taken as (undefined: left
 * over), and what a converter's cost was paid with and off which sources. */
interface Used {
  readonly source: ManaSource;
  readonly making: Making;
  /** What it taps as its cost, beside itself. */
  readonly lent: readonly ObjectId[];
  readonly as: (ManaType | undefined)[];
  readonly spends: ManaType[];
  readonly funders: Used[];
}

/** One way to pay a symbol: a unit of mana of these types, or something tapped
 * toward it (`taps`), the settled cost having `as` for it; so much generic mana;
 * or 2 life. */
type Way =
  | { readonly by: "unit"; readonly can: number; readonly snow: boolean; readonly taps: number; readonly as: Color | "C" | "snow" }
  | { readonly by: "generic"; readonly amount: number }
  | { readonly by: "life"; readonly rather: boolean };
/** Mana of its own type for a symbol first, then generic mana, then life, as
 * `resolveHybridCost` settles one. */
const WAY_ORDER: Readonly<Record<Way["by"], number>> = { unit: 0, generic: 1, life: 2 };

/** The sources of `view` this payment may use, `tappers`, and what a mana
 * ability could tap as its cost (`lendable`: which of them could), by what they
 * do. */
function alikesFor(
  view: ManaPlanningView,
  usable: readonly { readonly source: ManaSource; readonly makings: readonly Making[] }[],
  tappers: ReadonlyMap<ObjectId, CostTapper>,
  lendable: ReadonlyMap<ObjectId, string>,
  avoid: ObjectId | undefined,
): Alike[] {
  const kinds = new Map<string, Alike>();
  const add = (id: ObjectId, source: ManaSource | undefined, makings: readonly Making[], rank: number, text: string): void => {
    const tapper = tappers.get(id);
    const taps = tapper === undefined ? 0 : typeBits(tapper.colors) | ANY_TAPPER;
    const key = `${rank}|${taps}|${source?.snow === true}|${lendable.get(id) ?? ""}|${text}`;
    let kind = kinds.get(key);
    if (kind === undefined) kinds.set(key, (kind = { members: [], makings, snow: source?.snow === true, taps, rank }));
    kind.members.push({ id, kind, source, makings, count: source?.count ?? 1, used: 0, tokens: Math.max(tapper?.count ?? 1, tokensOf(view, id)), tapped: 0, toward: tapper?.count ?? 0, helping: 0 });
  };
  const sources = new Set<ObjectId>();
  for (const { source, makings } of usable) {
    sources.add(source.id);
    const rank =
      (source.reserved === true ? RANK.reserved : 0) +
      (source.id === avoid ? RANK.avoided : 0) +
      (makings.every((m) => usesUp(m.option)) ? RANK.lastResort : 0) +
      (source.isCreature === true ? RANK.creature : 0) +
      (source.otherUse === true ? RANK.otherUse : 0);
    add(source.id, source, makings, rank, `${makings.length}${optionsText(source.options)}`);
  }
  for (const id of new Set([...tappers.keys(), ...lendable.keys()])) if (!sources.has(id)) add(id, undefined, [], 0, "");
  return [...kinds.values()].sort((a, b) => a.rank - b.rank);
}

/**
 * A way to pay `cost`, found by trying them: what every pass of
 * {@link planManaPayment} missed, each of them taking a source for a symbol and
 * not giving it back. {W}{U}{B} off a Swamp, an Island and Skycloud Expanse put
 * the Swamp into the Expanse's {1}, had no {B} left, and refused the spell (the
 * card check, 2026-12-24); of random boards with a Signet or a filter land, one
 * payable cost in thirty to a hundred went that way.
 *
 * With `tappers` — what may be tapped toward the cost itself, by convoke or
 * improvise — it says which are, and which are better tapped for their mana
 * (rules 702.51a, 702.126a, 601.2g): Sol Ring for its {C}{C} and Seat of the
 * Synod for its {U}, the other artifacts for {1} each. What makes no mana is
 * tapped first, so as many help as can.
 *
 * `all`: every one of them has to pay something, being the ones a player named.
 *
 * The coloured symbols go first, the ones the fewest things pay ahead of the
 * rest, what a converter costs right after the symbol it was used for; then
 * generic mana, which only takes counting. It runs only where the passes found
 * nothing, so it changes no payment that worked, and a cost there aren't units
 * enough for is refused by a count.
 */
export function searchPayment(
  view: ManaPlanningView,
  asked: ManaCost,
  purpose: ManaPurpose,
  how: { readonly avoid?: ObjectId; readonly exclude?: ObjectId; readonly tappers?: readonly CostTapper[]; readonly all?: true } = {},
): ManaPayment | null {
  const { avoid, exclude, tappers = [] } = how;
  // Left to the passes: symbols paid in life by choice, colours each spent once,
  // mana that may be spent as another type on some of the symbols alone, and a
  // creature paying a symbol that some mana may be spent on as another colour.
  if ((view.phyrexianLife ?? 0) > 0 || view.spendAsWithin !== undefined) return null;
  if (tappers.length > 0 && (view.onlyAsColorless !== undefined || (view.spendUnits?.length ?? 0) > 0)) return null;
  const cost = withLifeForPips(pipsAsSpendable(asked, view.spendUnits), view.lifeForPips);
  if (cost.hybrid.some((pip) => pip.some((o) => o.kind === "color" && o.distinct === true))) return null;

  const usable = view.sources.flatMap((source) => {
    if (source.id === exclude) return [];
    const makings = source.options
      .filter((o) => !(o.lifeCost > 0 && view.cantPayLife === true) && (o.tag?.restriction === undefined || view.canPay({ type: "C", ...o.tag })))
      .map(makingOf);
    return makings.length === 0 ? [] : [{ source, makings }];
  });
  const tapperOf = new Map(tappers.map((t) => [t.id, t]));
  const making = new Set(usable.map(({ source }) => source.id));
  const onlyTapped = tappers.filter((t) => !making.has(t.id));
  const floating = view.pool.filter((unit) => view.canPay(unit)).map((unit) => ({
    can: TYPE_BIT[unit.type],
    type: unit.type,
    funds: unit.notGeneric !== true && paysAbilities(unit),
    generic: unit.notGeneric !== true,
    snow: isSnowMana(unit),
    left: unitCount(unit),
  }));

  // The symbols, each with the ways to pay it. Mana spent as though it were
  // another type pays one of that type (rule 609.4b); a creature only its own.
  const inColor = (c: Color, onX: boolean): Way => ({
    by: "unit",
    can: view.spendAs === undefined ? TYPE_BIT[c] : ANY_TYPE,
    snow: false,
    taps: onX ? ANY_TAPPER : TYPE_BIT[c],
    as: c,
  });
  const inColorless: Way = { by: "unit", can: view.spendAs === "any-type" ? ANY_TYPE : TYPE_BIT.C, snow: false, taps: 0, as: "C" };
  const inSnow: Way = { by: "unit", can: ANY_TYPE, snow: true, taps: 0, as: "snow" };
  const lifePays = view.cantPayLife !== true && view.cantPayLifeForPips !== true;
  const symbols: (readonly Way[])[] = [
    ...COLORS.flatMap((c) => Array.from({ length: cost.colored[c] }, (_, i) => [inColor(c, i < (cost.coloredOnX?.[c] ?? 0))])),
    ...Array.from({ length: cost.colorless }, () => [inColorless]),
    ...Array.from({ length: cost.snow }, () => [inSnow]),
    ...cost.hybrid.map((pip) =>
      pip
        .flatMap((o): Way[] =>
          o.kind === "color"
            ? [inColor(o.color, o.onX === true)]
            : o.kind === "colorless"
              ? [inColorless]
              : o.kind === "snow"
                ? [inSnow]
                : o.kind === "generic"
                  ? [{ by: "generic", amount: o.amount }]
                  : lifePays
                    ? [{ by: "life", rather: o.rather === true }]
                    : [],
        )
        .sort((a, b) => WAY_ORDER[a.by] - WAY_ORDER[b.by]),
    ),
  ];

  // Whether there are units enough at all, and enough for each colour.
  const most = (of: (making: Making) => number, tapped: (t: CostTapper) => boolean): number => {
    let n = 0;
    for (const { source, makings } of usable) {
      const tapper = tapperOf.get(source.id);
      n += bestOf(makings, of, source.count ?? 1, tapper !== undefined && tapped(tapper) ? tapper.count : 0);
    }
    for (const t of onlyTapped) if (tapped(t)) n += t.count;
    return n;
  };
  // What a mana ability could tap as its cost (Springleaf Drum), and which of
  // them could; what does nothing else for this payment is idle.
  const lendings = [...new Set(usable.flatMap(({ makings }) => makings.flatMap((m) => (tapsHowMany(m.option) === 0 ? [] : [lendersOf(m.option)]))))];
  const lendable = new Map<ObjectId, string>();
  lendings.forEach((from, i) => {
    for (const id of new Set(from)) lendable.set(id, `${lendable.get(id) ?? ""}${i},`);
  });
  const idle = [...lendable.keys()].filter((id) => !making.has(id) && !tapperOf.has(id));
  /** What a source brings: its mana, less what that costs. */
  const brings = (making: Making): number => making.units.length - making.price.length;
  /** The most `open` could come to, each at its best, with so many `tokens` of
   * each untapped. What a mana ability taps as its cost isn't there for itself
   * then: that takes at least what the least of them would have made, but for
   * the ones it takes nothing from (the `idle`, so many tokens of each, and what
   * makes its mana tapped too) — and one that would have tapped another itself (a
   * Springleaf Drum's, for Urza, Lord High Artificer), which is only missed once.
   * (Taken for one mana whatever it made, a creature a Drum taps under Enduring
   * Vitality and Nyxbloom Ancient left the count five too high, and every {X}
   * between was searched for in vain: `SEARCH_WORK`.) */
  const reach = (
    open: readonly { readonly id: ObjectId; readonly makings: readonly Making[]; readonly uses: number; readonly toward: number; readonly tokens: number }[],
    idleOnes: ReadonlyMap<ObjectId, number>,
  ): number => {
    let n = 0;
    const lends: { readonly id: ObjectId; readonly gain: number; readonly tapped: number; readonly from: readonly ObjectId[] | null }[] = [];
    for (const { id, makings, uses: times, toward } of open) {
      const best = bestOf(makings, brings, times, toward);
      n += best;
      const lending = makings.filter((m) => tapsHowMany(m.option) > 0);
      if (lending.length === 0) continue;
      const gain = best - bestOf(makings.filter((m) => tapsHowMany(m.option) === 0), brings, times, toward);
      const tapped = Math.min(...lending.map((m) => tapsHowMany(m.option) * times));
      if (gain <= 0 || tapped <= 0) continue;
      const from = lendersOf(lending[0].option);
      lends.push({ id, gain, tapped, from: lending.every(({ option }) => option.untapped === true && lendersOf(option) === from) ? from : null });
    }
    if (lends.length === 0) return n;
    // What tapping one takes, at the least, of those it takes anything from.
    let least = Math.max(...lends.map(({ gain }) => gain));
    const free = new Map(idleOnes);
    for (const { id, makings, uses: times, toward, tokens } of open) {
      if (tokens <= 0 || !lendable.has(id)) continue;
      const helps = toward > 0 ? 1 : 0;
      const taken = times <= 0 ? helps : bestOf(makings, brings, 1, helps) - bestOf(makings.filter(({ option }) => option.untapped === true), brings, 1, 0);
      if (taken <= 0) free.set(id, tokens);
      else least = Math.min(least, taken);
    }
    // The mana there is only for tapping something that is missed nowhere.
    let owing = 0;
    let ofTurned = 0;
    let swapped = 0;
    const by = new Map<readonly ObjectId[], number>();
    for (const { id, gain, tapped, from } of lends) {
      const some = Math.min(gain, least * tapped);
      owing += some;
      if (lendable.has(id)) swapped += Math.max(least, some);
      if (from !== null) by.set(from, (by.get(from) ?? 0) + some);
      else ofTurned += some;
    }
    const freeOf = (from: Iterable<ObjectId>): number => [...from].reduce((k, id) => k + (free.get(id) ?? 0), 0);
    const apart = [...by].reduce((k, [from, some]) => k + Math.min(some, least * freeOf(new Set(from))), 0);
    return n - owing + Math.min(owing, least * freeOf(free.keys()) + swapped, ofTurned + apart);
  };
  const supplyOf = (way: Way): number =>
    way.by !== "unit"
      ? Infinity
      : floating.reduce((n, f) => n + ((f.can & way.can) !== 0 && (!way.snow || f.snow) ? f.left : 0), 0) +
        most(
          (making) => making.units.reduce((n, u) => n + ((u.can & way.can) !== 0 ? 1 : 0), 0),
          (t) => (way.taps & (typeBits(t.colors) | ANY_TAPPER)) !== 0,
        );
  const spared = (ways: readonly Way[]): boolean =>
    ways.some((way) => way.by === "life" || (way.by === "generic" && (cost.twobridReduction ?? 0) > 0));
  const units =
    floating.reduce((n, f) => n + f.left, 0) +
    reach(
      [
        ...usable.map(({ source, makings }) => ({ id: source.id, makings, uses: source.count ?? 1, toward: tapperOf.get(source.id)?.count ?? 0, tokens: tokensOf(view, source.id) })),
        ...onlyTapped.map((t) => ({ id: t.id, makings: [], uses: 0, toward: t.count, tokens: tokensOf(view, t.id) })),
      ],
      new Map(idle.map((id) => [id, tokensOf(view, id)])),
    );
  if (units < cost.generic + symbols.reduce((n, ways) => n + (spared(ways) ? 0 : 1), 0)) return null;
  const supplies = new Map(symbols.map((ways) => [ways, ways.reduce((n, way) => n + supplyOf(way), 0)]));
  const wanted = new Map<string, number>();
  for (const ways of symbols) {
    const [way] = ways;
    if (ways.length !== 1 || way.by !== "unit") continue;
    const same = `${way.as}${way.taps}`;
    wanted.set(same, (wanted.get(same) ?? 0) + 1);
    if ((wanted.get(same) ?? 0) > (supplies.get(ways) ?? 0)) return null;
  }

  // The search. Whatever takes something puts it back before anything else is
  // tried, so what is here is always what the choices made so far come to.
  const kinds = alikesFor(view, usable, tapperOf, lendable, avoid);
  /** The kinds of permanent each mana ability that taps others as its cost may
   * tap (Springleaf Drum, Urza, Lord High Artificer), what each brings
   * otherwise with it, the least first. */
  const lentTo = new Map(
    lendings.map((from) => {
      const ids = new Set(from);
      const worth = kinds.flatMap((kind) =>
        ids.has(kind.members[0].id) ? [{ kind, worth: bestOf(kind.makings, brings, 1, kind.taps === 0 ? 0 : 1) }] : [],
      );
      return [from, worth.sort((a, b) => a.worth - b.worth)] as const;
    }),
  );
  const lendersFor = (option: ManaOption): readonly { readonly kind: Alike; readonly worth: number }[] =>
    tapsHowMany(option) === 0 ? [] : (lentTo.get(lendersOf(option)) ?? []);
  const rankOf = (kind: Alike, making: Making): number =>
    kind.rank +
    (making.price.length > 0 ? RANK.converter : 0) +
    ((lendersFor(making.option)[0]?.worth ?? 0) > 0 ? RANK.tapsSource : 0) +
    (usesUp(making.option) && !kind.makings.every((m) => usesUp(m.option)) ? RANK.lastResort : 0) +
    (hurtsToUse(making.option.rider) ? RANK.tapsSource : 0) +
    (making.toll === 0 ? 0 : view.lowLife === true ? RANK.lifeWhenLow : RANK.life);
  const uses = kinds
    .flatMap((kind) => kind.makings.map((making) => ({ kind, making, rank: rankOf(kind, making) })))
    .sort((a, b) => a.rank - b.rank || b.making.units.length - a.making.units.length);
  // Crystal Vein sacrificed for {C}{C} rather than tapped for {C}.
  const dearer = uses.filter(
    ({ kind, making }) =>
      making.price.length === 0 &&
      usesUp(making.option) &&
      kind.makings.some((m) => m.price.length === 0 && !usesUp(m.option) && m.units.length < making.units.length),
  );
  const tappingOthers = uses
    .filter(({ making }) => tapsHowMany(making.option) > 0)
    .sort((a, b) => b.making.units.length - a.making.units.length);
  const dearerCount = dearer.reduce((n, { kind }) => n + kind.members.reduce((k, m) => k + m.count, 0), 0);
  const members = new Map(kinds.flatMap((kind) => kind.members.map((m) => [m.id, m] as const)));
  const owed: { readonly ways: readonly Way[]; readonly by: Used | null }[] = symbols
    .map((ways) => ({ ways, by: null }))
    .sort((a, b) => (supplies.get(b.ways) ?? 0) - (supplies.get(a.ways) ?? 0));
  const unfunded: Used[] = [];
  let nextConverter = 0;
  const inUse: Used[] = [];
  const taps: CostTap[] = [];
  const settled: Way[] = [];
  let generic = cost.generic;
  let genericTapped = 0;
  const mustTap = tappers.reduce((n, t) => n + t.count, 0);
  let discount = cost.twobridReduction ?? 0;
  let spentLife = 0;
  let tried = 0;
  let worked = 0;

  const typeOf = (can: number): ManaType =>
    view.preferred.find((m) => (can & TYPE_BIT[m]) !== 0) ?? MANA_TYPES.find((m) => (can & TYPE_BIT[m]) !== 0) ?? "C";
  const restsOn = (used: Used, on: Used): boolean => used === on || used.funders.some((f) => restsOn(f, on));

  const untappedOf = (kind: Alike): AlikeMember | undefined => kind.members.find((m) => m.tapped < m.tokens);
  /** What one more permanent of `kind` brings where no mana ability taps it. */
  const otherwise = (kind: Alike): number =>
    bestOf(
      kind.makings.filter(({ option, price }) => price.length === 0 && (tapsHowMany(option) === 0 || lendersFor(option).some((k) => untappedOf(k.kind) !== undefined))),
      brings,
      1,
      kind.taps === 0 ? 0 : 1,
    );
  /** Whom `making` may tap as its cost: one of each kind, or where it taps
   * several, those of least use. Nobody, once, for one that taps nobody. */
  const lenders = ({ option }: Making): readonly (readonly ObjectId[])[] => {
    const many = tapsHowMany(option);
    if (many === 0) return NOBODY;
    if (many === 1) return lendersFor(option).flatMap(({ kind }) => untappedOf(kind)?.id ?? []).map((id) => [id]);
    const picked = lendersFor(option)
      .flatMap(({ kind }) => kind.members.flatMap((m) => Array<ObjectId>(Math.min(many, m.tokens - m.tapped)).fill(m.id)))
      .slice(0, many);
    return picked.length < many ? [] : [picked];
  };
  /** The first of them that bring less themselves than `making` makes. */
  const gainful = (making: Making): readonly ObjectId[] | undefined => {
    if (tapsHowMany(making.option) === 1) {
      for (const { kind } of lendersFor(making.option)) {
        const m = untappedOf(kind);
        if (m !== undefined && otherwise(kind) < making.units.length) return [m.id];
      }
      return undefined;
    }
    const [lent] = lenders(making);
    const lost = lent?.flatMap((id) => members.get(id) ?? []).reduce((n, { kind }) => n + otherwise(kind), 0) ?? 0;
    return lost < making.units.length ? lent : undefined;
  };

  /** Put one of `kind` to use for `making`, tapping `lent` as its cost, what
   * mana it costs still to be paid. Null where none is left, or its life can't
   * be spent. */
  const use = (kind: Alike, making: Making, lent: readonly ObjectId[]): { readonly used: Used; undo(): void } | null => {
    worked += 1;
    if (making.toll > 0 && spentLife + making.toll >= view.life) return null;
    const at = kind.makings.indexOf(making);
    for (const member of kind.members) {
      if (member.source === undefined || member.used >= member.count) continue;
      const own = member.makings[at];
      const taps = [...(own.option.untapped === true ? [] : [member]), ...lent.flatMap((id) => members.get(id) ?? [])];
      taps.forEach((m) => (m.tapped += 1));
      const untap = (): void => taps.forEach((m) => (m.tapped -= 1));
      if (taps.some((m) => m.tapped > m.tokens)) {
        untap();
        continue;
      }
      const used: Used = { source: member.source, making: own, lent, as: own.units.map(() => undefined), spends: [], funders: [] };
      member.used += 1;
      spentLife += own.toll;
      inUse.push(used);
      const undo = (): void => {
        inUse.pop();
        spentLife -= own.toll;
        member.used -= 1;
        untap();
      };
      return { used, undo };
    }
    return null;
  };

  /** Put one of `kind` to use for `making`, what that costs owed next, and go
   * on with `then`: false, and all as it was, where that pays nothing. */
  const putToUse = (kind: Alike, making: Making, then: (used: Used) => boolean): boolean => {
    const typed = making.price.filter((price) => price !== ANY_TYPE);
    for (const lent of lenders(making)) {
      const put = use(kind, making, lent);
      if (put === null) continue;
      for (const price of typed) owed.push({ ways: [{ by: "unit", can: price, snow: false, taps: 0, as: "C" }], by: put.used });
      for (let n = typed.length; n < making.price.length; n += 1) unfunded.push(put.used);
      if (then(put.used)) return true;
      unfunded.length -= making.price.length - typed.length;
      owed.length -= typed.length;
      put.undo();
    }
    return false;
  };

  /** Each way to have one unit of the types `can`, for the cost or for the
   * converter `by`, until what is still owed can be paid with it taken. */
  const withUnit = (can: number, snow: boolean, by: Used | null): boolean => {
    const goesOn = (type: ManaType, funder: Used | null): boolean => {
      if (by === null) return settle();
      by.spends.push(type);
      if (funder !== null) by.funders.push(funder);
      if (settle()) return true;
      if (funder !== null) by.funders.pop();
      by.spends.pop();
      return false;
    };
    for (const f of floating) {
      if (f.left === 0 || (f.can & can) === 0 || (snow && !f.snow) || (by !== null && !f.funds)) continue;
      f.left -= 1;
      if (goesOn(f.type, null)) return true;
      f.left += 1;
    }
    const fits = (u: Making["units"][number], ofSnow: boolean): boolean =>
      (u.can & can) !== 0 && (!snow || (ofSnow && u.extra === undefined)) && (by === null || u.funds);
    const takes = (used: Used, i: number): boolean => {
      const type = typeOf(used.making.units[i].can & can);
      used.as[i] = type;
      if (goesOn(type, used)) return true;
      used.as[i] = undefined;
      return false;
    };
    // What a source in use has left over, but for one that rests on `by`.
    for (const used of [...inUse]) {
      if (by !== null && restsOn(used, by)) continue;
      let seen = 0;
      for (let i = 0; i < used.as.length; i += 1) {
        const u = used.making.units[i];
        if (used.as[i] !== undefined || (u.can & ~seen) === 0 || !fits(u, used.source.snow === true)) continue;
        seen |= u.can;
        if (takes(used, i)) return true;
      }
    }
    for (const { kind, making } of uses) {
      const i = making.units.findIndex((u) => fits(u, kind.snow));
      if (i >= 0 && putToUse(kind, making, (used) => takes(used, i))) return true;
    }
    return false;
  };

  /** Tap one of `kind` toward the cost; null where none is left. */
  const tap = (kind: Alike, pays: CostTap["pays"]): (() => void) | null => {
    const member = kind.members.find((m) => m.tapped < m.tokens && m.helping < m.toward);
    if (member === undefined) return null;
    member.tapped += 1;
    member.helping += 1;
    taps.push({ id: member.id, pays });
    return () => {
      taps.pop();
      member.tapped -= 1;
      member.helping -= 1;
    };
  };

  /** Each kind of permanent that may be tapped toward a symbol, of the ones
   * that make mana (`makers`) or the ones that don't. */
  const withTap = (way: Extract<Way, { by: "unit" }>, makers: boolean): boolean => {
    for (const kind of kinds) {
      if ((kind.taps & way.taps) === 0 || kind.makings.length > 0 !== makers) continue;
      const undo = tap(kind, way.taps === ANY_TAPPER ? "generic" : (way.as as Color));
      if (undo === null) continue;
      if (settle()) return true;
      undo();
    }
    return false;
  };

  const settleBy = (way: Way, by: Used | null): boolean => {
    if (way.by === "unit") {
      if (by !== null) return withUnit(way.can, way.snow, by);
      if (withTap(way, false)) return true;
      settled.push(way);
      if (withUnit(way.can, way.snow, null)) return true;
      settled.pop();
      return withTap(way, true);
    }
    if (way.by === "life" && view.life - spentLife - 2 < 1) return false;
    const off = way.by === "generic" ? Math.min(way.amount, discount) : 0;
    const change = (n: 1 | -1): void => {
      if (way.by === "life") spentLife += 2 * n;
      else generic += (way.amount - off) * n;
      discount -= off * n;
    };
    settled.push(way);
    change(1);
    if (settle()) return true;
    change(-1);
    settled.pop();
    return false;
  };

  /** The next thing owed: a symbol, of the cost or of what a converter in use
   * costs; then that converter's generic mana; then the cost's. */
  function settle(): boolean {
    tried += 1;
    if (tried > SEARCH_LIMIT || worked > SEARCH_WORK) return false;
    const next = owed.pop();
    if (next !== undefined) {
      if (next.ways.some((way) => settleBy(way, next.by))) return true;
      owed.push(next);
      return false;
    }
    const by = unfunded.pop();
    if (by === undefined) return settleGeneric();
    if (withUnit(ANY_TYPE, false, by)) return true;
    unfunded.push(by);
    return false;
  }

  /** The cost's generic mana, once nothing else is owed: any unit pays it, so
   * more is put to use until there are enough. What gives nothing up goes first,
   * and only where that falls short, as few as will do of what makes more for
   * giving something up (`dearer`). */
  function settleGeneric(): boolean {
    const missing =
      generic -
      floating.reduce((n, f) => n + (f.generic ? f.left : 0), 0) -
      inUse.reduce((n, used) => n + used.as.reduce((k, m) => k + (m === undefined ? 1 : 0), 0), 0);
    // Not counted out where all of it at once would be too little.
    for (let n = missing > 0 && unused(false) < missing ? dearerCount + 1 : 0; n <= dearerCount; n += 1) {
      if (countOut(missing, n, [])) return true;
      // A permanent tapped as a mana ability's cost may bring more so than
      // tapped toward the cost, or for another's: {C}{C} for Grand Architect.
      if (tappingOthers.length > 0 && countOut(missing, n, tappingOthers)) return true;
    }
    return missing > 0 && withConverter(missing);
  }

  /** The most that what nothing has used yet could still bring, `costing` with
   * the sources that cost mana to use, or without them. */
  function unused(costing: boolean): number {
    const idleOnes = new Map(idle.map((id) => [id, tokensOf(view, id) - (members.get(id)?.tapped ?? 0)]));
    // Of a stack, some may make mana and the others be tapped toward the cost.
    let beside = 0;
    const open = [...members.values()].map((m) => {
      const untapped = m.tokens - m.tapped;
      const makings = m.makings.filter(({ option, price }) => (untapped > 0 || option.untapped === true) && (costing || price.length === 0));
      const uses = m.count - m.used;
      const toward = Math.min(untapped, m.toward - m.helping);
      if (makings.length > 0 && uses > 0) beside += Math.max(0, toward - uses);
      return { id: m.id, makings, uses, toward, tokens: untapped };
    });
    return reach(open, idleOnes) + beside;
  }

  /** Whether the sources that cost no mana and what may be tapped toward the
   * cost come to `missing` more generic mana, `dear` of the dearer uses among
   * them and those of `first` ahead of the rest. */
  function countOut(missing: number, dear: number, first: typeof uses): boolean {
    const undo: (() => void)[] = [];
    let short = missing;
    const tapped = genericTapped;
    const tapAll = (kind: Alike): void => {
      // The ones a player named pay before any mana does: each has to.
      while (kind.taps !== 0 && (how.all === true ? genericTapped < generic : short > 0)) {
        const back = tap(kind, "generic");
        if (back === null) return;
        undo.push(back);
        genericTapped += 1;
        short -= 1;
      }
    };
    const makeOne = (kind: Alike, making: Making): boolean => {
      const lent = gainful(making);
      const put = lent === undefined ? null : use(kind, making, lent);
      if (put === null) return false;
      undo.push(put.undo);
      short -= making.units.length;
      return true;
    };
    // Once more while that brings anything: what a mana ability taps as its cost
    // may have been worth as much itself, until another was tapped.
    const makeMore = (of: typeof uses): void => {
      for (let before = short + 1; short > 0 && short < before; ) {
        before = short;
        for (const { kind, making, rank } of of) {
          // For one mana a tap toward the cost does as well, and uses nothing up.
          const worth = kind.taps === 0 || making.units.length > 1 || rank < RANK.life;
          while (short > 0 && worth && making.price.length === 0 && makeOne(kind, making)) {
            // Another of the same.
          }
        }
      }
    };
    if (how.all !== true) makeMore(first);
    for (const kind of kinds) if (kind.makings.length === 0 || how.all === true) tapAll(kind);
    let left = dear;
    for (const { kind, making } of dearer) while (short > 0 && left > 0 && makeOne(kind, making)) left -= 1;
    makeMore(uses);
    for (const kind of kinds) tapAll(kind);
    if (short <= 0 && (how.all !== true || taps.length === mustTap)) return true;
    for (const back of undo.reverse()) back();
    genericTapped = tapped;
    return false;
  }

  /** The generic mana where counting leaves it `missing` some: one more source
   * put to use that costs mana and makes more (a filter land, Nykthos), what it
   * costs owed as a symbol's is, and the count made again. In the order of
   * `uses`, so that no two are tried both ways round. */
  function withConverter(missing: number): boolean {
    if (unused(true) < missing) return false;
    const from = nextConverter;
    for (let i = from; i < uses.length; i += 1) {
      const { kind, making } = uses[i];
      const free = kind.makings.filter(({ price }) => price.length === 0);
      if (making.price.length === 0 || brings(making) <= bestOf(free, brings, 1, kind.taps === 0 ? 0 : 1)) continue;
      nextConverter = i;
      if (putToUse(kind, making, settle)) return true;
    }
    nextConverter = from;
    return false;
  }

  if (!settle()) return null;

  // Every ordinary source first, then the ones sacrificed, then each converter
  // after what pays for it, as `planManaPaymentOrdered` has them.
  const steps: Used[] = [];
  const place = (used: Used): void => {
    if (steps.includes(used)) return;
    used.funders.forEach(place);
    steps.push(used);
  };
  const turn = (used: Used): number => (used.making.price.length > 0 ? 2 : used.making.option.sacrifices === true ? 1 : 0);
  [...inUse].sort((a, b) => turn(a) - turn(b)).forEach(place);
  const settledAs = (as: Color | "C" | "snow"): number => settled.filter((way) => way.by === "unit" && way.as === as).length;
  const inLife = settled.filter((way) => way.by === "life");
  const lifeRather = 2 * inLife.filter((way) => way.by === "life" && way.rather).length;
  return {
    steps: steps.map(({ source, making, lent, as, spends }) =>
      planStep(
        source,
        lent.length === 0 ? making.option : { ...making.option, tapsOthers: lent },
        making.units.map((u, i) => ({ m: as[i] ?? typeOf(u.can), extra: u.extra })),
        spends,
      ),
    ),
    life: 2 * inLife.length,
    ...(lifeRather > 0 ? { lifeRather } : {}),
    resolved: costAsSpendable(
      {
        generic: generic - genericTapped,
        colored: { W: settledAs("W"), U: settledAs("U"), B: settledAs("B"), R: settledAs("R"), G: settledAs("G") },
        colorless: settledAs("C"),
        snow: settledAs("snow"),
        x: 0,
        hybrid: [],
      },
      view.spendAs,
    ),
    purpose,
    ...(taps.length > 0 ? { taps } : {}),
  };
}
