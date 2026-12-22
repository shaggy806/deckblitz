import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. Nothing here is a target. As it's planeswalked to,
// each player chooses in turn from the active player, knowing the choices
// before theirs (rule 101.4), and the tokens are then made together; a player
// with no creature chooses none and makes none. Being a Reflection is part of
// what the token is, so a copy of it is one too (rule 707.9b), and "All
// Reflections" is every player's, from here or not.

const EACH_TEXT =
  "When you planeswalk here, each player chooses a creature they control and creates a token that's a copy of it, except it's a Reflection in addition to its other types.";
const SHADOW_TEXT = "All Reflections have shadow. (They can block or be blocked only by creatures with shadow.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, create a token that's a copy of a creature you control, except it's a Reflection in addition to its other types.";

const REFLECTION = { addSubtypes: ["Reflection"] } as const;

export default defineCard({
  name: "The Bean",
  colors: [],
  types: ["plane"],
  subtypes: ["Chicago"],
  text: `${EACH_TEXT}\n${SHADOW_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { subtype: "Reflection" } },
      grantKeywords: ["shadow"],
      text: SHADOW_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "vote",
            choose: true,
            for: {
              permanent: { type: "creature", controlledBy: "you" },
              own: true,
              prompt: "Choose a creature you control to copy",
            },
          },
          {
            kind: "for-each-voted",
            which: "voted",
            eachVote: true,
            simultaneous: true,
            effect: { kind: "create-token-copy", of: 0, count: 1, who: "that-player", exceptions: REFLECTION },
          },
        ],
      },
      resolve: null,
      text: EACH_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "choose-permanents",
        filter: { type: "creature", controlledBy: "you" },
        upTo: 1,
        min: 1,
        prompt: "Choose a creature you control to copy",
        then: { kind: "create-token-copy", of: 0, count: 1, exceptions: REFLECTION },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
