import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { effectWorth, pendingLibraryLoss } from "../effect-worth.js";
import type { WorthContext } from "../effect-worth.js";
import type { EffectSpec } from "../effects.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// An EDHREC average deck, 2026-12-19 (Bello, Bard of the Brambles, seed 3
// among Avatar Aang, Baylen and Betor, turn 30): with Eidolon of Blossoms,
// Garruk's Uprising and Guardian Project out it put permanent after
// permanent in with Kodama of the East Tree, each one three more draws on the
// stack, and answered every "you may" by the library's size alone. Forty-three
// cards went in one main phase and it lost at 30 life (rule 104.3c).
const board = (library: number, ...mine: string[]): Game => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  game.state.zones.perPlayer[A].library = game.state.zones.perPlayer[A].library.slice(0, library);
  for (const name of mine) game.debugSpawn(name, A, "battlefield", { summoningSick: false });
  invalidateComputedCache();
  return game;
};
const worthOf = (game: Game, effect: unknown, source?: ObjectId): number => {
  const ctx: WorthContext = { state: game.state, me: A, controller: A, targets: [], cards: registry, ...(source !== undefined ? { source } : {}) };
  return effectWorth(effect as EffectSpec, ctx);
};
const MAY_DRAW = { kind: "draw", amount: 1 };

describe("what the stack is already taking off our library", () => {
  it("is counted for a draw spell of ours waiting to resolve, and not for an opponent", () => {
    const game = board(17, "Island", "Island", "Island");
    const divination = game.debugSpawn("Divination", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: divination, targets: [] });
    expect(game.state.zones.shared.stack.length).toBe(1);
    expect(pendingLibraryLoss(game.state, registry, A)).toBe(2);
    expect(pendingLibraryLoss(game.state, registry, B)).toBe(0);
  });

  it("turns down a draw the library's size alone would take", () => {
    // Seventeen cards: two over the reserve, a draw worth having.
    expect(worthOf(board(17), MAY_DRAW)).toBeGreaterThan(0);
    // With Divination's two on the stack, the same draw is the reserve's.
    const game = board(17, "Island", "Island", "Island");
    game.dispatch({ type: "cast-spell", player: A, card: game.debugSpawn("Divination", A, "hand"), targets: [] });
    expect(worthOf(game, MAY_DRAW)).toBeLessThan(0);
  });

  // Starwinder's "you may draw that many cards" was read as one card whatever
  // hit: yes at libraries of 39, 35, 27, 20 and 16, and the game lost to an
  // empty one (kept game 6EWMJ-1 turn 33, 2026-12-28).
  it("counts the trigger's \"that many\"", () => {
    const thatMany = { kind: "draw", amount: { triggerValue: true } } as unknown as EffectSpec;
    const drawing = (library: number, many: number): number =>
      effectWorth(thatMany, { state: board(library).state, me: A, controller: A, targets: [], cards: registry, triggerValue: many });
    expect(drawing(40, 7)).toBeGreaterThan(drawing(40, 1));
    expect(drawing(16, 1)).toBeGreaterThan(0);
    expect(drawing(16, 7)).toBeLessThan(0);
    expect(drawing(7, 8)).toBe(-100);
  });

  it("turns down a hit's seven cards from a library of sixteen, as the trigger asks", () => {
    for (const [library, taken] of [[40, [0]], [16, []]] as const) {
      const game = board(library, "Starwinder");
      const starwinder = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].cardName === "Starwinder")!;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers");
      game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: starwinder, defender: B }] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-modes" || s.turn.number > 1);
      if (game.state.awaiting?.kind !== "choose-modes") throw new Error("Starwinder asked nothing");
      const action = new HeuristicBotController(A, registry).act(game.controllerView(A));
      expect(action.type === "choose-modes" ? action.modes : action.type).toEqual(taken);
    }
  });

  it("keeps an explored card on top of a library inside its reserve", () => {
    for (const [library, bins] of [[40, true], [12, false]] as const) {
      const game = board(library, "Grizzly Bears");
      const bears = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].cardName === "Grizzly Bears");
      const top = game.state.zones.perPlayer[A].library[0];
      expect(worthOf(game, { kind: "explore", target: "source", toGraveyard: top }, bears) > 0, `${library} cards`).toBe(bins);
    }
  });
});

describe("a permanent we may put in from hand", () => {
  const piper = (library: number): { picked: readonly ObjectId[]; wurm: ObjectId } => {
    const game = board(library, "Forest", "Elvish Piper", "Garruk's Uprising");
    const wurm = game.debugSpawn("Craw Wurm", A, "hand");
    const source = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].cardName === "Elvish Piper");
    const offer = game.legalActions(A).find((a) => a.kind === "activate-ability" && a.source === source);
    if (source === undefined || offer === undefined || offer.kind !== "activate-ability") throw new Error("no Piper ability on offer");
    game.dispatch({ type: "activate-ability", player: A, source, abilityIndex: offer.abilityIndex, targets: [] });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.zones.shared.stack.length === 0);
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-from-zone") throw new Error("Elvish Piper asked nothing");
    const bot = new HeuristicBotController(A, registry);
    return { picked: bot.chooseFromZone(game.controllerView(A), awaiting.eligible, awaiting.min, awaiting.max), wurm };
  };

  it("is put in on a full library", () => {
    const { picked, wurm } = piper(40);
    expect(picked).toEqual([wurm]);
  });

  it("isn't on a library inside its reserve, with Garruk's Uprising out to draw for it", () => {
    expect(piper(12).picked).toEqual([]);
  });
});

// The same turn, replayed with the library safe: v1, answering on a spent
// clock, took a free Blasphemous Act off Sunbird's Invocation over the
// table's biggest board, its own.
describe("a free cast of a board wipe", () => {
  const offered = (mine: number, theirs: number): boolean => {
    const game = board(40, "Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain");
    for (let i = 0; i < mine; i += 1) game.debugSpawn("Craw Wurm", A, "battlefield");
    for (let i = 0; i < theirs; i += 1) game.debugSpawn("Craw Wurm", B, "battlefield");
    const act = game.debugSpawn("Blasphemous Act", A, "hand");
    invalidateComputedCache();
    const legal = game.legalActions(A).find((a) => a.kind === "cast-spell" && a.card === act);
    if (legal === undefined || legal.kind !== "cast-spell") throw new Error("Blasphemous Act isn't castable");
    // The offer a free cast makes, with this one spell in it.
    const offer = { kind: "cast-now", source: act, cards: [act], casts: [legal] } as unknown as Parameters<HeuristicBotController["chooseCastNow"]>[1];
    return new HeuristicBotController(A, registry).chooseCastNow(game.controllerView(A), offer) !== null;
  };

  it("is taken where it takes more of theirs", () => {
    expect(offered(1, 5)).toBe(true);
  });

  it("isn't where it takes more of ours, free or not", () => {
    expect(offered(5, 1)).toBe(false);
  });
});

// The Endstone: "Whenever you play a land or cast a spell, draw a card." With
// the clock spent v1 cast a hand of forty, each card it drew the next to go,
// to an empty library (kept game DF6RY-1 turn 55, 2026-12-28).
describe("a spell cast under a permanent that draws for each", () => {
  const cast = (library: number): string => {
    const game = board(library, "The Endstone", "Forest", "Forest");
    game.state.zones.perPlayer[A].hand = [];
    game.debugSpawn("Grizzly Bears", A, "hand");
    invalidateComputedCache();
    return new HeuristicBotController(A, registry).act(game.controllerView(A)).type;
  };

  it("is cast with a library to draw from", () => {
    expect(cast(12)).toBe("cast-spell");
  });

  it("isn't with the last few cards left in it", () => {
    expect(cast(5)).toBe("pass-priority");
  });
});
