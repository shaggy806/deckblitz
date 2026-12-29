/**
 * An attack that wins against the blocks the bot imagines and not against the
 * ones it meets is tried with those left at home too (`attackClimbed`'s check
 * against the real blocks). The climb stops adding attackers once what it
 * imagines gives it the win, and only fewer were tried after: four attackers
 * went where the fifth was the kill, turn after turn (kept game CHU9L-1 turn
 * 38, 2026-12-28).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import { A, B, spawn, table } from "./harness.js";

/** Alice's `mine` beside bob's `theirs`, nobody with a card in hand. */
const duel = (mine: readonly string[], theirs: readonly string[], life: number, ours = 21): Game => {
  const { game } = table({ life: 40 });
  for (const player of [A, B]) {
    const own = game.state.zones.perPlayer[player];
    for (const id of own.hand) game.state.objects[id]!.zone = "library";
    own.library.push(...own.hand);
    own.hand.length = 0;
  }
  for (const name of mine) spawn(game, name, A);
  for (const name of theirs) spawn(game, name, B);
  game.state.players[A].life = ours;
  game.state.players[B].life = life;
  return game;
};

/** The turn played by v2 on both sides: who attacked, and what bob is left on. */
const played = (game: Game): { readonly sent: string[]; readonly left: number } => {
  const seats = { [A]: new EvalBotController(A, game.registry), [B]: new EvalBotController(B, game.registry) };
  let sent: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    game.advanceUntil((s) => s.result.over || s.awaiting !== null || s.priority.holder !== null || s.turn.number > 1);
    if (game.state.result.over || game.state.turn.number > 1) break;
    const player = game.state.awaiting?.player ?? game.state.priority.holder!;
    const action = seats[player]!.act(game.controllerView(player));
    if (action.type === "declare-attackers") sent = action.attackers.map((d) => game.state.objects[d.attacker]!.cardName).sort();
    game.dispatch(action);
  }
  return { sent, left: game.state.result.over ? 0 : game.state.players[B].life };
};

describe("an attack that wins only against the blocks imagined", () => {
  it("takes the two who would have stayed home, and wins", () => {
    const mine = ["Stampeding Rhino", "Charging Badger", "Hill Giant", "Garruk's Companion", "Centaur Courser"];
    const { sent, left } = played(duel(mine, ["Elvish Mystic", "Wind Drake", "Centaur Courser", "Ajani's Pridemate"], 4));
    expect(sent).toEqual([...mine].sort());
    expect(left).toBe(0);
  });

  it("takes everyone over a wider board, and wins", () => {
    const mine = ["Colossal Dreadmaw", "Hill Giant", "Giant Spider", "Hill Giant", "Air Elemental", "Boggart Brute"];
    const { sent, left } = played(duel(mine, ["Elvish Mystic", "Centaur Courser", "Elvish Mystic", "Typhoid Rats"], 11, 24));
    expect(sent).toHaveLength(mine.length);
    expect(left).toBe(0);
  });

  it("still leaves home who is needed there", () => {
    // Everyone sent would be the end of alice, on 3 life, to what bob has left.
    const { sent } = played(duel(["Colossal Dreadmaw", "Hill Giant", "Giant Spider"], ["Craw Wurm", "Craw Wurm", "Air Elemental"], 30, 3));
    expect(sent).not.toContain("Giant Spider");
  });
});
