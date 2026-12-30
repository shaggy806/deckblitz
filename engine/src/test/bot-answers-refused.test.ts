/**
 * Two answers of the bots' the engine refused, each stopping a game of the
 * card-strength runs (2026-12-29, `docs/plans/card-strength.md`): a payment
 * for more targets than were chosen, and a copy's new targets one short.
 */
import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import type { GameState } from "../state.js";

import { A, B, C, cast, lands, ref, spawn, table, toHand } from "./harness.js";

/** v1, saying how it would cast one offer. */
class Probe extends HeuristicBotController {
  castOf(state: GameState, offer: Extract<LegalAction, { kind: "cast-spell" }>): Action {
    return this.toCastSpell(state, offer);
  }
}

describe("a spell that costs more for each target, paid for by tapping artifacts", () => {
  it("is paid for as many targets as the quick bot chose, not as many as it could have", () => {
    // Inspiring Statuary: nonartifact spells have improvise. Twinflame costs
    // {2}{R} more for each target beyond the first, so the payment proved for
    // three creatures taps more artifacts than the one it copies can use.
    const { game } = table();
    lands(game, "Mountain", 5);
    for (const name of ["Inspiring Statuary", "Mind Stone", "Fellwar Stone", "Star Compass", "Fire Diamond", "Marble Diamond", "Sky Diamond"]) spawn(game, name);
    for (const name of ["Craw Wurm", "Hill Giant", "Serra Angel"]) spawn(game, name);
    const twinflame = toHand(game, "Twinflame");
    const offer = game.legalActions(A).find((l) => l.kind === "cast-spell" && l.card === twinflame);
    if (offer?.kind !== "cast-spell") throw new Error("Twinflame isn't offered");
    const forOne = { ...offer, targetOptions: offer.targetOptions.map((slot, i) => (i === 0 ? slot : [])) };
    const bot = new Probe(A, game.registry);
    for (const legal of [offer, forOne]) {
      const action = bot.castOf(game.state, legal);
      expect(action.type).toBe("cast-spell");
      const sim = Game.fromSnapshot(game.snapshot(), { registry: game.registry });
      expect(() => sim.dispatch(action), JSON.stringify(action)).not.toThrow();
    }
  });
});

describe("new targets for a copy of a spell with up to two", () => {
  it("are as many as it had (rule 707.10c)", () => {
    // Carol's Force of Vigor on two artifacts of Bob's, copied by Alice: one
    // more permanent worth destroying, so one of the two could move there and
    // the other has nowhere better to go.
    const { game } = table({ players: 4 });
    const bot = new HeuristicBotController(A, game.registry);
    const targets = ["Sol Ring", "Mind Stone"].map((name) => spawn(game, name, B));
    spawn(game, "Rhystic Study", C);
    lands(game, "Mountain", 4);
    lands(game, "Forest", 4);
    const force = toHand(game, "Force of Vigor");
    const flare = toHand(game, "Flare of Duplication");
    cast(game, force, { targets: targets.map((id) => ref(id)), settle: false });
    cast(game, flare, { targets: [ref(force)], settle: false });
    for (let i = 0; i < 16 && game.state.awaiting?.kind !== "choose-targets"; i += 1) {
      const holder = game.state.priority.holder;
      // "You may choose new targets": yes.
      if (game.state.awaiting?.kind === "choose-modes") game.dispatch({ type: "choose-modes", player: game.state.awaiting.player, modes: [0] });
      else if (holder !== null) game.dispatch({ type: "pass-priority", player: holder });
    }
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-targets") throw new Error(`no new targets asked for: ${awaiting?.kind}`);
    expect(awaiting.current).toHaveLength(2);
    const action = bot.act(game.controllerView(A));
    if (action.type !== "choose-targets") throw new Error(action.type);
    expect(action.targets.filter((t) => t !== null && t !== undefined)).toHaveLength(2);
    expect(() => game.dispatch(action)).not.toThrow();
  });
});
