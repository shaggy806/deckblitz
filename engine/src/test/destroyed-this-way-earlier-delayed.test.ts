/**
 * Infinite Authority: a delayed ability set up by a delayed ability, each
 * keeping what the Aura's trigger called "the first creature" — what it was
 * attached to as it triggered (`DelayedTrigger.attachedHost`,
 * `"attached-as-triggered"`) — and the end step's "if that creature was
 * destroyed this way", the end-of-combat destruction's `this-way`.
 */
import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, attack, cast, counters, lands, nextTurn, ref, settle, spawn, table, toHand, toStep, zone } from "./harness.js";

const enchant = (game: Game, creature: ObjectId): ObjectId => {
  lands(game, "Plains", 3);
  const aura = toHand(game, "Infinite Authority");
  cast(game, aura, { targets: [ref(creature)] });
  settle(game);
  return aura;
};

describe("Infinite Authority", () => {
  it("becomes blocked by two small creatures: both destroyed at end of combat, a counter for each (the ruling)", () => {
    const { game, a, b } = table();
    const wurm = spawn(game, "Craw Wurm"); // 6/4
    enchant(game, wurm);
    // A 0/4 this turn, so combat damage kills neither blocker.
    game.debugApplyEffect(A, { kind: "become", target: 0, power: 0, toughness: 4, duration: "end-of-turn" }, [ref(wurm)]);
    settle(game);
    const bears = spawn(game, "Grizzly Bears", B);
    const elves = spawn(game, "Llanowar Elves", B);
    b.declareBlockersFn = () => [
      { blocker: bears, attacker: wurm },
      { blocker: elves, attacker: wurm },
    ];
    attack(game, a, [wurm]);
    expect(zone(game, bears)).toBe("graveyard");
    expect(zone(game, elves)).toBe("graveyard");
    toStep(game, "end");
    settle(game);
    expect(counters(game, wurm)).toBe(2);
  });

  it("no counter for a creature that died in combat instead", () => {
    const { game, a, b } = table();
    const wurm = spawn(game, "Craw Wurm");
    enchant(game, wurm);
    const bears = spawn(game, "Grizzly Bears", B);
    b.declareBlockersFn = () => [{ blocker: bears, attacker: wurm }];
    attack(game, a, [wurm]);
    expect(zone(game, bears)).toBe("graveyard");
    toStep(game, "end");
    settle(game);
    expect(counters(game, wurm)).toBe(0);
  });

  it("blocks a small attacker: destroys it at end of combat and puts a counter on the blocker", () => {
    const { game, a, b } = table();
    const wall = spawn(game, "Wall of Stone"); // 0/8
    enchant(game, wall);
    const bears = spawn(game, "Grizzly Bears", B);
    nextTurn(game);
    a.declareBlockersFn = () => [{ blocker: wall, attacker: bears }];
    b.declareAttackersFn = () => [{ attacker: bears, defender: A }];
    toStep(game, "end-combat", B);
    settle(game);
    expect(zone(game, bears)).toBe("graveyard");
    toStep(game, "end", B);
    settle(game);
    expect(counters(game, wall)).toBe(1);
  });

  it("no counter if the creature wasn't destroyed this way", () => {
    const { game, a, b } = table();
    const wall = spawn(game, "Wall of Stone");
    enchant(game, wall);
    const bears = spawn(game, "Grizzly Bears", B);
    nextTurn(game);
    a.declareBlockersFn = () => [{ blocker: wall, attacker: bears }];
    b.declareAttackersFn = () => [{ attacker: bears, defender: A }];
    toStep(game, "combat-damage", B);
    // Gone before end of combat: nothing is destroyed this way.
    game.debugMove(bears, "exile");
    toStep(game, "end", B);
    settle(game);
    expect(counters(game, wall)).toBe(0);
  });

  it("doesn't trigger for a creature with toughness 4 or more", () => {
    const { game, a, b } = table();
    const wall = spawn(game, "Wall of Stone");
    enchant(game, wall);
    const wurm = spawn(game, "Craw Wurm", B);
    nextTurn(game);
    a.declareBlockersFn = () => [{ blocker: wall, attacker: wurm }];
    attack(game, b, [wurm], A);
    toStep(game, "end", B);
    settle(game);
    expect(zone(game, wurm)).toBe("battlefield");
    expect(counters(game, wall)).toBe(0);
  });

  it("the counter goes on the first creature though the Aura has moved since (the ruling)", () => {
    const { game, a, b } = table();
    const wall = spawn(game, "Wall of Stone");
    const aura = enchant(game, wall);
    const other = spawn(game, "Hill Giant");
    const bears = spawn(game, "Grizzly Bears", B);
    nextTurn(game);
    a.declareBlockersFn = () => [{ blocker: wall, attacker: bears }];
    b.declareAttackersFn = () => [{ attacker: bears, defender: A }];
    toStep(game, "combat-damage", B);
    game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(other)], { source: aura });
    settle(game);
    toStep(game, "end", B);
    settle(game);
    expect(zone(game, bears)).toBe("graveyard");
    expect(counters(game, wall)).toBe(1);
    expect(counters(game, other)).toBe(0);
  });
});
