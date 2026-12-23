/**
 * Board wipes in every shape their text takes, read as wipes by the rules
 * that hold one (`sweepsOf`, `wipeEffectOf`): `bot:tags` found 239 of the 561
 * instants and sorceries Scryfall tags `sweeper` unread (2026-12-20), and
 * Toxic Deluge and Kindred Dominance cast before combat over the bot's own
 * attackers (`bot:probe -- wipe-shapes`).
 */
import { describe, expect, it } from "vitest";
import type { LegalAction } from "../actions.js";
import { sweepsOf } from "../bot/wipes.js";
import { HeuristicBotController } from "../controller.js";
import { onlyUntilEndOfTurn } from "../effect-worth.js";
import type { GameState } from "../state.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

class Asked extends HeuristicBotController {
  holdsForCombat(state: GameState, offer: LegalAction): boolean {
    return this.holdsWipeForCombat(state, offer);
  }
}

describe("board wipes in every shape", () => {
  it("reads each shape as a sweep", () => {
    const { game } = table();
    const shapes = [
      "Toxic Deluge", // -X/-X to all
      "Black Sun's Zenith", // -1/-1 counters on all
      "Kindred Dominance", // a creature type chosen first
      "Expel the Interlopers", // a mode chosen as it resolves
      "Blasphemous Edict", // each player sacrifices thirteen
      "All Is Dust", // each player sacrifices every one
      "Martial Coup", // behind an X of five
    ];
    for (const name of shapes) expect(sweepsOf(game.registry.get(name).effect).length, name).toBeGreaterThan(0);
    // Not a wipe: an edict of one, a pump to all.
    expect(sweepsOf(game.registry.get("Diabolic Edict").effect)).toEqual([]);
    expect(sweepsOf(game.registry.get("Overrun").effect)).toEqual([]);
  });

  it("reads -X/-X until end of turn as lasting, not as a pump", () => {
    const { game } = table();
    expect(onlyUntilEndOfTurn(game.registry.get("Toxic Deluge").effect)).toBe(false);
    expect(onlyUntilEndOfTurn(game.registry.get("Giant Growth").effect)).toBe(true);
  });

  it("holds each for after combat when it would take her attackers", () => {
    for (const [name, land, count] of [
      ["Toxic Deluge", "Swamp", 4],
      ["Kindred Dominance", "Swamp", 7],
      ["Black Sun's Zenith", "Swamp", 8],
    ] as const) {
      const { game } = table();
      lands(game, land, count);
      spawn(game, "Craw Wurm", A);
      spawn(game, "Craw Wurm", B, { tapped: true });
      toHand(game, name);
      const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.cardName === name);
      expect(offer, name).toBeDefined();
      expect(new Asked(A, game.registry).holdsForCombat(game.state, offer!), name).toBe(true);
    }
  });

  it("reads an overloaded cast by its overloaded text", () => {
    const { game } = table();
    lands(game, "Plains", 4);
    spawn(game, "Craw Wurm", A);
    spawn(game, "Craw Wurm", B, { tapped: true });
    toHand(game, "Damn");
    const casts = game.legalActions(A).filter((o) => o.kind === "cast-spell" && o.cardName === "Damn");
    const overloaded = casts.find((o) => o.kind === "cast-spell" && o.overload === true);
    expect(overloaded).toBeDefined();
    expect(new Asked(A, game.registry).holdsForCombat(game.state, overloaded!)).toBe(true);
  });
});
