import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, counters, enter, lands, nextTurn, registryOf, settle, spawn, table } from "./harness.js";

// The kept game ZYHGD, turn 23 (2026-12-19): with Karolina Dean, Runaway's
// {W}{U}{B}{R}{G} floating, a v2 seat cast Nick Fury from the command zone for
// {4}{W}, the payer spent the five floating mana on him, and his power-up
// ({U}{B}{R}{G} the turn he enters) was left to lands that had one source of
// black and green between them. The turn plan now also tries a move paid from
// what's untapped (`sparePool`), and keeps it where that opens a move the
// usual payment doesn't (`planTurn`'s `spared`).

const NICK = "Nick Fury, Agent of S.H.I.E.L.D.";

/** Alice's first main phase, Karolina Dean's five mana floating, Nick Fury in
 * the command zone at {4}{W}, over two Plains, two Islands, a Mountain, an
 * Arcane Signet and `more` lands. */
function board(more: readonly string[] = []): { game: Game; nick: ObjectId } {
  const { game } = table({ players: 2, commanders: [NICK] });
  game.state.players[A].commanderCastCounts = { [NICK]: 2 } as never;
  enter(game, "Karolina Dean, Runaway");
  lands(game, "Plains", 2);
  lands(game, "Island", 2);
  lands(game, "Mountain", 1);
  for (const name of more) lands(game, name, 1);
  spawn(game, "Arcane Signet");
  nextTurn(game);
  nextTurn(game);
  settle(game);
  const nick = game.state.zones.shared.command.find((id) => game.state.objects[id].cardName === NICK)!;
  return { game, nick };
}

/** Alice's turn played out by `bot`, the other seat passing. */
function playTurn(game: Game, bot: EvalBotController): Action[] {
  const turn = game.state.turn.number;
  const taken: Action[] = [];
  const ours = (s: GameState): boolean => (s.awaiting !== null ? s.awaiting.player === A : s.priority.holder === A);
  for (let i = 0; i < 200 && !game.state.result.over && game.state.turn.number === turn; i += 1) {
    if (!ours(game.state)) {
      game.advanceUntil((s) => ours(s) || s.result.over || s.turn.number !== turn);
      continue;
    }
    const action = bot.act(game.controllerView(A));
    taken.push(action);
    game.dispatch(action);
  }
  return taken;
}

describe("a move paid from what's untapped, for the move the floating mana then pays", () => {
  it("casts Nick Fury from the lands and powers him up with Karolina Dean's mana", () => {
    const { game, nick } = board();
    expect(game.state.players[A].manaPool).toHaveLength(5);
    const taken = playTurn(game, new EvalBotController(A, registryOf(game)));
    const cast = taken.find((a) => a.type === "cast-spell" && a.card === nick);
    expect(cast).toMatchObject({ type: "cast-spell", sparePool: true });
    expect(counters(game, nick)).toBe(2);
  });

  it("pays the usual way where the lands left can pay for the power-up", () => {
    const { game, nick } = board(["Swamp", "Forest"]);
    const taken = playTurn(game, new EvalBotController(A, registryOf(game)));
    const cast = taken.find((a) => a.type === "cast-spell" && a.card === nick);
    expect(cast).toMatchObject({ type: "cast-spell" });
    expect(cast !== undefined && "sparePool" in cast).toBe(false);
    expect(counters(game, nick)).toBe(2);
  });
});
