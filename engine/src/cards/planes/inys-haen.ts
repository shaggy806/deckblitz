import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const MILL_TEXT = "When you planeswalk to Inys Haen and at the beginning of your upkeep, mill three cards.";
const AWAY_TEXT =
  "When you planeswalk away from Inys Haen, each player returns all land cards from their graveyard to the battlefield tapped.";
const CHAOS_TEXT = "Whenever chaos ensues, return target nonland card from your graveyard to your hand.";

const MILL_THREE = { kind: "mill", target: "you", amount: 3 } as const;

export default defineCard({
  name: "Inys Haen",
  colors: [],
  types: ["plane"],
  subtypes: ["Cridhe"],
  text: `${MILL_TEXT}\n${AWAY_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: MILL_THREE,
      resolve: null,
      text: MILL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: MILL_THREE,
      resolve: null,
      text: MILL_TEXT,
    },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "return-from-graveyard",
        from: "each-graveyard",
        filter: { type: "land" },
        destination: "battlefield",
        count: "all",
        enterTapped: true,
      },
      resolve: null,
      text: AWAY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { notTypes: ["land"] } }],
      effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
