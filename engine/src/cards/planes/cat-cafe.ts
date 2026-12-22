import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "When you planeswalk here" is "when you planeswalk to
// Cat Café".

const FOOD_TEXT = "When you planeswalk here and at the beginning of your upkeep, create a Food token.";
const LIFE_TEXT =
  "Whenever you gain life, put that many +1/+1 counters on target creature you control. It gains trample until end of turn.";
const CHAOS_TEXT =
  "Whenever chaos ensues, create an X/X red Cat creature token with haste, where X is the greatest number of counters on a permanent you control.";

const FOOD = { kind: "create-token", token: "Food Token", count: 1 } as const;
// Counters of every kind on it, together.
const MOST_COUNTERS = { aggregate: "max", of: "counters", filter: { controlledBy: "you" } } as const;

export default defineCard({
  name: "Cat Café",
  colors: [],
  types: ["plane"],
  subtypes: ["Amsterdam"],
  text: `${FOOD_TEXT}\n${LIFE_TEXT}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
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
      trigger: { on: "gains-life", who: "you" },
      targets: ["creature-you-control"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: 0, counter: "+1/+1", amount: { triggerValue: true } },
          { kind: "grant-keyword", target: 0, keyword: "trample", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: LIFE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "create-token",
        token: "X/X Red Cat Token (Haste)",
        count: 1,
        basePt: { power: MOST_COUNTERS, toughness: MOST_COUNTERS },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
