import { describe, expect, it } from "vitest";
import { A, B, activate, lands, ref, spawn, table, toStep, zone } from "./harness.js";

/**
 * "Activate only before blockers are declared" (`BEFORE_BLOCKERS_ANY_TURN`):
 * the upkeep, draw step, first main phase, and the first combat's beginning
 * of combat and declare attackers steps (Acidic Dagger's ruling: with several
 * combat phases, only before the first declare blockers step).
 */
describe("Acidic Dagger", () => {
  it("destroys the non-Wall creature its target deals combat damage to, and is sacrificed when the target dies", () => {
    const { game, a, b } = table();
    const dagger = spawn(game, "Acidic Dagger");
    lands(game, "Wastes", 4);
    const bears = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant", B);
    activate(game, dagger, 0, { targets: [ref(bears)] });
    b.declareBlockersFn = () => [{ blocker: giant, attacker: bears }];
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "postcombat-main");
    expect(zone(game, giant)).toBe("graveyard");
    expect(zone(game, bears)).toBe("graveyard");
    expect(zone(game, dagger)).toBe("graveyard");
  });

  it("spares a Wall, and stays while its target lives", () => {
    const { game, a, b } = table();
    const dagger = spawn(game, "Acidic Dagger");
    lands(game, "Wastes", 4);
    const bears = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Wall of Wood", B);
    activate(game, dagger, 0, { targets: [ref(bears)] });
    b.declareBlockersFn = () => [{ blocker: wall, attacker: bears }];
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "postcombat-main");
    expect(zone(game, wall)).toBe("battlefield");
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, dagger)).toBe("battlefield");
  });

  it("can be activated in the declare attackers step, on another player's turn too", () => {
    const { game, a } = table();
    const dagger = spawn(game, "Acidic Dagger", B);
    lands(game, "Wastes", 4, B);
    const bears = spawn(game, "Grizzly Bears");
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.priority.holder === B);
    activate(game, dagger, 0, { player: B, targets: [ref(bears)] });
    expect(game.state.objects[dagger].tapped).toBe(true);
  });

  it("can't be activated once blockers are declared, or after the first combat", () => {
    const { game, a } = table();
    const dagger = spawn(game, "Acidic Dagger");
    lands(game, "Wastes", 4);
    const bears = spawn(game, "Grizzly Bears");
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A);
    expect(() => activate(game, dagger, 0, { targets: [ref(bears)] })).toThrow();
    toStep(game, "postcombat-main");
    expect(() => activate(game, dagger, 0, { targets: [ref(bears)] })).toThrow();
    toStep(game, "end");
    expect(() => activate(game, dagger, 0, { targets: [ref(bears)] })).toThrow();
    expect(game.state.objects[dagger].tapped).toBe(false);
    expect(zone(game, dagger)).toBe("battlefield");
  });
});
