import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. A shadow counter is a keyword counter (rule 122.1b): the creature has
// shadow while it's on, wherever the planes have gone.

const HAND_TEXT = "Players have no maximum hand size.";
const DAMAGE_TEXT = "Whenever a creature you control deals combat damage to a player, you may draw a card.";
const CHAOS_TEXT = "Whenever chaos ensues, put a shadow counter on target creature.";

export default defineCard({
  name: "The Lux Foundation Library",
  colors: [],
  types: ["plane"],
  subtypes: ["The Library"],
  text:
    `${HAND_TEXT}\n${DAMAGE_TEXT}\n` +
    `${CHAOS_TEXT} (A creature with shadow can block or be blocked by only creatures with shadow.)`,
  static: [{ affects: { scope: "self" }, noMaxHandSize: "each-player", text: HAND_TEXT }],
  triggered: [
    {
      trigger: { on: "deals-combat-damage-to-player", who: "you-control", filter: { type: "creature" } },
      targets: [],
      effect: { kind: "may", prompt: "Draw a card?", effect: { kind: "draw", amount: 1 } },
      resolve: null,
      text: DAMAGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "add-counter", target: 0, counter: "shadow", amount: 1 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
