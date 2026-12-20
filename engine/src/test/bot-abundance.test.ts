import { describe, expect, it } from "vitest";

import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, spawn, table, toLibrary } from "./harness.js";

/**
 * A draw that an optional replacement of ours makes a better one (Abundance,
 * Archmage Ascension): taken, and the kind named the one the hand wants. v1
 * read every mode as nothing and took the plain draw, listed first, and then
 * "Land" (random-deck games, 2026-12-17, `docs/bot-misplays.md`).
 */
const answer = (game: Game) => new HeuristicBotController(A, game.registry).act(game.controllerView(A));

function chosenText(game: Game): string {
  const asked = game.state.awaiting;
  if (asked?.kind !== "choose-modes") throw new Error(`asked ${asked?.kind}`);
  const pick = answer(game);
  if (pick.type !== "choose-modes") throw new Error(pick.type);
  return asked.modes[pick.modes[0]].text;
}

function library(game: Game, name: string, count: number): void {
  for (let i = 0; i < count; i += 1) toLibrary(game, name);
}

describe("Abundance's draw", () => {
  it("takes the replacement over a plain draw", () => {
    const { game } = table();
    spawn(game, "Abundance", A);
    library(game, "Forest", 4);
    library(game, "Craw Wurm", 4);
    game.debugApplyEffect(A, { kind: "draw", amount: 1 });
    expect(chosenText(game)).toMatch(/^Abundance/);
  });

  it("names a land on two lands with a hand of five-drops", () => {
    const { game } = table();
    spawn(game, "Abundance", A);
    for (let i = 0; i < 2; i += 1) spawn(game, "Forest", A);
    for (let i = 0; i < 3; i += 1) game.debugSpawn("Craw Wurm", A, "hand");
    library(game, "Forest", 4);
    library(game, "Craw Wurm", 4);
    game.debugApplyEffect(A, { kind: "draw", amount: 1 });
    expect(chosenText(game)).toMatch(/^Abundance/);
    game.dispatch(answer(game));
    expect(chosenText(game)).toBe("Land");
  });

  it("names a nonland on eight lands with lands in hand", () => {
    const { game } = table();
    spawn(game, "Abundance", A);
    for (let i = 0; i < 8; i += 1) spawn(game, "Forest", A);
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Forest", A, "hand");
    library(game, "Forest", 4);
    library(game, "Craw Wurm", 4);
    game.debugApplyEffect(A, { kind: "draw", amount: 1 });
    game.dispatch(answer(game));
    expect(chosenText(game)).toBe("Nonland");
  });

  it("leaves a draw it would only skip (Obstinate Familiar) to the rest", () => {
    const { game } = table();
    spawn(game, "Obstinate Familiar", A);
    library(game, "Craw Wurm", 4);
    game.debugApplyEffect(A, { kind: "draw", amount: 1 });
    expect(chosenText(game)).toBe("Draw a card");
  });
});
