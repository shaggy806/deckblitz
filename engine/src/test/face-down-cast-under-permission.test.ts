/**
 * A morph or disguise card cast face down from wherever a permission lets
 * its owner cast it (rule 702.37c: "any time you could cast that card"):
 * still `via: "face-down"`, the permission read from where the card is
 * (`Game.permissionVia`) — the top of a library, exile, a graveyard. The
 * permission judges the 2/2 face-down spell, not the card (Vizier of the
 * Menagerie takes it, as Mystic Forge's and Assemble the Players' rulings
 * say), and its {3} is an alternative cost, so a permission that allows only
 * another (Bolas's Citadel's life) never lets it be cast face down (118.9a).
 * Additional costs a permission adds are paid on top (Into the Pit's ruling).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  cast,
  lands,
  life,
  pickPermanents,
  pt,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  zone,
} from "./harness.js";

const faceDownOffers = (game: Game, card: ObjectId) =>
  game.legalActions(A).filter((a) => a.kind === "cast-spell" && a.card === card && a.via === "face-down");

const isFaceDown = (game: Game, id: ObjectId): boolean => game.state.objects[id].faceDown !== undefined;

describe("casting a morph face down under a play permission", () => {
  it("casts the top card of the library face down for {3} under Vizier of the Menagerie", () => {
    const { game } = table();
    spawn(game, "Vizier of the Menagerie");
    lands(game, "Wastes", 3);
    const angel = toLibrary(game, "Exalted Angel");
    expect(faceDownOffers(game, angel)).toHaveLength(1);
    cast(game, angel, { via: "face-down" });
    expect(zone(game, angel)).toBe("battlefield");
    expect(isFaceDown(game, angel)).toBe(true);
    expect(pt(game, angel)).toEqual({ power: 2, toughness: 2 });
  });

  it("isn't offered from the top of the library without a permission", () => {
    const { game } = table();
    lands(game, "Wastes", 3);
    const angel = toLibrary(game, "Exalted Angel");
    expect(faceDownOffers(game, angel)).toHaveLength(0);
    expect(() => cast(game, angel, { via: "face-down" })).toThrow();
  });

  it("is judged as the colorless 2/2 it would be: Mystic Forge lets a white morph be cast face down", () => {
    const { game } = table();
    spawn(game, "Mystic Forge");
    lands(game, "Wastes", 3);
    const angel = toLibrary(game, "Exalted Angel");
    expect(faceDownOffers(game, angel)).toHaveLength(1);
    cast(game, angel, { via: "face-down" });
    expect(isFaceDown(game, angel)).toBe(true);
    expect(zone(game, angel)).toBe("battlefield");
  });

  it("isn't offered under Bolas's Citadel, whose life payment is an alternative cost of its own", () => {
    const { game } = table();
    spawn(game, "Bolas's Citadel");
    lands(game, "Wastes", 3);
    const angel = toLibrary(game, "Exalted Angel");
    expect(faceDownOffers(game, angel)).toHaveLength(0);
    expect(() => cast(game, angel, { via: "face-down" })).toThrow(/life/);
    expect(life(game, A)).toBe(20);
  });

  it("pays Into the Pit's sacrifice on top of the {3}", () => {
    const { game, a } = table();
    spawn(game, "Into the Pit");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Wastes", 3);
    const angel = toLibrary(game, "Exalted Angel");
    expect(faceDownOffers(game, angel).length).toBeGreaterThan(0);
    pickPermanents(a, bears);
    cast(game, angel, { via: "face-down", sacrifice: bears });
    expect(zone(game, bears)).toBe("graveyard");
    expect(isFaceDown(game, angel)).toBe(true);
    expect(zone(game, angel)).toBe("battlefield");
  });

  it("casts a morph exiled with permission to play it face down (Light Up the Stage)", () => {
    const { game } = table();
    lands(game, "Mountain", 6);
    toLibrary(game, "Grizzly Bears");
    const angel = toLibrary(game, "Exalted Angel");
    cast(game, toHand(game, "Light Up the Stage"));
    expect(zone(game, angel)).toBe("exile");
    expect(faceDownOffers(game, angel)).toHaveLength(1);
    cast(game, angel, { via: "face-down" });
    expect(isFaceDown(game, angel)).toBe(true);
    expect(zone(game, angel)).toBe("battlefield");
  });

  it("casts a morph from the graveyard face down under Muldrotha, the Gravetide, spending its creature allowance", () => {
    const { game } = table();
    spawn(game, "Muldrotha, the Gravetide");
    lands(game, "Wastes", 6);
    const angel = toGraveyard(game, "Exalted Angel");
    const protector = toGraveyard(game, "Den Protector");
    expect(faceDownOffers(game, angel)).toHaveLength(1);
    cast(game, angel, { via: "face-down" });
    expect(isFaceDown(game, angel)).toBe(true);
    expect(zone(game, angel)).toBe("battlefield");
    // The face-down spell was a creature spell: the creature allowance is spent.
    expect(faceDownOffers(game, protector)).toHaveLength(0);
  });
});
