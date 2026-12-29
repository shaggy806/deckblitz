import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import { A, B, enter, lands, spawn, table, toHand } from "./harness.js";

/**
 * Norin the Wary is exiled whenever a player casts a spell and returns at the
 * next end step: gone for a moment, and home before anyone swings. Read while
 * he was away, every spell "left us dead to the swing back", and the bot
 * passed with the mana up (a live game, B793A-1 turn 25, 2026-12-17).
 */
describe("a blocker that is back by the end of the turn", () => {
  it("doesn't stop a spell being cast", () => {
    const { game } = table({ life: 40, deck: "Mountain" });
    for (let i = 0; i < 3; i += 1) spawn(game, "Mountain", A);
    enter(game, "Norin the Wary", A);
    enter(game, "Colossal Dreadmaw", B);
    game.state.objects[enter(game, "Grizzly Bears", B)]!.tapped = false;
    game.state.players[A]!.life = 10;
    game.state.zones.perPlayer[A]!.hand = [];
    game.debugSpawn("Mind Stone", A, "hand");
    const action = new EvalBotController(A, game.registry, {}).act(game.controllerView(A));
    expect(action.type).toBe("cast-spell");
  });
});

/**
 * An attack is scored as its combat ends, and Norin is in exile then: any
 * attack read as losing him (ten turns out of ten where a person attacked and
 * the bot didn't, the kept games of 2026-12-22 to 28).
 */
describe("an attack that sends him away until the end step", () => {
  /** Alice, commanding Norin with Guild Artisan ("whenever this creature
   * attacks a player, ... create two Treasure tokens"), each at 40 life. */
  const withNorin = (artisan: boolean, players: 2 | 4 = 2): Game => {
    const { game } = table({ players, life: 40, openingHandSize: 0, commanders: ["Norin the Wary"] });
    for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
    const norin = game.state.zones.shared.command[0]!;
    game.debugMove(norin, "battlefield");
    game.state.objects[norin]!.summoningSick = false;
    if (artisan) spawn(game, "Guild Artisan");
    return game;
  };
  const attackers = (game: Game): readonly string[] => {
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    return new EvalBotController(A, game.registry)
      .declareAttackers(game.controllerView(A))
      .map((d) => game.state.objects[d.attacker]!.cardName);
  };

  it("is made with him, for two Treasures", () => {
    const game = withNorin(true);
    spawn(game, "Colossal Dreadmaw", B);
    expect(attackers(game)).toEqual(["Norin the Wary"]);
  });

  it("is made without him, for the damage", () => {
    const game = withNorin(false);
    spawn(game, "Hill Giant");
    expect(attackers(game)).toContain("Hill Giant");
  });

  /** What Alice's bot does with her turn, Treasures aside. */
  const turn = (game: Game): readonly string[] => {
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 60 });
    const done: string[] = [];
    for (let i = 0; i < 90; i += 1) {
      game.advanceUntil((s) => s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
      if (game.state.turn.number > 1) break;
      const action = bot.act(game.controllerView(A));
      if (action.type === "cast-spell") done.push(game.state.objects[action.card]!.cardName);
      if (action.type === "activate-ability") done.push(game.state.objects[action.source]!.cardName);
      if (action.type === "declare-attackers" && action.attackers.length > 0) done.push("attack");
      game.dispatch(action);
    }
    return done.filter((what) => what !== "Treasure");
  };

  it("comes before the spell that would send him away first, and an equip that takes its mana", () => {
    // Two lands and two Treasures: the Hill Giant can only be cast after the
    // attack, and only if Basilisk Collar didn't go on Norin before it.
    const game = withNorin(true);
    lands(game, "Mountain", 2);
    spawn(game, "Basilisk Collar");
    toHand(game, "Hill Giant");
    expect(turn(game)).toEqual(["attack", "Hill Giant"]);
  });

  it("keeps the mana of everything planned for after it", () => {
    // Weftstalker Ardent's and Witty Roastmaster's, not the first one's alone:
    // Subtlety has flash, and took the other's as Norin's triggers waited
    // (P966V-1 turn 17).
    const game = withNorin(true, 4);
    lands(game, "Mountain", 2);
    lands(game, "Island", 3);
    for (const name of ["Weftstalker Ardent", "Witty Roastmaster", "Subtlety"]) toHand(game, name);
    expect([...turn(game)].sort()).toEqual(["Weftstalker Ardent", "Witty Roastmaster", "attack"]);
  });
});
