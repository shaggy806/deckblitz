/**
 * What a deck is trying to do, where the evaluation at large can't see it,
 * read off its own cards: a {@link DeckBias} for a deck nobody wrote one for.
 *
 * `deck-bias.ts` holds corrections for named commanders, two of them by
 * 2026-12-16, and a player may bring any of thousands. Most decks need none:
 * creatures, mana, cards and removal are what the evaluation is about. Two
 * plans it reads backwards or not at all, and both show in a decklist:
 *
 * - **Milling the table.** A library is worth a twentieth of a point a card
 *   to everyone, so Maddening Cacophony's twenty-four were a card spent for
 *   nothing, and no mill spell of the 8,000 most-played cards was ever cast
 *   (the card census, 2026-12-16). A deck of them plays its opponents'
 *   libraries as life totals.
 * - **Its own graveyard as a second hand.** The correction written for Teval,
 *   the Balanced Scale: mill aimed at itself, and its graveyard worth
 *   something to it.
 *
 * Counted over the cards, not named: a plan is a deck with many cards that do
 * a thing, and few decks come near the line (of EDHREC's average decks for a
 * hundred commanders, two mill the table and four fill their own graveyards).
 * The seat reads its own list, which a player knows; it is never read for
 * anyone else (`withOwnPlan`).
 */

import type { CardRegistry } from "../cards/card-registry.js";
import type { CardDefinition } from "../cards/define.js";
import type { DeckBias } from "../deck-bias.js";

/** Cards of a kind that make a plan: at least this many, and this share of the
 * deck's nonland cards; fewer with a commander that does it too. */
const MILLERS = { least: 8, share: 0.13, withCommander: 5 } as const;
const FILLERS = { least: 5, share: 0.08 } as const;
const USERS = { least: 8, share: 0.12 } as const;

/** What an opponent's library is worth a card to a deck that mills it away:
 * ninety of them are a player out, and half of what that is worth, since the
 * cards themselves are often something in a graveyard. */
const MILLED = 0.3;

const MILLS_THE_TABLE: DeckBias = {
  why: "Mills its opponents out: their libraries are life totals.",
  theirWeights: { library: MILLED },
};

const FILLS_ITS_GRAVEYARD: DeckBias = {
  why: "Its graveyard is a second hand: it mills itself, and a card there is worth something.",
  polarity: { mill: "help" },
  ownWeights: { graveyard: 0.2 },
};

interface CardPart {
  readonly millsOthers: boolean;
  readonly fills: boolean;
  readonly uses: boolean;
}

const parts = new WeakMap<CardDefinition, CardPart>();

/** What a card has to do with libraries and graveyards, read off its
 * definition's effects and costs. */
function partOf(def: CardDefinition): CardPart {
  let part = parts.get(def);
  if (part !== undefined) return part;
  let millsOthers = false;
  let fills = def.dredge > 0;
  let uses =
    def.flashback !== null ||
    def.escape !== null ||
    def.disturb !== null ||
    def.retrace === true ||
    def.delve === true ||
    def.mayPlaySelf?.from.includes("graveyard") === true;
  const walk = (value: unknown): void => {
    if (value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    const node = value as Readonly<Record<string, unknown>>;
    if (node.kind === "mill") {
      if (node.target === "you") fills = true;
      else {
        millsOthers = true;
        if (node.target === "each-player") fills = true;
      }
    } else if (node.kind === "surveil") fills = true;
    else if (node.kind === "return-from-graveyard" || (node.kind === "card-in-graveyard" && node.whose !== "opponent")) uses = true;
    if (node.from === "graveyard") uses = true;
    for (const item of Object.values(node)) walk(item);
  };
  walk([def.effect, def.castModal, def.triggered, def.activated, def.static]);
  part = { millsOthers, fills, uses };
  parts.set(def, part);
  return part;
}

/**
 * The plan `names` (a deck's cards, each once) and its `commanders` show, or
 * `null` for a deck with none of those this knows.
 */
export function readDeckPlan(registry: CardRegistry, names: Iterable<string>, commanders: readonly string[]): DeckBias | null {
  let nonland = 0;
  let millers = 0;
  let fillers = 0;
  let users = 0;
  for (const name of names) {
    if (!registry.has(name)) continue;
    const def = registry.get(name);
    const part = partOf(def);
    if (!def.types.includes("land")) nonland += 1;
    if (part.millsOthers) millers += 1;
    if (part.fills) fillers += 1;
    if (part.uses) users += 1;
  }
  const led = commanders.some((name) => registry.has(name) && partOf(registry.get(name)).millsOthers);
  if (millers >= Math.max(MILLERS.least, MILLERS.share * nonland) || (led && millers >= MILLERS.withCommander)) return MILLS_THE_TABLE;
  if (fillers >= Math.max(FILLERS.least, FILLERS.share * nonland) && users >= Math.max(USERS.least, USERS.share * nonland)) {
    return FILLS_ITS_GRAVEYARD;
  }
  return null;
}
