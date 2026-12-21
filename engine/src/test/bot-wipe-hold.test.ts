/**
 * A board wipe of every player's creatures is kept until the table has put
 * more into the board (`holdsWipeForMore`): cast when what it takes has the
 * power of a quarter of our life against one opponent (half in a game of
 * four), when it spares more of our board than it takes, or when it clears
 * the way to a kill this turn (`wipeClearsTheWay`).
 * A one-sided wipe, and one that makes creatures as well, are left to the
 * search. The user, 2026-12-20: "people usually use wipes when they are very
 * behind on board or need a clear board to start their win"
 * (`bot:probe -- wipe-timing`).
 */
import { describe, expect, it } from "vitest";
import type { LegalAction } from "../actions.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

class Asked extends HeuristicBotController {
  holds(state: GameState, offer: LegalAction, x?: number): boolean {
    return this.holdsWipeForMore(state, offer, x);
  }
  answers(state: GameState, offer: LegalAction): boolean {
    return this.answersTheirAttack(state, offer);
  }
  clears(state: GameState, offer: LegalAction): PlayerId | null {
    return this.wipeClearsTheWay(state, offer);
  }
}

/** Alice's offer to cast `name`. */
const offerOf = (game: Game, name: string): LegalAction => {
  const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.cardName === name);
  expect(offer, name).toBeDefined();
  return offer!;
};

describe("a board wipe held for more", () => {
  it("waits over three Bears, and goes over four Craw Wurms", () => {
    const { game } = table({ life: 40 });
    lands(game, "Plains", 4);
    for (let i = 0; i < 3; i++) spawn(game, "Grizzly Bears", B);
    toHand(game, "Wrath of God");
    const asked = new Asked(A, game.registry);
    expect(asked.holds(game.state, offerOf(game, "Wrath of God"))).toBe(true);
    // 24 power more, 30 in all: past a quarter of her 40 life.
    for (let i = 0; i < 4; i++) spawn(game, "Craw Wurm", B);
    expect(asked.holds(game.state, offerOf(game, "Wrath of God"))).toBe(false);
  });

  it("waits longer at a table of four, where their creatures have others to attack", () => {
    const { game } = table({ players: 4, life: 40 });
    lands(game, "Plains", 4);
    // 12 power: past a quarter of her life, short of half.
    for (let i = 0; i < 2; i++) spawn(game, "Craw Wurm", B);
    toHand(game, "Wrath of God");
    expect(new Asked(A, game.registry).holds(game.state, offerOf(game, "Wrath of God"))).toBe(true);
  });

  it("goes sooner the less life she has", () => {
    const { game } = table({ life: 10 });
    lands(game, "Plains", 4);
    for (let i = 0; i < 3; i++) spawn(game, "Grizzly Bears", B);
    toHand(game, "Wrath of God");
    expect(new Asked(A, game.registry).holds(game.state, offerOf(game, "Wrath of God"))).toBe(false);
  });

  it("reads Toxic Deluge by the X it names", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 4);
    for (let i = 0; i < 4; i++) spawn(game, "Craw Wurm", B);
    for (let i = 0; i < 4; i++) spawn(game, "Grizzly Bears", B);
    toHand(game, "Toxic Deluge");
    const asked = new Asked(A, game.registry);
    // X=2 takes the Bears alone, 8 power; X=4 the Wurms too, 32.
    expect(asked.holds(game.state, offerOf(game, "Toxic Deluge"), 2)).toBe(true);
    expect(asked.holds(game.state, offerOf(game, "Toxic Deluge"), 4)).toBe(false);
  });

  it("goes when it spares more of her board than it takes", () => {
    const { game } = table({ life: 40 });
    lands(game, "Mountain", 4);
    spawn(game, "Craw Wurm", A);
    spawn(game, "Grizzly Bears", B);
    spawn(game, "Grizzly Bears", B);
    toHand(game, "Anger of the Gods");
    const asked = new Asked(A, game.registry);
    // Three damage to each: her 6/4 lives, their Bears don't.
    expect(asked.holds(game.state, offerOf(game, "Anger of the Gods"))).toBe(false);
    // Two Hill Giants of hers die beside it: 6 power lost, 6 spared.
    spawn(game, "Hill Giant", A);
    spawn(game, "Hill Giant", A);
    expect(asked.holds(game.state, offerOf(game, "Anger of the Gods"))).toBe(false);
    // A third: more lost than spared, so it is a wipe of both sides again.
    spawn(game, "Hill Giant", A);
    expect(asked.holds(game.state, offerOf(game, "Anger of the Gods"))).toBe(true);
  });

  it("reads a wipe that spares a chosen type as sparing the type she would name", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 7);
    for (let i = 0; i < 3; i++) spawn(game, "Grizzly Bears", A);
    spawn(game, "Hill Giant", B);
    spawn(game, "Hill Giant", B);
    toHand(game, "Kindred Dominance");
    // She names Bear, the commonest type: her three live, so it is one-sided
    // on this board. Read as naming nothing, it took her Bears too, and 6
    // power of Giants was no reason to cast it.
    expect(new Asked(A, game.registry).holds(game.state, offerOf(game, "Kindred Dominance"))).toBe(false);
  });

  it("reads the type she would name as her own where their creatures outnumber hers", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 7);
    for (let i = 0; i < 3; i++) spawn(game, "Hill Giant", A);
    for (let i = 0; i < 4; i++) spawn(game, "Grizzly Bears", B);
    toHand(game, "Kindred Dominance");
    // Bear is the board's commonest type, and was read as the one she names:
    // her Giants gone and his Bears spared, a wipe of her own board to hold.
    // She names Giant (`typeSweepingMost`), so it is one-sided here.
    expect(new Asked(A, game.registry).holds(game.state, offerOf(game, "Kindred Dominance"))).toBe(false);
  });

  it("leaves a one-sided wipe, and one that makes creatures, to the search", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 9);
    lands(game, "Plains", 7);
    spawn(game, "Grizzly Bears", B);
    toHand(game, "Plague Wind");
    toHand(game, "Martial Coup");
    const asked = new Asked(A, game.registry);
    expect(asked.holds(game.state, offerOf(game, "Plague Wind"))).toBe(false);
    expect(asked.holds(game.state, offerOf(game, "Martial Coup"), 5)).toBe(false);
  });

  it("keeps an instant wipe for the attack it answers, when that attack is a danger", () => {
    const { game } = table({ life: 30 });
    lands(game, "Plains", 7);
    toHand(game, "Settle the Wreckage");
    const asked = new Asked(A, game.registry);
    // One Craw Wurm, 6 power: short of a quarter of her 30 life.
    spawn(game, "Craw Wurm", B);
    expect(asked.answers(game.state, offerOf(game, "Settle the Wreckage"))).toBe(false);
    // Two, 12: past it. Settle reads them as the attackers they will be.
    spawn(game, "Craw Wurm", B);
    expect(asked.answers(game.state, offerOf(game, "Settle the Wreckage"))).toBe(true);
    // A sorcery-speed wipe has no attack to wait for.
    toHand(game, "Wrath of God");
    expect(asked.answers(game.state, offerOf(game, "Wrath of God"))).toBe(false);
  });

  it("names the player a clear board lets her kill this turn", () => {
    const { game } = table({ life: 40 });
    game.state.players[B].life = 4;
    lands(game, "Mountain", 7);
    for (let i = 0; i < 3; i++) spawn(game, "Grizzly Bears", B);
    toHand(game, "Pyroclasm");
    const asked = new Asked(A, game.registry);
    expect(asked.holds(game.state, offerOf(game, "Pyroclasm"))).toBe(true);
    expect(asked.clears(game.state, offerOf(game, "Pyroclasm"))).toBe(null);
    // Thundering Giant, a hasty 4/3, is Bob's four once the Bears are gone.
    toHand(game, "Thundering Giant");
    expect(asked.clears(game.state, offerOf(game, "Pyroclasm"))).toBe(B);
  });
});
