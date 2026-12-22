import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Two choices: whether to reveal the card, then, seeing it, whether to
// put a permanent card onto the battlefield. A revealed card that didn't get
// there goes to the bottom whatever kept it off: not a permanent card, the
// second choice declined, or no way to enter (an Aura with nothing to
// enchant, rule 303.4g).

const REVEAL_TEXT =
  "When you planeswalk to The Maelstrom and at the beginning of your upkeep, you may reveal the top card of your library. If a permanent card is revealed this way, you may put it onto the battlefield. If you revealed a card but didn't put it onto the battlefield, put it on the bottom of your library.";
const CHAOS_TEXT = "Whenever chaos ensues, return target permanent card from your graveyard to the battlefield.";

const PERMANENT_CARD = { typesAnyOf: ["artifact", "battle", "creature", "enchantment", "land", "planeswalker"] } as const;

const REVEAL = {
  kind: "may",
  prompt: "Reveal the top card of your library?",
  effect: {
    kind: "reveal-top",
    then: {
      kind: "sequence",
      effects: [
        {
          kind: "conditional",
          condition: { kind: "target", index: 0, filter: PERMANENT_CARD },
          then: {
            kind: "may",
            prompt: "Put the revealed card onto the battlefield? (If you don't, it goes on the bottom of your library.)",
            aboutTarget: 0,
            effect: { kind: "put-onto-battlefield", target: 0 },
          },
        },
        {
          kind: "conditional",
          condition: { kind: "this-way", what: "put-onto-battlefield", atMost: 0 },
          then: { kind: "put-on-library", target: 0, position: "bottom" },
        },
      ],
    },
  },
} as const;

export default defineCard({
  name: "The Maelstrom",
  colors: [],
  types: ["plane"],
  subtypes: ["Alara"],
  text: `${REVEAL_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: REVEAL,
      resolve: null,
      text: REVEAL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: REVEAL,
      resolve: null,
      text: REVEAL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: PERMANENT_CARD }],
      effect: { kind: "put-onto-battlefield", target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
