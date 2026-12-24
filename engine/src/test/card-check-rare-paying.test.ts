import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { B, cast, counters, life, spawn, table, toHand } from "./harness.js";

/**
 * Rare slips in casting and paying: faults found when the most played cards were
 * read against their official text and rulings (2026-12-23 and 24).
 */
describe("a land's mana that comes at a price is taken only where its other mana won't do", () => {
  /** `land` in a red and green deck, beside `others`. */
  const board = (land: string, ...others: string[]): { game: Game; id: ObjectId } => {
    const { game } = table({ commanders: ["Xenagos, God of Revels"], life: 20 });
    for (const other of others) spawn(game, other);
    return { game, id: spawn(game, land) };
  };
  const pays = (game: Game, spell: string): void => void cast(game, toHand(game, spell));

  it("Dryad of the Ilysian Grove: Grove of the Burnwillows pays {G} as the Forest it is, and no opponent gains life", () => {
    const { game } = board("Grove of the Burnwillows", "Dryad of the Ilysian Grove");
    pays(game, "Llanowar Elves");
    expect(life(game, B)).toBe(20);
  });

  it("Yavimaya, Cradle of Growth and Chromatic Lantern do the same; the Grove's own {R} still pays where nothing else makes it", () => {
    for (const other of ["Yavimaya, Cradle of Growth", "Chromatic Lantern"]) {
      const { game } = board("Grove of the Burnwillows", other);
      for (const id of game.state.zones.shared.battlefield) if (game.state.objects[id].cardName === other) game.state.objects[id].tapped = true;
      pays(game, "Llanowar Elves");
      expect(life(game, B)).toBe(20);
    }
    const { game } = board("Grove of the Burnwillows");
    pays(game, "Goblin Guide");
    expect(life(game, B)).toBe(21);
  });

  it("generic mana comes off the land's {C}: Grove of the Burnwillows, Mogg Hollows", () => {
    const grove = board("Grove of the Burnwillows");
    pays(grove.game, "Sol Ring");
    expect(life(grove.game, B)).toBe(20);
    const hollows = board("Mogg Hollows");
    pays(hollows.game, "Sol Ring");
    expect(hollows.game.state.objects[hollows.id].tapped).toBe(true);
    expect(hollows.game.state.objects[hollows.id].skipsUntapOf).toBeUndefined();
  });

  it("Timberline Ridge gets no depletion counter as a Forest", () => {
    const { game, id } = board("Timberline Ridge", "Dryad of the Ilysian Grove");
    pays(game, "Llanowar Elves");
    expect(counters(game, id, "depletion")).toBe(0);
  });
});
