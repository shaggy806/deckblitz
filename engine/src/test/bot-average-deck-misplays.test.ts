// The misplays found in the top commanders' average decks (2026-12-16,
// docs/bot-misplays.md), each on a small board of its own.
import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { broughtByAttack } from "../bot/brings-in.js";
import { handQuality } from "../bot/hand-worth.js";
import { createDefaultRegistry } from "../cards.js";
import { asPlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { spawn, table } from "./harness.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");
const WEIGHTS = { body: 2.5, stat: 0.5, mana: 0.5 };

describe("Kaalia's attack", () => {
  it("is worth half the best creature it would bring, and nothing with none in hand", () => {
    const { game } = table();
    const kaalia = registry.get("Kaalia of the Vast");
    expect(broughtByAttack(game.state, registry, A, kaalia, WEIGHTS)).toBe(0);
    game.debugSpawn("Craw Wurm", A, "hand");
    expect(broughtByAttack(game.state, registry, A, kaalia, WEIGHTS)).toBe(0);
    game.debugSpawn("Shivan Dragon", A, "hand");
    // A 5/5 for six: (2.5 + 5 + 3) / 2.
    expect(broughtByAttack(game.state, registry, A, kaalia, WEIGHTS)).toBe(5.25);
  });
});

describe("a land read for what to keep", () => {
  it("is worth more for each card only its colour pays for", () => {
    const worth = (land: string): number => {
      const { game } = table();
      for (let i = 0; i < 3; i += 1) spawn(game, "Forest", A);
      game.debugSpawn(land, A, "hand");
      for (const name of ["Hill Giant", "Shivan Dragon"]) game.debugSpawn(name, A, "hand");
      return handQuality(game.state, registry, A, 3, 7, () => 0);
    };
    expect(worth("Mountain") - worth("Forest")).toBeCloseTo(0.5);
  });
});

describe("a ritual before the main phase", () => {
  const wasted = (held: string, step: "upkeep" | "precombat-main"): boolean => {
    const { game } = table();
    spawn(game, "Swamp", A);
    spawn(game, "Swamp", A);
    spawn(game, "Grizzly Bears", B);
    const card = game.debugSpawn("Dark Ritual", A, "hand");
    game.debugSpawn(held, A, "hand");
    game.state.turn.step = step;
    const bot = new EvalBotController(A, registry, {}) as unknown as { wastesRitual(s: GameState, a: Action): boolean };
    return bot.wastesRitual(game.state, { type: "cast-spell", player: A, card, targets: [] });
  };
  it("is wasted with nothing it makes castable then", () => {
    expect(wasted("Grave Titan", "upkeep")).toBe(true);
  });
  it("isn't for an instant it pays for, nor in the main phase", () => {
    expect(wasted("Murder", "upkeep")).toBe(false);
    expect(wasted("Grave Titan", "precombat-main")).toBe(false);
  });
});

describe("removal", () => {
  it("isn't cast on our own creature for what casting it triggers", () => {
    const { game } = table({ life: 40 });
    for (let i = 0; i < 2; i += 1) spawn(game, "Island", A);
    for (let i = 0; i < 3; i += 1) spawn(game, "Storm-Kiln Artist", A);
    spawn(game, "Guttersnipe", A);
    spawn(game, "Grizzly Bears", B);
    game.debugSpawn("Pongify", A, "hand");
    const action = new EvalBotController(A, registry, {}).act(game.controllerView(A));
    const aimed = action.type === "cast-spell" ? (action.targets ?? []) : [];
    expect(aimed.some((t) => t?.kind === "object" && game.state.objects[t.object]?.controller === A)).toBe(false);
  });
});
