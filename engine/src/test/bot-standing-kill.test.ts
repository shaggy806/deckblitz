/**
 * A damage ability on the table that kills a creature is used, and counted
 * on.
 *
 * Found in a bot game on random decks (2026-12-09, `docs/bot-misplays.md`):
 * Kaheera, the Orphanguard — a 2/1 under Night of Souls' Betrayal — was
 * recast for eleven mana under an untapped Siege-Gang Commander ("{1}{R},
 * Sacrifice a Goblin: This creature deals 2 damage to any target") that had
 * shot it the turn before, and shot again. Two things were missing:
 *
 * - v1 never used the ability: `effect-worth.ts` reads no targeted effect,
 *   so killing a creature was worth 0 and the sacrificed Goblin cost 2
 *   (`activationWorth`);
 * - a rollout's stand-ins pass every priority window, so v2's search saw the
 *   creature it cast live to the end of the turn (`standingKill`, used by
 *   `CombatRolloutController`).
 */

import { describe, expect, it } from "vitest";

import { CombatRolloutController, simulateAction } from "../bot/simulate.js";
import { createDefaultRegistry } from "../cards.js";
import { AutomaticController, HeuristicBotController } from "../controller.js";
import type { ControllerView } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const registry = createDefaultRegistry();

/** Bob's precombat main, Alice holding priority with Siege-Gang Commander,
 * a Goblin beside it and the mana; `victim` is Bob's, in play since this
 * turn (`fresh`) or before. */
function table(victim: string, fresh: boolean, holder: PlayerId = A): Game {
  const game = Game.create({
    seed: 1,
    shuffle: false,
    registry,
    startingPlayer: B,
    rules: { skipFirstDraw: false, maxHandSize: 99, maxLandsPerTurn: 0 },
    controllers: { [A]: new AutomaticController(A), [B]: new AutomaticController(B) },
    decks: [
      { player: A, cards: Array(40).fill("Mountain") },
      { player: B, cards: Array(40).fill("Forest") },
    ],
  });
  game.advanceUntil((s) => s.turn.number === 1 && s.turn.step === "precombat-main" && s.priority.holder === B);
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  game.debugSpawn("Siege-Gang Commander", A, "battlefield", { summoningSick: false });
  game.debugSpawn("Goblin Piker", A, "battlefield", { summoningSick: false });
  for (let i = 0; i < 4; i += 1) game.debugSpawn("Mountain", A, "battlefield");
  game.debugSpawn(victim, B, "battlefield", { summoningSick: fresh });
  if (holder === A) game.dispatch({ type: "pass-priority", player: B });
  expect(game.state.priority.holder).toBe(holder);
  return game;
}

const viewOf = (game: Game, player: PlayerId): ControllerView => ({
  state: game.state,
  player,
  legalActions: () => game.legalActions(player),
});

const shotAt = (game: Game, action: ReturnType<HeuristicBotController["act"]>): string | null => {
  if (action.type !== "activate-ability") return null;
  const target = action.targets?.[0];
  return target !== null && target !== undefined && target.kind === "object" ? (game.state.objects[target.object]?.cardName ?? null) : null;
};

describe("a damage ability that kills a creature", () => {
  it("is used by v1, a Goblin sacrificed for a creature", () => {
    // A 6/1: worth more to v1's aim than two damage at a player on 20.
    const game = table("Ball Lightning", false);
    expect(shotAt(game, new HeuristicBotController(A, registry).act(viewOf(game, A)))).toBe("Ball Lightning");
  });

  it("isn't aimed by v1 at a creature it doesn't kill", () => {
    const game = table("Hill Giant", false);
    expect(shotAt(game, new HeuristicBotController(A, registry).act(viewOf(game, A)))).not.toBe("Hill Giant");
  });

  it("is used by a rollout's stand-in on a creature put down this turn, and only then", () => {
    const fresh = table("Grizzly Bears", true);
    expect(shotAt(fresh, new CombatRolloutController(A, registry).act(viewOf(fresh, A)))).toBe("Grizzly Bears");
    const old = table("Grizzly Bears", false);
    expect(new CombatRolloutController(A, registry).act(viewOf(old, A)).type).toBe("pass-priority");
    const big = table("Hill Giant", true);
    expect(new CombatRolloutController(A, registry).act(viewOf(big, A)).type).toBe("pass-priority");
  });

  it("is in v2's rollout of a cast: the creature doesn't live to the end of the turn", () => {
    const game = table("Hill Giant", false, B);
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Forest", B, "battlefield");
    const bears = game.debugSpawn("Grizzly Bears", B, "hand");
    const cast = game.legalActions(B).find((l) => l.kind === "cast-spell" && l.card === bears);
    expect(cast).toBeDefined();
    const after = simulateAction(game.state, registry, { type: "cast-spell", player: B, card: bears, targets: [] }, "turn", "acting");
    expect(after).not.toBeNull();
    expect(after?.objects[bears]?.zone).toBe("graveyard");
  });
});
