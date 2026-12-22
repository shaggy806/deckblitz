import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "When you planeswalk here" is "when you planeswalk to
// Jace's Capenna". The Angel's controller, as it last existed on the battlefield,
// chooses the second ability's target as it's put on the stack (rule 603.3d).

const ANGEL_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, create a 3/3 white Angel creature token with flying.";
const DIES_TEXT =
  "Whenever an Angel dies, its controller chooses up to one target noncreature permanent. Destroy it.";
const CHAOS_TEXT =
  "Whenever chaos ensues, create a 3/3 white Angel creature token with flying for each time the planar die was rolled this turn.";

const ANGEL = { kind: "create-token", token: "3/3 White Angel Token", count: 1 } as const;

export default defineCard({
  name: "Jace's Capenna",
  colors: [],
  types: ["plane"],
  subtypes: ["New Capenna"],
  text: `${ANGEL_TEXT}\n${DIES_TEXT}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: ANGEL,
      resolve: null,
      text: ANGEL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: ANGEL,
      resolve: null,
      text: ANGEL_TEXT,
    },
    {
      trigger: { on: "dies", who: "any", filter: { subtype: "Angel" } },
      targets: [{ kind: "optional", of: { kind: "permanent", filter: { notTypes: ["creature"] } } }],
      targetsChosenBy: "trigger-object-controller",
      effect: { kind: "destroy", target: 0 },
      resolve: null,
      text: DIES_TEXT,
    },
    // Whoever rolled it, the roll that made chaos ensue among them.
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "create-token",
        token: "3/3 White Angel Token",
        count: { turnStat: "planar-die-rolls", who: "each-player" },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
