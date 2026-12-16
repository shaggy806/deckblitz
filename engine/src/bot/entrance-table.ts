/**
 * What permanents are worth to each other as they enter together: the
 * synergy table (the user, 2026-12-16: "Is there any way to preload synergy
 * tables for multi-permanent entrances like with dopplegang?").
 *
 * A row a card, not a pair: the pool's cards make over five hundred million
 * pairs, and a row says all a pair needs. A row is what `deck-reading.ts`
 * reads of the card's definition: what it wants (Terror of the Peaks, paid for
 * each creature that enters), what it does by entering (Gray Merchant drains),
 * and what it puts down (Avenger of Zendikar and its Plants). Two rows are
 * matched by the same filters the deck reading matches a whole list by. A row
 * takes about a tenth of a millisecond to read and is kept with the card's
 * definition, so there is nothing to load ahead and nothing for a page to
 * download: the rows read are those of the cards on the battlefield.
 *
 * It is an order to look in, never a price. What a set of permanents does is
 * played out (`enter-together.ts`); this says which sets are worth playing out
 * first, which under the live clock is most of what is found.
 */

import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards/card-registry.js";
import { fits, readCard } from "../deck-reading.js";
import type { CardReading, DeckObject, Want } from "../deck-reading.js";

/** A card's part in what enters beside it. */
export interface EntranceRow extends CardReading {
  /** What comes again because this is there: another of it (Miirym's "create a
   * token that's a copy of it"), or its enters abilities a second time
   * (Panharmonicon). What that is worth is what the entering one is, which no
   * number on this card can say: Miirym beside Hellkite Courser is a second
   * Courser, and the commander and what the commander finds twice over. */
  readonly again: readonly { readonly filter: Readonly<Record<string, unknown>>; readonly share: number; readonly ability: boolean }[];
}

/** Of what a card is worth as it enters, the part its enters abilities are. */
const ABILITY_SHARE = 0.5;

function comesAgain(def: CardDefinition): EntranceRow["again"] {
  const again: { filter: Readonly<Record<string, unknown>>; share: number; ability: boolean }[] = [];
  const copiesIt = (effect: unknown): boolean => {
    if (effect === null || typeof effect !== "object") return false;
    const node = effect as { readonly kind?: unknown; readonly of?: unknown };
    if (node.kind === "create-token-copy" && node.of === "trigger-object") return true;
    return Object.values(effect).some(copiesIt);
  };
  for (const { trigger, effect } of def.triggered) {
    if (trigger.on !== "enters-battlefield" || (trigger.who !== "you-control" && trigger.who !== "any")) continue;
    if (copiesIt(effect)) again.push({ filter: (trigger.filter ?? {}) as Readonly<Record<string, unknown>>, share: 1, ability: false });
  }
  for (const ability of def.static ?? []) {
    const entering = ability.doubleTriggers;
    if (entering !== undefined && [entering.cause].flat().includes("enters")) {
      again.push({ filter: (entering.filter ?? {}) as Readonly<Record<string, unknown>>, share: ABILITY_SHARE, ability: true });
    }
    const of = ability.doubleTriggersOf as { readonly filter?: Readonly<Record<string, unknown>> } | undefined;
    if (of?.filter !== undefined) again.push({ filter: of.filter, share: ABILITY_SHARE, ability: true });
  }
  return again;
}

const rows = new WeakMap<CardDefinition, EntranceRow>();

/** The row of a card: `undefined` for one the registry doesn't hold. */
export function entranceRow(registry: CardRegistry, name: string): EntranceRow | undefined {
  if (!registry.has(name)) return undefined;
  const def = registry.get(name);
  let row = rows.get(def);
  if (row === undefined) {
    row = { ...readCard(def, (token) => (registry.has(token) ? registry.get(token) : undefined)), again: comesAgain(def) };
    rows.set(def, row);
  }
  return row;
}

/** The tokens an ability makes when it says no number ("a Plant for each land
 * you control"). */
const SOME = 4;

/** Triggers doubled (Panharmonicon): what one more of an enters ability is
 * worth, in `Want.size`'s units (a card is 2). */
const DOUBLED = 2;

/** What one of `entering` pays a want that watches things enter, or counts
 * what is there. A want of a live amount ("damage equal to its power") says
 * only the least it pays: that, for each point of power. */
function size(want: Want, entering: DeckObject): number {
  if (want.size === 0) return want.note === "x2 triggers" && entering.entersAbility ? DOUBLED : 0;
  return want.note === "at least" ? want.size * Math.max(1, entering.power ?? 1) : want.size;
}

/** What one permanent is paid for another entering beside it. */
export interface Paid {
  /** By its triggers, and by what the other's entering does: once for each
   * copy of either, a legend's among them, as every copy is on the
   * battlefield for the event. */
  readonly asItEnters: number;
  /** By being there with it (an anthem, a count): for the copies that stay. */
  readonly whileItStays: number;
  /** How much more of the other comes for its being there, in the other's own
   * worth: one more Dragon beside Miirym. */
  readonly again: number;
}

/** Nothing paid either way. */
export const NOT_PAID: Paid = { asItEnters: 0, whileItStays: 0, again: 0 };

/** What `there` is paid for one of `entering` entering beside it: a token copy
 * of it, or the card (Miirym copies each nontoken Dragon). */
export function paidFor(there: EntranceRow, entering: EntranceRow, asToken: boolean): Paid {
  let asItEnters = 0;
  let whileItStays = 0;
  const [body, ...made] = entering.objects;
  if (body === undefined) return NOT_PAID;
  // The tokens it makes as it enters come with it.
  const bodies: readonly (readonly [DeckObject, number])[] = [
    [{ ...body, token: asToken }, 1],
    ...made.map((token): readonly [DeckObject, number] => [token, typeof token.count === "number" ? token.count : SOME]),
  ];
  for (const want of there.wants) {
    if (want.self === true) continue;
    const watches = want.via === "trigger" || want.via === "replacement";
    if (want.channel === "enters" || (want.channel === "token" && watches)) {
      for (const [object, n] of bodies) if (fits(want.filter, object)) asItEnters += n * size(want, object);
    } else if (want.channel === "bodies") {
      for (const [object, n] of bodies) if (fits(want.filter, object)) whileItStays += n * size(want, object);
    } else if (watches) {
      // What its entering does: a drain for one paid for life lost, a card
      // drawn, a creature sacrificed.
      const does = entering.makes.some((make) => make.rate === "once" && make.self !== true && make.channel === want.channel);
      if (does) asItEnters += want.size;
    }
  }
  const itself = { ...body, token: asToken };
  const again = there.again.reduce(
    (sum, each) => sum + (fits(each.filter, itself) && (!each.ability || body.entersAbility) ? each.share : 0),
    0,
  );
  return { asItEnters, whileItStays, again };
}

/** About what a card is worth on the battlefield, read off its row alone, for
 * one in a library or a hand: a body as `targetValue` prices it, and a little
 * for an ability that triggers as it enters or is paid for others entering. */
export function bodyWorth(row: CardReading): number {
  const [body] = row.objects;
  if (body === undefined) return 0;
  const creature = body.types.includes("creature");
  return (
    (creature ? 1.5 * (body.power ?? 0) + (body.toughness ?? 0) + body.keywords.length : 0) +
    0.5 * body.manaValue +
    (body.entersAbility ? 3 : 0) +
    (row.wants.some((want) => want.channel === "enters" && want.via === "trigger") ? 3 : 0)
  );
}
