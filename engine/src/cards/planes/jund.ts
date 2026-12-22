import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. The spell gains devour 5 as the trigger resolves, kept by the permanent
// it becomes (rule 400.7a): asked as it enters, whatever the plane is by then,
// apart from a devour of its own (the rulings).
const DEVOUR =
  "Whenever a player casts a creature spell that's black, red, or green, it gains devour 5. (As that creature enters, you may sacrifice any number of creatures. It enters with five times that many +1/+1 counters on it.)";
const GOBLINS = "Whenever chaos ensues, create two 1/1 red Goblin creature tokens.";

export default defineCard({
  name: "Jund",
  colors: [],
  types: ["plane"],
  subtypes: ["Alara"],
  text: `${DEVOUR}\n${GOBLINS}`,
  triggered: [
    {
      trigger: {
        on: "cast-spell",
        who: "any",
        filter: { type: "creature", anyOf: [{ colors: ["B"] }, { colors: ["R"] }, { colors: ["G"] }] },
      },
      targets: [],
      effect: { kind: "enters-with-counters", target: "trigger-object", counter: "+1/+1", amount: 5, devour: true },
      resolve: null,
      text: DEVOUR,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Goblin Token", count: 2 },
      resolve: null,
      text: GOBLINS,
    },
  ],
});
