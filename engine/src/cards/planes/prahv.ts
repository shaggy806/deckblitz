import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Angelic Arbiter's pair, asked of "you" alone: the planar controller
// (rule 901.6). What they did earlier in the turn counts, though Prahv was
// turned up since (the Arbiter's ruling).

const NO_ATTACK_TEXT = "If you cast a spell this turn, you can't attack with creatures.";
const NO_CAST_TEXT = "If you attacked with creatures this turn, you can't cast spells.";
const CHAOS_TEXT = "Whenever chaos ensues, you gain life equal to the number of cards in your hand.";

export default defineCard({
  name: "Prahv",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${NO_ATTACK_TEXT}\n${NO_CAST_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: {
        scope: "filter",
        filter: { type: "creature", controlledBy: "you", controllerThisTurn: { stat: "spells-cast" } },
      },
      restrictions: ["cant-attack"],
      text: NO_ATTACK_TEXT,
    },
    {
      affects: { scope: "self" },
      prohibits: [{ act: "cast", who: { who: "you", thisTurn: { stat: "attacked" } } }],
      text: NO_CAST_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "gain-life", amount: { cardsInHand: "you" } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
