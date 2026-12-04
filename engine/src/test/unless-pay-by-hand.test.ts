/**
 * Paying an "unless … pays" with the sources of one's own choice: while the
 * choice waits, its payer may activate mana abilities (rules 117.1d, 605.3a,
 * 608.2g), and what they make goes to the pool the payment spends first
 * (`Game.manaWindowFor`). Before, the auto-planner picked every source.
 */

import { describe, expect, it } from "vitest";

import { A, B, cast, lands, ref, spawn, table, toHand, zone } from "./harness.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

const tapMana = (game: Game, land: ObjectId) => {
  const offer = game
    .legalActions(A)
    .find((a) => a.kind === "activate-ability" && a.source === land && a.manaAbility === true);
  if (offer?.kind !== "activate-ability") throw new Error(`no mana offer for ${land}`);
  game.dispatch({ type: "activate-ability", player: A, source: land, abilityIndex: offer.abilityIndex, targets: [] });
};

describe("an unless-pays paid by hand", () => {
  function leaked() {
    const t = table();
    const forests = lands(t.game, "Forest", 2);
    const islands = lands(t.game, "Island", 4);
    lands(t.game, "Island", 2, B);
    const bears = toHand(t.game, "Grizzly Bears");
    const leak = toHand(t.game, "Mana Leak", B);
    // The Bears on the stack, paid with the Forests.
    for (const forest of forests) tapMana(t.game, forest);
    cast(t.game, bears, { settle: false });
    t.game.dispatch({ type: "pass-priority", player: A });
    cast(t.game, leak, { player: B, targets: [ref(bears)], settle: false });
    t.game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
    return { ...t, forests, islands, bears };
  }

  it("offers the payer's mana abilities while Mana Leak asks", () => {
    const { game, islands } = leaked();
    expect(game.state.awaiting?.player).toBe(A);
    const sources = game
      .legalActions(A)
      .flatMap((a) => (a.kind === "activate-ability" && a.manaAbility === true ? [a.source] : []));
    expect(sources).toEqual(islands);
    // The other player has nothing to do meanwhile.
    expect(game.legalActions(B)).toEqual([]);
  });

  it("pays from the mana the payer made, the Bears resolving", () => {
    const { game, islands, bears } = leaked();
    // The last three, where the planner would take the first three.
    for (const island of islands.slice(1)) tapMana(game, island);
    expect(game.state.awaiting?.kind).toBe("choose-modes");
    expect(game.state.players[A].manaPool).toHaveLength(3);
    game.dispatch({ type: "choose-modes", player: A, modes: [0] });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.players[A].manaPool).toHaveLength(0);
    expect(islands.map((id) => game.state.objects[id].tapped === true)).toEqual([false, true, true, true]);
  });

  it("refuses a mana ability that would ask a question of its own", () => {
    const { game } = leaked();
    // Springjack Pasture's "{T}, Sacrifice X Goats: Add X mana" asks which.
    const pasture = spawn(game, "Springjack Pasture");
    spawn(game, "Goat Token");
    const offered = game
      .legalActions(A)
      .flatMap((a) => (a.kind === "activate-ability" && a.source === pasture ? [a.abilityIndex] : []));
    // Its plain "{T}: Add {C}" alone.
    expect(offered).toEqual([0]);
    expect(
      game.canDispatch({ type: "activate-ability", player: A, source: pasture, abilityIndex: 2, targets: [], xValue: 1 }),
    ).toBe("a declaration is pending");
  });
});
