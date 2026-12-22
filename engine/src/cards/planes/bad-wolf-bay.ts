import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The chaos ability's "cards can't enter from exile" is Grafdigger's
// Cage's `enter` prohibition for the turn, over the cards in exile: a land
// there can't be played either (rule 701.18a), while a spell cast from there
// enters from the stack. The plane's own exiled creature stays in exile for
// good if chaos ensues before the end step that would return it.

const EXILE_TEXT =
  "At the beginning of combat on your turn, exile up to one target creature. Return it to the battlefield under its owner's control at the beginning of the next end step.";
const CHAOS_TEXT = "When chaos ensues, cards can't enter from exile this turn. Then planeswalk.";

export default defineCard({
  name: "Bad Wolf Bay",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${EXILE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "you" },
      targets: [{ kind: "optional", of: "creature" }],
      effect: {
        kind: "flicker",
        target: 0,
        returnAt: { step: "end" },
        returnText: "Return the exiled card to the battlefield under its owner's control.",
      },
      resolve: null,
      text: EXILE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "prohibit", prohibits: [{ act: "enter", object: { inZone: "exile" } }] },
          { kind: "planeswalk" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
