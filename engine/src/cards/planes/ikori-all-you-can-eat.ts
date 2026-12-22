import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

const REVEAL_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, reveal cards from the top of your library until you reveal a non-Human creature card. Put that card into your hand. It perpetually gains mutate {4}. Put the rest on the bottom of your library in a random order.";
const CHAOS_TEXT = "Whenever chaos ensues, destroy all Humans. They can't be regenerated.";

const REVEAL = {
  kind: "reveal-until",
  filter: { type: "creature", notSubtypes: ["Human"] },
  put: "hand",
  then: { kind: "grant-mutate", target: 0, cost: "{4}", perpetually: true },
  rest: "bottom-random",
} as const;

/** "Perpetually" is MTG Arena's: the card keeps the mutate cost wherever it goes for the rest of
 * the game (`PtModifier.perpetual`), and a card that prints one has both to choose between. */
export default defineCard({
  name: "Ikori-All-You-Can-Eat",
  colors: [],
  types: ["plane"],
  subtypes: ["Ikoria"],
  text: `${REVEAL_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: REVEAL,
      resolve: null,
      text: REVEAL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: REVEAL,
      resolve: null,
      text: REVEAL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "destroy-all", filter: { subtype: "Human" }, cantBeRegenerated: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
