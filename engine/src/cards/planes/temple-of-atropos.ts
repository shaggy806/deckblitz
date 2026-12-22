import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Its first ability is Sphinx of the Second Sun's, for the planar
// controller (rule 901.6): every main phase after a turn's first is a
// postcombat one (505.1a), and each makes its own beginning phase (500.8).

const PHASE_TEXT =
  "At the beginning of each of your postcombat main phases, there is an additional beginning phase after this phase. (The beginning phase includes the untap, upkeep, and draw steps.)";
const CHAOS_TEXT =
  "When chaos ensues, reverse the game's turn order. Then planeswalk. (For example, if play had proceeded clockwise around the table, it now goes counterclockwise.)";

export default defineCard({
  name: "Temple of Atropos",
  colors: [],
  types: ["plane"],
  subtypes: ["Time"],
  text: `${PHASE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "postcombat-main", who: "you" },
      targets: [],
      effect: { kind: "additional-beginning-phase" },
      resolve: null,
      text: PHASE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "sequence", effects: [{ kind: "reverse-turn-order" }, { kind: "planeswalk" }] },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
