/** Colors, mana, and mana costs. */

// Type-only, so nothing here participates in a runtime cycle — `filter.ts`
// and `effects.ts` both import this module for real.
import type { CardType, Keyword, Supertype } from "./cards/define.js";
import type { EffectAmount, EffectSpec } from "./effects.js";
import type { CardFilter } from "./filter.js";
import type { ObjectId } from "./primitives.js";
import type { ZoneType } from "./state.js";
import { hasSubtype } from "./subtypes.js";

export type Color = "W" | "U" | "B" | "R" | "G";

/** A concrete unit of mana: one of the five colors, or colorless (`C`). */
export type ManaType = Color | "C";

export type ManaPool = Record<ManaType, number>;

export const COLORS: readonly Color[] = ["W", "U", "B", "R", "G"];
export const MANA_TYPES: readonly ManaType[] = ["W", "U", "B", "R", "G", "C"];

/**
 * What a permanent tapped for mana produces instead of what its ability says
 * (rules 106.12b, 614.1a) — one entry of `StaticAbility.manaProduction`, or a
 * `PlayerEffect`'s. Only the permanent's own mana is changed: what triggered
 * mana abilities add on the tap isn't its own, and whatever the mana carries —
 * a restriction, a rider — all of it carries (rule 106.6a). `produces` changes
 * the type, `times` the amount; see `Game.manaProductionFor`.
 */
export interface ManaProductionRule {
  /** Which permanents, read from this rule's side: "Plains" (Reality Twist),
   * `{ type: "land", notSupertype: "basic" }` (Pale Moon); absent for any
   * permanent (Mana Reflection). */
  readonly filter?: CardFilter;
  /** The type it makes. `"any-color"` is "mana of a color of your choice"
   * (Pulse of Llanowar): chosen by whoever tapped it, as it's tapped, one
   * colour for all the land makes (its ruling). */
  readonly produces?: ManaType | "any-color";
  /** Whose tap it changes: this permanent's controller's (`"you"` — "if you
   * tap a land for mana") or anyone's (`"any"` — "if a land is tapped"). */
  readonly tapper: "you" | "any";
  /** "If you tap a permanent for mana, it produces twice as much of that mana
   * instead" (Mana Reflection; Nyxbloom Ancient's three). Several compound
   * (the ruling). */
  readonly times?: number;
  /** "If a land is tapped for **two or more** mana" (Damping Sphere): applies
   * only when the permanent would make at least this much. */
  readonly atLeast?: number;
  /** "Instead of any other **color**" (Hall of Gemstone): {C} isn't a colour,
   * so colorless mana stays as it is (its ruling). */
  readonly colorsOnly?: true;
  /** "Instead of **white** mana" (Quarum Trench Gnomes): only units of these
   * types change; any other type the permanent makes stays as it is (a
   * Plains Island's {U}). Absent, every type changes but what `colorsOnly`
   * keeps. */
  readonly insteadOf?: readonly ManaType[];
  /** "Instead of any other type **and amount**" (Contamination): one mana,
   * however much the land would have made. A land that would make none still
   * makes none: there's no mana to replace (rule 106.5). */
  readonly one?: true;
  /** "**Spells and abilities you control** that would add colored mana
   * instead add that much white mana" (False Dawn, a turn's player effect —
   * `produces: "W"`, `colorsOnly: true`, `tapper: "you"`): every unit any
   * spell or ability its owner controls adds (rule 614.1a), not only a
   * tapped permanent's — `Game.addMana` replaces it as it's added, and the
   * auto-payer plans with the sources' options changed to match
   * (`manaOptionColoredAs`). `filter` and `times` play no part. Read on a
   * player effect only (`Game.addMana` looks no further). */
  readonly bySpellsAndAbilities?: true;
}

/**
 * Every way to add `amount` mana of `colors` as "two mana of different
 * colors" (Firemind Vessel) or "two mana of any one color and two mana of any
 * other color" (Open the Omenpaths): groups of `perColor` units, each group a
 * different colour. The order of the colours doesn't matter, so each way is
 * listed once.
 */
export function differentManaSplits(colors: readonly ManaType[], amount: number, perColor: number): ManaType[][] {
  const groups = Math.floor(amount / Math.max(1, perColor));
  const out: ManaType[][] = [];
  const pick = (from: number, chosen: readonly ManaType[]): void => {
    if (chosen.length === groups) {
      out.push(chosen.flatMap((c) => Array<ManaType>(perColor).fill(c)));
      return;
    }
    for (let i = from; i < colors.length; i += 1) pick(i + 1, [...chosen, colors[i]]);
  };
  if (groups > 0) pick(0, []);
  return out;
}

export const emptyPool = (): ManaPool => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });

export const poolTotal = (pool: ManaPool): number =>
  MANA_TYPES.reduce((sum, type) => sum + pool[type], 0);

/**
 * What a restricted unit of mana may be spent on (rule 106.6) — "Spend this
 * mana only to cast a creature spell of the chosen type" and its relatives.
 *
 * Both clauses are optional and at least one must be set; a unit whose
 * restriction permits neither the spell nor the ability in front of it simply
 * can't pay for it. `text` is for the log and the mana display, and is the
 * card's own wording. `notSpell` is the other shape, a deny-list, and is set
 * alone.
 */
export interface ManaRestriction {
  /** "This mana can't be spent to cast nonartifact spells" (Karn, Legacy
   * Reforged; a Powerstone): a deny-list rather than an allow-list. The
   * mana pays for anything but casting a spell that matches — an artifact
   * spell, any ability, a ward cost, a cost paid as something resolves
   * (Karn's ruling). Set alone, without `spell` / `abilityOf`. */
  readonly notSpell?: CardFilter;
  /** Spells this mana may be cast with (Ancient Ziggurat: any creature
   * spell). Matched against the card being cast, which is still in its
   * pre-cast zone at payment time — so this reads printed characteristics,
   * which is what "a creature spell" means. */
  readonly spell?: CardFilter;
  /** Permanents whose *activated abilities* this mana may also pay for
   * (Eldrazi Temple, Castle Garenbrig: "…or activate abilities of Eldrazi").
   * Absent means the mana is for casting only. Only an ability of a
   * permanent on the battlefield — "abilities of creatures" means creature
   * permanents (rule 109.2), which is Castle Garenbrig's and Eldrazi
   * Temple's ruling — unless `abilityOfAnyZone`. */
  readonly abilityOf?: CardFilter;
  /** `abilityOf` reaches a card's abilities in any zone: "an ability of a
   * creature **source**" (Secluded Courtyard) names a source, not a
   * permanent (rule 109.2a). */
  readonly abilityOfAnyZone?: true;
  /** Only a spell cast from where this says, and matching `spell` if set — see
   * {@link ManaCastFrom}. */
  readonly castFrom?: ManaCastFrom;
  /** "This mana can't be spent to cast spells from your hand" (Heartwood
   * Crafter): a deny-list, as `notSpell` is. It pays for anything but casting a
   * spell from these zones, an ability included. Set alone. */
  readonly notCastFrom?: readonly ZoneType[];
  /** The other things this mana may pay for, beside `spell` and `abilityOf`
   * (or on their own): see {@link ManaSpendPurpose}. */
  readonly purposes?: readonly ManaSpendPurpose[];
  readonly text: string;
}

/**
 * Where a spell must be cast from for this mana to pay for it (rule 106.6):
 * "from your graveyard" (Lord of the Forsaken: `zones` with `yours`, the card's
 * owner the player spending it), "from exile" (Interdimensional Web Watch),
 * "from anywhere other than your hand" (Mm'menon, the Right Hand: `notZones`).
 * `withFlashback` is "spells with flashback from a graveyard" (Altar of the
 * Lost): any graveyard (the rulings), the flashback printed, given by an effect,
 * or the one it's being cast for.
 */
export interface ManaCastFrom {
  readonly zones?: readonly ZoneType[];
  readonly notZones?: readonly ZoneType[];
  readonly yours?: true;
  readonly withFlashback?: true;
}

/**
 * A thing "spend this mana only to …" (rule 106.6) names that isn't a spell
 * or a permanent's abilities by filter:
 *
 * - `"turn-face-up"`: turning a permanent face up (rule 116.2b — Overgrown
 *   Zealot); `"unlock-door"`: unlocking a Room's door (rule 709.5e — Creeping
 *   Peeper). Special actions, so neither is an ability of anything.
 * - `"face-down-spell"`: "to cast face-down spells" (Tin Street Gossip): a
 *   spell cast face down by morph, megamorph or disguise (rule 708.4), all of
 *   its cost. A face-down permanent is a creature (708.2a), so "to turn
 *   creatures face up" is `"turn-face-up"`.
 * - `"morph-cost"`: "to pay a morph cost" (Qarsi Deceiver): turning a permanent
 *   face up for its morph or megamorph cost (702.37e; a megamorph cost is a
 *   morph cost, 702.37b), not a disguise cost. `"manifested-face-up"`: "to pay
 *   a mana cost to turn a manifested creature face up" (701.40b), not a
 *   cloaked one's (701.58b). Narrower parts of `"turn-face-up"`.
 * - `"disturb"`: "to pay a disturb cost" (Unblinking Observer): a spell cast
 *   for its disturb cost (rule 702.146), whatever spell it is.
 * - `"equip-ability"`: an equip ability (Ronin, Shadow Stalker), not every
 *   ability of an Equipment; `"power-up-ability"` (Quinjet Technician, rule
 *   702.193a); `"class-level"`: a Class's level bar (Sorcerer Class, rule
 *   716.2a).
 * - `"cost-with-x"`: "on costs that contain {X}" (Rosheen Meanderer's ruling:
 *   a spell's total cost, an activated ability's cost, a suspend cost, or a
 *   cost asked for as something resolves). All of that cost, not just its X.
 * - `"kicked-spell"`: "to cast kicked spells" (Elfhame Druid; rule 702.33d), all
 *   of the cost, cast with its kicker paid (Volshe Tideturner beside its `spell`).
 * - `"cost-with-c"`: "a cost that contains {C}" (Cultivator Drone): as
 *   `"cost-with-x"`, a spell's total cost, an activated ability's cost, or a cost
 *   asked for otherwise. All of that cost, not just its {C}.
 * - `"foretell"`: "to foretell a card from your hand" (Karfell Harbinger), the
 *   special action's {2} (rule 702.143a).
 * - `"cumulative-upkeep"`: "to pay cumulative upkeep costs" (Adarkar Unicorn, rule
 *   702.24a; `UnlessOption.paysFor`).
 */
export type ManaSpendPurpose =
  | "turn-face-up"
  | "morph-cost"
  | "manifested-face-up"
  | "face-down-spell"
  | "unlock-door"
  | "disturb"
  | "equip-ability"
  | "power-up-ability"
  | "class-level"
  | "cost-with-x"
  | "cost-with-c"
  | "kicked-spell"
  | "foretell"
  | "cumulative-upkeep";

/**
 * How freely a payment may spend mana (rules 118.14, 609.4b): `"any-color"`
 * is "spend mana as though it were mana of any color" — any unit pays a
 * coloured pip, but a `{C}` pip still wants colourless mana; `"any-type"` is
 * "mana of any type can be spent" — any unit pays any pip, `{C}` included.
 * It changes how a cost may be paid, never the cost or what was spent. See
 * `mana-payment.ts`'s `costAsSpendable`.
 */
export type WideSpendAs = "any-color" | "any-type";

/**
 * One type of mana only, spent as though it were one colour or any colour
 * (rule 609.4b): "you may spend white mana as though it were red mana"
 * (Sunglasses of Urza), "colorless mana as though it were mana of any color"
 * (Abstruse Appropriation). A pip keeps its own colour too, so this widens the
 * pip rather than folding it into generic: `mana-payment.ts`'s
 * `pipsAsSpendable`. `unit: "snow"` is mana from a snow source, whatever its
 * type (snow isn't a type of mana — rules 107.4h, 609.4b): Draugr
 * Necromancer's "you may spend mana from snow sources as though it were mana
 * of any color to cast those spells", `{ unit: "snow", as: "any-color" }`.
 */
export interface SpendUnitAs {
  readonly unit: ManaType | "snow";
  readonly as: Color | "any-color";
}

export type SpendAs = WideSpendAs | SpendUnitAs;

/**
 * One unit of mana sitting in a player's pool (rule 106.4).
 *
 * The pool is a **list of units** rather than a count per colour, because
 * three printed things need to know about one *particular* unit of mana and
 * not just how much there is: a restriction on what it may be spent on, a
 * rider that fires when it is spent (Path of Ancestry), and mana that
 * survives the end of a step (Savage Ventmaw). A count can carry none of
 * those. {@link poolCounts} rebuilds the old view for everything that only
 * wants totals.
 *
 * In practice the pool is empty almost all the time — the engine auto-pays,
 * so mana is usually made and spent inside one operation and never lands
 * here. It lands here when a player activates a mana ability by hand, and
 * that is exactly the path where an untagged pool would lose the restriction
 * and let Cavern of Souls' mana pay for anything.
 */
export interface ManaUnit {
  readonly type: ManaType;
  readonly restriction?: ManaRestriction;
  /** "This mana can't be spent to pay generic mana costs" (Jegantha, the
   * Wellspring): it pays only pips of its own type, a hybrid pip's
   * coloured half included (its ruling), never generic mana or {X}. */
  readonly notGeneric?: true;
  /** "You don't lose this mana as steps and phases end" (Savage Ventmaw).
   * Still emptied at cleanup — the permission is for the turn, not forever. */
  readonly persists?: boolean;
  /** "This mana lasts until end of combat" (firebending): kept as the
   * combat phase's steps end, lost as it does. */
  readonly untilEndOfCombat?: boolean;
  /** "…and that spell can't be countered" (Cavern of Souls, Delighted
   * Halfling) — a property the *spell* gains by being paid for with this
   * mana, so it can't live on the land's own card definition. */
  readonly uncounterable?: boolean;
  /** "If that mana is spent on a [filter] spell, it gains [keywords] until
   * end of turn" (Carnelian Orb of Dragonkind — rule 106.6): what the spell
   * this unit pays for gets, as `add-mana`'s `spellGains` says. */
  readonly spellGains?: {
    readonly spell?: CardFilter;
    readonly keywords?: readonly Keyword[];
    readonly lasting?: true;
    readonly uncounterable?: true;
  };
  /** "If that mana is spent to cast a [filter] spell, that creature enters
   * with an additional +1/+1 counter on it" (rule 106.6), as `add-mana`'s
   * `spellEntersWith` says. */
  readonly spellEntersWith?: { readonly spell?: CardFilter; readonly counter: string; readonly amount: EffectAmount };
  /** Fires when this unit is spent — Path of Ancestry's "When that mana is
   * spent to cast a creature spell that shares a creature type with your
   * commander, scry 1". Carried as plain data so it survives a snapshot. */
  readonly onSpend?: ManaSpendRider;
  /** What made it — see {@link ManaOrigin}. */
  readonly from?: ManaOrigin;
  /** How many identical units this entry of a pool stands for, where more
   * than one: a run, a representation and never a rule (one unit when
   * absent). Only {@link addPoolUnits} makes one — a big add at once, or more
   * of the same mana added onto a run — so a pool of a few units is one unit
   * an entry as it always was. Every read counts through {@link unitCount},
   * {@link poolSize} and {@link poolCounts}, and a spend takes one unit off
   * with {@link takePoolUnit}: a Krenko, Mob Boss loop under Mana Echoes
   * adds a thousand {C} a trigger, and a million single units made every
   * copy of the state and every payment plan read a million objects
   * (2026-11-29). */
  readonly count?: number;
}

/** How many units of mana one pool entry stands for (see `ManaUnit.count`). */
export const unitCount = (unit: ManaUnit): number => unit.count ?? 1;

/** How many units of mana are in `pool`, of `type` if given — what
 * `pool.length` was before runs (`ManaUnit.count`). */
export function poolSize(pool: readonly ManaUnit[], type?: ManaType): number {
  let n = 0;
  for (const unit of pool) if (type === undefined || unit.type === type) n += unit.count ?? 1;
  return n;
}

/** The fewest identical units one add makes a run of (`ManaUnit.count`).
 * Below it each unit is its own entry, as every small pool is. */
export const MANA_RUN_MIN = 32;

/** One unit of `unit`'s mana, without a run's count. */
export const singleUnit = (unit: ManaUnit): ManaUnit => {
  if (unit.count === undefined) return unit;
  const { count: _count, ...one } = unit;
  return one;
};

/** A pool entry of `n` units of `unit`'s mana (one unit, no count, at 1). */
export const poolEntry = (unit: ManaUnit, n: number): ManaUnit => (n === 1 ? singleUnit(unit) : { ...unit, count: n });

/** Whether two pool entries are the same mana, whatever their counts: what
 * may share a run. A difference in any part (a restriction, a rider, what
 * made it) keeps them apart; plain data, so compared as written. */
function sameMana(a: ManaUnit, b: ManaUnit): boolean {
  if (a.type !== b.type) return false;
  return JSON.stringify(singleUnit(a)) === JSON.stringify(singleUnit(b));
}

/** Add `n` units of `unit`'s mana to the end of `pool`: onto the last entry
 * where it's a run of the same mana, as a run of its own when `n` is at least
 * {@link MANA_RUN_MIN}, else one entry a unit. The units are in the order
 * they were added either way (`poolUnitsSince` reads them back). */
export function addPoolUnits(pool: ManaUnit[], unit: ManaUnit, n: number): void {
  if (n <= 0) return;
  const one = singleUnit(unit);
  const last = pool.length > 0 ? pool[pool.length - 1] : undefined;
  if (last !== undefined && last.count !== undefined && sameMana(last, one)) {
    pool[pool.length - 1] = { ...last, count: last.count + n };
    return;
  }
  if (n >= MANA_RUN_MIN) {
    pool.push({ ...one, count: n });
    return;
  }
  for (let i = 0; i < n; i += 1) pool.push({ ...one });
}

/** Take one unit off the entry at `index` of `pool` — the entry itself where
 * it's one unit, else one off its run — and return it as a single unit. */
export function takePoolUnit(pool: ManaUnit[], index: number): ManaUnit {
  const entry = pool[index];
  if (entry.count !== undefined && entry.count > 1) {
    pool[index] = entry.count === 2 ? singleUnit(entry) : { ...entry, count: entry.count - 1 };
    return singleUnit(entry);
  }
  pool.splice(index, 1);
  return singleUnit(entry);
}

/** The units added to `pool` since it held `mark` units (`poolSize`), one a
 * unit, oldest first. Only for a pool nothing was spent from since: what one
 * mana ability just made. */
export function poolUnitsSince(pool: readonly ManaUnit[], mark: number): ManaUnit[] {
  const out: ManaUnit[] = [];
  let skip = mark;
  for (const entry of pool) {
    const n = entry.count ?? 1;
    if (skip >= n) {
      skip -= n;
      continue;
    }
    const one = singleUnit(entry);
    for (let i = skip; i < n; i += 1) out.push(one);
    skip = 0;
  }
  return out;
}

/**
 * What made a unit of mana: the card types, subtypes and supertypes of the
 * source of the ability or spell that added it, as they were when it did —
 * "mana from an artifact", "mana from a Treasure". Taken as the mana is
 * made, because the source is often gone by the time the mana is spent (a
 * Treasure sacrificed for it). Extra mana a triggered mana ability adds
 * (rule 605.1b — "whenever you tap a creature for mana, add an additional
 * {G}") is that ability's source's, not the tapped permanent's.
 */
export interface ManaOrigin {
  readonly types: readonly CardType[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly Supertype[];
  /** Which permanent made it, and its stint on the battlefield (rule 400.7) —
   * "mana produced by Barracks of the Thousand". */
  readonly object?: ObjectId;
  readonly stint?: number;
}

/** Which sources of mana count — a `CardFilter.manaFrom` clause. Every field
 * given must match. */
export interface ManaFromSpec {
  readonly type?: CardType;
  readonly subtype?: string;
  readonly supertype?: Supertype;
  /** The filter's source itself made it — its current stint on the
   * battlefield. The caller compares that (`CardFilter.manaFrom` does). */
  readonly fromSource?: true;
}

/** Whether mana made by `origin` is mana from what `spec` names. A source
 * that was every creature type (changeling) made mana from each of them. */
export const manaOriginMatches = (origin: ManaOrigin, spec: ManaFromSpec): boolean =>
  (spec.type === undefined || origin.types.includes(spec.type)) &&
  (spec.subtype === undefined || hasSubtype(origin.subtypes, spec.subtype)) &&
  (spec.supertype === undefined || origin.supertypes.includes(spec.supertype));

/**
 * One unit of mana as it was spent on a spell or an activated ability: its
 * type and what made it. A restriction or a rider has done its work by then,
 * so a spent record keeps neither. `GameObject.manaSpent`, read by
 * {@link spentManaCount}.
 */
export interface SpentMana {
  readonly type: ManaType;
  readonly from?: ManaOrigin;
}

/**
 * What to count of the mana spent on something — the one read behind
 * `CardFilter.manaSpent` and the `{ manaSpentOf }` amount.
 *
 * - `type`: only mana of this type or these types ("{C}", rule 106.1b).
 * - `colorWord`: as `type` for one colour the card spells as a word ("at least
 *   three white mana" — adamant): a text-changing effect changes the word and
 *   leaves a mana symbol alone (rule 612.2), so a clause says which it has.
 * - `from`: only mana made by a matching source ("mana from a Treasure"; {S},
 *   rule 107.4h).
 * - `count`: `"units"` (the default) counts mana; `"colors"` the different
 *   colours of it (converge, sunburst; colourless isn't a colour, rule 106.1b);
 *   `"most-of-one-color"` the mana of the colour there's most of (Henge Walker).
 * - `per`: how many whole groups of this many ("for each {G}{G} spent": two
 *   and two more is two, and a third alone adds nothing).
 */
export interface ManaSpentQuery {
  readonly type?: ManaType | readonly ManaType[];
  readonly colorWord?: Color;
  readonly from?: ManaFromSpec;
  readonly count?: "units" | "colors" | "most-of-one-color";
  readonly per?: number;
}

/** How much of `units` `query` counts. `isFromSource` answers a `from`
 * asking for `fromSource`, which needs the asker's own stint; without it,
 * none is from the source. */
export function spentManaCount(
  units: readonly SpentMana[],
  query: ManaSpentQuery,
  isFromSource?: (origin: ManaOrigin) => boolean,
): number {
  const { type, colorWord, from, count = "units", per } = query;
  const types = colorWord !== undefined ? [colorWord] : type === undefined ? undefined : typeof type === "string" ? [type] : type;
  const counted = units.filter((unit) => {
    if (types !== undefined && !types.includes(unit.type)) return false;
    if (from === undefined) return true;
    if (unit.from === undefined || !manaOriginMatches(unit.from, from)) return false;
    return from.fromSource !== true || isFromSource?.(unit.from) === true;
  });
  let n: number;
  if (count === "units") n = counted.length;
  else if (count === "colors") n = COLORS.filter((c) => counted.some((unit) => unit.type === c)).length;
  else n = Math.max(0, ...COLORS.map((c) => counted.filter((unit) => unit.type === c).length));
  return per === undefined ? n : Math.floor(n / per);
}

/** A triggered ability that fires when one unit of mana is spent on a
 * matching spell (rule 106.12 / 603.2e). */
export interface ManaSpendRider {
  /** The permanent that made the mana — `ctx.source` when the rider fires. */
  readonly source: ObjectId;
  readonly sourceName: string;
  /** `source`'s battlefield stint as it made the mana: the object the rider's
   * "this artifact" means (rule 607.2a, 400.7 — Forger's Foundry), the
   * delayed ability's `sourceStint`. */
  readonly sourceStint?: number;
  /** Only fires if the spell paid for matches. Absent means any spell.
   * `"shares-type-with-commander"` reads the commander's creature types as the
   * mana is spent (Path of Ancestry's ruling: "checked immediately after you
   * cast a creature spell", not as the ability was activated). */
  readonly spell?: CardFilter | "shares-type-with-commander";
  /** It fires for an activated ability the mana pays for too (Sunken
   * Palace) — `whenSpent.orAbility`. */
  readonly orAbility?: true;
  readonly effect: EffectSpec;
  readonly text: string;
}

/** Totals per mana type — the count view of a pool of units. */
export const poolCounts = (units: readonly ManaUnit[]): ManaPool => {
  const pool = emptyPool();
  for (const unit of units) pool[unit.type] += unit.count ?? 1;
  return pool;
};

/** One way to pay a single hybrid / twobrid / Phyrexian pip (rule 107.4e–g).
 * A pip is a list of these alternatives; paying it means satisfying any one. */
export type HybridOption =
  /** `distinct`: a pip of "no more than one mana of each color may be spent
   * this way" (Emblazoned Golem's X — `xSpendOnly`'s `distinct`): no two
   * pips holding a `distinct` option are paid with mana of one colour,
   * whichever of their options pays them (`resolveHybridCost`). `onX`: as
   * {@link ManaCost.coloredOnX}, a pip that is really an {X}'s generic mana. */
  | { readonly kind: "color"; readonly color: Color; readonly distinct?: true; readonly onX?: true }
  /** twobrid — the `{2}` half of `{2/W}` (`amount` is always 2 in practice). */
  | { readonly kind: "generic"; readonly amount: number }
  /** Phyrexian — the `{P}` half of `{W/P}`: pay 2 life instead of the pip.
   * `rather`: not a Phyrexian symbol at all, only a permanent's "you may pay 2
   * life rather than pay that mana" (`withLifeForPips`) — compleated (rule
   * 702.150a) doesn't count it. */
  | { readonly kind: "phyrexian"; readonly rather?: true }
  /** Colorless mana specifically (rule 107.4c): the `{C}` half of a
   * colorless hybrid symbol (`{C/W}` — rule 107.4, Ulalek, Fused Atrocity),
   * or a pip a payment widened (`pipsAsSpendable`). */
  | { readonly kind: "colorless" }
  /** One mana of any type from a snow source, paid as an `{S}` pip is (rule
   * 107.4h): only a coloured pip a payment widened (`pipsAsSpendable`) —
   * Draugr Necromancer's "mana from snow sources as though it were mana of
   * any color". No printed symbol has it. */
  | { readonly kind: "snow" };

/** A single hybrid pip: the alternative payments it accepts, in the symbol's
 * written order (`{2/W}` → `[{2}, {W}]`, `{W/P}` → `[{W}, {P}]`). */
export type HybridPip = readonly HybridOption[];

/** A parsed mana cost: a generic amount plus per-color requirements. */
export interface ManaCost {
  readonly generic: number;
  readonly colored: Record<Color, number>;
  /** `{C}` pips — must be paid with colorless mana specifically (rule 107.4c). */
  readonly colorless: number;
  /** `{S}` pips — each paid with one mana of any type made by a snow source
   * (rule 107.4h; `ManaUnit.from`'s supertypes). A generic cost reduction
   * doesn't touch them (107.4h). Each counts 1 toward mana value. */
  readonly snow: number;
  /** Number of `{X}` symbols in the cost (0 for most cards, 1 for an X spell).
   * The chosen value of X is multiplied by this and added to `generic` when
   * the cost is actually paid — see `Game.effectiveCost`. */
  readonly x: number;
  /** Hybrid / twobrid / Phyrexian pips, each resolved to one of its
   * alternatives at payment time (see `Game.resolveHybridCost`). */
  readonly hybrid: readonly HybridPip[];
  /** Generic reduction left over once the generic part reached `{0}`, for
   * the `{2}` halves of twobrid pips (`{2/W}`) — but only the ones paid with
   * generic mana (the Spectral Procession ruling), which is decided at
   * payment time, so it's carried here rather than baked into a pip. See
   * `reduceManaCost` and `resolveHybridCost`. */
  readonly twobridReduction?: number;
  /** How many of `colored` are an {X}'s, which only that colour may pay
   * (`withXSpendOnly`): still generic mana, so what pays a symbol of the colour
   * some other way doesn't pay one (the K'rrik ruling, `withLifeForPips`). */
  readonly coloredOnX?: Partial<Record<Color, number>>;
  /** The least mana the total may come to (Trinisphere), and how much of
   * `generic` makes it up, kept where a reduction is still to come off before
   * it (a March's cards exiled from hand, rule 601.2f). */
  readonly minimum?: { readonly mana: number; readonly added: number };
}

function isColor(value: string): value is Color {
  return (
    value === "W" ||
    value === "U" ||
    value === "B" ||
    value === "R" ||
    value === "G"
  );
}

/** Parse one `/`-joined pip body (`"W/U"`, `"2/W"`, `"W/P"`, `"G/U/P"`,
 * `"C/W"`). A `{C/W}` is white (rule 107.4e — a hybrid symbol is all of its
 * component colours, and colorless is none), mana value 1 (202.3f), and paid
 * with one colorless mana or one white. */
function parseHybridPip(body: string): HybridPip {
  return body.split("/").map((part): HybridOption => {
    if (/^\d+$/.test(part)) return { kind: "generic", amount: Number(part) };
    if (part === "P") return { kind: "phyrexian" };
    if (part === "C") return { kind: "colorless" };
    if (isColor(part)) return { kind: "color", color: part };
    throw new Error(`unsupported mana symbol: {${body}}`);
  });
}

/**
 * Parse a cost string like `"{2}{G}{G}"`, `"{X}{R}"`, `"{C}{C}"`, `"{2/W}{2/W}"`,
 * or `"{R/P}"`. Supports generic (`{N}`), the five colored symbols, `{C}`
 * (colorless), `{X}`, `{S}` (snow — `ManaCost.snow`), and hybrid / twobrid /
 * Phyrexian pips (`{W/U}`, `{2/W}`, `{W/P}`).
 */
export function parseManaCost(text: string | null): ManaCost {
  const colored: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const hybrid: HybridPip[] = [];
  let generic = 0;
  let colorless = 0;
  let snow = 0;
  let x = 0;
  for (const token of text?.match(/\{[^}]+\}/g) ?? []) {
    const symbol = token.slice(1, -1);
    if (/^\d+$/.test(symbol)) {
      generic += Number(symbol);
    } else if (symbol === "X") {
      x += 1;
    } else if (symbol === "C") {
      colorless += 1;
    } else if (symbol === "S") {
      snow += 1;
    } else if (isColor(symbol)) {
      colored[symbol] += 1;
    } else if (symbol.includes("/")) {
      hybrid.push(parseHybridPip(symbol));
    } else {
      throw new Error(`unsupported mana symbol: ${token}`);
    }
  }
  return { generic, colored, colorless, snow, x, hybrid };
}

/** Mana value of one hybrid pip (rule 202.3f): the greatest among its
 * alternatives — `{W/U}` → 1, `{2/W}` → 2, `{W/P}` → 1. */
function hybridPipValue(pip: HybridPip): number {
  return Math.max(
    0,
    ...pip.map((option) => (option.kind === "generic" ? option.amount : 1)),
  );
}

/** How many mana symbols of these colours a cost has (rule 107.4): a hybrid or
 * Phyrexian symbol counts once if it's any of them, as devotion (rule 700.5)
 * and the chroma ability word read it. */
export function colorSymbols(cost: ManaCost, colors: readonly Color[]): number {
  let symbols = 0;
  for (const color of colors) symbols += cost.colored[color];
  for (const pip of cost.hybrid) {
    if (pip.some((o) => o.kind === "color" && colors.includes(o.color))) symbols += 1;
  }
  return symbols;
}

/** Mana value (converted mana cost). `{X}` counts as 0 (rule 202.3f). */
export function manaValue(cost: ManaCost): number {
  return (
    COLORS.reduce((sum, color) => sum + cost.colored[color], cost.generic) +
    cost.colorless +
    cost.snow +
    cost.hybrid.reduce((sum, pip) => sum + hybridPipValue(pip), 0)
  );
}

/**
 * One coloured cost reduction ("costs {W}{B} less" — rule 118.7): how many
 * of each colour it takes off, and whether what finds no coloured pip to take
 * is lost (`coloredOnly` — "this effect reduces only the amount of colored
 * mana you pay") or comes off the generic part instead (rules 118.7b/c).
 */
export interface ColoredReduction {
  readonly colors: Readonly<Record<Color, number>>;
  readonly coloredOnly: boolean;
}

/** A cost string less `by` generic mana (rule 118.7a: only its generic
 * component): `"{4}{W}{U}"` less 2 is `"{2}{W}{U}"`, `"{1}{W}"` less 2 is
 * `"{W}"`, `"{W}{W}"` stays, and one reduced to nothing is `"{0}"` (118.7).
 * Reduced by less than nothing, it stays too (107.1b). */
export function withGenericReducedBy(cost: string, by: number): string {
  if (by <= 0) return cost;
  let left = by;
  const out = cost.replace(/\{(\d+)\}/g, (_token, digits: string) => {
    const take = Math.min(left, Number(digits));
    left -= take;
    const rest = Number(digits) - take;
    return rest === 0 ? "" : `{${rest}}`;
  });
  return out === "" ? "{0}" : out;
}

/** The coloured symbols of `text` as a per-colour count, for a
 * {@link ColoredReduction} (`"{W}{B}"` → one W, one B). */
export function coloredReductionOf(text: string, coloredOnly: boolean, times = 1): ColoredReduction {
  const colors = { ...parseManaCost(text).colored };
  for (const color of COLORS) colors[color] *= times;
  return { colors, coloredOnly };
}

/** `cost` paid `times` times over, as one payment — a `may`'s `costTimes`,
 * "you may pay {1}{G} any number of times": every symbol of it, that many. */
export function repeatedManaCost(cost: ManaCost, times: number): ManaCost {
  return {
    ...cost,
    generic: cost.generic * times,
    colored: {
      W: cost.colored.W * times,
      U: cost.colored.U * times,
      B: cost.colored.B * times,
      R: cost.colored.R * times,
      G: cost.colored.G * times,
    },
    colorless: cost.colorless * times,
    snow: cost.snow * times,
    hybrid: Array.from({ length: times }, () => cost.hybrid).flat(),
  };
}

/**
 * `cost` with cost reductions applied (rule 601.2f), none of which can take
 * it below nothing.
 *
 * Coloured reductions go first: each takes a pip of its colour, else a hybrid
 * pip that includes the colour (rule 118.7e — that pip is paid as the
 * colour), preferring a twobrid pip since its other half is the dearer one;
 * what's left comes off the generic part unless `coloredOnly`.
 *
 * A generic reduction larger than the generic part carries over as
 * `twobridReduction`, for whichever twobrid pips end up paid with generic
 * mana: rule 601.2f has the payment for each hybrid pip chosen before the
 * total cost is, and a generic reduction applies to a monocolored hybrid pip
 * only if it's paid generically (the Spectral Procession ruling). Any other
 * excess is lost — a cost can't go below nothing.
 */
export function reduceManaCost(
  cost: ManaCost,
  reduceGeneric: number,
  colored: readonly ColoredReduction[] = [],
): ManaCost {
  const nextColored = { ...cost.colored };
  const hybrid: HybridPip[] = [...cost.hybrid];
  let generic = cost.generic;
  let reduction = Math.max(0, reduceGeneric);
  for (const { colors, coloredOnly } of colored) {
    for (const color of COLORS) {
      let left = colors[color];
      const take = Math.min(left, nextColored[color]);
      nextColored[color] -= take;
      left -= take;
      while (left > 0) {
        const hasColor = (pip: HybridPip) =>
          pip.some((o) => o.kind === "color" && o.color === color);
        let index = hybrid.findIndex((pip) => hasColor(pip) && pip.some((o) => o.kind === "generic"));
        if (index < 0) index = hybrid.findIndex(hasColor);
        if (index < 0) break;
        hybrid.splice(index, 1);
        left -= 1;
      }
      if (left > 0 && !coloredOnly) reduction += left;
    }
  }
  generic -= reduction;
  let twobridReduction = cost.twobridReduction ?? 0;
  if (generic < 0) {
    const twobridGeneric = hybrid.reduce((sum, pip) => sum + genericHalf(pip), 0);
    twobridReduction = Math.min(twobridGeneric, twobridReduction - generic);
    generic = 0;
  }
  return {
    generic,
    colored: nextColored,
    colorless: cost.colorless,
    snow: cost.snow,
    x: cost.x,
    hybrid,
    ...(twobridReduction > 0 ? { twobridReduction } : {}),
  };
}

/**
 * `cost` less one coloured mana symbol for each of `pays`: what convoke's
 * "for each colored mana in this spell's total cost, you may tap an untapped
 * creature of that color" takes off (rule 702.51a). A hybrid or Phyrexian
 * symbol is a coloured one, of each of its colours (rules 107.4e-f), so a
 * payment takes a plain symbol of its colour first, else a hybrid one with
 * that colour among its halves — a twobrid `{2/W}` before the rest, as
 * {@link reduceManaCost} takes them — matched so that each payment finds a
 * symbol of its own. `null` when they can't all be placed.
 */
export function payColoredSymbols(cost: ManaCost, pays: readonly Color[]): ManaCost | null {
  const colored = { ...cost.colored };
  const rest: Color[] = [];
  for (const color of pays) {
    if (colored[color] > 0) colored[color] -= 1;
    else rest.push(color);
  }
  // Its own symbols before an {X}'s that only this colour may pay.
  const onX = cost.coloredOnX;
  if (onX !== undefined) {
    const left = Object.fromEntries(COLORS.map((color) => [color, Math.min(onX[color] ?? 0, colored[color])]));
    cost = { ...cost, coloredOnX: left };
  }
  if (rest.length === 0) return { ...cost, colored };
  const pips = cost.hybrid;
  // Twobrid pips first, so a payment takes one of those when it can.
  const order = pips
    .map((_pip, i) => i)
    .sort((a, b) => Number(pips[b].some((o) => o.kind === "generic")) - Number(pips[a].some((o) => o.kind === "generic")));
  const holder: (number | undefined)[] = pips.map(() => undefined);
  const place = (payment: number, seen: boolean[]): boolean => {
    for (const p of order) {
      if (seen[p] || !pips[p].some((o) => o.kind === "color" && o.color === rest[payment])) continue;
      seen[p] = true;
      const other = holder[p];
      if (other === undefined || place(other, seen)) {
        holder[p] = payment;
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < rest.length; i += 1) {
    if (!place(i, pips.map(() => false))) return null;
  }
  return { ...cost, colored, hybrid: pips.filter((_pip, p) => holder[p] === undefined) };
}

/** The `{2}` of a monocoloured hybrid symbol (`{2/W}`), 0 for any other. */
const genericHalf = (pip: HybridPip): number => Math.max(0, ...pip.map((o) => (o.kind === "generic" ? o.amount : 0)));
/** Whether a symbol is one of an {X}'s that only mana of some colours may pay
 * (`withXSpendOnly`): generic mana, whatever pays it. */
const isOfX = (pip: HybridPip): boolean => pip.some((o) => o.kind === "color" && o.onX === true);

/**
 * How much of `cost` is generic mana, for what pays "for each generic mana in
 * this spell's total cost" with something else (convoke, improvise and delve,
 * rules 702.51a, 702.126a, 702.66a): the generic part, an {X} that only mana of
 * one colour may pay ({@link ManaCost.coloredOnX}), and the {2} of every
 * monocoloured hybrid symbol, which its caster may announce as two generic mana
 * before the total cost is worked out (107.4e, 601.2b).
 */
export function genericManaOf(cost: ManaCost): number {
  return (
    cost.generic +
    COLORS.reduce((n, color) => n + (cost.coloredOnX?.[color] ?? 0), 0) +
    cost.hybrid.reduce((n, pip) => n + (isOfX(pip) ? 1 : genericHalf(pip)), 0) -
    (cost.twobridReduction ?? 0)
  );
}

/** The most permanents that could be tapped toward `cost`: one for each of its
 * {@link genericManaOf} and, where creatures `convoke`, one for each coloured
 * symbol, a hybrid one with a colour among its halves too (rules 702.51a,
 * 107.4e). */
export function mostTapped(cost: ManaCost, convoke: boolean): number {
  const generic = genericManaOf(cost);
  if (!convoke) return generic;
  const symbols = COLORS.reduce((n, color) => n + cost.colored[color] - (cost.coloredOnX?.[color] ?? 0), 0);
  return generic + symbols + cost.hybrid.filter((pip) => !isOfX(pip) && genericHalf(pip) === 0 && pip.some((o) => o.kind === "color")).length;
}

/**
 * `cost` less `n` of its {@link genericManaOf}. An {X} of one colour's mana goes
 * first, being the hardest to pay with mana, then the generic part, and what is
 * over comes off the {2} of the hybrid symbols that end up paid so, as a cost
 * reduction does ({@link reduceManaCost}).
 */
export function lessGenericMana(cost: ManaCost, n: number): ManaCost {
  let left = n;
  const colored = { ...cost.colored };
  const coloredOnX = { ...cost.coloredOnX };
  for (const color of COLORS) {
    const off = Math.min(left, coloredOnX[color] ?? 0);
    if (off === 0) continue;
    colored[color] -= off;
    coloredOnX[color] = (coloredOnX[color] ?? 0) - off;
    left -= off;
  }
  const hybrid: HybridPip[] = [];
  for (const pip of cost.hybrid) {
    if (left > 0 && isOfX(pip)) left -= 1;
    else hybrid.push(pip);
  }
  const rest = reduceManaCost({ ...cost, colored, hybrid }, left);
  return COLORS.some((color) => (coloredOnX[color] ?? 0) > 0) ? { ...rest, coloredOnX } : rest;
}

/**
 * A cost reduction by the mana symbols of a mana cost (rule 702.48c, offering's
 * "reduced by the sacrificed permanent's mana cost"), each hybrid pip's half
 * chosen: `text` the symbols it takes off, `""` for none.
 */
export interface ManaCostReduction {
  readonly generic: number;
  readonly colors: Readonly<Record<Color, number>>;
  readonly colorless: number;
  readonly text: string;
}

/** What "spend only … mana on X" allows: one colour, or several ("black
 * and/or red"). A colour word, which a text change reaches (rule 612.2).
 * `{ colored: true }` is "spend only colored mana on X", the five colours
 * and no colour word (so no text change reaches it); its `distinct` adds "no
 * more than one mana of each color may be spent this way" (Emblazoned Golem:
 * each colour at most once — so X is at most 5). */
export type XSpendOnly = Color | readonly Color[] | { readonly colored: true; readonly distinct?: true };

/** The colours an {@link XSpendOnly} names. */
export const xSpendColors = (only: XSpendOnly): readonly Color[] =>
  typeof only === "string" ? [only] : "colored" in only ? COLORS : only;

/** "Spend only black mana on X" (`xSpendOnly`): `onX` of `cost`'s generic
 * mana, the part that is X, paid as that many symbols of the colour — or,
 * with several colours ("black and/or red", Soul Burn), as that many symbols
 * each payable with any one of them, as a hybrid symbol is (rule 107.4e).
 * A `distinct` one marks its symbols so no two are paid with one colour, and
 * each says it is X's (`coloredOnX`, `onX`). */
export function withXSpendOnly(cost: ManaCost, only: XSpendOnly, onX: number): ManaCost {
  if (onX <= 0) return cost;
  const colors = xSpendColors(only);
  const distinct = typeof only === "object" && "colored" in only && only.distinct === true;
  if (colors.length === 1 && !distinct) {
    const [color] = colors;
    return {
      ...cost,
      generic: cost.generic - onX,
      colored: { ...cost.colored, [color]: cost.colored[color] + onX },
      coloredOnX: { [color]: onX },
    };
  }
  const pip: HybridPip = colors.map((color) =>
    distinct ? { kind: "color", color, onX: true, distinct: true } : { kind: "color", color, onX: true },
  );
  return { ...cost, generic: cost.generic - onX, hybrid: [...cost.hybrid, ...Array<HybridPip>(onX).fill(pip)] };
}

/** `cost` less a {@link ManaCostReduction}: its coloured and colorless symbols
 * first take mana of their type, any excess then generic (rules 118.7b-d). */
export function reducedBy(cost: ManaCost, by: ManaCostReduction): ManaCost {
  const colorless = Math.min(cost.colorless, by.colorless);
  return reduceManaCost(
    { ...cost, colorless: cost.colorless - colorless },
    by.generic + by.colorless - colorless,
    [{ colors: by.colors, coloredOnly: false }],
  );
}

/**
 * The reductions the mana cost `symbols` could make to `spell`, one per way of
 * choosing its hybrid pips' halves that's worth choosing (rule 118.7e): a way
 * leaving the same cost as another, or one whatever pays another would pay, is
 * dropped. The choice left is twobrid's: {2/R} against a {R} of the spell's is
 * {2} less, or the {R}. A Phyrexian pip is its colour (118.7f), a snow pip
 * generic (118.7g), and an {X} 0 (202.3e). No mana cost is one reduction of
 * nothing.
 */
export function manaCostReductions(symbols: string | null, spell: ManaCost): readonly ManaCostReduction[] {
  const cost = parseManaCost(symbols);
  type Half = { readonly color: Color } | { readonly generic: number } | { readonly colorless: true };
  const ways = cost.hybrid.reduce<(readonly Half[])[]>(
    (sofar, pip) =>
      sofar.flatMap((way) =>
        pip.flatMap((option): (readonly Half[])[] =>
          option.kind === "color"
            ? [[...way, { color: option.color }]]
            : option.kind === "generic"
              ? [[...way, { generic: option.amount }]]
              : option.kind === "colorless"
                ? [[...way, { colorless: true }]]
                : [],
        ),
      ),
    [[]],
  );
  const reductions = ways.map((way): ManaCostReduction => {
    const colors = { ...cost.colored };
    let generic = cost.generic + cost.snow;
    let colorless = cost.colorless;
    for (const half of way) {
      if ("color" in half) colors[half.color] += 1;
      else if ("colorless" in half) colorless += 1;
      else generic += half.generic;
    }
    const text = [
      generic > 0 ? `{${generic}}` : "",
      "{C}".repeat(colorless),
      ...COLORS.map((color) => `{${color}}`.repeat(colors[color])),
    ].join("");
    return { generic, colors, colorless, text };
  });
  const left = reductions.map((reduction) => reducedBy(spell, reduction));
  /** Whatever pays `a` pays `b`: `b` asks no more of any type, nor more mana. */
  const paysFor = (a: ManaCost, b: ManaCost): boolean =>
    a.colorless >= b.colorless &&
    COLORS.every((color) => a.colored[color] >= b.colored[color]) &&
    cheapestManaAmount(a) >= cheapestManaAmount(b) &&
    JSON.stringify(a.hybrid) === JSON.stringify(b.hybrid) &&
    (a.twobridReduction ?? 0) <= (b.twobridReduction ?? 0);
  return reductions.filter(
    (_reduction, i) =>
      !left.some((other, j) => j !== i && paysFor(left[i], other) && (!paysFor(other, left[i]) || j < i)),
  );
}

/** The least mana `cost` could be paid with, each hybrid pip at its cheapest
 * half — for comparing two versions of one cost, not for paying either. */
export function cheapestManaAmount(cost: ManaCost): number {
  return (
    COLORS.reduce((sum, color) => sum + cost.colored[color], cost.generic) +
    cost.colorless +
    cost.snow +
    cost.hybrid.reduce(
      (sum, pip) =>
        sum + Math.min(...pip.map((option) => (option.kind === "generic" ? option.amount : 1))),
      0,
    )
  );
}
