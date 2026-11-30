/**
 * `simulateCombat`'s `throughLaterCombats` (`bot/simulate.ts`): a block is
 * scored at the end of the attacks, which is the end of every combat the
 * turn already owes, not of the one under way. Kept game 3HGAB (2026-11-30):
 * Aurelia, the Warleader's first attack gave Alice another combat, and
 * Garruk's only blocker went on Mirri, a first striker, rather than kill
 * Tana, which attacked it again in that combat.
 */
import { describe, expect, it } from "vitest";

import { combatsStillOwed, simulateCombat } from "../bot/simulate.js";
import { createDefaultRegistry } from "../cards.js";
import type { PlayerController } from "../controller.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Bob's Aurelia attacking Alice, whose Giant Spider could block it (a
 * blockers decision is asked only with a creature able to): stopped there,
 * the additional combat owed. */
function aureliaAttacks(): Game {
  const deck = (player: PlayerId) => ({ player, cards: Array<string>(40).fill("Forest") });
  const controllers: Partial<Record<PlayerId, PlayerController>> = { [B]: new HeuristicBotController(B, registry) };
  const game = Game.create({ seed: 3, registry, controllers, decks: [deck(A), deck(B)] });
  game.advanceUntil((s) => s.priority.holder !== null);
  game.debugSpawn("Aurelia, the Warleader", B, "battlefield", { summoningSick: false });
  game.debugSpawn("Giant Spider", A, "battlefield", { summoningSick: false });
  game.state.players[A].life = 20;
  game.advanceUntil((s) => (s.awaiting?.kind === "blockers" && s.awaiting.player === A) || s.result.over);
  return game;
}

describe("a combat simulated through the combats the turn still owes", () => {
  it("plays Aurelia's additional combat too, and stops at its end", () => {
    const game = aureliaAttacks();
    expect(game.state.awaiting?.kind).toBe("blockers");
    expect(combatsStillOwed(game.state)).toBe(true);
    const noBlocks = { type: "declare-blockers", player: A, blocks: [] } as const;
    // Stopped at the end of this combat, Aurelia's is still to come.
    const once = simulateCombat(game.state, registry, noBlocks);
    expect(once?.players[A].life).toBe(17);
    expect(once !== null && combatsStillOwed(once)).toBe(true);
    // Through it: played (Alice's Spider blocks the second attack, as v1
    // would), and stopped at its end, the turn the same.
    const through = simulateCombat(game.state, registry, noBlocks, undefined, true);
    expect(through).not.toBeNull();
    expect(combatsStillOwed(through!)).toBe(false);
    expect(through!.turn.step).toBe("end-combat");
    expect(through!.turn.number).toBe(game.state.turn.number);
  });
});
