import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "Whenever you planeswalk here" is "when you planeswalk
// to" this plane, and "a creature enters under your control" is "a creature you control
// enters".

const FOOD_TEXT = "Whenever you planeswalk here and whenever a creature enters under your control, create a Food token.";
const LIFE_TEXT = "Whenever you gain life, target opponent loses that much life.";
const CHAOS_TEXT =
  "Whenever Chaos ensues, you may sacrifice any number of artifacts or creatures. Draw that many cards and lose that much life.";

const FOOD = { kind: "create-token", token: "Food Token", count: 1 } as const;
const SACRIFICEABLE = { typesAnyOf: ["artifact", "creature"], controlledBy: "you" } as const;

export default defineCard({
  name: "Asmoranomardicadaistinaculdacar's Kitchen",
  colors: [],
  types: ["plane"],
  subtypes: ["Hell"],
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
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature" } },
      targets: [],
      effect: FOOD,
      resolve: null,
      text: FOOD_TEXT,
    },
    {
      trigger: { on: "gains-life", who: "you" },
      targets: ["opponent"],
      effect: { kind: "lose-life", target: 0, amount: { triggerValue: true } },
      resolve: null,
      text: LIFE_TEXT,
    },
    // Choosing none is the "may" declined: no cards and no life.
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "choose-permanents",
            filter: SACRIFICEABLE,
            min: 0,
            upTo: { countOf: SACRIFICEABLE },
            then: { kind: "sacrifice-target", target: 0 },
            prompt: "Sacrifice any number of artifacts or creatures",
          },
          { kind: "draw", amount: { thisWay: "sacrificed" } },
          { kind: "lose-life", amount: { thisWay: "sacrificed" }, who: "you" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
