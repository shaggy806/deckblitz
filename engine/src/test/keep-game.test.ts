/**
 * A game a bot tool plays is kept and plays again as it was
 * (`scripts/keep-game.mjs`): what the tools' games are worth keeping for.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// @ts-expect-error a plain script, without types
import { finishGame, keepGame } from "../../scripts/keep-game.mjs";
import * as engine from "../index.js";
import type { Game } from "../index.js";

const seats = [engine.asPlayerId("alice"), engine.asPlayerId("bob")] as const;

/** Two quick bots at 8 life, and the options the game is made with. */
const dealt = () => {
  const registry = engine.createDefaultRegistry();
  const decks = engine.SAMPLE_DECKS.slice(0, 2);
  return {
    seed: 11,
    registry,
    mulligans: true,
    rules: { ...engine.COMMANDER_RULES, startingLife: 8 },
    controllers: Object.fromEntries(seats.map((p) => [p, new engine.HeuristicBotController(p, registry)])),
    decks: seats.map((player, i) => ({ player, cards: decks[i]!.cards, commanders: decks[i]!.commanders })),
  };
};

/** The game kept as a tool keeps it, taken as far as `play` takes it, and its file read back. */
const kept = (play: (game: Game) => void) => {
  const into = mkdtempSync(join(tmpdir(), "keep-game-"));
  try {
    const game: Game = keepGame(engine, "a test", dealt());
    play(game);
    const file = finishGame(into);
    return { game, record: JSON.parse(gunzipSync(readFileSync(file!)).toString("utf8")) };
  } finally {
    rmSync(into, { recursive: true, force: true });
  }
};

describe("a tool's game, kept", () => {
  it("plays again to the same end, with a row for every turn", () => {
    const { game, record } = kept((g) => g.advance());
    expect(game.state.result.over).toBe(true);
    expect(record.exact).toBe(true);
    expect(record.end).toMatchObject({ reason: "over", winner: game.winner, digest: engine.stateDigest(game.state) });
    expect(record.turns.map((t: { turn: number }) => t.turn)).toEqual(Array.from({ length: game.state.turn.number }, (_, i) => i + 1));
    expect(Object.keys(record.turns[0].seats)).toEqual([...seats]);
    // Played as it is without anyone keeping it.
    const plain = engine.Game.create(dealt());
    plain.advance();
    expect(engine.stateDigest(plain.state)).toBe(record.end.digest);
  });

  it("stopped at a turn, goes as far as it went", () => {
    const { record } = kept((g) => g.advanceUntil((s) => s.turn.number > 4));
    expect(record.exact).toBe(true);
    expect(record.end).toMatchObject({ reason: "left", winner: null, turn: 5 });
  });
});
