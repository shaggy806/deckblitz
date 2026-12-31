/**
 * A permanent the game turns on is what a removal takes, and a wipe or an
 * instant isn't kept from it (`decidesTheGame`, `theyWinFirst` in
 * `bot/features.ts`). Platinum Angel was the ninth creature by size and never
 * tried, with nothing else keeping her player in the game (6EWMJ-1 turn 33),
 * Angel of Destiny was left for a plain 9/9 (Z94WE-1 turn 19), and a seat held
 * Swords to Plowshares until Felidar Sovereign won (probes, 2026-12-29).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { decidesTheGame, theyWinFirst } from "../bot/features.js";
import { invalidateComputedCache } from "../characteristics.js";
import { ScriptedController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, lands, registryOf, spawn, table, toHand } from "./harness.js";

const NINE_BIGGER = [
  "Colossal Dreadmaw",
  "Shivan Dragon",
  "Enormous Baloth",
  "Vastwood Gorger",
  "Terra Stomper",
  "Craw Wurm",
  "Ancient Brontodon",
  "Vulpine Goliath",
  "Gigantosaurus",
] as const;

/** `player`'s cards from the hand and the library left at `library` and `hand`
 * of them, the rest in the graveyard. */
function cardsLeft(game: Game, player: PlayerId, { hand = 0, library = 30 }: { hand?: number; library?: number }): void {
  const zones = game.state.zones.perPlayer[player];
  const all: ObjectId[] = [...zones.hand, ...zones.library];
  const move = (ids: readonly ObjectId[], zone: "hand" | "library" | "graveyard"): ObjectId[] => {
    for (const id of ids) game.state.objects[id]!.zone = zone;
    return [...ids];
  };
  zones.hand = move(all.slice(0, hand), "hand");
  zones.library = move(all.slice(hand, hand + library), "library");
  zones.graveyard.push(...move(all.slice(hand + library), "graveyard"));
}

/** Alice's main phase with mana for anything here and `spell` in hand; Bob's
 * board, on `life`. */
function board(spell: string, theirs: readonly string[], bob: { life?: number; hand?: number; library?: number } = {}): Game {
  const { game } = table({ life: 40 });
  cardsLeft(game, A, {});
  cardsLeft(game, B, { hand: bob.hand, library: bob.library });
  lands(game, "Plains", 3);
  lands(game, "Swamp", 2);
  toHand(game, spell);
  for (const name of theirs) spawn(game, name, B);
  game.state.players[B]!.life = bob.life ?? 40;
  invalidateComputedCache();
  return game;
}

/** `game` once Alice's bot has played this turn out, Bob doing nothing. */
function playedOut(game: Game): Game {
  const registry = registryOf(game);
  const after = Game.fromSnapshot(game.snapshot(), {
    registry,
    controllers: { [A]: new EvalBotController(A, registry), [B]: new ScriptedController(B) },
  });
  after.advanceUntil((s) => s.turn.number > game.state.turn.number);
  return after;
}

/** Which of Bob's permanents her turn took. */
function taken(game: Game): string[] {
  const names = (at: Game): string[] =>
    at.state.zones.shared.battlefield.filter((id) => at.state.objects[id]!.controller === B).map((id) => at.state.objects[id]!.cardName);
  const left = names(playedOut(game));
  return names(game).filter((name) => {
    const at = left.indexOf(name);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

const one = (game: Game, name: string): ObjectId =>
  game.state.zones.shared.battlefield.find((id) => game.state.objects[id]!.cardName === name)!;
const worth = (game: Game, name: string): number => decidesTheGame(game.state, registryOf(game), one(game, name));

describe("a removal takes what the game turns on", () => {
  it("all that keeps its player in: Platinum Angel at -5 life, nine bigger creatures beside her", () => {
    const game = playedOut(board("Vindicate", ["Platinum Angel", ...NINE_BIGGER], { life: -5 }));
    expect(game.state.result).toMatchObject({ over: true, winner: A });
  });

  it("or with three cards left to draw", () => {
    expect(taken(board("Vindicate", ["Platinum Angel", ...NINE_BIGGER], { library: 3 }))).toEqual(["Platinum Angel"]);
  });

  it("but not while nothing has beaten that player", () => {
    expect(taken(board("Vindicate", ["Platinum Angel", "Gigantosaurus"]))).toEqual(["Gigantosaurus"]);
  });

  it("Angel of Destiny once its player is 15 life up", () => {
    expect(taken(board("Vindicate", ["Angel of Destiny", "Gigantosaurus"], { life: 59 }))).toEqual(["Angel of Destiny"]);
    expect(taken(board("Vindicate", ["Angel of Destiny", "Gigantosaurus"], { life: 30 }))).toEqual(["Gigantosaurus"]);
  });

  it("a 1/3 for two that wins at the next upkeep", () => {
    expect(taken(board("Vindicate", ["Triskaidekaphile", "Gigantosaurus"], { hand: 13 }))).toEqual(["Triskaidekaphile"]);
  });

  it("with an instant now, not once it attacks", () => {
    expect(taken(board("Swords to Plowshares", ["Felidar Sovereign", "Gigantosaurus"], { life: 70 }))).toEqual(["Felidar Sovereign"]);
  });

  it("with the wipe that is the one answer, two creatures of ours and all", () => {
    const game = board("Wrath of God", ["Felidar Sovereign"], { life: 70 });
    spawn(game, "Hill Giant");
    spawn(game, "Grizzly Bears");
    expect(taken(game)).toEqual(["Felidar Sovereign"]);
  });
});

describe("how far the game turns on a permanent", () => {
  it("reads it off what the card says", () => {
    const game = board("Vindicate", ["Mechanized Production", "Phage the Untouchable", "Laboratory Maniac", "Phyrexian Unlife", "Craw Wurm"]);
    for (let i = 0; i < 7; i += 1) spawn(game, "Sol Ring", B);
    invalidateComputedCache();
    // Seven alike of the eight it asks for.
    expect(worth(game, "Mechanized Production")).toBeCloseTo((2 * (7 / 8) - 1) ** 2);
    expect(worth(game, "Phage the Untouchable")).toBe(0.5);
    expect(worth(game, "Laboratory Maniac")).toBe(0);
    expect(worth(game, "Craw Wurm")).toBe(0);
    spawn(game, "Sol Ring", B);
    cardsLeft(game, B, { library: 0 });
    game.state.players[B]!.life = 0;
    invalidateComputedCache();
    expect(worth(game, "Mechanized Production")).toBe(1);
    expect(worth(game, "Laboratory Maniac")).toBe(1);
    expect(worth(game, "Phyrexian Unlife")).toBe(1);
  });

  it("nothing once it has lost its abilities (Darksteel Mutation)", () => {
    const game = board("Vindicate", ["Felidar Sovereign", "Platinum Angel", "Gigantosaurus"], { life: 70 });
    expect(worth(game, "Felidar Sovereign")).toBe(1);
    expect(worth(game, "Platinum Angel")).toBeGreaterThan(0);
    for (const name of ["Felidar Sovereign", "Platinum Angel"]) {
      game.state.objects[spawn(game, "Darksteel Mutation", B)]!.attachedTo = one(game, name);
    }
    invalidateComputedCache();
    expect(worth(game, "Felidar Sovereign")).toBe(0);
    expect(worth(game, "Platinum Angel")).toBe(0);
    expect(theyWinFirst(game.state, registryOf(game), A)).toBe(false);
    expect(taken(game)).toEqual(["Gigantosaurus"]);
  });

  it("an opponent who wins before we next draw has beaten us", () => {
    const first = (game: Game): boolean => theyWinFirst(game.state, registryOf(game), A);
    const game = board("Vindicate", ["Felidar Sovereign"], { life: 40 });
    expect(first(game)).toBe(true);
    game.state.players[B]!.life = 39;
    expect(first(game)).toBe(false);
    game.state.players[B]!.life = 40;
    // In Bob's own turn, his upkeep past: ours comes first.
    game.state.turn.activePlayerIndex = game.state.turnOrder.indexOf(B);
    expect(first(game)).toBe(false);
    game.state.turn.activePlayerIndex = game.state.turnOrder.indexOf(A);
    spawn(game, "Platinum Angel");
    invalidateComputedCache();
    expect(first(game)).toBe(false);
  });
});
