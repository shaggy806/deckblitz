/**
 * What the bots hold a card for, and when they don't: the turn's mana while a
 * spell of their own resolves (`holdsManaForMain`), a card they may play only
 * this turn (`goesWithTheTurn`), a Cyclonic Rift (`bouncesTooLittle`,
 * `bounceWaits`), Beast Within for a later opponent (`compensatesLater`), a kill
 * outside Fire Lord Azula's attack (`castPayoffNow`), and an ability that gives
 * its creature nothing it can use (`keywordsForNothing`). All from games read by
 * eye, 2026-12-22.
 */

import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { crackback } from "../bot/combat-math.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, B, C, D, lands, nextTurn, spawn, table, toExile, toGraveyard, toHand } from "./harness.js";

class Asked extends EvalBotController {
  held(state: GameState, offer: LegalAction): boolean {
    return this.holdsManaForMain(state, offer);
  }
  compensates(state: GameState, offer: LegalAction): boolean {
    return candidateActions(offer, A).some((action) => this.holdsCompensationFor(state, action));
  }
  small(state: GameState, offer: LegalAction, target: ObjectId): boolean {
    return this.removesTooLittle(state, offer, at(offer, target));
  }
  later(state: GameState, offer: LegalAction, target: ObjectId): boolean {
    return this.compensatesLater(state, at(offer, target));
  }
  waits(state: GameState, offer: LegalAction, target: ObjectId): boolean {
    return this.waitsForItsMoment(state, offer, at(offer, target));
  }
  bounces(state: GameState, offer: LegalAction): boolean {
    return this.bounceWaits(state, offer);
  }
  wasted(state: GameState, offer: LegalAction): boolean {
    return this.wastedNow(state, offer);
  }
  costsACard(state: GameState, card: ObjectId): boolean {
    return this.keepingDiscards(state, card);
  }
}

/** `offer`'s cast at `target`. */
const at = (offer: LegalAction, target: ObjectId): Action =>
  candidateActions(offer, A).find((a) => a.type === "cast-spell" && JSON.stringify(a.targets).includes(target))!;

const offerOf = (game: Game, card: ObjectId): LegalAction => {
  const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === card && o.overload !== true);
  if (offer === undefined) throw new Error("not on offer");
  return offer;
};

describe("the turn's mana, a spell of our own on the stack", () => {
  /** Whether Swords is held with `spell` of Alice's under Sauron's trigger. */
  const held = (spell: string): boolean => {
    const { game } = table({ players: 4 });
    game.state.zones.perPlayer[A].hand = [];
    for (const land of ["Plains", "Plains", "Plains", "Plains", "Forest"]) lands(game, land, 1);
    spawn(game, "Sauron, the Dark Lord", B);
    spawn(game, "Craw Wurm", C);
    const swords = toHand(game, "Swords to Plowshares");
    const card = toHand(game, spell);
    game.dispatch(candidateActions(offerOf(game, card), A)[0]!);
    expect(game.state.zones.shared.stack.length).toBe(2);
    return new Asked(A, game.registry).held(game.state, offerOf(game, swords));
  };

  it("waits while a creature of ours resolves", () => {
    expect(held("Llanowar Elves")).toBe(true);
  });

  it("but not under a sweep of ours", () => {
    expect(held("Wrath of God")).toBe(false);
  });
});

describe("a card that is ours to play this turn only", () => {
  it("isn't held for its target's own turn", () => {
    const { game } = table({ players: 4 });
    lands(game, "Island", 1);
    spawn(game, "Craw Wurm", B);
    const bot = new Asked(A, game.registry);
    const kept = toHand(game, "Pongify");
    expect(bot.compensates(game.state, offerOf(game, kept))).toBe(true);
    const exiled = toExile(game, "Pongify");
    game.state.objects[exiled].playPermission = { player: A, expiry: "end-of-turn", play: true };
    expect(bot.compensates(game.state, offerOf(game, exiled))).toBe(false);
    // Until the end of a turn to come, it keeps as a card in hand does.
    game.state.objects[exiled].playPermission = { player: A, expiry: { untilPoint: { point: "turn-ends", player: A } }, play: true };
    expect(bot.compensates(game.state, offerOf(game, exiled))).toBe(true);
  });
});

describe("a card that is ours to cast on our own turns only", () => {
  it("isn't held for someone else's: Kess's graveyard", () => {
    const { game } = table({ players: 3 });
    lands(game, "Swamp", 3);
    const wurm = spawn(game, "Craw Wurm", C);
    const bot = new Asked(A, game.registry);
    const kept = toHand(game, "Murder");
    expect(bot.waits(game.state, offerOf(game, kept), wurm)).toBe(true);
    spawn(game, "Kess, Dissident Mage");
    const dead = toGraveyard(game, "Murder");
    expect(bot.waits(game.state, offerOf(game, dead), wurm)).toBe(false);
    expect(bot.waits(game.state, offerOf(game, kept), wurm)).toBe(true);
  });
});

describe("Cyclonic Rift at a small permanent", () => {
  it("is held whatever else is on the stack, but not from something aimed at it", () => {
    const { game } = table({ players: 4 });
    lands(game, "Island", 2);
    const rift = toHand(game, "Cyclonic Rift");
    const vessel = spawn(game, "Thought Vessel", C);
    const bears = spawn(game, "Grizzly Bears", B);
    const bot = new Asked(A, game.registry);
    expect(bot.small(game.state, offerOf(game, rift), vessel)).toBe(true);
    // Bob's creature spell over it: nothing to do with the Vessel.
    nextTurn(game);
    lands(game, "Forest", 3, B);
    const wall = toHand(game, "Wall of Blossoms", B);
    game.dispatch({ type: "cast-spell", player: B, card: wall, targets: [] });
    game.dispatch({ type: "pass-priority", player: B });
    game.dispatch({ type: "pass-priority", player: C });
    for (let i = 0; i < 3 && game.state.priority.holder !== A; i += 1) game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
    expect(game.state.zones.shared.stack.length).toBe(1);
    expect(bot.small(game.state, offerOf(game, rift), vessel)).toBe(true);
    void bears;
  });
});

describe("the swing back", () => {
  it("counts no creature we goaded while it has someone else to attack", () => {
    const through = (players: 2 | 3): number => {
      const { game } = table({ players });
      const wurm = spawn(game, "Craw Wurm", B);
      game.state.objects[wurm].goadedBy = [A];
      return crackback(game.state, game.registry, A, 1).damage;
    };
    expect(through(3)).toBe(0);
    // Two players: it attacks us, there being nobody else (rule 701.15b).
    expect(through(2)).toBe(6);
  });
});

describe("an overloaded Cyclonic Rift", () => {
  /** Whether it waits, with seven Islands, in `step` of `player`'s turn. */
  const waits = (player: number, step: GameState["turn"]["step"], attackers = 0): boolean => {
    const { game } = table({ players: 3, life: 40 });
    lands(game, "Island", 7);
    const wurms = Array.from({ length: attackers }, () => spawn(game, "Craw Wurm", C));
    const rift = toHand(game, "Cyclonic Rift");
    for (let turns = 0; turns < player; turns += 1) nextTurn(game);
    for (const id of wurms) game.state.objects[id].attacking = A;
    game.state.turn.step = step;
    game.state.priority.holder = A;
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === rift && o.overload === true);
    return new Asked(A, game.registry).bounces(game.state, offer!);
  };

  it("waits for the end of the turn before ours", () => {
    expect(waits(0, "precombat-main")).toBe(true);
    expect(waits(1, "upkeep")).toBe(true);
    expect(waits(1, "end")).toBe(true);
    expect(waits(2, "end")).toBe(false);
  });

  it("or for an attack that takes a quarter of our life", () => {
    expect(waits(2, "declare-attackers", 1)).toBe(true);
    expect(waits(2, "declare-attackers", 2)).toBe(false);
  });
});

describe("Beast Within, on another player's turn", () => {
  it("is worth keeping for an opponent who plays before we do", () => {
    const { game } = table({ players: 4 });
    lands(game, "Forest", 3);
    const beast = toHand(game, "Beast Within");
    const [bobs, daves] = [spawn(game, "Rhystic Study", B), spawn(game, "Craw Wurm", D)];
    const bot = new Asked(A, game.registry);
    const later = (target: ObjectId): boolean => bot.later(game.state, offerOf(game, beast), target);
    /** The next turn's upkeep, with our priority. */
    const upkeep = (): void => {
      nextTurn(game, "upkeep");
      while (game.state.priority.holder !== A) game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
    };
    expect(later(daves)).toBe(false);
    upkeep();
    expect([later(bobs), later(daves)]).toEqual([false, true]);
    upkeep();
    // In carol's, bob's turn is past ours.
    expect([later(bobs), later(daves)]).toEqual([false, true]);
    upkeep();
    expect([later(bobs), later(daves)]).toEqual([false, false]);
  });
});

describe("a kill in hand", () => {
  it("doesn't wait out Fire Lord Azula's attack, which copies it", () => {
    const { game } = table({ players: 3 });
    lands(game, "Swamp", 3);
    const azula = spawn(game, "Fire Lord Azula");
    const wurm = spawn(game, "Craw Wurm", C);
    const murder = toHand(game, "Murder");
    const bot = new Asked(A, game.registry);
    expect(bot.waits(game.state, offerOf(game, murder), wurm)).toBe(true);
    game.state.turn.step = "declare-attackers";
    expect(bot.waits(game.state, offerOf(game, murder), wurm)).toBe(true);
    game.state.objects[azula].attacking = B;
    expect(bot.waits(game.state, offerOf(game, murder), wurm)).toBe(false);
  });
});

describe("a keyword until end of turn, for the creature itself", () => {
  const offered = (game: Game, source: ObjectId): LegalAction =>
    game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === source && o.manaAbility !== true)!;

  it("is nothing to one that can't attack, or has it", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Craw Wurm");
    const bot = new Asked(A, game.registry);
    const fresh = spawn(game, "Mothdust Changeling", A, { sick: true });
    expect(bot.wasted(game.state, offered(game, fresh))).toBe(true);
    const ready = spawn(game, "Mothdust Changeling");
    expect(bot.wasted(game.state, offered(game, ready))).toBe(false);
    game.dispatch(candidateActions(offered(game, ready), A)[0]!);
    expect(bot.wasted(game.state, offered(game, ready))).toBe(true);
  });

  it("but a sacrifice may be what the ability is for", () => {
    const { game } = table({ players: 3 });
    const yahenni = spawn(game, "Yahenni, Undying Partisan");
    for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm");
    game.state.turn.step = "declare-attackers";
    const bot = new Asked(A, game.registry);
    game.dispatch(candidateActions(offered(game, yahenni), A)[0]!);
    expect(bot.wasted(game.state, offered(game, yahenni))).toBe(false);
  });
});

describe("a creature with flash, its mana kept", () => {
  it("costs a card when the hand is over its size without it", () => {
    const held = (others: number): boolean => {
      const game = Game.create({ seed: 1, registry: table().game.registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })) });
      game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A);
      game.state.zones.perPlayer[A].hand = [];
      lands(game, "Island", 4);
      const double = toHand(game, "Stunt Double");
      for (let i = 0; i < others; i += 1) toHand(game, "Craw Wurm");
      return new Asked(A, game.registry).costsACard(game.state, double);
    };
    expect([held(6), held(7)]).toEqual([false, true]);
  });
});
