import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. "Until end of turn" reaches only the creatures controlled as the roll's
// ability resolves (rule 611.2c). Ending the turn is rule 724.1's: the stack is
// exiled, this ability with it, and the game skips to the cleanup step.

const ROLL_TEXT = "Whenever you roll the planar die, creatures you control get +1/+1 and gain haste until end of turn.";
const CHAOS_TEXT =
  'Whenever chaos ensues, end the turn. (Exile all spells and abilities from the stack. The player whose turn it is discards down to their maximum hand size. Damage wears off, and "this turn" and "until end of turn" effects end.)';

const YOUR_CREATURES = { type: "creature", controlledBy: "you" } as const;

export default defineCard({
  name: "The Drum, Mining Facility",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${ROLL_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "rolls-planar-die", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt-all", filter: YOUR_CREATURES, power: 1, toughness: 1, duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: YOUR_CREATURES, keyword: "haste", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: ROLL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "end-the-turn" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
