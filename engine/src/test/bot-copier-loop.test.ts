/**
 * A copy of a spell that only copies, aimed at the spell it was copied from:
 * it makes one more of itself, which asks again. Flare of Duplication under
 * Prismari, the Inspiration's storm went round 1,250 times in a bots' game on
 * random decks (`random:129-132`, seed 1, turn 39, 2026-12-21) before it was
 * stopped. What a copier copies in the end is the spell under it, so v1 aims
 * at that; v2 may go round for what each copy sets off, eight times a turn
 * (`notItselfForever`).
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController, type PlayerController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { TargetRef } from "../target.js";
import { A, B, spawn, table, toHand } from "./harness.js";

const at = (object: ObjectId): TargetRef => ({ kind: "object", object });
const nameOf = (game: Game, id: ObjectId): string => game.state.objects[id]?.cardName ?? "gone";

/** Alice's Lightning Bolt at Bob, her Twincast on it and a second Twincast on
 * the first, up to the first question: what the copy of Twincast copies. */
function copiedCopier(): Record<"bolt" | "twincast" | "second", ObjectId> & { readonly game: Game } {
  const { game } = table({ life: 40 });
  for (let i = 0; i < 4; i++) spawn(game, "Island", A);
  spawn(game, "Mountain", A);
  const bolt = toHand(game, "Lightning Bolt");
  const twincast = toHand(game, "Twincast");
  const second = toHand(game, "Twincast");
  // Dispatched, not the harness's `cast`: each has to wait on the stack.
  game.dispatch({ type: "cast-spell", player: A, card: bolt, targets: [{ kind: "player", player: B }] });
  game.dispatch({ type: "cast-spell", player: A, card: twincast, targets: [at(bolt)] });
  game.dispatch({ type: "cast-spell", player: A, card: second, targets: [at(twincast)] });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-targets");
  return { game, bolt, twincast, second };
}

const aimOf = (action: Action): ObjectId | null =>
  action.type === "choose-targets" && action.targets[0]?.kind === "object" ? action.targets[0].object : null;

/** What v2 is let aim at, asked ten times in a turn to aim at `object`. */
function tenTimes(game: Game, object: ObjectId): (ObjectId | null)[] {
  const bot = new EvalBotController(A, game.registry, {}) as unknown as {
    notItselfForever(view: unknown, action: Action): Action;
  };
  const again: Action = { type: "choose-targets", player: A, targets: [at(object)] };
  return Array.from({ length: 10 }, () => aimOf(bot.notItselfForever(game.controllerView(A), again)));
}

/** `bot` answering for Alice until the stack is empty, or `most` answers. */
function playOut(game: Game, bot: PlayerController, most: number): number {
  let answers = 0;
  while (answers < most) {
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    if (game.state.awaiting === null) break;
    game.dispatch(bot.act(game.controllerView(A)));
    answers += 1;
  }
  return answers;
}

describe("a copy of a spell that only copies", () => {
  it("is offered the spell underneath, the copier it came from and the one resolving", () => {
    const { game, bolt, twincast, second } = copiedCopier();
    const awaiting = game.state.awaiting;
    expect(awaiting?.kind === "choose-targets" ? awaiting.options[0] : []).toEqual([at(bolt), at(twincast), at(second)]);
  });

  it("is aimed by v1 at the spell underneath", () => {
    const { game } = copiedCopier();
    const bot = new HeuristicBotController(A, game.registry);
    expect(nameOf(game, aimOf(bot.act(game.controllerView(A)))!)).toBe("Lightning Bolt");
    expect(playOut(game, bot, 30)).toBeLessThan(10);
    // The Bolt, each Twincast's copy of it.
    expect(game.state.players[B].life).toBe(31);
  });

  it("is aimed by v2 at the spell underneath", () => {
    const { game } = copiedCopier();
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 40 });
    expect(nameOf(game, aimOf(bot.act(game.controllerView(A)))!)).toBe("Lightning Bolt");
    expect(playOut(game, bot, 30)).toBeLessThan(10);
    expect(game.state.players[B].life).toBe(31);
  });

  it("is left alone with nothing underneath it, so it ends", () => {
    const { game, bolt, twincast } = copiedCopier();
    // The Bolt countered meanwhile: every other target is a copier.
    game.debugMove(bolt, "graveyard");
    const bot = new HeuristicBotController(A, game.registry);
    expect(aimOf(bot.act(game.controllerView(A)))).not.toBe(twincast);
    expect(playOut(game, bot, 30)).toBeLessThan(10);
    expect(game.state.players[B].life).toBe(40);
  });

  it("goes round eight times a turn at most when it copies an ability, too", () => {
    // Rings of Brighthearth copies Lithoform Engine's ability, which copies
    // Prodigal Sorcerer's: the copy may copy the Engine's, for ever.
    const { game } = table({ life: 40 });
    for (let i = 0; i < 6; i++) spawn(game, "Island", A);
    const sorcerer = spawn(game, "Prodigal Sorcerer", A);
    const engine = spawn(game, "Lithoform Engine", A);
    spawn(game, "Rings of Brighthearth", A);
    game.state.objects[sorcerer]!.summoningSick = false;
    /** The Rings' "you may pay {2}. If you do, copy that ability." */
    const pay = (modes: readonly number[]): void => {
      game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
      game.dispatch({ type: "choose-modes", player: A, modes });
    };
    game.dispatch({ type: "activate-ability", player: A, source: sorcerer, abilityIndex: 0, targets: [{ kind: "player", player: B }] });
    const ping = game.state.zones.shared.stack[0]!;
    pay([]);
    game.dispatch({ type: "activate-ability", player: A, source: engine, abilityIndex: 0, targets: [at(ping)] });
    const copied = game.state.zones.shared.stack[1]!;
    pay([0]);
    game.advanceUntil((s) => s.awaiting?.kind === "choose-targets");
    const awaiting = game.state.awaiting;
    expect(awaiting?.kind === "choose-targets" ? awaiting.options[0] : []).toContainEqual(at(copied));
    expect(tenTimes(game, copied)).toEqual([...Array<ObjectId>(8).fill(copied), ping, ping]);
  });

  it("goes round eight times a turn at most, whatever the search says", () => {
    const { game, bolt, twincast } = copiedCopier();
    expect(tenTimes(game, twincast)).toEqual([...Array<ObjectId>(8).fill(twincast), bolt, bolt]);
  });
});
