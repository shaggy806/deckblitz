import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. The revealed card is played as the chaos ability resolves or not at
// all: a land only with a land play left, a spell with its other restrictions
// kept (the rulings). One not played stays on top of the library.

const SCRY_TEXT =
  "When you planeswalk to Quicksilver Sea and at the beginning of your upkeep, scry 4. (Look at the top four cards of your library, then put any number of them on the bottom and the rest on top in any order.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, reveal the top card of your library. You may play it without paying its mana cost.";

export default defineCard({
  name: "Quicksilver Sea",
  colors: [],
  types: ["plane"],
  subtypes: ["Mirrodin"],
  text: `${SCRY_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "scry", amount: 4 },
      resolve: null,
      text: SCRY_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "scry", amount: 4 },
      resolve: null,
      text: SCRY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "cast-now", from: { libraryTop: 1, reveal: true }, play: true, free: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
