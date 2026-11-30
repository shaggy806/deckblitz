/**
 * A permission's filter judges a prototype card as the spell it would be
 * cast as (rules 601.3e, 718.3a): prototyped, by its prototype mana cost,
 * power and toughness alone; cast normally, by the card's own.
 */
import { describe, expect, it } from "vitest";
import type { Action } from "../actions.js";
import { A, lands, spawn, table, toLibrary } from "./harness.js";

describe("a play permission over a prototype card, as it would be cast", () => {
  it("Glarb's mana value 4 or greater: Phyrexian Fleshgorger normally (7), not prototyped (3)", () => {
    const { game } = table();
    spawn(game, "Glarb, Calamity's Augur");
    lands(game, "Swamp", 8);
    const card = toLibrary(game, "Phyrexian Fleshgorger");
    const cast = (extra: object): string | null =>
      game.canDispatch({ type: "cast-spell", player: A, card, targets: [], via: "library-top", ...extra } as Action);
    expect(cast({})).toBeNull();
    expect(cast({ prototype: true })).not.toBeNull();
  });

  it("Assemble the Players' power 2 or less: Arcane Proxy prototyped (2), not normally (4)", () => {
    const { game } = table();
    spawn(game, "Assemble the Players");
    lands(game, "Island", 8);
    const card = toLibrary(game, "Arcane Proxy");
    const cast = (extra: object): string | null =>
      game.canDispatch({ type: "cast-spell", player: A, card, targets: [], via: "library-top", ...extra } as Action);
    expect(cast({ prototype: true })).toBeNull();
    expect(cast({})).not.toBeNull();
  });
});
