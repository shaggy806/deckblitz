/**
 * A look-ahead whose time is up stops inside a step, not only between two
 * (`interruptWith`, `work-meter.ts`, 2026-12-23). Three Exalted Sunborns and
 * four Nesting Dovehawks made one populate a thousand Dovehawks, each of them
 * triggering for each: a bot's look-ahead was still in that step 25 minutes
 * later, and so was the game. Those share one object since (2026-12-24): forty
 * Soul Wardens, whose triggers are each an ability of their own, are the long
 * step here.
 */

import { describe, expect, it } from "vitest";

import { rollout, rolloutAborted, withRolloutDeadline } from "../bot/simulate.js";
import { Game } from "../game.js";
import { workClock } from "../work-meter.js";
import { A, spawn, table, tokensNamed } from "./harness.js";

/** Alice with a Soul Warden, and forty more made of it at one go on a copy of
 * the game: each sees every one enter. */
function hatching() {
  const { game } = table({ deck: "Plains" });
  const warden = spawn(game, "Soul Warden");
  const hatch = (): Game => {
    const copy = Game.fromSnapshot(game.snapshot(), { registry: game.registry });
    copy.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 40 }, [{ kind: "object", object: warden }]);
    return copy;
  };
  return { game, hatch };
}

describe("a look-ahead in the middle of a long step", () => {
  it("stops there when its time is up", () => {
    const { hatch } = hatching();
    const before = workClock();
    hatch();
    const whole = workClock() - before;
    const from = workClock();
    const ended = withRolloutDeadline(from + whole / 10, workClock, () => rollout(hatch));
    expect(ended).toBeNull();
    expect(rolloutAborted()).toBe(true);
    expect(workClock() - from).toBeLessThan(whole / 2);
  });

  it("is played out with time enough, and with none set", () => {
    const { hatch } = hatching();
    const made = (after: Game | null): number => (after === null ? 0 : tokensNamed(after, "Soul Warden"));
    expect(made(withRolloutDeadline(workClock() + 1e9, workClock, () => rollout(hatch)))).toBe(40);
    expect(made(rollout(hatch))).toBe(40);
    expect(rolloutAborted()).toBe(false);
  });

  it("leaves the real game nothing to stop for", () => {
    const { game, hatch } = hatching();
    withRolloutDeadline(workClock() + 1, workClock, () => rollout(hatch));
    withRolloutDeadline(workClock() - 1, workClock, () => {
      game.debugApplyEffect(A, { kind: "create-token", token: "Bird Token", count: 90 });
    });
    expect(tokensNamed(game, "Bird Token")).toBe(90);
  });
});
