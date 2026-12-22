import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. To "bottle" a card is this plane's own word, for exiling it with a
// permission to play it this turn: the bottled cards are those it exiled that are
// in exile still, played ones among neither. They're linked to it as it is face
// up now (rules 607.2a, 901.7a), and the last ability finds them though it
// triggers as the plane is turned face down.

const BOTTLE_TEXT =
  "When you planeswalk here and whenever a land you control enters, bottle the top card of your library. (Exile it. You may play it this turn.)";
const EMPTY_TEXT =
  "Whenever chaos ensues and when you planeswalk away from here, each player puts each bottled card they own into their graveyard and creates that many 1/1 green Plant creature tokens.";

const BOTTLE = { kind: "impulse-exile", amount: 1, duration: "end-of-turn", play: true, linked: true } as const;

const EMPTY = {
  kind: "sequence",
  effects: [
    { kind: "return-exiled-by-source", linked: "graveyard" },
    {
      kind: "create-token",
      token: "1/1 Green Plant Token",
      who: "each-player",
      count: { thisWay: "put-into-graveyard", who: "each" },
    },
  ],
} as const;

export default defineCard({
  name: "Cola Bottling Plant",
  colors: [],
  types: ["plane"],
  subtypes: ["Atlanta"],
  text: `${BOTTLE_TEXT}\n${EMPTY_TEXT}`,
  // Two abilities with two trigger events each (rule 603.2), as four triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: BOTTLE,
      resolve: null,
      text: BOTTLE_TEXT,
    },
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "land" } },
      targets: [],
      effect: BOTTLE,
      resolve: null,
      text: BOTTLE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: EMPTY,
      resolve: null,
      text: EMPTY_TEXT,
    },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: EMPTY,
      resolve: null,
      text: EMPTY_TEXT,
    },
  ],
});
