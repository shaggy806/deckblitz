import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card, played as its brackets spell it out.
//  - Fleem, Goben's Creation is the back face of Goben, Gene-Splice Savant, the Through the
//    Omenpaths printing of Norman Osborn // Green Goblin: the two names are interchangeable,
//    so an object with either has both (rule 201.3a). The pool's card goes by Green Goblin,
//    and the token made by name alone is that card's face too (rule 111.11).
//  - "Gain control of a creature named Fleem" isn't a target: you choose one, whoever
//    controls it (yours is only untapped), and keep it, no duration being given.
//  - "It gains haste" is said of Fleem, the one taken or the one made, for as long as it
//    lasts.

const FLEEM_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, take Fleem and wake Fleem. If no Fleem, make Fleem.";
const FLEEM_REMINDER =
  "(Gain control of a creature named Fleem, Goben's Creation. Untap it. If no player controls one, create a Fleem, Goben's Creation token. It gains haste.)";
const CHAOS_TEXT = "Whenever chaos ensues, create ten 1/1 green Goblin creature tokens named Follower of Fleem.";

const FLEEM = { type: "creature", name: "Green Goblin" } as const;
const TAKE_OR_MAKE = {
  kind: "conditional",
  condition: {
    kind: "any",
    of: [
      { kind: "controls", filter: FLEEM, atLeast: 1 },
      { kind: "opponent-controls", filter: FLEEM, atLeast: 1 },
    ],
  },
  then: {
    kind: "choose-permanents",
    filter: FLEEM,
    min: 1,
    upTo: 1,
    then: {
      kind: "sequence",
      effects: [
        { kind: "gain-control", target: 0, untilEndOfTurn: false },
        { kind: "untap", target: 0 },
        { kind: "grant-keyword", target: 0, keyword: "haste", duration: "permanent" },
      ],
    },
    prompt: "Gain control of a creature named Fleem, Goben's Creation, and untap it",
  },
  else: { kind: "create-token", token: "Fleem, Goben's Creation Token", count: 1, gainKeywords: ["haste"] },
} as const;

export default defineCard({
  name: "Fleem-for-All",
  colors: [],
  types: ["plane"],
  subtypes: ["The Edge"],
  text: `${FLEEM_TEXT} ${FLEEM_REMINDER}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: TAKE_OR_MAKE,
      resolve: null,
      text: `${FLEEM_TEXT} ${FLEEM_REMINDER}`,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: TAKE_OR_MAKE,
      resolve: null,
      text: `${FLEEM_TEXT} ${FLEEM_REMINDER}`,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Follower of Fleem Token", count: 10 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
