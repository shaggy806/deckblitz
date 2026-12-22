import { defineCard } from "../define.js";
import { crew } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Ghirapur's shape, but a Vehicle that isn't a creature becomes a 3/3 too.

const COMBAT_TEXT =
  "At the beginning of combat on your turn, until end of turn, noncreature artifacts you control become 3/3 Vehicles in addition to their other types and gain flying, haste, and crew 1.";
const CHAOS_TEXT = "Whenever chaos ensues, create a Treasure token and a 2/2 white Alien creature token.";

export default defineCard({
  name: "New New York",
  colors: [],
  types: ["plane"],
  subtypes: ["New Earth"],
  text: `${COMBAT_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "you" },
      targets: [],
      effect: {
        kind: "become",
        filter: { type: "artifact", notTypes: ["creature"], controlledBy: "you" },
        addSubtypes: ["Vehicle"],
        power: 3,
        toughness: 3,
        keywords: ["flying", "haste"],
        activated: [crew(1)],
        duration: "end-of-turn",
      },
      resolve: null,
      text: COMBAT_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        simultaneous: true,
        effects: [
          { kind: "create-token", token: "Treasure Token", count: 1 },
          { kind: "create-token", token: "Alien Token (Adipose Offspring)", count: 1 },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
