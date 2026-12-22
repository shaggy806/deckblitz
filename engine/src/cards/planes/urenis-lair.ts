import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. "One of them" isn't a target: the planar controller
// picks it as the ability resolves, among those that entered and are still on
// the battlefield. "Becomes a Spirit Dragon with base power and toughness 5/5"
// states no duration, so it lasts (rule 611.2a); it keeps its colors, its
// abilities and its counters. The flying is the counter's (rule 122.1b). Which
// Dragons gain menace and haste is settled as the chaos ability resolves
// (rule 611.2c).

const LAIR_TEXT =
  "Whenever one or more creatures you control enter during your turn, put a flying counter on one of them. It becomes a Spirit Dragon with base power and toughness 5/5 in addition to its other types. This ability triggers only once each turn.";
const CHAOS_TEXT = "Whenever chaos ensues, Dragons you control gain menace and haste until end of turn.";

const DRAGONS = { subtype: "Dragon", controlledBy: "you" } as const;

export default defineCard({
  name: "Ureni's Lair",
  colors: [],
  types: ["plane"],
  subtypes: ["Tarkir"],
  text: `${LAIR_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature" }, batched: true },
      whileCondition: { kind: "your-turn" },
      oncePerTurn: true,
      targets: [],
      effect: {
        kind: "choose-permanents",
        filter: { inSet: "trigger-batch" },
        upTo: 1,
        min: 1,
        prompt: "Put a flying counter on one of them. It becomes a 5/5 Spirit Dragon.",
        then: {
          kind: "sequence",
          effects: [
            { kind: "add-counter", target: 0, counter: "flying", amount: 1 },
            {
              kind: "become",
              target: 0,
              power: 5,
              toughness: 5,
              addSubtypes: ["Spirit", "Dragon"],
              duration: "permanent",
            },
          ],
        },
      },
      resolve: null,
      text: LAIR_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "grant-keyword-all", filter: DRAGONS, keyword: "menace", duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: DRAGONS, keyword: "haste", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
