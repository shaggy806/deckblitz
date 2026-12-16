import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { combatOnly } from "../effect-worth.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { Step } from "../turn.js";
import { A, B, C, lands, spawn, table, toHand } from "./harness.js";

/**
 * Effects that do nothing outside a combat (`combatOnly`), and when v1 uses
 * them (`waitsForAttackOnUs`). Narset's bot, out of time, cast Aetherize
 * after its own combat and returned nothing (the user's Liliana game,
 * 352VY-1 turn 34, 2026-12-15).
 */
const registry = createDefaultRegistry();

describe("effects that wait for a combat", () => {
  it("reads what each waits for off its definition", () => {
    const waits = (name: string) => combatOnly(registry.get(name).effect);
    for (const name of ["Aetherize", "Settle the Wreckage", "Aetherspouts", "Flurry of Wings", "Rally the Forces"]) {
      expect(waits(name), name).toBe("attackers");
    }
    for (const name of ["Fog", "Holy Day", "Tangle", "Arachnogenesis", "Inkshield"]) expect(waits(name), name).toBe("combat-damage");
    for (const name of ["Comeuppance", "Deflecting Palm"]) expect(waits(name), name).toBe("damage");
  });

  it("is never one that does something of its own besides", () => {
    // Populate, life for each creature, a draw; and one that takes any creature.
    for (const name of ["Druid's Deliverance", "Riot Control", "Hydrolash", "Evacuation", "Divination"]) {
      expect(combatOnly(registry.get(name).effect), name).toBeNull();
    }
  });
});

describe("v1 with one in hand", () => {
  /** Alice at `life` with `card` and mana for it, at `step` of `active`'s turn, `attackers` of theirs attacking `defender`. */
  const uses = (
    card: string,
    active: PlayerId,
    step: Step,
    attack: { readonly attackers: readonly string[]; readonly defender: PlayerId } | null,
    life = 20,
    bot: (game: Game) => { act(view: ReturnType<Game["controllerView"]>): ReturnType<HeuristicBotController["act"]> } = (game) =>
      new HeuristicBotController(A, game.registry),
  ): boolean => {
    const { game } = table({ players: 4 });
    game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === active && s.turn.step === "precombat-main" && s.priority.holder === active);
    for (const land of ["Forest", "Plains", "Island", "Mountain"]) lands(game, land, 2);
    game.state.players[A].life = life;
    game.state.zones.perPlayer[A].hand = [];
    const id = toHand(game, card);
    const sent: ObjectId[] = (attack?.attackers ?? []).map((name) => spawn(game, name, active));
    if (attack !== null) {
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === active);
      game.dispatch({ type: "declare-attackers", player: active, attackers: sent.map((attacker) => ({ attacker, defender: attack.defender })) });
    }
    game.advanceUntil((s) => s.turn.step === step && s.priority.holder === A && s.awaiting === null && s.zones.shared.stack.length === 0);
    const action = bot(game).act(game.controllerView(A));
    return action.type === "cast-spell" && action.card === id;
  };

  it("holds it through its own turn, and fogs an attack worth a fog", () => {
    for (const card of ["Fog", "Aetherize"]) {
      expect(uses(card, A, "precombat-main", null), card).toBe(false);
      expect(uses(card, B, "declare-attackers", { attackers: ["Craw Wurm", "Craw Wurm"], defender: A }, 10), card).toBe(true);
    }
  });

  it("holds a fog from an attack on someone else and from a small one", () => {
    expect(uses("Fog", B, "declare-attackers", { attackers: ["Craw Wurm", "Craw Wurm"], defender: C }, 10)).toBe(false);
    expect(uses("Fog", B, "declare-attackers", { attackers: ["Grizzly Bears"], defender: A }, 40)).toBe(false);
  });

  it("rallies its own attackers and not the ones coming at it", () => {
    expect(uses("Rally the Forces", A, "declare-attackers", { attackers: ["Grizzly Bears"], defender: B })).toBe(true);
    expect(uses("Rally the Forces", B, "declare-attackers", { attackers: ["Grizzly Bears"], defender: A })).toBe(false);
  });

  it("is what v2 does too once its clock has run out", () => {
    let reads = 0;
    const late = (game: Game) => new EvalBotController(A, game.registry, { timeBudgetMs: 1000, now: () => ((reads += 1) <= 3 ? 0 : 5000) });
    expect(uses("Aetherize", A, "postcombat-main", null, 20, late)).toBe(false);
  });
});
