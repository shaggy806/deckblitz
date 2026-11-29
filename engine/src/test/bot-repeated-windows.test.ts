/**
 * Windows v2 answers without a search because it already has (found on a
 * bench board, seed 100, 2026-11-28: Krenko's goblins entering under Mana
 * Echoes, a seat with two instants watching, and Krenko untapped again and
 * again by Thornbite Staff — minutes a turn, every one of them searched):
 * a free "you may add mana", a pass on the same trigger again, and a {T}
 * ability activated again while its last activation waits.
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { GameState } from "../state.js";
import { A, B, activate, enter, lands, quiet, spawn, table, toHand } from "./harness.js";

const asked = (s: GameState): boolean => s.awaiting !== null || quiet(s);

describe("v2's repeated windows", () => {
  it("takes a free 'you may add mana' unsearched", () => {
    const { game } = table({ openingHandSize: 0 });
    spawn(game, "Mana Echoes");
    enter(game, "Grizzly Bears", A, { settle: false });
    game.advanceUntil(asked);
    expect(game.state.awaiting?.kind).toBe("choose-modes");
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 8 });
    const answer = bot.act(game.controllerView(A));
    expect(answer).toEqual({ type: "choose-modes", player: A, modes: [0] });
    expect(bot.lastDecision?.via).toBe("free mana");
  });

  it("passes again, unsearched, on a token stack's trigger resolving one token at a time", () => {
    const { game } = table({ openingHandSize: 0 });
    spawn(game, "Mana Echoes");
    // Twenty-one Goblins enter at once: one trigger object standing for
    // twenty-one, resolving one at a time and staying on the stack between.
    const krenko = spawn(game, "Krenko, Mob Boss");
    for (let i = 0; i < 20; i++) spawn(game, "Goblin Piker");
    toHand(game, "Healing Salve", B);
    lands(game, "Plains", 1, B);
    activate(game, krenko, 0, { settle: false });
    const bot = new EvalBotController(B, game.registry, { maxSimulations: 8 });
    const vias: string[] = [];
    let stacked = 0;
    // Alice passes and answers her own "may"; Bob's priority windows go to v2.
    for (let i = 0; i < 200 && !quiet(game.state); i++) {
      const s = game.state;
      if (s.awaiting === null && s.priority.holder === B) {
        const top = s.objects[s.zones.shared.stack[s.zones.shared.stack.length - 1]];
        if (top?.cardName === "Mana Echoes" && (top.stackCount ?? 1) > 1) stacked += 1;
        const answer: Action = bot.act(game.controllerView(B));
        vias.push(String(bot.lastDecision?.via));
        game.dispatch(answer);
      } else if (s.awaiting?.kind === "choose-modes" && s.awaiting.player === A) {
        game.dispatch({ type: "choose-modes", player: A, modes: [0] });
      } else if (s.awaiting === null && s.priority.holder === A) {
        game.dispatch({ type: "pass-priority", player: A });
      } else {
        game.advanceUntil((t) => quiet(t) || (t.awaiting === null && t.priority.holder !== null) || t.awaiting?.player === A);
      }
    }
    expect(quiet(game.state)).toBe(true);
    // The board was the one meant: the trigger stacked, Bob asked under it
    // again and again. His first window on it searched; the rest held.
    expect(stacked).toBeGreaterThanOrEqual(15);
    expect(vias.filter((v) => v === "search").length).toBeLessThanOrEqual(3);
    expect(vias.filter((v) => v === "held pass").length).toBeGreaterThanOrEqual(stacked - 1);
  });

  it("activates a {T} ability again, unsearched, when it untaps with its last activation still waiting", () => {
    const { game } = table({ openingHandSize: 0 });
    const krenko = spawn(game, "Krenko, Mob Boss");
    activate(game, krenko, 0, { settle: false });
    const action: Action = { type: "activate-ability", player: A, source: krenko, abilityIndex: 0, targets: [] };
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 8 });
    (bot as unknown as { activated: unknown }).activated = {
      turn: game.state.turn.number,
      step: game.state.turn.step,
      stack: [],
      action,
    };
    // Untapped as by Thornbite Staff, the first activation on the stack.
    game.state.objects[krenko].tapped = false;
    invalidateComputedCache();
    expect(game.state.zones.shared.stack.length).toBe(1);
    expect(bot.act(game.controllerView(A))).toEqual(action);
    expect(bot.lastDecision?.via).toBe("activated again");
  });
});
