/**
 * The creature type a bot names for a sweep that reads it, as the spell
 * resolves (`typeSweepingMost`): of every creature of the type (Extinction,
 * Witch's Vengeance, Tsabo's Decree, Outbreak), the type that takes the most
 * of the opponents' creatures and the least of ours; of every creature not
 * of it (Kindred Dominance), the one that spares ours. Until 2026-12-20 v1
 * named the type most of its own creatures are for all of them, so v2's
 * rollouts read Extinction as a wipe of its own board and never cast it
 * (`bot:probe -- chosen-type`).
 */
import { describe, expect, it } from "vitest";
import type { Action } from "../actions.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { TargetRef } from "../target.js";
import { A, B, C, cast, spawn, table } from "./harness.js";

/** What v1 names for Alice's `name` as it resolves. */
function named(game: Game, name: string, targets?: readonly TargetRef[]): string | undefined {
  const card = game.debugSpawn(name, A, "hand");
  if (game.registry.get(name).types.includes("land")) game.dispatch({ type: "play-land", player: A, card });
  else cast(game, card, { settle: false, ...(targets !== undefined ? { targets } : {}) });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type");
  const answer: Action = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
  return answer.type === "choose-creature-type" ? answer.creatureType : undefined;
}

/** Alice's three Hill Giants against Bob's five Bears, with mana for anything. */
function giantsAndBears(players: 2 | 3 = 2): Game {
  const { game } = table({ players });
  for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) for (let i = 0; i < 3; i++) spawn(game, land, A);
  for (let i = 0; i < 3; i++) spawn(game, "Hill Giant", A);
  for (let i = 0; i < 5; i++) spawn(game, "Grizzly Bears", B);
  return game;
}

describe("a type named for a sweep of it", () => {
  it("is the opponent's for Extinction and Witch's Vengeance, not her own", () => {
    expect(named(giantsAndBears(), "Extinction")).toBe("Bear");
    expect(named(giantsAndBears(), "Witch's Vengeance")).toBe("Bear");
  });

  it("is the opponent's for a shrink that kills nothing", () => {
    // Outbreak's -1/-1 leaves 2/2s and 3/3s alive: it still goes on his.
    expect(named(giantsAndBears(), "Outbreak")).toBe("Bear");
  });

  it("is the targeted player's for Tsabo's Decree", () => {
    const game = giantsAndBears(3);
    for (let i = 0; i < 6; i++) spawn(game, "Zombie Token", C);
    // Carol's six Zombies are no matter: only Bob's creatures are destroyed.
    expect(named(game, "Tsabo's Decree", [{ kind: "player", player: B }])).toBe("Bear");
  });

  it("is her own for a sweep of every other type, however many of theirs there are", () => {
    const game = giantsAndBears();
    for (let i = 0; i < 9; i++) spawn(game, "Zombie Token", B);
    expect(named(game, "Kindred Dominance")).toBe("Giant");
  });
});

/** Alice's five Llanowar Elves against Bob's two Zombie tokens. */
function elvesAndZombies(): Game {
  const { game } = table();
  for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) for (let i = 0; i < 3; i++) spawn(game, land, A);
  for (let i = 0; i < 5; i++) spawn(game, "Llanowar Elves", A);
  for (let i = 0; i < 2; i++) spawn(game, "Zombie Token", B);
  return game;
}

describe("a type named as a permanent of hers enters", () => {
  // Until 2026-12-20 the type most common among her cards and every board
  // (`suggestedCreatureTypes`), whatever the permanent did with it.
  it("is the opponents' for one that shrinks or locks it, though hers are the commonest", () => {
    expect(named(elvesAndZombies(), "Plague Engineer")).toBe("Zombie");
    expect(named(elvesAndZombies(), "Engineered Plague")).toBe("Zombie");
    expect(named(elvesAndZombies(), "An-Zerrin Ruins")).toBe("Zombie");
  });

  it("is her own for an anthem or a keyword, though theirs are the commonest", () => {
    expect(named(giantsAndBears(), "Shared Triumph")).toBe("Giant");
    expect(named(giantsAndBears(), "Cover of Darkness")).toBe("Giant");
  });

  it("is her own for one that reads her spells", () => {
    expect(named(giantsAndBears(), "Door of Destinies")).toBe("Giant");
  });
});
