import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const FOOD_TEXT = "When you planeswalk to The Wilds and at the beginning of your upkeep, create a Food token.";
const CHAOS_TEXT =
  "Whenever chaos ensues, target player sacrifices a creature of their choice. If they do, you create a Food token. You create two Food tokens instead if the sacrificed creature's toughness was 4 or greater.";

const FOOD = { kind: "create-token", token: "Food Token", count: 1 } as const;

export default defineCard({
  name: "The Wilds",
  colors: [],
  types: ["plane"],
  subtypes: ["Eldraine"],
  text: `${FOOD_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: FOOD,
      resolve: null,
      text: FOOD_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: FOOD,
      resolve: null,
      text: FOOD_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["player"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "sacrifice", who: "target", filter: { type: "creature" }, count: 1 },
          {
            kind: "conditional",
            // The creature as it last existed on the battlefield (rule 608.2h).
            condition: { kind: "this-way", what: "sacrificed", filter: { toughness: { op: "gte", n: 4 } }, atLeast: 1 },
            then: { ...FOOD, count: 2 },
            else: { kind: "conditional", condition: { kind: "this-way", what: "sacrificed", atLeast: 1 }, then: FOOD },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
