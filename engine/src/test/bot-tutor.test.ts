/**
 * What the bots take from a library search. v1 used to take library order
 * for anything but lands, so a tutor found whatever card came next, and v2
 * kept that answer (its rollouts can't tell one card in hand from another).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { rankFinds } from "../bot/find-card.js";
import { createDefaultRegistry } from "../cards.js";
import { POOL_CARDS } from "../cards/generated.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

function boardWithLands(lands: number): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (let i = 0; i < lands; i += 1) game.debugSpawn("Forest", A, "battlefield");
  return game;
}

describe("v2 casts a tutor when it has nothing better", () => {
  // A tutor swaps one card in hand for another, which the evaluation used to
  // score as passing, so a rule cast it (`isCantripDue`'s tutor branch). It's
  // priced now: 0.85 of the best card its filter finds (`bot/hand-worth.ts`),
  // so finding that card is a gain and the search casts it itself.
  it.each(["Demonic Tutor", "Diabolic Tutor"])("casts %s in its main phase", (tutor) => {
    const game = boardWithLands(2);
    game.debugSpawn("Swamp", A, "battlefield");
    game.debugSpawn("Swamp", A, "battlefield");
    game.state.zones.perPlayer[A].hand = [];
    game.debugSpawn(tutor, A, "hand");
    game.debugSpawn("Craw Wurm", A, "library");
    const action = new EvalBotController(A, registry).act(game.controllerView(A));
    expect(action.type === "cast-spell" ? game.state.objects[action.card]?.cardName : action.type).toBe(tutor);
  });
});

describe("the card a tutor finds", () => {
  /** Alice's Demonic Tutor resolving with `lands` Swamps out and `hand`
   * beside it: what the bot takes of `library`'s cards. */
  function found(lands: number, hand: readonly string[], library: readonly string[]): string | undefined {
    const game = boardWithLands(0);
    for (let i = 0; i < lands; i += 1) game.debugSpawn("Swamp", A, "battlefield");
    game.state.zones.perPlayer[A].hand = [];
    for (const name of hand) game.debugSpawn(name, A, "hand");
    for (const name of library) game.debugSpawn(name, A, "library");
    const tutor = game.debugSpawn("Demonic Tutor", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: tutor, targets: [] });
    for (let i = 0; i < 4 && game.state.awaiting === null; i += 1) {
      game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
    }
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-from-zone") throw new Error(`no search: ${awaiting?.kind}`);
    const [pick] = new EvalBotController(A, registry).chooseFromZone(
      game.controllerView(A),
      awaiting.eligible,
      awaiting.min,
      awaiting.max,
    );
    return pick === undefined ? undefined : game.state.objects[pick]?.cardName;
  }

  // Ranked as the evaluation prices a hand (`handCardQuality`), so the card
  // a rollout finds is the one the tutor in hand was priced on.
  it("is the land drop a hand without a land is missing", () => {
    expect(found(3, [], ["Craw Wurm"])).toBe("Forest");
  });

  it("is a spell, not a second land, when the hand has its land drop", () => {
    // v1's hand ranking kept every land the board was short of ahead of any
    // spell, so a tutor at five lands found a second Forest.
    expect(found(5, ["Forest"], ["Craw Wurm"])).toBe("Craw Wurm");
  });

  it("is the spell within reach, not the dearest", () => {
    expect(found(3, ["Forest"], ["Craw Wurm", "Bog Wraith"])).toBe("Bog Wraith");
  });
});

describe("v1's pick from a library search", () => {
  it("takes the dear spell the board can cast over the one that comes first", () => {
    const game = boardWithLands(5);
    const bears = game.debugSpawn("Grizzly Bears", A, "library");
    const wurm = game.debugSpawn("Craw Wurm", A, "library");
    const pick = new HeuristicBotController(A, registry).chooseFromZone(game.controllerView(A), [bears, wurm], 1, 1);
    expect(pick).toEqual([wurm]);
  });

  it("leaves a spell still out of reach for one it can cast soon", () => {
    const game = boardWithLands(2);
    const wurm = game.debugSpawn("Craw Wurm", A, "library");
    const bears = game.debugSpawn("Grizzly Bears", A, "library");
    const pick = new HeuristicBotController(A, registry).chooseFromZone(game.controllerView(A), [wurm, bears], 1, 1);
    expect(pick).toEqual([bears]);
  });
});

describe("what v2 plays out to find a card", () => {
  /** The names of `library`'s cards with three Swamps out and `hand` in hand,
   * best find first (`bot/find-card.ts`). */
  function ranked(hand: readonly string[], library: readonly string[]): string[] {
    const game = boardWithLands(0);
    for (let i = 0; i < 3; i += 1) game.debugSpawn("Swamp", A, "battlefield");
    game.state.zones.perPlayer[A].hand = [];
    for (const name of hand) game.debugSpawn(name, A, "hand");
    const cards = library.map((name) => game.debugSpawn(name, A, "library"));
    const finds = rankFinds(game.state, registry, A, cards, {
      value: (state) => evaluateState(state, registry, A, DEFAULT_WEIGHTS),
      aim: (_state, offer) => offer,
      dead: () => false,
      spent: () => false,
      timed: (simulate) => simulate(),
    });
    return (finds ?? []).map((find) => game.state.objects[find.id]!.cardName);
  }

  it("puts a second land behind the spells the first will cast", () => {
    // The board read as having its land drop to fill, so a Swamp was found
    // with one in hand.
    expect(ranked(["Swamp"], ["Swamp", "Bog Wraith"])[0]).toBe("Bog Wraith");
  });

  it("finds the land a hand without one is short of", () => {
    expect(ranked(["Bog Wraith"], ["Swamp", "Walking Corpse"])[0]).toBe("Swamp");
  });

  it("comes to a cheap card however many dear ones the library holds", () => {
    // Forty were tried, the dearest first, of a library's sixty names: in the
    // kept games Sol Ring was there in 66 searches of 198 and found in none.
    const dear = POOL_CARDS.filter((d) => d.types.join() === "creature" && d.manaCost === "{5}{G}{G}").slice(0, 12);
    const dearer = POOL_CARDS.filter((d) => d.types.join() === "creature" && d.manaCost === "{4}{G}{G}").slice(0, 60);
    const library = [...dear, ...dearer].map((d) => d.name);
    expect(library.length).toBeGreaterThan(45);
    expect(ranked(["Swamp", "Craw Wurm"], [...library, "Sol Ring"])[0]).toBe("Sol Ring");
  });

  it("finds the mana a hand of dear cards is short of", () => {
    // Four lands next turn cast Bog Wraith and not the Dreadmaws: worth more
    // than a third creature is what casts them a turn or two sooner.
    expect(ranked(["Swamp", "Colossal Dreadmaw", "Colossal Dreadmaw"], ["Bog Wraith", "Worn Powerstone"])[0]).toBe("Worn Powerstone");
  });

  it("scores the best finds at the end of the turn they are cast in", () => {
    // Gone at the end step, Ball Lightning is worth nothing on the board it is
    // cast on; next turn it is the game.
    const game = boardWithLands(0);
    for (let i = 0; i < 4; i += 1) game.state.objects[game.debugSpawn("Mountain", A, "battlefield")].tapped = true;
    game.state.players[B].life = 6;
    game.state.zones.perPlayer[A].hand = [];
    const cards = ["Hill Giant", "Ball Lightning"].map((name) => game.debugSpawn(name, A, "library"));
    const finds = rankFinds(game.state, registry, A, cards, {
      value: (state) => evaluateState(state, registry, A, DEFAULT_WEIGHTS),
      aim: (_state, offer) => offer,
      dead: () => false,
      spent: () => false,
      timed: (simulate) => simulate(),
    });
    expect(game.state.objects[finds![0]!.id]!.cardName).toBe("Ball Lightning");
  });

  it("casts a card on a turn of its own under our Rule of Law", () => {
    // The search had been the turn's one spell, so the board our next turn is
    // read on let nothing be cast and every find read as worth nothing.
    const game = boardWithLands(0);
    for (let i = 0; i < 4; i += 1) game.debugSpawn("Swamp", A, "battlefield");
    game.debugSpawn("Rule of Law", A, "battlefield");
    game.state.zones.perPlayer[A].hand = [];
    game.dispatch({ type: "cast-spell", player: A, card: game.debugSpawn("Sol Ring", A, "hand"), targets: [] });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0);
    const card = game.debugSpawn("Bog Wraith", A, "library");
    const finds = rankFinds(game.state, registry, A, [card], {
      value: (state) => evaluateState(state, registry, A, DEFAULT_WEIGHTS),
      aim: (_state, offer) => offer,
      dead: () => false,
      spent: () => false,
      timed: (simulate) => simulate(),
    });
    expect(finds?.[0]?.worth).toBeGreaterThan(0);
  });
});

describe("a creature put straight onto the battlefield", () => {
  it("isn't one that taps for mana because that would cast something", () => {
    // Which land to fetch is told by what it casts this turn. A creature that
    // taps for mana went by the same rule, before any card was looked at: with
    // six attackers at +51/+51 off Finale of Devastation it was Canopy Tactician,
    // not Craterhoof Behemoth (kept game C25MJ-1 turn 26, 2026-12-31).
    const game = boardWithLands(4);
    game.state.zones.perPlayer[A].hand = [];
    for (let i = 0; i < 4; i += 1) game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
    // One mana short of it once Natural Order is paid for.
    game.debugSpawn("Elvish Mystic", A, "hand");
    for (const name of ["Canopy Tactician", "Craterhoof Behemoth", "Llanowar Elves"]) game.debugSpawn(name, A, "library");
    const given = game.debugSpawn("Llanowar Elves", A, "battlefield");
    const order = game.debugSpawn("Natural Order", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: order, targets: [], sacrifice: given });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone");
    const action = new EvalBotController(A, registry).act(game.controllerView(A));
    expect(action.type === "choose-from-zone" ? action.chosen.map((id) => game.state.objects[id]!.cardName) : action.type).toEqual(["Craterhoof Behemoth"]);
  });
});
