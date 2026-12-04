import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. The planar controller's creatures in their own untap step (rule
// 901.6): two +1/+1 counters each instead of untapping (rule 614.6).

const UNTAP_TEXT =
  "If a creature you control would untap during your untap step, put two +1/+1 counters on it instead.";
const CHAOS_TEXT = "Whenever chaos ensues, untap each creature you control.";

export default defineCard({
  name: "Edge of Malacol",
  colors: [],
  types: ["plane"],
  subtypes: ["Belenon"],
  text: `${UNTAP_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: {
        event: "would-untap-in-untap-step",
        filter: { type: "creature", controlledBy: "you" },
        instead: { addCounter: "+1/+1", amount: 2 },
      },
      text: UNTAP_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "untap-all", filter: { type: "creature", controlledBy: "you" } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
