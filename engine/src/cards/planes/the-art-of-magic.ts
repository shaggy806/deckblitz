import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. "An opponent or player outside the game chooses": an opponent does,
// which of them being your pick, as Plargg and Nassari's. Whose art they like
// best is their reason and nothing the game can check, so any nonland card is an
// answer. "Then you may cast that spell" is as the ability resolves (rule
// 608.2g); the rest, and the one chosen if you don't, stay in exile.

const ARRIVE_TEXT =
  "Whenever you planeswalk here and at the beginning of your upkeep, exile the top card of your library. You may play that card this turn.";
const CHAOS_TEXT =
  "Whenever Chaos ensues, exile the top six cards of your library. An opponent or player outside the game chooses a nonland card with their favorite art. Then you may cast that spell without paying its mana cost.";

export default defineCard({
  name: "The Art of Magic",
  colors: [],
  types: ["plane"],
  subtypes: ["MagicCon"],
  text: `${ARRIVE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "impulse-exile", amount: 1, duration: "end-of-turn", play: true },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "impulse-exile", amount: 1, duration: "end-of-turn", play: true },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "exile-from-library", amount: 6 },
          {
            kind: "look-and-choose",
            zone: "exiled-this-way",
            chooser: "an-opponent",
            filter: { notTypes: ["land"] },
            min: 1,
            max: 1,
            destination: "stay",
            leftover: "stay",
            prompt: "Choose the nonland card with your favorite art: its owner may cast it free",
          },
          { kind: "cast-now", from: "chosen-this-way", free: true },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
