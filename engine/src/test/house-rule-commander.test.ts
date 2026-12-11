// A creature that isn't legendary as a commander, and two commanders that
// don't partner — house rules (the user, 2026-12-10; `canCommandByHouseRule`).
// Rule 903.3 only says what a deck may name; once named, the game's commander
// rules (903.6-903.10) go by the designation, so these play exactly. This file
// plays one: cast from the command zone, the tax (903.8), the trip home
// (903.9a), commander damage (903.10a), and two that don't partner side by side.
import { describe, expect, it } from "vitest";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";

const reg = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");
const stackEmpty = (s: GameState): boolean => s.zones.shared.stack.length === 0;
const named = (game: Game, ids: readonly ObjectId[], name: string): ObjectId => {
  const id = ids.find((each) => game.state.objects[each].cardName === name);
  if (id === undefined) throw new Error(`no ${name}`);
  return id;
};
const untapped = (game: Game): number =>
  game.state.zones.shared.battlefield.filter(
    (id) => game.state.objects[id].controller === A && game.state.objects[id].cardName !== "Llanowar Elves" && !game.state.objects[id].tapped,
  ).length;
const deckOf = (cards: readonly string[]): string[] => [
  ...cards,
  ...Array<string>(3).fill("Swamp"),
  ...Array<string>(37).fill("Forest"),
];

function start(commanders: readonly string[]): Game {
  const game = Game.create({
    seed: 1,
    shuffle: false,
    registry: reg,
    rules: { maxLandsPerTurn: 99 },
    decks: [
      { player: A, cards: deckOf(["Murder"]), commanders },
      { player: B, cards: deckOf([]) },
    ],
  });
  game.advanceUntil((s) => s.turn.step === "precombat-main");
  for (const land of game.handOf(A).filter((id) => /^(Forest|Swamp)$/.test(game.state.objects[id].cardName))) {
    game.dispatch({ type: "play-land", player: A, card: land });
  }
  return game;
}

describe("a creature that isn't legendary as commander (house rule)", () => {
  it("is cast from the command zone, goes home, pays the tax and deals commander damage", () => {
    const game = start(["Llanowar Elves"]);
    const elves = named(game, game.state.zones.shared.command, "Llanowar Elves");
    expect(game.state.objects[elves].isCommander).toBe(true);
    expect(game.state.players[A].commanderIdentity).toEqual(["G"]);

    const lands = untapped(game);
    game.dispatch({ type: "cast-spell", player: A, card: elves, targets: [] });
    game.advanceUntil(stackEmpty);
    expect(game.state.objects[elves].zone).toBe("battlefield");
    expect(lands - untapped(game)).toBe(1);
    expect(game.state.players[A].commanderCastCounts["Llanowar Elves"]).toBe(1);

    // Destroyed, it goes to the command zone (903.9a: its owner says yes).
    game.dispatch({
      type: "cast-spell",
      player: A,
      card: named(game, game.handOf(A), "Murder"),
      targets: [{ kind: "object", object: elves }],
    });
    game.advanceUntil((s) => stackEmpty(s) && s.awaiting === null);
    expect(game.state.objects[elves].zone).toBe("command");

    // {G} and one earlier cast's {2} (903.8), on its owner's next turn.
    game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "precombat-main");
    game.dispatch({ type: "play-land", player: A, card: named(game, game.handOf(A), "Forest") });
    const before = untapped(game);
    game.dispatch({ type: "cast-spell", player: A, card: elves, targets: [] });
    game.advanceUntil(stackEmpty);
    expect(before - untapped(game)).toBe(3);
    expect(game.state.players[A].commanderCastCounts["Llanowar Elves"]).toBe(2);

    // Two turns on, it attacks: its damage is commander damage (903.10a).
    game.advanceUntil((s) => s.turn.number === 5 && s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: elves, defender: B }] });
    game.advanceUntil((s) => s.turn.step === "end" || s.turn.number > 5);
    expect(game.state.players[B].commanderDamageTaken[elves]).toBe(1);
  });

  it("a planeswalker that doesn't say it can command is cast from the command zone (2026-12-11)", () => {
    const game = start(["Garruk Wildspeaker"]);
    const garruk = named(game, game.state.zones.shared.command, "Garruk Wildspeaker");
    expect(game.state.objects[garruk].isCommander).toBe(true);
    expect(game.state.players[A].commanderIdentity).toEqual(["G"]);
    const lands = untapped(game);
    game.dispatch({ type: "cast-spell", player: A, card: garruk, targets: [] });
    game.advanceUntil(stackEmpty);
    expect(game.state.objects[garruk].zone).toBe("battlefield");
    // `untapped` counts Garruk itself now, untapped on the battlefield.
    expect(lands - (untapped(game) - 1)).toBe(4);
    expect(game.state.objects[garruk].counters.loyalty).toBe(3);
    expect(game.state.players[A].commanderCastCounts["Garruk Wildspeaker"]).toBe(1);
  });

  it("two creatures that don't partner both start in the command zone", () => {
    const game = start(["Llanowar Elves", "Vampire Nighthawk"]);
    const command = game.state.zones.shared.command;
    for (const name of ["Llanowar Elves", "Vampire Nighthawk"]) {
      expect(game.state.objects[named(game, command, name)].isCommander).toBe(true);
    }
    expect(game.state.players[A].commanderIdentity).toEqual(["B", "G"]);
  });
});
