import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const TREASURE_TEXT =
  "When you planeswalk to Spectrox Mines and at the beginning of your upkeep, you lose 3 life and create a Treasure token.";
const CHAOS_TEXT = "Whenever chaos ensues, create a Food token and a 2/2 black Human Rogue creature token.";

const LOSE_AND_TREASURE = {
  kind: "sequence",
  effects: [
    { kind: "lose-life", amount: 3, who: "you" },
    { kind: "create-token", token: "Treasure Token", count: 1 },
  ],
} as const;

export default defineCard({
  name: "Spectrox Mines",
  colors: [],
  types: ["plane"],
  subtypes: ["Androzani Minor"],
  text: `${TREASURE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: LOSE_AND_TREASURE,
      resolve: null,
      text: TREASURE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: LOSE_AND_TREASURE,
      resolve: null,
      text: TREASURE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "create-token", token: "Food Token", count: 1 },
          { kind: "create-token", token: "2/2 Black Human Rogue Token", count: 1 },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
