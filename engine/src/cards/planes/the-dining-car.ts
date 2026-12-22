import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The chaos ability changes a cost and no object, so it reaches artifact
// tokens that arrive after it resolves (rule 611.2c); it's the discount of
// whoever controlled it, wherever the game planeswalks that turn.

const FOOD_TEXT = "When you planeswalk to The Dining Car, each player creates a Food token.";
const UPKEEP_TEXT =
  "Sixty-Six Seconds — At the beginning of your upkeep, sacrifice a creature with the least toughness among creatures you control. Then investigate.";
const CHAOS_TEXT = "Whenever chaos ensues, activated abilities of artifact tokens you control cost {2} less to activate this turn.";
const DISCOUNT_TEXT = "Activated abilities of artifact tokens you control cost {2} less to activate this turn.";

export default defineCard({
  name: "The Dining Car",
  colors: [],
  types: ["plane"],
  subtypes: ["Spacecraft"],
  text: `${FOOD_TEXT}\n${UPKEEP_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Food Token", count: 1, who: "each-player" },
      resolve: null,
      text: FOOD_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "sacrifice",
            who: "you",
            filter: { type: "creature", greatestAmongItsController: { of: "toughness", among: { type: "creature" }, least: true } },
            count: 1,
          },
          { kind: "create-token", token: "Clue Token", count: 1, investigate: true },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "timed-static",
        duration: "end-of-turn",
        static: [
          {
            affects: { scope: "self" },
            abilityCostModification: { applies: { type: "artifact", token: true, controlledBy: "you" }, reduceGeneric: 2 },
            text: DISCOUNT_TEXT,
          },
        ],
        text: DISCOUNT_TEXT,
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
