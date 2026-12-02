/**
 * Freed-queue cards authored on machinery already built.
 *
 * Lymph Sliver: "All Sliver creatures have absorb 1" — a granted static
 * prevention (rule 702.64a), one instance per Lymph Sliver (702.64c), each
 * source's damage prevented separately (702.64b), gone with a Sliver's
 * abilities.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

import { A, B, attack, cast, lands, ref, spawn, table, toHand } from "./harness.js";

const marked = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;

describe("Lymph Sliver", () => {
  it("prevents 1 of a spell's damage to each Sliver, any controller's, and none to others", () => {
    const { game } = table();
    lands(game, "Mountain", 1);
    const sliver = spawn(game, "Lymph Sliver", A);
    const bobsSliver = spawn(game, "Sliver Construct", B);
    const bears = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Shock"), { targets: [ref(sliver)] });
    expect(marked(game, sliver)).toBe(1);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Shock"), { targets: [ref(bobsSliver)] });
    expect(marked(game, bobsSliver)).toBe(1);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Shock"), { targets: [ref(bears)] });
    expect(game.state.objects[bears].zone).toBe("graveyard");
  });

  it("two Lymph Slivers give two instances: 2 prevented", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    const one = spawn(game, "Lymph Sliver", A);
    spawn(game, "Lymph Sliver", A);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(one)] });
    expect(marked(game, one)).toBe(1);
  });

  it("prevents 1 from each of two blockers' combat damage", () => {
    const { game, a, b } = table();
    const sliver = spawn(game, "Lymph Sliver", A);
    const x = spawn(game, "Grizzly Bears", B);
    const y = spawn(game, "Grizzly Bears", B);
    b.declareBlockersFn = () => [
      { blocker: x, attacker: sliver },
      { blocker: y, attacker: sliver },
    ];
    attack(game, a, [sliver]);
    // 2 + 2, less 1 from each source.
    expect(marked(game, sliver)).toBe(2);
    expect(game.state.objects[sliver].zone).toBe("battlefield");
  });

  it("a Sliver that loses all its abilities loses absorb", () => {
    const { game } = table();
    lands(game, "Mountain", 1);
    const sliver = spawn(game, "Lymph Sliver", A);
    const other = spawn(game, "Sliver Construct", A);
    game.debugApplyEffect(B, { kind: "become", loseAbilities: true, target: 0, duration: "end-of-turn" }, [ref(other)]);
    cast(game, toHand(game, "Shock"), { targets: [ref(other)] });
    expect(game.state.objects[other].zone).toBe("graveyard");
    expect(marked(game, sliver)).toBe(0);
  });
});
