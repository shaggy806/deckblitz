/**
 * How much damage a trigger is about to deal, for the bots' aim
 * (`pendingTargetDamage`): amounts read off the spell or creature behind it.
 * Unread, Thor, God of Thunder's three for an artifact cast went at a 2/10
 * (kept game CHU9L-1 turn 32, 2026-12-28).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import { pendingTargetDamage } from "../target-polarity.js";
import { A, B, enter, lands, spawn, table, toGraveyard, toHand } from "./harness.js";

/** The game as alice's trigger asks for its target, and what it would deal. */
const asked = (game: Game): readonly (number | undefined)[] => {
  game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" && s.awaiting.player === A);
  return pendingTargetDamage(game.state, game.registry);
};

describe("the damage a trigger is about to deal", () => {
  it("is the mana value of the spell that set it off", () => {
    const { game } = table();
    spawn(game, "Thor, God of Thunder");
    lands(game, "Mountain", 4);
    game.dispatch({ type: "cast-spell", player: A, card: toHand(game, "Hedron Archive") });
    expect(asked(game)).toEqual([4]);
  });

  it("is the power its source last had", () => {
    const { game } = table();
    const berserker = spawn(game, "Balduvian Berserker");
    game.state.objects[berserker]!.counters["+1/+1"] = 2;
    spawn(game, "Hill Giant", B);
    lands(game, "Swamp", 3);
    game.dispatch({ type: "cast-spell", player: A, card: toHand(game, "Murder"), targets: [{ kind: "object", object: berserker }] });
    expect(asked(game)).toEqual([3]);
  });

  it("is a count of cards in a graveyard", () => {
    const { game } = table({ players: 3 });
    for (let i = 0; i < 3; i += 1) toGraveyard(game, "Grizzly Bears");
    toGraveyard(game, "Forest");
    enter(game, "Lotleth Giant", A, { settle: false });
    expect(asked(game)).toEqual([3]);
  });

  it("goes at the creature it kills, not at the biggest", () => {
    const { game } = table();
    game.state.players[B].life = 40;
    spawn(game, "Thor, God of Thunder");
    lands(game, "Mountain", 3);
    const giant = spawn(game, "Hill Giant", B);
    spawn(game, "Indomitable Ancients", B);
    game.dispatch({ type: "cast-spell", player: A, card: toHand(game, "Darksteel Ingot") });
    asked(game);
    const answer = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(answer).toMatchObject({ type: "choose-targets", targets: [{ kind: "object", object: giant }] });
  });
});
