import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. The end step's ability asks whether you planeswalked here this turn as
// it triggers and again as it resolves (rule 603.4): never on the starting
// plane, which nobody planeswalked to (901.5). What phased out comes back
// just after the next planeswalk, not in its controller's untap step (610.4).

const END_TEXT =
  "At the beginning of your end step, if you planeswalked to Unyaro this turn, untap all creatures. They phase out until a player planeswalks. (Treat them and anything attached to them as though they didn't exist.)";
const CHAOS_TEXT = "Whenever chaos ensues, create two 2/2 white and blue Knight creature tokens with vigilance.";

export default defineCard({
  name: "Unyaro",
  colors: [],
  types: ["plane"],
  subtypes: ["Zhalfir"],
  text: `${END_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      condition: { kind: "turn-history", what: "planeswalked-to", who: "you", selfOnly: true },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "untap-all", filter: { type: "creature" } },
          { kind: "phase-out", filter: { type: "creature" }, until: "until-a-player-planeswalks" },
        ],
      },
      resolve: null,
      text: END_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Knight Token (Chivalric Alliance)", count: 2 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
