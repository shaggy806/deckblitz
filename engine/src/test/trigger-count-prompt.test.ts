import { describe, expect, it } from "vitest";
import { A, B, cast, lands, ref, spawn, table, toHand } from "./harness.js";

// Each trigger put on the stack asks for its own targets (rule 603.3d), in
// the same words each time: the offer says how many more from the same source
// are still to come, so a player answering Blood Artist's fifth trigger knows
// where they are (docs/client-gaps.md, "A trigger asked again doesn't say
// which one it is").
describe("a choose-targets offer for a trigger counts the same ability still waiting", () => {
  it("Blood Artist's triggers from a Wrath count down", () => {
    const { game, a } = table();
    spawn(game, "Blood Artist");
    for (let i = 0; i < 3; i++) spawn(game, "Grizzly Bears", B);
    lands(game, "Plains", 4);
    const wrath = toHand(game, "Wrath of God");
    const counts: (number | undefined)[] = [];
    a.chooseTargetsFn = () => {
      const offer = game.legalActions(A).find((a) => a.kind === "choose-targets");
      counts.push(offer?.kind === "choose-targets" ? offer.sameStillWaiting : -1);
      return [ref(B)];
    };
    cast(game, wrath);
    // Four creatures died (Blood Artist with them): four triggers, each asked
    // (its own death is an ability of its own in the pool, worded the same).
    expect(counts).toEqual([3, 2, 1, undefined]);
  });
});
