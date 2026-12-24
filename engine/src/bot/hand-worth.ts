/**
 * What each card in a hand is worth, relative to an average card — the
 * `handQuality` feature (`features.ts`), the bot audit's Q2.
 *
 * `hand` counts a card as a card, whatever it is, so every play that trades
 * one card for another scored a wash: Opt for the card it draws, Demonic
 * Tutor for the card it finds. Each of those got a rule that cast it anyway
 * (`isCantripDue` and its tutor branch, gone now). This prices the card
 * instead. A
 * card's **quality** is 1 for an average card and runs from
 * {@link QUALITY_MIN} to {@link QUALITY_MAX}; the feature is the sum of
 * `quality - 1` over our own hand, under the same weight as `hand`, so an
 * average card is still worth what it was.
 *
 * - **A land** is {@link NEXT_LAND} for the first one in hand while the
 *   board wants lands (it is the next land drop), an average card for the
 *   ones behind it, and {@link SURPLUS_LAND} once the board has
 *   `landsWanted` of them. A spell with a land on its back (Sea Gate
 *   Restoration) is worth the better of the two, as a land behind every land
 *   that is nothing else: three lands in, a hand with no land drop threw it
 *   away as a seven-drop (2026-12-23).
 * - **A creature** is read off the board terms a body gets (`creatures` 2.5,
 *   `power` and `toughness` 0.5 each): a Grizzly Bears 0.9, a Craw Wurm the
 *   cap. One with any ability is never below average: what the ability does
 *   isn't read, and unknown is average, not bad.
 * - **A spell that only draws and filters** (`card-flow.ts`) is
 *   {@link FLOW_CARD} for each card it leaves us up — just under the least
 *   any card can be — less the cards a discard cost throws: Opt 0.4,
 *   Divination 0.8, Harmonize 1.2. So casting one is a gain whatever it
 *   draws. The bot
 *   reads the real library, and priced at an average card each, a cantrip
 *   was held whenever the top card was a poor one: Preordain on turn two
 *   with a six-drop on top.
 * - **A tutor** is {@link TUTOR_CONVERT} of the best card in the library its
 *   filter allows: it finds that card, so casting it is a gain exactly when
 *   there is something better than itself to find.
 * - **A dig** (`dig.ts`: Demonic Consultation, Tainted Pact) is a tutor that
 *   pays in library: `CONVERT` of the card it would name, or of what it
 *   expects to stop at.
 * - **Any other instant or sorcery with no target** is `CONVERT` of what
 *   `effect-worth.ts` reads off its effect, where a card is 2.
 * - **Anything else** — a spell with targets or a cost beyond mana, a
 *   noncreature permanent — is 1. Its worth depends on a board this doesn't
 *   read; pricing removal in hand is the interaction sub-step's.
 *
 * Then **reach**: a nonland card costing more than one past the lands in play
 * loses {@link OUT_OF_REACH} for each further mana, and {@link OFF_COLOR} for
 * each coloured symbol what we control can't pay, down to half — the read
 * `chooseBottomOfHand` makes mid-game (`mulligan.ts`). Lands only, tapped or
 * not, so nothing the turn spends changes it; and by a card's cheapest face
 * or half, so Expansion // Explosion costs two. A cost the card reduces
 * itself (Blasphemous Act) isn't read: it counts as out of reach until the
 * lands are there.
 *
 * Never more than the board gives the card deployed: a creature's quality is
 * a fifth of its board terms against the half that would equal them, and a
 * noncreature permanent stays at 1, which `otherPermanents` matches.
 *
 * **Read for what to keep** ({@link Reader.keeps} given: a discard or a
 * scry being chosen, `features.ts`'s `withHandReadForKeeps`). Every answer
 * there keeps the same number of cards, so only which ones matters, and five
 * things read differently:
 *
 * - **A permanent that is an engine** adds the same fifth of what its engine
 *   scores once it is out (`engineWorthDeployed`: its draw, token and value
 *   rates, and for a noncreature permanent the standing floor): Monastery
 *   Mentor 1.3, Smothering Tithe the cap. As an average card under the next
 *   land's 1.25 it was the first thing thrown away: Ledger Shredder connived
 *   away Smothering Tithe, Kykar and Monastery Mentor with four lands out,
 *   and Grave Pact went to Necropotence at cleanup (watched, 2026-11-14).
 * - **Removal and counterspells** (`worthKeeping`: an instant or sorcery
 *   that `isRemoval` or `isAnswer`) are 1.3: over the fifth land and an
 *   average card, under an engine. Fierce Guardianship went ahead of a
 *   vanilla 2/2.
 * - **The first land** is {@link EARLY_LAND}, more than any spell, while the
 *   board has fewer than {@link EARLY_LANDS}: it is what casts them.
 * - **A permanent that makes mana** is {@link RAMP_KEPT} more for each it
 *   makes a turn while the board is well short of the lands it wants: Sol Ring
 *   the cap, a Signet a quarter over an average card. As an average card, Opt
 *   on four lands put Sol Ring on the bottom for whatever lay under it (a game
 *   read by eye, 2026-12-22).
 * - **Reach** comes off the capped quality, so the best card in the hand is
 *   still worth less while it can't be cast.
 *
 * Only there, and not in the evaluation at large: read everywhere, an engine
 * worth more in hand was worth less to cast, and a decision diff had Haughty
 * Djinn cast ahead of Guttersnipe (11 of 12,187 decisions, all an order of
 * casting).
 *
 * Only ever asked about the bot's own hand (`isMe` in `features.ts`). Pure
 * over the state and the card definitions, so the same position reads the
 * same in every process.
 */

import { cardFlowGain } from "../card-flow.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import { effectWorth } from "../effect-worth.js";
import type { EffectSpec } from "../effects.js";
import { matchesFilter } from "../filter.js";
import { landFaces, manaSourcesToCome, pipsShort } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { Color } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import type { TargetSpec } from "../target.js";
import { manaPerTurn } from "../target-polarity.js";
import { digOf, nameToDigFor, untilTakenQuality } from "./dig.js";
import type { Dig } from "./dig.js";
import { CASH_IN_SHARE, cashesIn } from "./cash-in.js";
import { takenOffItself } from "./own-cost.js";

/** The least and most a card's quality can be: half a card, a card and a half. */
export const QUALITY_MIN = 0.5;
export const QUALITY_MAX = 1.5;
/** What a spell in hand is worth, of what casting it makes. */
const CONVERT = 0.85;
/** The same for a tutor. What it finds is worth more than a card in hand is
 * priced at, being the one the board asks for, and nothing else says so: at
 * `CONVERT` the best find was 0.45 points over holding the tutor, less than
 * any price on one, and Grim Tutor's 3 life or Gamble's discard was never paid
 * (the card census, 2026-12-16). */
const TUTOR_CONVERT = 0.65;
/** Each card a card-flow spell leaves us up: under the least a card can be
 * ({@link QUALITY_MIN}), so drawing even that is a gain and not a tie, which
 * goes to passing. Deep Analysis was held on a surplus land and an Opt. */
const FLOW_CARD = 0.4;
/** A spell that discards all it draws (Faithless Looting), as card flow: what
 * it is worth is which cards it leaves, so between a surplus land and an
 * average card. As an average card it stayed in hand beside two spare lands
 * (the card census, 2026-12-16); as a card of flow it was cast with nothing
 * to throw away (the gate's "holds Faithless Looting ..."). */
const LOOTS = 1.5;
/** What `effect-worth.ts` calls one card. */
const CARD = 2;
/** The first land in hand while the board wants lands: the next land drop. */
const NEXT_LAND = 1.25;
/** The same, read for what to keep, while the board has fewer than
 * {@link EARLY_LANDS} lands: past the cap of any spell, because without it
 * the spells aren't cast. With an engine in hand at the cap and the land at
 * 1.25, a hand on three lands would have thrown its fourth away. */
const EARLY_LAND = 1.75;
const EARLY_LANDS = 4;
/** What each mana a permanent makes a turn adds, read for what to keep, and
 * over how many lands short of the ones wanted that fades to nothing. */
const RAMP_KEPT = 0.25;
const RAMP_FADES = 3;
/** The lands a hand must not fall short of, and what one behind the next land
 * drop is worth less than it. With the second land in hand an average card, Faithless Looting on turn one threw away two of three
 * Mountains beside Sundial of the Infinite (a person's turn played by the
 * bot, AES6Q-1, 2026-12-17). */
const THIRD_LAND = 3;
const LATER_LAND = 0.2;
/** A land in hand once the board has the lands it wants. */
const SURPLUS_LAND = 0.5;
/** Lost per mana a card costs past one more than the lands in play. */
const OUT_OF_REACH = 0.15;
/** Lost per coloured symbol no source of ours pays, counting the lands in
 * hand, which are sources soon. Nothing else in the
 * evaluation reads a colour but the commander's (`commanderReady`), so a land
 * that made the hand castable and a third Forest were the same land: a
 * five-colour deck's lands were picked by arithmetic outside the search, and
 * its ramp by what it cost. */
const OFF_COLOR = 0.12;
/** The most reach takes off. */
const REACH_FLOOR = 0.5;
/** A body's board terms (`evaluate.ts`' defaults), and the share of them a
 * creature in hand is worth: a 3/3 comes to 1.1. */
const BODY = 2.5;
const STAT = 0.5;
const BODY_SHARE = 0.2;

/** A spell that puts a creature card from a graveyard onto the battlefield is
 * worth the best creature it could bring back now, at this share of its body's
 * terms and up to {@link RETURNS_MOST} cards, and the least a card can be with
 * none. A card like any other whatever lay in the graveyards, Reanimate gave
 * Entomb nothing to find a creature for: neither it nor Buried Alive was ever
 * cast (the card census, 2026-12-16), and no discard was better than another. */
const RETURNS_SHARE = 0.3;
const RETURNS_MOST = 3;

type GraveyardTarget = Extract<TargetSpec, { readonly kind: "card-in-graveyard" }>;

const returnsByDef = new WeakMap<CardDefinition, { readonly from: GraveyardTarget | null }>();

/** The creature card in a graveyard that `def`, a spell, puts onto the
 * battlefield (Reanimate, Animate Dead as it enters), as its target says. */
function returnsFrom(def: CardDefinition): GraveyardTarget | null {
  let known = returnsByDef.get(def);
  if (known === undefined) {
    const spec = def.types.includes("creature") || def.types.includes("land") ? undefined : def.targets.find((t): t is GraveyardTarget => typeof t === "object" && "kind" in t && t.kind === "card-in-graveyard");
    const brings = spec !== undefined && JSON.stringify([def.effect, def.triggered.map((t) => t.effect)]).includes('"put-onto-battlefield"');
    known = { from: brings && spec.filter?.type === "creature" ? spec : null };
    returnsByDef.set(def, known);
  }
  return known.from;
}

/** The quality of a spell that returns a creature card by `from`. */
function returnQuality(reader: Reader, from: GraveyardTarget): number {
  const { state, registry, player } = reader;
  let best = 0;
  for (const owner of from.whose === "you" ? [player] : state.turnOrder) {
    for (const id of state.zones.perPlayer[owner]?.graveyard ?? []) {
      const name = state.objects[id]?.cardName;
      if (name === undefined || !registry.has(name)) continue;
      const def = registry.get(name);
      if (!def.types.includes("creature") || (from.filter !== undefined && !matchesFilter(state, registry, id, from.filter, { you: player }))) continue;
      best = Math.max(best, RETURNS_SHARE * (BODY + STAT * ((def.power ?? 0) + (def.toughness ?? 0))));
    }
  }
  return best;
}

type SearchToHand = Extract<EffectSpec, { readonly kind: "search-library" }>;

/** The search of our own library into hand that `effect` is, alone or as a
 * step of a sequence (the shuffle after it is the search's own). */
export function tutorOf(effect: EffectSpec | null | undefined): SearchToHand | null {
  if (effect === null || effect === undefined) return null;
  if (effect.kind === "search-library") {
    return effect.destination === "hand" && effect.who === undefined && effect.whose === undefined ? effect : null;
  }
  if (effect.kind === "sequence") {
    for (const step of effect.effects) {
      const found = tutorOf(step);
      if (found !== null) return found;
    }
  }
  return null;
}

/** A noncreature permanent whose every ability makes mana, but for one that
 * cashes it in (Thought Vessel's hand size aside). */
function onlyMakesMana(def: CardDefinition): boolean {
  const activated = def.activated ?? [];
  return (
    def.types.includes("artifact") &&
    (def.triggered ?? []).length === 0 &&
    activated.length > 0 &&
    activated.every((a) => a.effect?.kind === "add-mana")
  );
}

function hasAbilities(def: CardDefinition): boolean {
  return (
    def.keywords.length > 0 ||
    (def.static ?? []).length > 0 ||
    (def.triggered ?? []).length > 0 ||
    (def.activated ?? []).length > 0
  );
}

interface Reader {
  readonly state: GameState;
  readonly registry: CardRegistry;
  readonly player: PlayerId;
  readonly lands: number;
  readonly landsWanted: number;
  /** Lands in the hand ahead of the card being read: for a card that isn't
   * in the hand (a tutor's find), all of the hand's. */
  readonly landsAhead: number;
  /** What we control that makes mana and the lands in hand, by the colours
   * each makes. */
  readonly sources: readonly ReadonlySet<Color>[];
  /** Given when the hand is read for what to keep (the module comment): what
   * a card is kept for, in points beside an average card (`features.ts`'s
   * `worthKeeping`, handed in: that module reads this one). Left out, the
   * hand is read as the evaluation at large does. */
  readonly keeps?: KeepWorth;
}

/** See {@link Reader.keeps}. */
export type KeepWorth = (def: CardDefinition) => number;

/** Whether a card is a land drop from hand, and `"alone"` for one that is
 * nothing else (`landFaces`). */
function landInHand(state: GameState, registry: CardRegistry, id: ObjectId): "alone" | "or-spell" | null {
  const name = state.objects[id]?.cardName;
  if (name === undefined || !registry.has(name)) return null;
  const def = registry.get(name);
  return def.types.includes("land") ? "alone" : landFaces(registry, def).length > 0 ? "or-spell" : null;
}

/** A tutor's quality: `CONVERT` of the best cards it could find. A tutor
 * found by a tutor reads as an average card, so this never recurses. */
function tutorQuality(reader: Reader, search: SearchToHand): number {
  const { state, registry, player } = reader;
  const take = typeof search.max === "number" ? Math.max(1, search.max) : 1;
  const found: number[] = [];
  for (const id of state.zones.perPlayer[player].library) {
    if (!matchesFilter(state, registry, id, search.filter, { you: player })) continue;
    found.push(qualityOf(reader, id, false));
  }
  if (found.length === 0) return QUALITY_MIN;
  found.sort((a, b) => b - a);
  let total = 0;
  for (const quality of found.slice(0, take)) total += quality;
  // Read for what to keep, not for whether to cast it, it is any other spell:
  // at the lower share Demonic Tutor was an average card, and Chatterfang's
  // seat discarded it over Deadly Dispute (a game read by eye, 2026-12-22).
  return (reader.keeps === undefined ? TUTOR_CONVERT : CONVERT) * total;
}

/** A dig's quality (`dig.ts`): `CONVERT` of the card it names, or of what it
 * expects to take. Like a tutor's, what it finds is read with tutors and
 * digs as average cards. */
function digQuality(reader: Reader, dig: Dig): number {
  const quality = (id: ObjectId): number => qualityOf(reader, id, false);
  if (dig.kind === "until-taken") return CONVERT * untilTakenQuality(reader.state, reader.player, quality);
  const pick = nameToDigFor(reader.state, reader.player, dig, quality);
  return pick === null ? QUALITY_MIN : CONVERT * pick.quality;
}

/** The cards card flow leaves us up, for a spell that is nothing else: its
 * draws less what a discard cost throws, at least one. `null` otherwise. */
function flowOf(registry: CardRegistry, def: CardDefinition): number | null {
  if (def.effect === null || def.effect === undefined) return null;
  let thrown = 0;
  if (def.additionalCost !== null) {
    const { discard, ...rest } = def.additionalCost;
    if (typeof discard !== "number" || Object.keys(rest).length > 0) return null;
    thrown = discard;
  }
  if (thrown === 0 && def.targets.length === 0 && (tutorOf(def.effect) !== null || digOf(def.effect) !== null)) {
    return null;
  }
  const flow = cardFlowGain(def.effect, registry, 0, 0);
  return flow === null ? null : flow === 0 ? LOOTS : Math.max(1, flow - thrown);
}

function spellQuality(reader: Reader, def: CardDefinition, tutors: boolean): number {
  if (def.effect === null || def.effect === undefined) return 1;
  // A cost beyond mana (Deadly Dispute's sacrifice) comes off what the spell
  // makes, by an amount only the board knows.
  if (def.additionalCost !== null || def.targets.length > 0) return 1;
  const search = tutorOf(def.effect);
  if (search !== null) return tutors ? tutorQuality(reader, search) : 1;
  const dig = digOf(def.effect);
  if (dig !== null) return tutors ? digQuality(reader, dig) : 1;
  const worth = effectWorth(def.effect, {
    state: reader.state,
    me: reader.player,
    controller: reader.player,
    targets: [],
    cards: reader.registry,
  });
  // Nothing read, or nothing good read: unknown, an average card.
  return worth > 0 ? (CONVERT * worth) / CARD : 1;
}

/** What `def` costs at its cheapest: a split card's cheaper half, a
 * double-faced card's cheaper spell face. */
function cheapestManaValue(registry: CardRegistry, def: CardDefinition): number {
  const whole = manaValue(parseManaCost(def.manaCost));
  if (def.faces === null || def.faces.length < 2) return whole;
  let least = whole;
  for (const name of def.faces) {
    if (name === def.name || !registry.has(name)) continue;
    const face = registry.get(name);
    if (face.types.includes("land")) continue;
    least = Math.min(least, manaValue(parseManaCost(face.manaCost)));
  }
  return least;
}

/** What the card `id` costs us at its cheapest on this board: its mana value
 * less what it takes off itself (`own-cost.ts`). */
function costNow(reader: Reader, def: CardDefinition, id: ObjectId): number {
  const whole = cheapestManaValue(reader.registry, def);
  return Math.max(0, whole - takenOffItself(reader.state, reader.registry, reader.player, def, id));
}

/** The coloured symbols of `def`'s cost our sources can't pay, by its easiest
 * face. */
function offColor(reader: Reader, def: CardDefinition): number {
  const short = pipsShort(def.manaCost, reader.sources);
  if (short === 0 || def.faces === null || def.faces.length < 2) return short;
  return Math.min(
    short,
    ...def.faces.flatMap((name) => {
      if (name === def.name || !reader.registry.has(name)) return [];
      const face = reader.registry.get(name);
      return face.types.includes("land") ? [] : [pipsShort(face.manaCost, reader.sources)];
    }),
  );
}

/** What each card in hand that only this land's colours pay for adds to a land
 * read for what to keep, and how many of them count. */
const UNLOCKS = 0.25;
const UNLOCKS_MOST = 3;

/**
 * How many other cards of the hand the land `id` makes castable: ones whose
 * coloured symbols our sources pay with it and not without. Cloud's bot threw
 * its only red source away with three red cards in hand (2026-12-16): a land
 * was a land whatever it made.
 */
function unlocks(reader: Reader, id: ObjectId): number {
  const { state, registry, player } = reader;
  const hand = state.zones.perPlayer[player].hand;
  if (!hand.includes(id)) return 0;
  const without = manaSourcesToCome(
    { ...state, zones: { ...state.zones, perPlayer: { ...state.zones.perPlayer, [player]: { ...state.zones.perPlayer[player], hand: hand.filter((card) => card !== id) } } } },
    registry,
    player,
  );
  let count = 0;
  for (const card of hand) {
    const name = state.objects[card]?.cardName;
    if (card === id || name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    if (!def.types.includes("land") && offColor({ ...reader, sources: without }, def) > offColor(reader, def)) count += 1;
  }
  return Math.min(UNLOCKS_MOST, count);
}

function qualityOf(reader: Reader, id: ObjectId, tutors: boolean): number {
  const object = reader.state.objects[id];
  if (object === undefined || !reader.registry.has(object.cardName)) return 1;
  const def = reader.registry.get(object.cardName);
  const land = landInHand(reader.state, reader.registry, id);
  if (land === "alone") return landQuality(reader, id);
  const cast = castQuality(reader, def, id, tutors);
  return land === null ? cast : Math.max(cast, landQuality(reader, id));
}

/** The quality of the card `id` as a land. */
function landQuality(reader: Reader, id: ObjectId): number {
  const keys = reader.keeps === undefined ? 0 : UNLOCKS * unlocks(reader, id);
  if (reader.lands >= reader.landsWanted) return SURPLUS_LAND + keys;
  // Read for what to keep, every land up to the early few is a land drop to
  // come: the third nearly as needed as the next, the fourth less.
  const at = reader.lands + reader.landsAhead;
  if (reader.keeps !== undefined && reader.landsAhead > 0 && at < EARLY_LANDS) {
    return (at < THIRD_LAND ? EARLY_LAND - LATER_LAND : NEXT_LAND) + keys;
  }
  if (reader.landsAhead > 0) return 1 + keys;
  return (reader.keeps !== undefined && reader.lands < EARLY_LANDS ? EARLY_LAND : NEXT_LAND) + keys;
}

/** The quality of the card `id`, of `def`, as the spell on its front. */
function castQuality(reader: Reader, def: CardDefinition, id: ObjectId, tutors: boolean): number {
  const returns = returnsFrom(def);
  if (returns !== null) {
    const cost = Math.max(0, cheapestManaValue(reader.registry, def) - (reader.lands + 1));
    const near = Math.max(REACH_FLOOR, 1 - OUT_OF_REACH * cost - (reader.keeps !== undefined ? 0 : OFF_COLOR * offColor(reader, def)));
    return Math.min(RETURNS_MOST, Math.max(QUALITY_MIN, returnQuality(reader, returns) * near));
  }
  let quality = 1;
  const spell = def.types.includes("instant") || def.types.includes("sorcery");
  // Card flow first, and outside the floor every other card has: a discard
  // cost comes off its draws (Thrill of Possibility), and Compulsive Research
  // aims its draw.
  const flow = spell ? flowOf(reader.registry, def) : null;
  if (flow !== null) return FLOW_CARD * flow;
  // What the card is kept for (a permanent's engine, a spell's interaction),
  // at the share of its board terms a body gets.
  const kept =
    reader.keeps === undefined
      ? 0
      : BODY_SHARE * reader.keeps(def) +
        (spell ? 0 : RAMP_KEPT * manaPerTurn(def) * Math.max(0, Math.min(1, (reader.landsWanted - reader.lands) / RAMP_FADES)));
  if (def.types.includes("creature")) {
    const body = BODY_SHARE * (BODY + STAT * ((def.power ?? 0) + (def.toughness ?? 0)));
    quality = (hasAbilities(def) ? Math.max(1, body) : body) + kept;
  } else if (spell) {
    quality = spellQuality(reader, def, tutors) + kept;
  } else {
    // In hand for what it turns into (`cash-in.ts`), as card flow is.
    quality = (cashesIn(def) ? CASH_IN_SHARE : 1) + kept;
    // A mana rock once the board has the mana it wants is a surplus land:
    // Kefka's bot threw Vampiric Tutor away beside Thought Vessel and a Talisman
    // with nine lands out (the top decks' average lists, 2026-12-16).
    if (reader.lands >= reader.landsWanted && onlyMakesMana(def)) return SURPLUS_LAND;
  }
  const short = Math.max(0, costNow(reader, def, id) - (reader.lands + 1));
  // Read for what to keep, a colour not made yet is this turn's trouble, not
  // the card's (and the land's that makes it: `unlocks`).
  const off = reader.keeps !== undefined ? 0 : offColor(reader, def);
  const reach = Math.max(REACH_FLOOR, 1 - OUT_OF_REACH * short - OFF_COLOR * off);
  // Read for what to keep, reach comes off the capped quality: the best card
  // in the hand is still worth less while it can't be cast.
  if (reader.keeps !== undefined) return Math.max(QUALITY_MIN, Math.min(QUALITY_MAX, quality) * reach);
  return Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, quality * reach));
}

/** The quality of one card of `player`'s that isn't in their hand, were it
 * added to it, with `lands` lands in play — see the module comment. */
export function handCardQuality(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  id: ObjectId,
  lands: number,
  landsWanted: number,
  keeps?: KeepWorth,
): number {
  return qualityIfAdded(state, registry, player, lands, landsWanted, keeps)(id);
}

/** {@link handCardQuality} of each of many cards: what a search into hand is
 * ranked by (`controller.ts`) and a library averaged by (`features.ts`). The
 * hand and what makes our mana are read once, not again for every card. */
export function qualityIfAdded(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  lands: number,
  landsWanted: number,
  keeps?: KeepWorth,
): (id: ObjectId) => number {
  const landsAhead = state.zones.perPlayer[player].hand.filter((card) => landInHand(state, registry, card) !== null).length;
  const sources = manaSourcesToCome(state, registry, player);
  const reader: Reader = { state, registry, player, lands, landsWanted, landsAhead, sources, ...(keeps !== undefined ? { keeps } : {}) };
  return (id) => qualityOf(reader, id, true);
}

/** The `handQuality` feature: how far `player`'s hand is above or below a
 * hand of average cards, in cards. */
export function handQuality(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  lands: number,
  landsWanted: number,
  keeps?: KeepWorth,
): number {
  let total = 0;
  for (const quality of handQualities(state, registry, player, lands, landsWanted, keeps).values()) total += quality - 1;
  return total;
}

/** Each card of `player`'s hand with its quality, in hand order. */
function handQualities(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  lands: number,
  landsWanted: number,
  keeps?: KeepWorth,
): Map<ObjectId, number> {
  const hand = state.zones.perPlayer[player].hand;
  const base: Omit<Reader, "landsAhead"> = {
    state,
    registry,
    player,
    lands,
    landsWanted,
    sources: manaSourcesToCome(state, registry, player),
    ...(keeps !== undefined ? { keeps } : {}),
  };
  const kinds = hand.map((id) => landInHand(state, registry, id));
  const alone = kinds.filter((kind) => kind === "alone").length;
  const landsInHand = kinds.filter((kind) => kind !== null).length;
  const out = new Map<ObjectId, number>();
  const before = { alone: 0, "or-spell": alone };
  for (const [i, id] of hand.entries()) {
    const kind = kinds[i];
    // A tutor's find joins the whole hand; a hand card is read behind the
    // lands before it, and one that is a spell too behind all that aren't.
    out.set(id, qualityOf({ ...base, landsAhead: kind === null ? landsInHand : before[kind] }, id, true));
    if (kind !== null) before[kind] += 1;
  }
  return out;
}

/**
 * `ids`, cards of `player`'s hand, from the one most worth keeping to the
 * least, read for what to keep (the module comment); ties in the order
 * given. What a discard's candidates are tried in (`EvalBotController.decide`):
 * the search plays out a dozen answers of the dozens there are, and tried by
 * mana value, cheapest first, they were all pairs of the hand's cheapest
 * cards — Fierce Guardianship and a land went with Ophidian Eye and
 * Misleading Signpost never weighed.
 */
export function mostWorthKeepingFirst(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  ids: readonly ObjectId[],
  lands: number,
  landsWanted: number,
  keeps: KeepWorth,
): ObjectId[] {
  const qualities = handQualities(state, registry, player, lands, landsWanted, keeps);
  return ids
    .map((id, at) => ({ id, at, quality: qualities.get(id) ?? 1 }))
    .sort((a, b) => b.quality - a.quality || a.at - b.at)
    .map((entry) => entry.id);
}
