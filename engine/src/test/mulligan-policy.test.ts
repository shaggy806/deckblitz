/**
 * The bots' opening-hand policy (`bot/mulligan.ts`).
 *
 * These are the shapes the hand-picked constants were chosen against, so a
 * failure here means the numbers moved, not that the test is wrong — decide
 * which of the two you meant before editing either.
 */

import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import {
  chooseBottomOfHand,
  keptHandSize,
  scoreOpeningHand,
  shouldMulligan,
} from "../bot/mulligan.js";
import { asObjectId } from "../primitives.js";
import type { GameObject } from "../state.js";

const registry = createDefaultRegistry();

/** The policy reads only `id` and `cardName` off a hand card, so a real `Game`
 * would only make it harder to write the hand the test is about. */
const hand = (...names: readonly string[]): readonly GameObject[] =>
  names.map((cardName, i) => ({ id: asObjectId(`h${i}`), cardName }) as GameObject);

const COMMANDER = { openingHandSize: 7, freeFirstMulligan: true } as const;
const LONDON = { openingHandSize: 7, freeFirstMulligan: false } as const;

const keeps = (
  cards: readonly GameObject[],
  taken: number,
  rules: { openingHandSize: number; freeFirstMulligan: boolean },
) => !shouldMulligan(cards, registry, taken, rules);

describe("opening-hand scoring", () => {
  it("ranks a functional hand above a flooded or screwed one", () => {
    const functional = scoreOpeningHand(
      hand("Forest", "Forest", "Mountain", "Llanowar Elves", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw"),
      registry,
    );
    const screwed = scoreOpeningHand(
      hand("Forest", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw", "Grizzly Bears"),
      registry,
    );
    const flooded = scoreOpeningHand(
      hand("Forest", "Forest", "Forest", "Mountain", "Mountain", "Forest", "Craw Wurm"),
      registry,
    );
    expect(functional).toBeGreaterThan(screwed);
    expect(functional).toBeGreaterThan(flooded);
  });

  it("counts ramp as both a mana source and an early play", () => {
    const withRamp = hand(
      "Forest", "Forest", "Sol Ring", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw",
    );
    // Same shape, with the Sol Ring swapped for a spell of the same cost that
    // makes no mana — the only difference the score should see.
    const withoutRamp = hand(
      "Forest", "Forest", "Lightning Bolt", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw",
    );
    expect(scoreOpeningHand(withRamp, registry)).toBeGreaterThan(
      scoreOpeningHand(withoutRamp, registry),
    );
  });

  it("keeps four lands with Sol Ring and a Talisman: ramp fixes a short hand, never floods one", () => {
    // A kept game (YHMMB, 2026-11-28): this seven, a Tony Stark deck's,
    // counted as six sources and was scored a flooded hand (0 against a bar
    // of 17) and mulliganed — Sol Ring into Talisman on turn 1.
    const opener = hand(
      "Talisman of Creativity",
      "Fiery Islet",
      "Island",
      "Turbulent Springs",
      "Sol Ring",
      "Darksteel Citadel",
      "Buster Sword",
    );
    expect(keeps(opener, 0, COMMANDER)).toBe(true);
    // Five lands and two rocks: five sources for flood, not seven.
    const rich = hand("Island", "Island", "Mountain", "Mountain", "Island", "Sol Ring", "Talisman of Creativity");
    expect(scoreOpeningHand(rich, registry)).toBeGreaterThan(0);
  });

  it("counts a spell as a play only if the hand's lands make its colours", () => {
    // A kept game (25ATN, 2026-11-28): Swamps and a Signet kept with red and
    // white spells, scored as plays the hand couldn't make.
    const red = ["Lightning Bolt", "Shock", "Goblin Guide", "Monastery Swiftspear"];
    const offColour = scoreOpeningHand(hand("Swamp", "Swamp", "Swamp", ...red), registry);
    const onColour = scoreOpeningHand(hand("Mountain", "Mountain", "Mountain", ...red), registry);
    expect(onColour).toBeGreaterThan(offColour);
    // A fetch reads as the colours of the basic types it finds.
    const fetched = scoreOpeningHand(hand("Contaminated Landscape", "Swamp", "Swamp", ...red), registry);
    expect(fetched).toBe(offColour);
  });

  it("doesn't count a Spirit Guide, one mana once from the hand, as ramp", () => {
    const others = ["Forest", "Forest", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw"];
    // A creature of the same cost that makes no mana scores the same.
    expect(scoreOpeningHand(hand(...others, "Elvish Spirit Guide"), registry)).toBe(
      scoreOpeningHand(hand(...others, "Trained Armodon"), registry),
    );
  });

  it("sees a land-fetching sorcery as ramp", () => {
    const fetching = hand("Forest", "Forest", "Forest", "Cultivate", "Craw Wurm", "Craw Wurm", "Craw Wurm");
    const not = hand("Forest", "Forest", "Forest", "Read the Bones", "Craw Wurm", "Craw Wurm", "Craw Wurm");
    expect(scoreOpeningHand(fetching, registry)).toBeGreaterThan(scoreOpeningHand(not, registry));
  });
});

describe("keeping and throwing back", () => {
  const oneLander = hand(
    "Forest", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Grizzly Bears",
  );
  const sevenLander = hand("Forest", "Forest", "Forest", "Forest", "Mountain", "Mountain", "Mountain");
  const good = hand(
    "Forest", "Forest", "Forest", "Llanowar Elves", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw",
  );

  it("throws back a one-lander and an all-land hand at every size that still matters", () => {
    for (const taken of [0, 1, 2]) {
      expect(keeps(oneLander, taken, COMMANDER)).toBe(false);
      expect(keeps(sevenLander, taken, COMMANDER)).toBe(false);
    }
  });

  it("keeps a functional seven", () => {
    expect(keeps(good, 0, COMMANDER)).toBe(true);
    expect(keeps(good, 0, LONDON)).toBe(true);
  });

  it("lowers the bar as the hand it would keep gets smaller", () => {
    // Two sources and one cheap play: not worth a seven, worth a six.
    const marginal = hand(
      "Forest", "Forest", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw",
    );
    expect(keeps(marginal, 0, LONDON)).toBe(false); // keeping now = 7
    expect(keeps(marginal, 1, LONDON)).toBe(true); // keeping now = 6
  });

  it("takes the free Commander mulligan on a hand it would otherwise keep", () => {
    // Three lands and one thing to do with them: fine, not good.
    const mediocre = hand(
      "Forest", "Forest", "Forest", "Grizzly Bears", "Craw Wurm", "Craw Wurm", "Colossal Dreadmaw",
    );
    // `taken` 0 and 1 both keep seven under the Commander rule, but only the
    // first mulligan is free — so the bar is higher at 0 than at 1, and the
    // same hand is worth throwing back exactly once.
    expect(keeps(mediocre, 0, COMMANDER)).toBe(false);
    expect(keeps(mediocre, 1, COMMANDER)).toBe(true);
    // London, where that first mulligan costs a card, keeps it straight away.
    expect(keeps(mediocre, 0, LONDON)).toBe(true);
  });

  it("keeps a hand of three lands and nothing castable only once it's down to six", () => {
    const clunky = hand(
      "Forest", "Forest", "Forest", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw",
    );
    expect(keeps(clunky, 1, COMMANDER)).toBe(false); // keeping now = 7
    expect(keeps(clunky, 2, COMMANDER)).toBe(true); // keeping now = 6
  });

  it("stops mulliganing once it would be down to four cards", () => {
    // Nothing is worse than a hand with no lands at all, and it still keeps.
    const unkeepable = hand(
      "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm",
    );
    expect(keptHandSize(4, 7, true)).toBe(4);
    expect(keeps(unkeepable, 4, COMMANDER)).toBe(true);
    expect(keeps(unkeepable, 3, COMMANDER)).toBe(false);
  });
});

describe("bottoming a kept hand", () => {
  const nameOf = (
    cards: readonly GameObject[],
    ids: readonly string[],
  ): readonly string[] =>
    ids.map((id) => cards.find((card) => card.id === id)!.cardName);

  it("bottoms surplus lands before any spell", () => {
    const cards = hand("Forest", "Forest", "Forest", "Forest", "Forest", "Sol Ring", "Craw Wurm");
    const bottom = chooseBottomOfHand(cards, registry, 2);
    expect(nameOf(cards, bottom)).toEqual(["Forest", "Forest"]);
  });

  it("bottoms the most expensive spells when the lands are already scarce", () => {
    const cards = hand(
      "Forest", "Forest", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw", "Sol Ring", "Llanowar Elves",
    );
    const bottom = nameOf(cards, chooseBottomOfHand(cards, registry, 2));
    expect(bottom).toContain("Colossal Dreadmaw");
    expect(bottom).toContain("Craw Wurm");
  });

  it("keeps ramp over a same-cost spell", () => {
    const cards = hand("Forest", "Forest", "Craw Wurm", "Arcane Signet", "Night's Whisper");
    const bottom = nameOf(cards, chooseBottomOfHand(cards, registry, 1));
    expect(bottom).not.toContain("Arcane Signet");
  });

  it("returns exactly `count` distinct cards, and nothing for a free mulligan", () => {
    const cards = hand("Forest", "Forest", "Forest", "Craw Wurm", "Craw Wurm", "Sol Ring", "Lightning Bolt");
    expect(chooseBottomOfHand(cards, registry, 0)).toEqual([]);
    const bottom = chooseBottomOfHand(cards, registry, 3);
    expect(bottom).toHaveLength(3);
    expect(new Set(bottom).size).toBe(3);
  });
});

describe("a deck's own rule for its hands (`deck-bias.ts`)", () => {
  // The First Sliver's: lands and five-drops, kept on four lands or more.
  const FOUR = { minLands: 4 } as const;
  const fourLands = hand("Scrubland", "Bayou", "Steam Vents", "Taiga", "Sludge Monster", "Baneslayer Angel", "Sandworm");
  const threeLands = hand("Scrubland", "Bayou", "Steam Vents", "Kenrith, the Returned King", "Sludge Monster", "Baneslayer Angel", "Sandworm");

  it("keeps a hand with the lands it asks for, whatever the spells cost", () => {
    // Without the rule: no early plays, so back it goes while a look is free.
    expect(shouldMulligan(fourLands, registry, 0, COMMANDER)).toBe(true);
    expect(shouldMulligan(fourLands, registry, 0, COMMANDER, FOUR)).toBe(false);
    expect(shouldMulligan(hand("Forest", "Forest", "Forest", "Forest", "Forest", "Forest", "Forest"), registry, 0, COMMANDER, FOUR)).toBe(false);
  });

  it("throws back a hand short of them, a card down as well", () => {
    expect(shouldMulligan(threeLands, registry, 0, COMMANDER, FOUR)).toBe(true);
    // Six cards kept: the shared policy keeps three lands here.
    expect(shouldMulligan(threeLands, registry, 2, COMMANDER)).toBe(false);
    expect(shouldMulligan(threeLands, registry, 2, COMMANDER, FOUR)).toBe(true);
  });

  it("still stops at four cards", () => {
    expect(shouldMulligan(threeLands, registry, 4, COMMANDER, FOUR)).toBe(false);
  });

  it("bottoms a spell before the fourth land", () => {
    const names = (cards: readonly GameObject[], ids: readonly string[]) =>
      ids.map((id) => cards.find((card) => card.id === id)!.cardName);
    // Six kept of seven: the shared policy wants three lands of six cards.
    expect(names(fourLands, chooseBottomOfHand(fourLands, registry, 1))).toEqual(["Taiga"]);
    const bottom = names(fourLands, chooseBottomOfHand(fourLands, registry, 1, 0, FOUR));
    expect(bottom).toHaveLength(1);
    expect(["Sludge Monster", "Baneslayer Angel", "Sandworm"]).toContain(bottom[0]);
    // Lands past the ones it asked for still go first.
    const flooded = hand("Scrubland", "Bayou", "Steam Vents", "Taiga", "Plateau", "Tundra", "Sandworm");
    expect(names(flooded, chooseBottomOfHand(flooded, registry, 1, 0, FOUR))).toEqual(["Plateau"]);
  });
});

describe("what isn't a land, or isn't ramp, in an opening hand", () => {
  // Read off a hundred average decks' kept hands, 2026-12-16: one seat in fifty
  // kept one land, and half of those had two or fewer on turn four.
  const rest = ["Craw Wurm", "Colossal Dreadmaw", "Scute Swarm"];

  it("throws back a hand whose only land returns itself", () => {
    // It was kept, on Crop Rotation and the Signet, and had no land for six turns.
    const bounced = hand("Selesnya Sanctuary", "Arcane Signet", "Crop Rotation", "Omnath, Locus of Creation", ...rest);
    expect(keeps(bounced, 0, COMMANDER)).toBe(false);
    expect(keeps(bounced, 1, COMMANDER)).toBe(false);
    // Beside another land it is worth two.
    const beside = (land: string) => scoreOpeningHand(hand("Forest", "Forest", land, "Llanowar Elves", ...rest), registry);
    expect(beside("Selesnya Sanctuary")).toBe(beside("Forest"));
  });

  it("doesn't count a land that makes no mana as one: Maze of Ith beside one Forest is a one-lander", () => {
    const rest = ["Craw Wurm", "Colossal Dreadmaw", "Hill Giant", "Craw Wurm", "Colossal Dreadmaw"];
    expect(keeps(hand("Maze of Ith", "Forest", ...rest), 0, COMMANDER)).toBe(false);
    expect(scoreOpeningHand(hand("Maze of Ith", "Forest", ...rest), registry)).toBeLessThan(scoreOpeningHand(hand("Forest", "Forest", ...rest), registry));
    // A fetch land and one a Saga gives mana are lands still.
    expect(scoreOpeningHand(hand("Evolving Wilds", "Forest", ...rest), registry)).toBe(scoreOpeningHand(hand("Forest", "Forest", ...rest), registry));
  });

  it("doesn't count a spell that sacrifices the land it fetches as ramp", () => {
    const withSpell = (spell: string) => scoreOpeningHand(hand("Forest", "Forest", spell, ...rest, "Craw Wurm"), registry);
    expect(withSpell("Llanowar Elves")).toBeGreaterThan(withSpell("Crop Rotation"));
  });

  it("doesn't count ramp its lands can't cast", () => {
    const withLand = (land: string) => scoreOpeningHand(hand(land, land, "Fyndhorn Elves", ...rest, "Craw Wurm"), registry);
    expect(withLand("Forest")).toBeGreaterThan(withLand("Island"));
  });

  it("throws back one land and two mana creatures for a free look, and keeps it with Sol Ring", () => {
    const one = (ramp: string) => hand("Forest", "Llanowar Elves", ramp, ...rest, "Craw Wurm");
    expect(keeps(one("Elvish Mystic"), 0, COMMANDER)).toBe(false);
    expect(scoreOpeningHand(one("Sol Ring"), registry)).toBeGreaterThan(scoreOpeningHand(one("Elvish Mystic"), registry));
  });
});
