import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). "When you planeswalk here" is "when you planeswalk
// to City Hall". Each player is asked in turn order (rule 101.4), the two
// Treasures theirs; each opponent who took them can't attack the planar
// controller, "you" (901.6), during their own next turn, and nothing before it
// (Zagorka, Mother of Sanctum's). The planar controller may take them too, and
// could never attack themselves.

const MONARCH_TEXT = "When you planeswalk here, you become the Monarch.";
const CHAOS_TEXT =
  "Whenever Chaos ensues, each player may create two tapped treasure tokens. Each player who does can't attack you during their next turn.";

export default defineCard({
  name: "City Hall",
  colors: [],
  types: ["plane"],
  subtypes: ["Chicago"],
  text: `${MONARCH_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "become-monarch" },
      resolve: null,
      text: MONARCH_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "each-player-may",
        who: "each-player",
        prompt: "Create two tapped Treasure tokens? An opponent who does can't attack City Hall's controller during their next turn.",
        effect: { kind: "create-token", token: "Treasure Token", count: 2, tapped: true },
        resultsFor: "each-opponent",
        ifDid: {
          kind: "restrict",
          filter: { type: "creature", controlledBy: "you" },
          sideOf: "that-player",
          restrictions: [{ kind: "cant-attack", at: "you" }],
          duration: { duringTurnOf: "that-player" },
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
