import { describe, expect, it } from "vitest";
import { B, activate, cast, lands, nextTurn, ref, settle, spawn, table, toHand, zone } from "./harness.js";
import { computeCharacteristics } from "../characteristics.js";
import type { ObjectId } from "../primitives.js";

// "Target creature loses protection from black until end of turn" (Cephalid
// Snitch): the `loseKeywords` word `"protection-from-black"` takes the
// instances of protection from black alone (rules 613.7, 702.16g).

const protColors = (game: ReturnType<typeof table>["game"], id: ObjectId): string[] =>
  [...computeCharacteristics(game.state, game.registry, id).protectionFrom.colors].sort();

describe("losing protection from one colour", () => {
  it("Cephalid Snitch: a black spell can then target and destroy it", () => {
    const { game } = table();
    const snitch = spawn(game, "Cephalid Snitch");
    lands(game, "Swamp", 3);
    const knight = spawn(game, "White Knight", B);
    const murder = toHand(game, "Murder");
    expect(() => cast(game, murder, { targets: [ref(knight)] })).toThrow();
    activate(game, snitch, 0, { targets: [ref(knight)] });
    expect(zone(game, snitch)).toBe("graveyard");
    expect(protColors(game, knight)).toEqual([]);
    cast(game, murder, { targets: [ref(knight)] });
    expect(zone(game, knight)).toBe("graveyard");
  });

  it("protection from black and from red: only black's goes (702.16g)", () => {
    const { game } = table();
    const snitch = spawn(game, "Cephalid Snitch");
    const paladin = spawn(game, "Paladin en-Vec", B);
    activate(game, snitch, 0, { targets: [ref(paladin)] });
    expect(protColors(game, paladin)).toEqual(["R"]);
  });

  it("protection from each color: the other four stay (702.16h)", () => {
    const { game } = table();
    const snitch = spawn(game, "Cephalid Snitch");
    const angel = spawn(game, "Iridescent Angel", B);
    // Blue Snitch can't target the Angel itself: aim a granted ability instead.
    expect(() => activate(game, snitch, 0, { targets: [ref(angel)] })).toThrow();
    game.debugApplyEffect(B, { kind: "become", filter: { name: "Iridescent Angel" }, loseKeywords: ["protection-from-black"], duration: "end-of-turn" }, []);
    settle(game);
    expect(protColors(game, angel)).toEqual(["G", "R", "U", "W"]);
  });

  it("protection from black granted after the loss stays (rule 613.7)", () => {
    const { game } = table();
    const snitch = spawn(game, "Cephalid Snitch");
    const bear = spawn(game, "Grizzly Bears", B);
    activate(game, snitch, 0, { targets: [ref(bear)] });
    game.debugApplyEffect(B, { kind: "grant-protection", filter: { type: "creature", controlledBy: "you" }, from: { colors: ["B"] }, duration: "end-of-turn" }, []);
    settle(game);
    expect(protColors(game, bear)).toEqual(["B"]);
  });

  it("the loss ends at end of turn: the knight's own protection is back", () => {
    const { game } = table();
    const snitch = spawn(game, "Cephalid Snitch");
    const knight = spawn(game, "White Knight", B);
    activate(game, snitch, 0, { targets: [ref(knight)] });
    expect(protColors(game, knight)).toEqual([]);
    nextTurn(game);
    expect(protColors(game, knight)).toEqual(["B"]);
  });
});
