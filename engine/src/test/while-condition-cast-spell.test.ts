/**
 * "Whenever a player casts a spell during their turn": a `whileCondition`
 * (part of the trigger condition, rule 603.1) read of `"that-player"` — the
 * caster the `cast-spell` event names — as it is of a `draws` trigger's
 * drawer (The Council of Four's first ability).
 */
import { describe, expect, it } from "vitest";
import { defineCard } from "../cards/define.js";
import { cast, lands, ref, settle, spawn, table, toHand, tokensNamed, B, A } from "./harness.js";

const WATCHER = "Test Turn Watcher";
const watcher = defineCard({
  name: WATCHER,
  manaCost: "{0}",
  types: ["artifact"],
  text: "Whenever a player casts a spell during their turn, you create a 2/2 white Knight creature token.",
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any" },
      whileCondition: { kind: "of-player", player: "that-player", condition: { kind: "your-turn" } },
      targets: [],
      effect: { kind: "create-token", token: "2/2 White Knight Token", count: 1 },
      resolve: null,
      text: "Whenever a player casts a spell during their turn, you create a 2/2 white Knight creature token.",
    },
  ],
});

describe("of-player that-player in a cast-spell trigger's while condition", () => {
  it("holds for a spell its caster casts on their own turn", () => {
    const { game } = table({ ownRegistry: true });
    game.registry.register(watcher);
    spawn(game, WATCHER);
    cast(game, toHand(game, "Ornithopter"));
    expect(tokensNamed(game, "2/2 White Knight Token", A)).toBe(1);
  });

  it("doesn't for an opponent's spell on your turn", () => {
    const { game, b } = table({ ownRegistry: true });
    game.registry.register(watcher);
    spawn(game, WATCHER);
    lands(game, "Mountain", 1, B);
    b.chooseTargetsFn = (_v, _s, _specs, legal) => legal.map((slot) => slot[0] ?? null);
    cast(game, toHand(game, "Ornithopter"), { settle: false });
    game.advanceUntil((s) => s.priority.holder === B && s.zones.shared.stack.length === 1);
    cast(game, toHand(game, "Shock", B), { player: B, targets: [ref(A)], settle: false });
    settle(game);
    expect(tokensNamed(game, "2/2 White Knight Token", A)).toBe(1);
  });
});
