import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController, type PlayerController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

/**
 * Octavia, Living Thesis: "Magecraft - Whenever you cast or copy an instant or
 * sorcery spell, target creature has base power and toughness 8/8 until end of
 * turn." Two of three such triggers went on Octavia herself, an 8/8 already,
 * beside creatures nobody could block, and a turn that won the game left the
 * opponent on 11 (kept game HZGLH-2 turn 15, 2026-12-28).
 */
const SEATS: Readonly<Record<string, (game: Game) => PlayerController>> = {
  v1: (game) => new HeuristicBotController(A, game.registry),
  v2: (game) => new EvalBotController(A, game.registry, { maxSimulations: 60 }),
};

/** Alice's main phase with Octavia and `board` out and `hand` cast by her
 * seat, against two Grizzly Bears and `life`: which creatures the triggers
 * were aimed at. */
function aimed(seat: (game: Game) => PlayerController, board: readonly string[], hand: readonly string[], life: number): readonly string[] {
  const { game } = table({ life: 20, openingHandSize: 0, deck: "Island" });
  for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
  lands(game, "Island", hand.length);
  spawn(game, "Octavia, Living Thesis");
  for (const name of board) spawn(game, name);
  for (let i = 0; i < 2; i += 1) spawn(game, "Grizzly Bears", B);
  game.state.players[B].life = life;
  for (const name of hand) toHand(game, name);
  const bot = seat(game);
  const at: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    game.advanceUntil((s) => s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
    if (game.state.turn.step !== "precombat-main") break;
    const growing = game.state.pendingTargetedTrigger?.cardName === "Octavia, Living Thesis";
    const action = bot.act(game.controllerView(A));
    if (growing && action.type === "choose-targets") {
      const target = action.targets[0] as { readonly object?: string } | null;
      at.push(game.state.objects[target?.object as never]?.cardName ?? "nobody");
    }
    game.dispatch(action);
  }
  return at;
}

describe("a trigger that makes a creature 8/8 for the turn", () => {
  for (const [name, seat] of Object.entries(SEATS)) {
    it(`goes on the creature nobody can block (${name})`, () => {
      // Not kept from a Hill Giant the Bears would chump, or from Octavia.
      expect(aimed(seat, ["Hill Giant", "Slither Blade"], ["Opt"], 14)).toEqual(["Slither Blade"]);
    });

    it(`goes on another the second time (${name})`, () => {
      const at = aimed(seat, ["Slither Blade", "Triton Shorestalker"], ["Opt", "Opt"], 16);
      expect([...at].sort()).toEqual(["Slither Blade", "Triton Shorestalker"]);
    });
  }
});
