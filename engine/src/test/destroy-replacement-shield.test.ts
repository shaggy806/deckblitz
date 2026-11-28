import { describe, expect, it } from "vitest";
import { A, B, activate, cast, destroy, lands, nextTurn, ref, settle, spawn, table, toHand, zone } from "./harness.js";

// A resolved `would-be-destroyed` replacement (a `replacement-effect`, rule
// 614.1a) — Pyramids' "the next time target land would be destroyed this
// turn, remove all damage marked on it instead": on that land in this stint
// (rule 400.7), spent as it applies, gone at end of turn.

describe("Pyramids", () => {
  it("the shielded land isn't destroyed, and the shield is spent", () => {
    const { game } = table();
    const pyramids = spawn(game, "Pyramids");
    lands(game, "Wastes", 2);
    const [forest] = lands(game, "Forest", 1, B);
    activate(game, pyramids, 0, { modes: [1], targets: [ref(forest)] });
    destroy(game, forest);
    expect(zone(game, forest)).toBe("battlefield");
    destroy(game, forest);
    expect(zone(game, forest)).toBe("graveyard");
  });

  it("covers only its target: another land is destroyed", () => {
    const { game } = table();
    const pyramids = spawn(game, "Pyramids");
    lands(game, "Wastes", 2);
    const [forest, other] = lands(game, "Forest", 2, B);
    activate(game, pyramids, 0, { modes: [1], targets: [ref(forest)] });
    destroy(game, other);
    expect(zone(game, other)).toBe("graveyard");
    expect(zone(game, forest)).toBe("battlefield");
  });

  it("a land creature dealt lethal damage survives with the damage removed (rule 704.5g)", () => {
    const { game } = table();
    const pyramids = spawn(game, "Pyramids");
    lands(game, "Mountain", 1);
    lands(game, "Wastes", 2);
    const arbor = spawn(game, "Dryad Arbor", B);
    activate(game, pyramids, 0, { modes: [1], targets: [ref(arbor)] });
    cast(game, toHand(game, "Shock"), { targets: [ref(arbor)] });
    expect(zone(game, arbor)).toBe("battlefield");
    expect(game.state.objects[arbor].damageMarked).toBe(0);
    expect(game.state.objects[arbor].tapped).toBe(false);
  });

  it("lasts only this turn", () => {
    const { game } = table();
    const pyramids = spawn(game, "Pyramids");
    lands(game, "Wastes", 2);
    const [forest] = lands(game, "Forest", 1, B);
    activate(game, pyramids, 0, { modes: [1], targets: [ref(forest)] });
    nextTurn(game);
    destroy(game, forest, A);
    expect(zone(game, forest)).toBe("graveyard");
  });

  it("destroys an Aura attached to a land", () => {
    const { game } = table();
    const pyramids = spawn(game, "Pyramids");
    lands(game, "Wastes", 2);
    const [forest] = lands(game, "Forest", 1, B);
    const growth = spawn(game, "Wild Growth", B);
    game.state.objects[growth].attachedTo = forest;
    settle(game);
    activate(game, pyramids, 0, { modes: [0], targets: [ref(growth)] });
    expect(zone(game, growth)).toBe("graveyard");
  });
});
