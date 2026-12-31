/**
 * The evaluation's feature vector — specifically the two nonlinear terms.
 *
 * `bot:audit`'s curve checks are the reason these exist: linear `life` scores
 * losing five at 8 and at 40 identically (ratio 1.00), and linear `library`
 * scores milling ten off a 12-card library the same as off a 52-card one. No
 * weight fixes either, so the bend has to be a feature.
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_WEIGHTS, FEATURE_KEYS, evaluateState, playerFeatures } from "../bot/index.js";
import { countedHand, lifeCost } from "../bot/features.js";
import { withLandsInPlay } from "../bot/lands-back.js";
import { COMMANDER_RULES, Game } from "../index.js";
import { SAMPLE_DECKS } from "../sample-decks.js";
import { asPlayerId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");

const newGame = (): Game =>
  Game.create({
    seed: 11,
    rules: COMMANDER_RULES,
    decks: [
      { player: A, cards: SAMPLE_DECKS[0].cards, commanders: SAMPLE_DECKS[0].commanders },
      { player: B, cards: SAMPLE_DECKS[1].cards, commanders: SAMPLE_DECKS[1].commanders },
    ],
  });

describe("the nonlinear life and library terms", () => {
  it("is zero at a healthy life total and grows as the total falls", () => {
    const game = newGame();
    const at = (life: number): number => {
      game.state.players[A].life = life;
      return playerFeatures(game.state, game.registry, A, true, DEFAULT_WEIGHTS.landCap).lifeDanger;
    };
    expect(at(40)).toBe(0);
    expect(at(15)).toBe(0);
    expect(at(8)).toBe(7);
    expect(at(1)).toBe(14);
  });

  it("makes losing life near death worse than losing the same life at full", () => {
    const game = newGame();
    // The audit's own check, as a test: with the term switched on, the two
    // situations the linear model called identical must now differ.
    const weights = { ...DEFAULT_WEIGHTS, lifeDanger: 1 };
    const scoreAt = (life: number): number => {
      game.state.players[A].life = life;
      return evaluateState(game.state, game.registry, A, weights);
    };
    const highCost = scoreAt(40) - scoreAt(35);
    const lowCost = scoreAt(8) - scoreAt(3);
    expect(lowCost).toBeGreaterThan(highCost);
  });

  it("prices a thin library and a full one differently", () => {
    const game = newGame();
    const weights = { ...DEFAULT_WEIGHTS, libraryDanger: 1 };
    const scoreWith = (cards: number): number => {
      const library = game.state.zones.perPlayer[A].library;
      library.length = cards;
      return evaluateState(game.state, game.registry, A, weights);
    };
    const deepCost = scoreWith(52) - scoreWith(42);
    const thinCost = scoreWith(12) - scoreWith(2);
    expect(thinCost).toBeGreaterThan(deepCost);
  });

  it("costs a card in hand more than the draw that took the library below fifteen", () => {
    // `libraryDanger` shipped on 2026-11-14 (`lifeDanger` on 2026-09-26, with
    // `life` halved beside it): a bot drew every card it was offered and lost
    // to its own draw step. It has to outweigh `hand`, or a draw is a gain
    // down to the last card.
    expect(DEFAULT_WEIGHTS.libraryDanger).toBeGreaterThan(DEFAULT_WEIGHTS.hand);
    const game = newGame();
    const scoreWith = (cards: number): number => {
      game.state.zones.perPlayer[A].library.length = cards;
      return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
    };
    // A card off a library of 10 costs the term's weight and a library
    // card's own; off a library of 30, only the latter.
    expect(scoreWith(10) - scoreWith(9)).toBeCloseTo(DEFAULT_WEIGHTS.libraryDanger + DEFAULT_WEIGHTS.library, 6);
    expect(scoreWith(30) - scoreWith(29)).toBeCloseTo(DEFAULT_WEIGHTS.library, 6);
  });

  it("prices life at a fifth of a point above 30, half to 15 and a point and a half below", () => {
    const game = newGame();
    const scoreAt = (life: number): number => {
      game.state.players[A].life = life;
      return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
    };
    // Two life at 40 is a fifth of a card (`hand` is 2, `lifeSurplus` takes
    // back 0.3 a point above 30); at 20 half a card; at 10 a card and a half.
    expect(scoreAt(40) - scoreAt(38)).toBeCloseTo(0.4, 9);
    expect(scoreAt(20) - scoreAt(18)).toBeCloseTo(1, 9);
    expect(scoreAt(10) - scoreAt(8)).toBeCloseTo(3, 9);
  });

  it("keeps both terms among the features the score adds up", () => {
    // `scoreFeatures` goes by this list, so a term missing from it counts for
    // nothing whatever its weight.
    expect(FEATURE_KEYS).toContain("lifeDanger");
    expect(FEATURE_KEYS).toContain("libraryDanger");
  });
});

describe("a hand by the turns left to play it (`countedHand`)", () => {
  it("is every card while there is a library, however many", () => {
    expect(countedHand(7, 60, 4)).toBe(7);
    expect(countedHand(20, 36, 5)).toBe(20);
    // Seven cards and three draws to go, on seven lands: thirteen could be played.
    expect(countedHand(7, 3, 7)).toBe(7);
  });

  it("is little more than two turns' plays with one card left to draw", () => {
    // Thirteen lands: a land and a spell for each three of them, twice.
    const all = countedHand(91, 1, 13);
    expect(all).toBeGreaterThan(10);
    expect(all).toBeLessThan(20);
    expect(countedHand(92, 1, 13)).toBeGreaterThan(all);
  });

  it("leaves an empty library to the reading of the next draw", () => {
    expect(countedHand(9, 0, 3)).toBe(9);
  });
});

describe("lifeCost", () => {
  it("prices losing life exactly as the evaluation does, bend included", () => {
    const game = newGame();
    const scoreAt = (life: number): number => {
      game.state.players[A].life = life;
      return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
    };
    for (const [life, damage] of [
      [40, 4],
      [32, 4],
      [17, 4],
      [10, 4],
    ]) {
      expect(lifeCost(life, damage, DEFAULT_WEIGHTS)).toBeCloseTo(scoreAt(life) - scoreAt(life - damage));
    }
    // Below 15 the same four points cost three times what they do between 15
    // and 30, and that seven and a half times what they do above 30.
    expect(lifeCost(10, 4, DEFAULT_WEIGHTS)).toBeCloseTo(3 * lifeCost(24, 4, DEFAULT_WEIGHTS));
    expect(lifeCost(24, 4, DEFAULT_WEIGHTS)).toBeCloseTo(2.5 * lifeCost(40, 4, DEFAULT_WEIGHTS));
  });
});

describe("counters nobody wants", () => {
  // The bot audit's Q5: every counter kind not listed scored 0.5 for its
  // controller, stun and age among them.
  const board = (): { game: Game; mine: ReturnType<Game["debugSpawn"]>; theirs: ReturnType<Game["debugSpawn"]> } => {
    const game = newGame();
    const mine = game.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
    const theirs = game.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
    return { game, mine, theirs };
  };
  const value = (game: Game): number => evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);

  it("does not lower our score for a stun counter on an opponent's creature", () => {
    const { game, theirs } = board();
    const before = value(game);
    game.state.objects[theirs].counters = { stun: 2 };
    expect(value(game)).toBeGreaterThanOrEqual(before);
  });

  it("does not raise our score for stun or age counters on our own", () => {
    const { game, mine } = board();
    const before = value(game);
    for (const kind of ["stun", "age", "blight", "flood"]) {
      game.state.objects[mine].counters = { [kind]: 3 };
      expect(value(game), kind).toBeLessThanOrEqual(before);
    }
  });

  it("still counts a charge counter", () => {
    const { game, mine } = board();
    const before = value(game);
    game.state.objects[mine].counters = { charge: 3 };
    expect(value(game)).toBeGreaterThan(before);
  });
});

describe("a standing trigger that wins the game (`winAhead`)", () => {
  const near = (game: Game, player = A): number => playerFeatures(game.state, game.registry, player, player === A, 8).winAhead;
  const withCard = (name: string, life: number, player = A): Game => {
    const game = newGame();
    game.state.players[player].life = life;
    game.debugSpawn(name, player, "battlefield", { summoningSick: false });
    return game;
  };

  it("is 1 once the condition holds, and nothing without the card", () => {
    expect(near(newGame())).toBe(0);
    expect(near(withCard("Test of Endurance", 50))).toBe(1);
    expect(near(withCard("Test of Endurance", 133))).toBe(1);
    // Commander's starting life is Felidar Sovereign's own.
    expect(near(withCard("Felidar Sovereign", 40))).toBe(1);
  });

  it("counts a life total short of the one asked by how far past half way it is", () => {
    expect(near(withCard("Test of Endurance", 25))).toBe(0);
    expect(near(withCard("Test of Endurance", 40))).toBeCloseTo(0.36);
    expect(near(withCard("Test of Endurance", 45))).toBeCloseTo(0.64);
  });

  it("counts permanents, counters and a graveyard the same way", () => {
    const riches = withCard("Revel in Riches", 40);
    expect(near(riches)).toBe(0);
    for (let i = 0; i < 8; i += 1) riches.debugSpawn("Treasure Token", A, "battlefield");
    expect(near(riches)).toBeCloseTo(0.36);
    for (let i = 0; i < 2; i += 1) riches.debugSpawn("Treasure Token", A, "battlefield");
    expect(near(riches)).toBe(1);

    const ascendancy = withCard("Simic Ascendancy", 40);
    const on = ascendancy.state.zones.shared.battlefield.find((id) => ascendancy.state.objects[id]?.cardName === "Simic Ascendancy")!;
    ascendancy.state.objects[on]!.counters = { growth: 18 };
    expect(near(ascendancy)).toBeCloseTo(0.64);

    const combat = withCard("Mortal Combat", 40);
    for (let i = 0; i < 16; i += 1) combat.debugSpawn("Grizzly Bears", A, "graveyard");
    expect(near(combat)).toBeCloseTo(0.36);
  });

  it("is 0 for a condition of another kind until it holds", () => {
    expect(near(withCard("Barren Glory", 40))).toBe(0);
  });

  it("is read for an opponent too, and is nothing to a player who can't win", () => {
    const game = withCard("Test of Endurance", 60, B);
    expect(near(game, B)).toBe(1);
    const before = evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
    // Platinum Angel: "You can't lose the game and your opponents can't win the game."
    game.debugSpawn("Platinum Angel", A, "battlefield", { summoningSick: false });
    expect(near(game, B)).toBe(0);
    expect(evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS)).toBeGreaterThan(before + DEFAULT_WEIGHTS.winAhead / 2);
  });
});

describe("another turn (`extraTurns`)", () => {
  const turns = (game: Game, player = A): number => playerFeatures(game.state, game.registry, player, player === A, 8).extraTurns;

  it("is worth a card, the mana again and an attack, for whoever it is coming to", () => {
    const game = newGame();
    game.state.zones.shared.battlefield = [];
    expect(turns(game)).toBe(0);
    game.state.extraTurns = [A];
    const bare = turns(game);
    expect(bare).toBeGreaterThan(0);
    for (let i = 0; i < 6; i += 1) game.debugSpawn("Island", A, "battlefield");
    const withLands = turns(game);
    expect(withLands).toBeGreaterThan(bare);
    game.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
    expect(turns(game)).toBeGreaterThan(withLands);
    expect(turns(game, B)).toBe(0);
    game.state.extraTurns = [B, B];
    expect(turns(game)).toBe(0);
    expect(turns(game, B)).toBeGreaterThan(0);
  });

  it("counts the one that has just begun, and not the turn after it has", () => {
    const game = newGame();
    const active = game.state.turnOrder[game.state.turn.activePlayerIndex];
    game.state.turn.isExtra = true;
    game.state.turn.step = "untap";
    expect(turns(game, active)).toBeGreaterThan(0);
    game.state.turn.step = "precombat-main";
    expect(turns(game, active)).toBe(0);
  });

  it("is a cost to a player who must skip one", () => {
    const game = newGame();
    game.state.players[A].turnsToSkip = 1;
    expect(turns(game)).toBeLessThan(0);
  });
});

describe("cards as good as in hand (`cardsInReach`)", () => {
  const reach = (game: Game, player = A): number => playerFeatures(game.state, game.registry, player, player === A, 8).cardsInReach;
  const exiled = (game: Game, name: string): ReturnType<Game["debugSpawn"]> => game.debugSpawn(name, A, "exile");

  it("counts a card exiled for us to play, less for one that ends with the turn", () => {
    const game = newGame();
    const id = exiled(game, "Sol Ring");
    expect(reach(game)).toBe(0);
    game.state.objects[id].playPermission = { player: A, expiry: "permanent", play: true };
    const kept = reach(game);
    expect(kept).toBeGreaterThan(0.8);
    expect(reach(game, B)).toBe(0);
    game.state.objects[id].playPermission = { player: A, expiry: { untilPoint: { point: "turn-ends", player: A } }, play: true };
    const limited = reach(game);
    expect(limited).toBeLessThan(kept);
    game.state.objects[id].playPermission = { player: A, expiry: "end-of-turn", play: true };
    expect(reach(game)).toBeLessThan(limited);
  });

  it("counts five to play by next turn as less than five cards", () => {
    const game = newGame();
    for (let i = 0; i < 5; i += 1) {
      const id = exiled(game, "Sol Ring");
      game.state.objects[id].playPermission = { player: A, expiry: { untilPoint: { point: "turn-ends", player: A } }, play: true };
    }
    expect(reach(game)).toBeGreaterThan(2);
    expect(reach(game)).toBeLessThan(3);
  });

  it("counts a foretold card, a plotted one and a creature on its adventure, to their owner", () => {
    for (const mark of [{ foretold: true }, { plottedOnTurn: 1 }, { onAdventure: true }]) {
      const game = newGame();
      Object.assign(game.state.objects[exiled(game, "Sol Ring")], mark);
      expect(reach(game)).toBeGreaterThan(0.9);
      expect(reach(game, B)).toBe(0);
    }
  });
});

describe("our lands a line returns to hand (`landsReturned`)", () => {
  /** What Alice's line reads when it returns `back` of her `inPlay` Islands,
   * with `inHand` more in hand, `drawn` of them drawn on the way. */
  const read = (inPlay: number, inHand: number, back: number, drawn = 0): number => {
    const game = newGame();
    for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
    const board = Array.from({ length: inPlay }, () => game.debugSpawn("Island", A, "battlefield"));
    for (let i = 0; i < inHand - drawn; i++) game.debugSpawn("Island", A, "hand");
    return withLandsInPlay(game.state, game.registry, A, () => {
      for (const id of board.slice(0, back)) game.debugMove(id, "hand");
      for (let i = 0; i < drawn; i++) game.debugSpawn("Island", A, "hand");
      return playerFeatures(game.state, game.registry, A, true, 8).landsReturned;
    });
  };

  it("counts each but the one played next, while the board wants lands", () => {
    expect(read(6, 2, 3)).toBe(3);
    expect(read(6, 0, 3)).toBe(2);
    expect(read(6, 0, 1)).toBe(0);
    // At the cap a land in hand is already a surplus card (`handQuality`).
    expect(read(12, 2, 3)).toBe(0);
  });

  it("counts no land that was drawn or already there", () => {
    // Every land in hand counted once, and a line that drew cards lost to
    // passing when they were lands: a free Ancestral Vision was declined.
    expect(read(3, 4, 0)).toBe(0);
    expect(read(3, 4, 0, 3)).toBe(0);
    expect(read(6, 4, 1, 3)).toBe(1);
  });

  it("is nothing outside a decision, and takes off less than a card is worth", () => {
    const game = newGame();
    const land = game.debugSpawn("Island", A, "battlefield");
    game.debugMove(land, "hand");
    game.debugSpawn("Island", A, "hand");
    expect(playerFeatures(game.state, game.registry, A, true, 8).landsReturned).toBe(0);
    expect(DEFAULT_WEIGHTS.landsReturned).toBeLessThan(0);
    expect(DEFAULT_WEIGHTS.landsReturned).toBeGreaterThan(-DEFAULT_WEIGHTS.hand);
  });
});

describe("the last points of life (`lifeBrink`)", () => {
  it("counts each point below 6, for every player, and is off by default", () => {
    const game = newGame();
    const brink = (player = A): number => playerFeatures(game.state, game.registry, player, player === A, 8).lifeBrink;
    expect(brink()).toBe(0);
    game.state.players[A]!.life = 6;
    expect(brink()).toBe(0);
    game.state.players[A]!.life = 2;
    expect(brink()).toBe(4);
    expect(brink(B)).toBe(0);
    game.state.players[B]!.life = 1;
    expect(brink(B)).toBe(5);
    expect(DEFAULT_WEIGHTS.lifeBrink).toBe(0);
  });
});
