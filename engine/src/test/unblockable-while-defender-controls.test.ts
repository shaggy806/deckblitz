/**
 * "Each creature you control can't be blocked as long as defending player
 * controls an artifact land" (Tanglewalker): a `cant-be-blocked` record's
 * `ifDefender`, a `PlayerTest` of the player each creature's attack defends
 * against (rule 506.2), read as blocks are declared (rule 509.1b). Not
 * landwalk (702.14), and per attacker: at a table of four, one opponent's
 * artifact land doesn't stop another blocking.
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import { whyCannotBlock } from "../combat/eligibility.js";
import { B, C, spawn, table } from "./harness.js";

describe("Tanglewalker", () => {
  it("makes each of its controller's creatures unblockable by a defending player with an artifact land, and only by them", () => {
    const { game, a } = table({ players: 4 });
    spawn(game, "Tanglewalker");
    const bears = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant");
    spawn(game, "Seat of the Synod", C);
    spawn(game, "Island", B);
    const bobs = spawn(game, "Wall of Wood", B);
    const carols = spawn(game, "Wall of Wood", C);
    a.declareAttackersFn = () => [
      { attacker: bears, defender: C },
      { attacker: giant, defender: B },
    ];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" || s.awaiting?.kind === "blockers");
    expect(game.state.objects[bears].attacking).toBe(C);
    expect(whyCannotBlock(game.state, game.registry, C, carols, bears)).toMatch(/can't be blocked/);
    expect(whyCannotBlock(game.state, game.registry, B, bobs, giant)).toBeNull();
    // Carol's artifact land gone, her creatures may block it.
    const seat = game.state.zones.shared.battlefield.find(
      (id) => game.state.objects[id].cardName === "Seat of the Synod" && game.state.objects[id].controller === C,
    )!;
    game.state.objects[seat].controller = B;
    invalidateComputedCache();
    expect(whyCannotBlock(game.state, game.registry, C, carols, bears)).toBeNull();
    // Now Bob controls one: the giant attacking him can't be blocked.
    expect(whyCannotBlock(game.state, game.registry, B, bobs, giant)).toMatch(/can't be blocked/);
  });

  it("isn't landwalk: an artifact that isn't a land doesn't count", () => {
    const { game, a } = table();
    spawn(game, "Tanglewalker");
    const bears = spawn(game, "Grizzly Bears");
    spawn(game, "Ornithopter", B);
    const wall = spawn(game, "Wall of Wood", B);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" || s.awaiting?.kind === "blockers");
    expect(whyCannotBlock(game.state, game.registry, B, wall, bears)).toBeNull();
  });
});
