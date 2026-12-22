import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. The player is a target picked at random as the ability goes on the
// stack (`targetsAtRandom`), the planar controller among them; the card
// discarded is that player's own choice.

const DISCARD_TEXT =
  "When you planeswalk to Furnace Layer and at the beginning of your upkeep, select target player at random. That player discards a card. If that player discards a land card this way, they lose 3 life.";
const CHAOS_TEXT = "Whenever chaos ensues, you may destroy target nonland permanent.";

const DISCARD_AND_BURN = {
  kind: "sequence",
  effects: [
    { kind: "discard", target: 0, amount: 1 },
    {
      kind: "conditional",
      condition: { kind: "this-way", what: "discarded", filter: { type: "land" } },
      then: { kind: "lose-life", amount: 3, target: 0 },
    },
  ],
} as const;

export default defineCard({
  name: "Furnace Layer",
  colors: [],
  types: ["plane"],
  subtypes: ["New Phyrexia"],
  text: `${DISCARD_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: ["player"],
      targetsAtRandom: true,
      effect: DISCARD_AND_BURN,
      resolve: null,
      text: DISCARD_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: ["player"],
      targetsAtRandom: true,
      effect: DISCARD_AND_BURN,
      resolve: null,
      text: DISCARD_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["nonland-permanent"],
      effect: { kind: "may", prompt: "Destroy target nonland permanent?", effect: { kind: "destroy", target: 0 } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
