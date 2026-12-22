import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. "The player to your left" is the next player round the table still in
// the game (rule 101.4), the planar controller's (901.6): asked as the target
// is chosen and again as the ability resolves (608.2b).

const GOAD_TEXT = "At the beginning of your end step, goad target creature controlled by the player to your left.";
const CHAOS_TEXT = "Whenever chaos ensues, target creature gains islandwalk until end of turn.";

export default defineCard({
  name: "Bowie Base One",
  colors: [],
  types: ["plane"],
  subtypes: ["Mars"],
  text:
    `${GOAD_TEXT} (Until your next turn, that creature attacks each combat if able and attacks a player other than you if able.)\n` +
    `${CHAOS_TEXT} (It can't be blocked as long as defending player controls an Island.)`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [{ kind: "permanent", filter: { type: "creature", controlledBy: "player-to-your-left" } }],
      effect: { kind: "goad", target: 0 },
      resolve: null,
      text: GOAD_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "grant-keyword", target: 0, keyword: "islandwalk", duration: "end-of-turn" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
