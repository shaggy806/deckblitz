import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Stronghold Furnace",
  colors: [],
  types: ["plane"],
  subtypes: ["Rath"],
  text: "If a source would deal damage to a permanent or player, it deals double that damage instead.\nWhenever chaos ensues, Stronghold Furnace deals 1 damage to any target.",
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "would-deal-damage", instead: { modify: { times: 2 } } },
      text: "If a source would deal damage to a permanent or player, it deals double that damage instead.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["any-target"],
      effect: { kind: "damage", amount: 1, target: 0 },
      resolve: null,
      text: "Whenever chaos ensues, Stronghold Furnace deals 1 damage to any target.",
    },
  ],
});
