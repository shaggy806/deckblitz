import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The cards it exiles are exiled with it as it is face up (rules 607.2a,
// 901.7a): turned face down and up again, it's a new object with none.

const ARRIVE_TEXT = "When you planeswalk to The Matrix of Time, each player exiles the top card of their library.";
const PLAY_TEXT = "During your turn, you may play lands and cast spells from among cards exiled with The Matrix of Time.";
const WHEN_PLAYED_TEXT =
  "Whenever you play a land or cast a spell from among cards exiled with The Matrix of Time, that card's owner loses 3 life and exiles the top card of their library.";
const CHAOS_TEXT = "Whenever chaos ensues, create two Treasure tokens.";

export default defineCard({
  name: "The Matrix of Time",
  colors: [],
  types: ["plane"],
  subtypes: ["Gallifrey"],
  text: `${ARRIVE_TEXT}\n${PLAY_TEXT}\n${WHEN_PLAYED_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      mayPlay: { from: "exile", play: true, filter: {}, linked: true, yourTurnOnly: true },
      text: PLAY_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "exile-from-library", whose: "each-player", amount: 1, linked: true },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: { on: "plays-card", who: "you", fromLinkedExile: true },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "lose-life", amount: 3, who: { ownerOf: "trigger-object" } },
          { kind: "exile-from-library", whose: { ownerOf: "trigger-object" }, amount: 1, linked: true },
        ],
      },
      resolve: null,
      text: WHEN_PLAYED_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Treasure Token", count: 2 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
