import { describe, expect, it } from "vitest";

import { combatCreatures } from "../bot/combat-math.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { pumpsReach } from "../bot/pumps.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import type { GameState } from "../state.js";
import { A, B, spawn, table } from "./harness.js";

/**
 * What the open mana adds to our attack once blocks are declared, counted as
 * the attack is: of 35 turns in 297 bot games where only that made a kill, 13
 * passed it by (2026-12-30).
 *
 * On each board Bob's three Craw Wurms are tapped, and end Alice on his turn if
 * she attacks with enough and doesn't kill him.
 */
describe("the mana left open for a pump, in the attack", () => {
  const board = (mine: readonly string[], land: string, lands: number, life: number, hand: readonly string[] = []): Game => {
    const { game } = table({ life: 8, players: 2 });
    for (let i = 0; i < lands; i += 1) spawn(game, land, A);
    for (const name of mine) spawn(game, name, A);
    for (const name of hand) game.debugSpawn(name, A, "hand");
    for (let i = 0; i < 3; i += 1) game.state.objects[spawn(game, "Craw Wurm", B)]!.tapped = true;
    game.state.players[B].life = life;
    return game;
  };
  /** Alice's turn, the bot's, played out. */
  const played = (game: Game): GameState => {
    const { registry } = game;
    const turn = game.state.turn.number;
    const copy = Game.fromSnapshot(game.snapshot(), {
      registry,
      controllers: { [A]: new EvalBotController(A, registry), [B]: new HeuristicBotController(B, registry) },
    });
    copy.advanceUntil((s) => s.result.over || s.turn.number !== turn);
    return copy.state;
  };

  it.each([
    ["Mirror Entity's X", ["Mirror Entity", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"], "Plains", 5, 20, []],
    ["a creature's own", ["Resplendent Angel", "Grizzly Bears"], "Plains", 6, 7, []],
    ["a land's, on one creature", ["Kessig Wolf Run", "Grizzly Bears", "Grizzly Bears"], "Taiga", 6, 8, []],
    ["an instant in hand", ["Grizzly Bears", "Grizzly Bears", "Grizzly Bears"], "Plains", 4, 12, ["Inspired Charge"]],
    ["toughness, where it is what they hit for", ["Assault Formation", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"], "Forest", 6, 12, []],
  ] as const)("kills with %s", (_what, mine, land, lands, life, hand) => {
    expect(played(board(mine, land, lands, life, hand)).result).toMatchObject({ over: true, winner: A });
  });

  it("has nothing to ask without one, or without the mana", () => {
    const reach = (mine: readonly string[], lands: number, life: number): boolean => {
      const { state, registry } = board(mine, "Mountain", lands, life);
      return pumpsReach(state, registry, A, combatCreatures(state, registry, A, true, true, true), [B]);
    };
    expect(reach(["Craw Wurm", "Hill Giant"], 6, 10)).toBe(false);
    expect(reach(["Shivan Dragon"], 0, 10)).toBe(false);
    expect(reach(["Shivan Dragon"], 5, 10)).toBe(true);
    expect(reach(["Shivan Dragon"], 2, 40)).toBe(false);
  });
});
