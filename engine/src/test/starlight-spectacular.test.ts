import { describe, expect, it } from "vitest";
import { A, activate, lands, pt, settle, spawn, table, toStep } from "./harness.js";
import type { ObjectId } from "../primitives.js";

// Starlight Spectacular's parade: "choose creatures you control one at a time
// until each creature you control has been chosen. Each of those creatures
// gets +1/+1 until end of turn for each creature chosen before it" — a
// `repeat` of one-creature `choose-permanents`, none chosen twice
// (`notThisWay: "chosen"` across passes), pumped by `{ repeatPass } - 1`.

describe("Starlight Spectacular", () => {
  it("lines the creatures up in the order chosen: +0/+0, +1/+1, +2/+2", () => {
    const { game, a } = table();
    spawn(game, "Starlight Spectacular");
    const bears = spawn(game, "Grizzly Bears");
    const lions = spawn(game, "Savannah Lions");
    const elves = spawn(game, "Llanowar Elves");
    const order = [lions, elves, bears];
    const offers: (readonly ObjectId[])[] = [];
    a.choosePermanentsFn = (_view, eligible) => {
      offers.push(eligible);
      const next = order[offers.length - 1];
      return next === undefined ? [] : [next];
    };
    toStep(game, "begin-combat");
    settle(game);
    // The first choice is among all three, then the two left; the last
    // creature may be asked or not, but nothing is chosen twice.
    expect(new Set(offers[0])).toEqual(new Set([bears, lions, elves]));
    expect(new Set(offers[1])).toEqual(new Set([elves, bears]));
    if (offers[2] !== undefined) expect(offers[2]).toEqual([bears]);
    expect(pt(game, lions)).toEqual({ power: 2, toughness: 1 });
    expect(pt(game, elves)).toEqual({ power: 2, toughness: 2 });
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
  });

  it("counts each token of a stack as its own creature in line", () => {
    const { game, a } = table();
    const spawnsire = spawn(game, "Spawnsire of Ulamog");
    lands(game, "Wastes", 4);
    activate(game, spawnsire, 0);
    spawn(game, "Starlight Spectacular");
    a.choosePermanentsFn = (_view, eligible) => [eligible[0]];
    toStep(game, "begin-combat");
    settle(game);
    const bonuses = game.state.zones.shared.battlefield
      .map((id) => game.state.objects[id])
      .filter((o) => o.cardName === "Eldrazi Spawn Token" || o.cardName === "Spawnsire of Ulamog")
      .flatMap((o) => Array<number>(o.stackCount ?? 1).fill(pt(game, o.id).power - (o.cardName === "Spawnsire of Ulamog" ? 7 : 0)));
    expect(bonuses.sort()).toEqual([0, 1, 2]);
  });

  it("asks nothing with no creatures", () => {
    const { game, a } = table();
    spawn(game, "Starlight Spectacular");
    let asked = false;
    a.choosePermanentsFn = () => {
      asked = true;
      return [];
    };
    toStep(game, "begin-combat");
    settle(game);
    expect(asked).toBe(false);
    expect(game.state.turn.step).toBe("begin-combat");
    expect(game.state.priority.holder).toBe(A);
  });
});
