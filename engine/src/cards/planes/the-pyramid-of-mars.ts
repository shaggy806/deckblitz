import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const SURVEIL_TEXT = "When you planeswalk to The Pyramid of Mars and at the beginning of your upkeep, surveil 2.";
const CHAOS_TEXT = "Whenever chaos ensues, return target creature card from your graveyard to the battlefield.";

export default defineCard({
  name: "The Pyramid of Mars",
  colors: [],
  types: ["plane"],
  subtypes: ["Mars"],
  text: `${SURVEIL_TEXT} (Look at the top two cards of your library, then put any number of them into your graveyard and the rest on top of your library in any order.)\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "surveil", amount: 2 },
      resolve: null,
      text: SURVEIL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "surveil", amount: 2 },
      resolve: null,
      text: SURVEIL_TEXT,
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
