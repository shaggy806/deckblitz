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
import type { ObjectId, PlayerId } from "../primitives.js";

import { A, B, attack, cast, lands, life, ref, settle, spawn, table, toHand, toStep } from "./harness.js";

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

const payOffers = (game: Game, player: PlayerId) =>
  game.legalActions(player).flatMap((a) => (a.kind === "pay-delayed-deadline" ? [a] : []));

describe("Quenchable Fire", () => {
  it("unpaid, deals 3 more at the beginning of the caster's next upkeep, not the target's", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(B)] });
    expect(life(game, B)).toBe(17);
    toStep(game, "upkeep", B);
    settle(game);
    expect(life(game, B)).toBe(17);
    toStep(game, "upkeep", A);
    settle(game);
    expect(life(game, B)).toBe(14);
    expect(game.state.delayedTriggers).toHaveLength(0);
  });

  it("the targeted player may pay {U} before that step; then no more damage", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Island", 1, B);
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(B)] });
    expect(payOffers(game, A)).toHaveLength(0);
    toStep(game, "upkeep", B);
    const offers = payOffers(game, B);
    expect(offers.map((o) => o.cost)).toEqual(["{U}"]);
    game.dispatch({ type: "pay-delayed-deadline", player: B, delayed: offers[0].delayed });
    toStep(game, "upkeep", A);
    settle(game);
    expect(life(game, B)).toBe(17);
  });

  it("aimed at a planeswalker: its controller may pay, and the 3 more go to the planeswalker", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Island", 1, B);
    const jace = spawn(game, "Jace Beleren", B);
    game.state.objects[jace].counters.loyalty = 10;
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(jace)] });
    expect(game.state.objects[jace].counters.loyalty).toBe(7);
    toStep(game, "upkeep", B);
    expect(payOffers(game, B)).toHaveLength(1);
    toStep(game, "upkeep", A);
    settle(game);
    expect(game.state.objects[jace].counters.loyalty).toBe(4);
    expect(life(game, B)).toBe(20);
  });
});
