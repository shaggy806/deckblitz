/**
 * Vodalian War Machine: "destroy all Merfolk tapped this turn to pay for its
 * abilities" — a tap cost's permanents are journaled `tapped` with the
 * ability's source and stint (`permanent-tapped`'s `forCostOf`), read by
 * `journaled: { what: "tapped", bySource: true }` as the dies trigger looks
 * back at the War Machine's last stint (rule 603.10a).
 */
import { describe, expect, it } from "vitest";

import { activate, destroy, nextTurn, spawn, table } from "./harness.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

const zone = (game: Game, id: ObjectId): string | undefined => game.state.objects[id]?.zone;

describe("Vodalian War Machine", () => {
  it("destroys only the Merfolk tapped this turn to pay for its abilities", () => {
    const { game } = table();
    const machine = spawn(game, "Vodalian War Machine");
    const first = spawn(game, "Coral Merfolk");
    // The pump: the one untapped Merfolk pays.
    activate(game, machine, 1);
    expect(game.state.objects[first].tapped).toBe(true);
    const second = spawn(game, "Merfolk of the Pearl Trident");
    // The attack permission: the other one pays.
    activate(game, machine, 0);
    expect(game.state.objects[second].tapped).toBe(true);
    // Tapped, but not for its abilities; and one never tapped.
    const tappedOtherwise = spawn(game, "Coral Merfolk", undefined, { tapped: true });
    const untapped = spawn(game, "Merfolk of the Pearl Trident");
    destroy(game, machine);
    expect(zone(game, machine)).toBe("graveyard");
    expect(zone(game, first)).toBe("graveyard");
    expect(zone(game, second)).toBe("graveyard");
    expect(zone(game, tappedOtherwise)).toBe("battlefield");
    expect(zone(game, untapped)).toBe("battlefield");
  });

  it("a Merfolk tapped for it on an earlier turn isn't", () => {
    const { game } = table();
    const machine = spawn(game, "Vodalian War Machine");
    const merfolk = spawn(game, "Coral Merfolk");
    activate(game, machine, 1);
    nextTurn(game);
    nextTurn(game);
    destroy(game, machine);
    expect(zone(game, merfolk)).toBe("battlefield");
  });
});
