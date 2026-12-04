/**
 * Rule 800.4g: "If an object requires a player who has left the game to make
 * a choice other than whether to pay a cost, the controller of the object
 * chooses another player to make that choice. If the original choice was to
 * be made by an opponent of the controller of the object, that player chooses
 * another opponent if possible." With two opponents left to pick from, the
 * controller is asked which (`Game.askStandIn`); with one, it's theirs.
 */

import { describe, expect, it } from "vitest";

import type { PlayerId } from "../primitives.js";
import { B, C, D, settle, spawn, table, toGraveyard, zone } from "./harness.js";

describe("a departed player's choice (rule 800.4g)", () => {
  // O-Kagachi Made Manifest: "Whenever it attacks, defending player chooses
  // a nonland card in your graveyard. Return that card to your hand." Bob
  // concedes with the trigger on the stack.
  function attackBob(players: 3 | 4) {
    const t = table({ players });
    const dragon = spawn(t.game, "O-Kagachi Made Manifest");
    const bolt = toGraveyard(t.game, "Lightning Bolt");
    toGraveyard(t.game, "Giant Growth");
    const asked: PlayerId[] = [];
    for (const [seat, player] of [[t.c, C], ...(t.d === undefined ? [] : [[t.d, D] as const])] as const) {
      seat.chooseFromZoneFn = (_view, eligible) => {
        asked.push(player);
        return eligible.filter((id) => id === bolt);
      };
    }
    t.a.declareAttackersFn = () => [{ attacker: dragon, defender: B }];
    t.game.advanceUntil(
      (s) => s.turn.step === "declare-attackers" && s.zones.shared.stack.length > 0 && s.awaiting === null,
    );
    t.game.concede(B);
    return { ...t, bolt, asked };
  }

  it("asks the controller which of two opponents makes it", () => {
    const { game, a, bolt, asked } = attackBob(4);
    const offered: (readonly (PlayerId | null)[] | undefined)[] = [];
    a.chooseModesFn = (view) => {
      const offer = view.legalActions().find((o) => o.kind === "choose-modes");
      offered.push(offer?.kind === "choose-modes" ? offer.modePlayers : undefined);
      return [1];
    };
    settle(game);
    expect(offered).toEqual([[C, D]]);
    expect(asked).toEqual([D]);
    expect(zone(game, bolt)).toBe("hand");
  });

  it("asks nothing with one opponent left to make it", () => {
    const { game, a, bolt, asked } = attackBob(3);
    let modes = 0;
    a.chooseModesFn = () => {
      modes += 1;
      return [0];
    };
    settle(game);
    expect(modes).toBe(0);
    expect(asked).toEqual([C]);
    expect(zone(game, bolt)).toBe("hand");
  });
});
