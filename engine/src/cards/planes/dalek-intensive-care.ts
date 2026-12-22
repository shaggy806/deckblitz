import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The exile isn't a "may", and nothing is targeted: the creature is
// chosen as the ability resolves. "If you do" asks whether a creature was
// there to exile, not what became of it (rule 118.12), so the Dalek is made
// after each one chosen, and not at all with only Daleks to choose from.

const DALEK_TEXT =
  "When you planeswalk to Dalek Intensive Care and at the beginning of your upkeep, exile a non-Dalek creature you control. If you do, create a 3/3 black Dalek artifact creature token with menace. It gains haste until end of turn.";
const CHAOS_TEXT =
  "Whenever chaos ensues, target Dalek you control deals damage equal to its power to target creature you don't control.";

const EXILE_FOR_A_DALEK = {
  kind: "choose-permanents",
  filter: { type: "creature", notSubtypes: ["Dalek"], controlledBy: "you" },
  min: 1,
  upTo: 1,
  prompt: "Exile a non-Dalek creature you control",
  then: {
    kind: "sequence",
    effects: [
      { kind: "exile", target: 0 },
      { kind: "create-token", token: "Dalek Token", count: 1, gainUntilEndOfTurn: ["haste"] },
    ],
  },
} as const;

export default defineCard({
  name: "Dalek Intensive Care",
  colors: [],
  types: ["plane"],
  subtypes: ["The Dalek Asylum"],
  text: `${DALEK_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: EXILE_FOR_A_DALEK,
      resolve: null,
      text: DALEK_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: EXILE_FOR_A_DALEK,
      resolve: null,
      text: DALEK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", whose: "you", filter: { subtype: "Dalek" } }, "creature-an-opponent-controls"],
      effect: { kind: "fight", a: 0, b: 1, oneSided: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
