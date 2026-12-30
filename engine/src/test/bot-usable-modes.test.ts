import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

/** "Choose one or more" is tried with every mode that can be chosen, each alone
 * and a few pairs. One that only our own side offers a target for is left out
 * of all of them (`usableModesOf`): the best of the rest was never tried. */
describe("the modes a search casts a spell with", () => {
  it("are those with something across the table to aim at", () => {
    const { game } = table({ players: 2 });
    lands(game, "Bayou", 6);
    game.state.zones.perPlayer[A].hand = [];
    const ours = spawn(game, "Rhystic Study");
    const theirs = ["Gilded Lotus", "Craw Wurm", "Reliquary Tower"].map((name) => spawn(game, name, B));
    const casualties = toHand(game, "Casualties of War");
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(action).toMatchObject({ type: "cast-spell", card: casualties });
    const aimed = action.type === "cast-spell" ? (action.targets ?? []).flat().map((t) => (t?.kind === "object" ? t.object : t)) : [];
    expect(new Set(aimed)).toEqual(new Set(theirs));
    expect(aimed).not.toContain(ours);
  });
});
