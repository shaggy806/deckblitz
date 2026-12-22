// A Saga's chapters (rule 714.2) and a state trigger (603.8) are triggered
// abilities of their source like any other, so what has that source's
// abilities trigger an additional time has these too (603.2d), though no
// event scan finds them.
import { describe, expect, it } from "vitest";
import { A, checkStateBased, enter, hand, pickTargets, settle, spawn, table, toStep, zone } from "./harness.js";

describe("abilities doubled that no event scan finds", () => {
  it("a Saga creature's chapter, with Roaming Throne on its type", () => {
    for (const [type, drawn] of [
      ["Dragon", 4],
      ["Elf", 2],
    ] as const) {
      const { game, a } = table();
      const throne = spawn(game, "Roaming Throne");
      game.state.objects[throne].chosenCreatureType = type;
      // Its first chapters destroy up to one permanent: none, here.
      pickTargets(a, null);
      const bahamut = enter(game, "Summon: Bahamut");
      game.state.objects[bahamut].counters.lore = 2;
      toStep(game, "draw", A);
      const before = hand(game, A).length;
      // Its third lore counter: "III — Draw two cards."
      toStep(game, "precombat-main", A);
      settle(game);
      expect(hand(game, A).length - before).toBe(drawn);
    }
  });

  it("a state trigger: once more, and no more while those wait", () => {
    const { game } = table();
    spawn(game, "Annie Joins Up");
    const endrek = spawn(game, "Endrek Sahr, Master Breeder");
    for (let i = 0; i < 7; i += 1) spawn(game, "Thrull Token");
    checkStateBased(game);
    checkStateBased(game);
    const onStack = game.state.zones.shared.stack.filter((id) => game.state.objects[id].sourceObjectId === endrek);
    expect(onStack).toHaveLength(2);
    settle(game);
    expect(zone(game, endrek)).toBe("graveyard");
  });
});
