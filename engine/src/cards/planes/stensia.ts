import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Each creature has its own first time each turn, whoever controls it and
// before Stensia was face up too: everything it deals players at once is one
// time (rule 603.2c), a double striker's second damage another. The chaos
// ability's creatures are those you control as it resolves (rule 611.2c).

const COUNTER_TEXT =
  "Whenever a creature deals damage to one or more players for the first time each turn, put a +1/+1 counter on it.";
const CHAOS_TEXT =
  'Whenever chaos ensues, each creature you control gains "{T}: This creature deals 1 damage to target player or planeswalker" until end of turn.';

export default defineCard({
  name: "Stensia",
  colors: [],
  types: ["plane"],
  subtypes: ["Innistrad"],
  text: `${COUNTER_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: {
        on: "deals-damage",
        who: "any",
        filter: { type: "creature" },
        to: "player",
        batched: true,
        firstTimeEachTurn: true,
      },
      targets: [],
      effect: { kind: "add-counter", target: "trigger-object", counter: "+1/+1", amount: 1 },
      resolve: null,
      text: COUNTER_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-activated-all",
        filter: { type: "creature", controlledBy: "you" },
        ability: {
          cost: { mana: null, tap: true },
          targets: ["player-or-planeswalker"],
          effect: { kind: "damage", amount: 1, target: 0 },
          resolve: null,
          text: "{T}: This creature deals 1 damage to target player or planeswalker.",
        },
        duration: "end-of-turn",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
