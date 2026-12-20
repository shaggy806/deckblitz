import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { answerReach } from "../bot/features.js";
import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

// A held counterspell is a reserve against the spells it can counter. "Counter
// target multicolored spell" counters nothing an opponent on one colour can
// cast, and their commanders' colour identity is public (`answerReach`). A
// Sauron seat passed its third turn, a creature castable, to keep Neutralizing
// Blast up against three such opponents (a random pod, 2026-12-11).

const registry = createDefaultRegistry();
const [A, B, C, D] = ["alice", "bob", "carol", "dave"].map(asPlayerId);

/** Alice's third turn against three commanders: two Islands and a Mountain,
 * Neutralizing Blast and a Goblin Piker in hand, every other hand five cards. */
function thirdTurn(commanders: readonly [string, string, string], counter = "Neutralizing Blast"): { game: Game; piker: string } {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [
      { player: A, cards: Array<string>(40).fill("Island") },
      ...[B, C, D].map((player, i) => ({ player, cards: Array<string>(40).fill("Forest"), commanders: [commanders[i]] })),
    ],
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  game.state.turn.number = 9;
  for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
  for (const land of ["Island", "Island", "Mountain"]) game.debugSpawn(land, A, "battlefield", { summoningSick: false });
  for (const player of [B, C, D]) {
    for (let i = 0; i < 3; i += 1) game.debugSpawn("Forest", player, "battlefield", { summoningSick: false });
    for (let i = 0; i < 5; i += 1) game.debugSpawn("Forest", player, "hand");
  }
  game.debugSpawn(counter, A, "hand");
  const piker = game.debugSpawn("Goblin Piker", A, "hand");
  invalidateComputedCache();
  return { game, piker };
}

describe("a counterspell's reserve goes by who it can answer", () => {
  it("reaches nobody on one colour with a multicolored-only counter, and everybody with Counterspell", () => {
    const { game } = thirdTurn(["Emry, Lurker of the Loch", "Krenko, Mob Boss", "Ezuri, Renegade Leader"]);
    expect(answerReach(game.state, A, registry.get("Neutralizing Blast"))).toBe(0);
    expect(answerReach(game.state, A, registry.get("Counterspell"))).toBe(1);
    // "Counter target blue spell": the one blue deck of the three.
    expect(answerReach(game.state, A, registry.get("Red Elemental Blast"))).toBeCloseTo(1 / 3);
  });

  it("reaches the opponents on two colours or more", () => {
    const { game } = thirdTurn(["Emry, Lurker of the Loch", "Rhys the Redeemed", "Atraxa, Praetors' Voice"]);
    expect(answerReach(game.state, A, registry.get("Neutralizing Blast"))).toBeCloseTo(2 / 3);
  });

  it("casts its creature rather than hold the counter that answers nobody", () => {
    const { game, piker } = thirdTurn(["Emry, Lurker of the Loch", "Krenko, Mob Boss", "Ezuri, Renegade Leader"]);
    const action = new EvalBotController(A, registry).act(game.controllerView(A));
    expect(action).toMatchObject({ type: "cast-spell", card: piker });
  });

  it("still holds Counterspell there", () => {
    const { game } = thirdTurn(["Emry, Lurker of the Loch", "Krenko, Mob Boss", "Ezuri, Renegade Leader"], "Counterspell");
    const action = new EvalBotController(A, registry).act(game.controllerView(A));
    expect(action.type).toBe("pass-priority");
  });
});
