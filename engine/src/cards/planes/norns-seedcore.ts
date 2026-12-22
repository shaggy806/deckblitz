import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Its first ability has chaos ensue for every plane face up, itself
// among them. The planes its chaos ability adds stay face up beside it until
// someone planeswalks, away from all of them (rule 901.11c).

const TO_TEXT = "When you planeswalk to Norn's Seedcore, chaos ensues.";
const CHAOS_TEXT =
  "Whenever chaos ensues, reveal cards from the top of your planar deck until you reveal a plane card. Planeswalk to it, except don't planeswalk away from any plane. Put the rest of the revealed cards on the bottom of your planar deck in any order.";

export default defineCard({
  name: "Norn's Seedcore",
  colors: [],
  types: ["plane"],
  subtypes: ["New Phyrexia"],
  text: `${TO_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "chaos-ensues" },
      resolve: null,
      text: TO_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "reveal-planar-deck", reveal: { untilPlanes: 1 }, then: "planeswalk-keeping-planes" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
