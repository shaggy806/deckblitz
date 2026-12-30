/**
 * The opening-hand policy, shared by every bot.
 *
 * It lives here rather than in the search because a mulligan can't be searched
 * the way the other decisions are: there is no board to roll forward, and the
 * thing being judged is a *distribution* (what this hand will draw into) rather
 * than a position. So it's a scoring function, hooked onto
 * `HeuristicBotController` — which means v1, v2 and v3 all get it, and a bot
 * that would otherwise keep every seven-card hand no longer keeps a one-lander.
 *
 * ## What the score measures
 *
 * Two things, in the order they matter:
 *
 * 1. **Mana sources** — lands, plus cheap ramp that those lands can actually
 *    deploy. {@link SOURCE_SCORE} is a curve, not a threshold: it punishes
 *    flood as well as screw, because a seven-card hand of six lands is as dead
 *    as one of six spells.
 * 2. **Early plays** — the cheapest few nonlands this hand's own mana can cast,
 *    worth less each as they get later ({@link PLAY_VALUE}). Ramp scores a
 *    little extra on top ({@link RAMP_BONUS}), and it is worth being clear that
 *    this is deliberate double-counting: a ramp card is both a source and a
 *    play. In Commander that's correct — the commander is always castable from
 *    the command zone, so the opening hand's job is to reach it, not to find a
 *    threat.
 *
 * ## When it's healthy to go down to 6, 5 or 4
 *
 * This is the part that has no clean answer, so the policy states the question
 * differently: *the bar drops as the hand you'd keep gets smaller* (see
 * {@link KEEP_BAR}). Mulliganing is never judged against "is this a good hand"
 * in the abstract — it's judged against what you'd get instead, which is one
 * card fewer. A hand worth keeping at five would have been mulliganed at seven.
 *
 * Two riders on that:
 *
 * - A mulligan that costs nothing raises the bar instead ({@link FREE_LOOK_BONUS}).
 *   Under the Commander rule (`GameRules.freeFirstMulligan`) the first mulligan
 *   still keeps seven, so a mediocre opener should be thrown back for a free
 *   look at another one.
 * - Below {@link MIN_KEPT} cards the policy stops asking and keeps. A four-card
 *   hand that can't function is still a better game than a three-card one, and
 *   past this point the score is measuring noise.
 *
 * The numbers below are hand-picked against the shapes they're meant to sort
 * (see `mulligan-policy.test.ts`), not fitted.
 */

import { isManaAbility } from "../abilities.js";
import { cardManaColors, landFaces, landMakesMana, playableFaces } from "../land-colors.js";
import type { Color } from "../mana.js";
import { mulliganCardsOwed } from "../decisions/shared/mulligan-math.js";
import type { CardDefinition, CardRegistry } from "../cards.js";
import type { MulliganBias } from "../deck-bias.js";
import type { EffectSpec } from "../effects.js";
import type { CardFilter } from "../filter.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId } from "../primitives.js";
import type { GameObject } from "../state.js";
import { manaPerTurn } from "../target-polarity.js";

/** Hand score by the number of mana sources in it, clamped at both ends. Peaks
 * at 3-4: that's the band a Commander deck's opener wants, and both screw and
 * flood fall away steeply from it. */
const SOURCE_SCORE: readonly number[] = [-100, -45, -8, 8, 11, 3, -22, -60];

/** What the first, second and third castable nonland are worth. Decreasing,
 * because a hand's fourth play is a card it draws into rather than one it needs
 * to be holding now. */
const PLAY_VALUE: readonly number[] = [8, 5, 3];

/** Added to an early play that is also a mana source. */
const RAMP_BONUS = 3;

/** A ramp card above this mana value isn't *early* ramp, whatever else it is. */
const MAX_RAMP_MANA_VALUE = 3;

/** How much ramp may count toward {@link handSources}. A hand of one land and
 * four mana rocks is still a one-land hand — nothing after the second rock can
 * be deployed on time. */
const MAX_RAMP_SOURCES = 2;

/** The same on one land, where the ramp is all that stands between the hand and
 * nothing: one source, or two with a rock that makes two (Sol Ring). Half the
 * one-land hands kept on two mana creatures had two lands or fewer on turn
 * four (a hundred average decks' openers, 2026-12-16). */
const ONE_LAND_RAMP = 1;

/** The most sources ramp brings a hand up to for {@link SOURCE_SCORE}: the
 * top of its peak. Past it a rock is a play, not a source of flood. */
const RAMP_FILLS_TO = 4;

/** The score a hand must reach to be kept, by how many cards keeping it now
 * would leave. Falls as the hand shrinks: see the module comment. */
const KEEP_BAR: Readonly<Record<number, number>> = { 7: 12, 6: 0, 5: -20 };

/** Added to the bar when mulliganing again wouldn't cost a card — a free look
 * is worth taking on anything short of a genuinely good hand. */
const FREE_LOOK_BONUS = 5;

/** At or below this many cards, keep whatever it is. */
const MIN_KEPT = 4;

/** Roughly what fraction of a kept hand should be lands, for
 * {@link chooseBottomOfHand}. */
const LAND_SHARE = 0.45;
/** How many lands a Commander deck wants on the battlefield before another
 * one in hand is worth less than a spell. */
export const LANDS_WANTED = 7;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

const definitionFor = (
  registry: CardRegistry,
  object: GameObject,
): CardDefinition | null =>
  registry.has(object.cardName) ? registry.get(object.cardName) : null;

const isLandFilter = (filter: CardFilter): boolean =>
  filter.type === "land" || (filter.types ?? []).includes("land");

/** Does any part of this effect tree put mana or a land into play? Walks the
 * composite specs (`sequence`, `modal`, `conditional`, `may`) rather than just
 * the top level, since a ramp clause is usually one arm of one of those. */
function effectRamps(effect: EffectSpec | null): boolean {
  if (effect === null) return false;
  switch (effect.kind) {
    case "add-mana":
      return true;
    case "search-library":
      // A tutor that only puts a land in hand (or on top) isn't ramp — it
      // still costs the land drop it was going to make anyway.
      return isLandFilter(effect.filter) && effect.destination === "battlefield";
    case "sequence":
      return effect.effects.some(effectRamps);
    case "modal":
      return effect.modes.some((mode) => effectRamps(mode.effect));
    case "conditional":
      return effectRamps(effect.then) || effectRamps(effect.else ?? null);
    case "may":
      return effectRamps(effect.effect);
    default:
      return false;
  }
}

/** A mana rock, a mana creature, a ritual or a land-fetching ramp spell — the
 * cards whose job is to make the next turn's mana rather than to affect the
 * board. Lands aren't ramp; they're counted as themselves. */
export function isRamp(def: CardDefinition): boolean {
  if (def.types.includes("land")) return false;
  // Crop Rotation's land is another land sacrificed: no more mana than before.
  const sacrificed = def.additionalCost?.sacrifice;
  if (sacrificed !== undefined && isLandFilter(sacrificed)) return false;
  // One that works from another zone is no rock: a Spirit Guide exiles itself
  // for one mana, once.
  if (def.activated.some((a) => a.zone === undefined && isManaAbility(a))) return true;
  if (effectRamps(def.effect)) return true;
  return def.triggered.some((triggered) => effectRamps(triggered.effect));
}

const manaValueOf = (def: CardDefinition): number => manaValue(parseManaCost(def.manaCost));

/** A land that returns a land we control to our hand as it enters (Selesnya
 * Sanctuary): worth two beside another, and alone it returns itself, every
 * turn. A seat kept one as its only land and had none for six turns (an
 * average Wandering Minstrel deck, 2026-12-16). */
export function bouncesALand(def: CardDefinition): boolean {
  return (
    def.types.includes("land") &&
    def.triggered.some((t) => t.trigger.on === "enters-battlefield" && JSON.stringify(t.effect ?? null).includes("return-to-hand")) &&
    /return a land you control to its owner's hand/i.test(def.text ?? "")
  );
}

/** One card in an opening hand, reduced to what the policy needs from it. */
interface HandCard {
  readonly id: ObjectId;
  /** An MDFC whose back is a land (Agadeem's Awakening) is one for counting
   * purposes — it's a land drop whenever the hand needs one to be (`landFaces`).
   * Not a card that turns into one once it is out (Growing Rites of Itlimoc). */
  readonly isLand: boolean;
  /** Such an MDFC: a spell as well. */
  readonly spellToo: boolean;
  /** Needs another land to be one ({@link bouncesALand}). */
  readonly bounces: boolean;
  /** Makes two mana or more a turn. */
  readonly makesTwo: boolean;
  readonly isRamp: boolean;
  readonly manaValue: number;
  /** The colours its mana cost asks for. */
  readonly needs: readonly Color[];
  /** The colours it makes mana of, a land or a rock (`cardManaColors`). */
  readonly makes: ReadonlySet<Color>;
}

function readHand(
  hand: readonly GameObject[],
  registry: CardRegistry,
): readonly HandCard[] {
  return hand.map((object) => {
    const def = definitionFor(registry, object);
    // An unregistered name shouldn't happen in a real game, but the policy is
    // reachable from scripts and tests: treat it as an uncastable nonland
    // rather than throwing in the middle of a mulligan.
    if (def === null) {
      return { id: object.id, isLand: false, spellToo: false, bounces: false, makesTwo: false, isRamp: false, manaValue: 99, needs: [], makes: new Set() };
    }
    const faces = playableFaces(registry, def);
    const landed = landFaces(registry, def);
    // Maze of Ith is a land drop and no mana: beside one other land it was
    // kept as a two-lander (a hunt game, p01, 2026-12-24).
    if (landed.length > 0 && def.types.includes("land") && !landed.some((face) => landMakesMana(registry, face.name))) {
      return { id: object.id, isLand: false, spellToo: false, bounces: false, makesTwo: false, isRamp: false, manaValue: 99, needs: [], makes: new Set() };
    }
    const isLand = landed.length > 0;
    return {
      id: object.id,
      isLand,
      spellToo: isLand && !def.types.includes("land"),
      bounces: bouncesALand(def),
      makesTwo: manaPerTurn(def) >= 2,
      isRamp: faces.some(isRamp),
      // The front face is what a nonland is cast as; a land face has no cost.
      manaValue: manaValueOf(def),
      needs: def.manaCost === null ? [] : (Object.entries(parseManaCost(def.manaCost).colored) as [Color, number][]).filter(([, n]) => n > 0).map(([c]) => c),
      makes: new Set(faces.flatMap((face) => [...cardManaColors(face)])),
    };
  });
}

/** Lands, plus the ramp those lands could actually deploy — see
 * {@link MAX_RAMP_SOURCES}: what the hand's spells are castable by. */
function handSources(cards: readonly HandCard[]): number {
  const { lands, ramp } = sourcesOf(cards);
  return lands + ramp;
}

/** The sources a hand is scored by for screw and flood
 * ({@link SOURCE_SCORE}): its lands, with ramp filling in only up to the
 * band a hand wants ({@link RAMP_FILLS_TO}). Ramp fixes a short hand but
 * never floods one: four lands with Sol Ring and a Talisman is the best
 * opener a deck can have, and counted as six sources it scored as a flooded
 * hand and was mulliganed (a kept game, YHMMB, 2026-11-28). */
function scoredSources(cards: readonly HandCard[]): number {
  const { lands, ramp } = sourcesOf(cards);
  return lands + Math.min(ramp, Math.max(0, RAMP_FILLS_TO - lands));
}

/** A hand's lands, and the sources its ramp those lands could deploy comes to. */
function sourcesOf(cards: readonly HandCard[]): { readonly lands: number; readonly ramp: number } {
  const all = cards.filter((card) => card.isLand);
  const lands = all.every((card) => card.bounces) ? 0 : all.length;
  const colors = new Set<Color>(all.flatMap((card) => [...card.makes]));
  const ramp = cards.filter(
    (card) =>
      !card.isLand &&
      card.isRamp &&
      card.manaValue <= MAX_RAMP_MANA_VALUE &&
      // Uncastable ramp is not a source: with no lands at all nothing is, and
      // with an Island Fyndhorn Elves isn't.
      card.manaValue <= lands &&
      card.needs.every((c) => colors.has(c)),
  );
  const most = lands === 1 && !ramp.some((card) => card.makesTwo) ? ONE_LAND_RAMP : MAX_RAMP_SOURCES;
  return { lands, ramp: Math.min(ramp.length, most) };
}

/** What an opening hand is worth. Public for the tests and for `bot:*`
 * diagnostics; the policy itself is {@link shouldMulligan}. */
export function scoreOpeningHand(
  hand: readonly GameObject[],
  registry: CardRegistry,
): number {
  const cards = readHand(hand, registry);
  const sources = handSources(cards);
  let score = SOURCE_SCORE[clamp(scoredSources(cards), 0, SOURCE_SCORE.length - 1)];

  // The cheapest nonlands this hand's own mana reaches, cheapest first — a
  // card costing more than the hand has sources is a card for a later turn,
  // and the opener isn't keeping itself on the strength of it.
  // And only those whose colours the hand's lands and rocks make: a hand of
  // Swamps and a Signet keeping a red and white hand scored its spells as
  // plays it couldn't make (a kept game, 25ATN, 2026-11-28).
  const colours = new Set<Color>(cards.filter((card) => card.isLand || card.isRamp).flatMap((card) => [...card.makes]));
  const plays = cards
    .filter((card) => !card.isLand && card.manaValue <= sources && card.needs.every((c) => colours.has(c)))
    .sort((a, b) => a.manaValue - b.manaValue)
    .slice(0, PLAY_VALUE.length);
  plays.forEach((card, i) => {
    score += PLAY_VALUE[i] + (card.isRamp ? RAMP_BONUS : 0);
  });
  return score;
}

/** How many cards a player who keeps now would hold, after paying what the
 * mulligans so far owe to the bottom of the library. */
export function keptHandSize(
  taken: number,
  openingHandSize: number,
  freeFirstMulligan: boolean,
): number {
  return Math.max(0, openingHandSize - mulliganCardsOwed(taken, freeFirstMulligan));
}

/**
 * Whether to throw this hand back, having already taken `taken` mulligans.
 *
 * The hand is always a full opening hand here — London draws a fresh seven
 * every time and the bottoming happens only once a hand is kept — so what
 * changes between calls isn't the size of what's being looked at but the price
 * of looking again.
 */
export function shouldMulligan(
  hand: readonly GameObject[],
  registry: CardRegistry,
  taken: number,
  rules: { readonly openingHandSize: number; readonly freeFirstMulligan: boolean },
  /** The deck's own rule for its hands (`deck-bias.ts`), in place of the
   * score: a deck of lands and five-drops has no early plays to score, and
   * keeps on its lands alone. The floor under every mulligan still holds. */
  bias?: MulliganBias,
): boolean {
  const kept = keptHandSize(taken, rules.openingHandSize, rules.freeFirstMulligan);
  if (kept <= MIN_KEPT) return false;
  if (bias !== undefined) {
    return readHand(hand, registry).filter((card) => card.isLand).length < bias.minLands;
  }
  const next = keptHandSize(taken + 1, rules.openingHandSize, rules.freeFirstMulligan);

  const bar =
    (KEEP_BAR[kept] ?? KEEP_BAR[Math.min(kept, 7)] ?? 0) +
    (next === kept ? FREE_LOOK_BONUS : 0);
  return scoreOpeningHand(hand, registry) < bar;
}

/**
 * Which `count` cards of a kept hand go to the bottom of the library.
 *
 * Surplus lands first — past the third or fourth, a land is the most
 * replaceable card in a small hand — then the most expensive spells, since a
 * hand that just shrank is a hand that will be casting cheap things. Ramp is
 * discounted so it survives that second cut. A spell with a land on its back is
 * one of the lands where the others leave the hand short, the least use as a
 * spell first, or in the place of one that makes no more colours than it, which
 * goes; and otherwise a spell: with seven lands out Fell the Profane was the
 * first card discarded, a surplus land.
 */
export function chooseBottomOfHand(
  hand: readonly GameObject[],
  registry: CardRegistry,
  count: number,
  /** Lands already on the battlefield — a discard mid-game rather than a
   * mulligan. A hand's lands are worth keeping only while the board is
   * short of {@link LANDS_WANTED}; past that they are the first to go. */
  landsInPlay = 0,
  /** The deck's rule for its opening hands: a kept hand keeps at least the
   * lands it was kept for. */
  bias?: MulliganBias,
): readonly ObjectId[] {
  if (count <= 0) return [];
  const cards = readHand(hand, registry);
  const kept = Math.max(0, hand.length - count);
  const keepLands =
    landsInPlay > 0
      ? Math.max(0, LANDS_WANTED - landsInPlay)
      : Math.max(clamp(Math.round(kept * LAND_SHARE), 2, 4), Math.min(bias?.minLands ?? 0, kept));

  const asSpell = (card: HandCard): number => {
    if (landsInPlay === 0) return 60 - card.manaValue * 6 + (card.isRamp ? 10 : 0);
    // Mid-game the dear spells are the ones worth holding — once the
    // board can nearly cast them. Only what's still out of reach sinks.
    const outOfReach = Math.max(0, card.manaValue - (landsInPlay + 1));
    return 60 + card.manaValue - outOfReach * 8 + (card.isRamp && landsInPlay < LANDS_WANTED ? 10 : 0);
  };
  // The lands kept, by what the comment above says.
  const lands = cards.filter((card) => card.isLand && !card.spellToo).slice(0, keepLands);
  for (const card of cards.filter((each) => each.spellToo).sort((a, b) => asSpell(a) - asSpell(b))) {
    const less = lands.findLastIndex((land) => !land.spellToo && land.makes.size <= card.makes.size);
    if (lands.length < keepLands) lands.push(card);
    else if (less >= 0) lands[less] = card;
  }
  const ranked = cards.map((card, index) => {
    const score = lands.includes(card) ? 90 : card.isLand && !card.spellToo ? -60 : asSpell(card);
    return { id: card.id, score, index };
  });
  // `index` as the tiebreak keeps this deterministic whatever the sort does
  // with equal keys — a bot decision has to replay identically from a seed.
  ranked.sort((a, b) => a.score - b.score || a.index - b.index);
  return ranked.slice(0, count).map((entry) => entry.id);
}
