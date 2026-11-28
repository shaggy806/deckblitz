import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's precombat main: Kiki-Jiki, Pestermite, four Mountains. */
function kikiBoard(): { game: Game; kiki: ObjectId; pestermite: ObjectId } {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  const on = (name: string) => game.debugSpawn(name, A, "battlefield", { summoningSick: false });
  for (let i = 0; i < 4; i += 1) on("Mountain");
  return { game, kiki: on("Kiki-Jiki, Mirror Breaker"), pestermite: on("Pestermite") };
}

const pestermites = (game: Game): number =>
  game.state.zones.shared.battlefield
    .filter((id) => game.state.objects[id]?.cardName === "Pestermite")
    .reduce((n, id) => n + (game.state.objects[id]?.stackCount ?? 1), 0);

/** One loop by hand: Kiki-Jiki copies Pestermite, whose copy untaps him. */
function loopOnce(game: Game, kiki: ObjectId, pestermite: ObjectId): void {
  game.dispatch({ type: "activate-ability", player: A, source: kiki, abilityIndex: 0, targets: [{ kind: "object", object: pestermite }] });
  for (let i = 0; i < 20; i += 1) {
    const s = game.state;
    if (s.awaiting?.kind === "choose-targets") game.dispatch({ type: "choose-targets", player: A, targets: [{ kind: "object", object: kiki }] });
    else if (s.awaiting?.kind === "choose-modes") game.dispatch({ type: "choose-modes", player: A, modes: [1] });
    else if (s.awaiting !== null || s.zones.shared.stack.length === 0) break;
    else if (s.priority.holder === A) game.dispatch({ type: "pass-priority", player: A });
    else game.advanceUntil((t) => t.priority.holder === A || t.awaiting !== null);
  }
}

// Loop shortcuts (rule 732.2, `docs/plans/loop-shortcuts.md`).
describe("loop shortcuts", () => {
  it("offers to repeat a marked loop once it has come round, and not before", () => {
    const { game, kiki, pestermite } = kikiBoard();
    game.dispatch({ type: "mark-loop", player: A });
    expect(game.legalActions(A).some((o) => o.kind === "propose-shortcut")).toBe(false);
    game.dispatch({ type: "activate-ability", player: A, source: kiki, abilityIndex: 0, targets: [{ kind: "object", object: pestermite }] });
    // Kiki-Jiki tapped, the copy on the stack: not the marked position.
    expect(game.legalActions(A).some((o) => o.kind === "propose-shortcut")).toBe(false);
    game.dispatch({ type: "mark-loop", player: A });
    const fresh = kikiBoard();
    fresh.game.dispatch({ type: "mark-loop", player: A });
    loopOnce(fresh.game, fresh.kiki, fresh.pestermite);
    const offer = fresh.game.legalActions(A).find((o) => o.kind === "propose-shortcut");
    expect(offer?.kind === "propose-shortcut" ? offer.steps[0] : undefined).toBe("activate Kiki-Jiki, Mirror Breaker → Pestermite");
  });

  it("repeats the loop as many times as proposed once the others accept", () => {
    const { game, kiki, pestermite } = kikiBoard();
    game.dispatch({ type: "mark-loop", player: A });
    loopOnce(game, kiki, pestermite);
    expect(pestermites(game)).toBe(2);
    game.dispatch({ type: "propose-shortcut", player: A, times: 10 });
    expect(game.state.awaiting?.kind).toBe("answer-shortcut");
    expect(game.state.awaiting?.player).toBe(B);
    game.dispatch({ type: "answer-shortcut", player: B });
    expect(pestermites(game)).toBe(12);
    // Back at the marked position, Alice's priority: she may repeat again.
    expect(game.state.priority.holder).toBe(A);
    expect(game.legalActions(A).some((o) => o.kind === "propose-shortcut")).toBe(true);
  });

  it("stops where another player shortened it (rule 732.2b)", () => {
    const { game, kiki, pestermite } = kikiBoard();
    game.dispatch({ type: "mark-loop", player: A });
    loopOnce(game, kiki, pestermite);
    game.dispatch({ type: "propose-shortcut", player: A, times: 10 });
    game.dispatch({ type: "answer-shortcut", player: B, stopAfter: 3 });
    expect(pestermites(game)).toBe(5);
  });

  it("refuses a shortcut whose loop hasn't come round, and a shortening past what was proposed", () => {
    const { game, kiki, pestermite } = kikiBoard();
    expect(() => game.dispatch({ type: "propose-shortcut", player: A, times: 3 })).toThrow();
    game.dispatch({ type: "mark-loop", player: A });
    loopOnce(game, kiki, pestermite);
    game.dispatch({ type: "propose-shortcut", player: A, times: 2 });
    expect(() => game.dispatch({ type: "answer-shortcut", player: B, stopAfter: 5 })).toThrow();
  });

  it("ends the mark when another player does more than pass", () => {
    const { game } = kikiBoard();
    game.dispatch({ type: "mark-loop", player: A });
    game.debugSpawn("Shock", B, "hand");
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Mountain", B, "battlefield", { summoningSick: false });
    game.dispatch({ type: "pass-priority", player: A });
    const shock = game.state.zones.perPlayer[B].hand[0]!;
    game.dispatch({ type: "cast-spell", player: B, card: shock, targets: [{ kind: "player", player: A }] });
    expect(game.state.loopMark).toBeUndefined();
  });
});
