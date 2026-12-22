import type { TargetSpec } from "../../target.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. "For each opponent, … that opponent controls" is one optional slot a
// seat, 1-3. They phase out and back in together (rule 702.26b), so an Aura
// and what it's on, both chosen, stay attached.

const TAPPED_TEXT = "Creatures enter tapped.";
const RETURN_TEXT = "When a player planeswalks, those permanents phase in.";
const CHAOS_TEXT = `Whenever chaos ensues, for each opponent, choose up to one target nonland permanent that opponent controls. Untap those permanents. They phase out. They can't phase in for as long as The Doctor's Childhood Barn remains face up. ${RETURN_TEXT}`;

const nonlandOf = (seat: number): TargetSpec => ({
  kind: "optional",
  of: { kind: "permanent", whose: { seat }, filter: { notTypes: ["land"] } },
});

export default defineCard({
  name: "The Doctor's Childhood Barn",
  colors: [],
  types: ["plane"],
  subtypes: ["Gallifrey"],
  text: `${TAPPED_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "others-enter-battlefield", filter: { type: "creature" }, tapped: true },
      text: TAPPED_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [nonlandOf(1), nonlandOf(2), nonlandOf(3)],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "sequence",
            simultaneous: true,
            effects: [
              { kind: "untap", target: 0 },
              { kind: "untap", target: 1 },
              { kind: "untap", target: 2 },
            ],
          },
          { kind: "phase-out", target: 0, also: [1, 2], cantPhaseIn: "while-source-face-up" },
          {
            kind: "delayed-trigger",
            at: { whenever: { on: "event", event: "planeswalks", who: "any" }, until: "permanent", once: true },
            effect: { kind: "phase-in", target: 0, also: [1, 2] },
            text: RETURN_TEXT,
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
