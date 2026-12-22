import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card, read as the nearest official wording:
//  - "Whenever you planeswalk here or at the beginning of your upkeep" is "when you
//    planeswalk to Circus of the Sun and at the beginning of your upkeep".
//  - "Whenever one or more creatures …, you may return **it** to your hand" is one of
//    those creatures, whichever you choose: "you may return one of them" (Kaito,
//    Dancing Shadow's line). A creature you control but don't own goes to its owner's
//    hand (rule 400.3), and its power is what it last was on the battlefield (608.2h).

const PERFORMERS_TEXT =
  "Whenever you planeswalk here or at the beginning of your upkeep, create two 1/1 red performer creature tokens with flying and haste.";
const DAMAGE_TEXT =
  "Whenever one or more creatures you control with flying deal combat damage to a player, you may return it to your hand. If you do, draw cards equal to its power.";
const CHAOS_TEXT =
  "Whenever Chaos ensues, put a flying counter on up to one target creature. It becomes a Performer in addition to its other types.";

const PERFORMERS = { kind: "create-token", token: "1/1 Red Performer Token (Flying, Haste)", count: 2 } as const;

export default defineCard({
  name: "Circus of the Sun",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${PERFORMERS_TEXT}\n${DAMAGE_TEXT}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: PERFORMERS,
      resolve: null,
      text: PERFORMERS_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: PERFORMERS,
      resolve: null,
      text: PERFORMERS_TEXT,
    },
    {
      trigger: {
        on: "deals-damage-batch",
        who: "you-control",
        filter: { type: "creature", keyword: "flying" },
        combat: true,
      },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "choose-permanents",
            filter: { inSet: "trigger-batch" },
            min: 0,
            upTo: 1,
            then: { kind: "return-to-hand", target: 0 },
            prompt: "You may return one of them to your hand. If you do, draw cards equal to its power.",
          },
          {
            kind: "conditional",
            condition: { kind: "this-way", what: "returned-to-hand" },
            then: {
              kind: "draw",
              amount: { aggregate: "sum", of: "power", filter: {}, in: { thisWay: "returned-to-hand" } },
            },
          },
        ],
      },
      resolve: null,
      text: DAMAGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "optional", of: "creature" }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: 0, counter: "flying", amount: 1 },
          { kind: "become", target: 0, addSubtypes: ["Performer"], duration: "permanent" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
