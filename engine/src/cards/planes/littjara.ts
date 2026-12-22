import { defineCard } from "../define.js";
import { CHOSEN_CREATURE_TYPE } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const SHAPESHIFTER_TEXT =
  "When you planeswalk to Littjara and at the beginning of your upkeep, create a 2/2 blue Shapeshifter creature token with changeling.";
const CHAOS_TEXT =
  "Whenever chaos ensues, choose a creature type. Put a +1/+1 counter on each creature you control of that type.";

export default defineCard({
  name: "Littjara",
  colors: [],
  types: ["plane"],
  subtypes: ["Kaldheim"],
  text: `${SHAPESHIFTER_TEXT} (It is every creature type.)\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Shapeshifter Token (Blue)", count: 1 },
      resolve: null,
      text: SHAPESHIFTER_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "create-token", token: "Shapeshifter Token (Blue)", count: 1 },
      resolve: null,
      text: SHAPESHIFTER_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "choose-creature-type",
        then: {
          kind: "add-counter-all",
          filter: { type: "creature", controlledBy: "you", subtype: CHOSEN_CREATURE_TYPE },
          counter: "+1/+1",
          amount: 1,
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
