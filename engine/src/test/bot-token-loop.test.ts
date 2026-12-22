/**
 * A loop that makes creatures ends once there are enough of them
 * (`creaturesToSpare`). Krenko, Mob Boss with Staff of Domination and Mana
 * Echoes doubled his Goblins for as long as the turn was let run: 476 of them
 * against three players on 40 life, and v2 still found the next doubling a
 * little better than stopping (`bot:judge`, 2026-12-21).
 */

import { describe, expect, it } from "vitest";

import { creaturesToSpare, type ActivationCap } from "../bot/activation-cap.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, B, lands, spawn, table, tokensNamed } from "./harness.js";

/** `n` Goblin tokens of Alice's, as one stack. */
function goblins(game: Game, n: number): void {
  game.state.objects[spawn(game, "Goblin Token", A)].stackCount = n;
}

type Asked = { mayActivate(state: GameState, source: ObjectId, index: number, text?: string): boolean; readonly activationCap: ActivationCap };
const asked = (game: Game): Asked => new EvalBotController(A, game.registry) as unknown as Asked;

describe("creatures to spare", () => {
  it("is twice what kills every opponent through a block from each of their creatures", () => {
    const { game } = table({ life: 40 });
    goblins(game, 80);
    expect(creaturesToSpare(game.state, game.registry, A, true)).toBe(true);
    // One blocker stops one Goblin: 79 is short of twice 40.
    spawn(game, "Grizzly Bears", B);
    expect(creaturesToSpare(game.state, game.registry, A, true)).toBe(false);
    goblins(game, 1);
    expect(creaturesToSpare(game.state, game.registry, A, true)).toBe(true);
  });

  it("counts what the blockers leave, not power alone", () => {
    const { game } = table({ life: 40 });
    // 88 power in eleven bodies, and eleven creatures to block them.
    for (let i = 0; i < 11; i += 1) spawn(game, "Ancient Brontodon", A);
    for (let i = 0; i < 11; i += 1) spawn(game, "Grizzly Bears", B);
    expect(creaturesToSpare(game.state, game.registry, A, true)).toBe(false);
  });
});

describe("v2 and an ability that makes creatures", () => {
  it("isn't used again in a turn once there are creatures to spare", () => {
    const { game } = table({ life: 40 });
    const krenko = spawn(game, "Krenko, Mob Boss", A);
    goblins(game, 30);
    const turn = game.state.turn.number;
    const bot = asked(game);
    bot.activationCap.note(turn, krenko, 0);
    // Thirty Goblins don't kill a player on 40: again.
    expect(bot.mayActivate(game.state, krenko, 0)).toBe(true);
    goblins(game, 60);
    expect(bot.mayActivate(game.state, krenko, 0)).toBe(false);
    // The first use of a turn waits for twice as many again.
    expect(asked(game).mayActivate(game.state, krenko, 0)).toBe(true);
    goblins(game, 80);
    expect(asked(game).mayActivate(game.state, krenko, 0)).toBe(false);
  });

  it("goes on where each creature hurts opponents as it enters", () => {
    for (const payoff of ["Purphoros, God of the Forge", "Impact Tremors", "Warstorm Surge"]) {
      const { game } = table({ life: 40 });
      const krenko = spawn(game, "Krenko, Mob Boss", A);
      goblins(game, 500);
      expect(asked(game).mayActivate(game.state, krenko, 0), payoff).toBe(false);
      spawn(game, payoff, A);
      expect(asked(game).mayActivate(game.state, krenko, 0), payoff).toBe(true);
    }
  });

  it("knows an ability gained from another creature (Marvin, Murderous Mimic has Krenko's)", () => {
    const { game } = table({ life: 40 });
    spawn(game, "Krenko, Mob Boss", A);
    const marvin = spawn(game, "Marvin, Murderous Mimic", A);
    goblins(game, 500);
    const offer = game.legalActions(A).find((a) => a.kind === "activate-ability" && a.source === marvin);
    if (offer?.kind !== "activate-ability") throw new Error("Marvin has none of Krenko's abilities");
    expect(asked(game).mayActivate(game.state, marvin, offer.abilityIndex, offer.text)).toBe(false);
  });

  it("leaves an ability that makes none alone", () => {
    const { game } = table({ life: 40 });
    const staff = spawn(game, "Staff of Domination", A);
    goblins(game, 500);
    const bot = asked(game);
    const abilities = game.registry.get("Staff of Domination").activated ?? [];
    abilities.forEach((_, i) => bot.activationCap.note(game.state.turn.number, staff, i));
    expect(abilities.map((_, i) => bot.mayActivate(game.state, staff, i))).toEqual(abilities.map(() => true));
  });

  it("stops doubling Krenko's Goblins with Staff of Domination and Mana Echoes", () => {
    const { game } = table({ life: 40 });
    const krenko = spawn(game, "Krenko, Mob Boss", A);
    spawn(game, "Staff of Domination", A);
    spawn(game, "Mana Echoes", A);
    lands(game, "Mountain", 5);
    goblins(game, 6);
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 8, timeBudgetMs: Infinity, comboLines: false });
    let taps = 0;
    // Other plays since Krenko last tapped: six, and it has moved on.
    let since = 0;
    for (let asks = 0; asks < 2000 && since < 6 && game.state.turn.step === "precombat-main"; asks += 1) {
      const { awaiting, zones } = game.state;
      const action = bot.act(game.controllerView(A));
      const krenkos = action.type === "activate-ability" && action.source === krenko;
      if (krenkos) taps += 1;
      since = krenkos ? 0 : action.type === "activate-ability" ? since + 1 : since;
      if (action.type === "pass-priority" && awaiting === null && zones.shared.stack.length === 0) break;
      game.dispatch(action);
      game.advanceUntil((s) => s.awaiting?.player === A || s.priority.holder === A || s.turn.step !== "precombat-main");
    }
    expect(taps).toBeGreaterThan(2);
    // Twice what kills a player on 40, and at most one doubling past it.
    expect(tokensNamed(game, "Goblin Token", A)).toBeGreaterThanOrEqual(80);
    expect(tokensNamed(game, "Goblin Token", A)).toBeLessThan(200);
  });
});
