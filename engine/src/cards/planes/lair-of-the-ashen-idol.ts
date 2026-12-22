import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Eldrazi Monument's upkeep, planeswalking where it would be sacrificed.

const UPKEEP_TEXT = "At the beginning of your upkeep, sacrifice a creature. If you can't, planeswalk.";
const CHAOS_TEXT = "Whenever chaos ensues, any number of target players each create a 2/2 black Zombie creature token.";

export default defineCard({
  name: "Lair of the Ashen Idol",
  colors: [],
  types: ["plane"],
  subtypes: ["Azgol"],
  text: `${UPKEEP_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "sacrifice", who: "you", filter: { type: "creature" }, count: 1 },
          {
            kind: "conditional",
            condition: { kind: "this-way", what: "sacrificed", atMost: 0 },
            then: { kind: "planeswalk" },
          },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "any-number", of: "player" }],
      effect: {
        kind: "for-each-target",
        from: 0,
        effect: { kind: "create-token", token: "Zombie Token", count: 1, who: "target-controller" },
        simultaneous: true,
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
