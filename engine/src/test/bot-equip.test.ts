/**
 * Bots and Equipment. v2's half is pinned by gate scenarios ("moves Lightning
 * Greaves to the creature just cast", "equips Blade of Selves at a
 * four-player table"); this pins v1's: it equips, moves Equipment only to a
 * clearly better creature, and never shuffles it back.
 */

import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { ActivationCap, MAX_FREE_ACTIVATIONS_PER_TURN, isFreeCost } from "../bot/activation-cap.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

function main(): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  game.state.zones.perPlayer[A].hand = [];
  return game;
}

const creature = (game: Game, name: string, sick = false): ObjectId =>
  game.debugSpawn(name, A, "battlefield", { summoningSick: sick });

/** v1's move, as "equip <host>" or the action type. */
function move(game: Game): string {
  const action = new HeuristicBotController(A, registry).act(game.controllerView(A));
  if (action.type !== "activate-ability") return action.type;
  const target = action.targets?.[0];
  return target?.kind === "object" ? `equip ${game.state.objects[target.object].cardName}` : "equip ?";
}

describe("v2's activation cap", () => {
  const wurmNeedsGreaves = (): { game: Game; greaves: ObjectId } => {
    const game = main();
    const bears = creature(game, "Grizzly Bears");
    const greaves = creature(game, "Lightning Greaves");
    game.state.objects[greaves].attachedTo = bears;
    creature(game, "Craw Wurm", true);
    return { game, greaves };
  };
  const movesGreaves = (game: Game, greaves: ObjectId, bot: EvalBotController): boolean => {
    const action = bot.act(game.controllerView(A));
    return action.type === "activate-ability" && action.source === greaves;
  };

  it("moves free Equipment until the cap, then stops for the turn", () => {
    const { game, greaves } = wurmNeedsGreaves();
    const turn = game.state.turn.number;
    const fresh = new EvalBotController(A, registry);
    expect(movesGreaves(game, greaves, fresh)).toBe(true);

    const spent = new EvalBotController(A, registry);
    for (let i = 0; i < MAX_FREE_ACTIVATIONS_PER_TURN; i += 1) spent.activationCap.note(turn, greaves, 0);
    expect(movesGreaves(game, greaves, spent)).toBe(false);

    // A new turn clears it.
    expect(spent.activationCap.allows(turn + 1, greaves, 0, true)).toBe(true);
  });

  it("counts a cost as free only when nothing is paid", () => {
    expect(isFreeCost({ mana: null, tap: false })).toBe(true);
    expect(isFreeCost({ mana: "{0}", tap: false })).toBe(true);
    expect(isFreeCost({ mana: "{1}", tap: false })).toBe(false);
    expect(isFreeCost({ mana: null, tap: true })).toBe(false);
    expect(isFreeCost({ mana: null, tap: false, sacrifice: "self" })).toBe(false);
  });

  it("lets a paid ability run far past the free limit", () => {
    const cap = new ActivationCap();
    const source = "obj-1" as ObjectId;
    for (let i = 0; i < MAX_FREE_ACTIVATIONS_PER_TURN; i += 1) cap.note(5, source, 0);
    expect(cap.allows(5, source, 0, false)).toBe(true);
    expect(cap.allows(5, source, 0, true)).toBe(false);
  });
});

describe("v1 and Equipment", () => {
  it("equips an unattached Equipment", () => {
    const game = main();
    creature(game, "Grizzly Bears");
    creature(game, "Lightning Greaves");
    expect(move(game)).toBe("equip Grizzly Bears");
  });

  it("moves Lightning Greaves to a better creature, once", () => {
    const game = main();
    const bears = creature(game, "Grizzly Bears");
    const greaves = creature(game, "Lightning Greaves");
    game.state.objects[greaves].attachedTo = bears;
    creature(game, "Craw Wurm", true);
    expect(move(game)).toBe("equip Craw Wurm");

    const action = new HeuristicBotController(A, registry).act(game.controllerView(A));
    game.dispatch(action);
    game.advanceUntil((s) => s.priority.holder === A && s.zones.shared.stack.length === 0);
    expect(game.state.objects[greaves].attachedTo).not.toBe(bears);
    // On the Wurm now: the Bears rank below it, so it stays.
    expect(move(game)).toBe("pass-priority");
  });

  it("leaves Equipment on its host when the alternative is about as good", () => {
    const game = main();
    const bears = creature(game, "Grizzly Bears");
    const greaves = creature(game, "Lightning Greaves");
    game.state.objects[greaves].attachedTo = bears;
    creature(game, "Grizzly Bears");
    expect(move(game)).toBe("pass-priority");
  });
});

/**
 * An equip of loose Equipment is played where the search would pass
 * (`isEquipDue`), for what the evaluation can't price. Not where it saw the
 * attackers tapped to pay for it: the two creatures The Wind Crystal had just
 * given flying paid for Conqueror's Flail and nobody attacked (kept game
 * H3FH7-1 turn 15, 2026-12-28).
 */
describe("an equip that is due", () => {
  const turn = (hitters: number): readonly string[] => {
    const game = main();
    game.state.players[B].life = 12;
    for (let i = 0; i < 2; i += 1) {
      const birds = creature(game, "Birds of Paradise");
      game.state.objects[birds].counters = { "+1/+1": hitters };
    }
    creature(game, "Basilisk Collar");
    game.debugSpawn("Hill Giant", B, "battlefield", { summoningSick: false });
    const bot = new EvalBotController(A, registry, { maxSimulations: 60 });
    const did: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      game.advanceUntil((s) => s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
      if (game.state.turn.number > 1) break;
      const action = bot.act(game.controllerView(A));
      if (action.type === "activate-ability") did.push(game.state.objects[action.source].cardName);
      if (action.type === "declare-attackers" && action.attackers.length > 0) did.push(`attack x${action.attackers.length}`);
      game.dispatch(action);
    }
    return did;
  };

  it("doesn't tap the creatures that would attack", () => {
    // Birds of Paradise, 3/4 fliers each, and the only mana there is.
    expect(turn(3)).toEqual(["attack x2"]);
  });

  it("is made with creatures that would do nothing else", () => {
    expect(turn(0)).toContain("Basilisk Collar");
  });

  it("isn't where the attack wins the game with its mana", () => {
    // Propaganda asks {2} for the Dreadmaw, and there are two Forests. The
    // search stopped at passing, which won, and the equip was due all the same
    // (745Q7-1 turn 26).
    const game = main();
    game.state.players[B].life = 6;
    game.debugSpawn("Propaganda", B, "battlefield");
    for (const name of ["Forest", "Forest", "Colossal Dreadmaw", "Basilisk Collar"]) creature(game, name);
    const bot = new EvalBotController(A, registry, { maxSimulations: 60 });
    for (let i = 0; i < 60; i += 1) {
      game.advanceUntil((s) => s.result.over || s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
      if (game.state.result.over || game.state.turn.number > 1) break;
      game.dispatch(bot.act(game.controllerView(A)));
    }
    expect(game.state.result).toMatchObject({ over: true, winner: A });
  });
});
