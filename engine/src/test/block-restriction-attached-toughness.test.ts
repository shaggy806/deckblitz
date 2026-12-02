import { describe, expect, it } from "vitest";

import { whyCannotBlock } from "../combat/eligibility.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

import { A, B, blockOffer, pt, spawn, table } from "./harness.js";

// "Enchanted creature can't block creatures with power equal to or greater
// than the enchanted creature's toughness" (Ironclaw Curse): a blocking
// restriction (rule 509.1b) whose compare reads the Aura's host as blockers
// are declared — `{ toughnessOf: "attached" }` in a static's scope, through
// `sourceAmount`, the Aura's -0/-1 counted.

function enchant(game: Game, aura: string, host: ObjectId, owner = A): ObjectId {
  const id = spawn(game, aura, owner);
  game.state.objects[id].attachedTo = host;
  return id;
}

describe("Ironclaw Curse", () => {
  it("can't block an attacker whose power is at least the enchanted creature's toughness", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant", B); // 3/3, 3/2 enchanted
    enchant(game, "Ironclaw Curse", giant);
    expect(pt(game, giant)).toEqual({ power: 3, toughness: 2 });
    const bears = spawn(game, "Grizzly Bears"); // power 2 = toughness 2
    const elves = spawn(game, "Llanowar Elves"); // power 1
    const ogre = spawn(game, "Hill Giant"); // power 3
    blockOffer(game, a, [bears, elves, ogre]);
    expect(whyCannotBlock(game.state, game.registry, B, giant, bears)).not.toBeNull();
    expect(whyCannotBlock(game.state, game.registry, B, giant, ogre)).not.toBeNull();
    expect(whyCannotBlock(game.state, game.registry, B, giant, elves)).toBeNull();
  });

  it("reads the toughness as it is now, and binds only the creature it enchants", () => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant", B);
    const other = spawn(game, "Hill Giant", B);
    enchant(game, "Ironclaw Curse", giant);
    // +0/+1 on the host: toughness 3 now, so power 2 can be blocked.
    game.state.objects[giant].modifiers.push({ power: 0, toughness: 1, keywords: [], untilEndOfTurn: true });
    const bears = spawn(game, "Grizzly Bears");
    blockOffer(game, a, [bears]);
    expect(whyCannotBlock(game.state, game.registry, B, giant, bears)).toBeNull();
    expect(whyCannotBlock(game.state, game.registry, B, other, bears)).toBeNull();
  });
});
