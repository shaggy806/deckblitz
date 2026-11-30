/**
 * A trigger's "that many" (`{ triggerValue: true }`) read by a
 * `search-library`'s `then`, which runs after the search's decision is
 * answered — so the value has to travel with the decision, as it does for
 * `look-and-choose`'s `then` (`thenTriggerValue`).
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import { A, cast, life, pickFromZone, spawn, table, toHand, toLibrary, zone } from "./harness.js";

const WATCHER = "Test Search Then Watcher";
const watcher = defineCard({
  name: WATCHER,
  types: ["enchantment"],
  text: "Whenever you gain life, search your library for a basic land card, put it into your hand, then shuffle. Then you lose that much life.",
  triggered: [
    {
      trigger: { on: "gains-life", who: "you" },
      targets: [],
      effect: {
        kind: "search-library",
        filter: { type: "land", supertype: "basic" },
        destination: "hand",
        min: 0,
        max: 1,
        then: { kind: "lose-life", amount: { triggerValue: true }, who: "you" },
      },
      resolve: null,
      text: "Whenever you gain life, search your library for a basic land card, put it into your hand, then shuffle. Then you lose that much life.",
    },
  ],
});

const SALVE = "Test Search Then Salve";
const salve = defineCard({
  name: SALVE,
  manaCost: "{0}",
  types: ["sorcery"],
  text: "You gain 3 life.",
  targets: [],
  effect: { kind: "gain-life", amount: 3 },
});

describe("a search-library's then reads the trigger's that many", () => {
  it("loses as much life as was gained", () => {
    const { game, a } = table({ ownRegistry: true });
    game.registry.register(watcher);
    game.registry.register(salve);
    spawn(game, WATCHER);
    const forest = toLibrary(game, "Forest");
    pickFromZone(a, forest);
    cast(game, toHand(game, SALVE));
    expect(zone(game, forest)).toBe("hand");
    expect(life(game, A)).toBe(20);
  });
});
