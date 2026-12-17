import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { playerFeatures } from "../bot/features.js";
import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// A kept game (MDNZC, 2026-11-28, Bracket 4 decks): Opportunistic Dragon took
// an opponent's tapped Mana Vault over another's Fellwar Stone, and Cyclonic
// Rift, not overloaded, went at an untapped Mana Vault. The live positions are
// the check that the choices changed (two resolved captures); these pin the
// rules under them.
const board = (): Game => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  return game;
};
const tap = (game: Game, id: ObjectId): void => {
  game.state.objects[id].tapped = true;
  invalidateComputedCache();
};
const features = (game: Game, player: PlayerId, isMe: boolean) => playerFeatures(game.state, registry, player, isMe, 7);

describe("a mana rock's worth to the evaluation", () => {
  it("counts none of a permanent's mana once it has lost its abilities", () => {
    const game = board();
    const vault = game.debugSpawn("Mana Vault", B, "battlefield");
    game.debugSpawn("Opportunistic Dragon", A, "battlefield", { announceEntry: true });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" || s.zones.shared.stack.length > 0);
    if (game.state.awaiting?.kind === "choose-targets") {
      game.dispatch({ type: "choose-targets", player: A, targets: [{ kind: "object", object: vault }] });
    }
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null);
    expect(game.state.objects[vault].controller).toBe(A);
    expect(features(game, A, true).nonlandMana).toBe(0);
    expect(features(game, A, true).untappedMana).toBe(0);
  });

  it("counts none of a tapped Mana Vault's mana, and half of a tapped Basalt Monolith's", () => {
    const game = board();
    const vault = game.debugSpawn("Mana Vault", A, "battlefield");
    expect(features(game, A, true).nonlandMana).toBe(3);
    tap(game, vault);
    // {4} to untap it for three: its mana is gone.
    expect(features(game, A, true).nonlandMana).toBe(0);
    const other = board();
    const monolith = other.debugSpawn("Basalt Monolith", A, "battlefield");
    tap(other, monolith);
    // {3} to untap it for three: one activation from a mana rock still.
    expect(features(other, A, true).nonlandMana).toBe(1.5);
  });

  it("takes an opponent's tapped Mana Vault out of their early mana, and not ours", () => {
    const game = board();
    tap(game, game.debugSpawn("Mana Vault", B, "battlefield"));
    expect(features(game, B, false).earlyMana).toBeLessThan(features(game, B, true).earlyMana);
  });
});

/** `removesTooLittle`, asked from outside. */
class Asked extends HeuristicBotController {
  holds(game: Game, offer: LegalAction, action: Action): boolean {
    return this.removesTooLittle(game.state, offer, action);
  }
}

describe("a bounce at a permanent that costs no more than the spell", () => {
  const rift = (target: string, extra: Partial<Action> = {}): boolean => {
    const game = board();
    // A hand that cleanup would cut to the Rift turns the hold off
    // (`discardedIfHeld`): an empty one never does.
    game.state.zones.perPlayer[A].hand = [];
    const aimed = game.debugSpawn(target, B, "battlefield");
    const card = game.debugSpawn("Cyclonic Rift", A, "hand");
    const offer = { kind: "cast-spell", card, cardName: "Cyclonic Rift", targetOptions: [[{ kind: "object", object: aimed }]] } as unknown as LegalAction;
    const action = { type: "cast-spell", player: A, card, targets: [{ kind: "object", object: aimed }], ...extra } as Action;
    return new Asked(A, registry).holds(game, offer, action);
  };

  it("holds Cyclonic Rift from a Mana Vault", () => {
    expect(rift("Mana Vault")).toBe(true);
  });

  it("casts it at a permanent that costs more than it does", () => {
    expect(rift("Rhystic Study")).toBe(false);
  });

  it("keeps Cyclonic Rift for its overload from a small creature", () => {
    expect(rift("Centaur Courser")).toBe(true);
    expect(rift("Craw Wurm")).toBe(false);
  });

  it("never holds an overloaded cast", () => {
    expect(rift("Mana Vault", { overload: true } as Partial<Action>)).toBe(false);
  });
});
