import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Paliano",
  colors: [],
  types: ["plane"],
  subtypes: ["Fiora"],
  text: "When one or more creatures you control deal combat damage to a player, if there is no monarch, you become the monarch.\nWhenever chaos ensues, create a 1/1 black Assassin creature token with deathtouch and haste.",
  triggered: [
    {
      trigger: { on: "deals-damage-batch", who: "you-control", filter: { type: "creature" }, combat: true },
      condition: { kind: "monarch", who: "nobody" },
      targets: [],
      effect: { kind: "become-monarch" },
      resolve: null,
      text: "When one or more creatures you control deal combat damage to a player, if there is no monarch, you become the monarch.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Assassin Token", count: 1 },
      resolve: null,
      text: "Whenever chaos ensues, create a 1/1 black Assassin creature token with deathtouch and haste.",
    },
  ],
});
