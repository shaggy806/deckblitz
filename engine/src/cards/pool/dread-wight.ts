import { defineCard } from "../define.js";

// EDHREC rank 31083. "At end of combat" triggers every end of combat step;
// the creatures are those blocking or blocked by it then (still in combat
// until the step ends, rule 511.3). Each "doesn't untap" lasts while that
// creature has a paralyzation counter (rule 611.2b), and the granted ability
// has no duration: the creature keeps it while it stays on the battlefield,
// whatever becomes of Dread Wight (rule 611.2c — those creatures only).

const TEXT =
  'At end of combat, put a paralyzation counter on each creature blocking or blocked by this creature and tap those creatures. Each of those creatures doesn\'t untap during its controller\'s untap step for as long as it has a paralyzation counter on it. Each of those creatures gains "{4}: Remove a paralyzation counter from this creature."';
const GRANTED = "{4}: Remove a paralyzation counter from this creature.";
const THOSE = { type: "creature", blockingRelation: { relation: "either" } } as const;

export default defineCard({
  name: "Dread Wight",
  manaCost: "{3}{B}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Zombie"],
  power: 3,
  toughness: 4,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end-combat", who: "any" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter-all", filter: THOSE, counter: "paralyzation", amount: 1 },
          { kind: "tap-all", filter: THOSE },
          {
            kind: "restrict",
            filter: THOSE,
            asItResolves: true,
            restrictions: ["doesnt-untap"],
            duration: { whileCounter: "paralyzation" },
          },
          {
            kind: "grant-activated-all",
            filter: THOSE,
            ability: {
              cost: { mana: "{4}", tap: false },
              targets: [],
              effect: { kind: "remove-counter", target: "source", counter: "paralyzation", amount: 1 },
              resolve: null,
              text: GRANTED,
            },
            duration: "permanent",
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
