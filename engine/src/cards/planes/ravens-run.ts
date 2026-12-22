import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. The chaos ability needs three different creatures (rule 115.3):
// with fewer it has no legal set of targets and is taken off the stack (603.3d).

const WITHER_TEXT = "All creatures have wither. (They deal damage to creatures in the form of -1/-1 counters.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, put a -1/-1 counter on target creature, two -1/-1 counters on another target creature, and three -1/-1 counters on a third target creature.";

export default defineCard({
  name: "Raven's Run",
  colors: [],
  types: ["plane"],
  subtypes: ["Shadowmoor"],
  text: `${WITHER_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "all-creatures" },
      grantKeywords: ["wither"],
      text: WITHER_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [
        "creature",
        { kind: "other", of: "creature", than: { slots: [0] } },
        { kind: "other", of: "creature", than: { slots: [0, 1] } },
      ],
      effect: {
        kind: "sequence",
        together: true,
        effects: [
          { kind: "add-counter", target: 0, counter: "-1/-1", amount: 1 },
          { kind: "add-counter", target: 1, counter: "-1/-1", amount: 2 },
          { kind: "add-counter", target: 2, counter: "-1/-1", amount: 3 },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
