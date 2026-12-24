import { defineCard } from "../define.js";

const TEXT = "Whenever a creature you control deals combat damage to an opponent, you may draw a card.";

// One card per creature, not per point of damage (its ruling). Combat damage
// redirected to the creature's own controller (Mirror Strike) is dealt to no
// opponent (rules 614.9, 102.2).
export default defineCard({
  name: "Coastal Piracy",
  manaCost: "{2}{U}{U}",
  colors: ["U"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "deals-combat-damage-to-player", who: "you-control", filter: { type: "creature" }, toOpponent: true },
      targets: [],
      effect: { kind: "may", prompt: "Draw a card?", effect: { kind: "draw", amount: 1 } },
      resolve: null,
      text: TEXT,
    },
  ],
});
