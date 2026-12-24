import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A, B, activate, cast, enter, lands, life, pickFromZone, pickModes, pt, ref, spawn, table, toGraveyard, toHand, tokensNamed, zone,
} from "./harness.js";

/**
 * More of costs and payments: faults found when the most played cards were read
 * against their official text and rulings (2026-12-23 and 24).
 */
type ActivationOffer = Extract<LegalAction, { kind: "activate-ability" }>;
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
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
/** The ways to cast `card` that `player` is offered now. */
const castsOf = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
const isTapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped;
const tappedOf = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => isTapped(game, id)).length;
const bare = (): Game => table({ openingHandSize: 0, life: 40 }).game;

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

describe("a cost reduction comes off after X is announced, so it pays for more X than the mana does (rules 601.2b, 601.2f, 602.2b)", () => {
  it("Forensic Gadgeteer: with four mana Steel Hellkite's {X} is offered up to 5, and with none at 0 (it can't take off the last mana)", () => {
    const game = bare();
    const hellkite = spawn(game, "Steel Hellkite");
    spawn(game, "Forensic Gadgeteer");
    expect(offeredX(game, hellkite, 1)).toEqual([0]);
    const four = lands(game, "Wastes", 4);
    expect(offeredX(game, hellkite, 1)).toEqual([0, 1, 2, 3, 4, 5]);
    activate(game, hellkite, 1, { x: 5 });
    expect(tappedOf(game, four)).toBe(4);
  });

  it("Forensic Gadgeteer: with four mana Prototype Portal copies the Gilded Lotus it exiled, mana value 5", () => {
    const { game, a } = table();
    lands(game, "Wastes", 4);
    const lotus = toHand(game, "Gilded Lotus");
    pickModes(a, 0);
    pickFromZone(a, lotus);
    const portal = enter(game, "Prototype Portal");
    expect(zone(game, lotus)).toBe("exile");
    expect(offeredX(game, portal, 0)).toEqual([]);
    spawn(game, "Forensic Gadgeteer");
    expect(offeredX(game, portal, 0)).toEqual([5]);
  });

  it("Training Grounds: Mirror Entity for one land at X = 3, Lazav for three as a creature card of mana value 5 (its ruling on {X})", () => {
    const game = bare();
    spawn(game, "Training Grounds");
    lands(game, "Plains", 1);
    const entity = spawn(game, "Mirror Entity");
    expect(Math.max(...offeredX(game, entity, 0))).toBe(3);
    activate(game, entity, 0, { x: 3 });
    expect(pt(game, entity)).toEqual({ power: 3, toughness: 3 });

    const other = bare();
    spawn(other, "Training Grounds");
    lands(other, "Island", 3);
    toGraveyard(other, "Hill Giant");
    toGraveyard(other, "Serra Angel");
    toGraveyard(other, "Craw Wurm"); // {6} less {2}, one more than there is
    const lazav = spawn(other, "Lazav, the Multifarious");
    expect(offeredX(other, lazav, 0).sort()).toEqual([4, 5]);
  });

  it("Goblin Electromancer: three of them and one Mountain cast Fireball for 3", () => {
    const game = bare();
    for (let i = 0; i < 3; i += 1) spawn(game, "Goblin Electromancer");
    lands(game, "Mountain", 1);
    const fireball = toHand(game, "Fireball");
    expect(castsOf(game, fireball)[0].xCost?.maxX).toBe(3);
    cast(game, fireball, { x: 3, targets: [ref(B)] });
    expect(life(game, B)).toBe(37);
  });

  it("Etherium Sculptor: Everflowing Chalice is kicked twice for three mana, once for one, and once for none beside two of them", () => {
    const kicks = (sculptors: number, mana: number): number[] => {
      const game = bare();
      for (let i = 0; i < sculptors; i += 1) spawn(game, "Etherium Sculptor");
      lands(game, "Wastes", mana);
      return castsOf(game, toHand(game, "Everflowing Chalice")).map((o) => o.kickCount ?? 0);
    };
    expect([0, 1, 2, 3].map((mana) => kicks(0, mana).length - 1)).toEqual([0, 0, 1, 1]);
    expect([0, 1, 2, 3].map((mana) => kicks(1, mana).length - 1)).toEqual([0, 1, 1, 2]);
    expect([0, 1, 2, 3].map((mana) => kicks(2, mana).length - 1)).toEqual([1, 1, 2, 2]);
  });

  it("three cost reducers: Pyromatics is replicated twice for three Mountains", () => {
    const game = bare();
    for (let i = 0; i < 3; i += 1) spawn(game, "Goblin Electromancer");
    lands(game, "Mountain", 3);
    const pyromatics = toHand(game, "Pyromatics");
    // {1}{R} three times, less {3}.
    expect(castsOf(game, pyromatics).map((o) => o.keywordCosts?.replicate ?? [])).toEqual([[], [1], [2]]);
  });
});
