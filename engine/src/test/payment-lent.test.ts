/**
 * What a mana ability taps as its cost, in the count of the most a board could
 * make (`reach` in `searchPayment`): what the tapped permanent would have made
 * itself, which is nothing for one whose own mana needs no tap, and more than
 * one mana under Nyxbloom Ancient.
 */
import { describe, expect, it } from "vitest";

import { A, spawn, table, toHand } from "./harness.js";

/** The largest X `spell` is offered at with `board` out. */
const mostX = (spell: string, board: readonly string[]): number | undefined => {
  const { game } = table();
  toHand(game, spell);
  for (const name of board) spawn(game, name, A);
  const offers = game.legalActions(A).flatMap((o) => (o.kind === "cast-spell" && o.cardName === spell && o.xCost !== undefined ? [o.xCost.maxX] : []));
  return offers.length === 0 ? undefined : Math.max(...offers);
};

describe("what is tapped for another's mana", () => {
  it("is missed for nothing where its own mana takes no tap", () => {
    // Vivi, 1/4 beside the Architect: {0} for one mana, and then tapped for {C}{C}
    // as the Architect is itself; the Relic's own. Six, and it was offered at 2.
    expect(mostX("Walking Ballista", ["Relic of Legends", "Grand Architect", "Vivi Ornitier"])).toBe(3);
  });

  it("is missed for all it would have made", () => {
    const creatures = [
      "Grizzly Bears", "Craw Wurm", "Centaur Courser", "Rumbling Baloth", "Llanowar Elves", "Ornithopter", "Memnite", "Savannah Lions", "Elvish Visionary",
      "Hill Giant", "Silvercoat Lion", "Wind Drake", "Giant Spider", "Serra Angel", "Air Elemental", "Raging Goblin", "Goblin Piker", "Elvish Mystic",
    ];
    // Three mana each under Nyxbloom Ancient, itself too, and off each Forest; five
    // off the Signet past its {1}. The Drum's three cost a creature's.
    const most = 3 * (creatures.length + 1) + 3 * 2 + 5;
    expect(mostX("Green Sun's Zenith", ["Nyxbloom Ancient", "Cryptolith Rite", "Springleaf Drum", "Simic Signet", "Forest", "Forest", ...creatures])).toBe(most - 1);
  });
});
