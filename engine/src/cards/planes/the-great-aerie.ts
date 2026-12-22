import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. The chaos ability isn't a fight (Grim Contest): each deals its
// toughness to the other, both at once. With either left unchosen or gone as
// it resolves, there is no "other", and no damage is dealt.

const BOLSTER_TEXT = "When you planeswalk to The Great Aerie and at the beginning of your upkeep, bolster 3.";
const CHAOS_TEXT =
  "Whenever chaos ensues, choose up to one target creature you control and up to one target creature an opponent controls. Each of those creatures deals damage equal to its toughness to the other.";

export default defineCard({
  name: "The Great Aerie",
  colors: [],
  types: ["plane"],
  subtypes: ["Tarkir"],
  text:
    `${BOLSTER_TEXT} (Choose a creature with the least toughness among creatures you control and put three +1/+1 counters on it.)\n` +
    CHAOS_TEXT,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "bolster", amount: 3 },
      resolve: null,
      text: BOLSTER_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "bolster", amount: 3 },
      resolve: null,
      text: BOLSTER_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [
        { kind: "optional", of: "creature-you-control" },
        { kind: "optional", of: "creature-an-opponent-controls" },
      ],
      effect: { kind: "fight", a: 0, b: 1, byToughness: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
