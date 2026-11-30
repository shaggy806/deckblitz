import { describe, expect, it } from "vitest";

import type { PlayerId } from "../primitives.js";
import { A, B, C, cast, lands, settle, spawn, table, toHand, toLibrary, zone } from "./harness.js";

/**
 * A player who leaves the game while a resolution still has something to ask
 * of them (rules 800.4f-h). A decision already put to them can't be open as
 * they leave: a concession waits for it (`whyCannotConcede`), and state-based
 * actions never run with a decision open. What can happen is a player
 * leaving while another player answers, with their own question still to come
 * in the same resolution: it isn't asked.
 */
describe("a player who leaves with a decision still owed in the resolution", () => {
  it("is never asked to pay a cost (rule 800.4f): 'unless any player pays' goes on past them", () => {
    // Rhystic Tutor: "Unless any player pays {2}, search your library…".
    // Each player is asked in turn from alice; carol concedes while bob is.
    const { game, a, b, c } = table({ players: 3 });
    lands(game, "Swamp", 5);
    lands(game, "Island", 2, B);
    lands(game, "Island", 2, C);
    const prize = toLibrary(game, "Lightning Bolt");
    const asked: PlayerId[] = [];
    a.chooseModesFn = () => {
      asked.push(A);
      return [];
    };
    b.chooseModesFn = () => {
      asked.push(B);
      game.concede(C);
      return [];
    };
    c.chooseModesFn = () => {
      asked.push(C);
      return [0];
    };
    a.chooseFromZoneFn = (_view, eligible) => eligible.filter((id) => id === prize);
    cast(game, toHand(game, "Rhystic Tutor"));
    settle(game);
    expect(asked).toEqual([A, B]);
    expect(zone(game, prize)).toBe("hand");
  });

  it("isn't asked what 'each player' sacrifices once they've left", () => {
    // Innocent Blood: "Each player sacrifices a creature of their choice."
    const { game, a, c } = table({ players: 3 });
    lands(game, "Swamp", 1);
    const mine = spawn(game, "Grizzly Bears");
    spawn(game, "Hill Giant");
    spawn(game, "Grizzly Bears", B);
    spawn(game, "Grizzly Bears", C);
    spawn(game, "Hill Giant", C);
    const asked: PlayerId[] = [];
    a.chooseSacrificesFn = (_view, eligible, count) => {
      asked.push(A);
      game.concede(C);
      return eligible.filter((id) => id === mine).slice(0, count);
    };
    c.chooseSacrificesFn = (_view, eligible, count) => {
      asked.push(C);
      return eligible.slice(0, count);
    };
    cast(game, toHand(game, "Innocent Blood"));
    settle(game);
    expect(asked).toEqual([A]);
    expect(zone(game, mine)).toBe("graveyard");
    expect(game.state.players[C].hasLost).toBe(true);
  });

  it("doesn't vote once they've left (Council's Judgment)", () => {
    const { game, a, b, c } = table({ players: 3 });
    lands(game, "Plains", 3);
    const bobs = spawn(game, "Grizzly Bears", B);
    const asked: PlayerId[] = [];
    const voteFor = (who: PlayerId, leaving?: PlayerId) => (_view: unknown, eligible: readonly string[]) => {
      asked.push(who);
      if (leaving !== undefined) game.concede(leaving);
      return eligible.filter((id) => id === bobs);
    };
    a.choosePermanentsFn = voteFor(A, C) as typeof a.choosePermanentsFn;
    b.choosePermanentsFn = voteFor(B) as typeof b.choosePermanentsFn;
    c.choosePermanentsFn = voteFor(C) as typeof c.choosePermanentsFn;
    cast(game, toHand(game, "Council's Judgment"));
    settle(game);
    expect(asked).toEqual([A, B]);
    expect(zone(game, bobs)).toBe("exile");
  });
  it("loses to state-based actions only once the resolution asking them is done (rule 704.3)", () => {
    // Bob is at 0 life under carol's Abyssal Persecutor ("your opponents
    // can't lose the game"); carol concedes while alice answers Rhystic
    // Tutor's "unless any player pays". Bob is still asked: no state-based
    // action is performed in the middle of a resolution.
    const { game, a, b } = table({ players: 3 });
    spawn(game, "Abyssal Persecutor", C);
    game.state.players[B].life = 0;
    lands(game, "Swamp", 5);
    lands(game, "Island", 2, B);
    const asked: PlayerId[] = [];
    a.chooseModesFn = () => {
      asked.push(A);
      game.concede(C);
      return [];
    };
    b.chooseModesFn = () => {
      asked.push(B);
      expect(game.state.players[B].hasLost).toBe(false);
      return [];
    };
    cast(game, toHand(game, "Rhystic Tutor"));
    settle(game);
    expect(asked).toEqual([A, B]);
    expect(game.state.players[B].hasLost).toBe(true);
  });
});
