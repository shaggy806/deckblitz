/**
 * The crackback counts what an opponent's activated abilities add to its
 * swing (`activatedReach`, `bot/combat-math.ts`).
 *
 * Found by a random-deck hunt (2026-12-09, `docs/bot-misplays.md`): a seat
 * at 20 life sent its one blocker out against 17 power and a Rix Maadi
 * Guildmage ("{B}{R}: Target player who lost life this turn loses 1 life")
 * with seven lands, and lost 17 to the attack and 3 to the Guildmage.
 */

import { describe, expect, it } from "vitest";

import { activatedReach, crackback } from "../bot/combat-math.js";
import { createDefaultRegistry } from "../cards.js";
import { AutomaticController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const registry = createDefaultRegistry();

/** Alice's precombat main; Bob has `lands` Swamps and whatever `bobs` names. */
function table(bobs: readonly string[], lands: number): Game {
  const game = Game.create({
    seed: 1,
    shuffle: false,
    registry,
    startingPlayer: A,
    rules: { skipFirstDraw: false, maxHandSize: 99, maxLandsPerTurn: 0 },
    controllers: { [A]: new AutomaticController(A), [B]: new AutomaticController(B) },
    decks: [
      { player: A, cards: Array(40).fill("Forest") },
      { player: B, cards: Array(40).fill("Swamp") },
    ],
  });
  game.advanceUntil((s) => s.turn.number === 1 && s.turn.step === "precombat-main" && s.priority.holder === A);
  for (const name of bobs) game.debugSpawn(name, B, "battlefield", { summoningSick: false });
  for (let i = 0; i < lands; i += 1) game.debugSpawn("Swamp", B, "battlefield");
  return game;
}

describe("activated reach in the crackback", () => {
  it("counts Rix Maadi Guildmage once for every two lands, after the swing lands", () => {
    const game = table(["Rix Maadi Guildmage"], 7);
    expect(activatedReach(game.state, registry, B, true)).toBe(3);
    // "Who lost life this turn": nothing to aim at when the swing was held.
    expect(activatedReach(game.state, registry, B, false)).toBe(0);
  });

  it("counts a tap ability once a permanent, and needs no mana for it", () => {
    const game = table(["Prodigal Pyromancer", "Prodigal Pyromancer"], 0);
    expect(activatedReach(game.state, registry, B, false)).toBe(2);
  });

  it("counts nothing for an ability with another cost, or one that can't name a player", () => {
    // Siege-Gang Commander sacrifices a Goblin; the Guildmage's other ability
    // shrinks a blocking creature.
    const game = table(["Siege-Gang Commander", "Hill Giant"], 6);
    expect(activatedReach(game.state, registry, B, true)).toBe(0);
  });

  it("adds it to the damage the swing back gets through", () => {
    const game = table(["Rix Maadi Guildmage", "Hill Giant"], 4);
    // 2 + 3 unblocked, then two activations.
    expect(crackback(game.state, registry, A, 1).damage).toBe(7);
  });
});
