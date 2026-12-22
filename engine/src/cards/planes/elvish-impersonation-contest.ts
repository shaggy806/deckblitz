import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "Whenever you planeswalk here" is "when you planeswalk to
// Elvish Impersonation Contest"; "Thank you very much" is an ability word (rule 207.2c);
// and "target Elvish Impersonators" is a permanent of that name, any player's. "Becomes a
// 6/6" sets its base power and toughness, for as long as it's on the battlefield.

const CREATE_TEXT =
  "Whenever you planeswalk here and at the beginning of your upkeep, create an Elvish Impersonators token.";
const REMINDER =
  "(It's a {3}{G} Elf creature with \"As this creature enters, roll a six-sided die twice. Its base power becomes the first result and its base toughness becomes the second result.\")";
const CHAOS_TEXT =
  "Thank you very much—Whenever Chaos ensues, target Elvish Impersonators becomes a 6/6. Its controller creates a Treasure token.";

const CREATE = { kind: "create-token", token: "Elvish Impersonators Token", count: 1 } as const;

export default defineCard({
  name: "Elvish Impersonation Contest",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${CREATE_TEXT} ${REMINDER}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: CREATE,
      resolve: null,
      text: CREATE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: CREATE,
      resolve: null,
      text: CREATE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", filter: { name: "Elvish Impersonators" } }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "become", target: 0, power: 6, toughness: 6, duration: "permanent" },
          { kind: "create-token", token: "Treasure Token", count: 1, who: "target-controller" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
