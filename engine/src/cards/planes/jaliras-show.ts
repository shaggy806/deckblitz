import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "Whenever you planeswalk here" is "when you planeswalk
// to Jalira's Show". "When you do" is a reflexive triggered ability (rule 603.12): it
// triggers only if the creature was destroyed, so not for one that is indestructible,
// and the player who controlled it reveals as that ability resolves.

const ATTACK_TEXT = "Whenever you attack, create a 1/1 red Performer creature token with flying.";
const REVEAL_TEXT =
  "When you do, its controller reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order.";
const DESTROY_TEXT = `Whenever you planeswalk here or chaos ensues, destroy up to one target creature. ${REVEAL_TEXT}`;

const DESTROY = {
  targets: [{ kind: "optional", of: "creature" }],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "destroy", target: 0 },
      {
        kind: "conditional",
        condition: { kind: "this-way", what: "destroyed", atLeast: 1 },
        then: {
          kind: "reflexive-trigger",
          player: { controllerOf: 0 },
          targets: [],
          effect: {
            kind: "reveal-until",
            whose: "trigger-player",
            filter: { type: "creature" },
            put: "battlefield",
            rest: "bottom-random",
          },
          text: REVEAL_TEXT,
        },
      },
    ],
  },
  resolve: null,
  text: DESTROY_TEXT,
} as const;

export default defineCard({
  name: "Jalira's Show",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${ATTACK_TEXT}\n${DESTROY_TEXT}`,
  // The second ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "attack-with", who: "you", atLeast: 1 },
      targets: [],
      effect: { kind: "create-token", token: "1/1 Red Performer Token (Flying)", count: 1 },
      resolve: null,
      text: ATTACK_TEXT,
    },
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...DESTROY },
    { trigger: CHAOS, ...DESTROY },
  ],
});
