import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. A static gives cards in a hand cycling (rule 702.29a), whoever's hand
// it is, for as long as this plane is face up. The chaos ability gives the
// creatures you control then (rule 611.2c) an ability of their own, whose "you"
// is each creature's controller and whose count goes on rising with the turn's
// discards, cycling's among them.

const CYCLING_TEXT = "Cards in each player's hand have cycling {2}.";
const PUMP_TEXT = "This creature gets +1/+1 for each card you've discarded this turn.";
const CHAOS_TEXT = `Chaos: Until end of turn, creatures you control have "${PUMP_TEXT}"`;

export default defineCard({
  name: "Bicycle Rack",
  colors: [],
  types: ["plane"],
  subtypes: ["Amsterdam"],
  text: `${CYCLING_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToHand: { filter: {}, eachPlayer: true, keywordValues: [{ keyword: "cycling", cost: "{2}" }] },
      text: CYCLING_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-static",
        filter: { type: "creature", controlledBy: "you" },
        ability: {
          affects: { scope: "self" },
          grantPtPerCount: { turnHistory: { what: "discarded" }, pt: [1, 1] },
          text: PUMP_TEXT,
        },
        duration: "end-of-turn",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
