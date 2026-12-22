import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const REVEAL_TEXT =
  "When you planeswalk to Grove of the Dreampods and at the beginning of your upkeep, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and the rest on the bottom of your library in a random order.";
const CHAOS_TEXT = "Whenever chaos ensues, return target creature card from your graveyard to the battlefield.";

const REVEAL = {
  kind: "reveal-until",
  filter: { type: "creature" },
  put: "battlefield",
  rest: "bottom-random",
} as const;

export default defineCard({
  name: "Grove of the Dreampods",
  colors: [],
  types: ["plane"],
  subtypes: ["Fabacin"],
  text: `${REVEAL_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: REVEAL,
      resolve: null,
      text: REVEAL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: REVEAL,
      resolve: null,
      text: REVEAL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } }],
      effect: { kind: "put-onto-battlefield", target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
