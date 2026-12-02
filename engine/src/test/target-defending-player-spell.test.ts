/**
 * "Target creature defending player controls" on a spell, which has no
 * attacking creature to name a defending player by: any defending player,
 * its caster choosing by the target (rule 508.5a) — during the combat phase
 * every opponent of the attacking player (506.2, 802.2), and nobody outside
 * it. Yare is the proving card: +3/+0 and two more blocks this turn.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, C, cast, lands, pt, ref, spawn, table, toHand } from "./harness.js";

const toAttackers = (game: Game, by: PlayerId): void => {
  game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.awaiting === null && s.priority.holder === by);
};

const canTarget = (game: Game, player: PlayerId, card: ObjectId, target: ObjectId): boolean =>
  game.canDispatch({ type: "cast-spell", player, card, targets: [ref(target)] }) === null;

describe("Yare", () => {
  it("the defending player's creature gets +3/+0 and blocks three attackers", () => {
    const { game, a, b } = table();
    const attackers = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Plains", 3, B);
    const yare = toHand(game, "Yare", B);
    a.declareAttackersFn = () => attackers.map((attacker) => ({ attacker, defender: B }));
    b.declareBlockersFn = () => attackers.map((attacker) => ({ blocker: wall, attacker }));
    toAttackers(game, B);
    cast(game, yare, { player: B, targets: [ref(wall)], settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "blockers");
    expect(pt(game, wall)).toEqual({ power: 3, toughness: 8 });
    const offer = game.legalActions(B).find((o) => o.kind === "declare-blockers");
    expect(offer?.kind === "declare-blockers" ? offer.eligible.find((e) => e.blocker === wall)?.maxBlocks : undefined).toBe(3);
  });

  it("reaches no creature of the attacking player, and none outside combat", () => {
    const { game, a } = table();
    const attacker = spawn(game, "Grizzly Bears");
    const mine = spawn(game, "Hill Giant");
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Plains", 3);
    const yare = toHand(game, "Yare");
    // Precombat main: no defending player yet.
    expect(canTarget(game, A, yare, wall)).toBe(false);
    a.declareAttackersFn = () => [{ attacker, defender: B }];
    toAttackers(game, A);
    expect(canTarget(game, A, yare, wall)).toBe(true);
    expect(canTarget(game, A, yare, mine)).toBe(false);
  });

  it("at a 4-player table, any opponent of the attacking player is a defending player (802.2)", () => {
    const { game, a } = table({ players: 4 });
    const attacker = spawn(game, "Grizzly Bears");
    const mine = spawn(game, "Hill Giant");
    const carols = spawn(game, "Wall of Stone", C);
    lands(game, "Plains", 3, C);
    const yare = toHand(game, "Yare", C);
    a.declareAttackersFn = () => [{ attacker, defender: B }];
    toAttackers(game, A);
    game.dispatch({ type: "pass-priority", player: A });
    game.advanceUntil((s) => s.priority.holder === C || s.turn.step !== "declare-attackers");
    expect(game.state.turn.step).toBe("declare-attackers");
    expect(canTarget(game, C, yare, carols)).toBe(true);
    expect(canTarget(game, C, yare, mine)).toBe(false);
  });
});
