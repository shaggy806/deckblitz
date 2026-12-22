import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

const HAND_TEXT = "Players have no maximum hand size.";
const ROLL_TEXT = "Whenever you roll the planar die, draw a card.";
const CHAOS_TEXT =
  "Whenever chaos ensues, reveal the top card of your planar deck. You may put it on the bottom of your planar deck.";

export default defineCard({
  name: "Stairs to Infinity",
  colors: [],
  types: ["plane"],
  subtypes: ["Xerex"],
  text: `${HAND_TEXT}\n${ROLL_TEXT}\n${CHAOS_TEXT}`,
  static: [{ affects: { scope: "self" }, noMaxHandSize: "each-player", text: HAND_TEXT }],
  triggered: [
    {
      trigger: { on: "event", event: "rolls-planar-die", who: "you" },
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text: ROLL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "reveal-planar-deck", reveal: 1, then: "may-bottom" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
