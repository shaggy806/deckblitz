import { describe, expect, it } from "vitest";
import { B, pt, spawn, table } from "./harness.js";

/**
 * `{ kind: "all-share-a-color", filter }`: every matching permanent on the
 * battlefield, whoever controls it, has one color in common (Common Cause).
 */
describe("Common Cause", () => {
  it("gives every nonartifact creature +2/+2 while they all share a color, an opponent's too", () => {
    const { game } = table();
    spawn(game, "Common Cause");
    const knight = spawn(game, "White Knight");
    const hero = spawn(game, "Benalish Hero", B);
    const thopter = spawn(game, "Ornithopter");
    expect(pt(game, knight)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, hero)).toEqual({ power: 3, toughness: 3 });
    // An artifact creature neither counts nor gets it.
    expect(pt(game, thopter)).toEqual({ power: 0, toughness: 2 });
  });

  it("loses the bonus once one doesn't share the color", () => {
    const { game } = table();
    spawn(game, "Common Cause");
    const knight = spawn(game, "White Knight");
    const elves = spawn(game, "Llanowar Elves", B);
    expect(pt(game, knight)).toEqual({ power: 2, toughness: 2 });
    expect(pt(game, elves)).toEqual({ power: 1, toughness: 1 });
  });

  it("needs one color on all of them, not any color each shares with another", () => {
    const { game } = table();
    spawn(game, "Common Cause");
    // Green-white hybrid shares green with the elves and white with the knight.
    const militant = spawn(game, "Dryad Militant");
    const elves = spawn(game, "Llanowar Elves");
    expect(pt(game, militant)).toEqual({ power: 4, toughness: 3 });
    expect(pt(game, elves)).toEqual({ power: 3, toughness: 3 });
    spawn(game, "White Knight");
    expect(pt(game, elves)).toEqual({ power: 1, toughness: 1 });
  });
});
