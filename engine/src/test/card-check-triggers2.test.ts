/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about triggers that go off more than once, targets that are
 * changed, and what an effect offers.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import {
  A,
  activate,
  B,
  cast,
  counters,
  enter,
  lands,
  named,
  ref,
  setTurnTotal,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  tokensNamed,
  toStep,
} from "./harness.js";

/** A Roaming Throne of alice's, `type` chosen for it: her other creatures of
 * that type have their triggers doubled. */
const throne = (game: Game, type: string): void => {
  game.state.objects[spawn(game, "Roaming Throne")].chosenCreatureType = type;
};

describe("a trigger that goes off twice and makes tokens is two abilities, one resolving after the other (rule 603.2d)", () => {
  it("the second's Angel counts the first's (Giada, Font of Hope beside Resplendent Angel)", () => {
    const { game } = table();
    spawn(game, "Giada, Font of Hope");
    spawn(game, "Resplendent Angel");
    throne(game, "Angel");
    setTurnTotal(game.state, A, "life-gained", 5);
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length > 0);
    settle(game);
    const angels = game.battlefield.filter((id) => game.state.objects[id].isToken);
    // Giada, Resplendent Angel and the Throne, an Angel too: three, then four.
    expect(angels.map((id) => counters(game, id)).sort()).toEqual([3, 4]);
  });

  it("and so where the ability asks nothing itself (Giada, Urbis Protector beside Panharmonicon)", () => {
    const { game } = table();
    spawn(game, "Panharmonicon");
    spawn(game, "Giada, Font of Hope");
    enter(game, "Urbis Protector");
    expect(named(game, "4/4 Angel Token").map((id) => counters(game, id)).sort()).toEqual([1, 2]);
  });

  it("each counts for itself how many to make (Myrel, Shield of Argive under Isshin)", () => {
    const { game, a } = table();
    spawn(game, "Isshin, Two Heavens as One");
    const myrel = spawn(game, "Myrel, Shield of Argive");
    a.declareAttackersFn = () => [{ attacker: myrel, defender: B }];
    toStep(game, "declare-blockers");
    // One for Myrel, then two, for her and the first Soldier.
    expect(tokensNamed(game, "Soldier Artifact Token", A)).toBe(3);
  });

  it("each is a creation of its own to what triggers on one (Rampaging Baloths beside Staff of the Storyteller)", () => {
    const { game } = table();
    spawn(game, "Rampaging Baloths");
    spawn(game, "Ancient Greenwarden");
    const staff = spawn(game, "Staff of the Storyteller");
    enter(game, "Forest");
    expect(tokensNamed(game, "Beast Token")).toBe(2);
    expect(counters(game, staff, "story")).toBe(2);
  });

  it("each has a token added to it (Tendershoot Dryad beside Peregrin Took)", () => {
    const tokensOf = (type: string) => {
      const { game } = table({ step: "upkeep" });
      throne(game, type);
      spawn(game, "Tendershoot Dryad");
      spawn(game, "Peregrin Took");
      toStep(game, "upkeep", B);
      settle(game);
      return { saprolings: tokensNamed(game, "Saproling Token", A), foods: tokensNamed(game, "Food Token", A) };
    };
    expect(tokensOf("Goblin")).toEqual({ saprolings: 1, foods: 1 });
    expect(tokensOf("Dryad")).toEqual({ saprolings: 2, foods: 2 });
  });

  it("each asks its \"if\" for itself (Ophiomancer, Jadar, Keeper of the Accord; rule 603.4)", () => {
    const ophiomancer = table().game;
    spawn(ophiomancer, "Delney, Streetwise Lookout");
    spawn(ophiomancer, "Ophiomancer");
    toStep(ophiomancer, "upkeep", B);
    settle(ophiomancer);
    expect(tokensNamed(ophiomancer, "Black Deathtouch Snake Token")).toBe(1);

    const jadar = table().game;
    spawn(jadar, "Delney, Streetwise Lookout");
    spawn(jadar, "Jadar, Ghoulcaller of Nephalia");
    toStep(jadar, "end");
    settle(jadar);
    expect(tokensNamed(jadar, "Zombie Token (Jadar, Ghoulcaller of Nephalia)")).toBe(1);

    const keeper = table().game;
    throne(keeper, "Soldier");
    spawn(keeper, "Keeper of the Accord");
    for (let i = 0; i < 3; i += 1) spawn(keeper, "Grizzly Bears", B);
    toStep(keeper, "end", B);
    settle(keeper);
    expect(tokensNamed(keeper, "Soldier Token")).toBe(1);
  });

  it("a Stifle counters one of the two (Beledros Witherbloom)", () => {
    const { game } = table();
    throne(game, "Dragon");
    spawn(game, "Beledros Witherbloom");
    lands(game, "Island", 1, B);
    const stifle = toHand(game, "Stifle", B);
    game.advanceUntil((s) => s.turn.step === "upkeep" && s.zones.shared.stack.length > 0 && s.priority.holder === B);
    cast(game, stifle, { player: B, targets: [ref(game.state.zones.shared.stack[0])] });
    expect(tokensNamed(game, "Pest Token")).toBe(1);
  });

  it("one resolves, and the other is still there to answer, though nothing else tells them apart (Rampaging Baloths)", () => {
    const { game } = table();
    spawn(game, "Rampaging Baloths");
    spawn(game, "Ancient Greenwarden");
    enter(game, "Forest", A, { settle: false });
    game.advanceUntil((s) => tokensNamed(game, "Beast Token") === 1 && s.priority.holder === B);
    expect(game.state.zones.shared.stack).toHaveLength(1);
    settle(game);
    expect(tokensNamed(game, "Beast Token")).toBe(2);
  });

  it("a player may answer the first before the second resolves (Ophiomancer beside Carrion Feeder)", () => {
    const { game } = table();
    const snake = "Black Deathtouch Snake Token";
    spawn(game, "Delney, Streetwise Lookout");
    spawn(game, "Ophiomancer");
    const feeder = spawn(game, "Carrion Feeder");
    game.advanceUntil((s) => s.turn.step === "upkeep" && tokensNamed(game, snake) === 1 && s.priority.holder === A);
    // Its Snake sacrificed, there is none as the second asks.
    expect(game.state.zones.shared.stack).toHaveLength(1);
    activate(game, feeder, 0, { sacrifice: named(game, snake)[0] });
    expect(tokensNamed(game, snake)).toBe(1);
    expect(counters(game, feeder)).toBe(1);
  });
});

describe("many of them at once, a token stack's own, make all their tokens together only where it comes out the same", () => {
  /** `n` tokens of alice's that are copies of `name`, sharing one object, and
   * the card itself. */
  const stackOf = (game: Game, name: string, n: number): void => {
    const card = spawn(game, name);
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: n, who: "you" }, [ref(card)]);
    settle(game);
    expect(named(game, name)).toHaveLength(2);
  };
  /** A land for a Scute Swarm and nine tokens of it, five lands out: ten
   * Insects, each by a trigger of its own. */
  const landfall = (beside?: string): Game => {
    const { game } = table();
    stackOf(game, "Scute Swarm", 9);
    if (beside !== undefined) spawn(game, beside);
    enter(game, "Forest");
    expect(tokensNamed(game, "Insect Token")).toBe(10);
    return game;
  };
  /** How many Insects entered at each entry of any. */
  const entries = (game: Game): number[] =>
    game.events.flatMap((e) =>
      e.type === "permanent-entered-battlefield" && game.state.objects[e.object]?.cardName === "Insect Token" ? [e.count ?? 1] : [],
    );

  it("nine tokens' \"if\" is asked nine times (Ophiomancer)", () => {
    const { game } = table();
    stackOf(game, "Ophiomancer", 9);
    toStep(game, "upkeep", B);
    settle(game);
    expect(tokensNamed(game, "Black Deathtouch Snake Token")).toBe(1);
  });

  it("nothing tells the ten Insects of ten Scute Swarms apart", () => {
    expect(entries(landfall()).sort()).toEqual([1, 9]);
  });

  it("a token is added to each, and each is a creation of its own (Peregrin Took, Staff of the Storyteller)", () => {
    expect(tokensNamed(landfall("Peregrin Took"), "Food Token")).toBe(10);
    const staffed = landfall("Staff of the Storyteller");
    expect(counters(staffed, named(staffed, "Staff of the Storyteller")[0], "story")).toBe(10);
  });

  it("each counts those before it for the counters it enters with (Giada, nine Urbis Protectors made at once)", () => {
    const { game } = table();
    const giada = spawn(game, "Giada, Font of Hope");
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 9, who: "you" }, [ref(spawn(game, "Urbis Protector"))]);
    settle(game);
    const angels = named(game, "4/4 Angel Token").map((id) => counters(game, id));
    expect(angels.sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(counters(game, giada)).toBe(0);
  });

  it("each reads afresh how many counters its token enters with (ten Printlifter Oozes, one creature turned face up)", () => {
    const { game } = table();
    stackOf(game, "Printlifter Ooze", 9);
    const memnite = toLibrary(game, "Memnite");
    game.debugApplyEffect(A, { kind: "manifest", who: "you" });
    settle(game);
    game.dispatch({ type: "turn-face-up", player: A, permanent: memnite });
    settle(game);
    // The ten and Memnite, then those and the new ones.
    const oozes = named(game, "0/0 Trample Ooze Token").map((id) => counters(game, id));
    expect(oozes.sort((x, y) => x - y)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });

  it("each has a counter for the ones that entered after it too (Cathars' Crusade)", () => {
    const game = landfall("Cathars' Crusade");
    const each = named(game, "Insect Token").map((id) => counters(game, id));
    expect(each.sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});
