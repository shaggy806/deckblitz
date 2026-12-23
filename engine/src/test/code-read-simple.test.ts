/**
 * What a read of the whole code found on 2026-12-23 in the simple bot (v1),
 * which every look-ahead plays by, and in what v2 shares with it: one question
 * asked by an older recipe in some places than in others.
 */
import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/index.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, afterLands, B, C, lands, spawn, table, toHand } from "./harness.js";

/** `n` of each creature named, for `player`. */
function army(game: Game, player: PlayerId, creatures: Readonly<Record<string, number>>): ObjectId[] {
  return Object.entries(creatures).flatMap(([name, n]) => Array.from({ length: n }, () => spawn(game, name, player)));
}

describe("the swing back, read the same way wherever it is asked", () => {
  it("a creature only on its owner's turn is among those who swing for the kill", () => {
    // Bob's Slicer, converted, is an artifact on our turn (living metal, rule
    // 702.161a), and 18 of the 21 are taken. Carol, open and on 3, is who a
    // careful Bob goes for: played so, we lived whatever we had tapped.
    const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
    const slicer = spawn(game, "Slicer, High-Speed Antagonist", B);
    game.state.objects[slicer].isCommander = true;
    game.state.players[A].commanderDamageTaken = { [slicer]: 18 };
    game.state.players[C].life = 3;
    lands(game, "Island", 4);
    toHand(game, "Aetherize");
    toHand(game, "Divination");
    expect(afterLands(game, new EvalBotController(A, game.registry)).type).toBe("pass-priority");
  });

  it("a discard keeps the answer to a creature that kills us alone, whoever has it", () => {
    // Twelve trample at 12 life, and Shatter in hand. Carol acts after Bob, so
    // her swing counted at half where the search counted it as the kill it is.
    const discarded = (life: number, theirs: PlayerId): string => {
      const { game } = table({ players: 3, life: 40, openingHandSize: 0 });
      game.state.players[A].life = life;
      spawn(game, "Phyrexian Dreadnought", theirs);
      lands(game, "Mountain", 5);
      for (const card of ["Shatter", "Shivan Dragon", "Terror of the Peaks", "Goldspan Dragon"]) toHand(game, card);
      game.debugApplyEffect(B, { kind: "discard", target: 0, amount: 1 }, [{ kind: "player", player: A }]);
      const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
      return action.type === "discard" ? action.cards.map((id) => game.state.objects[id].cardName).join() : action.type;
    };
    expect(discarded(20, C)).toBe("Shatter");
    for (const theirs of [B, C]) expect(discarded(12, theirs), theirs).not.toBe("Shatter");
  });

  describe("v1 and its only blocker, an Archivist ({T}: draw a card), with Craw Wurms across the table", () => {
    const taps = (life: number, bobs: number, carols: number): boolean => {
      const { game } = table({ players: 4, life: 40, openingHandSize: 0 });
      game.state.players[A].life = life;
      spawn(game, "Archivist");
      army(game, B, { "Craw Wurm": bobs });
      army(game, C, { "Craw Wurm": carols });
      return afterLands(game, new HeuristicBotController(A, game.registry)).type === "activate-ability";
    };

    it("stays untapped where one of them has enough alone, though she acts last", () => {
      // Twelve come through at 10 life without it, six with it. Counted at
      // half, as a later opponent's swing is, her twelve were six.
      expect(taps(10, 0, 2)).toBe(false);
      expect(taps(40, 0, 2)).toBe(true);
    });

    it("and still where someone has enough whatever stays home, if the rest turns on it", () => {
      // It dies stopping Bob's, and then Carol's kills.
      expect(taps(8, 1, 1)).toBe(false);
      // Carol's eighteen kill through it. By half of them and Bob's six, we
      // live with it home at 12 and not without it.
      expect(taps(12, 1, 3)).toBe(false);
    });
  });

  it("an untap spell's mana isn't made with the blockers that keep us alive", () => {
    // Three Elves and an Island are four mana, and Dramatic Reversal makes them
    // six: Shamanic Revelation, with every Elf tapped in front of 18 power.
    const did = (theirs: Readonly<Record<string, number>>): string[] => {
      const { game } = table({ players: 3, life: 10, openingHandSize: 0, deck: "Craw Wurm" });
      army(game, B, theirs);
      army(game, A, { "Llanowar Elves": 3 });
      lands(game, "Island", 1);
      toHand(game, "Dramatic Reversal");
      toHand(game, "Shamanic Revelation");
      const bot = new EvalBotController(A, game.registry);
      const cast: string[] = [];
      for (let i = 0; i < 40 && game.state.turn.step === "precombat-main"; i += 1) {
        const holder = game.state.awaiting !== null ? game.state.awaiting.player : game.state.priority.holder;
        if (holder === null) break;
        const action: Action = holder === A ? bot.act(game.controllerView(A)) : { type: "pass-priority", player: holder };
        if (action.type === "cast-spell") cast.push(game.state.objects[action.card].cardName);
        if (action.type === "pass-priority" && game.state.zones.shared.stack.length === 0) break;
        game.dispatch(action);
      }
      return cast;
    };
    expect(did({})).toEqual(["Dramatic Reversal", "Shamanic Revelation"]);
    expect(did({ "Craw Wurm": 3 })).toEqual([]);
  });
});
