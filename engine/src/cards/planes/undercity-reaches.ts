import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Undercity Reaches",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: "Whenever a creature deals combat damage to a player, its controller may draw a card.\nWhenever chaos ensues, you have no maximum hand size for the rest of the game.",
  triggered: [
    {
      trigger: { on: "deals-combat-damage-to-player", who: "any", filter: { type: "creature" } },
      targets: [],
      // "Its controller may": the creature's controller chooses and draws.
      effect: { kind: "each-player-may", who: "trigger-controller", prompt: "Draw a card?", effect: { kind: "draw", amount: 1 } },
      resolve: null,
      text: "Whenever a creature deals combat damage to a player, its controller may draw a card.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "player-effect", duration: "permanent", noMaxHandSize: "you" },
      resolve: null,
      text: "Whenever chaos ensues, you have no maximum hand size for the rest of the game.",
    },
  ],
});
