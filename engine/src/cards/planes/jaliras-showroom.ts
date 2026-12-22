import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. The chaos ability is Polymorph's, "up to one": the
// creature's controller reveals even if it wasn't destroyed (an indestructible one),
// and nobody does with no target chosen.

const CAST_TEXT = "Whenever you cast a creature spell, draw a card, then discard a card.";
const CHAOS_TEXT =
  "Whenever chaos ensues, destroy up to one target creature. Its controller reveals cards from the top of their library until they reveal a creature card. That player puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order.";

export default defineCard({
  name: "Jalira's Showroom",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${CAST_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "you", filter: { type: "creature" } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 1 },
          { kind: "discard", target: "you", amount: 1 },
        ],
      },
      resolve: null,
      text: CAST_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "optional", of: "creature" }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "destroy", target: 0 },
          {
            kind: "reveal-until",
            whose: { controllerOf: 0 },
            filter: { type: "creature" },
            put: "battlefield",
            rest: "bottom-random",
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
