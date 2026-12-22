import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. A creature was white or it wasn't as it last existed on the
// battlefield (rule 603.10a); a token is gone by the end step (111.7). "You",
// whom creatures can't attack, is the planar controller as chaos ensued; the
// planeswalkers they control still can be.

const WHITE_TEXT =
  "Whenever a white creature dies, return it to the battlefield under its owner's control at the beginning of the next end step.";
const NONWHITE_TEXT = "Whenever a nonwhite creature dies, return it to its owner's hand at the beginning of the next end step.";
const CHAOS_TEXT = "Whenever chaos ensues, creatures can't attack you until a player planeswalks.";

export default defineCard({
  name: "Agyrem",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${WHITE_TEXT}\n${NONWHITE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "dies", who: "any", filter: { type: "creature", colors: ["W"] } },
      targets: [],
      effect: {
        kind: "delayed-trigger",
        at: { step: "end" },
        effect: { kind: "put-onto-battlefield", target: "trigger-object" },
        text: "Return that card to the battlefield under its owner's control.",
      },
      resolve: null,
      text: WHITE_TEXT,
    },
    {
      trigger: { on: "dies", who: "any", filter: { type: "creature", notColors: ["W"] } },
      targets: [],
      effect: {
        kind: "delayed-trigger",
        at: { step: "end" },
        effect: { kind: "return-to-hand", target: "trigger-object", from: "graveyard" },
        text: "Return that card to its owner's hand.",
      },
      resolve: null,
      text: NONWHITE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "restrict",
        filter: { type: "creature" },
        restrictions: [{ kind: "cant-attack", at: "you" }],
        duration: "until-a-player-planeswalks",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
