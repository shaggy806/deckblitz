import { defineCard } from "../define.js";
import { crew } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. The artifacts are the ones there as the ability resolves (rule 611.2c).
// A Vehicle isn't a creature until it's crewed; its 5/3 waits for that (301.7).

const COMBAT_TEXT =
  "At the beginning of combat on your turn, until end of turn, each noncreature, non-Vehicle artifact you control becomes a 5/3 Vehicle in addition to its other types and gains trample, haste, and crew 2.";
const CHAOS_TEXT = "Whenever chaos ensues, return target noncreature artifact card from your graveyard to your hand.";

export default defineCard({
  name: "Ghirapur",
  colors: [],
  types: ["plane"],
  subtypes: ["Avishkar"],
  text: `${COMBAT_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "you" },
      targets: [],
      effect: {
        kind: "become",
        filter: { type: "artifact", notTypes: ["creature"], notSubtypes: ["Vehicle"], controlledBy: "you" },
        addSubtypes: ["Vehicle"],
        power: 5,
        toughness: 3,
        keywords: ["trample", "haste"],
        activated: [crew(2)],
        duration: "end-of-turn",
      },
      resolve: null,
      text: COMBAT_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "artifact", notTypes: ["creature"] } }],
      effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
