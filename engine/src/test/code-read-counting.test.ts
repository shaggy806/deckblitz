/**
 * What a read of the whole code found on 2026-12-23 in what the bots count:
 * the same number worked out in several places, one of them wrong.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { blockersInHand, combatCreatures, crackback, damageThrough, opponentsLethalAlone } from "../bot/combat-math.js";
import { manaPayableNow } from "../bot/enough-x.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { PRICED, playerFeatures, worthKeeping } from "../bot/features.js";
import { rankFinds } from "../bot/find-card.js";
import { handCardQuality, mostWorthKeepingFirst } from "../bot/hand-worth.js";
import { EvalBotController } from "../bot/index.js";
import { chooseBottomOfHand, shouldMulligan } from "../bot/mulligan.js";
import { HeuristicBotController } from "../controller.js";
import type { PlayerController } from "../controller.js";
import type { Game } from "../game.js";
import { commanderReadiness, manaSourceColors } from "../land-colors.js";
import type { ObjectId } from "../primitives.js";
import { scryAway } from "../scry-pick.js";
import type { GameState } from "../state.js";
import { A, B, cast, lands, ref, spawn, table, toGraveyard, toHand, toLibrary, zone } from "./harness.js";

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

  it("a land under Blood Moon makes a Mountain's, not its own (rule 305.7)", () => {
    expect(sources("Blood Moon", "Tropical Island", "City of Brass", "Forest")).toEqual(["R", "R", "G"]);
    // Nor a creature that has lost its abilities (613.1f).
    expect(sources("Humility", "Birds of Paradise", "Forest")).toEqual(["G"]);
  });

  it("so two Fell Mires and two Swamps have a commander of {2}{B}{B} ready", () => {
    const game = emptyHanded({ commanders: ["Sheoldred, the Apocalypse"] });
    lands(game, "Swamp", 2);
    lands(game, "Fell Mire", 2);
    expect(commanderReadiness(game.state, game.registry, A)).toBe(4);
  });
});

describe("the mana a player can pay with", () => {
  /** What Alice destroys with Fell, on two Swamps and `mana`: the bigger
   * creature has a ward {2}. */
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

  it("is both of Sol Ring's toward a ward {2}, which is paid", () => {
    // One mana, it left a ward {2} out of reach of two Swamps and a Sol Ring
    // with a two-mana spell to cast, and the lesser creature was destroyed.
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

  it("isn't what an ability can't be used for as the board stands", () => {
    // Two mana, with five lands: with three it was counted on for the ward,
    // and the spell was countered.
    expect(aimedWith("Temple of the False God")).toBe("Craw Wurm");
    expect(payable("Temple of the False God", ...Array<string>(4).fill("Wastes"))).toBe(6);
    // {G}{G}{G}{G} beside a creature of 4 power, and {G} alone.
    expect(payable("Fanatic of Rhonas", "Grizzly Bears")).toBe(1);
    expect(payable("Fanatic of Rhonas", "Craw Wurm")).toBe(4);
    // Ten, for five +1/+1 counters it hasn't got.
    expect(payable("Ramos, Dragon Engine")).toBe(0);
    // A creature that came this turn, land or not (rule 302.6).
    const game = emptyHanded();
    spawn(game, "Dryad Arbor", A, { sick: true });
    expect(manaPayableNow(game.state, game.registry, A)).toBe(0);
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
    // Three mana, for artifact spells alone.
    expect(swing(["Mishra's Workshop"], 1)).toBe(0);
  });

  it("is what an ability makes on its player's own turn, for an attack then", () => {
    const game = emptyHanded({ life: 40 });
    spawn(game, "Ghostly Prison");
    spawn(game, "Hill Giant", B);
    // Its power, only during Bob's turn: {2} for the Giant.
    game.state.objects[spawn(game, "Vivi Ornitier", B)].counters["+1/+1"] = 2;
    expect(crackback(game.state, game.registry, A, 1).damage).toBe(3);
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

describe("a spell with a land on its back is the land drop a hand needs (rule 712.12)", () => {
  const onLands = (land: string, n: number, opts: Parameters<typeof table>[0] = {}): Game => {
    const game = emptyHanded(opts);
    lands(game, land, n);
    return game;
  };

  it("so it stays on top of the library while a land would, and as a spell after", () => {
    const top = (forests: number, name: string): number => {
      const game = onLands("Forest", forests);
      game.state.players[A].commanderIdentity = ["U", "G"];
      return scryAway(game.state, game.registry, A, [toLibrary(game, name)], "scry").length;
    };
    // Seven mana on three lands was out of reach, and went to the bottom.
    expect(top(3, "Sea Gate Restoration")).toBe(0);
    expect(top(3, "Avenger of Zendikar")).toBe(1);
    expect(top(8, "Turntimber Symbiosis")).toBe(0);
    expect(top(8, "Forest")).toBe(1);
  });

  it("is worth the next land in a hand without one, and is kept for it", () => {
    const game = onLands("Island", 3);
    const worth = (id: ObjectId, n: number): number => handCardQuality(game.state, game.registry, A, id, n, 7);
    const restoration = toLibrary(game, "Sea Gate Restoration");
    expect(worth(restoration, 3)).toBe(1.25);
    toHand(game, "Island");
    expect(worth(restoration, 3)).toBe(1);

    const discarding = onLands("Island", 3);
    const hand = ["Grizzly Bears", "Sea Gate Restoration", "Hill Giant"].map((name) => toHand(discarding, name));
    const kept = mostWorthKeepingFirst(discarding.state, discarding.registry, A, hand, 3, 7, (def) => worthKeeping(discarding.registry, def, 1));
    expect(discarding.state.objects[kept[0]!].cardName).toBe("Sea Gate Restoration");
  });

  it("is never thrown away before a land that is nothing else", () => {
    const thrown = (out: number, ...names: readonly string[]): string[] => {
      const game = onLands("Swamp", out);
      const hand = names.map((name) => game.state.objects[toHand(game, name)]);
      const ids = new HeuristicBotController(A, game.registry).chooseDiscards(hand, 1, game.controllerView(A));
      return ids.map((id) => game.state.objects[id].cardName);
    };
    // With seven lands out it was the first to go, a surplus land.
    expect(thrown(7, "Fell the Profane", "Swamp", "Craw Wurm")).toEqual(["Swamp"]);
    // With two, five more are wanted: it is one of them, and the fifth Swamp isn't.
    const swamps = Array<string>(5).fill("Swamp");
    expect(thrown(2, "Malakir Rebirth", ...swamps, "Defile")).toEqual(["Swamp"]);
    expect(thrown(2, ...swamps, "Malakir Rebirth", "Defile")).toEqual(["Swamp"]);
  });

  it("is kept from the bottom before a land that makes no more colours than it", () => {
    const bottom = (count: number, ...seven: readonly string[]): string[] => {
      const game = emptyHanded();
      const hand = seven.map((name) => game.state.objects[toHand(game, name)]);
      return chooseBottomOfHand(hand, game.registry, count).map((id) => game.state.objects[id].cardName);
    };
    // Five cards on two lands: one of them is it.
    expect(
      bottom(2, "Fell the Profane", "Sephiroth, Fabled SOLDIER", "Prismatic Vista", "Pawn of Ulamog", "Swamp", "Plumb the Forbidden", "Deep Gnome Terramancer"),
    ).toEqual(["Swamp", "Sephiroth, Fabled SOLDIER"]);
    // The one land of three colours, among four such spells in a deck of five.
    expect(
      bottom(1, "Heliod, God of the Sun", "Kazandu Mammoth", "Disciple of Freyalise", "Zagoth Triome", "Hydroelectric Specimen", "Cosima, God of the Voyage", "Glasswing Grace"),
    ).not.toEqual(["Zagoth Triome"]);
    // Three lands of more colours than it: a spell, seven mana away.
    expect(
      bottom(1, "Esper Sentinel", "Sheoldred, the Apocalypse", "Mana Confluence", "Misty Rainforest", "Command Tower", "Counterspell", "Sea Gate Restoration"),
    ).toEqual(["Sea Gate Restoration"]);
  });

  it("is the land a commander waits for, unless it enters tapped", () => {
    const ready = (card: string): number => {
      const game = onLands("Swamp", 3, { commanders: ["Sheoldred, the Apocalypse"] });
      toHand(game, card);
      return commanderReadiness(game.state, game.registry, A);
    };
    expect(ready("Fell the Profane")).toBe(4);
    expect(ready("Hagra Mauling")).toBeLessThan(1);
  });

  it("is the drop a tutor needn't find another land for", () => {
    const game = onLands("Swamp", 3);
    toHand(game, "Fell the Profane");
    expect(finds(game, ["Swamp", "Bog Wraith"])[0]!.name).toBe("Bog Wraith");
  });

  it("is found for what it does as the land or as the spell, not for both", () => {
    const worths = (n: number, hand: readonly string[], theirs: readonly string[], library: readonly string[]): number[] => {
      const game = onLands("Swamp", n);
      for (const name of hand) toHand(game, name);
      for (const name of theirs) spawn(game, name, B);
      const found = finds(game, library);
      return library.map((name) => Math.round(10 * found.find((each) => each.name === name)!.worth) / 10);
    };
    const [fell, downfall] = worths(4, [], ["Craw Wurm"], ["Fell the Profane", "Hero's Downfall"]);
    // The kill with the land's five points on top put it ahead of any other.
    expect(fell).toBe(downfall);
    // A second land waits a turn behind the one in hand, whichever it is.
    const [behind, swamp] = worths(4, ["Swamp"], [], ["Fell the Profane", "Swamp"]);
    expect(behind).toBe(swamp);
    // Cast for one X after another, it was never tried as the land.
    const [awakening, drop] = worths(5, [], [], ["Agadeem's Awakening", "Swamp"]);
    expect(awakening).toBe(drop);
  });

  it("counts, played or in hand, toward the lands a land is cycled for", () => {
    class Asked extends HeuristicBotController {
      needed(state: GameState, offer: LegalAction): boolean {
        return this.cyclesNeededLand(state, offer);
      }
    }
    const needed = (out: readonly string[], hand: readonly string[]): boolean => {
      const game = emptyHanded();
      for (const name of out) spawn(game, name);
      for (const name of hand) toHand(game, name);
      const card = toHand(game, "Barren Moor");
      const offer = { kind: "cycle", card, cardName: "Barren Moor", cost: "{B}" } as LegalAction;
      return new Asked(A, game.registry).needed(game.state, offer);
    };
    const spells = Array<string>(4).fill("Fell the Profane");
    expect(needed(["Swamp", "Swamp", "Swamp"], spells.slice(1))).toBe(true);
    expect(needed(["Swamp", "Swamp", "Swamp"], spells)).toBe(false);
    expect(needed([...Array<string>(4).fill("Fell Mire"), "Swamp", "Swamp", "Swamp"], [])).toBe(false);
  });

  it("a card that only turns into a land once it is out is none", () => {
    const { game } = table();
    const seven = ["Forest", "Growing Rites of Itlimoc", "Treasure Map", "Grizzly Bears", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw"];
    const hand = seven.map((name) => game.state.objects[toHand(game, name)]);
    // One land, and it was kept as three.
    expect(shouldMulligan(hand, game.registry, 0, { openingHandSize: 7, freeFirstMulligan: true })).toBe(true);
  });
});

describe("the poison an attack gives, counted with the blocks its damage is", () => {
  /** Alice on 40 with `home` untapped and `poison` counters: whether Bob's
   * `attackers` kill her by themselves on his next turn, and the counters. */
  const swing = (attackers: readonly string[], home: readonly string[], poison = 0): { readonly kills: boolean; readonly poison: number } => {
    const { game } = table({ life: 40 });
    game.state.players[A].counters.poison = poison;
    for (const name of attackers) spawn(game, name, B);
    for (const name of home) spawn(game, name);
    const { state, registry } = game;
    return {
      kills: opponentsLethalAlone(state, registry, A).includes(B),
      poison: damageThrough(combatCreatures(state, registry, B, false), combatCreatures(state, registry, A, true)).poison ?? 0,
    };
  };
  const many = (n: number, name: string): string[] => Array<string>(n).fill(name);

  it("ten 1/1s in front of Blightsteel Colossus let one through (rule 702.19b)", () => {
    expect(swing(["Blightsteel Colossus"], many(10, "Savannah Lions"))).toEqual({ kills: false, poison: 1 });
    expect(swing(["Blightsteel Colossus"], many(1, "Savannah Lions"))).toEqual({ kills: true, poison: 10 });
  });

  it("a blocker holds back one damage of a source with deathtouch (702.2c)", () => {
    const { game } = table({ life: 40 });
    for (const name of many(10, "Typhoid Rats")) spawn(game, name);
    for (const name of many(10, "Hill Giant")) spawn(game, name, B);
    lands(game, "Forest", 4);
    cast(game, toHand(game, "Triumph of the Hordes"));
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    // Each 2/2 gets one poison past the Giant in front of it: ten.
    const attack = new HeuristicBotController(A, game.registry).declareAttackers(game.controllerView(A));
    expect(attack.length).toBe(10);
  });

  it("a toxic trampler gives all its counters or, blocked by enough, none (702.164c)", () => {
    expect(swing(["Tyrranax Rex"], many(2, "Hill Giant"), 6)).toEqual({ kills: true, poison: 4 });
    expect(swing(["Tyrranax Rex"], many(3, "Hill Giant"), 6)).toEqual({ kills: false, poison: 0 });
  });

  it("kills nobody who can't get poison counters: Solemnity, Melira", () => {
    const chorus = many(12, "Crawling Chorus");
    expect(swing(chorus, []).kills).toBe(true);
    expect(swing(chorus, ["Solemnity"]).kills).toBe(false);
    // One blocks: eleven more.
    expect(swing(chorus, ["Grizzly Bears"]).kills).toBe(true);
    expect(swing(chorus, ["Melira, Sylvok Outcast"]).kills).toBe(false);
  });
});

describe("a permanent that keeps working is worth a creature of its cost", () => {
  it("less what the engine terms score it, at the weights they score it at", () => {
    expect(PRICED).toEqual({
      draw: DEFAULT_WEIGHTS.drawEngines,
      value: DEFAULT_WEIGHTS.valueEngines,
      token: DEFAULT_WEIGHTS.tokenEngines,
      mana: DEFAULT_WEIGHTS.nonlandMana,
    });
  });

  it("so one that saves or makes mana is worth no more than another", () => {
    /** The points `name` has past a bare permanent of its cost. */
    const past = (name: string): number => {
      const game = emptyHanded();
      const read = (): number => {
        const f = playerFeatures(game.state, game.registry, A, true, DEFAULT_WEIGHTS.landCap);
        return f.standingEffects * DEFAULT_WEIGHTS.standingEffects + f.nonlandMana * DEFAULT_WEIGHTS.nonlandMana;
      };
      const before = read();
      spawn(game, name);
      return read() - before;
    };
    // Its mana value and a point and a half, as Parallel Lives, whose doubling
    // no engine term scores.
    expect(past("Parallel Lives")).toBe(5.5);
    expect(past("Urza's Incubator")).toBe(4.5);
    expect(past("Jet Medallion")).toBe(3.5);
    expect(past("Thought Vessel")).toBe(3.5);
  });
});

describe("v2's land search tells two lands of one name apart by where they lie", () => {
  /** The land v2 plays, one a turn. */
  const plays = (game: Game): ObjectId | string => {
    game.state.rules = { ...game.state.rules, maxLandsPerTurn: 1 };
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    return action.type === "play-land" ? action.card : action.type;
  };

  it("a Forest exiled until end of turn goes down before the one in hand", () => {
    const game = emptyHanded();
    lands(game, "Mountain", 3);
    for (const name of ["Craw Wurm", "Craw Wurm", "Forest"]) toLibrary(game, name);
    cast(game, toHand(game, "Act on Impulse"));
    toHand(game, "Forest");
    const exiled = game.state.zones.shared.exile.find((id) => game.state.objects[id].cardName === "Forest");
    expect(plays(game)).toBe(exiled);
  });

  it("and one in the graveyard under Crucible of Worlds", () => {
    const game = emptyHanded();
    spawn(game, "Crucible of Worlds");
    toHand(game, "Forest");
    const dead = toGraveyard(game, "Forest");
    expect(plays(game)).toBe(dead);
  });
});
