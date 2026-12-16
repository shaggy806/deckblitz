/**
 * "For each of X target permanents, create X tokens that are copies of that
 * permanent" is one instruction, and its actions are processed at once (rule
 * 608.2f): every copy is on the battlefield for every other's entering (rule
 * 603.6a). Made one target after another, Doppelgang's Terrors of the Peaks
 * saw the Craw Wurms only where they were named first: six triggers one way
 * round, two the other (2026-12-16).
 */

import { describe, expect, it } from "vitest";

import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

describe("copies of several permanents enter at once (rule 608.2f)", () => {
  /** The most triggers Terror of the Peaks puts on the stack off `spell`. */
  function triggers(spell: string, cast: (ids: { terror: string; wurm: string }) => object, swap = false): number {
    const { game } = table({ players: 2 });
    for (const land of ["Forest", "Island", "Mountain", "Plains", "Swamp"]) lands(game, land, 4);
    const card = toHand(game, spell);
    const names = swap ? ["Craw Wurm", "Terror of the Peaks"] : ["Terror of the Peaks", "Craw Wurm"];
    const [first, second] = names.map((n) => spawn(game, n, B));
    const ids = swap ? { terror: second, wurm: first } : { terror: first, wurm: second };
    const play = Game.fromSnapshot(
      { ...game.state, eventLog: [] },
      { registry: game.registry, controllers: { [A]: new HeuristicBotController(A, game.registry), [B]: new HeuristicBotController(B, game.registry) } },
    );
    play.dispatch({ type: "cast-spell", player: A, card, ...cast(ids) } as never);
    let most = 0;
    play.advanceUntil((s) => {
      most = Math.max(most, s.zones.shared.stack.length);
      return s.zones.shared.stack.length === 0 && s.awaiting === null && s.zones.shared.battlefield.some((id) => s.objects[id].isToken);
    });
    return most;
  }
  const at = (...ids: string[]) => ids.map((object) => ({ kind: "object", object }));

  it("Doppelgang: two Terrors see each other and both Wurms, whichever is named first", () => {
    expect(triggers("Doppelgang", ({ terror, wurm }) => ({ xValue: 2, targets: at(terror, wurm) }))).toBe(6);
    expect(triggers("Doppelgang", ({ terror, wurm }) => ({ xValue: 2, targets: at(wurm, terror) }))).toBe(6);
  });

  it("Clone Legion: the Terror sees the Wurm whichever is older", () => {
    const legion = () => ({ targets: [{ kind: "player", player: B }] });
    expect(triggers("Clone Legion", legion)).toBe(1);
    expect(triggers("Clone Legion", legion, true)).toBe(1);
  });
});
