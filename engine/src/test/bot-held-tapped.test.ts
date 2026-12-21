/**
 * A permanent that will stay tapped (`bot/held-tapped.ts`): stun counters,
 * "doesn't untap during its controller's next untap step", an exert,
 * Claustrophobia.
 */

import { describe, expect, it } from "vitest";

import { combatCreatures } from "../bot/combat-math.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { untapsMissed } from "../bot/held-tapped.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameObject } from "../state.js";
import { A, B, nextTurn, spawn, table } from "./harness.js";

/** Bob's Craw Wurm, tapped, with `change` made to it. */
function wurm(change: (wurm: GameObject, game: Game) => void = () => {}): { readonly game: Game; readonly id: ObjectId } {
  const { game } = table({ life: 20 });
  spawn(game, "Grizzly Bears", A);
  const id = spawn(game, "Craw Wurm", B);
  game.state.objects[id]!.tapped = true;
  change(game.state.objects[id]!, game);
  invalidateComputedCache();
  return { game, id };
}

const claustrophobia = (held: GameObject, game: Game): void => {
  game.state.objects[spawn(game, "Claustrophobia", A)]!.attachedTo = held.id;
};
const missed = ({ game, id }: ReturnType<typeof wurm>): number => untapsMissed(game.state, game.registry, game.state.objects[id]!);
const score = ({ game }: ReturnType<typeof wurm>): number => evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
const swingsBack = ({ game }: ReturnType<typeof wurm>): boolean =>
  combatCreatures(game.state, game.registry, B, false, true).some((c) => c.canAttack);

describe("a creature that stays tapped", () => {
  it("counts the untap steps it misses", () => {
    expect(missed(wurm())).toBe(0);
    expect(missed(wurm((w) => (w.skipsNextUntap = true)))).toBe(1);
    expect(missed(wurm((w) => (w.skipsUntapOf = [{ player: B, steps: 2 }])))).toBe(2);
    expect(missed(wurm((w) => (w.skipsUntapOf = [{ player: A, steps: 2 }])))).toBe(0);
    expect(missed(wurm((w) => (w.exertedBy = B)))).toBe(1);
    expect(missed(wurm((w) => (w.counters.stun = 3)))).toBe(3);
    expect(missed(wurm(claustrophobia))).toBe(Infinity);
    expect(missed(wurm((_, game) => (game.state.players[B]!.untapStepsToSkip = 1)))).toBe(1);
    expect(missed(wurm((_, game) => (game.state.players[B]!.untapSkips = [{ type: "creature" }])))).toBe(1);
    expect(missed(wurm((_, game) => (game.state.players[B]!.untapSkips = [{ type: "land" }])))).toBe(0);
    // Untapped, it attacks and blocks whatever its next untap step brings.
    expect(missed(wurm((w) => ((w.counters.stun = 3), (w.tapped = false))))).toBe(0);
  });

  it("agrees with the untap step", () => {
    const { game, id } = wurm((w) => (w.counters.stun = 1));
    nextTurn(game);
    expect(game.state.objects[id]!.tapped).toBe(true);
    nextTurn(game);
    nextTurn(game);
    expect(game.state.objects[id]!.tapped).toBe(false);
  });

  it("isn't in the swing back", () => {
    expect(swingsBack(wurm())).toBe(true);
    expect(swingsBack(wurm((w) => (w.counters.stun = 1)))).toBe(false);
    expect(swingsBack(wurm(claustrophobia))).toBe(false);
    expect(swingsBack(wurm((_, game) => (game.state.players[B]!.stepsToSkip = { combat: 1 })))).toBe(false);
  });

  it("is worth less to its controller the longer it stays", () => {
    const tapped = score(wurm());
    const once = score(wurm((w) => (w.skipsNextUntap = true)));
    expect(score(wurm((_, game) => (game.state.players[B]!.stepsToSkip = { combat: 1 })))).toBeGreaterThan(tapped + 0.5);
    const thrice = score(wurm((w) => (w.counters.stun = 3)));
    const forGood = score(wurm(claustrophobia)) - score(wurm((_, game) => void spawn(game, "Claustrophobia", A)));
    expect(once).toBeGreaterThan(tapped + 1);
    expect(thrice).toBeGreaterThan(once + 1);
    expect(forGood).toBeGreaterThan(thrice - tapped);
  });
});
