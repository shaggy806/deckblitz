import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import { A, B, attack, cast, lands, life, ref, settle, spawn, table, toHand, toStep, zone } from "./harness.js";

/**
 * "Came under your control this turn" is `controlledSinceTurnBegan: false`: a
 * permanent that entered, or changed control, since the turn began (Mad Dog's
 * ruling). Off the battlefield it's read as the permanent last existed.
 */

/** Alice's next turn, so what she has now she's held since it began. */
function nextOwnTurn(game: Game): void {
  toStep(game, "precombat-main");
}

describe("Mad Dog", () => {
  it("is sacrificed at your end step if it neither attacked nor came under your control", () => {
    const { game } = table();
    const dog = spawn(game, "Mad Dog");
    nextOwnTurn(game);
    toStep(game, "end");
    settle(game);
    expect(zone(game, dog)).toBe("graveyard");
  });

  it("stays the turn it came under your control", () => {
    const { game } = table();
    const dog = spawn(game, "Mad Dog");
    toStep(game, "end");
    settle(game);
    expect(zone(game, dog)).toBe("battlefield");
  });

  it("stays the turn it attacked", () => {
    const { game, a } = table();
    const dog = spawn(game, "Mad Dog");
    nextOwnTurn(game);
    attack(game, a, [dog]);
    toStep(game, "end");
    settle(game);
    expect(zone(game, dog)).toBe("battlefield");
  });

  it("stays the turn you gained control of it", () => {
    const { game, b } = table();
    const dog = spawn(game, "Mad Dog", B);
    // Bob attacks with it on his turn, so it survives his end step.
    b.declareAttackersFn = () => [{ attacker: dog, defender: A }];
    nextOwnTurn(game);
    expect(zone(game, dog)).toBe("battlefield");
    lands(game, "Mountain", 3);
    cast(game, toHand(game, "Act of Treason"), { targets: [ref(dog)] });
    expect(game.state.objects[dog].controller).toBe(A);
    toStep(game, "end");
    settle(game);
    expect(zone(game, dog)).toBe("battlefield");
  });
});

describe("Erg Raiders", () => {
  it("deals 2 damage to you at your end step if it didn't attack", () => {
    const { game } = table();
    spawn(game, "Erg Raiders");
    nextOwnTurn(game);
    toStep(game, "end");
    settle(game);
    expect(life(game, A)).toBe(18);
  });

  it("deals none the turn it came under your control, or the turn it attacked", () => {
    const { game, a } = table();
    const raiders = spawn(game, "Erg Raiders");
    toStep(game, "end");
    settle(game);
    expect(life(game, A)).toBe(20);
    nextOwnTurn(game);
    attack(game, a, [raiders]);
    toStep(game, "end");
    settle(game);
    expect(life(game, A)).toBe(20);
  });

  it("still deals the damage if it has left the battlefield, as it last existed (608.2h)", () => {
    const { game } = table();
    const raiders = spawn(game, "Erg Raiders");
    nextOwnTurn(game);
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length > 0 && s.priority.holder === A);
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(raiders)]);
    expect(zone(game, raiders)).toBe("graveyard");
    settle(game);
    expect(life(game, A)).toBe(18);
  });
});
