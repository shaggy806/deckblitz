/**
 * A `prohibits` filter's amount read for the player casting — Lavinia,
 * Azorius Renegade: "each opponent can't cast noncreature spells with mana
 * value greater than the number of lands that player controls".
 */
import { describe, expect, it } from "vitest";

import { A, B, cast, lands, spawn, table, toHand, toStep, zone } from "./harness.js";

const at = (player: typeof A) => ({ kind: "player" as const, player });

describe("Lavinia, Azorius Renegade", () => {
  it("an opponent with two lands can't cast a three-mana noncreature spell, however many lands you have; a third land allows it", () => {
    const { game } = table();
    spawn(game, "Lavinia, Azorius Renegade");
    lands(game, "Island", 5);
    toStep(game, "precombat-main", B);
    lands(game, "Mountain", 2, B);
    spawn(game, "Sol Ring", B);
    const temper = toHand(game, "Fiery Temper", B); // MV 3, payable with the Sol Ring
    expect(() => cast(game, temper, { player: B, targets: [at(A)] })).toThrow();
    lands(game, "Mountain", 1, B);
    cast(game, temper, { player: B, targets: [at(A)] });
    expect(zone(game, temper)).toBe("graveyard");
  });

  it("a creature spell isn't restricted", () => {
    const { game } = table();
    spawn(game, "Lavinia, Azorius Renegade");
    toStep(game, "precombat-main", B);
    lands(game, "Forest", 1, B);
    spawn(game, "Sol Ring", B);
    const beast = toHand(game, "Centaur Courser", B); // MV 3
    cast(game, beast, { player: B });
    expect(zone(game, beast)).toBe("battlefield");
  });

  it("a modal X spell is offered no larger than she allows", () => {
    // Its X counts in its mana value once chosen (rule 202.3e). It was offered
    // for all the mana there was, and refused as it was cast.
    const { game } = table();
    spawn(game, "Lavinia, Azorius Renegade");
    toStep(game, "precombat-main", B);
    lands(game, "Wastes", 4, B);
    for (let i = 0; i < 2; i += 1) spawn(game, "Sol Ring", B);
    const command = toHand(game, "Kozilek's Command", B); // {X}{C}{C}, payable for X = 6
    const offers = game.legalActions(B).filter((l) => l.kind === "cast-spell" && l.card === command);
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) if (offer.kind === "cast-spell") expect(offer.xCost?.maxX).toBe(2);
  });

  it("a modal X spell is offered past the X values a ban leaves out", () => {
    // Void Winnower: "your opponents can't cast spells with even mana values".
    // Klauth's Will is {X}{R}{R}{G}: X at 0, 2, 4 and 6.
    const { game } = table();
    spawn(game, "Void Winnower");
    toStep(game, "precombat-main", B);
    lands(game, "Forest", 5, B);
    lands(game, "Mountain", 5, B);
    const will = toHand(game, "Klauth's Will", B);
    const offers = game.legalActions(B).filter((l) => l.kind === "cast-spell" && l.card === will);
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) if (offer.kind === "cast-spell") expect(offer.xCost?.maxX).toBe(6);
  });

  it("its controller isn't restricted", () => {
    const { game } = table();
    spawn(game, "Lavinia, Azorius Renegade");
    lands(game, "Mountain", 2);
    spawn(game, "Sol Ring");
    const temper = toHand(game, "Fiery Temper");
    cast(game, temper, { targets: [at(B)] });
    expect(zone(game, temper)).toBe("graveyard");
  });
});
