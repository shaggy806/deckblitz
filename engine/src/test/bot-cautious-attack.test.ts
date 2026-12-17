import { describe, expect, it } from "vitest";
import { EvalBotController, type EvalBotOptions } from "../bot/eval-bot.js";
import { asPlayerId, type ObjectId } from "../primitives.js";
import { enter, table } from "./harness.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const C = asPlayerId("carol");

/**
 * Alice, on `life`, with a 5/5 flier that can hit Carol (8 life, nothing to
 * block with) or stay home to block one of Bob's 6/6s.
 */
function attack(life: number, sixes: number, options: EvalBotOptions = {}): readonly ObjectId[] {
  const { game } = table({ players: 3, life: 40 });
  const dragon = enter(game, "Shivan Dragon", A);
  game.state.objects[dragon]!.summoningSick = false;
  for (let i = 0; i < sixes; i += 1) enter(game, "Vizzerdrix", B);
  game.state.players[A]!.life = life;
  game.state.players[C]!.life = 8;
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
  const bot = new EvalBotController(A, game.registry, options);
  const view = { player: A, state: game.state, legalActions: () => game.legalActions(A) };
  return bot.declareAttackers(view as never).map((d) => d.attacker);
}

describe("an attack that lets more through in the swing back", () => {
  it("is made when only growth on their side would make it deadly", () => {
    // Two 6/6s: 12 through, 18 with half as much again.
    expect(attack(18, 2, { growthPrice: 3 })).toHaveLength(1);
  });

  it("is refused when the board as it stands is deadly", () => {
    expect(attack(13, 2)).toHaveLength(0);
  });

  it("is made with no swing back to speak of", () => {
    expect(attack(40, 2)).toHaveLength(1);
  });
});
