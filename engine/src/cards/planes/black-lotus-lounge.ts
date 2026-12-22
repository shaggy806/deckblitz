import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "When you planeswalk here" is "when you planeswalk to
// Black Lotus Lounge". "A Black Lotus artifact token" is a token with the
// characteristics of the card of that name (rule 111.11).

const LOTUS_TEXT = "When you planeswalk here and at the beginning of your upkeep, create a Black Lotus artifact token.";
const CHAOS_TEXT = "Whenever Chaos ensues, each player draws a card for each artifact token they control.";

const LOTUS = { kind: "create-token", token: "Black Lotus Token", count: 1 } as const;

export default defineCard({
  name: "Black Lotus Lounge",
  colors: [],
  types: ["plane"],
  subtypes: ["MagicCon"],
  text: `${LOTUS_TEXT}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: LOTUS,
      resolve: null,
      text: LOTUS_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: LOTUS,
      resolve: null,
      text: LOTUS_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "draw",
        who: "each-player",
        amount: { countOf: { type: "artifact", token: true, controlledBy: "you" }, forEachPlayer: true },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
