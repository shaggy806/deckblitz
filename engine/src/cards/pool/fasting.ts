import { defineCard } from "../define.js";

// The Dark (DRK). No rulings.
//
// The skip is a replacement (rules 614.1b, 614.10), offered as the draw step
// would begin — before any other skip of it, since taking it leaves a "next"
// skip waiting (614.10a) — and the life is the first thing that happens
// after it (614.10b). Skipping the draw step draws no card, so the last
// ability doesn't trigger from it.

const UPKEEP_TEXT =
  "At the beginning of your upkeep, put a hunger counter on this enchantment. Then destroy this enchantment if it has five or more hunger counters on it.";
const SKIP_TEXT = "If you would begin your draw step, you may skip that step instead. If you do, you gain 2 life.";
const DRAW_TEXT = "When you draw a card, destroy this enchantment.";

export default defineCard({
  name: "Fasting",
  manaCost: "{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: `${UPKEEP_TEXT}\n${SKIP_TEXT}\n${DRAW_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      maySkipStep: { step: "draw", then: { kind: "gain-life", amount: 2 } },
      text: SKIP_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: "source", counter: "hunger", amount: 1 },
          {
            kind: "conditional",
            condition: { kind: "self-counters", counter: "hunger", compare: { op: "gte", n: 5 } },
            then: { kind: "destroy", target: "source" },
          },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: { on: "draws", who: "you" },
      targets: [],
      effect: { kind: "destroy", target: "source" },
      resolve: null,
      text: DRAW_TEXT,
    },
  ],
});
