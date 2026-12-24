import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, cast, hand, lands, ref, spawn, table } from "./harness.js";

/**
 * The last faults a table meets now and then or more often, of every kind,
 * found when the most played cards were read against their official text and
 * rulings (2026-12-23 and 24).
 */
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
/** The ways to cast `card` that alice is offered now. */
const castsOf = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

describe("a mana ability with {Q} in its cost (rules 107.6, 605.3a)", () => {
  it("Pili-Pala: '{2}, {Q}: Add one mana of any color' can be activated while it is tapped", () => {
    const { game } = table();
    const faerie = spawn(game, "Silkbind Faerie", A, { tapped: true });
    const pili = spawn(game, "Pili-Pala", A, { tapped: true });
    const bears = spawn(game, "Grizzly Bears", B);
    lands(game, "Island", 2);
    // The same {Q} for two mana, on an ability that isn't a mana ability.
    expect(game.canDispatch({ type: "activate-ability", player: A, source: faerie, abilityIndex: 0, targets: [ref(bears)] })).toBeNull();

    const activation: Action = { type: "activate-ability", player: A, source: pili, abilityIndex: 0, targets: [], manaColors: ["U"] };
    // An offer a color.
    expect(game.legalActions(A).filter((o) => o.kind === "activate-ability" && o.source === pili)).toHaveLength(5);
    expect(game.canDispatch(activation)).toBeNull();
    game.dispatch(activation);
    expect(game.state.objects[pili].tapped).toBe(false);
    expect(game.state.players[A].manaPool.map((m) => m.type)).toEqual(["U"]);
  });

  it("not while it is untapped, or has only come under its controller's control this turn", () => {
    const pays = (opts: { tapped?: boolean; sick?: boolean }): boolean => {
      const { game } = table();
      const pili = spawn(game, "Pili-Pala", A, opts);
      lands(game, "Island", 2);
      return game.canDispatch({ type: "activate-ability", player: A, source: pili, abilityIndex: 0, targets: [], manaColors: ["U"] }) === null;
    };
    expect([pays({ tapped: true }), pays({}), pays({ tapped: true, sick: true })]).toEqual([true, false, false]);
  });

  it("pays for the spell being cast only by hand: the lands it needs are what a payment taps", () => {
    const { game } = table();
    const pili = spawn(game, "Pili-Pala", A, { tapped: true });
    lands(game, "Island", 3);
    expect(castsOf(game, game.debugSpawn("Lightning Bolt", A, "hand"))).toHaveLength(0);
    game.dispatch({ type: "activate-ability", player: A, source: pili, abilityIndex: 0, targets: [], manaColors: ["R"] });
    expect(castsOf(game, game.debugSpawn("Lightning Bolt", A, "hand"))).toHaveLength(1);
  });
});
