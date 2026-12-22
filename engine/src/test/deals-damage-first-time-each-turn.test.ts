/**
 * "Whenever a creature deals damage to one or more players for the first time
 * each turn" — the timing wrapper (`firstTimeEachTurn`, `nthEachTurn`) on a
 * `deals-damage` trigger, counted in `Game.timingCount` by damage event: the
 * journal's `damage` entries this source dealt this turn, in this stint, that
 * the trigger would have fired for, all it deals at once one event (rule
 * 603.2c, their shared `seq`). Stensia is the one card that prints it
 * (`planes-E.test.ts`); these are its other shapes.
 */
import { describe, expect, it } from "vitest";

import type { TriggerSpec } from "../abilities.js";
import { defineCard } from "../cards/define.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { timingCountable } from "../trigger-events.js";
import { A, B, attack, counters, enter, life, nextTurn, ref, settle, spawn, table } from "./harness.js";

/** A table with "Whenever …, put a charge counter on this" of alice's: how
 * often it fired is how many it has. */
const watching = (trigger: TriggerSpec) => {
  const t = table({ ownRegistry: true });
  t.game.registry.register(
    defineCard({
      name: "Test Watcher",
      manaCost: "{0}",
      colors: [],
      types: ["enchantment"],
      text: "Whenever …, put a charge counter on this.",
      triggered: [
        {
          trigger,
          targets: [],
          effect: { kind: "add-counter", target: "source", counter: "charge", amount: 1 },
          resolve: null,
          text: "Whenever …, put a charge counter on this.",
        },
      ],
    }),
  );
  const watcher = enter(t.game, "Test Watcher");
  return { ...t, fired: (): number => counters(t.game, watcher, "charge") };
};

const hit = (game: Game, source: ObjectId, target: ObjectId | PlayerId, amount = 1): void => {
  game.debugApplyEffect(A, { kind: "damage", amount, target: 0 }, [ref(target)], { source });
  settle(game);
};

describe("deals damage for the first time each turn", () => {
  it("each source has its own first time, whatever it dealt it to", () => {
    const { game, fired } = watching({ on: "deals-damage", who: "you-control", firstTimeEachTurn: true });
    const one = spawn(game, "Hill Giant");
    const two = spawn(game, "Hill Giant");
    const theirs = spawn(game, "Colossal Dreadmaw", B);
    hit(game, one, theirs);
    expect(fired()).toBe(1);
    hit(game, one, B);
    expect(fired()).toBe(1);
    hit(game, two, B);
    expect(fired()).toBe(2);
    hit(game, theirs, A);
    expect(fired()).toBe(2);
    nextTurn(game);
    hit(game, one, B);
    expect(fired()).toBe(3);
  });

  it("counts only the damage the trigger watches for: to an opponent, in combat, the second time", () => {
    const opponent = watching({ on: "deals-damage", who: "any", to: "opponent", batched: true, firstTimeEachTurn: true });
    const giant = spawn(opponent.game, "Hill Giant");
    hit(opponent.game, giant, A);
    expect(opponent.fired()).toBe(0);
    hit(opponent.game, giant, B);
    hit(opponent.game, giant, B);
    expect(opponent.fired()).toBe(1);

    const combat = watching({ on: "deals-damage", who: "any", to: "player", batched: true, combat: true, firstTimeEachTurn: true });
    const bear = spawn(combat.game, "Grizzly Bears");
    hit(combat.game, bear, B);
    expect(combat.fired()).toBe(0);
    attack(combat.game, combat.a, [bear]);
    expect(combat.fired()).toBe(1);

    const second = watching({ on: "deals-damage", who: "any", to: "player", batched: true, nthEachTurn: 2 });
    const striker = spawn(second.game, "Hearthfire Hobgoblin");
    attack(second.game, second.a, [striker]);
    expect(life(second.game, B)).toBe(16);
    expect(second.fired()).toBe(1);
  });

  it("everything a source deals at once is one time, and a new object has a first time of its own", () => {
    const { game, fired } = watching({ on: "deals-damage", who: "any", nthEachTurn: 2 });
    const giant = spawn(game, "Hill Giant");
    spawn(game, "Colossal Dreadmaw", B);
    const sweep = (): void => {
      game.debugApplyEffect(
        A,
        {
          kind: "sequence",
          simultaneous: true,
          effects: [
            { kind: "damage-all", filter: { type: "creature" }, amount: 1 },
            { kind: "damage", amount: 1, who: "each-player" },
          ],
        },
        [],
        { source: giant },
      );
      settle(game);
    };
    sweep();
    expect(fired()).toBe(0);
    // Blinked, it's a new object (rule 400.7): this is its first.
    game.debugApplyEffect(A, { kind: "flicker", target: 0 }, [ref(giant)]);
    settle(game);
    sweep();
    expect(fired()).toBe(0);
    sweep();
    expect(fired()).toBe(1);
  });

  it("the wrapper counts it where it fires once a damage event and asks nothing of the amount or a permanent", () => {
    const first = { on: "deals-damage", who: "any", firstTimeEachTurn: true } as const;
    expect(timingCountable(first)).toBe(true);
    expect(timingCountable({ ...first, to: "player", batched: true })).toBe(true);
    expect(timingCountable({ ...first, to: "player" })).toBe(false);
    expect(timingCountable({ ...first, to: "creature", batched: true })).toBe(false);
    expect(timingCountable({ ...first, atLeast: 3 })).toBe(false);
    expect(timingCountable({ ...first, toItsTarget: true })).toBe(false);
    expect(timingCountable({ ...first, who: "attached" })).toBe(false);
  });
});
