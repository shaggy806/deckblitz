import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const DIES_TEXT = "If a creature would die, instead exile it and that creature's controller loses 2 life.";
const CHAOS_TEXT =
  "Whenever chaos ensues, redistribute any number of players' life totals. (Each of those players gets one life total back.)";

export default defineCard({
  name: "The Doctor's Tomb",
  colors: [],
  types: ["plane"],
  subtypes: ["Trenzalore"],
  text: `${DIES_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: {
        event: "would-be-put-into-graveyard",
        instead: "exile",
        from: "battlefield",
        filter: { type: "creature" },
        then: { kind: "lose-life", amount: 2, who: "trigger-controller" },
      },
      text: DIES_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "redistribute-life-totals" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
