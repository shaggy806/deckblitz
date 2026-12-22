import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. "You may cast that card" gives no time to do it in, so it's cast as the
// ability resolves (rule 608.2g), or not at all. The cards "exiled with this
// plane" are both abilities' (rule 607.2a), so one you left there from an
// upkeep can be cast in the chaos ability's round, by whoever comes to it first;
// each player casts one, in turn order, and what nobody cast stays exiled. A
// creature card is one as it lies in exile (an adventurer card is).

const EXILE_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, exile target nontoken creature an opponent controls. You may cast that card without paying its mana cost.";
const CHAOS_TEXT =
  "Whenever chaos ensues, exile all creatures. Starting with you, each player may cast a creature card exiled with this plane without paying its mana cost.";

const TARGET = { kind: "permanent", filter: { type: "creature", token: false, controlledBy: "opponent" } } as const;

const EXILE_AND_CAST = {
  kind: "sequence",
  effects: [
    { kind: "exile", target: 0, linked: true },
    { kind: "cast-now", target: 0, free: true },
  ],
} as const;

export default defineCard({
  name: "Sandbox Black Market",
  colors: [],
  types: ["plane"],
  subtypes: ["Schoolyard"],
  text: `${EXILE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [TARGET],
      effect: EXILE_AND_CAST,
      resolve: null,
      text: EXILE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [TARGET],
      effect: EXILE_AND_CAST,
      resolve: null,
      text: EXILE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "exile-all", filter: { type: "creature" }, linked: true },
          {
            kind: "for-each-player",
            who: "each-player",
            effect: { kind: "cast-now", by: "that-player", from: "exiled-with-source", filter: { type: "creature" }, free: true },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
