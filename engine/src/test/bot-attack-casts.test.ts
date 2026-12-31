/**
 * Spells kept for an attack that pays for them (`bot/attack-casts.ts`): Fire
 * Lord Azula copies what is cast while she is attacking.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, C, table } from "./harness.js";

/** Azula out for Alice with six lands, `hand` in hand; Bob has a Serra Angel to block with. */
function board(hand: readonly string[], sick = false): Game {
  // A library worth drawing from.
  const { game } = table({ life: 40, players: 4, deck: "Air Elemental" });
  for (const player of game.state.turnOrder) {
    const own = game.state.zones.perPlayer[player];
    for (const id of own.hand) game.state.objects[id]!.zone = "library";
    own.library.push(...own.hand);
    own.hand.length = 0;
  }
  for (const land of ["Island", "Island", "Swamp", "Mountain", "Mountain", "Mountain"]) game.debugSpawn(land, A);
  game.debugSpawn("Fire Lord Azula", A, "battlefield", { summoningSick: sick });
  game.debugSpawn("Serra Angel", B, "battlefield", { summoningSick: false });
  for (const name of hand) game.debugSpawn(name, A, "hand");
  return game;
}

/** What Alice does until her turn is over, each with the step it was in. */
function turn(game: Game): readonly string[] {
  const bot = new EvalBotController(A, game.registry);
  const did: string[] = [];
  const { number } = game.state.turn;
  for (let i = 0; i < 60; i += 1) {
    game.advanceUntil((s) => s.turn.number !== number || s.result.over || s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A));
    if (game.state.turn.number !== number || game.state.result.over) break;
    const action = bot.act(game.controllerView(A));
    const { card } = action as { readonly card?: ObjectId };
    if (action.type !== "pass-priority") did.push(`${game.state.turn.step} ${action.type} ${card === undefined ? "" : game.state.objects[card]!.cardName}`);
    game.dispatch(action);
  }
  return did;
}
const inHand = (game: Game): number => game.state.zones.perPlayer[A].hand.length;

describe("Fire Lord Azula", () => {
  it("attacks before her spells are cast, and has them copied", () => {
    const game = board(["Big Score", "Opt", "Mountain"]);
    const did = turn(game);
    const attack = did.findIndex((step) => step.startsWith("declare-attackers declare-attackers"));
    const casts = did.flatMap((step, i) => (/cast-spell/.test(step) ? [i] : []));
    expect(attack, did.join("\n")).toBeGreaterThanOrEqual(0);
    expect(casts.length).toBeGreaterThan(0);
    expect(casts[0], did.join("\n")).toBeGreaterThan(attack);
    // Big Score twice, for a card discarded once.
    expect(inHand(game)).toBeGreaterThanOrEqual(4);
  });

  it("goes at a player who can't block her", () => {
    const game = board(["Lightning Strike", "Opt"]);
    game.debugSpawn("Serra Angel", C, "battlefield", { summoningSick: false });
    turn(game);
    const lives = game.state.turnOrder.slice(1).map((p) => game.state.players[p].life);
    expect(Math.min(...lives)).toBeLessThan(40);
  });

  it("isn't waited for on the turn she comes down", () => {
    const game = board(["Big Score", "Opt"], true);
    const did = turn(game);
    expect(did.some((step) => step.startsWith("precombat-main") && /cast-spell/.test(step)), did.join("\n")).toBe(true);
  });
});
