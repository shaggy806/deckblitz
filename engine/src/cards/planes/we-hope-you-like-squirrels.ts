import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC.

const SQUIRREL_TEXT =
  "At the beginning of each player's upkeep and whenever a player casts a spell, that player creates a 1/1 green Squirrel creature token.";
const CHAOS_TEXT = "Whenever chaos ensues, put a +1/+1 counter on each Squirrel you control.";

export default defineCard({
  name: "We Hope You Like Squirrels",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text: `${SQUIRREL_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "any" },
      targets: [],
      effect: { kind: "create-token", token: "Squirrel Token", count: 1, who: "active-player" },
      resolve: null,
      text: SQUIRREL_TEXT,
    },
    {
      trigger: { on: "cast-spell", who: "any" },
      targets: [],
      effect: { kind: "create-token", token: "Squirrel Token", count: 1, who: "trigger-controller" },
      resolve: null,
      text: SQUIRREL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "add-counter-all",
        filter: { subtype: "Squirrel", controlledBy: "you" },
        counter: "+1/+1",
        amount: 1,
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
