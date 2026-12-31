/**
 * The X values worth a rollout (`bot/relevant-x.ts`): where the target dies,
 * where the cheap payment runs out, and the largest only where each X brings
 * something of its own. Chatterfang's bot tried its largest X alone, and gave
 * up four Squirrels and Chatterfang himself for a 2/3 (the top commanders'
 * average decks, 2026-12-16).
 */

import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { leastX, relevantXs, relevantXsOn } from "../bot/relevant-x.js";
import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, enter, lands, spawn, table, toHand } from "./harness.js";

type Ability = Extract<LegalAction, { kind: "activate-ability" }>;
type Cast = Extract<LegalAction, { kind: "cast-spell" }>;

/** What `source` may activate that takes an X. */
function offerOf(game: Game, source: ObjectId): Ability {
  invalidateComputedCache();
  const offer = game.legalActions(A).find((l): l is Ability => l.kind === "activate-ability" && l.source === source && l.xCost !== undefined);
  if (offer === undefined) throw new Error("no ability with X on offer");
  return offer;
}

const at = (id: ObjectId) => [{ kind: "object" as const, object: id }];

/** Chatterfang with `tokens` Squirrels and a Swamp. */
function squirrels(tokens: number): { game: Game; chatterfang: ObjectId } {
  const { game } = table();
  lands(game, "Swamp", 1);
  const chatterfang = enter(game, "Chatterfang, Squirrel General");
  for (let i = 0; i < tokens; i += 1) {
    const id = spawn(game, "Squirrel Token", A);
    game.state.objects[id].isToken = true;
  }
  return { game, chatterfang };
}

describe("the least X that does it", () => {
  it("is found by halving the range", () => {
    let asked = 0;
    const found = leastX(1, 100, (x) => {
      asked += 1;
      return x >= 37;
    });
    expect(found).toBe(37);
    expect(asked).toBeLessThanOrEqual(8);
  });

  it("is none where the largest doesn't", () => {
    let asked = 0;
    expect(leastX(1, 100, () => (asked += 1) < 0)).toBeUndefined();
    expect(asked).toBe(1);
  });
});

describe("X paid in creatures", () => {
  it("is just what kills the target", () => {
    const { game, chatterfang } = squirrels(4);
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", B);
    const offer = offerOf(game, chatterfang);
    expect(offer.xCost?.maxX).toBe(5);
    expect(relevantXs(game.state, game.registry, A, offer, at(bears))).toEqual([2]);
    expect(relevantXs(game.state, game.registry, A, offer, at(giant))).toEqual([3]);
  });

  it("counts the damage already on it", () => {
    const { game, chatterfang } = squirrels(4);
    const giant = spawn(game, "Hill Giant", B);
    game.state.objects[giant].damageMarked = 2;
    expect(relevantXs(game.state, game.registry, A, offerOf(game, chatterfang), at(giant))).toEqual([1]);
  });

  it("is none at a target no X kills, nor at our own", () => {
    const { game, chatterfang } = squirrels(4);
    const wurm = spawn(game, "Craw Wurm", B);
    const bears = spawn(game, "Grizzly Bears", A);
    const { state, registry } = game;
    const offer = offerOf(game, chatterfang);
    // A 6/4 dies to four; a 7/7 to nothing here.
    expect(relevantXs(state, registry, A, offer, at(wurm))).toEqual([4]);
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    expect(relevantXs(state, registry, A, offerOf(game, chatterfang), at(dreadmaw))).toEqual([]);
    expect(relevantXs(state, registry, A, offer, at(bears))).toEqual([]);
  });

  it("adds every token, and all of them, where deaths are paid for", () => {
    const { game, chatterfang } = squirrels(4);
    spawn(game, "Blood Artist", A);
    const bears = spawn(game, "Grizzly Bears", B);
    expect(relevantXs(game.state, game.registry, A, offerOf(game, chatterfang), at(bears))).toEqual([2, 4, 5]);
    // Once, whatever else it might be aimed at: what the deaths bring is the same.
    const giant = spawn(game, "Hill Giant", B);
    const xsFor = relevantXsOn(game.state, game.registry, A);
    const offer = offerOf(game, chatterfang);
    expect(xsFor(offer, at(bears))).toEqual([2, 4, 5]);
    expect(xsFor(offer, at(giant))).toEqual([3]);
  });

  it("gives the search one candidate a target worth one, not one for each X", () => {
    const { game, chatterfang } = squirrels(4);
    for (const name of ["Grizzly Bears", "Hill Giant", "Colossal Dreadmaw"]) spawn(game, name, B);
    const offer = offerOf(game, chatterfang);
    const xs = candidateActions(offer, A, relevantXsOn(game.state, game.registry, A)).map((a) =>
      a.type === "activate-ability" ? a.xValue : undefined,
    );
    expect([...xs].sort()).toEqual([2, 3]);
  });

  it("keeps Chatterfang and the Squirrels a kill doesn't need", () => {
    const { game, chatterfang } = squirrels(4);
    spawn(game, "Blood Artist", A);
    spawn(game, "Prodigal Sorcerer", B);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    if (action.type === "activate-ability" && action.source === chatterfang) expect(action.xValue).toBeLessThan(5);
    game.dispatch(action);
    expect(game.state.objects[chatterfang].zone).toBe("battlefield");
  });
});

describe("X paid in the source's own counters", () => {
  it("is what kills, not every counter it has", () => {
    const { game } = table();
    lands(game, "Swamp", 3);
    const sadist = enter(game, "Cruel Sadist");
    game.state.objects[sadist].counters["+1/+1"] = 6;
    const bears = spawn(game, "Grizzly Bears", B);
    expect(relevantXs(game.state, game.registry, A, offerOf(game, sadist), at(bears))).toEqual([2]);
  });

  it("leaves it alive where each point counts", () => {
    const { game } = table();
    lands(game, "Plains", 6);
    const sentry = enter(game, "Chamber Sentry");
    game.state.objects[sentry].counters["+1/+1"] = 4;
    invalidateComputedCache();
    // A 0/0 with four counters: three points leave a 1/1.
    expect(relevantXs(game.state, game.registry, A, offerOf(game, sentry), [{ kind: "player", player: B }])).toEqual([3, 4]);
    game.state.players[B].life = 4;
    expect(relevantXs(game.state, game.registry, A, offerOf(game, sentry), [{ kind: "player", player: B }])).toEqual([4, 3]);
  });
});

describe("X paid in loyalty", () => {
  it("is what kills the creature", () => {
    const { game } = table();
    const chandra = enter(game, "Chandra Nalaar");
    const giant = spawn(game, "Hill Giant", B);
    const offer = offerOf(game, chandra);
    expect(offer.xCost?.maxX).toBe(6);
    expect(relevantXs(game.state, game.registry, A, offer, at(giant))).toEqual([3]);
  });
});

describe("X on every creature", () => {
  it("is where one more of theirs dies, best first", () => {
    const { game } = table();
    lands(game, "Mountain", 8);
    const card = toHand(game, "Earthquake");
    for (const name of ["Grizzly Bears", "Grizzly Bears", "Hill Giant"]) spawn(game, name, B);
    // Ours: a 4/4 that X = 3 leaves standing, and X = 7 doesn't.
    spawn(game, "Rumbling Baloth", A);
    const offer = game.legalActions(A).find((l): l is Cast => l.kind === "cast-spell" && l.card === card);
    if (offer === undefined) throw new Error("Earthquake isn't castable");
    expect(offer.xCost?.maxX).toBe(7);
    const xs = relevantXs(game.state, game.registry, A, offer, []);
    expect(xs?.[0]).toBe(3);
    expect(xs).toContain(2);
    expect(xs).toContain(7);
    expect(xs?.length).toBeLessThanOrEqual(4);
  });
});

describe("X cards drawn", () => {
  /** Alice with mana for X = 5 (2⁵ = 32 cards) and libraries of these sizes. */
  function mathemagics(mine: number, theirs: number, islands = 12): { game: Game; offer: Cast } {
    const { game } = table();
    lands(game, "Island", islands);
    const card = toHand(game, "Mathemagics");
    const { perPlayer } = game.state.zones;
    perPlayer[A].hand = [card];
    for (let i = 0; i < 80; i += 1) for (const p of [A, B]) game.debugSpawn("Wastes", p, "library");
    perPlayer[A].library = perPlayer[A].library.slice(0, mine);
    perPlayer[B].library = perPlayer[B].library.slice(0, theirs);
    const offer = game.legalActions(A).find((l): l is Cast => l.kind === "cast-spell" && l.card === card);
    if (offer === undefined) throw new Error("Mathemagics isn't castable");
    return { game, offer };
  }
  const player = (p: typeof A) => [{ kind: "player" as const, player: p }];

  it("are just enough to empty an opponent's library", () => {
    const { game, offer } = mathemagics(60, 14);
    expect(offer.xCost?.maxX).toBe(5);
    // Fourteen cards: 2³ is 8, 2⁴ is 16.
    expect(relevantXs(game.state, game.registry, A, offer, player(B))).toEqual([4]);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    game.dispatch(action);
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "pass-priority", player: B });
    expect(game.state.players[B].hasLost).toBe(true);
  });

  it("leave our own library a card to draw", () => {
    const { game, offer } = mathemagics(30, 60);
    // Thirty-two would lose us the game; that X is still played out, as a
    // Laboratory Maniac would win by it.
    expect(relevantXs(game.state, game.registry, A, offer, player(A))).toEqual([4, 5]);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(action.type === "cast-spell" ? [action.xValue, action.targets] : action.type).toEqual([4, player(A)]);
  });

  it("are the offer's own X where no library runs out", () => {
    const { game, offer } = mathemagics(60, 60);
    expect(relevantXs(game.state, game.registry, A, offer, player(A))).toBeUndefined();
    expect(relevantXs(game.state, game.registry, A, offer, player(B))).toBeUndefined();
  });
});

describe("what this has nothing to say about", () => {
  it("leaves X paid in mana at one target as it was", () => {
    const { game } = table();
    lands(game, "Mountain", 8);
    const card = toHand(game, "Blaze");
    const bears = spawn(game, "Grizzly Bears", B);
    const offer = game.legalActions(A).find((l): l is Cast => l.kind === "cast-spell" && l.card === card);
    if (offer === undefined) throw new Error("Blaze isn't castable");
    expect(relevantXs(game.state, game.registry, A, offer, at(bears))).toBeUndefined();
  });
});

describe("a spell's sacrifice of any number of creatures (Plumb the Forbidden)", () => {
  /** Alice with Koma, a Hill Giant and `tokens` Saprolings, Plumb in hand and the mana for it. */
  const board = (tokens: number) => {
    const { game } = table();
    lands(game, "Swamp", 2);
    for (const name of ["Koma, Cosmos Serpent", "Hill Giant"]) spawn(game, name);
    for (let i = 0; i < tokens; i += 1) game.state.objects[spawn(game, "Saproling Token", A)].isToken = true;
    const plumb = toHand(game, "Plumb the Forbidden");
    invalidateComputedCache();
    const offer = game.legalActions(A).find((l): l is Cast => l.kind === "cast-spell" && l.card === plumb);
    if (offer === undefined) throw new Error("Plumb the Forbidden isn't offered");
    return { game, offer };
  };

  it("is tried with none, with the tokens and with all", () => {
    const { game, offer } = board(3);
    expect(relevantXs(game.state, game.registry, A, offer, [])).toEqual([0, 1, 3, 5]);
  });

  it("takes the quick bot's tokens and never a card worth having", () => {
    class Quick extends HeuristicBotController {
      castOf = (offer: Cast) => this.toCastSpell(this.board, offer);
      board = undefined as unknown as Game["state"];
    }
    for (const [tokens, spare] of [[3, 3], [0, 0]] as const) {
      const { game, offer } = board(tokens);
      const bot = new Quick(A, game.registry);
      bot.board = game.state;
      expect(bot.castOf(offer)).toMatchObject({ type: "cast-spell", xValue: spare });
    }
  });

  it("isn't cast by the quick bot for a creature worth having where that is all it does", () => {
    class Quick extends HeuristicBotController {
      castOf = (state: Game["state"], offer: Cast) => this.toCastSpell(state, offer);
    }
    const { game } = table();
    lands(game, "Mountain", 1);
    lands(game, "Swamp", 6);
    spawn(game, "Craw Wurm");
    spawn(game, "Serra Angel", B);
    for (const name of ["Devastating Summons", "Vicious Betrayal"]) {
      const card = toHand(game, name);
      invalidateComputedCache();
      const offer = game.legalActions(A).find((l): l is Cast => l.kind === "cast-spell" && l.card === card);
      if (offer === undefined) throw new Error(`${name} isn't offered`);
      expect(new Quick(A, game.registry).castOf(game.state, offer).type).toBe("pass-priority");
    }
  });
});
