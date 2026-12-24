/**
 * Lane "rare-events" of the card check: rare slips in what becomes of a spell as it leaves the stack, in which object an ability means, and in
 * how many events something is. One block a fault, each with the number it has in the lane's list.
 */
import { describe, expect, it } from "vitest";
import { A, B, activate, cast, checkStateBased, controller, counters, destroy, lands, life, nextTurn, pickModes, ref, settle, spawn, table, toHand, toLibrary, zone } from "./harness.js";

type Game = ReturnType<typeof table>["game"];

const pass = (game: Game, player = A): void => game.dispatch({ type: "pass-priority", player });
/** Lands for anything these tests cast. */
const mana = (game: Game, player = A, n = 4): void => {
  for (const land of ["Mountain", "Plains", "Island", "Swamp"]) lands(game, land, n, player);
};

describe("N228: the cards a spell reveals and exiles are exiled at once (rules 608.2f, 603.2c)", () => {
  it("Demonic Consultation: Laelia sees the first six, then the rest, two events", () => {
    const { game, a } = table();
    lands(game, "Swamp", 1);
    const laelia = spawn(game, "Laelia, the Blade Reforged");
    const giant = toLibrary(game, "Hill Giant");
    for (let i = 0; i < 9; i += 1) toLibrary(game, "Shock");
    a.chooseCardNameFn = () => "Hill Giant";
    cast(game, toHand(game, "Demonic Consultation"));
    expect(zone(game, giant)).toBe("hand");
    expect(counters(game, laelia)).toBe(2);
  });
});
