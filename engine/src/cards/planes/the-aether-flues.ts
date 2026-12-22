import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. With no creature card in the library, every card is revealed and all
// of them are shuffled back in.

const SACRIFICE_TEXT =
  "When you planeswalk to The Aether Flues and at the beginning of your upkeep, you may sacrifice a creature. If you do, reveal cards from the top of your library until you reveal a creature card, put that card onto the battlefield, then shuffle all other cards revealed this way into your library.";
const CHAOS_TEXT = "Whenever chaos ensues, you may put a creature card from your hand onto the battlefield.";

const SACRIFICE_TO_REVEAL = {
  kind: "each-player-may",
  who: "you",
  options: [{ sacrifice: { type: "creature" }, text: "Sacrifice a creature" }],
  ifDid: { kind: "reveal-until", filter: { type: "creature" }, put: "battlefield", rest: "shuffle" },
} as const;

export default defineCard({
  name: "The Aether Flues",
  colors: [],
  types: ["plane"],
  subtypes: ["Iquatana"],
  text: `${SACRIFICE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: SACRIFICE_TO_REVEAL,
      resolve: null,
      text: SACRIFICE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: SACRIFICE_TO_REVEAL,
      resolve: null,
      text: SACRIFICE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "look-and-choose",
        zone: "hand",
        min: 0,
        max: 1,
        destination: "battlefield",
        leftover: "stay",
        filter: { type: "creature" },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
