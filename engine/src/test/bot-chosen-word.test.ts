import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import type { PlayerController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// The user's report, 2026-12-19: "the bot keeps choosing artifact on Serra's
// Emissary and that is usually the least relevant choice". A word chosen as a
// permanent enters had no answer of its own for card types, so the bots named
// the first one listed.
const BOTS: readonly (readonly [string, () => PlayerController])[] = [
  ["v1", () => new HeuristicBotController(A, registry)],
  ["v2", () => new EvalBotController(A, registry, { maxSimulations: 8 })],
];

/** Alice's main phase with `lands` of `land` out and a library of `library`;
 * bob holds `bobs`. */
const table = (land: string, lands: number, bobs: readonly string[], library = "Wastes"): Game => {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill(player === A ? library : "Wastes") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (let i = 0; i < lands; i += 1) game.debugSpawn(land, A, "battlefield", { summoningSick: false });
  for (const name of bobs) game.debugSpawn(name, B, "battlefield", { summoningSick: false });
  invalidateComputedCache();
  return game;
};

/** The word `bot` names for `card` as alice casts it (at `target`, for an
 * Aura) and it enters. */
const named = (game: Game, bot: PlayerController, card: string, target?: ObjectId): string => {
  const spell = game.debugSpawn(card, A, "hand");
  game.dispatch({
    type: "cast-spell",
    player: A,
    card: spell,
    targets: target === undefined ? [] : [{ kind: "object", object: target }],
  });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
  expect(game.state.awaiting?.kind).toBe("choose-creature-type");
  const action = bot.act(game.controllerView(A));
  return action.type === "choose-creature-type" ? action.creatureType : action.type;
};

describe("a word chosen as a permanent of ours enters", () => {
  for (const [label, bot] of BOTS) {
    it(`${label}: Serra's Emissary takes protection from creatures, not from the first type listed`, () => {
      const game = table("Plains", 7, ["Craw Wurm", "Sol Ring"]);
      expect(named(game, bot(), "Serra's Emissary")).toBe("creature");
    });

    it(`${label}: Umori names the card type most of our own deck is`, () => {
      // Forty creatures in the library: creature spells are what gets cheaper.
      const game = table("Swamp", 4, [], "Grizzly Bears");
      expect(named(game, bot(), "Umori, the Collector")).toBe("creature");
    });

    it(`${label}: an Aura's protection is from the colour the opponents play, not from our own`, () => {
      // Our deck is white and our creature is white; bob's board is red.
      const game = table("Plains", 2, ["Hill Giant", "Goblin Piker", "Mountain"]);
      const ours = game.debugSpawn("Savannah Lions", A, "battlefield", { summoningSick: false });
      invalidateComputedCache();
      expect(named(game, bot(), "Flickering Ward", ours)).toBe("R");
    });

    // Iona named the deck's own colour until 2026-12-20: "your opponents
    // can't cast spells of the chosen color" stopped nothing of theirs.
    it(`${label}: Iona stops the colour the opponents play, not our own`, () => {
      const game = table("Plains", 9, ["Hill Giant", "Goblin Piker", "Mountain"]);
      expect(named(game, bot(), "Iona, Shield of Emeria")).toBe("R");
    });

    it(`${label}: Teferi's Moat keeps out the opponents' colour`, () => {
      const game = table("Tundra", 5, ["Grizzly Bears", "Craw Wurm", "Forest"]);
      expect(named(game, bot(), "Teferi's Moat")).toBe("G");
    });

    it(`${label}: Paradise Plume's mana is the deck's colour, though a player's spells of it trigger it too`, () => {
      const game = table("Island", 4, ["Hill Giant", "Goblin Piker", "Mountain"], "Merfolk of the Pearl Trident");
      expect(named(game, bot(), "Paradise Plume")).toBe("U");
    });
  }
});

describe("a basic land type chosen as a land of ours enters", () => {
  /** Alice's main phase with a Mountain out and a Divination in hand. */
  const wantsBlue = (): Game => {
    const game = table("Mountain", 3, ["Craw Wurm"]);
    game.debugSpawn("Divination", A, "hand");
    return game;
  };
  for (const [label, bot] of BOTS) {
    for (const card of ["Multiversal Passage", "Thran Portal"]) {
      it(`${label}: ${card} is the type that makes the colour her hand wants`, () => {
        const game = wantsBlue();
        game.dispatch({ type: "play-land", player: A, card: game.debugSpawn(card, A, "hand") });
        game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
        expect(bot().act(game.controllerView(A))).toMatchObject({ type: "choose-creature-type", creatureType: "Island" });
      });
    }

    it(`${label}: Archon of Valor's Reach stops the type its opponent casts, not her own`, () => {
      const theirs = ["Phyrexian Arena", "Rhystic Study", "Mind Stone", "Sol Ring"];
      const game = table("Savannah", 6, theirs, "Mind Stone");
      expect(named(game, bot(), "Archon of Valor's Reach")).toBe("enchantment");
    });
  }
});
