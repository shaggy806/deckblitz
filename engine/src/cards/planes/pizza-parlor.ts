import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card.

const FOOD_TEXT = "Whenever a nontoken creature you control enters, create a Food token.";
const CHAOS_TEXT =
  "Whenever chaos ensues, you may sacrifice any number of artifacts. Creatures you control get +X/+X and gain haste until end of turn, where X is the number of artifacts sacrificed this way.";

const ARTIFACTS = { type: "artifact", controlledBy: "you" } as const;
const CREATURES = { type: "creature", controlledBy: "you" } as const;

export default defineCard({
  name: "Pizza Parlor",
  colors: [],
  types: ["plane"],
  subtypes: ["New York"],
  text: `${FOOD_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature", token: false } },
      targets: [],
      effect: { kind: "create-token", token: "Food Token", count: 1 },
      resolve: null,
      text: FOOD_TEXT,
    },
    // Choosing none is the "may" declined: +0/+0, and haste all the same.
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "choose-permanents",
            filter: ARTIFACTS,
            min: 0,
            upTo: { countOf: ARTIFACTS },
            then: { kind: "sacrifice-target", target: 0 },
            prompt: "Sacrifice any number of artifacts",
          },
          {
            kind: "modify-pt-all",
            filter: CREATURES,
            power: { thisWay: "sacrificed" },
            toughness: { thisWay: "sacrificed" },
            duration: "end-of-turn",
          },
          { kind: "grant-keyword-all", filter: CREATURES, keyword: "haste", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
