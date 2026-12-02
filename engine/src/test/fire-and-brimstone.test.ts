/**
 * Fire and Brimstone: "target player who attacked this turn" is the
 * `player-with-turn-stat` target over `"attacked"` (a declared attacker this
 * turn, from the journal), legal only for such a player.
 */
import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, attack, cast, lands, life, ref, spawn, table, toHand, toStep } from "./harness.js";

describe("Fire and Brimstone", () => {
  it("deals 4 to a player who attacked this turn and 4 to you", () => {
    const { game, b } = table({ players: 3 });
    lands(game, "Plains", 5);
    const bears = spawn(game, "Grizzly Bears", B);
    const spell = toHand(game, "Fire and Brimstone");
    toStep(game, "precombat-main", B);
    attack(game, b, [bears], A);
    expect(life(game, A)).toBe(18);
    passTo(game, A);
    cast(game, spell, { targets: [ref(B)] });
    expect(life(game, B)).toBe(16);
    expect(life(game, A)).toBe(14);
  });

  it("can't target a player who hasn't attacked this turn", () => {
    const { game, b } = table({ players: 3 });
    lands(game, "Plains", 5);
    const bears = spawn(game, "Grizzly Bears", B);
    const spell = toHand(game, "Fire and Brimstone");
    toStep(game, "precombat-main", B);
    attack(game, b, [bears], A);
    passTo(game, A);
    expect(() => cast(game, spell, { targets: [ref(C)] })).toThrow();
    expect(life(game, C)).toBe(20);
  });
});

/** Every other seat passes until `player` holds priority. */
function passTo(game: Game, player: PlayerId): void {
  while (game.state.priority.holder !== player) {
    game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
  }
}
