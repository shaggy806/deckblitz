import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const SOLDIER =
  "When you planeswalk to UNIT Headquarters and at the beginning of your upkeep, create a tapped 1/1 white Soldier creature token.";

export default defineCard({
  name: "UNIT Headquarters",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${SOLDIER}\nWhenever chaos ensues, put a +1/+1 counter on each creature you control.`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Soldier Token", count: 1, tapped: true },
      resolve: null,
      text: SOLDIER,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "create-token", token: "Soldier Token", count: 1, tapped: true },
      resolve: null,
      text: SOLDIER,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "add-counter-all", filter: { type: "creature", controlledBy: "you" }, counter: "+1/+1", amount: 1 },
      resolve: null,
      text: "Whenever chaos ensues, put a +1/+1 counter on each creature you control.",
    },
  ],
});
