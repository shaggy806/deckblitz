/**
 * What a read of the whole code found on 2026-12-23 in what the bots count:
 * the same number worked out in several places, one of them wrong.
 */
import { describe, expect, it } from "vitest";

import { blockersInHand, crackback } from "../bot/combat-math.js";
import { manaPayableNow } from "../bot/enough-x.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { rankFinds } from "../bot/find-card.js";
import { EvalBotController } from "../bot/index.js";
import { HeuristicBotController } from "../controller.js";
import type { PlayerController } from "../controller.js";
import type { Game } from "../game.js";
import { commanderReadiness, manaSourceColors } from "../land-colors.js";
import type { ObjectId } from "../primitives.js";
import { scryAway } from "../scry-pick.js";
import type { GameState } from "../state.js";
import { A, B, lands, ref, spawn, table, toHand, toLibrary, zone } from "./harness.js";

/** Alice's main phase with nothing in her hand. */
function emptyHanded(opts: Parameters<typeof table>[0] = {}): Game {
  const { game } = table(opts);
  game.state.zones.perPlayer[A].hand = [];
  return game;
}

/** `library`'s cards as Alice would rather find them, best first, each with
 * what it is worth (`bot/find-card.ts`). */
function finds(game: Game, library: readonly string[]): { readonly name: string; readonly worth: number }[] {
  const cards = library.map((name) => toLibrary(game, name));
  const ranked = rankFinds(game.state, game.registry, A, cards, {
    value: (state) => evaluateState(state, game.registry, A, DEFAULT_WEIGHTS),
    aim: (_state, offer) => offer,
    dead: () => false,
    spent: () => false,
    timed: (simulate) => simulate(),
  });
  return ranked!.map(({ id, worth }) => ({ name: game.state.objects[id].cardName, worth }));
}

/** Alice's turn from here played by `bot`, Bob passing, to its end or the
 * game's. */
function playOn(game: Game, bot: PlayerController): void {
  const turn = game.state.turn.number;
  const asked = (s: GameState) => s.awaiting?.player ?? s.priority.holder;
  for (let i = 0; i < 200; i += 1) {
    game.advanceUntil((s) => asked(s) != null || s.result.over || s.turn.number !== turn);
    if (game.state.result.over || game.state.turn.number !== turn) return;
    const seat = asked(game.state)!;
    game.dispatch(seat === A ? bot.act(game.controllerView(A)) : { type: "pass-priority", player: seat });
  }
}

describe("the mana a permanent makes is that of the face or copy it is now (rule 712.8f)", () => {
  const sources = (...names: readonly string[]): string[] => {
    const game = emptyHanded();
    for (const name of names) spawn(game, name);
    return manaSourceColors(game.state, game.registry, A).map((colors) => [...colors].join(""));
  };

  it("a Pathway's played as its other side, and the land's behind a spell", () => {
    expect(sources("Barkchannel Pathway")).toEqual(["G"]);
    expect(sources("Tidechannel Pathway")).toEqual(["U"]);
    expect(sources("Fell Mire")).toEqual(["B"]);
  });

  it("so two Fell Mires and two Swamps have a commander of {2}{B}{B} ready", () => {
    const game = emptyHanded({ commanders: ["Sheoldred, the Apocalypse"] });
    lands(game, "Swamp", 2);
    lands(game, "Fell Mire", 2);
    expect(commanderReadiness(game.state, game.registry, A)).toBe(4);
  });
});

describe("the mana a player can pay with", () => {
  it("is both of Sol Ring's toward a ward {2}, which is paid", () => {
    // One mana, it left a ward {2} out of reach of two Swamps and a Sol Ring
    // with a two-mana spell to cast, and the lesser creature was destroyed.
    const aimedWith = (...mana: readonly string[]): string => {
      const game = emptyHanded();
      lands(game, "Swamp", 2);
      for (const name of mana) game.state.objects[spawn(game, name)].tapped = false;
      const theirs = ["Colossal Skyturtle", "Craw Wurm"].map((name) => spawn(game, name, B));
      toHand(game, "Fell");
      const bot = new HeuristicBotController(A, game.registry);
      const action = bot.act(game.controllerView(A));
      expect(action).toMatchObject({ type: "cast-spell" });
      game.dispatch(action);
      playOn(game, bot);
      return theirs.filter((id) => zone(game, id) === "graveyard").map((id) => game.state.objects[id].cardName).join();
    };
    expect(aimedWith("Sol Ring")).toBe("Colossal Skyturtle");
    expect(aimedWith("Arcane Signet")).toBe("Craw Wurm");
    // Six for four, but for creatures alone.
    expect(aimedWith("Castle Garenbrig")).toBe("Craw Wurm");
    // Swamps both, for a mana each that their own text doesn't make (rule 305.6).
    expect(aimedWith("Urborg, Tomb of Yawgmoth", "Gaea's Cradle")).toBe("Colossal Skyturtle");
  });

  it("is what floats, too: a ward {2} is within reach of two mana in the pool", () => {
    const game = emptyHanded();
    lands(game, "Swamp", 2);
    game.state.players[A].manaPool = [{ type: "C" }, { type: "C" }];
    const turtle = spawn(game, "Colossal Skyturtle", B);
    spawn(game, "Craw Wurm", B);
    toHand(game, "Fell");
    const action = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
    expect(action).toMatchObject({ type: "cast-spell", targets: [ref(turtle)] });
  });

  const payable = (...names: readonly string[]): number => {
    const game = emptyHanded();
    for (const name of names) spawn(game, name);
    return manaPayableNow(game.state, game.registry, A);
  };

  it("is what a land counts now, and none behind a land's face", () => {
    expect(payable("Gaea's Cradle", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears")).toBe(3);
    // A Mountain, its text gone (rule 305.7).
    expect(payable("Blood Moon", "Gaea's Cradle", "Grizzly Bears", "Grizzly Bears")).toBe(1);
    // Westvale Abbey, transformed.
    expect(payable("Ormendahl, Profane Prince")).toBe(0);
    // Not a creature's that came this turn (rule 302.6).
    const game = emptyHanded();
    for (const sick of [true, false]) spawn(game, "Llanowar Elves", A, { sick });
    expect(manaPayableNow(game.state, game.registry, A)).toBe(1);
  });

  it("is what an ability adds past the mana it costs, where that is there to pay", () => {
    expect(payable("Island", "Dimir Signet")).toBe(2);
    expect(payable("Dimir Signet")).toBe(0);
    // Eight green mana symbols for {2}.
    const wurms = Array<string>(4).fill("Craw Wurm");
    expect(payable("Nykthos, Shrine to Nyx", ...wurms)).toBe(1);
    expect(payable("Nykthos, Shrine to Nyx", "Forest", "Forest", ...wurms)).toBe(8);
  });

  it("pays for as many attackers behind a Ghostly Prison as it can", () => {
    const swing = (mana: readonly string[], creatures: number, tapped = false): number => {
      const game = emptyHanded({ life: 40 });
      spawn(game, "Ghostly Prison");
      for (const name of mana) spawn(game, name, B, { tapped });
      for (let i = 0; i < creatures; i += 1) spawn(game, "Hill Giant", B);
      return crackback(game.state, game.registry, A, 1).damage;
    };
    // {2} for each: four mana, and four from the Cradle.
    expect(swing(["Mountain", "Mountain", "Sol Ring"], 2, true)).toBe(6);
    expect(swing(["Gaea's Cradle"], 4)).toBe(6);
    // Three mana, but not again: it doesn't untap.
    expect(swing(["Basalt Monolith"], 1)).toBe(3);
    expect(swing(["Basalt Monolith"], 1, true)).toBe(0);
  });

  it("finds a kill it casts with Sol Ring's second", () => {
    const game = emptyHanded();
    game.state.zones.perPlayer[A].library = [];
    toLibrary(game, "Lava Axe");
    for (let i = 0; i < 19; i += 1) toLibrary(game, "Swamp");
    lands(game, "Swamp", 1);
    lands(game, "Mountain", 3);
    spawn(game, "Sol Ring");
    game.state.players[B].life = 5;
    toHand(game, "Demonic Consultation");
    playOn(game, new EvalBotController(A, game.registry));
    expect(game.state.result.winner).toBe(A);
  });

  it("is as near a six-drop with Sol Ring and three lands as with five lands", () => {
    const worth = (...mana: readonly string[]): number => {
      const game = emptyHanded();
      for (const name of mana) spawn(game, name);
      return finds(game, ["Craw Wurm"])[0]!.worth;
    };
    expect(worth("Swamp", "Swamp", "Swamp", "Sol Ring")).toBeCloseTo(worth("Swamp", "Swamp", "Swamp", "Swamp", "Swamp"));
  });
});

describe("the colours a land or a rock makes, to every reader", () => {
  it("a commander's, one chosen, and one for creature spells cast a creature after combat", () => {
    const blockers = (...mana: readonly string[]): number => {
      const { game } = table({ commanders: ["Rhonas the Indomitable"] });
      game.state.zones.perPlayer[A].hand = [];
      for (const name of mana) {
        const id = spawn(game, name);
        if (name === "Heraldic Banner") game.state.objects[id].chosenOnEnter = "G";
      }
      toHand(game, "Grizzly Bears");
      return blockersInHand(game.state, game.registry, A).length;
    };
    expect(blockers("Command Tower", "Wastes")).toBe(1);
    expect(blockers("Arcane Signet", "Wastes")).toBe(1);
    expect(blockers("Heraldic Banner", "Wastes")).toBe(1);
    expect(blockers("Ancient Ziggurat", "Wastes")).toBe(1);
    // Two of any colour, for legendary spells alone.
    expect(blockers("Great Hall of the Citadel", "Wastes")).toBe(0);
  });

  /** What Alice, blue and green with only Forests out, sends to the bottom. */
  const away = (game: Game, ...cards: readonly ObjectId[]): string[] =>
    scryAway(game.state, game.registry, A, cards, "scry").map((id) => game.state.objects[id].cardName);
  const forests = (n: number): Game => {
    const game = emptyHanded();
    game.state.players[A].commanderIdentity = ["U", "G"];
    lands(game, "Forest", n);
    return game;
  };

  it("a fetch land's are those of the lands it finds", () => {
    const flooded = forests(7);
    expect(away(flooded, toLibrary(flooded, "Forest"))).toEqual(["Forest"]);
    expect(away(flooded, toLibrary(flooded, "Misty Rainforest"))).toEqual([]);
    // In hand, it is the blue the Sphinx waits for.
    const short = forests(3);
    const sphinx = toLibrary(short, "Windreader Sphinx");
    expect(away(short, sphinx)).toEqual(["Windreader Sphinx"]);
    toHand(short, "Misty Rainforest");
    expect(away(short, sphinx)).toEqual([]);
  });

  it("none is a colour for some spells only", () => {
    const flooded = forests(7);
    expect(away(flooded, toLibrary(flooded, "Great Hall of the Citadel"))).toEqual(["Great Hall of the Citadel"]);
  });
});
