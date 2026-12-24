import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A, activate, lands, spawn, table, toGraveyard, tokensNamed, zone,
} from "./harness.js";

/**
 * More of costs and payments: faults found when the most played cards were read
 * against their official text and rulings (2026-12-23 and 24).
 */
type ActivationOffer = Extract<LegalAction, { kind: "activate-ability" }>;
const activationsOf = (game: Game, source: ObjectId, index: number, player: PlayerId = A): ActivationOffer[] =>
  game.legalActions(player).filter((o): o is ActivationOffer => o.kind === "activate-ability" && o.source === source && o.abilityIndex === index);
/** Each X that ability `index` of `source` is offered at, as the client lists them. */
const offeredX = (game: Game, source: ObjectId, index: number): number[] => [
  ...new Set(
    activationsOf(game, source, index).flatMap(({ xCost }) =>
      xCost === undefined ? [] : Array.from({ length: xCost.maxX - (xCost.minX ?? 0) + 1 }, (_, i) => (xCost.minX ?? 0) + i),
    ),
  ),
];

describe("an X that what pays the cost fixes (rules 107.3a, 601.2b)", () => {
  it('Osgir, the Reconstructor: "Exile an artifact card with mana value X" is offered at each X there is a card for', () => {
    const { game } = table();
    const osgir = spawn(game, "Osgir, the Reconstructor");
    lands(game, "Wastes", 3);
    expect(offeredX(game, osgir, 1)).toEqual([]);
    toGraveyard(game, "Grizzly Bears");
    expect(offeredX(game, osgir, 1)).toEqual([]);
    const ring = toGraveyard(game, "Sol Ring");
    expect(offeredX(game, osgir, 1)).toEqual([1]);
    toGraveyard(game, "Manalith");
    toGraveyard(game, "Gilded Lotus"); // {5}, more than there is
    expect(offeredX(game, osgir, 1)).toEqual([1, 3]);
    toGraveyard(game, "Ornithopter");
    expect(offeredX(game, osgir, 1)).toEqual([0, 1, 3]);
    activate(game, osgir, 1, { x: 1 });
    expect(zone(game, ring)).toBe("exile");
    expect(tokensNamed(game, "Sol Ring", A)).toBe(2);
  });
});
