/**
 * "Target nonblack creature that entered since your last turn ended"
 * (Premature Burial): a `journaled` filter clause over the journal's
 * `entered` entries in the window `"since-your-last-turn"` — the turns after
 * your most recent one before this, this turn included — for the creature in
 * its current stint (rule 400.7).
 */
import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { B, C, cast, enter, lands, nextTurn, ref, settle, table, toHand, zone } from "./harness.js";

/** A creature entering under `player`'s control now, the entry announced. */
const arrive = (game: Game, name: string, player = B): ObjectId => enter(game, name, player);

const burial = (game: Game, target: ObjectId): void => {
  lands(game, "Swamp", 2);
  cast(game, toHand(game, "Premature Burial"), { targets: [ref(target)] });
  settle(game);
};

describe("Premature Burial", () => {
  it("destroys a nonblack creature that entered during an opponent's turn since your last", () => {
    const { game } = table();
    nextTurn(game); // B's turn 2
    const bears = arrive(game, "Grizzly Bears");
    nextTurn(game); // A's turn 3
    burial(game, bears);
    expect(zone(game, bears)).toBe("graveyard");
  });

  it("…and one that entered this turn", () => {
    const { game } = table();
    nextTurn(game);
    nextTurn(game);
    const bears = arrive(game, "Grizzly Bears");
    burial(game, bears);
    expect(zone(game, bears)).toBe("graveyard");
  });

  it("can't target one that entered during your last turn, or before", () => {
    const { game } = table();
    const bears = arrive(game, "Grizzly Bears"); // turn 1, A's
    nextTurn(game);
    nextTurn(game); // A's turn 3: turn 1 was A's last
    expect(() => burial(game, bears)).toThrow();
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("can't target a black creature", () => {
    const { game } = table();
    nextTurn(game);
    const zombie = arrive(game, "Walking Corpse");
    nextTurn(game);
    expect(() => burial(game, zombie)).toThrow();
  });

  it("counts every opponent's turn since yours at four players", () => {
    const { game } = table({ players: 4 });
    nextTurn(game); // B
    const bears = arrive(game, "Grizzly Bears", B);
    nextTurn(game); // C
    const giant = arrive(game, "Hill Giant", C);
    nextTurn(game); // D
    nextTurn(game); // A
    burial(game, bears);
    expect(zone(game, bears)).toBe("graveyard");
    burial(game, giant);
    expect(zone(game, giant)).toBe("graveyard");
    expect(game.state.turn.number).toBe(5);
  });
});
