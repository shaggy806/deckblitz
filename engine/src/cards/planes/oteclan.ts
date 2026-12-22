import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. Chaos ensues for every plane face up, this one among them (rule 311.7).

const ARRIVE_TEXT = "When you planeswalk to Oteclán and at the beginning of your upkeep, chaos ensues.";
const CHAOS_TEXT =
  "Whenever chaos ensues, discover 3. (Exile cards from the top of your library until you exile a nonland card with that mana value or less. Cast it without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order.)";

export default defineCard({
  name: "Oteclán",
  colors: [],
  types: ["plane"],
  subtypes: ["Ixalan"],
  text: `${ARRIVE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "chaos-ensues" },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "chaos-ensues" },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "discover", amount: 3 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
