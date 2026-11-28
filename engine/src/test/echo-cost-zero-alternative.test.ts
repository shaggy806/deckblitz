/**
 * "You may pay {0} rather than pay the echo cost for permanents you control"
 * (Thick-Skinned Goblin): `StaticAbility.echoCostMayBeZero`. Each echo
 * trigger (rule 702.30a — an `unless` marked `echoCost`) of a permanent its
 * controller controls offers a {0} beside the echo cost, paid by
 * acknowledging it (rule 118.5). Paying it isn't paying the echo cost: Shah
 * of Naar Isle's "when this creature's echo cost is paid" doesn't trigger.
 */
import { describe, expect, it } from "vitest";

import type { ScriptedController } from "../controller.js";
import { A, B, enter, hand, toStep, settle, table, zone } from "./harness.js";

/** The seat takes the option whose text matches `pick` (none: declines),
 * recording every text offered. */
const answer = (seat: ScriptedController, pick: RegExp | null) => {
  const seen: string[][] = [];
  seat.chooseModesFn = (_view, _min, _max, texts) => {
    seen.push([...(texts ?? [])]);
    const i = pick === null ? -1 : (texts ?? []).findIndex((t) => pick.test(t));
    return i < 0 ? [] : [i];
  };
  return seen;
};

/** Alice's echo creature (and the Goblin, `goblinSeat`'s), on to her next upkeep. */
const toEcho = (creature: string, goblinSeat: typeof A | typeof B | null) => {
  const t = table();
  const echo = enter(t.game, creature);
  if (goblinSeat !== null) enter(t.game, "Thick-Skinned Goblin", goblinSeat);
  toStep(t.game, "draw", B);
  return { ...t, echo };
};

describe("Thick-Skinned Goblin", () => {
  it("lets the echo be paid with {0} instead, with no mana", () => {
    const { game, a, echo } = toEcho("Ticking Gnomes", A);
    const seen = answer(a, /rather than the echo cost/);
    toStep(game, "upkeep");
    settle(game);
    expect(seen[0]).toEqual(["Pay {0} rather than the echo cost"]);
    expect(zone(game, echo)).toBe("battlefield");
  });

  it("offers it beside the echo cost, and declining both sacrifices", () => {
    const { game, a, echo } = toEcho("Ticking Gnomes", A);
    const seen = answer(a, null);
    toStep(game, "upkeep");
    settle(game);
    expect(seen[0]).toEqual(["Pay {0} rather than the echo cost"]);
    expect(zone(game, echo)).toBe("graveyard");
  });

  it("does nothing for an echo permanent its controller doesn't control", () => {
    const { game, a, echo } = toEcho("Ticking Gnomes", B);
    const seen = answer(a, /rather than the echo cost/);
    toStep(game, "upkeep");
    settle(game);
    expect(seen).toEqual([]);
    expect(zone(game, echo)).toBe("graveyard");
  });

  it("paying {0} rather than Shah of Naar Isle's echo cost isn't paying its echo cost", () => {
    const { game, a, b, echo } = toEcho("Shah of Naar Isle", A);
    const seen = answer(a, /rather than the echo cost/);
    b.chooseModesFn = () => [0];
    const before = hand(game, B).length;
    toStep(game, "upkeep");
    settle(game);
    expect(seen[0]).toEqual(["Pay {0}", "Pay {0} rather than the echo cost"]);
    expect(zone(game, echo)).toBe("battlefield");
    expect(hand(game, B).length).toBe(before);
  });

  it("Shah's own echo {0} still triggers it", () => {
    const { game, a, b, echo } = toEcho("Shah of Naar Isle", A);
    answer(a, /^Pay \{0\}$/);
    const answers = [[0], [0]];
    b.chooseModesFn = () => answers.shift() ?? [];
    const before = hand(game, B).length;
    toStep(game, "upkeep");
    settle(game);
    expect(zone(game, echo)).toBe("battlefield");
    expect(hand(game, B).length).toBe(before + 3);
  });
});
